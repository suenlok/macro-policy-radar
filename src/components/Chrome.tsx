import type { ReactNode } from 'react';
import {
  IconDebt,
  IconLedger,
  IconMoon,
  IconPoster,
  IconProvince,
  IconRadar,
  IconRefresh,
  IconSun,
  IconTrend,
  IconWall,
} from './Icons';
import { useSettings } from '../hooks/useSettings';

export type EngineKey = 'monetary' | 'fiscal';
export type TabKey = 'radar' | 'wall' | 'trend' | 'report';
export type FiscalTabKey = 'overview' | 'provinces' | 'debt' | 'fiscal_report';

export const MONETARY_TABS: { key: TabKey; label: string; icon: (p: { size?: number }) => ReactNode }[] = [
  { key: 'radar', label: '今日雷达', icon: IconRadar },
  { key: 'wall', label: '到期压力墙', icon: IconWall },
  { key: 'trend', label: '资金趋势', icon: IconTrend },
  { key: 'report', label: '早报·预警', icon: IconPoster },
];

export const FISCAL_TABS: { key: FiscalTabKey; label: string; icon: (p: { size?: number }) => ReactNode }[] = [
  { key: 'overview', label: '两本账', icon: IconLedger },
  { key: 'provinces', label: '31省排行', icon: IconProvince },
  { key: 'debt', label: '地方债', icon: IconDebt },
  { key: 'fiscal_report', label: '体检·预警', icon: IconPoster },
];

export const TABS = MONETARY_TABS;

export function TopBar({
  engine,
  onEngineChange,
  refreshing,
  onRefresh,
  status,
}: {
  engine: EngineKey;
  onEngineChange: (e: EngineKey) => void;
  refreshing: boolean;
  onRefresh: () => void;
  status?: 'live' | 'fallback';
}) {
  const { isDark, update } = useSettings();
  return (
    <header className="relative z-20 shrink-0 bg-bg/90 pt-safe backdrop-blur-md">
      <div className="flex min-h-[var(--topbar-h)] items-center gap-2 px-3.5 py-1.5">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-navy text-white dark:bg-accent/15 dark:text-accent">
          {engine === 'monetary' ? <IconRadar size={16} /> : <IconLedger size={16} />}
        </div>

        {/* 双核心引擎一键切换：央行货币 ↔ 财政地方债 */}
        <div className="inline-flex shrink-0 rounded-lg bg-sunken p-0.5 text-xs font-semibold" role="group" aria-label="宏观引擎切换">
          <button
            type="button"
            id="engine-monetary"
            aria-pressed={engine === 'monetary'}
            onClick={() => onEngineChange('monetary')}
            className={`whitespace-nowrap rounded-md px-2.5 py-1 transition-colors ${
              engine === 'monetary' ? 'bg-navy text-white shadow-card dark:bg-accent dark:text-[#06101c]' : 'text-ink-2'
            }`}
          >
            央行
          </button>
          <button
            type="button"
            id="engine-fiscal"
            aria-pressed={engine === 'fiscal'}
            onClick={() => onEngineChange('fiscal')}
            className={`whitespace-nowrap rounded-md px-2.5 py-1 transition-colors ${
              engine === 'fiscal' ? 'bg-navy text-white shadow-card dark:bg-accent dark:text-[#06101c]' : 'text-ink-2'
            }`}
          >
            财政
          </button>
        </div>

        <div className="min-w-0 flex-1">
          <p className="hidden truncate text-2xs font-medium leading-snug text-ink-3 min-[360px]:block">
            {engine === 'monetary' ? '流动性 9:20' : '两本账 · 31省'}
          </p>
        </div>

        {status && (
          <span className={`shrink-0 ${status === 'live' ? 'chip-down' : 'chip-warn'}`} title={status === 'live' ? '实时数据' : '兜底/模拟数据'}>
            <span className={`h-1.5 w-1.5 rounded-full ${status === 'live' ? 'bg-down' : 'bg-warn'}`} />
            {status === 'live' ? '实盘' : '基线'}
          </span>
        )}
        <button
          type="button"
          id="btn-theme"
          aria-label={isDark ? '切换到浅色晨报模式' : '切换到深色专业模式'}
          onClick={() => update({ theme: isDark ? 'light' : 'dark' })}
          className="pressable shrink-0 rounded-full p-1.5 text-ink-2 hover:bg-sunken"
        >
          {isDark ? <IconSun size={18} /> : <IconMoon size={18} />}
        </button>
        <button type="button" id="btn-refresh" aria-label="刷新数据" onClick={onRefresh} className="pressable -mr-1.5 shrink-0 rounded-full p-1.5 text-ink-2 hover:bg-sunken">
          <IconRefresh size={18} className={refreshing ? 'animate-[spin_0.9s_linear_infinite]' : ''} />
        </button>
      </div>
      <div className="h-px bg-line/70" />
    </header>
  );
}

export function TabBar<K extends string>({
  items,
  active,
  onChange,
}: {
  items: { key: K; label: string; icon: (p: { size?: number }) => ReactNode }[];
  active: K;
  onChange: (k: K) => void;
}) {
  return (
    <nav className="relative z-20 shrink-0 border-t hairline bg-surface/95 pb-safe backdrop-blur-md" aria-label="主导航">
      <div className="grid min-h-[var(--tabbar-h)] grid-cols-4">
        {items.map((t) => {
          const on = t.key === active;
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              id={`tab-${t.key}`}
              aria-current={on ? 'page' : undefined}
              onClick={() => onChange(t.key)}
              className={`pressable relative flex min-w-0 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[10.5px] font-medium leading-tight outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/40 ${on ? 'text-ink' : 'text-ink-3'}`}
            >
              <span className={`absolute top-0 h-[2px] w-6 rounded-full transition-all duration-300 ${on ? 'bg-navy opacity-100 dark:bg-accent' : 'opacity-0'}`} />
              <Icon size={21} />
              <span className="max-w-full truncate">{t.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
