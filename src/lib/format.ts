import type { HistoryPoint, LiquiditySnapshot, MaturityDay, RegimeLevel } from '../types/liquidity';

/** 数字格式化：统一保留精度、千分位、正负号 */
export const fmt = {
  amt(v: number, signed = false): string {
    const s = Math.abs(v).toLocaleString('zh-CN', { maximumFractionDigits: 0 });
    if (!signed) return (v < 0 ? '-' : '') + s;
    if (v > 0) return '+' + s;
    if (v < 0) return '−' + s;
    return '0';
  },
  rate(v: number | null | undefined, digits = 2): string {
    if (v === null || v === undefined || Number.isNaN(v)) return '—';
    return v.toFixed(digits);
  },
  bp(v: number, digits = 1): string {
    const s = Math.abs(v).toFixed(digits);
    return (v > 0 ? '+' : v < 0 ? '−' : '±') + s;
  },
  pct(v: number): string {
    return Math.round(v).toString();
  },
  /** 2026-12-30 → 12-30 */
  md(date: string): string {
    return date.slice(5);
  },
  /** 2026-12-30 → 12/30 */
  mdSlash(date: string): string {
    const [, m, d] = date.split('-');
    return `${Number(m)}/${Number(d)}`;
  },
  /** ISO → 北京时间 HH:mm */
  bjTime(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '--:--';
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d);
  },
  bjDateTime(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d);
  },
  cnDate(date: string): string {
    const [y, m, d] = date.split('-');
    return `${y}年${Number(m)}月${Number(d)}日`;
  },
};

export const WEEKDAY = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function weekdayOf(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return WEEKDAY[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/** 涨跌语义色：sign > 0 → up（默认红），< 0 → down（默认绿） */
export function toneClass(v: number, kind: 'text' | 'chip' = 'text'): string {
  if (kind === 'chip') return v > 0 ? 'chip-up' : v < 0 ? 'chip-down' : 'chip-flat';
  return v > 0 ? 'text-up' : v < 0 ? 'text-down' : 'text-ink-2';
}

/** 资金价格方向（利率上行 = 偏紧 = 警示色 up） */
export function rateTone(bp: number, threshold = 0.5): string {
  if (bp > threshold) return 'text-up';
  if (bp < -threshold) return 'text-down';
  return 'text-ink-2';
}

export const REGIME_META: Record<RegimeLevel, { tone: 'down' | 'flat' | 'warn' | 'up'; hint: string }> = {
  loose: { tone: 'down', hint: '资金价格显著低于政策利率，流动性充裕' },
  neutral_loose: { tone: 'down', hint: '资金价格贴近或略低于政策利率' },
  neutral: { tone: 'flat', hint: '资金价格围绕政策利率窄幅波动' },
  neutral_tight: { tone: 'warn', hint: '资金价格上行，关注跨期与税期扰动' },
  tight: { tone: 'up', hint: '资金价格明显高于政策利率，偏紧' },
  stratified: { tone: 'up', hint: '非银融资溢价走阔，流动性分层显著' },
};

/** 客户端兜底的定性标签（当 JSON 未提供 regime_label 时） */
export function deriveRegime(s: LiquiditySnapshot): { label: string; level: RegimeLevel } {
  const mm = s.money_market;
  if (mm.regime_label && mm.regime_level) return { label: mm.regime_label, level: mm.regime_level };
  const spread = mm.dr007_minus_omo_bp;
  const layer = mm.r007_minus_dr007_bp;
  const pct = mm.tightness_percentile;
  if (layer >= 35) return { label: '显著分层', level: 'stratified' };
  if (pct >= 85 || spread >= 20) return { label: '偏紧', level: 'tight' };
  if (pct >= 62) return { label: '中性偏紧', level: 'neutral_tight' };
  if (pct <= 20 && spread <= 0) return { label: '宽松', level: 'loose' };
  if (pct <= 40) return { label: '中性偏松', level: 'neutral_loose' };
  return { label: '中性', level: 'neutral' };
}

export function sumDue(wall: MaturityDay[], n: number): number {
  return wall.slice(0, n).reduce((a, w) => a + w.total_due, 0);
}

export function lastN<T>(arr: T[], n: number): T[] {
  return arr.slice(Math.max(0, arr.length - n));
}

export function changeVs(history: HistoryPoint[], key: keyof HistoryPoint): number | null {
  if (history.length < 2) return null;
  const a = history[history.length - 1][key];
  const b = history[history.length - 2][key];
  if (typeof a !== 'number' || typeof b !== 'number') return null;
  return a - b;
}

export const TOOL_LABEL: Record<string, string> = {
  reverse_repo: '逆回购',
  outright_repo: '买断式逆回购',
  mlf: 'MLF',
  cbs: '央票互换',
  treasury: '国债买卖',
  other: '其他',
};

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
