import { forwardRef } from 'react';
import type { LiquiditySnapshot } from '../../types/liquidity';
import { REGIME_META, deriveRegime, fmt, lastN, sumDue, weekdayOf } from '../../lib/format';
import { Sparkline } from '../ui';

export const POSTER_W = 360;
export const POSTER_H = 640; // 9:16，导出 pixelRatio=3 → 1080×1920

const TONE_DOT: Record<string, string> = {
  down: 'bg-down',
  flat: 'bg-white/60',
  warn: 'bg-warn',
  up: 'bg-up',
};

function Rate({ label, value, sub, subTone = 'text-ink-3' }: { label: string; value: string; sub?: string; subTone?: string }) {
  return (
    <div className="min-w-0 px-2 py-1.5">
      <div className="truncate text-[9px] leading-snug tracking-wide text-ink-3">{label}</div>
      <div className="num mt-0.5 truncate text-[15px] font-semibold leading-tight tracking-tight">{value}</div>
      {sub && <div className={`num mt-0.5 truncate text-[9px] leading-snug ${subTone}`}>{sub}</div>}
    </div>
  );
}

/**
 * 9:25 一图流早报海报。固定 360×640 设计尺寸 + 浅色令牌（.poster-light），
 * 不依赖 canvas（全部 DOM/SVG），html-to-image 可无损导出。
 */
export const Poster = forwardRef<HTMLDivElement, { data: LiquiditySnapshot }>(function Poster({ data }, ref) {
  const { meta, daily_omo: om, money_market: mm, maturity_wall_30d: wall, history_60d: hist } = data;
  const regime = deriveRegime(data);
  const tone = REGIME_META[regime.level].tone;
  const net = om.net_injection;
  const injOn = om.injection_on ?? 0;
  const totalInj = om.total_injection ?? injOn + om.injection_7d + om.injection_14d;
  const next5 = wall.slice(0, 5);
  const max5 = Math.max(1, ...next5.map((d) => d.total_due));
  const due5 = sumDue(wall, 5);
  const h20 = lastN(hist, 20);
  const spreads = hist.map((h) => h.dr007_minus_omo_bp);
  const layerTone = mm.r007_minus_dr007_bp >= 35 ? 'text-up' : mm.r007_minus_dr007_bp >= 20 ? 'text-warn' : 'text-ink-3';
  const drTone = mm.dr007_minus_omo_bp > 0.5 ? 'text-up' : mm.dr007_minus_omo_bp < -0.5 ? 'text-down' : 'text-ink-3';
  const injParts = [
    injOn > 0 && `隔夜 ${fmt.amt(injOn)}`,
    om.injection_7d > 0 && `7天 ${fmt.amt(om.injection_7d)}`,
    om.injection_14d > 0 && `14天 ${fmt.amt(om.injection_14d)}`,
  ].filter(Boolean) as string[];

  return (
    <div
      ref={ref}
      className="poster-light relative flex flex-col overflow-hidden bg-bg font-sans antialiased"
      style={{ width: POSTER_W, height: POSTER_H }}
    >
      {/* 顶部深海蓝刊头 */}
      <div className="relative bg-navy px-5 pb-3.5 pt-4 text-white">
        <div className="flex items-center justify-between">
          <span className="text-[9px] font-medium uppercase tracking-[0.22em] text-white/55">PBOC Liquidity Radar</span>
          <span className="num text-[9px] tracking-wider text-white/55">{meta.trading_date.replace(/-/g, '.')}</span>
        </div>
        <div className="mt-1.5 flex items-end justify-between gap-3">
          <div>
            <h1 className="text-[22px] font-bold leading-tight tracking-tight">
              <span className="num">9:25</span> 央行流动性早报
            </h1>
            <p className="mt-1 text-[10.5px] text-white/65">
              {fmt.cnDate(meta.trading_date)} · {weekdayOf(meta.trading_date)} · {meta.run_slot ?? '盘前'}
            </p>
          </div>
          <span className="mb-0.5 flex shrink-0 items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-2.5 py-1 text-[11px] font-semibold">
            <span className={`h-1.5 w-1.5 rounded-full ${TONE_DOT[tone]}`} />
            {regime.label}
          </span>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-2 px-4 pb-2.5 pt-3">
        {/* 英雄数字：左大字 + 右拆解 */}
        <section className="rounded-xl border border-line bg-surface px-4 py-2.5">
          <div className="flex items-stretch gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-medium text-ink-2">公开市场{net >= 0 ? '净投放' : '净回笼'}</span>
              </div>
              <div className="mt-1 flex items-baseline gap-1">
                <span className={`num ${Math.abs(net) >= 10000 ? 'text-[32px]' : 'text-[38px]'} font-bold leading-none tracking-tighter ${net > 0 ? 'text-up' : net < 0 ? 'text-down' : 'text-ink'}`}>
                  {fmt.amt(net, true)}
                </span>
                <span className="shrink-0 whitespace-nowrap text-[11px] font-medium text-ink-2">亿元</span>
              </div>
              <div className="num mt-1.5 truncate text-[9px] text-ink-3">
                7D OMO {fmt.rate(om.rate_7d)}%{om.rate_on ? ` · 隔夜 ${fmt.rate(om.rate_on)}%` : ''}
              </div>
            </div>
            <div className="flex w-[108px] shrink-0 flex-col justify-center gap-1.5 border-l border-line pl-3 text-[9.5px]">
              <div>
                <div className="flex items-baseline justify-between">
                  <span className="text-ink-3">投放</span>
                  <span className="num text-[13px] font-semibold">{fmt.amt(totalInj)}</span>
                </div>
                <div className="truncate text-right text-[8.5px] text-ink-3">{injParts.join(' · ') || '暂停操作'}</div>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-ink-3">到期</span>
                <span className="num text-[13px] font-semibold">{fmt.amt(om.maturity_today)}</span>
              </div>
            </div>
          </div>
        </section>

        {/* 资金价格网格 */}
        <section className="rounded-xl border border-line bg-surface">
          <div className="grid grid-cols-4 divide-x divide-line">
            <Rate label="DR001" value={fmt.rate(mm.dr001 ?? null)} sub={mm.dr001_minus_on_bp !== undefined ? `${fmt.bp(mm.dr001_minus_on_bp)}BP` : undefined} />
            <Rate label="DR007" value={fmt.rate(mm.dr007)} sub={`${fmt.bp(mm.dr007_minus_omo_bp)}BP`} subTone={drTone} />
            <Rate label="R007" value={fmt.rate(mm.r007)} sub={`分层 ${fmt.bp(mm.r007_minus_dr007_bp)}`} subTone={layerTone} />
            <Rate label="GC001" value={fmt.rate(mm.gc001_close, 2)} sub="交易所隔夜" />
          </div>
          <div className="grid grid-cols-4 divide-x divide-line border-t border-line">
            <Rate label="Shibor O/N" value={fmt.rate(mm.shibor_on)} />
            <Rate label="Shibor 3M" value={fmt.rate(mm.shibor_3m)} />
            <Rate label="10Y 国债" value={fmt.rate(mm.cgb_10y)} />
            <Rate label="30Y 国债" value={fmt.rate(mm.cgb_30y)} />
          </div>
        </section>

        {/* 松紧温度计 + DR007 走势 */}
        <section className="grid grid-cols-[1.1fr_1fr] gap-2">
          <div className="rounded-xl border border-line bg-surface px-3 py-2">
            <div className="flex items-baseline justify-between">
              <span className="text-[9.5px] text-ink-3">资金松紧分位</span>
              <span className="num text-[15px] font-semibold leading-none">
                {fmt.pct(mm.tightness_percentile)}
                <span className="text-[9px] font-normal text-ink-3">%</span>
              </span>
            </div>
            <div className="relative mt-2 h-[7px] rounded-full" style={{ background: 'linear-gradient(90deg, rgb(var(--c-down)) 0%, rgb(var(--c-down) / .55) 22%, rgb(var(--c-ink-3) / .45) 50%, rgb(var(--c-warn)) 76%, rgb(var(--c-up)) 100%)' }}>
              <span
                className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-ink"
                style={{ left: `clamp(6px, ${Math.min(100, Math.max(0, mm.tightness_percentile))}%, calc(100% - 6px))` }}
              />
            </div>
            <div className="num mt-1.5 flex items-center justify-between gap-1 whitespace-nowrap text-[8.5px] text-ink-3">
              <span>松 {fmt.bp(Math.min(...spreads))}</span>
              <span className="truncate font-medium text-ink-2">{fmt.bp(mm.dr007_minus_omo_bp)}BP</span>
              <span>{fmt.bp(Math.max(...spreads))} 紧</span>
            </div>
          </div>
          <div className="rounded-xl border border-line bg-surface px-3 py-2">
            <div className="flex items-baseline justify-between">
              <span className="text-[9.5px] text-ink-3">DR007 · 20日</span>
              <span className="text-[8.5px] text-ink-3">虚线=OMO</span>
            </div>
            <div className="mt-1.5">
              <Sparkline values={h20.map((h) => h.dr007)} baseline={om.rate_7d} height={30} className="text-accent" />
            </div>
          </div>
        </section>

        {/* 未来 5 日到期压力 */}
        <section className="flex-1 rounded-xl border border-line bg-surface px-3.5 py-2">
          <div className="flex items-baseline justify-between gap-1">
            <span className="flex min-w-0 items-center gap-1.5 whitespace-nowrap text-[10px] font-medium text-ink-2">
              未来 5 日到期
              <span className="flex items-center gap-1 text-[8px] font-normal text-ink-3"><i className="inline-block h-1.5 w-2 rounded-sm bg-navy" />逆回购</span>
              <span className="flex items-center gap-1 text-[8px] font-normal text-ink-3"><i className="inline-block h-1.5 w-2 rounded-sm bg-warn" />MLF/买断</span>
            </span>
            <span className="num shrink-0 whitespace-nowrap text-[10px] text-ink-3">
              合计 <span className="text-[12px] font-semibold text-ink">{fmt.amt(due5)}</span> 亿
            </span>
          </div>
          <div className="mt-1.5 space-y-[5px]">
            {next5.map((d) => (
              <div key={d.date} className="flex items-center gap-1.5 text-[10px]">
                <span className="num w-[34px] shrink-0 whitespace-nowrap text-ink-2">{fmt.mdSlash(d.date)}</span>
                <span className="w-[16px] shrink-0 whitespace-nowrap text-[9px] text-ink-3">{d.weekday.replace('周', '')}</span>
                <div className="relative h-[9px] flex-1 overflow-hidden rounded-sm bg-sunken">
                  <div className="absolute inset-y-0 left-0 flex" style={{ width: `${(d.total_due / max5) * 100}%` }}>
                    <span className="h-full bg-navy" style={{ flex: d.reverse_repo_due || 0.0001 }} />
                    {d.mlf_due + (d.outright_due ?? 0) > 0 && <span className="h-full bg-warn" style={{ flex: d.mlf_due + (d.outright_due ?? 0) }} />}
                  </div>
                </div>
                <span className="num w-[46px] shrink-0 whitespace-nowrap text-right font-medium">{d.total_due ? fmt.amt(d.total_due) : '—'}</span>
                <span className="w-[46px] shrink-0 truncate whitespace-nowrap text-[8.5px] font-medium text-up">{(d.tags ?? []).slice(0, 2).join('·')}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* 页脚 */}
      <footer className="flex items-end justify-between border-t border-line bg-sunken/60 px-5 py-2.5 text-[8.5px] leading-snug text-ink-3">
        <div>
          <div>数据：人民银行 · 中国货币网 · 交易所 · {meta.data_source_status === 'live' ? '实盘' : '兜底模拟'}</div>
          <div className="num">更新于 {fmt.bjDateTime(meta.updated_at)} 北京时间 · 不构成投资建议</div>
        </div>
        <div className="text-right font-semibold tracking-wide text-ink-2">流动性雷达</div>
      </footer>
    </div>
  );
});
