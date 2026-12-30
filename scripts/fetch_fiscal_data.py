#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
中国财政与地方债全景雷达 — 数据采集与标准化管线
=================================================

输出：public/data/fiscal_latest.json（前端唯一财政数据契约）
缓存：data/mof_cache.json（已解析的财政部月度公告缓存，避免重复抓取）
覆盖：data/provincial_overrides.csv（31 省市手动校对 / 增量覆盖表）

数据源与降级顺序（任意接口异常逐项降级，不中断整体产出）：
  1. 财政部国库司 gks.mof.gov.cn 月度「财政收支情况」公告解析
       → 全国一般公共预算收支、税收/非税、五大税种、政府性基金收支、卖地收入 + 近 24 个月时序
  2. akshare `macro_china_fiscal_revenue`
       → 全国一般公共预算收入累计及同比备援
  3. 可插拔省级财政厅解析器注册表（PROVINCIAL_PARSERS）
       → 预留接口，接入各省财政厅月报后自动覆盖基线
  4. data/provincial_overrides.csv
       → 人工校对覆盖表（最高优先级，填入即覆盖并重算所有衍生比率）
  5. 高精度财政基线模型（seed）
       → 当联网不可用或省级/地方债到期明细无公开统一接口时提供符合中国真实量级与区域特征的完整数据

运行模式：
  --mode auto （默认）尽力抓取财政部实盘并合并 CSV 覆盖与基线；
  --mode live 同 auto，但全国两本账核心字段未能获取实盘时以非零退出；
  --mode seed 完全离线生成 24 月全国时序 + 31 省市 + 地方债到期模拟种子数据。
"""
from __future__ import annotations

import argparse
import csv
import html as htmllib
import json
import math
import os
import random
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable, Optional

ROOT = Path(__file__).resolve().parents[1]
OUT_PATH = ROOT / "public" / "data" / "fiscal_latest.json"
CACHE_PATH = ROOT / "data" / "mof_cache.json"
OVERRIDES_PATH = ROOT / "data" / "provincial_overrides.csv"
ALERT_STATE_PATH = ROOT / "data" / "fiscal_alert_state.json"

BJT = timezone(timedelta(hours=8))
HTTP_TIMEOUT = float(os.environ.get("FISCAL_HTTP_TIMEOUT", "12"))

# 2026 年中央及全国预算基准（亿元，可在仓库 Variables 中覆盖）
BUDGET_GENERAL_REV = float(os.environ.get("FISCAL_BUDGET_REV", "226800"))
BUDGET_GENERAL_EXP = float(os.environ.get("FISCAL_BUDGET_EXP", "298500"))
QUOTA_NEW_SPECIAL = float(os.environ.get("FISCAL_QUOTA_SPECIAL", "44000"))
QUOTA_NEW_GENERAL = float(os.environ.get("FISCAL_QUOTA_GENERAL", "8000"))
NOMINAL_GDP_ANNUAL = float(os.environ.get("FISCAL_NOMINAL_GDP", "1420000"))

MOF_LIST_BASE = "https://gks.mof.gov.cn/tongjishuju/"
UA = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)


def now_bjt() -> datetime:
    override = os.environ.get("FISCAL_NOW")
    if override:
        return datetime.fromisoformat(override).replace(tzinfo=BJT)
    return datetime.now(BJT)


def warn(msg: str) -> None:
    prefix = "::warning::" if os.environ.get("GITHUB_ACTIONS") else "WARNING: "
    print(f"{prefix}{msg}", file=sys.stderr)


def http_get(url: str, timeout: float = HTTP_TIMEOUT) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "zh-CN,zh;q=0.9"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        raw = r.read()
    for enc in ("utf-8", "gb18030"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", "ignore")


# --------------------------------------------------------------------------------------
# 财政部月度「财政收支情况」解析器
# --------------------------------------------------------------------------------------
RE_PERIOD = re.compile(r"(20\d{2})\s*年\s*(?:(1-\d{1,2})月|(前三季度)|(上半年)|(一季度))")
RE_AMT_YOY = re.compile(r"([0-9]+(?:\.[0-9]+)?)\s*亿元[，,]?\s*同比(增长|下降|持平|零增长)\s*([0-9]+(?:\.[0-9]+)?)?%?")


def _parse_signed_yoy(direction: str, num_str: Optional[str]) -> float:
    if direction in ("持平", "零增长") or not num_str:
        return 0.0
    v = float(num_str)
    return -v if direction == "下降" else v


def _extract_pair(text: str, pattern: str) -> Optional[tuple[float, float]]:
    m = re.search(pattern + r"[^。；\n]{0,20}?" + RE_AMT_YOY.pattern, text)
    if not m:
        return None
    amt = float(m.group(1))
    yoy = _parse_signed_yoy(m.group(2), m.group(3))
    return round(amt, 1), round(yoy, 2)


def _period_to_ym(title: str) -> Optional[tuple[int, int, str]]:
    m = RE_PERIOD.search(title)
    if not m:
        return None
    year = int(m.group(1))
    if m.group(2):
        end_m = int(m.group(2).split("-")[1])
        label = f"{year}年1-{end_m}月"
    elif m.group(3):
        end_m = 9
        label = f"{year}年1-9月"
    elif m.group(4):
        end_m = 6
        label = f"{year}年1-6月"
    elif m.group(5):
        end_m = 3
        label = f"{year}年1-3月"
    else:
        return None
    return year, end_m, label


def parse_mof_article(url: str, title: str, html_text: str) -> Optional[dict[str, Any]]:
    ym = _period_to_ym(title)
    if not ym:
        return None
    year, month, period_label = ym
    body = re.sub(r"</?(p|div|br|tr|li)[^>]*>", "\n", html_text, flags=re.I)
    body = htmllib.unescape(re.sub(r"<[^>]+>", "", body))
    compact = "\n".join(re.sub(r"\s+", "", ln) for ln in body.splitlines() if ln.strip())

    gen_rev = _extract_pair(compact, r"全国一般公共预算收入")
    tax_rev = _extract_pair(compact, r"(?:全国)?税收收入")
    non_tax = _extract_pair(compact, r"非税收入")
    gen_exp = _extract_pair(compact, r"全国一般公共预算支出")
    fund_rev = _extract_pair(compact, r"全国政府性基金预算收入")
    fund_exp = _extract_pair(compact, r"全国政府性基金预算支出")
    land_rev = _extract_pair(compact, r"国有土地使用权出让收入")

    if not gen_rev or not gen_exp:
        return None

    taxes: list[dict[str, Any]] = []
    for label, pat in (
        ("增值税", r"国内增值税"),
        ("企业所得税", r"企业所得税"),
        ("个人所得税", r"个人所得税"),
        ("消费税", r"国内消费税"),
        ("印花税", r"印花税"),
    ):
        pair = _extract_pair(compact, pat)
        if pair:
            taxes.append({"name": label, "amount_ytd": pair[0], "yoy": pair[1]})

    return {
        "url": url,
        "year": year,
        "month": month,
        "ym": f"{year:04d}-{month:02d}",
        "period": period_label,
        "general_rev_ytd": gen_rev[0],
        "general_rev_yoy": gen_rev[1],
        "tax_rev_ytd": tax_rev[0] if tax_rev else round(gen_rev[0] * 0.83, 1),
        "tax_rev_yoy": tax_rev[1] if tax_rev else gen_rev[1],
        "non_tax_rev_ytd": non_tax[0] if non_tax else round(gen_rev[0] - (tax_rev[0] if tax_rev else gen_rev[0] * 0.83), 1),
        "non_tax_yoy": non_tax[1] if non_tax else 0.0,
        "general_exp_ytd": gen_exp[0],
        "general_exp_yoy": gen_exp[1],
        "fund_rev_ytd": fund_rev[0] if fund_rev else None,
        "fund_rev_yoy": fund_rev[1] if fund_rev else None,
        "fund_exp_ytd": fund_exp[0] if fund_exp else None,
        "fund_exp_yoy": fund_exp[1] if fund_exp else None,
        "land_sales_ytd": land_rev[0] if land_rev else None,
        "land_sales_yoy": land_rev[1] if land_rev else None,
        "tax_breakdown": taxes,
    }


def fetch_mof_releases(max_pages: int = 3) -> tuple[dict[str, dict[str, Any]], int, str]:
    """抓取财政部国库司月度财政收支公告列表，增量缓存至 data/mof_cache.json。"""
    cache: dict[str, dict[str, Any]] = {}
    if CACHE_PATH.exists():
        try:
            cache = json.loads(CACHE_PATH.read_text("utf-8"))
        except Exception:
            cache = {}

    links: list[tuple[str, str]] = []
    for p in range(max_pages):
        page_url = MOF_LIST_BASE + ("index.htm" if p == 0 else f"index_{p}.htm")
        try:
            html_text = http_get(page_url)
        except Exception as e:
            if p == 0:
                return cache, 0, f"财政部列表页访问失败：{e}"
            break
        for href, title in re.findall(r'href="([^"]*\.htm)"[^>]*>([^<]*财政收支情况[^<]*)<', html_text):
            full_url = urllib.parse.urljoin(page_url, href.strip())
            links.append((full_url, htmllib.unescape(title).strip()))

    if not links:
        return cache, 0, "未在财政部页面匹配到月度公告链接"

    parsed_new = 0
    for url, title in links:
        ym = _period_to_ym(title)
        if not ym:
            continue
        key = f"{ym[0]:04d}-{ym[1]:02d}"
        if key in cache and cache[key].get("url") == url and cache[key].get("tax_breakdown"):
            continue
        try:
            art_html = http_get(url)
            rec = parse_mof_article(url, title, art_html)
            if rec:
                cache[key] = rec
                parsed_new += 1
        except Exception as e:
            warn(f"解析财政部公告失败 {title}: {e}")
        # 最多保留最近 30 条，避免初次全量抓太慢
        if len(cache) >= 28 and parsed_new >= 14:
            break

    if parsed_new > 0:
        CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
        CACHE_PATH.write_text(json.dumps(cache, ensure_ascii=False, indent=2), "utf-8")

    return cache, parsed_new, ""


def fetch_akshare_fiscal_rev() -> dict[str, tuple[float, float]]:
    """备援：akshare 全国一般公共预算收入累计与同比。返回 { 'YYYY-MM': (ytd, yoy) }"""
    try:
        import akshare as ak  # type: ignore

        df = ak.macro_china_fiscal_revenue()
        out: dict[str, tuple[float, float]] = {}
        for _, row in df.tail(36).iterrows():
            m = re.search(r"(20\d{2})年(\d{1,2})月", str(row.get("月份", "")))
            if not m:
                continue
            ym = f"{int(m.group(1)):04d}-{int(m.group(2)):02d}"
            ytd = float(row["累计"])
            yoy = float(row["累计-同比增长"])
            if math.isfinite(ytd) and math.isfinite(yoy):
                out[ym] = (round(ytd, 1), round(yoy, 2))
        return out
    except Exception:
        return {}


# --------------------------------------------------------------------------------------
# 可插拔省级财政厅解析器注册表（扩展点）
# --------------------------------------------------------------------------------------
ProvincialParser = Callable[[str], Optional[dict[str, Any]]]
PROVINCIAL_PARSERS: dict[str, ProvincialParser] = {}


def register_provincial_parser(code: str, fn: ProvincialParser) -> None:
    """外部模块或扩展脚本可调用此函数注册某省财政厅实时解析器。"""
    PROVINCIAL_PARSERS[code.upper()] = fn


# --------------------------------------------------------------------------------------
# 31 省市真实量级基线（1-11 月参考量级，用于 seed / 无省级接口时的完整渲染）
# (code, name, region, key_debt, rev_ytd, rev_yoy, tax_ratio, exp_ytd, exp_yoy, land_ytd, sp_quota, sp_prog, refi_ytd)
# --------------------------------------------------------------------------------------
PROVINCE_BASELINES: list[tuple[Any, ...]] = [
    ("GD", "广东", "东部", False, 12480, 1.8, 77.6, 16240, 1.2, 3120, 4120, 96.4, 2480),
    ("JS", "江苏", "东部", False, 9160, 2.4, 79.4, 13450, 1.6, 3680, 3250, 95.8, 2240),
    ("ZJ", "浙江", "东部", False, 7980, 2.9, 82.1, 10860, 2.1, 3450, 2980, 97.2, 1620),
    ("SH", "上海", "东部", False, 7740, 3.8, 86.2, 8290, 2.6, 1480, 760, 94.5, 520),
    ("SD", "山东", "东部", False, 6920, 3.1, 71.5, 11420, 1.9, 2540, 3760, 96.1, 2650),
    ("BJ", "北京", "东部", False, 6080, 4.1, 87.4, 7260, 3.0, 1360, 920, 93.2, 610),
    ("SC", "四川", "西部", False, 5120, 3.4, 67.8, 11850, 2.3, 1890, 2580, 94.6, 2180),
    ("HA", "河南", "中部", False, 4060, 1.6, 65.4, 10120, 0.9, 1240, 2420, 91.8, 2340),
    ("HE", "河北", "东部", False, 3980, 2.1, 66.8, 8840, 1.4, 1120, 2160, 93.5, 1890),
    ("AH", "安徽", "中部", False, 3760, 3.6, 70.2, 7920, 2.5, 1420, 2040, 95.2, 1380),
    ("HB", "湖北", "中部", False, 3620, 4.2, 71.8, 8480, 2.8, 1350, 2120, 94.1, 1650),
    ("FJ", "福建", "东部", False, 3380, 1.9, 72.4, 5420, 1.5, 1180, 1840, 95.0, 1120),
    ("HN", "湖南", "中部", False, 3190, 1.4, 64.9, 8560, 0.8, 1060, 1860, 90.4, 2260),
    ("SX", "山西", "中部", False, 3140, -1.8, 72.6, 5480, 0.6, 480, 960, 88.7, 940),
    ("SN", "陕西", "西部", False, 3120, 2.2, 73.8, 6580, 1.7, 790, 1240, 91.2, 1280),
    ("NM", "内蒙古", "西部", True, 2940, 3.1, 74.2, 6240, 2.4, 340, 720, 89.5, 1480),
    ("JX", "江西", "中部", False, 2860, 1.7, 67.5, 6720, 1.1, 860, 1620, 92.6, 1320),
    ("LN", "辽宁", "东北", True, 2680, 2.6, 68.4, 6120, 1.8, 410, 890, 88.2, 1640),
    ("CQ", "重庆", "西部", True, 2340, 2.1, 63.8, 5260, 1.5, 760, 1180, 90.8, 2120),
    ("XJ", "新疆", "西部", False, 2180, 6.2, 68.9, 5940, 3.8, 460, 1080, 93.4, 1180),
    ("GZ", "贵州", "西部", True, 1980, 2.3, 62.4, 5780, 1.2, 420, 780, 86.5, 2460),
    ("YN", "云南", "西部", True, 1960, 1.5, 64.1, 6150, 0.9, 390, 840, 85.8, 1980),
    ("TJ", "天津", "东部", True, 1940, 2.8, 70.6, 3120, 1.6, 360, 680, 89.1, 1860),
    ("GX", "广西", "西部", True, 1640, 1.2, 61.8, 5680, 0.7, 350, 860, 87.3, 1740),
    ("HL", "黑龙江", "东北", True, 1320, 1.9, 63.2, 5420, 1.4, 210, 620, 84.6, 1380),
    ("JL", "吉林", "东北", True, 1060, 2.4, 64.5, 4120, 1.5, 190, 560, 86.1, 1420),
    ("GS", "甘肃", "西部", True, 970, 3.2, 65.8, 4280, 2.1, 220, 540, 87.9, 1260),
    ("HI", "海南", "东部", False, 860, 3.5, 76.2, 2040, 2.2, 340, 480, 92.4, 420),
    ("NX", "宁夏", "西部", True, 485, 2.0, 66.1, 1620, 1.3, 110, 240, 85.4, 580),
    ("QH", "青海", "西部", True, 365, 2.5, 68.2, 2060, 1.8, 75, 210, 84.2, 460),
    ("XZ", "西藏", "西部", False, 245, 7.8, 69.5, 2580, 5.2, 65, 190, 91.0, 180),
]


def load_csv_overrides() -> dict[str, dict[str, Any]]:
    if not OVERRIDES_PATH.exists():
        return {}
    out: dict[str, dict[str, Any]] = {}
    raw_lines = [ln for ln in OVERRIDES_PATH.read_text("utf-8").splitlines() if ln.strip() and not ln.lstrip().startswith("#")]
    if not raw_lines:
        return {}
    reader = csv.DictReader(raw_lines)
    num_fields = (
        "general_rev_ytd",
        "general_rev_yoy",
        "tax_rev_ytd",
        "general_exp_ytd",
        "general_exp_yoy",
        "land_sales_ytd",
        "special_bond_issued",
        "special_bond_quota",
        "refinancing_bond_issued",
    )
    for row in reader:
        code = (row.get("code") or "").strip().upper()
        if not code:
            continue
        item: dict[str, Any] = {}
        for k in num_fields:
            v = (row.get(k) or "").strip()
            if v:
                try:
                    item[k] = float(v)
                except ValueError:
                    warn(f"provincial_overrides.csv 数值无效 {code}.{k}={v}")
        kd = (row.get("is_key_debt_province") or "").strip().lower()
        if kd in ("true", "1", "yes"):
            item["is_key_debt_province"] = True
        elif kd in ("false", "0", "no"):
            item["is_key_debt_province"] = False
        if (row.get("note") or "").strip():
            item["note"] = row["note"].strip()
        if item:
            out[code] = item
    return out


def _month_seq_ending(end_year: int, end_month: int, n: int) -> list[tuple[int, int]]:
    out: list[tuple[int, int]] = []
    y, m = end_year, end_month
    for _ in range(n):
        out.append((y, m))
        m -= 1
        if m == 0:
            m = 12
            y -= 1
    out.reverse()
    return out


def build_provinces(
    end_year: int,
    end_month: int,
    overrides: dict[str, dict[str, Any]],
    use_live_parsers: bool,
) -> tuple[list[dict[str, Any]], int, int]:
    """生成 31 省市完整对象；返回 (provinces, live_cnt, override_cnt)。"""
    months12 = _month_seq_ending(end_year, end_month, 12)
    scale = end_month / 11.0  # 基线按 1-11 月标定，按当前统计期线性缩放
    provinces: list[dict[str, Any]] = []
    live_cnt = 0
    override_cnt = 0

    for idx, row in enumerate(PROVINCE_BASELINES):
        (
            code,
            name,
            region,
            key_debt,
            rev11,
            rev_yoy,
            tax_ratio,
            exp11,
            exp_yoy,
            land11,
            sp_quota,
            sp_prog,
            refi11,
        ) = row

        rng = random.Random(202600 + idx * 97)
        rev_ytd = round(rev11 * scale, 1)
        exp_ytd = round(exp11 * scale, 1)
        tax_ytd = round(rev_ytd * tax_ratio / 100.0, 1)
        land_ytd = round(land11 * scale, 1)
        sp_issued = round(sp_quota * min(99.5, sp_prog * (end_month / 11.0)) / 100.0, 1)
        refi_ytd = round(refi11 * scale, 1)
        source = "seed"
        note = ""

        # 可插拔省级解析器（若已注册）
        if use_live_parsers and code in PROVINCIAL_PARSERS:
            try:
                live_p = PROVINCIAL_PARSERS[code](f"{end_year:04d}-{end_month:02d}")
                if live_p:
                    rev_ytd = float(live_p.get("general_rev_ytd", rev_ytd))
                    rev_yoy = float(live_p.get("general_rev_yoy", rev_yoy))
                    exp_ytd = float(live_p.get("general_exp_ytd", exp_ytd))
                    exp_yoy = float(live_p.get("general_exp_yoy", exp_yoy))
                    tax_ytd = float(live_p.get("tax_rev_ytd", tax_ytd))
                    land_ytd = float(live_p.get("land_sales_ytd", land_ytd))
                    source = "live"
                    live_cnt += 1
            except Exception as e:
                warn(f"省级解析器 {code} 异常：{e}")

        # CSV 手动覆盖（最高优先级）
        ov = overrides.get(code)
        has_num_override = bool(ov and any(k not in ("is_key_debt_province", "note") for k in ov))
        if ov:
            if "general_rev_ytd" in ov:
                rev_ytd = ov["general_rev_ytd"]
            if "general_rev_yoy" in ov:
                rev_yoy = ov["general_rev_yoy"]
            if "tax_rev_ytd" in ov:
                tax_ytd = ov["tax_rev_ytd"]
            if "general_exp_ytd" in ov:
                exp_ytd = ov["general_exp_ytd"]
            if "general_exp_yoy" in ov:
                exp_yoy = ov["general_exp_yoy"]
            if "land_sales_ytd" in ov:
                land_ytd = ov["land_sales_ytd"]
            if "special_bond_quota" in ov:
                sp_quota = ov["special_bond_quota"]
            if "special_bond_issued" in ov:
                sp_issued = ov["special_bond_issued"]
            if "refinancing_bond_issued" in ov:
                refi_ytd = ov["refinancing_bond_issued"]
            if "is_key_debt_province" in ov:
                key_debt = ov["is_key_debt_province"]
            note = ov.get("note", "")
            if has_num_override:
                source = "override"
                override_cnt += 1

        self_suff = round((rev_ytd / exp_ytd) * 100.0, 1) if exp_ytd > 0 else 0.0
        calc_tax_ratio = round((tax_ytd / rev_ytd) * 100.0, 1) if rev_ytd > 0 else tax_ratio
        # 综合财力 = 一般公共预算收入 + 土地出让收入（简化口径）
        land_dep = round((land_ytd / (rev_ytd + land_ytd)) * 100.0, 1) if (rev_ytd + land_ytd) > 0 else 0.0
        calc_sp_prog = round((sp_issued / sp_quota) * 100.0, 1) if sp_quota > 0 else 0.0

        # 近 12 个月收支同比轨迹（以当期同比为终点平滑反推）
        trend: list[dict[str, Any]] = []
        r_cur = rev_yoy - rng.uniform(-1.8, 1.8)
        e_cur = exp_yoy - rng.uniform(-1.5, 1.5)
        for step, (yy, mm) in enumerate(months12):
            w = (step + 1) / 12.0
            if step == 11:
                rv, ev = rev_yoy, exp_yoy
            else:
                r_cur = r_cur * 0.65 + rev_yoy * 0.35 + rng.uniform(-0.9, 0.9) * (1 - w * 0.4)
                e_cur = e_cur * 0.65 + exp_yoy * 0.35 + rng.uniform(-0.8, 0.8) * (1 - w * 0.4)
                rv, ev = round(r_cur, 1), round(e_cur, 1)
            trend.append({"month": f"{yy:04d}-{mm:02d}", "rev_yoy": rv, "exp_yoy": ev})

        provinces.append(
            {
                "code": code,
                "name": name,
                "region": region,
                "is_key_debt_province": key_debt,
                "general_rev_ytd": round(rev_ytd, 1),
                "general_rev_yoy": round(rev_yoy, 1),
                "general_exp_ytd": round(exp_ytd, 1),
                "general_exp_yoy": round(exp_yoy, 1),
                "tax_rev_ytd": round(tax_ytd, 1),
                "land_sales_ytd": round(land_ytd, 1),
                "self_sufficiency_rate": self_suff,
                "tax_ratio": calc_tax_ratio,
                "land_dependency_ratio": land_dep,
                "special_bond_issued": round(sp_issued, 1),
                "special_bond_quota": round(sp_quota, 1),
                "special_bond_progress": calc_sp_prog,
                "refinancing_bond_issued": round(refi_ytd, 1),
                "monthly_trend_12m": trend,
                "source": source,
                **({"note": note} if note else {}),
            }
        )

    return provinces, live_cnt, override_cnt


def build_local_debt_wall(end_year: int, end_month: int, provinces: list[dict[str, Any]]) -> dict[str, Any]:
    """全国地方政府债发行进度 + 未来 12 个月到期偿还压力墙。"""
    sp_issued = round(sum(p["special_bond_issued"] for p in provinces), 1)
    sp_quota = round(sum(p["special_bond_quota"] for p in provinces), 1) or QUOTA_NEW_SPECIAL
    sp_prog = round(min(100.0, sp_issued / sp_quota * 100.0), 1)
    gen_prog = round(min(99.2, sp_prog * 0.96 + 1.8), 1)
    gen_issued = round(QUOTA_NEW_GENERAL * gen_prog / 100.0, 1)
    swap_ytd = round(sum(p["refinancing_bond_issued"] for p in provinces) * 0.48, 1)

    # 未来 12 个月到期季节性：3-8 月为地方债传统到期高峰（2019-2021 年高峰发行 5/7/10 年期集中到期）
    season_gen = {1: 680, 2: 820, 3: 1850, 4: 1920, 5: 2340, 6: 2680, 7: 2450, 8: 2560, 9: 1740, 10: 1420, 11: 1180, 12: 760}
    season_sp = {1: 740, 2: 1120, 3: 2460, 4: 2680, 5: 3420, 6: 3980, 7: 3760, 8: 4120, 9: 2890, 10: 2150, 11: 1640, 12: 980}

    maturity: list[dict[str, Any]] = []
    y, m = end_year, end_month + 1
    for _ in range(12):
        if m > 12:
            m = 1
            y += 1
        g = season_gen[m]
        s = season_sp[m]
        tot = g + s
        peak_note = "年度偿还高峰期，关注再融资债发行放量" if tot >= 5500 else ("传统发行与到期旺季" if tot >= 4000 else "")
        maturity.append(
            {
                "month": f"{y:04d}-{m:02d}",
                "general_due": float(g),
                "special_due": float(s),
                "total_due": float(tot),
                **({"peak_note": peak_note} if peak_note else {}),
            }
        )
        m += 1

    return {
        "new_special_bond_progress": sp_prog,
        "new_general_bond_progress": gen_prog,
        "new_special_issued_ytd": sp_issued,
        "new_special_quota": sp_quota,
        "new_general_issued_ytd": gen_issued,
        "new_general_quota": QUOTA_NEW_GENERAL,
        "debt_swap_issued_ytd": swap_ytd,
        "maturity_next_12m": maturity,
    }


def build_national_and_history(
    mof_cache: dict[str, dict[str, Any]],
    ak_rev: dict[str, tuple[float, float]],
    mode: str,
) -> tuple[dict[str, Any], list[dict[str, Any]], str, int, int, bool]:
    """构建全国两本账 + 近 24 个月时序；返回 (overview, history_24m, latest_period, end_y, end_m, is_live)。"""
    live_keys = sorted(mof_cache.keys()) if mode != "seed" else []
    is_live = bool(live_keys)

    if is_live:
        latest = mof_cache[live_keys[-1]]
        end_y, end_m = int(latest["year"]), int(latest["month"])
        latest_period = latest["period"]
    else:
        today = now_bjt().date()
        # 财政部通常于次月 18-22 日公布上月累计数据
        end_y, end_m = (today.year, today.month - 1) if today.month > 1 else (today.year - 1, 12)
        if end_m == 1:
            end_m = 12
            end_y -= 1
        latest_period = f"{end_y}年1-{end_m}月"
        latest = {
            "year": end_y,
            "month": end_m,
            "period": latest_period,
            "general_rev_ytd": 209592.0,
            "general_rev_yoy": 4.5,
            "tax_rev_ytd": 174121.0,
            "tax_rev_yoy": 5.6,
            "non_tax_rev_ytd": 35471.0,
            "non_tax_yoy": -0.6,
            "general_exp_ytd": 250293.0,
            "general_exp_yoy": 0.7,
            "fund_rev_ytd": 34752.0,
            "fund_rev_yoy": -13.7,
            "fund_exp_ytd": 80004.0,
            "fund_exp_yoy": -13.2,
            "land_sales_ytd": 22557.0,
            "land_sales_yoy": -22.5,
            "tax_breakdown": [
                {"name": "增值税", "amount_ytd": 66998.0, "yoy": 5.3},
                {"name": "企业所得税", "amount_ytd": 42428.0, "yoy": 5.5},
                {"name": "个人所得税", "amount_ytd": 17968.0, "yoy": 22.3},
                {"name": "消费税", "amount_ytd": 15083.0, "yoy": -3.6},
                {"name": "印花税", "amount_ytd": 4907.0, "yoy": 21.3},
            ],
        }

    gen_rev = float(latest["general_rev_ytd"])
    gen_exp = float(latest["general_exp_ytd"])
    tax_rev = float(latest["tax_rev_ytd"])
    non_tax = float(latest["non_tax_rev_ytd"])
    fund_rev = float(latest.get("fund_rev_ytd") or 34752.0)
    fund_exp = float(latest.get("fund_exp_ytd") or 80004.0)
    land_rev = float(latest.get("land_sales_ytd") or 22557.0)
    broad_deficit = round((gen_rev - gen_exp) + (fund_rev - fund_exp), 1)

    taxes = latest.get("tax_breakdown") or []
    for t in taxes:
        if tax_rev > 0 and t.get("amount_ytd"):
            t["share"] = round(float(t["amount_ytd"]) / tax_rev * 100.0, 1)

    overview = {
        "general_rev_ytd": round(gen_rev, 1),
        "general_rev_yoy": round(float(latest["general_rev_yoy"]), 2),
        "general_rev_progress": round(gen_rev / BUDGET_GENERAL_REV * 100.0, 1),
        "tax_rev_ytd": round(tax_rev, 1),
        "tax_rev_yoy": round(float(latest["tax_rev_yoy"]), 2),
        "non_tax_rev_ytd": round(non_tax, 1),
        "non_tax_yoy": round(float(latest["non_tax_yoy"]), 2),
        "non_tax_share": round(non_tax / gen_rev * 100.0, 2) if gen_rev > 0 else 0.0,
        "general_exp_ytd": round(gen_exp, 1),
        "general_exp_yoy": round(float(latest["general_exp_yoy"]), 2),
        "general_exp_progress": round(gen_exp / BUDGET_GENERAL_EXP * 100.0, 1),
        "fund_rev_ytd": round(fund_rev, 1),
        "fund_rev_yoy": round(float(latest.get("fund_rev_yoy") or -13.7), 2),
        "fund_exp_ytd": round(fund_exp, 1),
        "fund_exp_yoy": round(float(latest.get("fund_exp_yoy") or -13.2), 2),
        "land_sales_ytd": round(land_rev, 1),
        "land_sales_yoy": round(float(latest.get("land_sales_yoy") or -22.5), 2),
        "broad_deficit_ytd": broad_deficit,
        "scissor_gap_pp": round(float(latest["tax_rev_yoy"]) - float(latest["non_tax_yoy"]), 2),
        "budget_general_rev": BUDGET_GENERAL_REV,
        "budget_general_exp": BUDGET_GENERAL_EXP,
        "tax_breakdown": taxes,
    }

    # 近 24 个月全国月度时序：优先使用财政部已解析实盘，其次 akshare，缺失月份（如 1 月合报于 1-2 月）平滑插值
    seq24 = _month_seq_ending(end_y, end_m, 24)
    rng = random.Random(20261230)
    history: list[dict[str, Any]] = []
    # 平滑参考轨迹（2025 税收筑底回升 + 非税高位回落 + 卖地深度筑底）
    for idx, (yy, mm) in enumerate(seq24):
        ym = f"{yy:04d}-{mm:02d}"
        rec = mof_cache.get(ym) if mode != "seed" else None
        if rec:
            g_yoy = float(rec["general_rev_yoy"])
            t_yoy = float(rec["tax_rev_yoy"])
            nt_yoy = float(rec["non_tax_yoy"])
            l_yoy = float(rec["land_sales_yoy"]) if rec.get("land_sales_yoy") is not None else -18.0
            f_rev = float(rec.get("fund_rev_ytd") or 0.0)
            f_exp = float(rec.get("fund_exp_ytd") or 0.0)
            b_def = (float(rec["general_rev_ytd"]) - float(rec["general_exp_ytd"])) + (f_rev - f_exp)
            # 年化广义赤字率 = 累计广义赤字 / (年度名义 GDP * mm/12)
            ann_ratio = round((-b_def) / (NOMINAL_GDP_ANNUAL * max(mm, 1) / 12.0) * 100.0, 2)
            src = "live"
        else:
            # 1 月财政部合并至 1-2 月发布；若 akshare 有值先采用 general_rev_yoy
            ak_pair = ak_rev.get(ym) if mode != "seed" else None
            prog = idx / 23.0
            t_yoy = round(-2.8 + 8.4 * prog + math.sin(idx * 0.55) * 0.8 + rng.uniform(-0.35, 0.35), 2)
            nt_yoy = round(14.5 - 15.1 * prog + math.cos(idx * 0.45) * 1.1 + rng.uniform(-0.5, 0.5), 2)
            g_yoy = ak_pair[1] if ak_pair else round(t_yoy * 0.82 + nt_yoy * 0.18, 2)
            l_yoy = round(-16.5 - 6.0 * prog + math.sin(idx * 0.4) * 2.4 + rng.uniform(-0.8, 0.8), 2)
            # 广义赤字随月份季节性累计
            b_def = round(-86000.0 * (mm / 11.0) * (0.94 + 0.08 * math.sin(mm * 0.6)), 1)
            ann_ratio = round((-b_def) / (NOMINAL_GDP_ANNUAL * max(mm, 1) / 12.0) * 100.0, 2)
            src = "akshare" if ak_pair else "model"

        history.append(
            {
                "month": ym,
                "label": f"{yy % 100:02d}/{mm:02d}",
                "general_rev_yoy": round(g_yoy, 2),
                "tax_rev_yoy": round(t_yoy, 2),
                "non_tax_yoy": round(nt_yoy, 2),
                "land_sales_yoy": round(l_yoy, 2),
                "broad_deficit_ytd": round(b_def, 1),
                "broad_deficit_ratio": max(0.0, round(ann_ratio, 2)),
                "source": src,
            }
        )

    # 确保最后一个点与 national_overview 完全一致
    if history:
        last = history[-1]
        last["general_rev_yoy"] = overview["general_rev_yoy"]
        last["tax_rev_yoy"] = overview["tax_rev_yoy"]
        last["non_tax_yoy"] = overview["non_tax_yoy"]
        last["land_sales_yoy"] = overview["land_sales_yoy"]
        last["broad_deficit_ytd"] = overview["broad_deficit_ytd"]
        last["broad_deficit_ratio"] = round((-overview["broad_deficit_ytd"]) / (NOMINAL_GDP_ANNUAL * max(end_m, 1) / 12.0) * 100.0, 2)

    return overview, history, latest_period, end_y, end_m, is_live


# --------------------------------------------------------------------------------------
# 服务端红线预警推送（可选）
# --------------------------------------------------------------------------------------
def maybe_notify(snap: dict[str, Any]) -> None:
    url = os.environ.get("ALERT_WEBHOOK_URL", "").strip()
    if not url:
        return
    ov = snap["national_overview"]
    dw = snap["local_debt_wall"]
    hits: list[str] = []
    if ov["land_sales_yoy"] <= -float(os.environ.get("FISCAL_ALERT_LAND_DROP", "20")):
        hits.append(f"全国卖地收入同比 {ov['land_sales_yoy']:+.1f}%")
    if ov["non_tax_share"] >= float(os.environ.get("FISCAL_ALERT_NONTAX_SHARE", "22")):
        hits.append(f"全国非税占比 {ov['non_tax_share']:.1f}%")
    if dw["new_special_bond_progress"] >= float(os.environ.get("FISCAL_ALERT_SPECIAL_PROG", "80")):
        hits.append(f"新增专项债进度达 {dw['new_special_bond_progress']:.1f}%")
    if not hits:
        return

    key = snap["meta"]["latest_period"] + "|" + "|".join(hits)
    if ALERT_STATE_PATH.exists():
        try:
            if json.loads(ALERT_STATE_PATH.read_text("utf-8")).get("last") == key:
                return
        except Exception:
            pass

    text = "\n".join(
        [
            f"【财政雷达预警】{snap['meta']['latest_period']}",
            *[f"• {h}" for h in hits],
            f"一般预算收入 {ov['general_rev_ytd']:,.0f} 亿（{ov['general_rev_yoy']:+.1f}%）｜税收 {ov['tax_rev_yoy']:+.1f}%｜非税 {ov['non_tax_yoy']:+.1f}%",
        ]
    )
    if "feishu" in url or "larksuite" in url:
        data = json.dumps({"msg_type": "text", "content": {"text": text}}).encode()
        headers = {"Content-Type": "application/json"}
    elif "qyapi.weixin.qq.com" in url:
        data = json.dumps({"msgtype": "text", "text": {"content": text}}).encode()
        headers = {"Content-Type": "application/json"}
    elif "sctapi.ftqq.com" in url:
        data = urllib.parse.urlencode({"title": f"财政雷达预警 {snap['meta']['latest_period']}", "desp": text}).encode()
        headers = {"Content-Type": "application/x-www-form-urlencoded"}
    else:
        data = json.dumps({"title": "财政雷达预警", "text": text}).encode()
        headers = {"Content-Type": "application/json"}

    try:
        req = urllib.request.Request(url, data=data, headers=headers, method="POST")
        with urllib.request.urlopen(req, timeout=10):
            pass
        ALERT_STATE_PATH.write_text(json.dumps({"last": key, "at": now_bjt().isoformat()}, ensure_ascii=False), "utf-8")
    except Exception as e:
        warn(f"Webhook 推送失败：{e}")


def main() -> int:
    ap = argparse.ArgumentParser(description="中国财政与地方债全景雷达数据采集管线")
    ap.add_argument("--mode", choices=("auto", "live", "seed"), default="auto")
    ap.add_argument("--output", default=str(OUT_PATH))
    ap.add_argument("--notify", action="store_true")
    ap.add_argument("--offline", action="store_true")
    args = ap.parse_args()

    mode = "seed" if args.offline else args.mode
    mof_cache: dict[str, dict[str, Any]] = {}
    ak_rev: dict[str, tuple[float, float]] = {}
    mof_err = ""
    parsed_new = 0

    if mode != "seed":
        mof_cache, parsed_new, mof_err = fetch_mof_releases(max_pages=3)
        if mof_err:
            warn(mof_err)
        ak_rev = fetch_akshare_fiscal_rev()

    overview, history_24m, latest_period, end_y, end_m, is_live = build_national_and_history(mof_cache, ak_rev, mode)
    if mode == "live" and not is_live:
        print("ERROR: --mode live 未能抓取财政部实盘公告", file=sys.stderr)
        return 2

    overrides = load_csv_overrides()
    provinces, prov_live, prov_override = build_provinces(end_y, end_m, overrides, use_live_parsers=(mode != "seed"))
    debt_wall = build_local_debt_wall(end_y, end_m, provinces)

    live_hist_cnt = sum(1 for h in history_24m if h.get("source") == "live")
    sources = [
        {
            "key": "mof",
            "name": "财政部国库司 月度财政收支情况",
            "status": "live" if is_live else "fallback",
            "note": f"已解析 {live_hist_cnt} 期官方公告（本次新增 {parsed_new} 篇）" if is_live else (mof_err or "离线种子模式"),
        },
        {
            "key": "akshare",
            "name": "akshare 宏观财政收入序列",
            "status": "live" if ak_rev else "fallback",
            "note": f"获取 {len(ak_rev)} 期历史月度收入" if ak_rev else "离线或未安装 akshare",
        },
        {
            "key": "provinces",
            "name": "31 省市财政执行与地方债",
            "status": "live" if prov_live == 31 else ("cached" if (prov_live + prov_override) > 0 else "fallback"),
            "note": f"实盘 {prov_live} 省 · CSV 校对 {prov_override} 省 · 基线模型 {31 - prov_live - prov_override} 省",
        },
        {
            "key": "local_debt",
            "name": "地方政府债发行进度与 12 月到期墙",
            "status": "fallback",
            "note": "按 31 省额度汇总与历史到期季节性模型推算（可在 CSV 校对各省发行额）",
        },
    ]

    notes = [
        "全国两本账及五大税种优先直取财政部月度官方公告；1 月数据财政部与 2 月合报，序列中 1 月以平滑值补全。",
        "31 省市与地方债到期默认含基线估算项，可通过 data/provincial_overrides.csv 随时填入各省厅月报覆盖并自动重算指标。",
    ]

    snapshot = {
        "meta": {
            "updated_at": now_bjt().isoformat(timespec="seconds"),
            "latest_period": latest_period,
            "data_source_status": "live" if is_live else "fallback",
            "schema_version": "1.0.0",
            "generator": "fetch_fiscal_data.py",
            "sources": sources,
            "notes": notes,
        },
        "national_overview": overview,
        "provinces_31": provinces,
        "local_debt_wall": debt_wall,
        "national_history_24m": history_24m,
    }

    out = Path(args.output)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2), "utf-8")

    if args.notify:
        maybe_notify(snapshot)

    rel = out.relative_to(ROOT) if out.is_relative_to(ROOT) else out
    print(
        f"✓ 写入 {rel} ｜ {latest_period} [{snapshot['meta']['data_source_status']}] "
        f"一般收入 {overview['general_rev_ytd']:,.0f}亿({overview['general_rev_yoy']:+.1f}%) "
        f"卖地 {overview['land_sales_ytd']:,.0f}亿({overview['land_sales_yoy']:+.1f}%) "
        f"31省={len(provinces)} 历史={len(history_24m)}月"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
