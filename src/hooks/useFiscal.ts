import { useCallback, useEffect, useRef, useState } from 'react';
import type { FiscalLoadOrigin, FiscalSnapshot } from '../types/fiscal';
import { loadFiscalSnapshot, readCachedFiscalSnapshot } from '../lib/fiscalDataSource';
import { dispatchFiscalAlerts, type FiscalAlertHit } from '../lib/fiscalAlerts';
import type { Settings } from '../lib/storage';

export interface FiscalState {
  data: FiscalSnapshot | null;
  origin: FiscalLoadOrigin | null;
  fetchedAt: string | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  warnings: string[];
  alerts: FiscalAlertHit[];
  refresh: () => Promise<void>;
}

export function useFiscal(settings: Settings): FiscalState {
  const cached = useRef(readCachedFiscalSnapshot());
  const [data, setData] = useState<FiscalSnapshot | null>(cached.current?.data ?? null);
  const [origin, setOrigin] = useState<FiscalLoadOrigin | null>(cached.current ? 'cache' : null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(cached.current?.fetchedAt ?? null);
  const [loading, setLoading] = useState(!cached.current);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [alerts, setAlerts] = useState<FiscalAlertHit[]>([]);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const inflight = useRef<Promise<void> | null>(null);

  const refresh = useCallback(async () => {
    if (inflight.current) return inflight.current;
    setRefreshing(true);
    const job = (async () => {
      try {
        const s = settingsRef.current;
        const url = s.fiscalDataUrl.trim() || (s.dataBaseUrl.trim() ? `${s.dataBaseUrl.trim().replace(/\/+$/, '')}/fiscal.json` : '');
        const res = await loadFiscalSnapshot(url);
        setData(res.data);
        setOrigin(res.origin);
        setFetchedAt(res.fetchedAt);
        setWarnings(res.warnings);
        setError(null);
        setAlerts(await dispatchFiscalAlerts(res.data, settingsRef.current));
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

  useEffect(() => {
    void refresh();
  }, [refresh, settings.fiscalDataUrl, settings.dataBaseUrl]);

  useEffect(() => {
    if (data) void dispatchFiscalAlerts(data, settings).then(setAlerts);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.fiscalRules, settings.watchedProvinces]);

  return { data, origin, fetchedAt, loading, refreshing, error, warnings, alerts, refresh };
}
