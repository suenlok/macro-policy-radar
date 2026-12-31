/**
 * 宏策雷达 — 银行业监控数据模型（对应 public/data/banking.json）
 */
import type { DataSourceStatus, SourceReport } from './liquidity';

export interface BankingMeta {
  updated_at: string;
  trading_date: string;
  quarterly_period: string;
  monthly_period: string;
  data_source_status: DataSourceStatus;
  schema_version?: string;
  sources?: SourceReport[];
  notes?: string[];
}

export interface BankTypeMetric {
  bank_type: string;
  nim: number;
  npl: number;
  provision_coverage: number;
  cet1_ratio: number;
  source?: 'live' | 'override' | 'seed';
}

export interface CreditMonthPoint {
  month: string;
  tsf_stock_yoy: number;
  m1_yoy: number;
  m2_yoy: number;
  m1_minus_m2: number;
  new_rmb_loan: number;
  hh_mid_long_loan: number;
  corp_mid_long_loan: number;
  bill_financing: number;
  bill_share_pct: number;
}

export interface NcdPoint {
  date: string;
  ncd_1y_aaa: number;
  mlf_1y: number;
  ncd_minus_mlf_bp: number;
}

export interface ListedBankValuation {
  code: string;
  name: string;
  bank_type: string;
  a_price: number;
  a_change_pct: number;
  h_price_hkd: number | null;
  h_price_cny?: number | null;
  pb: number;
  dividend_yield: number;
  ah_premium: number | null;
}

export interface BankReformEvent {
  date: string;
  region: string;
  title: string;
  tag: string;
  summary: string;
}

export interface BankingSnapshot {
  meta: BankingMeta;
  regulatory_quarterly: {
    period: string;
    overall: BankTypeMetric;
    by_type: BankTypeMetric[];
  };
  credit_transmission: {
    latest_month: string;
    tsf_stock_yoy: number;
    m1_yoy: number;
    m2_yoy: number;
    m1_minus_m2: number;
    new_rmb_loan: number;
    hh_mid_long_loan: number;
    corp_mid_long_loan: number;
    bill_financing: number;
    bill_share_pct: number;
    history_24m: CreditMonthPoint[];
  };
  funding_and_valuations: {
    ncd_1y_aaa: number;
    mlf_1y: number;
    ncd_minus_mlf_bp: number;
    lpr_1y: number;
    lpr_5y: number;
    hkd_cny_rate?: number;
    hkd_cny_source?: string;
    ncd_history_60d: NcdPoint[];
    listed_banks: ListedBankValuation[];
    reform_events: BankReformEvent[];
  };
}
