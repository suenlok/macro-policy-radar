import { useCallback, useEffect, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import type { LiquiditySnapshot, LoadOrigin } from '../types/liquidity';
import { loadSnapshot, readCachedSnapshot } from '../lib/dataSource';
import { dispatchAlerts, type AlertHit } from '../lib/alerts';
import { isNative } from '../lib/native';
import type { Settings } from '../lib/storage';

export interface LiquidityState {
  data: LiquiditySnapshot | null;
  origin: LoadOrigin | null;
  fetchedAt: string | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  warnings: string[];
  alerts: AlertHit[];
  refresh: () => Promise<void>;
}

export function useLiquidity(settings: Settings): LiquidityState {
  const cached = useRef(readCachedSnapshot());
  const [data, setData] = useState<LiquiditySnapshot | null>(cached.current?.data ?? null);
  const [origin, setOrigin] = useState<LoadOrigin | null>(cached.current ? 'cache' : null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(cached.current?.fetchedAt ?? null);
  const [loading, setLoading] = useState(!cached.current);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [alerts, setAlerts] = useState<AlertHit[]>([]);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const inflight = useRef<Promise<void> | null>(null);

  const refresh = useCallback(async () => {
    if (inflight.current) return inflight.current;
    setRefreshing(true);
    const job = (async () => {
      try {
        const s = settingsRef.current;
        const url = s.dataUrl.trim() || (s.dataBaseUrl.trim() ? `${s.dataBaseUrl.trim().replace(/\/+$/, '')}/liquidity.json` : '');
        const res = await loadSnapshot(url);
        setData(res.data);
        setOrigin(res.origin);
        setFetchedAt(res.fetchedAt);
        setWarnings(res.warnings);
        setError(null);
        setAlerts(await dispatchAlerts(res.data, settingsRef.current));
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
        setRefreshing(false);
        inflight.current = null;
      }
    })();
    inflight.current = job;
    return job;
  }, []);

  // 首次加载 & 数据源变更
  useEffect(() => {
    void refresh();
  }, [refresh, settings.dataUrl, settings.dataBaseUrl]);

  // 阈值变更后重新评估
  useEffect(() => {
    if (data) void dispatchAlerts(data, settings).then(setAlerts);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.rules]);

  // 定时刷新 + 回到前台刷新
  useEffect(() => {
    const ms = Math.max(5, settings.autoRefreshMin) * 60_000;
    const timer = window.setInterval(() => void refresh(), ms);
    const onVis = () => document.visibilityState === 'visible' && void refresh();
    document.addEventListener('visibilitychange', onVis);
    let remove: (() => void) | undefined;
    if (isNative()) {
      void CapApp.addListener('resume', () => void refresh()).then((h) => (remove = () => void h.remove()));
    }
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
      remove?.();
    };
  }, [refresh, settings.autoRefreshMin]);

  return { data, origin, fetchedAt, loading, refreshing, error, warnings, alerts, refresh };
}
