/**
 * 宏策雷达 — 证券业与资本市场数据模型（对应 public/data/securities.json）
 */
import type { DataSourceStatus, SourceReport } from './liquidity';

export interface SecuritiesMeta {
  updated_at: string;
  trading_date: string;
  data_source_status: DataSourceStatus;
  schema_version?: string;
  sources?: SourceReport[];
  notes?: string[];
}

export interface MarginHistoryPoint {
  date: string;
  turnover: number;
  margin_balance: number;
  margin_buy: number;
  margin_buy_ratio: number;
}

export interface ErpHistoryPoint {
  month: string;
  csi300_erp: number;
  dividend_erp: number;
}

export interface EtfFlowItem {
  code: string;
  name: string;
  index_name: string;
  net_inflow_5d: number;
  net_inflow_20d: number;
  aum_est: number;
  daily_change_pct: number;
}

export interface FinancingMonthPoint {
  month: string;
  ipo_count: number;
  ipo_amount: number;
  refinancing_amount: number;
  buyback_cancel_amount: number;
  insider_net_amount: number;
}

export interface BrokerHighlight {
  date: string;
  title: string;
  tag: string;
  summary: string;
}

export interface SecuritiesSnapshot {
  meta: SecuritiesMeta;
  market_activity: {
    trading_date: string;
    a_share_turnover: number;
    turnover_rate: number;
    margin_balance: number;
    margin_buy_ratio: number;
    hs_ah_premium: number;
    history_60d: MarginHistoryPoint[];
  };
  erp_valuation: {
    cgb_10y: number;
    csi300_pe: number;
    csi300_dividend_yield: number;
    csi300_erp: number;
    csi300_erp_percentile_5y: number;
    dividend_pe: number;
    dividend_yield: number;
    dividend_erp: number;
    dividend_erp_percentile_5y: number;
    erp_mean_5y: number;
    history_5y: ErpHistoryPoint[];
  };
  etf_flows: {
    total_inflow_5d: number;
    total_inflow_20d: number;
    items: EtfFlowItem[];
  };
  direct_financing: {
    ytd_ipo_count: number;
    ytd_ipo_amount: number;
    ytd_refinancing_amount: number;
    ytd_buyback_cancel: number;
    ytd_insider_net: number;
    broker_pb: number;
    broker_pb_percentile_5y: number;
    monthly_12m: FinancingMonthPoint[];
    broker_highlights: BrokerHighlight[];
  };
}
