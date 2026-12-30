# 中国宏观政策与财政流动性终端（Macro Policy & Fiscal-Liquidity Terminal）

> 一端盯**央行（货币与流动性）**，一端盯**财政部与 31 省（两本账与地方债）**——覆盖中国宏观大类资产定价两大核心引擎的零服务器移动端旗舰终端，可直接打包为 Android APK。

## 双引擎架构（零服务器、前后端解耦）

```
┌──────────────── 央行货币管线（交易日 09:22 / 09:35 / 11:35 / 17:15 BJT）────────────────┐
│ scripts/fetch_pboc_liquidity.py → public/data/liquidity_latest.json                      │
│   人民银行公开市场公告 + 中国货币网 DR/FR/Shibor + akshare 国债 + 新浪/腾讯 GC001          │
└──────────────────────────────────────────────────────────────────────────────────────────┘
┌──────── 财政与地方债管线（周一/三/五 & 每月 18–26 日 10:00 / 18:00 BJT）──────────┐
│ scripts/fetch_fiscal_data.py → public/data/fiscal_latest.json                            │
│   财政部国库司月度公告 + akshare + 可插拔省级解析器 + data/provincial_overrides.csv       │
└──────────────────────────────────────────────────────────────────────────────────────────┘
                                       ▼  (GitHub Pages 静态托管)
   React 19 + Vite + TypeScript + Tailwind v3.4 + ECharts 6 + html-to-image → Capacitor 9 APK
```

### 两大引擎 · 8 大视图（顶栏一键切换「央行 ↔ 财政」，底栏动态 4 Tab）

| 引擎 | Tab 1 | Tab 2 | Tab 3 | Tab 4 |
| --- | --- | --- | --- | --- |
| **央行（货币）** | **今日雷达**：净投放摘要卡、四宫格、松紧温度计（点击进 8 个全屏详情页） | **到期压力墙**：7/30 天逆回购+MLF 堆叠柱状图、税期/月末标注、单日抽屉 | **资金趋势**：政策走廊 / 流动性分层 / 净投放×10Y + 60 日明细表 | **早报·预警**：9:25 一图流 9:16 海报、红线预警、通知、数据源与 Webhook |
| **财政（31 省）** | **两本账**：一般预算收支进度 + 政府性基金/卖地 + 税收/非税剪刀差 + 24 月趋势图 | **31 省排行**：区域/重点化债筛选、5 维排序、**双省 PK 雷达图**、单省 12 月详情 | **地方债**：专项债/一般债进度、化债置换规模、**未来 12 月到期墙**与各省排行 | **体检·预警**：月度财政体检 9:16 海报、自选关注省收藏、财政红线预警与推送 |

---

## 目录结构

```
.
├── .github/workflows/
│   ├── update-data.yml              # 央行流动性定时抓取 → 提交 JSON → 部署 Pages
│   ├── update-fiscal-data.yml       # 财政与地方债定时抓取 → 合并 CSV → 提交 JSON → 部署 Pages
│   └── build-apk.yml                # Capacitor Android 自动构建并上传 Debug APK Artifact
├── scripts/
│   ├── fetch_pboc_liquidity.py      # 央行流动性管线（--mode auto | live | seed）
│   ├── fetch_fiscal_data.py         # 财政与地方债管线（--mode auto | live | seed）
│   └── requirements.txt
├── data/
│   ├── provincial_overrides.csv     # ★ 31 省市月度财政手动校对覆盖表（填入即自动重算比率）
│   ├── manual_ops.json              # 手工补录 MLF / 买断式逆回购 / 国债买卖
│   ├── mof_cache.json               # 财政部已解析公告缓存（自动生成）
│   └── trade_calendar.json          # 交易日历缓存（自动生成）
├── public/data/
│   ├── liquidity_latest.json        # 央行流动性最新快照（60 交易日 + 30 天到期墙）
│   ├── liquidity_seed.json          # 央行离线种子数据
│   ├── fiscal_latest.json           # 财政与地方债最新快照（24 月历史 + 31 省 + 12 月到期墙）
│   └── fiscal_seed.json             # 财政离线种子数据
├── src/
│   ├── types/                       # liquidity.ts · fiscal.ts
│   ├── lib/                         # dataSource · fiscalDataSource · alerts · fiscalAlerts · storage · native · backStack
│   ├── hooks/                       # useLiquidity · useFiscal · useSettings · usePullToRefresh
│   ├── charts/                      # options.ts（货币）· fiscalOptions.ts（财政与五维雷达）· palette.ts
│   ├── components/                  # Chrome（双引擎顶栏+底栏）· DetailPage · EChart · Poster · FiscalPoster
│   └── pages/                       # 货币 4 页 + pages/radar/RadarDetails.tsx + pages/fiscal/ 4 页
├── android/                         # Capacitor 9 原生工程（已锁定 WebView textZoom=100 防大字体错位）
├── capacitor.config.ts              # appId com.pboc.liquidityradar · appName 宏观政策雷达
└── README.md
```

---

## 一、本地运行

**环境**：Node.js ≥ 22（Vite）/ **≥ 24（Capacitor 9 CLI）**，Python 3.11+，本地打包 APK 另需 JDK 21 + Android SDK。

```bash
npm install
npm run dev           # 启动开发服务器（--host，局域网手机可直接访问）
npm run build         # tsc 类型检查 + 生产构建 → dist/
npm run preview       # 预览生产构建
```

### 数据采集脚本

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r scripts/requirements.txt

# 央行流动性
npm run data:fetch    # 实时抓取（失败逐项降级）
npm run data:seed     # 完全离线生成模拟种子数据

# 财政与地方债
npm run fiscal:fetch  # 实时抓取财政部月报 + 合并 data/provincial_overrides.csv
npm run fiscal:seed   # 完全离线生成 24 月 + 31 省 + 12 月地方债模拟种子数据
```

---

## 二、维护省级 CSV 校对覆盖表（`data/provincial_overrides.csv`）

全国两本账与五大税种直接解析财政部国库司月度官方公告（`gks.mof.gov.cn`）；由于 31 省市财政厅月报发布分散，脚本内置两套扩展机制：
1. **人工增量覆盖（推荐）**：直接编辑 `data/provincial_overrides.csv`，在任意省份行填入官方公布的 `general_rev_ytd`、`tax_rev_ytd`、`general_exp_ytd`、`land_sales_ytd`、`special_bond_issued`、`refinancing_bond_issued` 等字段（留空单元格沿用基线）。提交推送到 `main` 后，`update-fiscal-data.yml` 会自动重算该省的**财政自给率、税收含金量、土地财政依赖度、专项债发行进度**并刷新 GitHub Pages。
2. **可插拔解析器**：在 `scripts/fetch_fiscal_data.py` 中通过 `register_provincial_parser(code, fn)` 注册各省财政厅爬虫函数，自动与基线和 CSV 合并（优先级：`CSV 覆盖 > 省级实时解析 > 区域基线`）。

---

## 三、配置 GitHub Pages 双数据源（自动更新）

1. 推送仓库至 GitHub：
   ```bash
   git remote add origin git@github.com:<你的用户名>/pboc-liquidity-radar.git
   git push -u origin main
   ```
2. 仓库 **Settings → Pages → Source** 选择 **GitHub Actions**。
3. 仓库 **Settings → Actions → General → Workflow permissions** 选择 **Read and write permissions**。
4. （可选）在 **Settings → Secrets and variables → Actions** 配置：
   - Secret：`ALERT_WEBHOOK_URL`（飞书 / 企业微信 / Server酱，两套管线共用）
   - Variables：`RADAR_RATE_7D` / `RADAR_RATE_ON`（政策利率）、`FISCAL_BUDGET_REV` / `FISCAL_BUDGET_EXP` / `FISCAL_QUOTA_SPECIAL`（年度预算基准）
5. 手动运行一次 **update-data** 与 **update-fiscal-data**。之后默认地址为：
   - 央行 JSON：`https://<用户名>.github.io/<仓库>/data/liquidity_latest.json`
   - 财政 JSON：`https://<用户名>.github.io/<仓库>/data/fiscal_latest.json`

---

## 四、一键打包 Android APK

- **GitHub Actions（推荐，零本地环境）**：推送到 `main` 或在 **Actions → build-apk → Run workflow** 手动触发，在运行页面底部 **Artifacts** 下载 Debug APK；打 `v*` tag 自动创建 Release。
- **本地打包**：
  ```bash
  npm run android:apk
  # 产物：android/app/build/outputs/apk/debug/app-debug.apk
  adb install -r android/app/build/outputs/apk/debug/app-debug.apk
  ```
- 如需将 App ID 改为 `com.macro.fiscalradar` 等自定义包名，修改 `capacitor.config.ts` 后重新执行 `rm -rf android && npx cap add android` 即可。

## 免责声明

本应用仅汇总人民银行、财政部、中国货币网及交易所公开数据，省级及部分到期明细含代理或基线估算（已在界面及数据来源中明确标注），仅供研究参考，不构成任何投资建议。
