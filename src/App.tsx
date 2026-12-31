import { useEffect, useMemo, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { isNative } from './lib/native';
import { popBack } from './lib/backStack';
import { useSettings } from './hooks/useSettings';
import { useLiquidity } from './hooks/useLiquidity';
import { useFiscal } from './hooks/useFiscal';
import { useBanking } from './hooks/useBanking';
import { useSecurities } from './hooks/useSecurities';
import { mergeBankingWithLive, mergeLiquidityWithLive, mergeSecuritiesWithLive, useLiveQuotes } from './hooks/useLiveQuotes';
import { usePullToRefresh } from './hooks/usePullToRefresh';
import { evaluateMacroRules } from './lib/macroAlerts';
import { MAIN_TABS, TabBar, TopBar, type MainTabKey } from './components/Chrome';
import { Skeleton, ToastHost, toast } from './components/ui';
import { IconArrowDown, IconRefresh } from './components/Icons';
import { LiquidityTab } from './pages/liquidity/LiquidityTab';
import { FiscalTab } from './pages/fiscal/FiscalTab';
import { BankingTab } from './pages/banking/BankingTab';
import { SecuritiesTab } from './pages/securities/SecuritiesTab';
import { BriefingTab } from './pages/briefing/BriefingTab';

const TAB_KEY = 'macrofin.tab';

function initialTab(): MainTabKey {
  const t = sessionStorage.getItem(TAB_KEY) as MainTabKey | null;
  return t && MAIN_TABS.some((x) => x.key === t) ? t : 'liquidity';
}

function LoadingView() {
  return (
    <div className="space-y-3 pt-4">
      <Skeleton className="h-44" />
      <div className="grid grid-cols-2 gap-3">
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
      <Skeleton className="h-48" />
    </div>
  );
}

function ErrorBox({ title, msg, onRetry }: { title: string; msg: string | null; onRetry: () => void }) {
  return (
    <div className="card card-pad mt-6 text-center">
      <p className="text-sm font-semibold">{title}</p>
      <p className="mt-1 text-xs text-ink-3">{msg ?? '无可用数据'}</p>
      <button type="button" className="btn-primary mt-4 w-full" onClick={onRetry}>
        重试
      </button>
    </div>
  );
}

export default function App() {
  const { settings } = useSettings();
  const liq = useLiquidity(settings);
  const fis = useFiscal(settings);
  const bnk = useBanking(settings);
  const sec = useSecurities(settings);
  const live = useLiveQuotes();

  const liqData = useMemo(() => mergeLiquidityWithLive(liq.data, live.tick), [liq.data, live.tick]);
  const bnkData = useMemo(() => mergeBankingWithLive(bnk.data, live.tick), [bnk.data, live.tick]);
  const secData = useMemo(() => mergeSecuritiesWithLive(sec.data, live.tick), [sec.data, live.tick]);

  const [tab, setTab] = useState<MainTabKey>(initialTab);
  const scrollRef = useRef<HTMLElement>(null);
  const positions = useRef<Partial<Record<MainTabKey, number>>>({});

  const refreshAll = async () => {
    await Promise.all([liq.refresh(), fis.refresh(), bnk.refresh(), sec.refresh(), live.refreshLive()]);
  };

  const refreshCurrent = async () => {
    if (tab === 'liquidity') await Promise.all([liq.refresh(), live.refreshLive()]);
    else if (tab === 'fiscal') await fis.refresh();
    else if (tab === 'banking') await Promise.all([bnk.refresh(), live.refreshLive()]);
    else if (tab === 'securities') await Promise.all([sec.refresh(), live.refreshLive()]);
    else await refreshAll();
  };

  const { pull, active, progress } = usePullToRefresh(scrollRef, refreshCurrent);

  const go = (k: MainTabKey) => {
    if (scrollRef.current) positions.current[tab] = scrollRef.current.scrollTop;
    setTab(k);
    sessionStorage.setItem(TAB_KEY, k);
  };

  const goRef = useRef(go);
  goRef.current = go;
  const tabRef = useRef(tab);
  tabRef.current = tab;

  // Android 返回键：先关详情页 / 抽屉 → 再回首 Tab → 最后退后台
  useEffect(() => {
    if (!isNative()) return;
    let remove: (() => void) | undefined;
    let disposed = false;
    void CapApp.addListener('backButton', () => {
      if (popBack()) return;
      if (tabRef.current !== 'liquidity') goRef.current('liquidity');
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

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: positions.current[tab] ?? 0 });
  }, [tab]);

  const macroHits = useMemo(
    () => evaluateMacroRules(settings.macroRules, settings.watchedProvinces, liqData, fis.data, bnkData, secData),
    [settings.macroRules, settings.watchedProvinces, liqData, fis.data, bnkData, secData],
  );

  const warned = useRef('');
  const curWarn =
    tab === 'liquidity' ? liq.warnings[0] : tab === 'fiscal' ? fis.warnings[0] : tab === 'banking' ? bnk.warnings[0] : tab === 'securities' ? sec.warnings[0] : undefined;
  useEffect(() => {
    if (curWarn && warned.current !== curWarn) {
      warned.current = curWarn;
      toast(curWarn.length > 60 ? `${curWarn.slice(0, 60)}…` : curWarn);
    }
  }, [curWarn]);

  const activeMeta = MAIN_TABS.find((t) => t.key === tab)!;
  const curRefreshing =
    tab === 'liquidity'
      ? liq.refreshing
      : tab === 'fiscal'
        ? fis.refreshing
        : tab === 'banking'
          ? bnk.refreshing
          : tab === 'securities'
            ? sec.refreshing
            : liq.refreshing || fis.refreshing || bnk.refreshing || sec.refreshing;

  const curStatus =
    tab === 'liquidity'
      ? liqData?.meta.data_source_status
      : tab === 'fiscal'
        ? fis.data?.meta.data_source_status
        : tab === 'banking'
          ? bnkData?.meta.data_source_status
          : tab === 'securities'
            ? secData?.meta.data_source_status
            : liqData?.meta.data_source_status ?? fis.data?.meta.data_source_status;

  return (
    <div className="mx-auto flex h-full max-w-[480px] flex-col bg-bg/40">
      <TopBar
        title={activeMeta.title}
        refreshing={curRefreshing}
        onRefresh={() => void refreshCurrent()}
        status={curStatus}
        alertCount={tab === 'briefing' ? 0 : macroHits.length}
        onAlertClick={() => go('briefing')}
      />

      <main ref={scrollRef} className="scroll-area relative flex-1 overflow-y-auto overscroll-contain">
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
          {tab === 'liquidity' && (
            <>
              {!liqData && liq.loading && <LoadingView />}
              {!liqData && !liq.loading && <ErrorBox title="流动性数据加载失败" msg={liq.error} onRetry={() => void liq.refresh()} />}
              {liqData && <LiquidityTab data={liqData} origin={liq.origin} fetchedAt={liq.fetchedAt} alerts={liq.alerts} onGoBriefing={() => go('briefing')} />}
            </>
          )}

          {tab === 'fiscal' && (
            <>
              {!fis.data && fis.loading && <LoadingView />}
              {!fis.data && !fis.loading && <ErrorBox title="财政数据加载失败" msg={fis.error} onRetry={() => void fis.refresh()} />}
              {fis.data && <FiscalTab data={fis.data} origin={fis.origin} fetchedAt={fis.fetchedAt} alerts={fis.alerts} onGoBriefing={() => go('briefing')} />}
            </>
          )}

          {tab === 'banking' && (
            <>
              {!bnkData && bnk.loading && <LoadingView />}
              {!bnkData && !bnk.loading && <ErrorBox title="银行业数据加载失败" msg={bnk.error} onRetry={() => void bnk.refresh()} />}
              {bnkData && (
                <BankingTab
                  data={bnkData}
                  liveTick={live.tick}
                  liveConnected={live.connected}
                  liveOn={live.liveOn}
                  onToggleLive={() => live.setLiveOn((v) => !v)}
                />
              )}
            </>
          )}

          {tab === 'securities' && (
            <>
              {!secData && sec.loading && <LoadingView />}
              {!secData && !sec.loading && <ErrorBox title="证券业数据加载失败" msg={sec.error} onRetry={() => void sec.refresh()} />}
              {secData && (
                <SecuritiesTab
                  data={secData}
                  liveTick={live.tick}
                  liveConnected={live.connected}
                  liveOn={live.liveOn}
                  onToggleLive={() => live.setLiveOn((v) => !v)}
                />
              )}
            </>
          )}

          {tab === 'briefing' && (
            <BriefingTab liq={liqData} fis={fis.data} bnk={bnkData} sec={secData} onNavigate={go} onRefreshAll={refreshAll} />
          )}
        </div>
      </main>

      <TabBar active={tab} onChange={go} alertCount={macroHits.length} />
      <ToastHost />
    </div>
  );
}
