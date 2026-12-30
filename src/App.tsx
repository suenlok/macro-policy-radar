import { useEffect, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { isNative } from './lib/native';
import { popBack } from './lib/backStack';
import { useSettings } from './hooks/useSettings';
import { useLiquidity } from './hooks/useLiquidity';
import { usePullToRefresh } from './hooks/usePullToRefresh';
import { TABS, TabBar, TopBar, type TabKey } from './components/Chrome';
import { Skeleton, ToastHost, toast } from './components/ui';
import { IconArrowDown, IconRefresh } from './components/Icons';
import { RadarPage } from './pages/RadarPage';
import { MaturityWallPage } from './pages/MaturityWallPage';
import { TrendsPage } from './pages/TrendsPage';
import { ReportPage } from './pages/ReportPage';

const TAB_KEY = 'radar.tab';
const TITLES: Record<TabKey, string> = {
  radar: '今日雷达',
  wall: '到期压力墙',
  trend: '资金价格与趋势',
  report: '早报 · 预警设置',
};

function initialTab(): TabKey {
  const t = sessionStorage.getItem(TAB_KEY) as TabKey | null;
  return t && TABS.some((x) => x.key === t) ? t : 'radar';
}

function LoadingView() {
  return (
    <div className="space-y-3 pt-4">
      <Skeleton className="h-44" />
      <div className="grid grid-cols-2 gap-3">
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
      <Skeleton className="h-20" />
    </div>
  );
}

export default function App() {
  const { settings } = useSettings();
  const liq = useLiquidity(settings);
  const [tab, setTab] = useState<TabKey>(initialTab);
  const scrollRef = useRef<HTMLElement>(null);
  const positions = useRef<Partial<Record<TabKey, number>>>({});

  const refresh = async () => {
    await liq.refresh();
  };
  const { pull, active, progress } = usePullToRefresh(scrollRef, refresh);

  const go = (k: TabKey) => {
    if (scrollRef.current) positions.current[tab] = scrollRef.current.scrollTop;
    setTab(k);
    sessionStorage.setItem(TAB_KEY, k);
  };

  // Android 返回键：先关详情页 / 面板 → 再回首页 → 最后退到后台
  const goRef = useRef(go);
  goRef.current = go;
  const tabRef = useRef(tab);
  tabRef.current = tab;
  useEffect(() => {
    if (!isNative()) return;
    let remove: (() => void) | undefined;
    let disposed = false;
    void CapApp.addListener('backButton', () => {
      if (popBack()) return;
      if (tabRef.current !== 'radar') goRef.current('radar');
      else void CapApp.minimizeApp();
    }).then((h) => {
      if (disposed) void h.remove();
      else remove = () => void h.remove();
    });
    return () => {
      disposed = true;
      remove?.();
    };
  }, []);

  // 切换 Tab 时恢复各自滚动位置
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: positions.current[tab] ?? 0 });
  }, [tab]);

  // 数据源回落提示（仅提示一次）
  const warned = useRef('');
  useEffect(() => {
    const w = liq.warnings[0];
    if (w && warned.current !== w) {
      warned.current = w;
      toast(w.length > 60 ? `${w.slice(0, 60)}…` : w);
    }
  }, [liq.warnings]);

  const data = liq.data;

  return (
    <div className="mx-auto flex h-full max-w-[480px] flex-col bg-bg/40">
      <TopBar title={TITLES[tab]} refreshing={liq.refreshing} onRefresh={() => void refresh()} status={data?.meta.data_source_status} />

      <main ref={scrollRef} className="scroll-area relative flex-1 overflow-y-auto overscroll-contain">
        {/* 下拉刷新指示器 */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 z-10 flex justify-center"
          style={{ transform: `translateY(${pull - 36}px)`, opacity: pull > 4 ? 1 : 0, transition: pull === 0 || active ? 'transform .25s, opacity .2s' : 'none' }}
          aria-hidden
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-surface text-ink-2 shadow-lift ring-1 ring-line">
            {active ? (
              <IconRefresh size={17} className="animate-[spin_0.9s_linear_infinite]" />
            ) : (
              <span style={{ transform: `rotate(${progress >= 1 ? 180 : 0}deg)`, transition: 'transform .2s' }}>
                <IconArrowDown size={17} />
              </span>
            )}
          </div>
        </div>

        <div className="px-4 pb-6" style={{ transform: pull ? `translateY(${pull}px)` : undefined, transition: pull === 0 || active ? 'transform .25s' : 'none' }}>
          {!data && liq.loading && <LoadingView />}
          {!data && !liq.loading && (
            <div className="card card-pad mt-6 text-center">
              <p className="text-sm font-semibold">数据加载失败</p>
              <p className="mt-1 text-xs text-ink-3">{liq.error ?? '无可用数据'}</p>
              <button type="button" className="btn-primary mt-4 w-full" onClick={() => void refresh()}>
                重试
              </button>
            </div>
          )}
          {data && (
            <div key={tab}>
              {tab === 'radar' && <RadarPage data={data} origin={liq.origin} fetchedAt={liq.fetchedAt} alerts={liq.alerts} onNavigate={go} />}
              {tab === 'wall' && <MaturityWallPage data={data} />}
              {tab === 'trend' && <TrendsPage data={data} />}
              {tab === 'report' && <ReportPage data={data} alerts={liq.alerts} />}
            </div>
          )}
        </div>
      </main>

      <TabBar active={tab} onChange={go} />
      <ToastHost />
    </div>
  );
}
