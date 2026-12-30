import type { LiquiditySnapshot, LoadOrigin } from '../types/liquidity';
import type { AlertHit } from '../lib/alerts';
import type { TabKey } from '../components/Chrome';
import { REGIME_META, changeVs, deriveRegime, fmt, lastN, rateTone, sumDue, toneClass, weekdayOf } from '../lib/format';
import { SectionTitle, Sparkline } from '../components/ui';
import { Thermometer } from '../components/Thermometer';
import { IconChevron, IconInfo } from '../components/Icons';
import { useState, type ReactNode } from 'react';

const ORIGIN_LABEL: Record<LoadOrigin, string> = {
  remote: '远程数据源',
  custom: '自定义数据源',
  cache: '本地缓存',
  bundled: '内置离线包',
};

const TERM_ORDER = ['隔夜', '7天', '14天'];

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
  const layerChg = changeVs(hist, 'r007_minus_dr007_bp');
  const totalInj = om.total_injection ?? om.injection_7d + om.injection_14d + (om.injection_on ?? 0);
  const ops = om.operations ?? [];
  const injByTerm = (t: string) => ops.filter((o) => o.tool === 'reverse_repo' && o.term === t).reduce((a, o) => a + o.amount, 0);
  const rateByTerm = (t: string) => ops.find((o) => o.tool === 'reverse_repo' && o.term === t)?.rate ?? null;
  const injShare = totalInj + om.maturity_today > 0 ? totalInj / (totalInj + om.maturity_today) : 0.5;
  const next5 = sumDue(wall, 5);
  const [showSources, setShowSources] = useState(false);
  const regimeChip = rmeta.tone === 'down' ? 'bg-down/20 text-down' : rmeta.tone === 'up' ? 'bg-up/20 text-up' : rmeta.tone === 'warn' ? 'bg-warn/20 text-warn' : 'bg-white/10 text-ink';

  return (
    <div className="space-y-3 px-4 pb-6 pt-3">
      {/* 状态条 */}
      <div className="flex items-center justify-between text-2xs text-ink-3 num animate-fade-up">
        <span>
          交易日 <b className="font-semibold text-ink-2">{meta.trading_date}</b> {weekdayOf(meta.trading_date)}
        </span>
        <span>
          北京时间 {fmt.bjDateTime(meta.updated_at)} 更新{meta.run_slot ? ` · ${meta.run_slot}` : ''}
        </span>
      </div>

      {meta.data_source_status === 'fallback' && (
        <div className="flex gap-2 rounded-xl bg-warn/10 px-3 py-2.5 text-xs text-warn">
          <IconInfo size={16} className="mt-px shrink-0" />
          <span>当前为兜底/模拟数据，仅用于离线演示；联网后将自动拉取实时数据。</span>
        </div>
      )}

      {alerts.length > 0 && (
        <button type="button" id="alert-banner" onClick={() => onNavigate('report')} className="pressable flex w-full items-start gap-2 rounded-xl bg-up/10 px-3 py-2.5 text-left text-xs text-up">
          <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-up" />
          <span className="flex-1 space-y-0.5">
            {alerts.map((a) => (
              <span key={a.rule} className="block font-medium">
                {a.message}
              </span>
            ))}
          </span>
          <IconChevron size={16} className="mt-px" />
        </button>
      )}

      {/* 英雄卡：始终使用深色令牌 */}
      <section className="dark relative overflow-hidden rounded-[18px] bg-[#0F2942] text-ink shadow-lift animate-fade-up dark:bg-[#0c1a2e]" aria-label="今日公开市场操作">
        <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full border border-white/[0.06]" />
        <div className="pointer-events-none absolute -right-6 -top-10 h-36 w-36 rounded-full border border-white/[0.06]" />
        <div className="relative px-4 pb-4 pt-4">
          <div className="flex items-start justify-between gap-3">
            <div className="shrink-0">
              <p className="eyebrow !text-ink-2">今日公开市场 · {om.net_injection >= 0 ? '净投放' : '净回笼'}</p>
              <div className="mt-1.5 flex items-baseline gap-1.5">
                <span className={`num text-hero font-semibold ${toneClass(om.net_injection)}`}>{fmt.amt(om.net_injection, true)}</span>
                <span className="shrink-0 whitespace-nowrap text-sm text-ink-2">亿元</span>
              </div>
            </div>
            <div className="min-w-0 text-right">
              <span className={`inline-block rounded-lg px-2.5 py-1 text-[13px] font-semibold ${regimeChip}`}>{regime.label}</span>
              <p className="mt-1.5 max-w-[150px] text-2xs leading-snug text-ink-2">{rmeta.hint}</p>
            </div>
          </div>

          {/* 投放/到期对比条 */}
          <div className="mt-4">
            <div className="flex h-1.5 overflow-hidden rounded-full bg-white/10">
              <span className="h-full bg-up" style={{ width: `${injShare * 100}%` }} />
              <span className="h-full bg-down/80" style={{ width: `${(1 - injShare) * 100}%` }} />
            </div>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <div>
                <p className="text-2xs text-ink-3">逆回购投放</p>
                <p className="num text-lg font-semibold leading-tight">{fmt.amt(totalInj)}</p>
              </div>
              <div className="text-right">
                <p className="text-2xs text-ink-3">今日到期</p>
                <p className="num text-lg font-semibold leading-tight">{fmt.amt(om.maturity_today)}</p>
              </div>
            </div>
          </div>

          {/* 期限拆解 */}
          <div className="mt-3 grid grid-cols-3 divide-x divide-white/10 rounded-xl bg-white/[0.05] py-2">
            {TERM_ORDER.map((t) => {
              const amt = t === '7天' ? om.injection_7d : t === '14天' ? om.injection_14d : om.injection_on ?? injByTerm(t);
              const rate = rateByTerm(t) ?? (t === '7天' ? om.rate_7d : t === '隔夜' ? om.rate_on ?? null : null);
              return (
                <div key={t} className="px-2 text-center">
                  <p className="text-2xs text-ink-3">{t}</p>
                  <p className={`num text-[15px] font-semibold ${amt > 0 ? 'text-ink' : 'text-ink-3'}`}>{fmt.amt(amt)}</p>
                  <p className="num text-2xs text-ink-3">{rate ? `${fmt.rate(rate)}%` : '多重价位'}</p>
                </div>
              );
            })}
          </div>
          <p className="mt-2.5 text-2xs leading-relaxed text-ink-2">
            <span className="text-ink-3">中期工具 · </span>
            {om.mlf_and_other}
          </p>
        </div>
      </section>

      {/* 四宫格 */}
      <div className="grid grid-cols-2 gap-3">
        <MetricCard
          id="m-dr007"
          label="DR007 加权"
          value={fmt.rate(mm.dr007, 4)}
          unit="%"
          badge={<span className={toneClass(mm.dr007_minus_omo_bp, 'chip')}>{fmt.bp(mm.dr007_minus_omo_bp)}BP vs OMO</span>}
          spark={last20.map((h) => h.dr007)}
          baseline={om.rate_7d}
          sparkClass={rateTone(mm.dr007_minus_omo_bp, 3)}
        />
        <MetricCard
          id="m-layer"
          label="R007−DR007 分层"
          value={mm.r007_minus_dr007_bp.toFixed(1)}
          unit="BP"
          badge={
            <span className={mm.r007_minus_dr007_bp >= 35 ? 'chip-up' : mm.r007_minus_dr007_bp >= 20 ? 'chip-warn' : 'chip-flat'}>
              {mm.r007_minus_dr007_bp >= 35 ? '显著分层' : mm.r007_minus_dr007_bp >= 20 ? '分层抬升' : '分层温和'}
              {layerChg !== null && ` ${fmt.bp(layerChg)}`}
            </span>
          }
          spark={last20.map((h) => h.r007_minus_dr007_bp)}
          sparkClass="text-warn"
        />
        <MetricCard
          id="m-gc001"
          label="GC001 逆回购年化"
          value={fmt.rate(mm.gc001_close, 3)}
          unit="%"
          badge={gcChg !== null ? <span className={toneClass(gcChg, 'chip')}>较前日 {fmt.bp(gcChg * 100, 0)}BP</span> : null}
          spark={last20.map((h) => h.gc001)}
          sparkClass="text-accent"
        />
        <MetricCard
          id="m-cgb10"
          label="10Y 国债收益率"
          value={fmt.rate(mm.cgb_10y, 4)}
          unit="%"
          badge={y10Chg !== null ? <span className={toneClass(y10Chg, 'chip')}>{fmt.bp(y10Chg * 100)}BP</span> : null}
          spark={last20.map((h) => h.cgb_10y)}
          sparkClass="text-ink-2"
          foot={`30Y ${fmt.rate(mm.cgb_30y, 4)}%`}
        />
      </div>

      {/* 温度计 */}
      <section className="card card-pad animate-fade-up">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[13px] font-semibold">资金面松紧温度计</h2>
          <span className="text-2xs text-ink-3">DR007 − 7D OMO 偏离度</span>
        </div>
        <Thermometer percentile={mm.tightness_percentile} spreadBp={mm.dr007_minus_omo_bp} minBp={Math.min(...spreads)} maxBp={Math.max(...spreads)} />
      </section>

      {/* Shibor & 隔夜 */}
      <section className="card grid grid-cols-4 divide-x hairline py-3">
        {[
          { k: 'DR001', v: mm.dr001 },
          { k: 'Shibor O/N', v: mm.shibor_on },
          { k: 'Shibor 1W', v: mm.shibor_1w },
          { k: 'Shibor 3M', v: mm.shibor_3m },
        ].map((x) => (
          <div key={x.k} className="px-2 text-center">
            <p className="text-2xs text-ink-3">{x.k}</p>
            <p className="num mt-0.5 text-[14px] font-semibold">{x.v !== undefined ? fmt.rate(x.v, 3) : '—'}</p>
          </div>
        ))}
      </section>

      {/* 到期压力预告 */}
      <button type="button" id="next5-card" onClick={() => onNavigate('wall')} className="card card-pad pressable flex w-full items-center gap-3 text-left">
        <div className="flex-1">
          <p className="text-[13px] font-semibold">未来 5 个交易日到期</p>
          <p className="mt-0.5 text-2xs text-ink-3">
            {wall
              .slice(0, 5)
              .map((w) => `${fmt.mdSlash(w.date)} ${fmt.amt(w.total_due)}`)
              .join(' · ')}
          </p>
        </div>
        <div className="text-right">
          <p className="num text-lg font-semibold leading-tight">{fmt.amt(next5)}</p>
          <p className="text-2xs text-ink-3">亿元</p>
        </div>
        <IconChevron size={16} className="text-ink-3" />
      </button>

      {/* 数据源透明度 */}
      <SectionTitle
        title="数据源状态"
        sub={`${origin ? ORIGIN_LABEL[origin] : ''}${fetchedAt ? ` · 本机拉取 ${fmt.bjTime(fetchedAt)}` : ''}`}
        right={
          <button type="button" id="toggle-sources" className="text-2xs font-medium text-accent" onClick={() => setShowSources((v) => !v)}>
            {showSources ? '收起' : '展开'}
          </button>
        }
      />
      {showSources && (
        <section className="card divide-y hairline animate-fade-up">
          {(meta.sources ?? []).map((s) => (
            <div key={s.key} className="flex items-start gap-2.5 px-4 py-2.5">
              <span
                className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${s.status === 'live' ? 'bg-down' : s.status === 'proxy' || s.status === 'cached' ? 'bg-warn' : s.status === 'fallback' ? 'bg-warn' : 'bg-up'}`}
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium">{s.name}</p>
                {s.note && <p className="mt-0.5 text-2xs leading-snug text-ink-3">{s.note}</p>}
              </div>
              <span className="text-2xs uppercase text-ink-3">{s.status}</span>
            </div>
          ))}
          {(meta.notes ?? []).map((n, i) => (
            <p key={i} className="px-4 py-2.5 text-2xs leading-relaxed text-ink-3">
              {n}
            </p>
          ))}
        </section>
      )}
      <p className="px-1 pt-2 text-center text-2xs text-ink-3">数据来自人民银行、中国货币网及交易所公开信息，仅供研究参考，不构成投资建议。</p>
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
  foot,
}: {
  id: string;
  label: string;
  value: string;
  unit: string;
  badge?: ReactNode;
  spark: number[];
  sparkClass: string;
  baseline?: number;
  foot?: string;
}) {
  return (
    <section id={id} className="card flex flex-col px-3.5 pb-2.5 pt-3 animate-fade-up">
      <p className="text-2xs font-medium text-ink-3">{label}</p>
      <div className="mt-1 flex items-baseline gap-0.5">
        <span className="num text-[22px] font-semibold leading-none tracking-tight">{value}</span>
        <span className="text-2xs text-ink-3">{unit}</span>
      </div>
      <div className="mt-1.5 min-h-[18px]">{badge}</div>
      <div className="mt-2">
        <Sparkline values={spark} className={sparkClass} height={26} baseline={baseline} />
      </div>
      {foot && <p className="num mt-1 text-2xs text-ink-3">{foot}</p>}
    </section>
  );
}
