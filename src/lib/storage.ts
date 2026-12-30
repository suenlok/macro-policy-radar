/** 本地持久化（localStorage；Capacitor WebView 中同样持久） */

export type ThemeMode = 'light' | 'dark' | 'system';
export type ColorConvention = 'cn' | 'intl';
export type WebhookKind = 'feishu' | 'wecom' | 'serverchan' | 'generic';

export interface AlertRule {
  id: 'net_drain' | 'dr_omo' | 'layer' | 'gc001' | 'wall5';
  enabled: boolean;
  threshold: number;
}

export interface Settings {
  theme: ThemeMode;
  colors: ColorConvention;
  dataUrl: string;
  webhookUrl: string;
  webhookKind: WebhookKind;
  rules: AlertRule[];
  localNotify: boolean;
  morningReminder: boolean;
  autoRefreshMin: number;
}

export const DEFAULT_DATA_URL: string =
  (import.meta.env.VITE_DATA_URL as string | undefined) ?? '';

export const DEFAULT_SETTINGS: Settings = {
  theme: 'light',
  colors: 'cn',
  dataUrl: '',
  webhookUrl: '',
  webhookKind: 'feishu',
  rules: [
    { id: 'net_drain', enabled: true, threshold: 3000 },
    { id: 'dr_omo', enabled: true, threshold: 20 },
    { id: 'layer', enabled: true, threshold: 35 },
    { id: 'gc001', enabled: false, threshold: 3 },
    { id: 'wall5', enabled: false, threshold: 15000 },
  ],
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

const KEY = 'radar.settings.v1';

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<Settings>;
    const rules = DEFAULT_SETTINGS.rules.map((r) => ({
      ...r,
      ...(parsed.rules?.find((p) => p.id === r.id) ?? {}),
    }));
    return { ...DEFAULT_SETTINGS, ...parsed, rules };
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
