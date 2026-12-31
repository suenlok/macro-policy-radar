import type { ReactNode } from 'react';
import {
  IconDebt,
  IconLedger,
  IconMoon,
  IconPoster,
  IconRadar,
  IconRefresh,
  IconSun,
  IconTrend,
} from './Icons';
import { useSettings } from '../hooks/useSettings';

export type TabKey = 'radar' | 'wall' | 'trend' | 'report';
export type MainTabKey = 'liquidity' | 'fiscal' | 'banking' | 'securities' | 'briefing';

export const MAIN_TABS: { key: MainTabKey; label: string; title: string; icon: (p: { size?: number }) => ReactNode }[] = [
  { key: 'liquidity', label: '流动性', title: '央行流动性', icon: IconRadar },
  { key: 'fiscal', label: '财政', title: '全国财政', icon: IconLedger },
  { key: 'banking', label: '银行业', title: '银行业监控', icon: IconDebt },
  { key: 'securities', label: '证券业', title: '证券与市场', icon: IconTrend },
  { key: 'briefing', label: '早报', title: '全景早报', icon: IconPoster },
];

export function TopBar({
  title,
  refreshing,
  onRefresh,
  status,
  alertCount = 0,
  onAlertClick,
}: {
  title: string;
  refreshing: boolean;
  onRefresh: () => void;
  status?: 'live' | 'fallback';
  alertCount?: number;
  onAlertClick?: () => void;
}) {
  const { isDark, update } = useSettings();
  return (
    <header className="relative z-20 shrink-0 bg-bg/90 pt-safe backdrop-blur-md">
      <div className="flex min-h-[var(--topbar-h)] items-center gap-1.5 px-3 py-1.5">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-navy text-white dark:bg-accent/15 dark:text-accent">
          <IconRadar size={16} />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[14.5px] font-semibold leading-snug tracking-tight">{title}</h1>
          <p className="truncate text-[10px] leading-snug text-ink-3">宏策雷达 · MacroFin</p>
        </div>
        {alertCount > 0 && onAlertClick && (
          <button type="button" onClick={onAlertClick} className="chip-up shrink-0 px-1.5 pressable">
            {alertCount}警
          </button>
        )}
        {status && (
          <span className={`shrink-0 px-1.5 ${status === 'live' ? 'chip-down' : 'chip-warn'}`} title={status === 'live' ? '实时数据' : '兜底/模拟数据'}>
            <span className={`h-1.5 w-1.5 rounded-full ${status === 'live' ? 'bg-down' : 'bg-warn'}`} />
            {status === 'live' ? '实盘' : '基线'}
          </span>
        )}
        <button
          type="button"
          id="btn-theme"
          aria-label={isDark ? '切换到浅色晨报模式' : '切换到深色暗盘模式'}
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

export function TabBar({
  active,
  onChange,
  alertCount = 0,
}: {
  active: MainTabKey;
  onChange: (k: MainTabKey) => void;
  alertCount?: number;
}) {
  return (
    <nav className="relative z-20 shrink-0 border-t hairline bg-surface/95 pb-safe backdrop-blur-md" aria-label="主导航">
      <div className="grid min-h-[var(--tabbar-h)] grid-cols-5">
        {MAIN_TABS.map((t) => {
          const on = t.key === active;
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              id={`tab-${t.key}`}
              aria-current={on ? 'page' : undefined}
              onClick={() => onChange(t.key)}
              className={`pressable relative flex min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 py-1.5 text-[10px] font-medium leading-tight outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/40 ${on ? 'text-ink' : 'text-ink-3'}`}
            >
              <span className={`absolute top-0 h-[2px] w-5 rounded-full transition-all duration-300 ${on ? 'bg-navy opacity-100 dark:bg-accent' : 'opacity-0'}`} />
              <span className="relative">
                <Icon size={20} />
                {t.key === 'briefing' && alertCount > 0 && (
                  <span className="absolute -right-1.5 -top-0.5 h-2 w-2 rounded-full bg-up ring-2 ring-surface" />
                )}
              </span>
              <span className="max-w-full truncate">{t.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
