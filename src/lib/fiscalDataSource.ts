import type { FiscalLoadOrigin, FiscalSnapshot } from '../types/fiscal';
import { DEFAULT_FISCAL_DATA_URL } from './storage';

const CACHE_KEY = 'radar.fiscal.snapshot.v1';
const BUNDLED_URL = './data/fiscal_latest.json';

export interface FiscalLoadResult {
  data: FiscalSnapshot;
  origin: FiscalLoadOrigin;
  url: string;
  fetchedAt: string;
  warnings: string[];
}

export function validateFiscalSnapshot(x: unknown): x is FiscalSnapshot {
  if (!x || typeof x !== 'object') return false;
  const s = x as Record<string, any>;
  const isNum = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  if (!s.meta || typeof s.meta.latest_period !== 'string' || !['live', 'fallback'].includes(s.meta.data_source_status)) return false;
  const ov = s.national_overview;
  if (!ov || !isNum(ov.general_rev_ytd) || !isNum(ov.general_exp_ytd) || !isNum(ov.land_sales_ytd)) return false;
  if (!Array.isArray(s.provinces_31) || s.provinces_31.length === 0) return false;
  if (!s.local_debt_wall || !Array.isArray(s.local_debt_wall.maturity_next_12m)) return false;
  if (!Array.isArray(s.national_history_24m) || s.national_history_24m.length === 0) return false;
  return true;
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

interface Cached {
  data: FiscalSnapshot;
  url: string;
  fetchedAt: string;
}

function readCache(): Cached | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const c = JSON.parse(raw) as Cached;
    return validateFiscalSnapshot(c?.data) ? c : null;
  } catch {
    return null;
  }
}

function writeCache(data: FiscalSnapshot, url: string): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ data, url, fetchedAt: new Date().toISOString() }));
  } catch {
    /* 忽略 */
  }
}

const ts = (s: FiscalSnapshot) => Date.parse(s.meta.updated_at) || 0;

export async function loadFiscalSnapshot(customUrl?: string): Promise<FiscalLoadResult> {
  const warnings: string[] = [];
  const candidates: { url: string; origin: FiscalLoadOrigin }[] = [];
  if (customUrl?.trim()) candidates.push({ url: customUrl.trim(), origin: 'custom' });
  if (DEFAULT_FISCAL_DATA_URL && DEFAULT_FISCAL_DATA_URL !== customUrl) candidates.push({ url: DEFAULT_FISCAL_DATA_URL, origin: 'remote' });
  candidates.push({ url: BUNDLED_URL, origin: 'bundled' });

  const cache = readCache();
  let best: FiscalLoadResult | null = null;

  for (const c of candidates) {
    try {
      const json = await fetchJson(c.url);
      if (!validateFiscalSnapshot(json)) {
        warnings.push(`${c.origin === 'bundled' ? '内置财政数据' : c.url} 结构校验未通过`);
        continue;
      }
      best = { data: json, origin: c.origin, url: c.url, fetchedAt: new Date().toISOString(), warnings };
      break;
    } catch (e) {
      if (c.origin !== 'bundled') warnings.push(`${c.url} 拉取失败：${(e as Error).message}`);
    }
  }

  if (cache && (!best || ts(cache.data) > ts(best.data))) {
    return { data: cache.data, origin: 'cache', url: cache.url, fetchedAt: cache.fetchedAt, warnings };
  }
  if (best) {
    if (best.origin !== 'bundled' || !cache) writeCache(best.data, best.url);
    return best;
  }
  throw new Error(warnings.join('；') || '无可用财政数据');
}

export function readCachedFiscalSnapshot(): FiscalLoadResult | null {
  const c = readCache();
  return c ? { data: c.data, origin: 'cache', url: c.url, fetchedAt: c.fetchedAt, warnings: [] } : null;
}
