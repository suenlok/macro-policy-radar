import { forwardRef } from 'react';
import type { FiscalSnapshot } from '../../types/fiscal';
import { POSTER_H, POSTER_W } from './Poster';
import { fmt } from '../../lib/format';

const fmtYoy = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%`;

/**
 * 9:16 月度财政体检一图流海报（固定 360×640，导出 pixelRatio=3 → 1080×1920）
 * 纯 DOM/SVG，始终以浅色权威藏青 + 琥珀金令牌渲染。
 */
export const FiscalPoster = forwardRef<HTMLDivElement, { data: FiscalSnapshot }>(function FiscalPoster({ data }, ref) {
  const { meta, national_overview: ov, provinces_31: provs, local_debt_wall: dw } = data;
  const scissor = ov.scissor_gap_pp ?? Number((ov.tax_rev_yoy - ov.non_tax_yoy).toFixed(1));
  const bySuff = [...provs].sort((a, b) => b.self_sufficiency_rate - a.self_sufficiency_rate);
  const top5 = bySuff.slice(0, 5);
  const bot5 = bySuff.slice(-5).reverse();
  const peakDue = dw.maturity_next_12m.reduce((m, w) => (w.total_due > m.total_due ? w : m), dw.maturity_next_12m[0]);

  return (
    <div
      ref={ref}
      className="poster-light poster-fiscal relative flex flex-col overflow-hidden bg-bg font-sans antialiased"
      style={{ width: POSTER_W, height: POSTER_H }}
    >
      {/* 刊头 */}
      <div className="bg-navy px-5 pb-3.5 pt-4 text-white">
        <div className="flex items-center justify-between">
          <span className="text-[9px] font-medium uppercase tracking-[0.2em] text-white/55">China Fiscal Radar</span>
          <span className="num text-[9px] text-white/60">{meta.latest_period}</span>
        </div>
        <div className="mt-1.5 flex items-end justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-[21px] font-bold leading-tight tracking-tight">月度财政体检一图流</h1>
            <p className="mt-0.5 text-[10px] text-white/65">全国两本账 · 31 省自给率 · 地方债进度</p>
          </div>
          <span className="mb-0.5 shrink-0 rounded-full border border-white/25 bg-white/10 px-2.5 py-0.5 text-[10.5px] font-semibold">
            {scissor >= 0 ? '税收修复' : '非税托底'}
          </span>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-2 px-4 pb-2.5 pt-2.5">
        {/* 全国两本账 */}
        <section className="rounded-xl border border-line bg-surface px-3.5 py-2.5">
          <div className="flex items-center justify-between text-[9.5px] text-ink-3">
            <span className="font-medium text-ink-2">全国两本账核心执行</span>
            <span className="num">广义差额 {(ov.broad_deficit_ytd / 10000).toFixed(2)}万亿</span>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2.5">
            <div className="min-w-0 rounded-lg bg-sunken/70 px-2.5 py-1.5">
              <div className="text-[8.5px] text-ink-3">一般公共预算收入</div>
              <div className="mt-0.5 flex items-baseline justify-between gap-1">
                <span className="num text-[15px] font-bold leading-tight">{(ov.general_rev_ytd / 10000).toFixed(2)}万亿</span>
                <span className={`num text-[10px] font-semibold ${ov.general_rev_yoy >= 0 ? 'text-up' : 'text-down'}`}>{fmtYoy(ov.general_rev_yoy)}</span>
              </div>
              <div className="num mt-0.5 text-[8.5px] text-ink-3">年度进度 {ov.general_rev_progress.toFixed(1)}%</div>
            </div>
            <div className="min-w-0 rounded-lg bg-sunken/70 px-2.5 py-1.5">
              <div className="text-[8.5px] text-ink-3">一般公共预算支出</div>
              <div className="mt-0.5 flex items-baseline justify-between gap-1">
                <span className="num text-[15px] font-bold leading-tight">{(ov.general_exp_ytd / 10000).toFixed(2)}万亿</span>
                <span className={`num text-[10px] font-semibold ${ov.general_exp_yoy >= 0 ? 'text-up' : 'text-down'}`}>{fmtYoy(ov.general_exp_yoy)}</span>
              </div>
              <div className="num mt-0.5 text-[8.5px] text-ink-3">年度进度 {ov.general_exp_progress.toFixed(1)}%</div>
            </div>
          </div>
          <div className="mt-2 flex items-center justify-between border-t border-line pt-1.5 text-[9.5px]">
            <span className="text-ink-3">
              政府性基金 <b className="num text-ink">{fmt.amt(ov.fund_rev_ytd)}亿</b> ({fmtYoy(ov.fund_rev_yoy)})
            </span>
            <span className="text-ink-3">
              卖地 <b className="num text-warn">{fmt.amt(ov.land_sales_ytd)}亿</b> ({fmtYoy(ov.land_sales_yoy)})
            </span>
          </div>
        </section>

        {/* 税收 vs 非税剪刀差 */}
        <section className="rounded-xl border border-line bg-surface px-3.5 py-2">
          <div className="flex items-center justify-between text-[9.5px]">
            <span className="font-medium text-ink-2">税收 vs 非税剪刀差</span>
            <span className="num font-semibold text-accent">
              税收 {fmtYoy(ov.tax_rev_yoy)} · 非税 {fmtYoy(ov.non_tax_yoy)}（{scissor >= 0 ? '+' : ''}
              {scissor.toFixed(1)}pt）
            </span>
          </div>
          <div className="mt-1.5 flex h-[7px] overflow-hidden rounded-full bg-sunken">
            <div className="h-full bg-accent" style={{ width: `${100 - ov.non_tax_share}%` }} />
            <div className="h-full bg-warn" style={{ width: `${ov.non_tax_share}%` }} />
          </div>
          <div className="num mt-1 flex justify-between text-[8.5px] text-ink-3">
            <span>税收占 {(100 - ov.non_tax_share).toFixed(1)}%</span>
            <span>非税占比 {ov.non_tax_share.toFixed(1)}%</span>
          </div>
        </section>

        {/* 自给率前五 vs 后五 */}
        <section className="flex-1 rounded-xl border border-line bg-surface px-3.5 py-2">
          <div className="flex items-center justify-between text-[9.5px]">
            <span className="font-medium text-ink-2">31 省财政自给率 · 前五 / 后五</span>
            <span className="text-[8.5px] text-ink-3">一般收入 ÷ 一般支出</span>
          </div>
          <div className="mt-1.5 grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <div className="text-[8.5px] font-semibold text-accent">自给率 Top 5</div>
              {top5.map((p, i) => (
                <div key={p.code} className="flex items-center justify-between text-[10px]">
                  <span className="truncate text-ink-2">
                    <span className="num mr-1 text-[9px] text-ink-3">{i + 1}</span>
                    {p.name}
                  </span>
                  <span className="num font-semibold text-ink">{p.self_sufficiency_rate.toFixed(1)}%</span>
                </div>
              ))}
            </div>
            <div className="space-y-1 border-l border-line pl-3">
              <div className="text-[8.5px] font-semibold text-warn">自给率后 5</div>
              {bot5.map((p) => (
                <div key={p.code} className="flex items-center justify-between text-[10px]">
                  <span className="truncate text-ink-2">
                    {p.name}
                    {p.is_key_debt_province && <span className="ml-1 text-[8px] text-warn">化债</span>}
                  </span>
                  <span className="num font-semibold text-warn">{p.self_sufficiency_rate.toFixed(1)}%</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 地方债进度 */}
        <section className="rounded-xl border border-line bg-surface px-3.5 py-2">
          <div className="grid grid-cols-3 divide-x divide-line text-center">
            <div className="px-1">
              <div className="text-[8.5px] text-ink-3">新增专项债进度</div>
              <div className="num mt-0.5 text-[14px] font-bold text-accent">{dw.new_special_bond_progress.toFixed(1)}%</div>
            </div>
            <div className="px-1">
              <div className="text-[8.5px] text-ink-3">化债置换已发</div>
              <div className="num mt-0.5 text-[14px] font-bold text-warn">{fmt.amt(dw.debt_swap_issued_ytd)}亿</div>
            </div>
            <div className="px-1">
              <div className="text-[8.5px] text-ink-3">到期峰值月</div>
              <div className="num mt-0.5 text-[13px] font-bold">{peakDue ? `${peakDue.month.slice(5)}月 ${fmt.amt(peakDue.total_due)}` : '—'}</div>
            </div>
          </div>
        </section>
      </div>

      {/* 页脚 */}
      <footer className="flex items-end justify-between border-t border-line bg-sunken/60 px-5 py-2 text-[8.5px] leading-snug text-ink-3">
        <div>
          <div>数据：财政部月报 · 省级财政台账 · {meta.data_source_status === 'live' ? '实盘+基线' : '模拟'}</div>
          <div className="num">更新于 {fmt.bjDateTime(meta.updated_at)} 北京时间 · 仅供研究参考</div>
        </div>
        <div className="text-right font-semibold tracking-wide text-ink-2">宏观政策雷达</div>
      </footer>
    </div>
  );
});
