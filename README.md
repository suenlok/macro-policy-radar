# 宏策雷达（MacroFin Radar）——中国货币、财政、银行与证券四维监控终端

> 零服务器、模块化容错解耦的移动端宏观金融终端：一屏覆盖**央行流动性、全国与 31 省财政、银行业息差与社融、证券业 ERP 与主力资金**四大板块，支持 9:16 四维早报高清海报导出与 Android APK 打包。

## 一、四维架构与容错隔离

```
┌─────────────── 高频市场管线（update-market-data.yml · 交易日 09:22 / 11:35 / 16:30 / 17:15 BJT）───────────────┐
│ scripts/fetch_liquidity.py  → public/data/liquidity.json   (央行 OMO / DR007 / R007 / Shibor / GC001 / 30D到期墙) │
│ scripts/fetch_securities.py → public/data/securities.json  (A股成交 / 两融 / 沪深300&红利 ERP / ETF申赎 / 回购)   │
│ scripts/fetch_banking.py    → public/data/banking.json     (1Y AAA NCD / LPR / 8家大行 A/H 估值与股息率)          │
└──────────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
┌─────────────── 宏观月/季管线（update-macro-data.yml · 周一/三/五 & 每月 18–26 日 10:00 / 18:00 BJT）─────────────┐
│ scripts/fetch_fiscal.py     → public/data/fiscal.json      (财政部两本账 + 31省 + 12月地方债墙 + CSV 校对)        │
│ scripts/fetch_banking.py    → public/data/banking.json     (M1-M2 剪刀差 / 社融信贷 + 金融监管总局季度 CSV 校对)  │
└──────────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
                                       ▼  (GitHub Pages /data 静态托管)
   React 19 + Vite + TypeScript + Tailwind v3.4 + ECharts 6 + html-to-image  ──►  Capacitor 9 APK (com.macrofin.radar)
```

### 底部 5 大 Tab 功能一览
1. **流动性**：今日净投放英雄卡、四宫格（DR007 偏离 / R007-DR007 分层 / GC001 / 10Y 国债）、松紧温度计（点任意卡进全屏详情页）；子切换查看「7D/30D 到期压力墙」与「60D 政策利率走廊/分层/净投放×10Y」。
2. **财政**：子切换 `全国两本账` / `31省排行` / `地方债`；支持区域与重点化债筛选、5 维排序、**双省 PK 五维雷达对比**、单省 12 个月收支趋势与 12 个月地方债到期墙。
3. **银行业**：子切换 `息差与质量` / `社融与信贷` / `估值与NCD`；四类银行 NIM/NPL 分组柱图、中小银行化险动态、M1-M2 剪刀差与票据冲量占比双轴图、1Y NCD vs MLF、重点大行 A/H 溢价与股息率速查表。
4. **证券业**：子切换 `市场与ERP` / `两融与ETF` / `融资与券商`；沪深 300/中证红利 ERP 近 5 年走廊图、两融余额与成交额联动图、核心宽基 ETF 5日/20日净申赎柱图、月度 IPO/再融资 vs 真回购注销与券商 PB 分位。
5. **早报**：**四维宏观状态灯总览**（点击象限直达对应板块 + 一句话传导点评）、**自定义板块勾选的 9:16「每日四维宏策早报」长图保存/分享**、**跨板块红线预警**（DR007 偏离 / 关注省非税占比 / 卖地跌幅 / 1Y NCD 高于 MLF / 工行 AH 溢价 / 沪深 300 ERP 分位）、统一数据源 Base URL 与飞书/企业微信/Server酱 Webhook 推送。

---

## 二、本地运行与四板块脚本

**环境**：Node.js ≥ 22（开发）/ **≥ 24（Capacitor 9 CLI）**，Python 3.11+，本地打包 APK 需 JDK 21 + Android SDK。

```bash
npm install
npm run dev          # 本地开发（--host）
npm run build        # tsc 类型检查 + 生产构建 → dist/

# Python 数据管线（四个脚本均支持 --mode auto | seed）
python3 -m venv .venv && source .venv/bin/activate
pip install -r scripts/requirements.txt

npm run data:all     # 一次性刷新 liquidity / fiscal / banking / securities 四份 JSON
# 或按板块单独运行：
python3 scripts/fetch_liquidity.py  --mode auto
python3 scripts/fetch_fiscal.py     --mode auto
python3 scripts/fetch_banking.py    --mode auto
python3 scripts/fetch_securities.py --mode auto
```

---

## 三、维护两份手动校对 CSV

1. **`data/provincial_overrides.csv`（31 省市月度财政）**：填入任意省份官方公布的收入、税收、支出、卖地或专项债数字并提交，Actions 自动重算自给率、税收含金量、土地依赖度与专项债进度。
2. **`data/banking_overrides.csv`（季度银行业监管指标）**：每季度国家金融监管总局披露商业银行主要监管指标后，填入总体与四类银行的 `nim` / `npl` / `provision_coverage` / `cet1_ratio` 并提交，自动触发 `update-macro-data.yml` 更新 `banking.json` 并部署 Pages。

---

## 四、GitHub Pages 数据源与一键构建 APK

1. 推送仓库至 GitHub，开启 **Settings → Pages → Source: GitHub Actions** 与 **Settings → Actions → Workflow permissions: Read and write**。
2. 手动触发一次 **update-market-data** 与 **update-macro-data**，四份 JSON 将托管在 `https://<用户名>.github.io/<仓库>/data/{liquidity,fiscal,banking,securities}.json`。
3. App 内 **早报 → 数据源与推送 → 数据源 Base URL** 填入 `https://<用户名>.github.io/<仓库>/data`（默认构建时已自动注入），即可一键同步四板块。
4. **打包 APK**：
   - 云端构建：进入 **Actions → build-apk** 下载 `macrofin-radar-debug-apk`（打 `v*` tag 自动发 Release）。
   - 本地构建：`npm run android:apk` → `android/app/build/outputs/apk/debug/app-debug.apk`（App ID：`com.macrofin.radar`，名称：`宏策雷达`）。

## 免责声明
本应用汇总公开金融数据与模型估算口径，仅供宏观研究与学习参考，不构成任何投资建议。
