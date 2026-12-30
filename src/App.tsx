import { useEffect, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { isNative } from './lib/native';
import { popBack } from './lib/backStack';
import { useSettings } from './hooks/useSettings';
import { useLiquidity } from './hooks/useLiquidity';
import { useFiscal } from './hooks/useFiscal';
import { usePullToRefresh } from './hooks/usePullToRefresh';
import { FISCAL_TABS, MONETARY_TABS, TabBar, TopBar, type EngineKey, type FiscalTabKey, type TabKey } from './components/Chrome';
import { Skeleton, ToastHost, toast } from './components/ui';
import { IconArrowDown, IconRefresh } from './components/Icons';
import { RadarPage } from './pages/RadarPage';
import { MaturityWallPage } from './pages/MaturityWallPage';
import { TrendsPage } from './pages/TrendsPage';
import { ReportPage } from './pages/ReportPage';
import { FiscalOverviewPage } from './pages/fiscal/FiscalOverviewPage';
import { ProvincesPage } from './pages/fiscal/ProvincesPage';
import { LocalDebtPage } from './pages/fiscal/LocalDebtPage';
import { FiscalReportPage } from './pages/fiscal/FiscalReportPage';

const ENGINE_KEY = 'radar.engine';
const TAB_KEY = 'radar.tab';
const FTAB_KEY = 'radar.ftab';

function initialEngine(): EngineKey {
  return sessionStorage.getItem(ENGINE_KEY) === 'fiscal' ? 'fiscal' : 'monetary';
}
function initialTab(): TabKey {
  const t = sessionStorage.getItem(TAB_KEY) as TabKey | null;
  return t && MONETARY_TABS.some((x) => x.key === t) ? t : 'radar';
}
function initialFiscalTab(): FiscalTabKey {
  const t = sessionStorage.getItem(FTAB_KEY) as FiscalTabKey | null;
  return t && FISCAL_TABS.some((x) => x.key === t) ? t : 'overview';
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
  const fiscal = useFiscal(settings);

  const [engine, setEngine] = useState<EngineKey>(initialEngine);
  const [tab, setTab] = useState<TabKey>(initialTab);
  const [ftab, setFtab] = useState<FiscalTabKey>(initialFiscalTab);
  const scrollRef = useRef<HTMLElement>(null);
  const positions = useRef<Record<string, number>>({});

  const activeKey = engine === 'monetary' ? `m:${tab}` : `f:${ftab}`;

  const refresh = async () => {
    await (engine === 'monetary' ? liq.refresh() : fiscal.refresh());
  };
  const { pull, active, progress } = usePullToRefresh(scrollRef, refresh);

  const saveScroll = () => {
    if (scrollRef.current) positions.current[activeKey] = scrollRef.current.scrollTop;
  };

  const switchEngine = (next: EngineKey) => {
    if (next === engine) return;
    saveScroll();
    setEngine(next);
    sessionStorage.setItem(ENGINE_KEY, next);
  };

  const goMonetary = (k: TabKey) => {
    saveScroll();
    setTab(k);
    sessionStorage.setItem(TAB_KEY, k);
  };

  const goFiscal = (k: FiscalTabKey) => {
    saveScroll();
    setFtab(k);
    sessionStorage.setItem(FTAB_KEY, k);
  };

  // Android 返回键：先关详情页 / 面板 → 再回当前引擎首页 → 最后退到后台
  const stateRef = useRef({ engine, tab, ftab, goMonetary, goFiscal });
  stateRef.current = { engine, tab, ftab, goMonetary, goFiscal };
  useEffect(() => {
    if (!isNative()) return;
    let remove: (() => void) | undefined;
    let disposed = false;
    void CapApp.addListener('backButton', () => {
      if (popBack()) return;
      const s = stateRef.current;
      if (s.engine === 'monetary' && s.tab !== 'radar') s.goMonetary('radar');
      else if (s.engine === 'fiscal' && s.ftab !== 'overview') s.goFiscal('overview');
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

  // 切换引擎 / Tab 时恢复各自滚动位置
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: positions.current[activeKey] ?? 0 });
  }, [activeKey]);

  // 数据源回落提示（仅提示一次）
  const warned = useRef('');
  const curWarnings = engine === 'monetary' ? liq.warnings : fiscal.warnings;
  useEffect(() => {
    const w = curWarnings[0];
    if (w && warned.current !== w) {
      warned.current = w;
      toast(w.length > 60 ? `${w.slice(0, 60)}…` : w);
    }
  }, [curWarnings]);

  const isMonetary = engine === 'monetary';
  const curStatus = isMonetary ? liq.data?.meta.data_source_status : fiscal.data?.meta.data_source_status;
  const curRefreshing = isMonetary ? liq.refreshing : fiscal.refreshing;

  return (
    <div className={`mx-auto flex h-full max-w-[480px] flex-col bg-bg/40 ${engine === 'fiscal' ? 'engine-fiscal' : ''}`}>
      <TopBar engine={engine} onEngineChange={switchEngine} refreshing={curRefreshing} onRefresh={() => void refresh()} status={curStatus} />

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
          {isMonetary ? (
            <>
              {!liq.data && liq.loading && <LoadingView />}
              {!liq.data && !liq.loading && (
                <div className="card card-pad mt-6 text-center">
                  <p className="text-sm font-semibold">流动性数据加载失败</p>
                  <p className="mt-1 text-xs text-ink-3">{liq.error ?? '无可用数据'}</p>
                  <button type="button" className="btn-primary mt-4 w-full" onClick={() => void liq.refresh()}>
                    重试
                  </button>
                </div>
              )}
              {liq.data && (
                <div key={`m-${tab}`}>
                  {tab === 'radar' && <RadarPage data={liq.data} origin={liq.origin} fetchedAt={liq.fetchedAt} alerts={liq.alerts} onNavigate={goMonetary} />}
                  {tab === 'wall' && <MaturityWallPage data={liq.data} />}
                  {tab === 'trend' && <TrendsPage data={liq.data} />}
                  {tab === 'report' && <ReportPage data={liq.data} alerts={liq.alerts} />}
                </div>
              )}
            </>
          ) : (
            <>
              {!fiscal.data && fiscal.loading && <LoadingView />}
              {!fiscal.data && !fiscal.loading && (
                <div className="card card-pad mt-6 text-center">
                  <p className="text-sm font-semibold">财政数据加载失败</p>
                  <p className="mt-1 text-xs text-ink-3">{fiscal.error ?? '无可用数据'}</p>
                  <button type="button" className="btn-primary mt-4 w-full" onClick={() => void fiscal.refresh()}>
                    重试
                  </button>
                </div>
              )}
              {fiscal.data && (
                <div key={`f-${ftab}`}>
                  {ftab === 'overview' && (
                    <FiscalOverviewPage
                      data={fiscal.data}
                      origin={fiscal.origin}
                      fetchedAt={fiscal.fetchedAt}
                      alerts={fiscal.alerts}
                      onNavigateReport={() => goFiscal('fiscal_report')}
                    />
                  )}
                  {ftab === 'provinces' && <ProvincesPage data={fiscal.data} />}
                  {ftab === 'debt' && <LocalDebtPage data={fiscal.data} />}
                  {ftab === 'fiscal_report' && <FiscalReportPage data={fiscal.data} alerts={fiscal.alerts} />}
                </div>
              )}
            </>
          )}
        </div>
      </main>

      {isMonetary ? (
        <TabBar items={MONETARY_TABS} active={tab} onChange={goMonetary} />
      ) : (
        <TabBar items={FISCAL_TABS} active={ftab} onChange={goFiscal} />
      )}
      <ToastHost />
    </div>
  );
}
