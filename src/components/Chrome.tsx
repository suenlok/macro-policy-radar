import type { ReactNode } from 'react';
import { IconMoon, IconPoster, IconRadar, IconRefresh, IconSun, IconTrend, IconWall } from './Icons';
import { useSettings } from '../hooks/useSettings';

export type TabKey = 'radar' | 'wall' | 'trend' | 'report';

export const TABS: { key: TabKey; label: string; icon: (p: { size?: number }) => ReactNode }[] = [
  { key: 'radar', label: '今日雷达', icon: IconRadar },
  { key: 'wall', label: '到期压力墙', icon: IconWall },
  { key: 'trend', label: '资金趋势', icon: IconTrend },
  { key: 'report', label: '早报·预警', icon: IconPoster },
];

export function TopBar({ title, refreshing, onRefresh, status }: { title: string; refreshing: boolean; onRefresh: () => void; status?: 'live' | 'fallback' }) {
  const { isDark, update } = useSettings();
  return (
    <header className="relative z-20 shrink-0 bg-bg/90 pt-safe backdrop-blur-md">
      <div className="flex min-h-[var(--topbar-h)] items-center gap-2 px-4 py-1.5">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-navy text-white dark:bg-accent/15 dark:text-accent">
          <IconRadar size={17} />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[15px] font-semibold leading-snug tracking-tight">{title}</h1>
          <p className="truncate text-2xs leading-snug text-ink-3">央行流动性早 9:20 雷达</p>
        </div>
        {status && (
          <span className={`shrink-0 ${status === 'live' ? 'chip-down' : 'chip-warn'}`} title={status === 'live' ? '实时数据' : '兜底/模拟数据'}>
            <span className={`h-1.5 w-1.5 rounded-full ${status === 'live' ? 'bg-down' : 'bg-warn'}`} />
            {status === 'live' ? '实盘' : '兜底'}
          </span>
        )}
        <button
          type="button"
          id="btn-theme"
          aria-label={isDark ? '切换到浅色晨报模式' : '切换到深色专业模式'}
          onClick={() => update({ theme: isDark ? 'light' : 'dark' })}
          className="pressable shrink-0 rounded-full p-2 text-ink-2 hover:bg-sunken"
        >
          {isDark ? <IconSun size={19} /> : <IconMoon size={19} />}
        </button>
        <button type="button" id="btn-refresh" aria-label="刷新数据" onClick={onRefresh} className="pressable -mr-2 shrink-0 rounded-full p-2 text-ink-2 hover:bg-sunken">
          <IconRefresh size={19} className={refreshing ? 'animate-[spin_0.9s_linear_infinite]' : ''} />
        </button>
      </div>
      <div className="h-px bg-line/70" />
    </header>
  );
}

export function TabBar({ active, onChange }: { active: TabKey; onChange: (k: TabKey) => void }) {
  return (
    <nav className="relative z-20 shrink-0 border-t hairline bg-surface/95 pb-safe backdrop-blur-md" aria-label="主导航">
      <div className="grid min-h-[var(--tabbar-h)] grid-cols-4">
        {TABS.map((t) => {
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
