# 央行流动性早 9:20 雷达（PBOC Liquidity Radar）

> 面向债市 / 固收 / 宏观 / 国债逆回购投资者的移动端流动性终端：每个交易日 9:22 自动抓取人民银行公开市场操作与银行间资金价格，生成「今日雷达 · 到期压力墙 · 资金趋势 · 9:25 一图流早报」，并可打包为 Android App。

**零服务器架构**：Python + GitHub Actions 定时生成静态 JSON → GitHub Pages 托管 → React/Capacitor 客户端拉取（离线时使用随包数据 / 本地缓存）。

```
┌─────────────────────────── GitHub Actions（交易日 09:22 / 09:35 / 11:35 / 17:15 BJT）───────────────────────────┐
│ scripts/fetch_pboc_liquidity.py                                                                                   │
│   人民银行公开市场公告 ─┐                                                                                          │
│   中国货币网 DR/FR/Shibor ─┼─► 清洗 · 校验 · 逐字段降级 ─► 衍生指标（偏离 BP / 分层 / 60 日分位 / 定性标签）           │
│   akshare 国债收益率 ─────┤                     │                                                                   │
│   新浪/腾讯 GC001 ────────┘                     └─► 操作台账 ─► 未来 30 天到期压力墙（顺延交易日 · 税期/月末/季末标注）  │
│                                    ▼                                                                              │
│                  public/data/liquidity_latest.json  ──► git commit ──► GitHub Pages                               │
└───────────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
                                     ▼  (VITE_DATA_URL / 设置页自定义 URL)
             React 19 + Vite + TypeScript + Tailwind + ECharts + html-to-image  ──►  Capacitor 9 Android APK
```

---

## 目录结构

```
.
├── .github/workflows/
│   ├── update-data.yml          # 定时抓取 → 提交 JSON → 构建并部署 GitHub Pages
│   └── build-apk.yml            # Capacitor Android 构建，上传 Debug APK Artifact（打 v* tag 自动发 Release）
├── scripts/
│   ├── fetch_pboc_liquidity.py  # 数据采集 / 清洗 / 衍生指标 / 到期墙推算 / 阈值推送（auto | live | seed）
│   └── requirements.txt
├── data/
│   ├── manual_ops.json          # 手工补录 MLF / 买断式逆回购 / 国债买卖（可选）
│   └── trade_calendar.json      # 交易日历缓存（自动生成）
├── public/data/
│   ├── liquidity_latest.json    # ★ 前端唯一数据契约（60 交易日历史 + 30 天到期墙）
│   ├── liquidity_seed.json      # 离线模拟种子数据（fallback）
│   └── ops_ledger.json          # 公开市场操作台账（到期推算用）
├── src/
│   ├── types/liquidity.ts       # 数据模型（与 Python 输出一一对应）
│   ├── lib/                     # dataSource(拉取+校验+缓存) · alerts(阈值/Webhook) · native(Capacitor 封装) · storage · format
│   ├── hooks/                   # useLiquidity · useSettings · usePullToRefresh
│   ├── charts/                  # ECharts 配置（压力墙 / 政策走廊 / 分层 / 净投放×10Y）
│   ├── components/              # TopBar/TabBar · EChart · Thermometer · Poster(9:16 早报) · UI 基件
│   ├── pages/                   # RadarPage · MaturityWallPage · TrendsPage · ReportPage
│   ├── App.tsx / main.tsx / index.css
├── android/                     # Capacitor 生成的原生工程（已配置图标、通知权限、通知小图标）
├── capacitor.config.ts          # appId com.pboc.liquidityradar · appName 流动性雷达
└── README.md
```

---

## 一、本地运行

**环境**：Node.js ≥ 22（Vite 开发）/ **≥ 24（Capacitor 9 CLI 要求）**，Python 3.11+，打包 APK 另需 JDK 21 + Android SDK。

```bash
npm install
npm run dev          # 开发服务器（--host，可用手机在同一局域网访问）
npm run build        # tsc 类型检查 + 生产构建 → dist/
npm run preview      # 预览生产构建
```

首次启动无需任何网络：`public/data/liquidity_latest.json` 随包内置，所有图表和交互均可完整渲染。

### 数据脚本

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r scripts/requirements.txt

npm run data:fetch   # = python3 scripts/fetch_pboc_liquidity.py --mode auto
npm run data:seed    # 完全离线生成 60 个交易日模拟数据（data_source_status = "fallback"）

# 其他参数
python3 scripts/fetch_pboc_liquidity.py --mode live      # 核心字段抓取失败时非零退出（适合监控）
python3 scripts/fetch_pboc_liquidity.py --notify         # 触发红线时推送 ALERT_WEBHOOK_URL
RADAR_NOW=2026-12-30T09:22:00 python3 scripts/...        # 回放指定时点
```

| 环境变量 | 默认 | 说明 |
| --- | --- | --- |
| `RADAR_RATE_7D` | `1.40` | 7 天 OMO 政策利率（%），降息时更新 |
| `RADAR_RATE_ON` | `1.25` | 隔夜逆回购操作利率（%） |
| `ALERT_WEBHOOK_URL` | — | 飞书 / 企业微信 / Server酱 推送地址（Actions 侧推送） |
| `ALERT_NET_DRAIN` / `ALERT_DR_OMO_BP` / `ALERT_LAYER_BP` | 3000 / 20 / 35 | 服务端红线阈值 |
| `RADAR_HTTP_TIMEOUT` | `12` | 单请求超时（秒） |

### 数据口径与降级（务必阅读）

| 字段 | 来源 | 状态 |
| --- | --- | --- |
| 逆回购投放 / 利率 / 到期 | 人民银行「公开市场业务交易公告」正文解析（隔夜 / 7 天 / 14 天，兼容固定利率与多重价位中标） | `live` |
| DR001 / DR007 | 中国货币网 加权利率（当日 + 近 60 日） | `live` |
| R007 | 全市场 R007 加权无稳定公开接口，**以 FR007 回购定盘利率代理** | `proxy` |
| Shibor O/N · 1W · 3M | 中国货币网 ShiborHis | `live` |
| 10Y / 30Y 国债 | akshare `bond_zh_us_yield_em` | `live` |
| GC001 | 新浪 / 腾讯行情 204001 | `live`（失败回落上一版快照） |
| MLF / 买断式逆回购到期 | 官网栏目分散，未自动解析；默认使用**估算台账**（界面标注「估算」）。在 `data/manual_ops.json` 补录后自动替换 | `seed` / `manual` |

- `net_injection` / `maturity_today` 按市场惯例**仅统计逆回购**；MLF、买断式等写入 `mlf_and_other` 与到期墙。
- 2026 年起央行以**隔夜逆回购（固定利率 1.25%）**为主要日常工具，JSON 在规定字段之外扩展了 `injection_on` / `rate_on` / `operations[]` / `dr001` / `regime_label` 等字段，旧客户端可忽略。
- 降级顺序：实时 → 上一版实盘快照 → 模型估算；核心字段全部失败时整份数据标记 `meta.data_source_status = "fallback"`，App 顶栏显示「兜底」。

`manual_ops.json` 示例：

```json
{
  "ops": [
    { "tool": "mlf", "term": "1年", "amount": 3500, "rate": null, "op_date": "2026-12-25" },
    { "tool": "outright_repo", "term": "3个月", "amount": 5000, "op_date": "2026-12-05", "note": "买断式逆回购" }
  ]
}
```

---

## 二、配置 GitHub Pages 数据源（每日自动更新）

1. 将本项目推送到你的 GitHub 仓库（例如 `pboc-liquidity-radar`）：
   ```bash
   git remote add origin git@github.com:<你的用户名>/pboc-liquidity-radar.git
   git push -u origin main
   ```
2. 仓库 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**。
3. 仓库 **Settings → Actions → General → Workflow permissions** 选择 **Read and write permissions**（数据机器人需要提交 JSON）。
4. （可选）**Settings → Secrets and variables → Actions**：
   - Variables：`DATA_URL`（默认自动为 `https://<用户名>.github.io/<仓库>/data/liquidity_latest.json`）、`RADAR_RATE_7D`、`RADAR_RATE_ON`、`ALERT_NET_DRAIN`、`ALERT_DR_OMO_BP`、`ALERT_LAYER_BP`
   - Secrets：`ALERT_WEBHOOK_URL`（飞书 / 企业微信群机器人 / Server酱 `https://sctapi.ftqq.com/<SendKey>.send`）
5. **Actions → update-data → Run workflow** 手动跑一次。完成后访问：
   - Web 版：`https://<用户名>.github.io/<仓库>/`
   - 数据：`https://<用户名>.github.io/<仓库>/data/liquidity_latest.json`
6. App 内 **早报·预警 → 数据源与推送** 填入上述数据 URL，点击「测试并保存」。之后 App 每次打开 / 回到前台 / 每 15 分钟自动拉取。

> GitHub 定时任务使用 UTC 且高峰期可能延迟 5–15 分钟；交易日取自数据源最新日期（交易日历用于到期顺延），法定节假日运行时数据停留在上一交易日。本地可复制 `.env.example` 为 `.env` 设置 `VITE_DATA_URL`，让构建产物默认指向你的 Pages。

---

## 三、一键打包 Android APK

### 方式 A：GitHub Actions（推荐，零本地环境）

推送到 `main` 或在 **Actions → build-apk → Run workflow** 手动触发，约 5–8 分钟后在该次运行页面底部 **Artifacts** 下载 `liquidity-radar-debug-apk`（zip 内为 APK）。打 tag（`git tag v1.0.0 && git push --tags`）会自动创建 Release 并附带 APK。

### 方式 B：本地构建

```bash
# 需要 Node ≥ 24、JDK 21、Android SDK（ANDROID_HOME 已设置）
npm run android:apk
# = npm run build && npx cap sync android && cd android && ./gradlew assembleDebug
# 产物：android/app/build/outputs/apk/debug/app-debug.apk

# 或用 Android Studio 打开调试 / 真机运行
npx cap open android
```

### 真机安装

1. 手机开启「开发者选项 → USB 调试」，或直接把 APK 发送到手机，允许「安装未知来源应用」。
2. `adb install -r app-debug.apk`。
3. 首次打开「早报·预警」页开启通知时，系统会请求通知权限（Android 13+）；工作日 9:25 提醒依赖精确闹钟，部分国产 ROM 需在系统设置中允许「自启动 / 后台运行」。
4. 早报长图：「保存相册」写入 `Documents/流动性雷达/`，若机型限制公共目录则自动弹出系统分享面板（可选“保存到相册”）；「一键分享」直接调起微信 / 雪球 / 小红书。

### 正式发布（Release 签名）

```bash
keytool -genkey -v -keystore radar.keystore -alias radar -keyalg RSA -keysize 2048 -validity 10000
cd android && ./gradlew assembleRelease   # 在 android/app/build.gradle 配置 signingConfigs 后
```

---

## 四、设计与实现说明

- **视觉**：默认浅色「晨报」纸质感 `#F8FAFC` + 深海蓝 `#0F2942`，一键切换深色「专业」终端风；全部数字 `tabular-nums` 等宽对齐；涨跌色支持「红涨绿跌 / 绿涨红跌」切换（净投放、利率上行使用 `up` 语义色）。
- **安全区 / 沉浸式状态栏**：Capacitor 9 `SystemBars`（`insetsHandling: 'css'`）注入 `--safe-area-inset-*`，CSS 以 `env(safe-area-inset-*)` 兜底，兼容旧版 Android WebView；主题切换同步状态栏图标深浅。
- **Tailwind v3.4**：相较 v4（依赖 `@property`、`color-mix()` 等新特性），v3 对 Android 8–11 的旧 WebView 兼容性更好。
- **早报海报**：纯 DOM/SVG 绘制（不依赖 canvas），固定 360×640 设计尺寸、导出 `pixelRatio: 3` → 1080×1920；无论 App 主题如何均以浅色令牌渲染。
- **数据层**：自定义 URL → 构建默认 URL → 随包 JSON 逐级回落，运行时结构校验，并与本地缓存比较 `updated_at` 取最新；同一预警规则每日仅提醒一次。
- **Webhook**：App 内通过 CapacitorHttp 原生请求，不受 CORS 限制；浏览器版调用飞书/企业微信可能被 CORS 拦截，建议使用 Actions 侧推送（`ALERT_WEBHOOK_URL`）。

## 免责声明

本项目仅汇总公开数据用于学习与研究，部分字段为代理或估算值（已在数据与界面中标注），不构成任何投资建议。
