import { useState, type ReactNode } from 'react';
import type { LiquiditySnapshot, LoadOrigin } from '../types/liquidity';
import type { AlertHit } from '../lib/alerts';
import type { TabKey } from '../components/Chrome';
import { REGIME_META, changeVs, deriveRegime, fmt, lastN, rateTone, sumDue, toneClass, weekdayOf } from '../lib/format';
import { Sparkline } from '../components/ui';
import { Thermometer } from '../components/Thermometer';
import { DetailPage } from '../components/DetailPage';
import { IconChevron, IconInfo } from '../components/Icons';
import { DETAIL_TITLE, RadarDetail, type RadarDetailKind } from './radar/RadarDetails';

const ORIGIN_SHORT: Record<LoadOrigin, string> = {
  remote: '远程',
  custom: '自定义',
  cache: '缓存',
  bundled: '内置',
};

export function RadarPage({
  data,
  origin,
  fetchedAt,
  alerts,
  onNavigate,
}: {
  data: LiquiditySnapshot;
  origin: LoadOrigin | null;
  fetchedAt: string | null;
  alerts: AlertHit[];
  onNavigate: (t: TabKey) => void;
}) {
  const { meta, daily_omo: om, money_market: mm, history_60d: hist, maturity_wall_30d: wall } = data;
  const regime = deriveRegime(data);
  const rmeta = REGIME_META[regime.level];
  const spreads = hist.map((h) => h.dr007_minus_omo_bp);
  const last20 = lastN(hist, 20);
  const gcChg = changeVs(hist, 'gc001');
  const y10Chg = changeVs(hist, 'cgb_10y');
  const totalInj = om.total_injection ?? om.injection_7d + om.injection_14d + (om.injection_on ?? 0);
  const injShare = totalInj + om.maturity_today > 0 ? totalInj / (totalInj + om.maturity_today) : 0.5;
  const wall5 = wall.slice(0, 5);
  const next5 = sumDue(wall, 5);
  const peak5 = wall5.reduce((m, w) => (w.total_due > m.total_due ? w : m), wall5[0]);
  const [detail, setDetail] = useState<RadarDetailKind | null>(null);
  const regimeChip = rmeta.tone === 'down' ? 'bg-down/20 text-down' : rmeta.tone === 'up' ? 'bg-up/20 text-up' : rmeta.tone === 'warn' ? 'bg-warn/20 text-warn' : 'bg-white/10 text-ink';

  return (
    <div className="space-y-3 pb-6 pt-3">
      {/* 状态条：左右单行不折行 */}
      <div className="num flex items-center justify-between gap-2 text-2xs text-ink-3 animate-fade-up">
        <span className="truncate">
          <b className="font-semibold text-ink-2">{meta.trading_date}</b> {weekdayOf(meta.trading_date)}
        </span>
        <span className="shrink-0 whitespace-nowrap">
          {fmt.bjTime(meta.updated_at)} 更新{meta.run_slot?.includes(' ') ? ` · ${meta.run_slot.split(' ').slice(1).join(' ')}` : ''}
        </span>
      </div>

      {meta.data_source_status === 'fallback' && (
        <button type="button" onClick={() => setDetail('sources')} className="pressable flex w-full items-center gap-2 rounded-xl bg-warn/10 px-3 py-2 text-left text-xs text-warn">
          <IconInfo size={15} className="shrink-0" />
          <span className="min-w-0 flex-1 truncate">当前为兜底/模拟数据，点击查看说明</span>
          <IconChevron size={14} className="shrink-0" />
        </button>
      )}

      {alerts.length > 0 && (
        <button type="button" id="alert-banner" onClick={() => onNavigate('report')} className="pressable flex w-full items-center gap-2 rounded-xl bg-up/10 px-3 py-2 text-left text-xs text-up">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-up" />
          <span className="min-w-0 flex-1 truncate font-medium">{alerts[0].message}</span>
          {alerts.length > 1 && <span className="chip-up shrink-0">+{alerts.length - 1}</span>}
          <IconChevron size={15} className="shrink-0" />
        </button>
      )}

      {/* 英雄摘要卡：点击进入公开市场操作详情 */}
      <button
        type="button"
        id="card-omo"
        onClick={() => setDetail('omo')}
        aria-label="查看今日公开市场操作详情"
        className="dark pressable relative block w-full overflow-hidden rounded-[18px] bg-[#0F2942] text-left text-ink shadow-lift animate-fade-up dark:bg-[#0c1a2e]"
      >
        <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full border border-white/[0.06]" />
        <div className="pointer-events-none absolute -right-6 -top-10 h-36 w-36 rounded-full border border-white/[0.06]" />
        <div className="relative px-4 pb-3.5 pt-3.5">
          <div className="flex items-center justify-between gap-2">
            <p className="eyebrow truncate !text-ink-2">公开市场 · {om.net_injection >= 0 ? '净投放' : '净回笼'}</p>
            <span className={`shrink-0 whitespace-nowrap rounded-lg px-2 py-0.5 text-xs font-semibold ${regimeChip}`}>{regime.label}</span>
          </div>

          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className={`num text-[38px] font-semibold leading-none tracking-tight sm:text-hero ${toneClass(om.net_injection)}`}>{fmt.amt(om.net_injection, true)}</span>
            <span className="shrink-0 whitespace-nowrap text-sm text-ink-2">亿元</span>
          </div>

          {/* 投放/到期对比条 */}
          <div className="mt-3.5">
            <div className="flex h-1.5 overflow-hidden rounded-full bg-white/10">
              <span className="h-full bg-up" style={{ width: `${injShare * 100}%` }} />
              <span className="h-full bg-down/80" style={{ width: `${(1 - injShare) * 100}%` }} />
            </div>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <div className="min-w-0">
                <p className="text-2xs text-ink-3">逆回购投放</p>
                <p className="num truncate text-[17px] font-semibold leading-tight">{fmt.amt(totalInj)}</p>
              </div>
              <div className="min-w-0 text-right">
                <p className="text-2xs text-ink-3">今日到期</p>
                <p className="num truncate text-[17px] font-semibold leading-tight">{fmt.amt(om.maturity_today)}</p>
              </div>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/10 pt-2.5 text-2xs text-ink-2">
            <span className="num min-w-0 truncate">
              7D OMO {fmt.rate(om.rate_7d)}%{om.rate_on ? ` · 隔夜 ${fmt.rate(om.rate_on)}%` : ''}
            </span>
            <span className="flex shrink-0 items-center gap-0.5 text-ink-3">
              拆解与中期工具
              <IconChevron size={13} />
            </span>
          </div>
        </div>
      </button>

      {/* 四宫格摘要：每格点击进入对应指标详情 */}
      <div className="grid grid-cols-2 gap-2.5">
        <MetricCard
          id="m-dr007"
          label="DR007 加权"
          value={fmt.rate(mm.dr007, 4)}
          unit="%"
          badge={<span className={toneClass(mm.dr007_minus_omo_bp, 'chip')}>{fmt.bp(mm.dr007_minus_omo_bp)}BP</span>}
          spark={last20.map((h) => h.dr007)}
          baseline={om.rate_7d}
          sparkClass={rateTone(mm.dr007_minus_omo_bp, 3)}
          onClick={() => setDetail('dr007')}
        />
        <MetricCard
          id="m-layer"
          label="R007−DR007"
          value={mm.r007_minus_dr007_bp.toFixed(1)}
          unit="BP"
          badge={
            <span className={mm.r007_minus_dr007_bp >= 35 ? 'chip-up' : mm.r007_minus_dr007_bp >= 20 ? 'chip-warn' : 'chip-flat'}>
              {mm.r007_minus_dr007_bp >= 35 ? '显著分层' : mm.r007_minus_dr007_bp >= 20 ? '分层抬升' : '分层温和'}
            </span>
          }
          spark={last20.map((h) => h.r007_minus_dr007_bp)}
          sparkClass="text-warn"
          onClick={() => setDetail('layer')}
        />
        <MetricCard
          id="m-gc001"
          label="GC001 年化"
          value={fmt.rate(mm.gc001_close, 3)}
          unit="%"
          badge={gcChg !== null ? <span className={toneClass(gcChg, 'chip')}>{fmt.bp(gcChg * 100, 0)}BP</span> : null}
          spark={last20.map((h) => h.gc001)}
          sparkClass="text-accent"
          onClick={() => setDetail('gc001')}
        />
        <MetricCard
          id="m-cgb10"
          label="10Y 国债"
          value={fmt.rate(mm.cgb_10y, 4)}
          unit="%"
          badge={y10Chg !== null ? <span className={toneClass(y10Chg, 'chip')}>{fmt.bp(y10Chg * 100)}BP</span> : null}
          spark={last20.map((h) => h.cgb_10y)}
          sparkClass="text-ink-2"
          onClick={() => setDetail('cgb10')}
        />
      </div>

      {/* 温度计摘要：点击进入分位说明详情 */}
      <button type="button" id="card-tight" onClick={() => setDetail('tight')} className="card card-pad pressable block w-full text-left animate-fade-up">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <h2 className="truncate text-[13px] font-semibold">资金面松紧温度计</h2>
          <span className="flex shrink-0 items-center gap-0.5 text-2xs text-ink-3">
            近 60 日
            <IconChevron size={13} />
          </span>
        </div>
        <Thermometer percentile={mm.tightness_percentile} spreadBp={mm.dr007_minus_omo_bp} minBp={Math.min(...spreads)} maxBp={Math.max(...spreads)} />
      </button>

      {/* Shibor & 隔夜摘要：点击查看全部利率 */}
      <button type="button" id="card-rates" onClick={() => setDetail('rates')} className="card pressable block w-full overflow-hidden text-left">
        <div className="flex items-center justify-between border-b hairline px-3.5 py-2">
          <span className="text-2xs font-medium text-ink-3">银行间隔夜 · Shibor (%)</span>
          <span className="flex shrink-0 items-center gap-0.5 text-2xs text-ink-3">
            全部利率
            <IconChevron size={13} />
          </span>
        </div>
        <div className="grid grid-cols-4 divide-x hairline py-2.5">
          {[
            { k: 'DR001', v: mm.dr001 },
            { k: 'O/N', v: mm.shibor_on },
            { k: '1W', v: mm.shibor_1w },
            { k: '3M', v: mm.shibor_3m },
          ].map((x) => (
            <div key={x.k} className="min-w-0 px-1.5 text-center">
              <p className="truncate text-2xs text-ink-3">{x.k}</p>
              <p className="num mt-0.5 truncate text-[13.5px] font-semibold">{x.v !== undefined ? fmt.rate(x.v, 2) : '—'}</p>
            </div>
          ))}
        </div>
      </button>

      {/* 到期压力预告：点击跳转压力墙 */}
      <button type="button" id="next5-card" onClick={() => onNavigate('wall')} className="card card-pad pressable flex w-full items-center gap-3 text-left">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold">未来 5 个交易日到期</p>
          <p className="num mt-0.5 truncate text-2xs text-ink-3">
            {peak5 && peak5.total_due > 0 ? `峰值 ${fmt.mdSlash(peak5.date)} · ${fmt.amt(peak5.total_due)} 亿` : '未来 5 日暂无大额到期'}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="num text-[17px] font-semibold leading-tight">{fmt.amt(next5)}</p>
          <p className="text-2xs text-ink-3">亿元</p>
        </div>
        <IconChevron size={15} className="shrink-0 text-ink-3" />
      </button>

      {/* 数据源入口：点击查看来源与口径详情 */}
      <button type="button" id="card-sources" onClick={() => setDetail('sources')} className="card pressable flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-2xs text-ink-3">
        <span className="flex min-w-0 items-center gap-2">
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${meta.data_source_status === 'live' ? 'bg-down' : 'bg-warn'}`} />
          <span className="truncate">
            数据源 · {origin ? ORIGIN_SHORT[origin] : '本地'}
            {fetchedAt ? ` · ${fmt.bjTime(fetchedAt)}` : ''}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-0.5 text-ink-2">
          口径与状态
          <IconChevron size={13} />
        </span>
      </button>

      <p className="px-1 pt-1 text-center text-2xs text-ink-3">公开数据汇总 · 仅供参考，不构成投资建议</p>

      <DetailPage
        open={detail !== null}
        onClose={() => setDetail(null)}
        title={detail ? DETAIL_TITLE[detail].title : ''}
        sub={detail ? DETAIL_TITLE[detail].sub : undefined}
      >
        {detail && <RadarDetail kind={detail} data={data} origin={origin} fetchedAt={fetchedAt} />}
      </DetailPage>
    </div>
  );
}

function MetricCard({
  id,
  label,
  value,
  unit,
  badge,
  spark,
  sparkClass,
  baseline,
  onClick,
}: {
  id: string;
  label: string;
  value: string;
  unit: string;
  badge?: ReactNode;
  spark: number[];
  sparkClass: string;
  baseline?: number;
  onClick: () => void;
}) {
  return (
    <button type="button" id={id} onClick={onClick} className="card pressable flex min-w-0 flex-col overflow-hidden px-3 pb-2.5 pt-2.5 text-left animate-fade-up">
      <div className="flex w-full items-center justify-between gap-1">
        <p className="min-w-0 truncate text-2xs font-medium text-ink-3">{label}</p>
        <IconChevron size={12} className="shrink-0 text-ink-3/70" />
      </div>
      <div className="mt-1 flex items-baseline gap-0.5">
        <span className="num truncate text-[21px] font-semibold leading-none tracking-tight">{value}</span>
        <span className="shrink-0 text-2xs text-ink-3">{unit}</span>
      </div>
      <div className="mt-1.5 flex min-h-[18px] items-center overflow-hidden">{badge}</div>
      <div className="mt-2 w-full">
        <Sparkline values={spark} className={sparkClass} height={24} baseline={baseline} />
      </div>
    </button>
  );
}
