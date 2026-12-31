/** 本地持久化（localStorage；Capacitor WebView 中同样持久） */

export type ThemeMode = 'light' | 'dark' | 'system';
export type ColorConvention = 'cn' | 'intl';
export type WebhookKind = 'feishu' | 'wecom' | 'serverchan' | 'generic';

export interface AlertRule {
  id: 'net_drain' | 'dr_omo' | 'layer' | 'gc001' | 'wall5';
  enabled: boolean;
  threshold: number;
}

export interface FiscalAlertRule {
  id: 'prov_nontax' | 'land_drop' | 'special_prog' | 'prov_self_suff';
  enabled: boolean;
  threshold: number;
}

export interface MacroRule {
  id: 'dr_omo' | 'prov_nontax' | 'ncd_mlf' | 'erp_pct' | 'icbc_ah' | 'land_drop';
  enabled: boolean;
  threshold: number;
}

export interface PosterSections {
  liquidity: boolean;
  fiscal: boolean;
  banking: boolean;
  securities: boolean;
}

export interface Settings {
  theme: ThemeMode;
  colors: ColorConvention;
  dataBaseUrl: string;
  dataUrl: string;
  fiscalDataUrl: string;
  webhookUrl: string;
  webhookKind: WebhookKind;
  rules: AlertRule[];
  fiscalRules: FiscalAlertRule[];
  macroRules: MacroRule[];
  posterSections: PosterSections;
  watchedProvinces: string[];
  localNotify: boolean;
  morningReminder: boolean;
  autoRefreshMin: number;
}

export const DEFAULT_DATA_BASE_URL: string =
  (import.meta.env.VITE_DATA_BASE_URL as string | undefined) ?? '';

export const DEFAULT_DATA_URL: string =
  (import.meta.env.VITE_DATA_URL as string | undefined) ??
  (DEFAULT_DATA_BASE_URL ? `${DEFAULT_DATA_BASE_URL.replace(/\/+$/, '')}/liquidity.json` : '');

export const DEFAULT_FISCAL_DATA_URL: string =
  (import.meta.env.VITE_FISCAL_DATA_URL as string | undefined) ??
  (DEFAULT_DATA_BASE_URL ? `${DEFAULT_DATA_BASE_URL.replace(/\/+$/, '')}/fiscal.json` : '');

export const DEFAULT_SETTINGS: Settings = {
  theme: 'light',
  colors: 'cn',
  dataBaseUrl: '',
  dataUrl: '',
  fiscalDataUrl: '',
  webhookUrl: '',
  webhookKind: 'feishu',
  rules: [
    { id: 'net_drain', enabled: true, threshold: 3000 },
    { id: 'dr_omo', enabled: true, threshold: 20 },
    { id: 'layer', enabled: true, threshold: 35 },
    { id: 'gc001', enabled: false, threshold: 3 },
    { id: 'wall5', enabled: false, threshold: 15000 },
  ],
  fiscalRules: [
    { id: 'prov_nontax', enabled: true, threshold: 30 },
    { id: 'land_drop', enabled: true, threshold: 20 },
    { id: 'special_prog', enabled: true, threshold: 80 },
    { id: 'prov_self_suff', enabled: false, threshold: 40 },
  ],
  macroRules: [
    { id: 'dr_omo', enabled: true, threshold: 20 },
    { id: 'prov_nontax', enabled: true, threshold: 30 },
    { id: 'ncd_mlf', enabled: true, threshold: 0 },
    { id: 'erp_pct', enabled: true, threshold: 80 },
    { id: 'icbc_ah', enabled: true, threshold: 38 },
    { id: 'land_drop', enabled: true, threshold: 20 },
  ],
  posterSections: {
    liquidity: true,
    fiscal: true,
    banking: true,
    securities: true,
  },
  watchedProvinces: ['GD', 'JS', 'GZ'],
  localNotify: true,
  morningReminder: false,
  autoRefreshMin: 15,
};

export const RULE_META: Record<AlertRule['id'], { title: string; unit: string; desc: string; step: number }> = {
  net_drain: { title: '单日净回笼超过', unit: '亿元', desc: '公开市场逆回购净回笼规模', step: 500 },
  dr_omo: { title: 'DR007 高于 7D OMO', unit: 'BP', desc: '银行间资金价格偏离政策利率', step: 5 },
  layer: { title: 'R007−DR007 分层超过', unit: 'BP', desc: '非银机构融资溢价', step: 5 },
  gc001: { title: 'GC001 年化高于', unit: '%', desc: '交易所隔夜逆回购，适合择时借出', step: 0.5 },
  wall5: { title: '未来 5 日到期超过', unit: '亿元', desc: '短期到期压力集中度', step: 1000 },
};

export const FISCAL_RULE_META: Record<FiscalAlertRule['id'], { title: string; unit: string; desc: string; step: number }> = {
  prov_nontax: { title: '关注省非税占比超过', unit: '%', desc: '衡量地方财政收入质量（100% − 税收占比）', step: 2 },
  land_drop: { title: '全国卖地收入跌幅超过', unit: '%', desc: '国有土地使用权出让收入累计同比降幅', step: 5 },
  special_prog: { title: '新增专项债进度突破', unit: '%', desc: '全国新增专项债全年发行进度', step: 5 },
  prov_self_suff: { title: '关注省自给率低于', unit: '%', desc: '一般公共预算收入 ÷ 一般公共预算支出', step: 5 },
};

export const MACRO_RULE_META: Record<MacroRule['id'], { sector: string; title: string; unit: string; desc: string; step: number }> = {
  dr_omo: { sector: '央行', title: 'DR007 偏离 OMO 超过', unit: 'BP', desc: '银行间资金面收紧信号', step: 5 },
  prov_nontax: { sector: '财政', title: '关注省非税占比超过', unit: '%', desc: '100% − 税收占比，衡量地方财政含金量', step: 2 },
  land_drop: { sector: '财政', title: '全国卖地跌幅超过', unit: '%', desc: '第二本账土地出让收入承压红线', step: 5 },
  ncd_mlf: { sector: '银行', title: '1Y NCD 高于 MLF 超过', unit: 'BP', desc: '银行同业负债成本突破政策锚', step: 5 },
  icbc_ah: { sector: '银行', title: '工行 A/H 溢价超过', unit: '%', desc: '大行高股息 H 股相对 A 股折价信号', step: 2 },
  erp_pct: { sector: '证券', title: '沪深 300 ERP 突破分位', unit: '%', desc: '近 5 年股债性价比进入高赔率区', step: 5 },
};

const KEY = 'radar.settings.v1';

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<Settings>;
    const rules = DEFAULT_SETTINGS.rules.map((r) => ({ ...r, ...(parsed.rules?.find((p) => p.id === r.id) ?? {}) }));
    const fiscalRules = DEFAULT_SETTINGS.fiscalRules.map((r) => ({ ...r, ...(parsed.fiscalRules?.find((p) => p.id === r.id) ?? {}) }));
    const macroRules = DEFAULT_SETTINGS.macroRules.map((r) => ({ ...r, ...(parsed.macroRules?.find((p) => p.id === r.id) ?? {}) }));
    const posterSections = { ...DEFAULT_SETTINGS.posterSections, ...(parsed.posterSections ?? {}) };
    const watchedProvinces = Array.isArray(parsed.watchedProvinces) ? parsed.watchedProvinces : DEFAULT_SETTINGS.watchedProvinces;
    return { ...DEFAULT_SETTINGS, ...parsed, rules, fiscalRules, macroRules, posterSections, watchedProvinces };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* 存储满或隐私模式：忽略 */
  }
}

export function detectWebhookKind(url: string): WebhookKind {
  if (/feishu|larksuite/.test(url)) return 'feishu';
  if (/qyapi\.weixin\.qq\.com/.test(url)) return 'wecom';
  if (/ftqq\.com/.test(url)) return 'serverchan';
  return 'generic';
}
