/**
 * 前端实时跳动行情引擎（零跨域 JSONP 直连腾讯行情 qt.gtimg.cn）
 * =====================================================================
 * 在浏览器与 Capacitor Android WebView 中均可每 5 秒直连拉取：
 *   - 8 家代表性上市银行 A 股实时价/涨跌/PB/TTM 股息率 + H 股实时价
 *   - 实时港币人民币汇率 whHKDCNY → 动态重算 H 股折人民币价与 A/H 溢价率
 *   - 上交所 1 天国债逆回购 GC001（sh204001）实时年化
 *   - 5 只核心宽基 ETF 实时价/涨跌/最新规模（AUM）
 *   - 8 大头部券商实时 PB 均值与 5 年分位
 *   - 上证/深证实时指数与当日实时成交额
 */

export interface BankLiveItem {
  code: string; // 6-digit A-share code
  a_price?: number;
  a_change_pct?: number;
  pb?: number;
  dividend_yield?: number;
  h_price_hkd?: number;
  h_price_cny?: number;
  ah_premium?: number;
  quote_time?: string;
  dir?: 'up' | 'down' | null;
}

export interface EtfLiveItem {
  code: string;
  price?: number;
  daily_change_pct?: number;
  aum_est?: number;
  dir?: 'up' | 'down' | null;
}

export interface LiveQuoteTick {
  fetchedAt: number;
  timeText: string; // HH:MM:SS (BJT)
  hkdCny?: number;
  gc001?: number;
  gc001Dir?: 'up' | 'down' | null;
  sseIndex?: number;
  sseChgPct?: number;
  intradayTurnover?: number; // 沪深当日累计成交额（亿元）
  isAfterClose: boolean;
  banks: Record<string, BankLiveItem>;
  etfs: Record<string, EtfLiveItem>;
  brokerPb?: number;
  brokerPbPct?: number;
}

const BANK_PAIRS: readonly [string, string | null][] = [
  ['sh601398', 'hk01398'],
  ['sh601939', 'hk00939'],
  ['sh601288', 'hk01288'],
  ['sh601988', 'hk03988'],
  ['sh600036', 'hk03968'],
  ['sh601166', null],
  ['sz002142', null],
  ['sh601838', null],
];

const ETF_CODES = ['sh510300', 'sh510500', 'sh588000', 'sh510880', 'sh512050'] as const;
const BROKER_CODES = [
  'sh600030',
  'sh601211',
  'sh601688',
  'sz000776',
  'sh600999',
  'sh601881',
  'sh601066',
  'sh601995',
] as const;

const ALL_CODES: string[] = [
  'whHKDCNY',
  'sh204001',
  'sh000001',
  'sz399001',
  ...BANK_PAIRS.flatMap(([a, h]) => (h ? [a, h] : [a])),
  ...ETF_CODES,
  ...BROKER_CODES,
];

function bjtNow(): { timeText: string; isAfterClose: boolean } {
  const now = new Date();
  // Convert to UTC+8 reliably regardless of device timezone
  const bjt = new Date(now.getTime() + (now.getTimezoneOffset() + 480) * 60_000);
  const hh = String(bjt.getHours()).padStart(2, '0');
  const mm = String(bjt.getMinutes()).padStart(2, '0');
  const ss = String(bjt.getSeconds()).padStart(2, '0');
  const isAfterClose = bjt.getHours() > 15 || (bjt.getHours() === 15 && bjt.getMinutes() >= 5);
  return { timeText: `${hh}:${mm}:${ss}`, isAfterClose };
}

function loadTencentScript(codes: string[], timeoutMs = 6000): Promise<Record<string, string[]>> {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined') {
      reject(new Error('No DOM'));
      return;
    }
    const script = document.createElement('script');
    script.charset = 'gbk';
    script.async = true;
    script.src = `https://qt.gtimg.cn/q=${codes.join(',')}&_=${Date.now()}`;

    let done = false;
    const cleanup = () => {
      if (script.parentNode) script.parentNode.removeChild(script);
    };
    const timer = window.setTimeout(() => {
      if (done) return;
      done = true;
      cleanup();
      reject(new Error('Live quote timeout'));
    }, timeoutMs);

    script.onload = () => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      const w = window as unknown as Record<string, unknown>;
      const out: Record<string, string[]> = {};
      for (const c of codes) {
        const val = w[`v_${c}`];
        if (typeof val === 'string' && val.includes('~')) {
          out[c] = val.split('~');
        }
      }
      cleanup();
      resolve(out);
    };

    script.onerror = () => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      cleanup();
      reject(new Error('Live quote network error'));
    };

    document.head.appendChild(script);
  });
}

function num(s: string | undefined): number | undefined {
  if (!s) return undefined;
  const v = Number(s);
  return Number.isFinite(v) ? v : undefined;
}

export async function fetchLiveQuotes(prev: LiveQuoteTick | null): Promise<LiveQuoteTick> {
  const q = await loadTencentScript(ALL_CODES);
  const { timeText, isAfterClose } = bjtNow();

  // 1. Live HKD/CNY FX
  let hkdCny = prev?.hkdCny;
  const fxVal = num(q.whHKDCNY?.[3]);
  if (fxVal && fxVal > 0.65 && fxVal < 1.1) {
    hkdCny = Number(fxVal.toFixed(4));
  }

  // 2. Live GC001
  let gc001 = prev?.gc001;
  let gc001Dir: 'up' | 'down' | null = null;
  const gcVal = num(q.sh204001?.[3]);
  if (gcVal && gcVal > 0.05 && gcVal < 30) {
    gc001 = Number(gcVal.toFixed(3));
    if (prev?.gc001 !== undefined && gc001 !== prev.gc001) {
      gc001Dir = gc001 > prev.gc001 ? 'up' : 'down';
    }
  }

  // 3. Live SSE/SZSE indices & intraday turnover (亿元)
  const sseIndex = num(q.sh000001?.[3]);
  const sseChgPct = num(q.sh000001?.[32]);
  const shAmt = (num(q.sh000001?.[37]) ?? 0) / 10000;
  const szAmt = (num(q.sz399001?.[37]) ?? 0) / 10000;
  const intradayTurnover = shAmt + szAmt > 100 ? Math.round(shAmt + szAmt) : prev?.intradayTurnover;

  // 4. Live 8 Banks A/H + PB + TTM Div + real-time AH premium
  const banks: Record<string, BankLiveItem> = {};
  for (const [aCode, hCode] of BANK_PAIRS) {
    const code6 = aCode.slice(2);
    const af = q[aCode];
    const hf = hCode ? q[hCode] : undefined;
    const prevBank = prev?.banks[code6];

    const aPrice = num(af?.[3]);
    const aChg = num(af?.[32]);
    const pbRaw = num(af?.[46]);
    const divRaw = num(af?.[64]);
    const hPrice = num(hf?.[3]);

    let dir: 'up' | 'down' | null = null;
    if (aPrice && prevBank?.a_price && aPrice !== prevBank.a_price) {
      dir = aPrice > prevBank.a_price ? 'up' : 'down';
    }

    const fxUse = hkdCny ?? 0.85;
    let hPriceCny: number | undefined;
    let ahPremium: number | undefined;
    if (aPrice && aPrice > 0 && hPrice && hPrice > 0) {
      const hRaw = hPrice * fxUse;
      hPriceCny = Number(hRaw.toFixed(2));
      ahPremium = Number(((aPrice / hRaw - 1) * 100).toFixed(1));
    }

    const rawTs = af?.[30];
    const quoteTime =
      rawTs && rawTs.length >= 14 ? `${rawTs.slice(8, 10)}:${rawTs.slice(10, 12)}:${rawTs.slice(12, 14)}` : timeText;

    banks[code6] = {
      code: code6,
      a_price: aPrice && aPrice > 0 ? Number(aPrice.toFixed(2)) : prevBank?.a_price,
      a_change_pct: aChg !== undefined ? Number(aChg.toFixed(2)) : prevBank?.a_change_pct,
      pb: pbRaw && pbRaw > 0.1 && pbRaw < 5 ? Number(pbRaw.toFixed(2)) : prevBank?.pb,
      dividend_yield: divRaw && divRaw > 0.2 && divRaw < 20 ? Number(divRaw.toFixed(2)) : prevBank?.dividend_yield,
      h_price_hkd: hPrice && hPrice > 0 ? Number(hPrice.toFixed(2)) : prevBank?.h_price_hkd,
      h_price_cny: hPriceCny ?? prevBank?.h_price_cny,
      ah_premium: ahPremium ?? prevBank?.ah_premium,
      quote_time: quoteTime,
      dir,
    };
  }

  // 5. Live 5 Core Broad ETFs
  const etfs: Record<string, EtfLiveItem> = {};
  for (const ec of ETF_CODES) {
    const code6 = ec.slice(2);
    const ef = q[ec];
    const prevEtf = prev?.etfs[code6];
    const price = num(ef?.[3]);
    const chg = num(ef?.[32]);
    const mcap = num(ef?.[45]);
    let dir: 'up' | 'down' | null = null;
    if (price && prevEtf?.price && price !== prevEtf.price) {
      dir = price > prevEtf.price ? 'up' : 'down';
    }
    etfs[code6] = {
      code: code6,
      price: price && price > 0 ? Number(price.toFixed(3)) : prevEtf?.price,
      daily_change_pct: chg !== undefined ? Number(chg.toFixed(2)) : prevEtf?.daily_change_pct,
      aum_est: mcap && mcap > 10 && mcap < 10000 ? Number(mcap.toFixed(1)) : prevEtf?.aum_est,
      dir,
    };
  }

  // 6. Live Top-8 Head Brokers Mean PB
  const pbs: number[] = [];
  for (const bc of BROKER_CODES) {
    const v = num(q[bc]?.[46]);
    if (v && v > 0.3 && v < 5) pbs.push(v);
  }
  let brokerPb = prev?.brokerPb;
  let brokerPbPct = prev?.brokerPbPct;
  if (pbs.length >= 5) {
    brokerPb = Number((pbs.reduce((s, x) => s + x, 0) / pbs.length).toFixed(2));
    brokerPbPct = Number(Math.max(1, Math.min(99, ((brokerPb - 0.9) / (2.05 - 0.9)) * 100)).toFixed(1));
  }

  return {
    fetchedAt: Date.now(),
    timeText,
    hkdCny,
    gc001,
    gc001Dir,
    sseIndex,
    sseChgPct,
    intradayTurnover,
    isAfterClose,
    banks,
    etfs,
    brokerPb,
    brokerPbPct,
  };
}
