import { useCallback, useEffect, useRef, useState } from 'react';
import type { LoadOrigin } from '../types/liquidity';
import type { BankingSnapshot } from '../types/banking';
import { bankingStore } from '../lib/sectorData';
import type { Settings } from '../lib/storage';

export interface BankingState {
  data: BankingSnapshot | null;
  origin: LoadOrigin | null;
  fetchedAt: string | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  warnings: string[];
  refresh: () => Promise<void>;
}

export function useBanking(settings: Settings): BankingState {
  const cached = useRef(bankingStore.readCache());
  const [data, setData] = useState<BankingSnapshot | null>(cached.current?.data ?? null);
  const [origin, setOrigin] = useState<LoadOrigin | null>(cached.current ? 'cache' : null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(cached.current?.fetchedAt ?? null);
  const [loading, setLoading] = useState(!cached.current);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const baseRef = useRef(settings.dataBaseUrl);
  baseRef.current = settings.dataBaseUrl;
  const inflight = useRef<Promise<void> | null>(null);

  const refresh = useCallback(async () => {
    if (inflight.current) return inflight.current;
    setRefreshing(true);
    const job = (async () => {
      try {
        const res = await bankingStore.load(baseRef.current);
        setData(res.data);
        setOrigin(res.origin);
        setFetchedAt(res.fetchedAt);
        setWarnings(res.warnings);
        setError(null);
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
  }, [refresh, settings.dataBaseUrl]);

  return { data, origin, fetchedAt, loading, refreshing, error, warnings, refresh };
}
