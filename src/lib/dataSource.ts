import type { LiquiditySnapshot, LoadOrigin } from '../types/liquidity';
import { DEFAULT_DATA_URL } from './storage';

const CACHE_KEY = 'radar.snapshot.v1';
const BUNDLED_URL = './data/liquidity_latest.json';

export interface LoadResult {
  data: LiquiditySnapshot;
  origin: LoadOrigin;
  url: string;
  fetchedAt: string;
  warnings: string[];
}

/** 运行时结构校验：防止被错误配置的数据源 URL 弄崩界面 */
export function validateSnapshot(x: unknown): x is LiquiditySnapshot {
  if (!x || typeof x !== 'object') return false;
  const s = x as Record<string, any>;
  const isNum = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  if (!s.meta || typeof s.meta.trading_date !== 'string' || !['live', 'fallback'].includes(s.meta.data_source_status)) return false;
  const om = s.daily_omo;
  if (!om || !['injection_7d', 'injection_14d', 'rate_7d', 'maturity_today', 'net_injection'].every((k) => isNum(om[k]))) return false;
  const mm = s.money_market;
  if (
    !mm ||
    !['dr007', 'r007', 'dr007_minus_omo_bp', 'r007_minus_dr007_bp', 'shibor_on', 'shibor_1w', 'shibor_3m', 'gc001_close', 'cgb_10y', 'cgb_30y', 'tightness_percentile'].every((k) =>
      isNum(mm[k]),
    )
  )
    return false;
  if (!Array.isArray(s.maturity_wall_30d) || !Array.isArray(s.history_60d) || s.history_60d.length < 5) return false;
  return true;
}

async function fetchJson(url: string, timeoutMs = 8000): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const sep = url.includes('?') ? '&' : '?';
    const isLocal = url.startsWith('./') || url.startsWith('/');
    const res = await fetch(isLocal ? url : `${url}${sep}_t=${Date.now()}`, {
      signal: ctrl.signal,
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function readCache(): { data: LiquiditySnapshot; fetchedAt: string; url: string } | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const c = JSON.parse(raw);
    return validateSnapshot(c.data) ? c : null;
  } catch {
    return null;
  }
}

function writeCache(data: LiquiditySnapshot, url: string): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ data, url, fetchedAt: new Date().toISOString() }));
  } catch {
    /* ignore quota */
  }
}

const ts = (s: LiquiditySnapshot) => new Date(s.meta.updated_at).getTime() || 0;

/**
 * 拉取优先级：自定义 URL → 构建时默认 URL(VITE_DATA_URL) → 随包内置 JSON
 * 任何一步失败都继续下一步；最终与本地缓存比较 updated_at，取最新的一份。
 */
export async function loadSnapshot(customUrl?: string): Promise<LoadResult> {
  const warnings: string[] = [];
  const candidates: { url: string; origin: LoadOrigin }[] = [];
  if (customUrl?.trim()) candidates.push({ url: customUrl.trim(), origin: 'custom' });
  if (DEFAULT_DATA_URL && DEFAULT_DATA_URL !== customUrl) candidates.push({ url: DEFAULT_DATA_URL, origin: 'remote' });
  candidates.push({ url: BUNDLED_URL, origin: 'bundled' });

  const cache = readCache();
  let best: LoadResult | null = null;

  for (const c of candidates) {
    try {
      const json = await fetchJson(c.url);
      if (!validateSnapshot(json)) {
        warnings.push(`${c.origin === 'bundled' ? '内置数据' : c.url} 结构校验未通过`);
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
  throw new Error(warnings.join('；') || '无可用数据');
}

export function readCachedSnapshot(): LoadResult | null {
  const c = readCache();
  return c ? { data: c.data, origin: 'cache', url: c.url, fetchedAt: c.fetchedAt, warnings: [] } : null;
}
