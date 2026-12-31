import type { LoadOrigin } from '../types/liquidity';
import type { BankingSnapshot } from '../types/banking';
import type { SecuritiesSnapshot } from '../types/securities';
import { DEFAULT_DATA_BASE_URL } from './storage';

export interface SectorLoadResult<T> {
  data: T;
  origin: LoadOrigin;
  url: string;
  fetchedAt: string;
  warnings: string[];
}

export function resolveSectorUrl(baseUrl: string | undefined, file: string): string {
  const clean = (baseUrl ?? '').trim().replace(/\/+$/, '');
  return clean ? `${clean}/${file}` : '';
}

async function fetchJson(url: string, timeoutMs = 8000): Promise<unknown> {
  const ac = new AbortController();
  const t = window.setTimeout(() => ac.abort(), timeoutMs);
  try {
    const bust = url.startsWith('./') ? '' : (url.includes('?') ? '&' : '?') + `_t=${Math.floor(Date.now() / 60000)}`;
    const res = await fetch(url + bust, { signal: ac.signal, cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    window.clearTimeout(t);
  }
}

function makeSectorLoader<T extends { meta: { updated_at: string } }>(
  cacheKey: string,
  fileName: string,
  validate: (x: unknown) => x is T,
) {
  const bundled = `./data/${fileName}`;
  const ts = (d: T) => Date.parse(d.meta.updated_at) || 0;

  const readCache = (): SectorLoadResult<T> | null => {
    try {
      const raw = localStorage.getItem(cacheKey);
      if (!raw) return null;
      const c = JSON.parse(raw) as { data: T; url: string; fetchedAt: string };
      return validate(c?.data) ? { data: c.data, origin: 'cache', url: c.url, fetchedAt: c.fetchedAt, warnings: [] } : null;
    } catch {
      return null;
    }
  };

  const writeCache = (data: T, url: string) => {
    try {
      localStorage.setItem(cacheKey, JSON.stringify({ data, url, fetchedAt: new Date().toISOString() }));
    } catch {
      /* 忽略 */
    }
  };

  const load = async (customBaseUrl?: string): Promise<SectorLoadResult<T>> => {
    const warnings: string[] = [];
    const candidates: { url: string; origin: LoadOrigin }[] = [];
    const cUrl = resolveSectorUrl(customBaseUrl, fileName);
    const dUrl = resolveSectorUrl(DEFAULT_DATA_BASE_URL, fileName);
    if (cUrl) candidates.push({ url: cUrl, origin: 'custom' });
    if (dUrl && dUrl !== cUrl) candidates.push({ url: dUrl, origin: 'remote' });
    candidates.push({ url: bundled, origin: 'bundled' });

    const cache = readCache();
    let best: SectorLoadResult<T> | null = null;
    for (const c of candidates) {
      try {
        const json = await fetchJson(c.url);
        if (!validate(json)) {
          warnings.push(`${c.origin === 'bundled' ? '内置数据' : c.url} 结构校验失败`);
          continue;
        }
        best = { data: json, origin: c.origin, url: c.url, fetchedAt: new Date().toISOString(), warnings };
        break;
      } catch (e) {
        if (c.origin !== 'bundled') warnings.push(`${fileName} 拉取失败：${(e as Error).message}`);
      }
    }
    if (cache && (!best || ts(cache.data) > ts(best.data))) {
      return { ...cache, warnings };
    }
    if (best) {
      if (best.origin !== 'bundled' || !cache) writeCache(best.data, best.url);
      return best;
    }
    throw new Error(warnings.join('；') || `无可用 ${fileName}`);
  };

  return { load, readCache };
}

export function validateBanking(x: unknown): x is BankingSnapshot {
  if (!x || typeof x !== 'object') return false;
  const s = x as Record<string, any>;
  return !!(
    s.meta?.updated_at &&
    s.regulatory_quarterly?.overall &&
    Array.isArray(s.regulatory_quarterly?.by_type) &&
    Array.isArray(s.credit_transmission?.history_24m) &&
    Array.isArray(s.funding_and_valuations?.listed_banks)
  );
}

export function validateSecurities(x: unknown): x is SecuritiesSnapshot {
  if (!x || typeof x !== 'object') return false;
  const s = x as Record<string, any>;
  return !!(
    s.meta?.updated_at &&
    s.market_activity?.history_60d &&
    s.erp_valuation?.history_5y &&
    Array.isArray(s.etf_flows?.items) &&
    Array.isArray(s.direct_financing?.monthly_12m)
  );
}

export const bankingStore = makeSectorLoader<BankingSnapshot>('radar.banking.v1', 'banking.json', validateBanking);
export const securitiesStore = makeSectorLoader<SecuritiesSnapshot>('radar.securities.v1', 'securities.json', validateSecurities);
