import { forwardRef } from 'react';
import type { LiquiditySnapshot } from '../../types/liquidity';
import type { FiscalSnapshot } from '../../types/fiscal';
import type { BankingSnapshot } from '../../types/banking';
import type { SecuritiesSnapshot } from '../../types/securities';
import type { PosterSections } from '../../lib/storage';
import type { QuadrantLight } from '../../lib/macroAlerts';
import { POSTER_H, POSTER_W } from '../../components/report/Poster';
import { fmt } from '../../lib/format';

const DOT_CLS: Record<QuadrantLight['tone'], string> = {
  good: 'bg-down',
  neutral: 'bg-ink-3',
  warn: 'bg-warn',
  alert: 'bg-up',
};

/**
 * 9:16「每日四维宏策早报」高清海报（固定 360×640，导出 pixelRatio=3 → 1080×1920）
 * 支持自由勾选包含板块（货币 / 财政 / 银行 / 证券），全开时也严格收在 640px 画框内。
 */
export const MacroPoster = forwardRef<
  HTMLDivElement,
  {
    liq: LiquiditySnapshot | null;
    fis: FiscalSnapshot | null;
    bnk: BankingSnapshot | null;
    sec: SecuritiesSnapshot | null;
    sections: PosterSections;
    lights: QuadrantLight[];
    transmissionNote: string;
  }
>(function MacroPoster({ liq, fis, bnk, sec, sections, lights, transmissionNote }, ref) {
  const dateStr = liq?.meta.trading_date ?? sec?.meta.trading_date ?? bnk?.meta.trading_date ?? new Date().toISOString().slice(0, 10);
  const icbc = bnk?.funding_and_valuations.listed_banks.find((b) => b.code === '601398');

  return (
    <div
      ref={ref}
      className="poster-light relative flex flex-col overflow-hidden bg-bg font-sans antialiased"
      style={{ width: POSTER_W, height: POSTER_H }}
    >
      {/* 刊头 */}
      <div className="bg-navy px-4 pb-3 pt-3.5 text-white">
        <div className="flex items-center justify-between text-[8.5px] tracking-[0.18em] text-white/55">
          <span>MACROFIN RADAR · 四维全景</span>
          <span className="num tracking-normal">{dateStr.replace(/-/g, '.')}</span>
        </div>
        <div className="mt-1 flex items-end justify-between gap-2">
          <h1 className="text-[19px] font-bold leading-tight tracking-tight">每日四维宏策早报</h1>
          <span className="rounded-full border border-white/25 bg-white/10 px-2 py-0.5 text-[9.5px] font-medium">货币·财政·银行·证券</span>
        </div>
        <p className="mt-1.5 line-clamp-2 text-[9.5px] leading-snug text-white/75">{transmissionNote}</p>
      </div>

      {/* 四象限状态条 */}
      <div className="grid grid-cols-4 gap-1 border-b border-line bg-surface px-3 py-1.5 text-center">
        {lights.map((l) => (
          <div key={l.key} className="min-w-0">
            <div className="flex items-center justify-center gap-1 text-[8.5px] text-ink-3">
              <span className={`h-1.5 w-1.5 rounded-full ${DOT_CLS[l.tone]}`} />
              <span className="truncate">{l.name.slice(0, 2)}</span>
            </div>
            <div className="truncate text-[10px] font-semibold text-ink">{l.status}</div>
          </div>
        ))}
      </div>

      {/* 勾选板块主体 */}
      <div className="flex min-h-0 flex-1 flex-col gap-2 px-3.5 pb-2 pt-2.5">
        {sections.liquidity && liq && (
          <section className="rounded-xl border border-line bg-surface px-3 py-2">
            <div className="flex items-center justify-between text-[9.5px]">
              <span className="font-semibold text-navy">一 · 央行流动性</span>
              <span className="num text-[8.5px] text-ink-3">60日分位 {Math.round(liq.money_market.tightness_percentile)}%</span>
            </div>
            <div className="mt-1 grid grid-cols-4 gap-1 text-center">
              <Cell k="净投放(亿)" v={fmt.amt(liq.daily_omo.net_injection, true)} cls={liq.daily_omo.net_injection >= 0 ? 'text-up' : 'text-down'} />
              <Cell k="DR007" v={`${liq.money_market.dr007.toFixed(2)}%`} sub={`${fmt.bp(liq.money_market.dr007_minus_omo_bp)}BP`} />
              <Cell k="分层利差" v={`${liq.money_market.r007_minus_dr007_bp.toFixed(1)}BP`} />
              <Cell k="10Y 国债" v={`${liq.money_market.cgb_10y.toFixed(2)}%`} sub={`GC ${liq.money_market.gc001_close.toFixed(2)}`} />
            </div>
          </section>
        )}

        {sections.fiscal && fis && (
          <section className="rounded-xl border border-line bg-surface px-3 py-2">
            <div className="flex items-center justify-between text-[9.5px]">
              <span className="font-semibold text-navy">二 · 全国与地方财政</span>
              <span className="num text-[8.5px] text-ink-3">{fis.meta.latest_period}</span>
            </div>
            <div className="mt-1 grid grid-cols-4 gap-1 text-center">
              <Cell
                k="一般收入"
                v={`${(fis.national_overview.general_rev_ytd / 10000).toFixed(1)}万亿`}
                sub={`${fis.national_overview.general_rev_yoy >= 0 ? '+' : ''}${fis.national_overview.general_rev_yoy.toFixed(1)}%`}
              />
              <Cell k="税收/非税" v={`${fis.national_overview.tax_rev_yoy >= 0 ? '+' : ''}${fis.national_overview.tax_rev_yoy.toFixed(1)}%`} sub={`非税 ${fis.national_overview.non_tax_share.toFixed(1)}%`} />
              <Cell k="卖地同比" v={`${fis.national_overview.land_sales_yoy.toFixed(1)}%`} cls="text-warn" />
              <Cell k="专项债进度" v={`${fis.local_debt_wall.new_special_bond_progress.toFixed(1)}%`} sub={`化债 ${(fis.local_debt_wall.debt_swap_issued_ytd / 10000).toFixed(1)}万亿`} />
            </div>
          </section>
        )}

        {sections.banking && bnk && (
          <section className="rounded-xl border border-line bg-surface px-3 py-2">
            <div className="flex items-center justify-between text-[9.5px]">
              <span className="font-semibold text-navy">三 · 银行业与信用传导</span>
              <span className="num text-[8.5px] text-ink-3">
                {bnk.regulatory_quarterly.period} · LPR {bnk.funding_and_valuations.lpr_1y}/{bnk.funding_and_valuations.lpr_5y}
              </span>
            </div>
            <div className="mt-1 grid grid-cols-4 gap-1 text-center">
              <Cell k="整体息差" v={`${bnk.regulatory_quarterly.overall.nim.toFixed(2)}%`} sub={`不良 ${bnk.regulatory_quarterly.overall.npl.toFixed(2)}%`} />
              <Cell k="M1−M2" v={`${bnk.credit_transmission.m1_minus_m2 >= 0 ? '+' : ''}${bnk.credit_transmission.m1_minus_m2.toFixed(1)}pt`} sub={`票据 ${bnk.credit_transmission.bill_share_pct.toFixed(0)}%`} />
              <Cell k="1Y NCD" v={`${bnk.funding_and_valuations.ncd_1y_aaa.toFixed(2)}%`} sub={`${fmt.bp(bnk.funding_and_valuations.ncd_minus_mlf_bp)}BP`} />
              <Cell
                k="工行股息"
                v={icbc ? `${icbc.dividend_yield.toFixed(2)}%` : '—'}
                sub={icbc?.ah_premium !== null && icbc?.ah_premium !== undefined ? `AH ${icbc.ah_premium >= 0 ? '+' : ''}${icbc.ah_premium.toFixed(1)}%` : undefined}
              />
            </div>
          </section>
        )}

        {sections.securities && sec && (
          <section className="rounded-xl border border-line bg-surface px-3 py-2">
            <div className="flex items-center justify-between text-[9.5px]">
              <span className="font-semibold text-navy">四 · 证券与资本市场</span>
              <span className="num text-[8.5px] text-ink-3">券商 PB {sec.direct_financing.broker_pb.toFixed(2)}x</span>
            </div>
            <div className="mt-1 grid grid-cols-4 gap-1 text-center">
              <Cell
                k="300 ERP"
                v={`${sec.erp_valuation.csi300_erp.toFixed(2)}%`}
                sub={`${sec.erp_valuation.csi300_erp_percentile_5y.toFixed(0)}%分位`}
                cls="text-down"
              />
              <Cell k="两融余额" v={`${(sec.market_activity.margin_balance / 10000).toFixed(2)}万亿`} sub={`占 ${sec.market_activity.margin_buy_ratio.toFixed(1)}%`} />
              <Cell k="宽基ETF5日" v={`${sec.etf_flows.total_inflow_5d >= 0 ? '+' : ''}${sec.etf_flows.total_inflow_5d.toFixed(0)}亿`} cls={sec.etf_flows.total_inflow_5d >= 0 ? 'text-up' : 'text-down'} />
              <Cell k="AH溢价" v={sec.market_activity.hs_ah_premium.toFixed(1)} sub={`回购 ${fmt.amt(sec.direct_financing.ytd_buyback_cancel)}亿`} />
            </div>
          </section>
        )}
      </div>

      {/* 页脚 */}
      <footer className="flex items-end justify-between border-t border-line bg-sunken/60 px-4 py-2 text-[8px] leading-snug text-ink-3">
        <div>
          <div>数据：人民银行 · 财政部 · 金融监管总局 · 交易所公开信息</div>
          <div className="num">生成于 {fmt.bjDateTime(new Date().toISOString())} 北京时间 · 仅供研究参考</div>
        </div>
        <div className="text-right text-[9.5px] font-bold tracking-wide text-navy">宏策雷达</div>
      </footer>
    </div>
  );
});

function Cell({ k, v, sub, cls = 'text-ink' }: { k: string; v: string; sub?: string; cls?: string }) {
  return (
    <div className="min-w-0 rounded-lg bg-sunken/55 px-1 py-1.5">
      <div className="truncate text-[8px] text-ink-3">{k}</div>
      <div className={`num mt-0.5 truncate text-[12px] font-bold leading-tight ${cls}`}>{v}</div>
      {sub && <div className="num mt-0.5 truncate text-[8px] text-ink-3">{sub}</div>}
    </div>
  );
}
