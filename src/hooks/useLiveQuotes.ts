import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchLiveQuotes, type LiveQuoteTick } from '../lib/liveQuotes';
import type { LiquiditySnapshot } from '../types/liquidity';
import type { BankingSnapshot } from '../types/banking';
import type { SecuritiesSnapshot } from '../types/securities';

const POLL_MS = 5000;

export function useLiveQuotes() {
  const [tick, setTick] = useState<LiveQuoteTick | null>(null);
  const [liveOn, setLiveOn] = useState(true);
  const [connected, setConnected] = useState(false);
  const prevRef = useRef<LiveQuoteTick | null>(null);
  const busyRef = useRef(false);

  const poll = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      const next = await fetchLiveQuotes(prevRef.current);
      prevRef.current = next;
      setTick(next);
      setConnected(true);
    } catch {
      setConnected(false);
    } finally {
      busyRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!liveOn) return;
    void poll();
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void poll();
      }
    }, POLL_MS);
    const onVis = () => {
      if (document.visibilityState === 'visible') void poll();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [liveOn, poll]);

  return { tick, liveOn, setLiveOn, connected, refreshLive: poll };
}

export function mergeLiquidityWithLive(data: LiquiditySnapshot | null, tick: LiveQuoteTick | null): LiquiditySnapshot | null {
  if (!data || !tick?.gc001) return data;
  return {
    ...data,
    money_market: {
      ...data.money_market,
      gc001_close: tick.gc001,
    },
  };
}

export function mergeBankingWithLive(data: BankingSnapshot | null, tick: LiveQuoteTick | null): BankingSnapshot | null {
  if (!data || !tick) return data;
  const fv = data.funding_and_valuations;
  const fx = tick.hkdCny ?? fv.hkd_cny_rate;
  const banks = fv.listed_banks.map((b) => {
    const live = tick.banks[b.code];
    if (!live) return b;
    const a_price = live.a_price ?? b.a_price;
    const h_price_hkd = live.h_price_hkd ?? b.h_price_hkd;
    const useFx = fx ?? 0.85;
    let h_price_cny = live.h_price_cny ?? b.h_price_cny;
    let ah_premium = live.ah_premium ?? b.ah_premium;
    if (h_price_hkd && h_price_hkd > 0 && a_price > 0) {
      const hRaw = h_price_hkd * useFx;
      h_price_cny = Number(hRaw.toFixed(2));
      ah_premium = Number(((a_price / hRaw - 1) * 100).toFixed(1));
    }
    return {
      ...b,
      a_price,
      a_change_pct: live.a_change_pct ?? b.a_change_pct,
      h_price_hkd,
      h_price_cny,
      pb: live.pb ?? b.pb,
      dividend_yield: live.dividend_yield ?? b.dividend_yield,
      ah_premium,
    };
  });
  return {
    ...data,
    funding_and_valuations: {
      ...fv,
      hkd_cny_rate: fx,
      hkd_cny_source: tick.hkdCny ? '实时外汇' : fv.hkd_cny_source,
      listed_banks: banks,
    },
  };
}

export function mergeSecuritiesWithLive(data: SecuritiesSnapshot | null, tick: LiveQuoteTick | null): SecuritiesSnapshot | null {
  if (!data || !tick) return data;
  const items = data.etf_flows.items.map((e) => {
    const live = tick.etfs[e.code];
    if (!live) return e;
    return {
      ...e,
      daily_change_pct: live.daily_change_pct ?? e.daily_change_pct,
      aum_est: live.aum_est ?? e.aum_est,
    };
  });
  const ma = data.market_activity;
  // 盘后实时全天成交额直接覆盖展示；盘中仅保留上一个完整交易日全天成交额并在 UI 单独展示实时盘中成交
  const nextTurnover = tick.isAfterClose && tick.intradayTurnover && tick.intradayTurnover > 5000 ? tick.intradayTurnover : ma.a_share_turnover;
  return {
    ...data,
    market_activity: {
      ...ma,
      a_share_turnover: nextTurnover,
    },
    etf_flows: {
      ...data.etf_flows,
      items,
    },
    direct_financing: {
      ...data.direct_financing,
      broker_pb: tick.brokerPb ?? data.direct_financing.broker_pb,
      broker_pb_percentile_5y: tick.brokerPbPct ?? data.direct_financing.broker_pb_percentile_5y,
    },
  };
}
