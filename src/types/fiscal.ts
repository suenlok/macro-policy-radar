/**
 * 中国财政与地方债全景雷达 — 核心数据模型
 * 与 scripts/fetch_fiscal_data.py 输出的 public/data/fiscal_latest.json 严格对应。
 * 单位约定：金额 = 亿元；同比 / 占比 / 进度 / 比率 = %。
 */
import type { DataSourceStatus, LoadOrigin, SourceReport } from './liquidity';

export type FiscalRegion = '东部' | '中部' | '西部' | '东北';

export interface FiscalMeta {
  /** ISO8601，北京时间（+08:00） */
  updated_at: string;
  /** 最新财政统计期，如 "2026年1-11月" */
  latest_period: string;
  data_source_status: DataSourceStatus;
  schema_version?: string;
  generator?: string;
  sources?: SourceReport[];
  notes?: string[];
}

export interface TaxItem {
  name: string;
  amount_ytd?: number;
  yoy: number;
  share?: number;
}

export interface NationalOverview {
  general_rev_ytd: number;
  general_rev_yoy: number;
  general_rev_progress: number;
  tax_rev_ytd: number;
  tax_rev_yoy: number;
  non_tax_rev_ytd: number;
  non_tax_yoy: number;
  non_tax_share: number;
  general_exp_ytd: number;
  general_exp_yoy: number;
  general_exp_progress: number;
  fund_rev_ytd: number;
  fund_rev_yoy: number;
  land_sales_ytd: number;
  land_sales_yoy: number;
  broad_deficit_ytd: number;
  tax_breakdown: TaxItem[];
  /** 扩展字段 */
  fund_exp_ytd?: number;
  fund_exp_yoy?: number;
  scissor_gap_pp?: number;
  budget_general_rev?: number;
  budget_general_exp?: number;
}

export interface ProvinceMonthPoint {
  month: string;
  rev_yoy: number;
  exp_yoy: number;
}

export interface ProvinceFiscal {
  code: string;
  name: string;
  region: FiscalRegion;
  is_key_debt_province: boolean;
  general_rev_ytd: number;
  general_rev_yoy: number;
  general_exp_ytd: number;
  general_exp_yoy: number;
  self_sufficiency_rate: number;
  tax_ratio: number;
  land_dependency_ratio: number;
  special_bond_issued: number;
  special_bond_quota: number;
  special_bond_progress: number;
  refinancing_bond_issued: number;
  monthly_trend_12m: ProvinceMonthPoint[];
  /** 扩展字段 */
  tax_rev_ytd?: number;
  land_sales_ytd?: number;
  source?: 'live' | 'override' | 'seed';
  note?: string;
}

export interface LocalDebtMonthDue {
  month: string;
  general_due: number;
  special_due: number;
  total_due: number;
  peak_note?: string;
}

export interface LocalDebtWall {
  new_special_bond_progress: number;
  new_general_bond_progress: number;
  debt_swap_issued_ytd: number;
  maturity_next_12m: LocalDebtMonthDue[];
  /** 扩展字段 */
  new_special_issued_ytd?: number;
  new_special_quota?: number;
  new_general_issued_ytd?: number;
  new_general_quota?: number;
}

export interface FiscalHistoryPoint {
  month: string;
  label?: string;
  general_rev_yoy: number;
  tax_rev_yoy: number;
  non_tax_yoy: number;
  land_sales_yoy: number;
  broad_deficit_ratio: number;
  /** 扩展字段 */
  broad_deficit_ytd?: number;
  source?: 'live' | 'akshare' | 'model';
}

export interface FiscalSnapshot {
  meta: FiscalMeta;
  national_overview: NationalOverview;
  provinces_31: ProvinceFiscal[];
  local_debt_wall: LocalDebtWall;
  national_history_24m: FiscalHistoryPoint[];
}

export type FiscalLoadOrigin = LoadOrigin;
