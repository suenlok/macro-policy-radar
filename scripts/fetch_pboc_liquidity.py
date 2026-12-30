#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
央行流动性早 9:20 雷达 — 数据采集与计算管线
=================================================

输出：public/data/liquidity_latest.json（前端唯一数据契约）
附带：public/data/ops_ledger.json（公开市场操作台账，用于滚动推算到期压力墙）

数据源（全部为公开接口，任一失败都会逐项降级，不会让整份 JSON 失效）：
  1. 中国人民银行官网「公开市场业务交易公告」 → 隔夜/7天/14天逆回购投放、利率（解析公告正文）
  2. 中国货币网 chinamoney.com.cn
       - prr-md.json / prr-chrt.csv   → DR001 / DR007 加权利率（当日 + 近 60 日）
       - ShiborHis                    → Shibor O/N、1W、3M
       - frr-chrt.csv / akshare        → FR001 / FR007 回购定盘利率（R007 代理）
  3. akshare
       - bond_zh_us_yield_em           → 10Y / 30Y 国债收益率
       - interest_rate_repo_hist_cm    → FR007 备援
       - calendar_trade_date_hist_sina → 交易日历
  4. 新浪 / 腾讯行情（备援：上一版快照 / 资金利率代理） → GC001（204001）最新/收盘年化
  5. data/manual_ops.json             → 手工补录 MLF / 买断式逆回购 / 国债买卖（可选）

运行模式：
  --mode auto  （默认）尽力实时抓取，逐字段降级：实时 → 上一版快照 → 模型估算；
  --mode live  同 auto，但核心字段（DR007 / 公开市场操作）抓取失败时以非零码退出；
  --mode seed  完全离线：基于真实金融逻辑生成 60 个交易日模拟种子数据（meta.data_source_status = "fallback"）。

仅依赖标准库即可运行 seed / 大部分 live 抓取；akshare 为可选增强（见 scripts/requirements.txt）。
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import math
import os
import random
import re
import sys
import time
import html as htmllib
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field, asdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable, Iterable, Optional

# --------------------------------------------------------------------------------------
# 基础配置
# --------------------------------------------------------------------------------------
ROOT = Path(__file__).resolve().parents[1]
OUT_PATH = ROOT / "public" / "data" / "liquidity_latest.json"
LEDGER_PATH = ROOT / "public" / "data" / "ops_ledger.json"
MANUAL_OPS_PATH = ROOT / "data" / "manual_ops.json"
CALENDAR_CACHE = ROOT / "data" / "trade_calendar.json"
ALERT_STATE_PATH = ROOT / "data" / "alert_state.json"

BJ = timezone(timedelta(hours=8))
SCHEMA_VERSION = "1.2.0"
GENERATOR = "fetch_pboc_liquidity.py"
HISTORY_DAYS = 60
WALL_CALENDAR_DAYS = 30
UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/130.0 Safari/537.36"
)
HTTP_TIMEOUT = float(os.environ.get("RADAR_HTTP_TIMEOUT", "12"))

# 政策利率（官方调整时只需改这里，或通过环境变量覆盖）
DEFAULT_RATE_7D = float(os.environ.get("RADAR_RATE_7D", "1.40"))
DEFAULT_RATE_ON = float(os.environ.get("RADAR_RATE_ON", "1.25"))

PBOC_BASE = "https://www.pbc.gov.cn"
PBOC_OMO_LIST = PBOC_BASE + "/zhengcehuobisi/125207/125213/125431/125475/{page}"
CM_BASE = "https://www.chinamoney.com.cn"

WEEKDAYS_CN = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]

# 交易日历兜底：周末 + 法定节假日（近似，正式安排以国务院办公厅通知为准；联网时自动用新浪日历覆盖）
FALLBACK_HOLIDAYS = {
    # 2026
    "2026-01-01", "2026-01-02",
    "2026-02-16", "2026-02-17", "2026-02-18", "2026-02-19", "2026-02-20", "2026-02-23",
    "2026-04-06", "2026-05-01", "2026-05-04", "2026-05-05", "2026-06-19",
    "2026-09-25", "2026-10-01", "2026-10-02", "2026-10-05", "2026-10-06", "2026-10-07",
    # 2027
    "2027-01-01", "2027-02-05", "2027-02-08", "2027-02-09", "2027-02-10", "2027-02-11",
    "2027-04-05", "2027-05-03", "2027-05-04", "2027-05-05", "2027-06-09",
    "2027-09-15", "2027-10-01", "2027-10-04", "2027-10-05", "2027-10-06", "2027-10-07",
}


def log(msg: str) -> None:
    print(f"[radar {datetime.now(BJ).strftime('%H:%M:%S')}] {msg}", flush=True)


def gh_warning(msg: str) -> None:
    """在 GitHub Actions 中输出 warning 注解，本地运行时普通打印。"""
    prefix = "::warning::" if os.environ.get("GITHUB_ACTIONS") else "WARNING: "
    print(prefix + msg, flush=True)


def now_bj() -> datetime:
    override = os.environ.get("RADAR_NOW")  # 便于回放/测试，如 2026-12-30T09:22:00
    if override:
        dt = datetime.fromisoformat(override)
        return dt if dt.tzinfo else dt.replace(tzinfo=BJ)
    return datetime.now(BJ)


def d2s(d: date) -> str:
    return d.strftime("%Y-%m-%d")


def s2d(s: str) -> date:
    return datetime.strptime(s[:10], "%Y-%m-%d").date()


def r2(x: float, nd: int = 4) -> float:
    return float(round(x, nd))


def clamp(x: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, x))


# --------------------------------------------------------------------------------------
# HTTP（标准库实现，带重试与退避）
# --------------------------------------------------------------------------------------
def http_get(url: str, *, method: str = "GET", data: Optional[dict] = None, headers: Optional[dict] = None,
             retries: int = 2, encoding: str = "utf-8", timeout: float = HTTP_TIMEOUT) -> str:
    hdrs = {"User-Agent": UA, "Accept": "*/*", "Accept-Language": "zh-CN,zh;q=0.9"}
    if headers:
        hdrs.update(headers)
    body = urllib.parse.urlencode(data).encode() if data is not None else None
    last_err: Optional[Exception] = None
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(url, data=body, headers=hdrs, method=method)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read()
            return raw.decode(encoding, errors="replace")
        except Exception as e:  # noqa: BLE001 — 任何网络错误都要降级处理
            last_err = e
            if attempt < retries:
                time.sleep(0.8 * (attempt + 1))
    raise RuntimeError(f"GET {url} failed: {last_err}")


def http_json(url: str, **kw: Any) -> Any:
    txt = http_get(url, **kw)
    return json.loads(txt)


# --------------------------------------------------------------------------------------
# 交易日历
# --------------------------------------------------------------------------------------
class TradingCalendar:
    def __init__(self, trade_days: Optional[set[str]] = None, source: str = "fallback"):
        self.days = trade_days or set()
        self.source = source
        self._sorted: list[str] = sorted(self.days)
        self._max = self._sorted[-1] if self._sorted else ""

    @classmethod
    def load(cls, allow_network: bool = True) -> "TradingCalendar":
        # 1) 缓存（覆盖到未来 45 天才有效）
        horizon = d2s(now_bj().date() + timedelta(days=45))
        if CALENDAR_CACHE.exists():
            try:
                cached = json.loads(CALENDAR_CACHE.read_text("utf-8"))
                days = set(cached.get("days", []))
                if days and max(days) >= horizon:
                    return cls(days, "cache:" + cached.get("source", "?"))
            except Exception:  # noqa: BLE001
                pass
        # 2) akshare 新浪日历
        if allow_network:
            try:
                import akshare as ak  # type: ignore

                df = ak.calendar_trade_date_hist_sina()
                days = {str(x)[:10] for x in df["trade_date"].tolist()}
                if days and max(days) >= horizon:
                    CALENDAR_CACHE.parent.mkdir(parents=True, exist_ok=True)
                    keep = sorted(d for d in days if d >= "2024-01-01")
                    CALENDAR_CACHE.write_text(json.dumps({"source": "sina", "days": keep}), "utf-8")
                    return cls(set(keep), "sina")
            except Exception as e:  # noqa: BLE001
                log(f"交易日历(新浪) 不可用，使用内置节假日表：{e}")
        return cls(None, "fallback")

    def is_trading(self, d: date) -> bool:
        s = d2s(d)
        if self.days and s <= self._max:
            return s in self.days
        return d.weekday() < 5 and s not in FALLBACK_HOLIDAYS

    def next_trading(self, d: date, include: bool = False) -> date:
        cur = d if include else d + timedelta(days=1)
        for _ in range(40):
            if self.is_trading(cur):
                return cur
            cur += timedelta(days=1)
        return cur

    def prev_trading(self, d: date, include: bool = False) -> date:
        cur = d if include else d - timedelta(days=1)
        for _ in range(40):
            if self.is_trading(cur):
                return cur
            cur -= timedelta(days=1)
        return cur

    def last_n(self, n: int, end: date) -> list[date]:
        out: list[date] = []
        cur = self.prev_trading(end, include=True)
        while len(out) < n:
            out.append(cur)
            cur = self.prev_trading(cur)
        return list(reversed(out))

    def between(self, start: date, end: date) -> list[date]:
        """(start, end] 区间内的交易日"""
        out, cur = [], start + timedelta(days=1)
        while cur <= end:
            if self.is_trading(cur):
                out.append(cur)
            cur += timedelta(days=1)
        return out

    def month_last_trading(self, d: date) -> date:
        nxt = (d.replace(day=28) + timedelta(days=4)).replace(day=1)
        return self.prev_trading(nxt)

    def holiday_gap_after(self, d: date) -> int:
        """d 之后到下一交易日之间的自然日间隔（>=4 视为长假前）"""
        return (self.next_trading(d) - d).days


# --------------------------------------------------------------------------------------
# 日历标签：税期 / 月末 / 季末 / 年末 / 节前
# --------------------------------------------------------------------------------------
def tax_deadline(cal: TradingCalendar, y: int, m: int) -> date:
    """纳税申报截止日：一般为 15 日，遇节假日顺延；1/2/5/10 月因长假常额外顺延（近似处理）。"""
    base = date(y, m, 15)
    extra = {1: 3, 2: 5, 5: 3, 10: 7}.get(m, 0)
    d = cal.next_trading(base, include=True)
    if extra:
        d = cal.next_trading(base + timedelta(days=extra), include=True)
    return d


def day_tags(cal: TradingCalendar, d: date) -> list[str]:
    tags: list[str] = []
    deadline = tax_deadline(cal, d.year, d.month)
    if deadline - timedelta(days=4) <= d <= deadline + timedelta(days=1):
        tags.append("大税期" if d.month in (1, 4, 7, 10) else "税期")
    last = cal.month_last_trading(d)
    prev_of_last = cal.prev_trading(last)
    if d in (last, prev_of_last):
        if d.month == 12:
            tags.append("年末")
        elif d.month in (3, 6, 9):
            tags.append("季末")
        else:
            tags.append("月末")
    if cal.is_trading(d) and cal.holiday_gap_after(d) >= 4:
        tags.append("节前")
    if d.day in (5, 15, 25):
        tags.append("缴准")
    return tags


# --------------------------------------------------------------------------------------
# 公开市场操作台账
# --------------------------------------------------------------------------------------
@dataclass
class Op:
    tool: str            # reverse_repo / outright_repo / mlf / cbs / treasury / other
    term: str            # 隔夜 / 7天 / 14天 / 3个月 / 6个月 / 1年
    term_days: int
    amount: float        # 亿元
    rate: Optional[float]
    op_date: str
    maturity_date: str
    source: str = "pboc"  # pboc / manual / seed
    ref: str = ""

    def key(self) -> str:
        return f"{self.op_date}|{self.tool}|{self.term}|{self.amount}"


def term_to_days(term: str) -> int:
    term = term.replace(" ", "")
    if term in ("隔夜", "隔夜期", "1天"):
        return 1
    m = re.match(r"(\d+)天", term)
    if m:
        return int(m.group(1))
    m = re.match(r"(\d+)个?月", term)
    if m:
        return int(m.group(1)) * 30 + (1 if int(m.group(1)) >= 3 else 0)
    if term in ("1年", "一年"):
        return 365
    return 7


def maturity_of(cal: TradingCalendar, op_date: date, term_days: int, term: str) -> date:
    if term_days == 1:
        return cal.next_trading(op_date)
    m = re.match(r"(\d+)个?月", term)
    if m:
        months = int(m.group(1))
        y, mo = op_date.year + (op_date.month - 1 + months) // 12, (op_date.month - 1 + months) % 12 + 1
        day = min(op_date.day, 28)
        raw = date(y, mo, day)
    elif term in ("1年", "一年"):
        raw = date(op_date.year + 1, op_date.month, min(op_date.day, 28))
    else:
        raw = op_date + timedelta(days=term_days)
    return cal.next_trading(raw, include=True)


def load_ledger() -> dict:
    if LEDGER_PATH.exists():
        try:
            return json.loads(LEDGER_PATH.read_text("utf-8"))
        except Exception as e:  # noqa: BLE001
            gh_warning(f"台账损坏，已重建：{e}")
    return {"ops": [], "parsed_refs": [], "updated_at": None}


def ledger_ops(ledger: dict) -> list[Op]:
    out = []
    for o in ledger.get("ops", []):
        try:
            out.append(Op(**o))
        except TypeError:
            continue
    return out


def load_manual_ops(cal: TradingCalendar) -> list[Op]:
    """data/manual_ops.json：手工补录 MLF/买断式逆回购等（官网栏目分散，自动解析覆盖不全时使用）。"""
    if not MANUAL_OPS_PATH.exists():
        return []
    try:
        rows = json.loads(MANUAL_OPS_PATH.read_text("utf-8")).get("ops", [])
    except Exception as e:  # noqa: BLE001
        gh_warning(f"manual_ops.json 解析失败：{e}")
        return []
    out = []
    for r in rows:
        try:
            od = s2d(r["op_date"])
            term = r["term"]
            td = int(r.get("term_days") or term_to_days(term))
            md = s2d(r["maturity_date"]) if r.get("maturity_date") else maturity_of(cal, od, td, term)
            out.append(Op(r["tool"], term, td, float(r["amount"]), r.get("rate"), d2s(od), d2s(md), "manual", r.get("note", "")))
        except Exception as e:  # noqa: BLE001
            gh_warning(f"manual op 跳过 {r}: {e}")
    return out


# --------------------------------------------------------------------------------------
# 人民银行公告解析
# --------------------------------------------------------------------------------------
CN_NUM = re.compile(r"(\d)\s*\.\s*(\d)")


def _clean_text(raw_html: str) -> str:
    m = re.search(r'id="zoom"(.*?)</div>', raw_html, re.S)
    frag = m.group(1) if m else raw_html
    txt = re.sub(r"<[^>]+>", " ", frag)
    txt = htmllib.unescape(re.sub(r"\s+", " ", txt))
    txt = CN_NUM.sub(r"\1.\2", txt)
    txt = re.sub(r"(\d)\s+天", r"\1天", txt)
    return txt


def parse_pboc_announcement(text: str, cal: TradingCalendar, ref: str = "") -> list[Op]:
    """解析一篇「公开市场业务交易公告」正文 → 操作列表。

    兼容两种格式：
      * 固定利率数量招标："以固定利率、数量招标方式开展了2115亿元隔夜逆回购操作 … 隔夜 1.25 %"
      * 多重价位中标："同时，以固定数量、利率招标、多重价位中标方式开展了3000亿元7天期逆回购操作"
    """
    dm = re.search(r"(20\d{2})年(\d{1,2})月(\d{1,2})日", text)
    if not dm:
        return []
    od = date(int(dm.group(1)), int(dm.group(2)), int(dm.group(3)))
    ops: list[Op] = []
    # 表格中的利率：期限 + 利率
    rates: dict[str, float] = {}
    for tm, rt in re.findall(r"(隔夜|\d+天)\s+(\d+\.\d+)\s*%", text):
        rates[tm] = float(rt)

    for amt, term in re.findall(r"开展了\s*(\d+(?:\.\d+)?)\s*亿元\s*(隔夜期?|\d+天期?)\s*(?:的)?逆回购", text):
        term_norm = "隔夜" if term.startswith("隔夜") else term.replace("期", "")
        td = term_to_days(term_norm)
        rate = rates.get(term_norm)
        if rate is None and term_norm == "隔夜":
            rate = DEFAULT_RATE_ON
        ops.append(Op("reverse_repo", term_norm, td, float(amt), rate, d2s(od),
                      d2s(maturity_of(cal, od, td, term_norm)), "pboc", ref))

    # 买断式逆回购 / MLF（若出现在同一栏目）
    for amt, months in re.findall(r"开展了\s*(\d+(?:\.\d+)?)\s*亿元\s*(\d+)个月期?买断式逆回购", text):
        term = f"{months}个月"
        td = term_to_days(term)
        ops.append(Op("outright_repo", term, td, float(amt), None, d2s(od), d2s(maturity_of(cal, od, td, term)), "pboc", ref))
    for amt in re.findall(r"开展了\s*(\d+(?:\.\d+)?)\s*亿元\s*(?:1年期)?中期借贷便利", text):
        ops.append(Op("mlf", "1年", 365, float(amt), None, d2s(od), d2s(maturity_of(cal, od, 365, "1年")), "pboc", ref))
    return ops


def scrape_pboc_ops(cal: TradingCalendar, since: date, ledger: dict, max_pages: int = 8) -> tuple[list[Op], int]:
    """遍历公告列表直到早于 since；已解析过的公告（parsed_refs）跳过，避免重复抓取。"""
    parsed_refs = set(ledger.get("parsed_refs", []))
    new_ops: list[Op] = []
    fetched = 0
    for p in range(1, max_pages + 1):
        page = "index.html" if p == 1 else f"17081-{p}.html"
        list_html = http_get(PBOC_OMO_LIST.format(page=page))
        links = list(dict.fromkeys(re.findall(r'href="(/zhengcehuobisi/125207/125213/125431/125475/(\d{8})\d+/index\.html)"', list_html)))
        if not links:
            break
        stop = False
        for href, ymd in links:
            d = datetime.strptime(ymd, "%Y%m%d").date()
            if d < since:
                stop = True
                continue
            if href in parsed_refs:
                continue
            try:
                txt = _clean_text(http_get(PBOC_BASE + href))
                ops = parse_pboc_announcement(txt, cal, href)
                new_ops.extend(ops)
                parsed_refs.add(href)
                fetched += 1
                time.sleep(0.25)  # 礼貌抓取
            except Exception as e:  # noqa: BLE001
                log(f"公告解析失败 {href}: {e}")
        if stop:
            break
    ledger["parsed_refs"] = sorted(parsed_refs)[-1200:]
    return new_ops, fetched


# --------------------------------------------------------------------------------------
# 资金价格抓取
# --------------------------------------------------------------------------------------
@dataclass
class SourceReport:
    key: str
    name: str
    status: str = "error"   # live / proxy / cached / fallback / error
    note: str = ""


def fetch_dr_series() -> dict[str, dict[str, float]]:
    """DR001/DR007 加权利率：prr-chrt.csv（近 60 日） + prr-md.json（当日盘中/收盘）"""
    out: dict[str, dict[str, float]] = {}
    txt = http_get(CM_BASE + "/r/cms/www/chinamoney/data/currency/prr-chrt.csv", headers={"Referer": CM_BASE})
    for row in csv.reader(io.StringIO(txt)):
        if len(row) >= 9 and re.match(r"\d{4}-\d{2}-\d{2}", row[0] or ""):
            try:
                out[row[0]] = {"dr001": float(row[6]), "dr007": float(row[7])}
            except ValueError:
                continue
    try:
        md = http_json(CM_BASE + "/r/cms/www/chinamoney/data/currency/prr-md.json", headers={"Referer": CM_BASE})
        show = md.get("data", {}).get("showDateCN", "")[:10]
        recs = {r["productCode"]: r for r in md.get("records", [])}
        if show and "DR007" in recs:
            out[show] = {
                "dr001": float(recs["DR001"]["weightedRate"]) if "DR001" in recs else out.get(show, {}).get("dr001", float("nan")),
                "dr007": float(recs["DR007"]["weightedRate"]),
            }
    except Exception as e:  # noqa: BLE001
        log(f"prr-md.json 不可用：{e}")
    if not out:
        raise RuntimeError("DR 序列为空")
    return out


def fetch_fr_series(start: date, end: date) -> dict[str, dict[str, float]]:
    """FR001/FR007 回购定盘利率（作为全市场 R007 代理）。"""
    out: dict[str, dict[str, float]] = {}
    try:
        txt = http_get(CM_BASE + "/r/cms/www/chinamoney/data/currency/frr-chrt.csv", headers={"Referer": CM_BASE})
        for row in csv.reader(io.StringIO(txt)):
            if len(row) >= 9 and re.match(r"\d{4}-\d{2}-\d{2}", row[0] or ""):
                try:
                    out[row[0]] = {"fr001": float(row[6]), "fr007": float(row[7])}
                except ValueError:
                    continue
    except Exception as e:  # noqa: BLE001
        log(f"frr-chrt.csv 不可用：{e}")
    if len(out) < 20:
        import akshare as ak  # type: ignore

        df = ak.interest_rate_repo_hist_cm(start_date=start.strftime("%Y%m%d"), end_date=end.strftime("%Y%m%d"))
        for _, r in df.iterrows():
            out[str(r["date"])[:10]] = {"fr001": float(r["FR001"]), "fr007": float(r["FR007"])}
    if not out:
        raise RuntimeError("FR 序列为空")
    return out


def fetch_shibor(start: date, end: date) -> dict[str, dict[str, float]]:
    out: dict[str, dict[str, float]] = {}
    cur = start
    while cur <= end:  # 接口单次查询区间不宜过长，按 90 天分段
        seg_end = min(end, cur + timedelta(days=89))
        url = (CM_BASE + "/ags/ms/cm-u-bk-shibor/ShiborHis?lang=cn"
               f"&startDate={d2s(cur)}&endDate={d2s(seg_end)}")
        js = http_json(url, method="POST", data={}, headers={"Referer": CM_BASE})
        for r in js.get("records", []):
            try:
                out[r["showDateCN"]] = {"on": float(r["ON"]), "1w": float(r["1W"]), "3m": float(r["3M"])}
            except (KeyError, ValueError):
                continue
        cur = seg_end + timedelta(days=1)
    if not out:
        raise RuntimeError("Shibor 为空")
    return out


def fetch_cgb(start: date) -> dict[str, dict[str, float]]:
    import akshare as ak  # type: ignore

    df = ak.bond_zh_us_yield_em(start_date=start.strftime("%Y%m%d"))
    out: dict[str, dict[str, float]] = {}
    for _, r in df.iterrows():
        try:
            y10, y30 = float(r["中国国债收益率10年"]), float(r["中国国债收益率30年"])
            if math.isnan(y10) or math.isnan(y30):
                continue
            out[str(r["日期"])[:10]] = {"10y": y10, "30y": y30}
        except (KeyError, ValueError, TypeError):
            continue
    if not out:
        raise RuntimeError("国债收益率为空")
    return out


def _gc001_sina(n: int) -> dict[str, float]:
    url = ("https://quotes.sina.cn/cn/api/jsonp_v2.php/var/CN_MarketDataService.getKLineData"
           f"?symbol=sh204001&scale=240&ma=no&datalen={n}")
    txt = http_get(url, headers={"Referer": "https://finance.sina.com.cn/"}, retries=1)
    m = re.search(r"\((\[.*\])\)", txt, re.S)
    rows = json.loads(m.group(1)) if m else []
    out = {r["day"][:10]: float(r["close"]) for r in rows if r.get("close")}
    # 盘中最新价（hq 接口，GBK 编码）
    try:
        hq = http_get("https://hq.sinajs.cn/list=sh204001", headers={"Referer": "https://finance.sina.com.cn/"},
                      encoding="gbk", retries=0)
        f = hq.split('"')[1].split(",")
        if len(f) > 31 and float(f[3]) > 0:
            out[f[30]] = float(f[3])
    except Exception:  # noqa: BLE001
        pass
    return out


def _gc001_tencent(n: int) -> dict[str, float]:
    js = http_json(f"https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=sh204001,day,,,{n},", retries=1)
    rows = js["data"]["sh204001"]["day"]
    return {r[0]: float(r[2]) for r in rows}


def _gc001_eastmoney(n: int) -> dict[str, float]:
    url = ("https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=1.204001&klt=101&fqt=0"
           f"&lmt={n}&end=20500101&fields1=f1,f2,f3&fields2=f51,f52,f53,f54,f55")
    js = http_json(url, headers={"Referer": "https://quote.eastmoney.com/"}, retries=0)
    return {k.split(",")[0]: float(k.split(",")[2]) for k in (js.get("data") or {}).get("klines", []) or []}


def fetch_gc001(n: int = 100) -> dict[str, float]:
    """GC001（上交所 1 天国债逆回购，204001）日线收盘 = 年化利率。新浪 → 腾讯 → 东方财富 逐级降级。"""
    errs = []
    for name, fn in (("sina", _gc001_sina), ("tencent", _gc001_tencent), ("eastmoney", _gc001_eastmoney)):
        try:
            out = fn(n)
            if len(out) >= 10:
                return out
            errs.append(f"{name}: 仅 {len(out)} 条")
        except Exception as e:  # noqa: BLE001
            errs.append(f"{name}: {str(e)[:60]}")
    raise RuntimeError("GC001 全部源失败 | " + " | ".join(errs))


# --------------------------------------------------------------------------------------
# 模型：种子数据生成（离线兜底）
# --------------------------------------------------------------------------------------
class SeedModel:
    """
    基于 2026 年货币政策操作框架的模拟器：
      * 每日开展隔夜逆回购（固定利率 1.25%，数量招标），次一交易日到期；
      * 税期、月末、年末开展 7 天期（多重价位中标），跨季/跨年加做 14 天期；
      * 每月 25 日 MLF（1 年）、每月 5 日 3 个月 / 15 日 6 个月买断式逆回购；
      * 资金面压力 p_t ∈ [0,1] = AR(1) + 税期/月末/年末季节项 → 驱动 DR/R/Shibor/GC001。
    """

    def __init__(self, cal: TradingCalendar, end: date, seed: int = 20260920):
        self.cal = cal
        self.end = end
        self.rng = random.Random(seed + end.toordinal())

    def pressure_seasonal(self, d: date) -> float:
        tags = day_tags(self.cal, d)
        s = 0.0
        if "税期" in tags:
            s += 0.18
        if "大税期" in tags:
            s += 0.28
        if "月末" in tags:
            s += 0.22
        if "季末" in tags:
            s += 0.38
        if "年末" in tags:
            s += 0.55
        if "节前" in tags:
            s += 0.15
        # 跨年前 6 个交易日逐步抬升
        if d.month == 12 and d.day >= 20:
            s += 0.06 * (d.day - 19) / 3
        return s

    def generate(self, n_hist: int = HISTORY_DAYS) -> tuple[list[dict], list[Op]]:
        cal, rng = self.cal, self.rng
        days = cal.last_n(n_hist + 12, self.end)
        ops: list[Op] = []
        hist: list[dict] = []
        p = 0.25
        y10 = 1.62 + rng.uniform(-0.04, 0.04)
        for d in days:
            seas = self.pressure_seasonal(d)
            p = clamp(0.55 * p + 0.45 * (0.22 + seas) + rng.gauss(0, 0.06), 0.0, 1.0)
            # --- 公开市场操作 ---
            demand = 900 + 5200 * p + rng.gauss(0, 450)
            on_amt = max(50.0, round(demand / 10) * 10)
            ops.append(Op("reverse_repo", "隔夜", 1, on_amt, DEFAULT_RATE_ON, d2s(d), d2s(cal.next_trading(d)), "seed"))
            tags = day_tags(cal, d)
            if any(t in tags for t in ("税期", "大税期", "月末", "季末", "年末")) and rng.random() < 0.75:
                amt7 = round(rng.uniform(1500, 4500) * (1 + p) / 100) * 100
                ops.append(Op("reverse_repo", "7天", 7, amt7, r2(DEFAULT_RATE_7D + rng.choice([0, 0, 0.01, 0.02]), 2),
                              d2s(d), d2s(maturity_of(cal, d, 7, "7天")), "seed"))
            if (d.month in (3, 6, 9, 12) and d.day >= 15 and d.day <= 28 and rng.random() < 0.55) or ("节前" in tags and rng.random() < 0.5):
                amt14 = round(rng.uniform(1000, 3500) / 100) * 100
                ops.append(Op("reverse_repo", "14天", 14, amt14, r2(DEFAULT_RATE_7D + 0.05 + rng.choice([0, 0.01]), 2),
                              d2s(d), d2s(maturity_of(cal, d, 14, "14天")), "seed"))
            # --- 资金价格 ---
            dr001 = DEFAULT_RATE_ON - 0.04 + 0.16 * p + rng.gauss(0, 0.012)
            dr007 = DEFAULT_RATE_7D - 0.07 + 0.26 * p + 0.08 * max(0.0, seas - 0.3) + rng.gauss(0, 0.014)
            layer = 0.035 + 0.30 * p ** 2 + 0.10 * max(0.0, seas - 0.2) + abs(rng.gauss(0, 0.012))
            r007 = dr007 + layer
            gc = (dr001 + 0.06 + 1.6 * max(0.0, p - 0.45) ** 1.3 * 2.2 + abs(rng.gauss(0, 0.08))
                  + (0.18 if d.weekday() == 3 else 0.0) + (1.4 if "年末" in tags else 0.0) + (0.6 if "季末" in tags else 0.0))
            y10 = clamp(y10 + rng.gauss(-0.0008, 0.012) + 0.02 * (p - 0.35) / 10, 1.35, 2.2)
            y30 = y10 + 0.38 + rng.gauss(0, 0.012)
            hist.append({
                "date": d2s(d), "dr001": r2(dr001), "dr007": r2(dr007), "r007": r2(r007),
                "shibor_on": r2(dr001 + 0.01 + rng.gauss(0, 0.006)),
                "shibor_1w": r2(dr007 - 0.005 + rng.gauss(0, 0.006)),
                "shibor_3m": r2(1.39 + 0.03 * p + rng.gauss(0, 0.003)),
                "gc001": r2(gc, 3), "cgb_10y": r2(y10), "cgb_30y": r2(y30),
            })
        # --- 中期工具（过去 12 个月）---
        start_m = date(self.end.year - 1, self.end.month, 1)
        cur = start_m
        while cur <= self.end:
            mlf_day = cal.next_trading(date(cur.year, cur.month, 25), include=True)
            if mlf_day <= self.end:
                ops.append(Op("mlf", "1年", 365, float(round(rng.uniform(3000, 9000) / 100) * 100), None,
                              d2s(mlf_day), d2s(maturity_of(cal, mlf_day, 365, "1年")), "seed"))
            for dd, term in ((5, "3个月"), (15, "6个月")):
                od = cal.next_trading(date(cur.year, cur.month, dd), include=True)
                if od <= self.end:
                    td = term_to_days(term)
                    ops.append(Op("outright_repo", term, td, float(round(rng.uniform(4000, 10000) / 500) * 500), None,
                                  d2s(od), d2s(maturity_of(cal, od, td, term)), "seed"))
            cur = (cur.replace(day=28) + timedelta(days=4)).replace(day=1)
        return hist[-n_hist:], ops


# --------------------------------------------------------------------------------------
# 衍生计算
# --------------------------------------------------------------------------------------
def ops_on(ops: list[Op], d: str) -> list[Op]:
    return [o for o in ops if o.op_date == d]


def due_on(ops: list[Op], d: str) -> list[Op]:
    return [o for o in ops if o.maturity_date == d]


def percentile_rank(values: list[float], x: float) -> float:
    if not values:
        return 50.0
    below = sum(1 for v in values if v < x)
    equal = sum(1 for v in values if abs(v - x) < 1e-9)
    return round(100.0 * (below + 0.5 * equal) / len(values), 1)


def regime_of(spread_bp: float, layer_bp: float, pct: float, tags: list[str]) -> tuple[str, str]:
    if layer_bp >= 35:
        return "显著分层", "stratified"
    if any(t in tags for t in ("年末", "季末", "月末")) and (spread_bp >= 8 or pct >= 65):
        return ("跨年趋紧" if "年末" in tags else "跨季趋紧" if "季末" in tags else "跨月趋紧"), "neutral_tight"
    if pct >= 85 or spread_bp >= 20:
        return "偏紧", "tight"
    if pct >= 62:
        return "中性偏紧", "neutral_tight"
    if pct <= 20 and spread_bp <= 0:
        return "宽松", "loose"
    if pct <= 40:
        return "中性偏松", "neutral_loose"
    return "中性", "neutral"


def summarize_other(ops_today: list[Op], all_ops: list[Op], today: date) -> str:
    parts = []
    for o in ops_today:
        if o.tool == "mlf":
            parts.append(f"MLF 投放 {o.amount:.0f} 亿（1年）")
        elif o.tool == "outright_repo":
            parts.append(f"买断式逆回购 {o.amount:.0f} 亿（{o.term}）")
        elif o.tool == "treasury":
            parts.append(f"国债买卖 {o.amount:.0f} 亿")
        elif o.tool == "cbs":
            parts.append(f"央票互换 {o.amount:.0f} 亿")
    # 本月中期工具
    month_prefix = today.strftime("%Y-%m")
    mid = [o for o in all_ops if o.tool in ("mlf", "outright_repo")]
    est = "（估算）" if any(o.source == "seed" for o in mid) else ""
    mlf_m = sum(o.amount for o in mid if o.tool == "mlf" and o.op_date.startswith(month_prefix))
    out_m = sum(o.amount for o in mid if o.tool == "outright_repo" and o.op_date.startswith(month_prefix))
    mlf_due_m = sum(o.amount for o in mid if o.tool == "mlf" and o.maturity_date.startswith(month_prefix))
    if mlf_m or mlf_due_m:
        parts.append(f"本月 MLF 投放 {mlf_m:.0f} 亿 / 到期 {mlf_due_m:.0f} 亿，净 {mlf_m - mlf_due_m:+.0f} 亿{est}")
    if out_m:
        parts.append(f"本月买断式逆回购累计 {out_m:.0f} 亿{est}")
    return "；".join(parts) if parts else "今日无 MLF / 买断式逆回购 / 国债买卖操作"


def build_wall(cal: TradingCalendar, ops: list[Op], today: date) -> list[dict]:
    wall = []
    for d in cal.between(today, today + timedelta(days=WALL_CALENDAR_DAYS)):
        ds = d2s(d)
        items = due_on(ops, ds)
        rr = sum(o.amount for o in items if o.tool == "reverse_repo")
        mlf = sum(o.amount for o in items if o.tool == "mlf")
        outright = sum(o.amount for o in items if o.tool == "outright_repo")
        other = sum(o.amount for o in items if o.tool not in ("reverse_repo", "mlf", "outright_repo"))
        tags = day_tags(cal, d)
        wall.append({
            "date": ds,
            "weekday": WEEKDAYS_CN[d.weekday()],
            "reverse_repo_due": r2(rr, 1),
            "mlf_due": r2(mlf, 1),
            "outright_due": r2(outright + other, 1),
            "total_due": r2(rr + mlf + outright + other, 1),
            "is_tax_period_or_month_end": any(t in tags for t in ("税期", "大税期", "月末", "季末", "年末")),
            "tags": tags,
            "is_trading_day": True,
            "items": [
                {"tool": o.tool, "term": o.term, "amount": o.amount, "rate": o.rate, "op_date": o.op_date,
                 "source": o.source}
                for o in sorted(items, key=lambda x: (-x.amount))
            ],
        })
    return wall


def assemble(cal: TradingCalendar, today: date, series: dict[str, dict[str, float]], ops: list[Op],
             rate_7d: float, status: str, sources: list[SourceReport], notes: list[str]) -> dict:
    days = cal.last_n(HISTORY_DAYS, today)
    hist: list[dict] = []
    spreads: list[float] = []
    for d in days:
        ds = d2s(d)
        s = series.get(ds)
        if not s:
            continue
        # 口径：与市场通行的「公开市场净投放」一致，仅统计逆回购（隔夜/7天/14天）；
        # MLF / 买断式逆回购 在 mlf_and_other 与到期压力墙中单独体现。
        inj = sum(o.amount for o in ops_on(ops, ds) if o.tool == "reverse_repo")
        mat = sum(o.amount for o in due_on(ops, ds) if o.tool == "reverse_repo")
        spread = (s["dr007"] - rate_7d) * 100
        spreads.append(spread)
        hist.append({
            "date": ds,
            "dr001": r2(s["dr001"]), "dr007": r2(s["dr007"]), "r007": r2(s["r007"]),
            "omo_rate_7d": rate_7d,
            "dr007_minus_omo_bp": r2(spread, 1),
            "r007_minus_dr007_bp": r2((s["r007"] - s["dr007"]) * 100, 1),
            "injection": r2(inj, 1), "maturity": r2(mat, 1), "net_injection": r2(inj - mat, 1),
            "shibor_on": r2(s["shibor_on"]), "gc001": r2(s["gc001"], 3),
            "cgb_10y": r2(s["cgb_10y"]), "cgb_30y": r2(s["cgb_30y"]),
            "tightness_percentile": percentile_rank(spreads[-HISTORY_DAYS:], spread),
        })
    if not hist:
        raise RuntimeError("历史序列为空")
    last = hist[-1]
    trading_date = last["date"]
    s_today = series[trading_date]
    td_ops = ops_on(ops, trading_date)
    rr_today = [o for o in td_ops if o.tool == "reverse_repo"]
    inj7 = sum(o.amount for o in rr_today if o.term_days == 7)
    inj14 = sum(o.amount for o in rr_today if o.term_days == 14)
    inj_on = sum(o.amount for o in rr_today if o.term_days == 1)
    tags = day_tags(cal, s2d(trading_date))
    pct = percentile_rank([h["dr007_minus_omo_bp"] for h in hist], last["dr007_minus_omo_bp"])
    label, level = regime_of(last["dr007_minus_omo_bp"], last["r007_minus_dr007_bp"], pct, tags)
    snapshot = {
        "meta": {
            "updated_at": now_bj().isoformat(timespec="seconds"),
            "trading_date": trading_date,
            "data_source_status": status,
            "schema_version": SCHEMA_VERSION,
            "generator": GENERATOR,
            "run_slot": run_slot(now_bj()),
            "sources": [asdict(s) for s in sources],
            "notes": notes,
        },
        "daily_omo": {
            "injection_7d": r2(inj7, 1),
            "injection_14d": r2(inj14, 1),
            "rate_7d": rate_7d,  # 政策利率口径；多重价位中标的实际利率见 operations[].rate
            "maturity_today": last["maturity"],
            "net_injection": last["net_injection"],
            "mlf_and_other": summarize_other(td_ops, ops, s2d(trading_date)),
            "injection_on": r2(inj_on, 1),
            "rate_on": DEFAULT_RATE_ON,
            "total_injection": last["injection"],
            "operations": [
                {k: v for k, v in asdict(o).items() if k not in ("source", "ref")}
                for o in sorted(td_ops, key=lambda x: x.term_days)
            ],
        },
        "money_market": {
            "dr007": last["dr007"],
            "r007": last["r007"],
            "dr007_minus_omo_bp": last["dr007_minus_omo_bp"],
            "r007_minus_dr007_bp": last["r007_minus_dr007_bp"],
            "shibor_on": r2(s_today["shibor_on"]),
            "shibor_1w": r2(s_today["shibor_1w"]),
            "shibor_3m": r2(s_today["shibor_3m"]),
            "gc001_close": r2(s_today["gc001"], 3),
            "cgb_10y": r2(s_today["cgb_10y"]),
            "cgb_30y": r2(s_today["cgb_30y"]),
            "tightness_percentile": pct,
            "dr001": last["dr001"],
            "dr001_minus_on_bp": r2((last["dr001"] - DEFAULT_RATE_ON) * 100, 1),
            "regime_label": label,
            "regime_level": level,
        },
        "maturity_wall_30d": build_wall(cal, ops, s2d(trading_date)),
        "history_60d": hist,
    }
    return snapshot


def run_slot(t: datetime) -> str:
    hm = t.hour * 100 + t.minute
    if hm < 930:
        return "09:22 首发"
    if hm < 1100:
        return "09:35 校验"
    if hm < 1500:
        return "11:35 午间"
    return "17:15 收盘"


# --------------------------------------------------------------------------------------
# 校验
# --------------------------------------------------------------------------------------
RANGES = {
    "dr007": (0.2, 8.0), "r007": (0.2, 12.0), "shibor_on": (0.1, 8.0), "shibor_1w": (0.1, 8.0),
    "shibor_3m": (0.1, 8.0), "gc001_close": (0.0, 40.0), "cgb_10y": (0.5, 6.0), "cgb_30y": (0.5, 6.5),
    "tightness_percentile": (0, 100),
}


def validate(snap: dict) -> list[str]:
    errs: list[str] = []
    for k in ("meta", "daily_omo", "money_market", "maturity_wall_30d", "history_60d"):
        if k not in snap:
            errs.append(f"缺少顶层字段 {k}")
    if errs:
        return errs
    if snap["meta"]["data_source_status"] not in ("live", "fallback"):
        errs.append("data_source_status 非法")
    mm = snap["money_market"]
    for k, (lo, hi) in RANGES.items():
        v = mm.get(k)
        if not isinstance(v, (int, float)) or math.isnan(v) or not (lo <= v <= hi):
            errs.append(f"money_market.{k}={v} 超出合理区间 [{lo},{hi}]")
    om = snap["daily_omo"]
    for k in ("injection_7d", "injection_14d", "maturity_today"):
        v = om.get(k)
        if not isinstance(v, (int, float)) or v < 0 or v > 60000:
            errs.append(f"daily_omo.{k}={v} 非法")
    if abs(om.get("net_injection", 0)) > 60000:
        errs.append("net_injection 量级异常")
    if len(snap["history_60d"]) < 20:
        errs.append(f"history_60d 仅 {len(snap['history_60d'])} 条")
    dates = [h["date"] for h in snap["history_60d"]]
    if dates != sorted(dates):
        errs.append("history_60d 未按日期升序")
    if not snap["maturity_wall_30d"]:
        errs.append("maturity_wall_30d 为空")
    for w in snap["maturity_wall_30d"]:
        if abs(w["total_due"] - (w["reverse_repo_due"] + w["mlf_due"] + w.get("outright_due", 0))) > 1:
            errs.append(f"{w['date']} total_due 与分项不一致")
            break
    return errs


def write_atomic(path: Path, obj: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False, indent=1), "utf-8")
    tmp.replace(path)


# --------------------------------------------------------------------------------------
# Webhook 推送（飞书 / 企业微信 / Server酱 / 通用 JSON）
# --------------------------------------------------------------------------------------
def evaluate_alerts(snap: dict) -> list[str]:
    om, mm = snap["daily_omo"], snap["money_market"]
    drain = float(os.environ.get("ALERT_NET_DRAIN", "3000"))
    dr_bp = float(os.environ.get("ALERT_DR_OMO_BP", "20"))
    layer_bp = float(os.environ.get("ALERT_LAYER_BP", "35"))
    hits = []
    if om["net_injection"] <= -drain:
        hits.append(f"单日净回笼 {-om['net_injection']:.0f} 亿 > {drain:.0f} 亿")
    if mm["dr007_minus_omo_bp"] >= dr_bp:
        hits.append(f"DR007 高于 7D OMO {mm['dr007_minus_omo_bp']:.1f}BP ≥ {dr_bp:.0f}BP")
    if mm["r007_minus_dr007_bp"] >= layer_bp:
        hits.append(f"R007-DR007 分层 {mm['r007_minus_dr007_bp']:.1f}BP ≥ {layer_bp:.0f}BP")
    return hits


def push_webhook(url: str, title: str, body: str) -> None:
    host = urllib.parse.urlparse(url).netloc
    if "feishu" in host or "larksuite" in host:
        payload: Any = {"msg_type": "text", "content": {"text": f"{title}\n{body}"}}
    elif "qyapi.weixin.qq.com" in host:
        payload = {"msgtype": "markdown", "markdown": {"content": f"**{title}**\n{body}"}}
    elif "ftqq.com" in host:
        http_get(url, method="POST", data={"title": title, "desp": body}, retries=1)
        return
    else:
        payload = {"title": title, "text": body}
    req = urllib.request.Request(url, data=json.dumps(payload, ensure_ascii=False).encode(), method="POST",
                                 headers={"Content-Type": "application/json", "User-Agent": UA})
    with urllib.request.urlopen(req, timeout=HTTP_TIMEOUT) as r:
        r.read()


def maybe_notify(snap: dict) -> None:
    url = os.environ.get("ALERT_WEBHOOK_URL", "").strip()
    if not url:
        return
    hits = evaluate_alerts(snap)
    if not hits:
        log("未触发预警阈值")
        return
    key = snap["meta"]["trading_date"] + "|" + "|".join(sorted(hits))
    state = {}
    if ALERT_STATE_PATH.exists():
        try:
            state = json.loads(ALERT_STATE_PATH.read_text("utf-8"))
        except Exception:  # noqa: BLE001
            state = {}
    if state.get("last_key") == key:
        log("预警已推送过，跳过")
        return
    om, mm = snap["daily_omo"], snap["money_market"]
    body = "\n".join(
        [f"⚠ {h}" for h in hits]
        + [
            f"交易日 {snap['meta']['trading_date']}｜{mm.get('regime_label', '')}",
            f"净投放 {om['net_injection']:+.0f} 亿（投放 {om.get('total_injection', 0):.0f} / 到期 {om['maturity_today']:.0f}）",
            f"DR007 {mm['dr007']:.4f}%（{mm['dr007_minus_omo_bp']:+.1f}BP）｜R007 {mm['r007']:.4f}%｜GC001 {mm['gc001_close']:.3f}%",
        ]
    )
    try:
        push_webhook(url, "【流动性雷达】红线预警", body)
        ALERT_STATE_PATH.parent.mkdir(parents=True, exist_ok=True)
        ALERT_STATE_PATH.write_text(json.dumps({"last_key": key, "at": now_bj().isoformat()}), "utf-8")
        log("Webhook 推送成功")
    except Exception as e:  # noqa: BLE001
        gh_warning(f"Webhook 推送失败：{e}")


# --------------------------------------------------------------------------------------
# 主流程
# --------------------------------------------------------------------------------------
def load_previous() -> Optional[dict]:
    if OUT_PATH.exists():
        try:
            return json.loads(OUT_PATH.read_text("utf-8"))
        except Exception:  # noqa: BLE001
            return None
    return None


def run_seed(cal: TradingCalendar) -> tuple[dict, dict]:
    today = cal.prev_trading(now_bj().date(), include=True)
    model = SeedModel(cal, today)
    hist, ops = model.generate()
    series = {h["date"]: h for h in hist}
    sources = [SourceReport("seed", "离线模拟种子（SeedModel）", "fallback", "沙箱/离线环境自动生成，仅用于界面渲染与演示")]
    notes = ["当前为模拟种子数据：数值依据真实金融逻辑（税期/月末/年末季节性、隔夜+7天+14天操作框架）生成，非实盘数据。"]
    snap = assemble(cal, today, series, ops, DEFAULT_RATE_7D, "fallback", sources, notes)
    ledger = {"ops": [asdict(o) for o in ops], "parsed_refs": [], "updated_at": now_bj().isoformat(timespec="seconds"),
              "mode": "seed"}
    return snap, ledger


def run_live(cal: TradingCalendar, strict: bool) -> tuple[dict, dict]:
    now = now_bj()
    today = cal.prev_trading(now.date(), include=True)
    start = cal.last_n(HISTORY_DAYS + 5, today)[0] - timedelta(days=3)
    sources: list[SourceReport] = []
    notes: list[str] = []
    prev = load_previous()
    prev_hist = {h["date"]: h for h in (prev or {}).get("history_60d", [])} if prev and prev.get("meta", {}).get("data_source_status") == "live" else {}

    def attempt(key: str, name: str, fn: Callable[[], Any]) -> tuple[Any, SourceReport]:
        rep = SourceReport(key, name)
        try:
            val = fn()
            rep.status = "live"
            return val, rep
        except Exception as e:  # noqa: BLE001
            rep.status = "error"
            rep.note = str(e)[:160]
            log(f"✗ {name}: {rep.note}")
            return None, rep

    dr, rep_dr = attempt("dr", "中国货币网 DR001/DR007 加权", fetch_dr_series)
    fr, rep_fr = attempt("fr", "回购定盘利率 FR007（R007 代理）", lambda: fetch_fr_series(start, today))
    if rep_fr.status == "live":
        rep_fr.status = "proxy"
        rep_fr.note = "全市场 R007 加权无稳定公开接口，以 FR007 定盘利率代理"
    sh, rep_sh = attempt("shibor", "中国货币网 Shibor", lambda: fetch_shibor(start, today))
    cgb, rep_cgb = attempt("cgb", "东方财富/akshare 10Y·30Y 国债收益率", lambda: fetch_cgb(start))
    gc, rep_gc = attempt("gc001", "新浪/腾讯 GC001(204001)", fetch_gc001)

    # --- 公开市场操作台账 ---
    ledger = load_ledger()
    if ledger.get("mode") == "seed":  # 首次从种子切换到实盘：清空模拟逆回购台账
        ledger = {"ops": [o for o in ledger.get("ops", []) if o.get("tool") in ("mlf", "outright_repo")],
                  "parsed_refs": []}
    existing = ledger_ops(ledger)
    new_ops, rep_omo = None, SourceReport("omo", "人民银行 公开市场业务交易公告")
    try:
        new_ops, n = scrape_pboc_ops(cal, start, ledger)
        rep_omo.status = "live"
        rep_omo.note = f"本次新解析 {n} 篇公告"
    except Exception as e:  # noqa: BLE001
        rep_omo.status = "error"
        rep_omo.note = str(e)[:160]
        log(f"✗ 公开市场公告: {e}")
    merged: dict[str, Op] = {o.key(): o for o in existing}
    for o in new_ops or []:
        merged[o.key()] = o
    manual = load_manual_ops(cal)
    for o in manual:
        merged[o.key()] = o
    ops = list(merged.values())
    # 中期工具：若无官方/手工记录，保留模拟估算并显式标注
    live_tools = {o.tool for o in ops if o.source in ("pboc", "manual")}
    seed_mid = [o for o in ops if o.source == "seed" and o.tool in ("mlf", "outright_repo") and o.tool not in live_tools]
    if seed_mid:
        notes.append("MLF / 买断式逆回购到期暂按估算台账（items.source = seed）展示，可在 data/manual_ops.json 补录官方数据以替换。")
    ops = [o for o in ops if o.source != "seed" or o in seed_mid]
    if not seed_mid and not any(o.tool in ("mlf", "outright_repo") for o in ops):
        # 首次实盘运行且无种子中期工具：用模型补一份估算台账
        _, sim_ops = SeedModel(cal, today).generate(5)
        est = [o for o in sim_ops if o.tool in ("mlf", "outright_repo")]
        ops.extend(est)
        notes.append("MLF / 买断式逆回购到期为模型估算（items.source = seed），建议在 data/manual_ops.json 录入官方数据。")
    sources.extend([rep_omo, rep_dr, rep_fr, rep_sh, rep_cgb, rep_gc])

    # --- 拼装逐日序列（逐字段降级：实时 → 上一版快照 → 代理/前值）---
    days = cal.last_n(HISTORY_DAYS, today)
    series: dict[str, dict[str, float]] = {}
    last_vals: dict[str, float] = {}
    proxy_flags: set[str] = set()
    for d in days:
        ds = d2s(d)
        ph = prev_hist.get(ds, {})
        row: dict[str, float] = {}

        def pick(name: str, live_val: Optional[float], prev_key: str, proxy: Optional[float] = None) -> None:
            if live_val is not None and not math.isnan(live_val):
                row[name] = live_val
            elif prev_key in ph:
                row[name] = ph[prev_key]
            elif proxy is not None:
                row[name] = proxy
                proxy_flags.add(name)
            elif name in last_vals:
                row[name] = last_vals[name]
            if name in row:
                last_vals[name] = row[name]

        drd = (dr or {}).get(ds, {})
        frd = (fr or {}).get(ds, {})
        shd = (sh or {}).get(ds, {})
        cgd = (cgb or {}).get(ds, {})
        pick("dr001", drd.get("dr001"), "dr001", shd.get("on"))
        pick("dr007", drd.get("dr007"), "dr007", shd.get("1w"))
        dr7 = row.get("dr007")
        pick("r007", frd.get("fr007"), "r007", (dr7 + 0.05) if dr7 else None)
        pick("shibor_on", shd.get("on"), "shibor_on", row.get("dr001"))
        pick("shibor_1w", shd.get("1w"), "shibor_1w", dr7)
        pick("shibor_3m", shd.get("3m"), "shibor_3m", 1.40)
        pick("gc001", (gc or {}).get(ds), "gc001", (row.get("dr001", 1.3) + 0.12))
        pick("cgb_10y", cgd.get("10y"), "cgb_10y", None)
        pick("cgb_30y", cgd.get("30y"), "cgb_30y", None)
        if all(k in row for k in ("dr001", "dr007", "r007", "shibor_on", "shibor_1w", "shibor_3m", "gc001", "cgb_10y", "cgb_30y")):
            series[ds] = row
        elif "dr007" in row:
            # 缺国债等慢变量时以近似值补全，避免整天丢失
            row.setdefault("cgb_10y", last_vals.get("cgb_10y", 1.6))
            row.setdefault("cgb_30y", last_vals.get("cgb_30y", 2.0))
            series[ds] = row
    if proxy_flags:
        notes.append("以下字段部分日期使用代理值：" + "、".join(sorted(proxy_flags)))
        for s in sources:
            if s.key == "gc001" and "gc001" in proxy_flags and s.status == "error":
                s.status = "proxy"
                s.note = "行情源均不可达，GC001 以 DR001+12BP 近似"
    # 当日数据尚未发布（如 09:22 早于 DR 加权发布），用最近值补当日行
    tds = d2s(today)
    if tds not in series and series:
        last_ds = max(series)
        series[tds] = dict(series[last_ds])
        notes.append(f"{tds} 资金价格尚未发布，暂沿用 {last_ds} 数据；操作数据为当日实时。")

    core_live = rep_dr.status == "live" and rep_omo.status == "live"
    status = "live" if core_live else "fallback"
    if not core_live:
        if strict:
            raise SystemExit("核心数据源（DR007 / 公开市场操作）不可用，--mode live 退出")
        if not series:
            log("实时数据完全不可用，回退到种子模型")
            return run_seed(cal)
        notes.append("核心数据源部分不可用，已使用上一版快照或代理值降级。")
    snap = assemble(cal, today, series, ops, DEFAULT_RATE_7D, status, sources, notes)
    ledger_out = {
        "ops": [asdict(o) for o in sorted(ops, key=lambda x: (x.op_date, x.tool, x.term_days))
                if o.maturity_date >= d2s(today - timedelta(days=120)) or o.op_date >= d2s(today - timedelta(days=120))],
        "parsed_refs": ledger.get("parsed_refs", []),
        "updated_at": now.isoformat(timespec="seconds"),
        "mode": "live",
    }
    return snap, ledger_out


def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(description="PBOC Liquidity Radar data pipeline")
    ap.add_argument("--mode", choices=("auto", "live", "seed"), default="auto")
    ap.add_argument("--output", default=str(OUT_PATH))
    ap.add_argument("--notify", action="store_true", help="触发阈值时推送 ALERT_WEBHOOK_URL")
    ap.add_argument("--offline", action="store_true", help="禁止任何网络请求（等价于 seed）")
    args = ap.parse_args(argv)

    out_path = Path(args.output)
    offline = args.offline or args.mode == "seed"
    cal = TradingCalendar.load(allow_network=not offline)
    log(f"交易日历来源：{cal.source}；模式：{args.mode}")

    try:
        if offline:
            snap, ledger = run_seed(cal)
        else:
            snap, ledger = run_live(cal, strict=args.mode == "live")
    except SystemExit:
        raise
    except Exception as e:  # noqa: BLE001
        gh_warning(f"实时管线异常，降级为种子数据：{e}")
        snap, ledger = run_seed(cal)

    errs = validate(snap)
    if errs:
        for e in errs:
            gh_warning("校验失败：" + e)
        prev = load_previous()
        if prev and not validate(prev):
            log("保留上一版有效 JSON，不覆盖。")
            return 0
        log("无可用上一版，改写入种子数据。")
        snap, ledger = run_seed(cal)
        errs = validate(snap)
        if errs:
            gh_warning("种子数据也未通过校验：" + "; ".join(errs))
            return 1

    write_atomic(out_path, snap)
    write_atomic(LEDGER_PATH, ledger)
    mm, om = snap["money_market"], snap["daily_omo"]
    log(
        f"✓ 写入 {out_path.relative_to(ROOT) if out_path.is_relative_to(ROOT) else out_path} ｜ {snap['meta']['trading_date']} "
        f"｜ {snap['meta']['data_source_status']} ｜ 净投放 {om['net_injection']:+.0f} 亿 ｜ DR007 {mm['dr007']:.4f}% "
        f"({mm['dr007_minus_omo_bp']:+.1f}BP) ｜ 分位 {mm['tightness_percentile']:.0f}% ｜ {mm['regime_label']}"
    )
    if args.notify:
        maybe_notify(snap)
    return 0


if __name__ == "__main__":
    sys.exit(main())
