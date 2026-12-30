/** 从 CSS 变量读取当前主题色，供 ECharts 使用（ECharts 不认识 CSS 变量） */
export interface Palette {
  ink: string;
  ink2: string;
  ink3: string;
  line: string;
  surface: string;
  sunken: string;
  accent: string;
  navy: string;
  up: string;
  down: string;
  warn: string;
  alpha: (name: keyof Omit<Palette, 'alpha' | 'isDark'>, a: number) => string;
  isDark: boolean;
}

const VARS: Record<string, string> = {
  ink: '--c-ink',
  ink2: '--c-ink-2',
  ink3: '--c-ink-3',
  line: '--c-line',
  surface: '--c-surface',
  sunken: '--c-sunken',
  accent: '--c-accent',
  navy: '--c-navy',
  up: '--c-up',
  down: '--c-down',
  warn: '--c-warn',
};

export function readPalette(): Palette {
  const cs = getComputedStyle(document.documentElement);
  const raw: Record<string, string> = {};
  for (const [k, v] of Object.entries(VARS)) raw[k] = cs.getPropertyValue(v).trim() || '0 0 0';
  const rgb = (t: string, a = 1) => `rgba(${t.split(/\s+/).join(',')},${a})`;
  const p = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, rgb(v)])) as Record<string, string>;
  return {
    ...(p as unknown as Omit<Palette, 'alpha' | 'isDark'>),
    alpha: (name, a) => rgb(raw[name], a),
    isDark: document.documentElement.classList.contains('dark'),
  };
}

export const FONT_NUM = '"Inter Variable", "PingFang SC", "Noto Sans CJK SC", sans-serif';

export function baseAxis(p: Palette) {
  return {
    axisLine: { lineStyle: { color: p.line } },
    axisTick: { show: false },
    axisLabel: { color: p.ink3, fontSize: 10, fontFamily: FONT_NUM, hideOverlap: true },
    splitLine: { lineStyle: { color: p.alpha('line', 0.7), type: [3, 3] as number[] } },
  };
}

export function baseTooltip(p: Palette) {
  return {
    trigger: 'axis' as const,
    confine: true,
    backgroundColor: p.isDark ? 'rgba(15,25,41,0.96)' : 'rgba(255,255,255,0.97)',
    borderColor: p.line,
    borderWidth: 1,
    padding: [8, 10],
    textStyle: { color: p.ink, fontSize: 11, fontFamily: FONT_NUM },
    extraCssText: 'border-radius:10px;box-shadow:0 8px 24px -10px rgba(15,41,66,.35);',
    axisPointer: { type: 'line' as const, lineStyle: { color: p.ink3, type: 'dashed' as const } },
  };
}
