/**
 * 央行流动性雷达 — 核心数据模型
 * 与 scripts/fetch_pboc_liquidity.py 输出的 public/data/liquidity_latest.json 一一对应。
 * 单位约定：金额 = 亿元；利率 = %；利差 = BP。
 */

export type DataSourceStatus = 'live' | 'fallback';
export type SourceState = 'live' | 'proxy' | 'cached' | 'fallback' | 'error';

export interface SourceReport {
  key: string;
  name: string;
  status: SourceState;
  note?: string;
}

export interface Meta {
  /** ISO8601，北京时间（+08:00） */
  updated_at: string;
  /** YYYY-MM-DD */
  trading_date: string;
  data_source_status: DataSourceStatus;
  schema_version?: string;
  generator?: string;
  run_slot?: string;
  sources?: SourceReport[];
  notes?: string[];
}

export type OmoTool = 'reverse_repo' | 'outright_repo' | 'mlf' | 'cbs' | 'treasury' | 'other';

export interface OmoOperation {
  tool: OmoTool;
  /** 期限，如 "隔夜" / "7天" / "14天" / "3个月" / "1年" */
  term: string;
  term_days: number;
  amount: number;
  rate: number | null;
  op_date: string;
  maturity_date: string;
}

export interface DailyOmo {
  /** 7天逆回购投放（亿元） */
  injection_7d: number;
  /** 14天逆回购投放（亿元） */
  injection_14d: number;
  /** 7天 OMO 政策利率（%） */
  rate_7d: number;
  /** 今日到期规模（亿元） */
  maturity_today: number;
  /** 今日净投放（正）/ 净回笼（负），亿元 */
  net_injection: number;
  /** MLF / 买断式逆回购 / 国债买卖 等备注摘要 */
  mlf_and_other: string;
  /** —— 扩展字段（2026 年起央行以隔夜逆回购为主要操作工具） —— */
  injection_on?: number;
  rate_on?: number;
  total_injection?: number;
  operations?: OmoOperation[];
}

export type RegimeLevel = 'loose' | 'neutral_loose' | 'neutral' | 'neutral_tight' | 'tight' | 'stratified';

export interface MoneyMarket {
  dr007: number;
  r007: number;
  dr007_minus_omo_bp: number;
  r007_minus_dr007_bp: number;
  shibor_on: number;
  shibor_1w: number;
  shibor_3m: number;
  gc001_close: number;
  cgb_10y: number;
  cgb_30y: number;
  /** 基于近 60 日 DR007 偏离度的资金面松紧分位数（0 = 极松，100 = 极紧） */
  tightness_percentile: number;
  /** —— 扩展字段 —— */
  dr001?: number;
  dr001_minus_on_bp?: number;
  regime_label?: string;
  regime_level?: RegimeLevel;
}

export interface DueItem {
  tool: OmoTool;
  term: string;
  amount: number;
  rate: number | null;
  op_date: string;
  source?: 'pboc' | 'manual' | 'seed';
}

export interface MaturityDay {
  date: string;
  weekday: string;
  reverse_repo_due: number;
  mlf_due: number;
  total_due: number;
  is_tax_period_or_month_end: boolean;
  /** 扩展：买断式逆回购等中期工具到期 */
  outright_due?: number;
  /** 扩展：标签，如 ["税期", "月末", "季末", "年末", "节前"] */
  tags?: string[];
  is_trading_day?: boolean;
  items?: DueItem[];
}

export interface HistoryPoint {
  date: string;
  dr001: number;
  dr007: number;
  r007: number;
  omo_rate_7d: number;
  dr007_minus_omo_bp: number;
  r007_minus_dr007_bp: number;
  injection: number;
  maturity: number;
  net_injection: number;
  shibor_on: number;
  gc001: number;
  cgb_10y: number;
  cgb_30y: number;
  tightness_percentile: number;
}

export interface LiquiditySnapshot {
  meta: Meta;
  daily_omo: DailyOmo;
  money_market: MoneyMarket;
  maturity_wall_30d: MaturityDay[];
  history_60d: HistoryPoint[];
}

/** 客户端拉取结果的来源 */
export type LoadOrigin = 'remote' | 'custom' | 'cache' | 'bundled';
