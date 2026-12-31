import { useMemo, useState } from 'react';
import type { SecuritiesSnapshot } from '../../types/securities';
import type { LiveQuoteTick } from '../../lib/liveQuotes';
import { EChart } from '../../components/EChart';
import { SectionTitle, Segmented } from '../../components/ui';
import { erpCorridorOption, etfFlowOption, financingVsBuybackOption, marginTurnoverOption } from '../../charts/securitiesOptions';
import { readPalette } from '../../charts/palette';
import { fmt, toneClass } from '../../lib/format';
import { useSettings } from '../../hooks/useSettings';

type Sub = 'erp' | 'funds' | 'financing';

export function SecuritiesTab({
  data,
  liveTick,
  liveConnected,
  liveOn = true,
  onToggleLive,
}: {
  data: SecuritiesSnapshot;
  liveTick?: LiveQuoteTick | null;
  liveConnected?: boolean;
  liveOn?: boolean;
  onToggleLive?: () => void;
}) {
  const { isDark, settings } = useSettings();
  const [sub, setSub] = useState<Sub>('erp');
  const [etfWin, setEtfWin] = useState<'5d' | '20d'>('5d');
  const themeKey = `sec-${isDark}-${settings.colors}`;
  const palette = useMemo(() => readPalette(), [themeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const { meta, market_activity: ma, erp_valuation: erp, etf_flows: etf, direct_financing: df } = data;

  const erpOpt = useMemo(() => erpCorridorOption(erp.history_5y, erp.erp_mean_5y, palette), [erp.history_5y, erp.erp_mean_5y, palette]);
  const marginOpt = useMemo(() => marginTurnoverOption(ma.history_60d, palette), [ma.history_60d, palette]);
  const etfOpt = useMemo(() => etfFlowOption(etf.items, etfWin, palette), [etf.items, etfWin, palette]);
  const finOpt = useMemo(() => financingVsBuybackOption(df.monthly_12m, palette), [df.monthly_12m, palette]);

  return (
    <div className="space-y-3 pb-6 pt-3">
      <div className="flex justify-center">
        <Segmented
          id="sec-sub"
          value={sub}
          onChange={setSub}
          options={[
            { value: 'erp', label: '市场与ERP' },
            { value: 'funds', label: '两融与ETF' },
            { value: 'financing', label: '融资与券商' },
          ]}
        />
      </div>

      <div className="num flex items-center justify-between gap-2 text-2xs text-ink-3">
        <span className="truncate">完整交易日 {ma.trading_date}</span>
        <span className="shrink-0 whitespace-nowrap">{fmt.bjDateTime(meta.updated_at)} 快照</span>
      </div>

      {liveTick && (
        <div className="card flex items-center justify-between gap-2 px-3 py-1.5 text-2xs">
          <div className="num flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="inline-flex items-center gap-1 font-medium text-ink">
              <span className={`h-1.5 w-1.5 rounded-full ${liveOn && liveConnected ? 'animate-pulse bg-down' : 'bg-ink-3'}`} />
              {liveOn ? `实时 ${liveTick.timeText}` : '已暂停'}
            </span>
            {liveTick.sseIndex && (
              <span className="text-ink-2">
                上证 {liveTick.sseIndex.toFixed(1)}{' '}
                <span className={toneClass(liveTick.sseChgPct ?? 0)}>
                  {(liveTick.sseChgPct ?? 0) >= 0 ? '+' : ''}
                  {(liveTick.sseChgPct ?? 0).toFixed(2)}%
                </span>
              </span>
            )}
            {liveTick.intradayTurnover && (
              <span className="text-ink-3">
                实时成交 {liveTick.intradayTurnover >= 10000 ? `${(liveTick.intradayTurnover / 10000).toFixed(2)}万亿` : `${liveTick.intradayTurnover}亿`}
              </span>
            )}
          </div>
          {onToggleLive && (
            <button type="button" onClick={onToggleLive} className="chip-flat shrink-0 pressable">
              {liveOn ? '暂停' : '开启'}
            </button>
          )}
        </div>
      )}

      {/* —— 子页 1：市场活性与 ERP 估值锚 —— */}
      {sub === 'erp' && (
        <div className="space-y-3 animate-fade-up">
          {/* 股债性价比英雄卡 */}
          <section className="dark rounded-[18px] bg-[#0F2942] px-4 py-3.5 text-ink shadow-lift dark:bg-[#0c1a2e]">
            <div className="flex items-center justify-between gap-2">
              <span className="eyebrow !text-ink-2">股债性价比 · 沪深 300 ERP</span>
              <span className="chip-down !bg-down/20 !text-down">5年 {erp.csi300_erp_percentile_5y.toFixed(0)}% 分位</span>
            </div>
            <div className="mt-1.5 flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-1">
                <span className="num text-[34px] font-semibold leading-tight tracking-tight">{erp.csi300_erp.toFixed(2)}</span>
                <span className="text-xs text-ink-2">%</span>
              </div>
              <div className="num text-right text-2xs text-ink-2">
                <p>300 PE {erp.csi300_pe.toFixed(2)}x</p>
                <p className="text-ink-3">10Y 国债 {erp.cgb_10y.toFixed(2)}%</p>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/10 pt-2.5 text-2xs">
              <span className="text-ink-3">中证红利 ERP（PE {erp.dividend_pe.toFixed(1)}x · 股息 {erp.dividend_yield.toFixed(2)}%）</span>
              <span className="num shrink-0 font-semibold text-warn">{erp.dividend_erp.toFixed(2)}%</span>
            </div>
          </section>

          {/* 3 格市场活性指标 */}
          <div className="grid grid-cols-3 gap-2">
            <div className="card min-w-0 overflow-hidden px-2.5 py-2">
              <p className="truncate text-2xs text-ink-3">A 股成交额</p>
              <p className="num mt-0.5 truncate text-[15px] font-semibold">
                {ma.a_share_turnover >= 10000 ? `${(ma.a_share_turnover / 10000).toFixed(2)}万亿` : `${fmt.amt(ma.a_share_turnover)}亿`}
              </p>
            </div>
            <div className="card min-w-0 overflow-hidden px-2.5 py-2">
              <p className="truncate text-2xs text-ink-3">估算换手率</p>
              <p className="num mt-0.5 truncate text-[15px] font-semibold">{ma.turnover_rate.toFixed(2)}%</p>
            </div>
            <div className="card min-w-0 overflow-hidden px-2.5 py-2">
              <p className="truncate text-2xs text-ink-3">恒生 AH 溢价</p>
              <p className={`num mt-0.5 truncate text-[15px] font-semibold ${ma.hs_ah_premium >= 140 ? 'text-warn' : ''}`}>{ma.hs_ah_premium.toFixed(1)}</p>
            </div>
          </div>

          {/* 5 年 ERP 历史分位走廊图 */}
          <section className="card px-3 pb-2.5 pt-3">
            <div className="mb-1 px-1">
              <h2 className="text-[13px] font-semibold">沪深 300 / 中证红利 ERP · 近 5 年走廊</h2>
              <p className="text-2xs text-ink-3">ERP = 1/PE − 10Y国债收益率，越高代表权益赔率越高</p>
            </div>
            <EChart option={erpOpt} height={240} themeKey={`${themeKey}-erp`} ariaLabel="沪深300与中证红利ERP历史分位走廊图" />
          </section>
        </div>
      )}

      {/* —— 子页 2：两融与宽基 ETF 资金 —— */}
      {sub === 'funds' && (
        <div className="space-y-3 animate-fade-up">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="card min-w-0 overflow-hidden px-3 py-2.5">
              <p className="truncate text-2xs text-ink-3">全市场两融余额</p>
              <p className="num mt-0.5 truncate text-[20px] font-semibold">{(ma.margin_balance / 10000).toFixed(2)} 万亿</p>
              <p className="num mt-0.5 truncate text-2xs text-ink-3">{fmt.amt(ma.margin_balance)} 亿元</p>
            </div>
            <div className="card min-w-0 overflow-hidden px-3 py-2.5">
              <p className="truncate text-2xs text-ink-3">融资买入占成交额</p>
              <p className={`num mt-0.5 truncate text-[20px] font-semibold ${ma.margin_buy_ratio >= 10 ? 'text-up' : ''}`}>{ma.margin_buy_ratio.toFixed(2)}%</p>
              <p className="mt-0.5 truncate text-2xs text-ink-3">杠杆情绪参考区间 7%–11%</p>
            </div>
          </div>

          <section className="card px-3 pb-2.5 pt-3">
            <div className="mb-1 px-1">
              <h2 className="text-[13px] font-semibold">两融余额 × 全市场成交额</h2>
              <p className="text-2xs text-ink-3">柱 = 日成交额（左轴）；线 = 两融余额（右轴）</p>
            </div>
            <EChart option={marginOpt} height={230} themeKey={`${themeKey}-margin`} ariaLabel="两融余额与成交额联动图" />
          </section>

          <section className="card px-3 pb-2.5 pt-3">
            <div className="mb-1 flex items-center justify-between gap-2 px-1">
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-[13px] font-semibold">核心宽基 ETF 净申赎</h2>
                <p className="num truncate text-2xs text-ink-3">
                  合计 {etfWin === '5d' ? `${etf.total_inflow_5d >= 0 ? '+' : ''}${etf.total_inflow_5d.toFixed(1)}` : `${etf.total_inflow_20d >= 0 ? '+' : ''}${etf.total_inflow_20d.toFixed(1)}`} 亿（长钱/险资风向）
                </p>
              </div>
              <Segmented
                id="etf-win"
                value={etfWin}
                onChange={setEtfWin}
                options={[
                  { value: '5d', label: '5日' },
                  { value: '20d', label: '20日' },
                ]}
              />
            </div>
            <EChart option={etfOpt} height={210} themeKey={`${themeKey}-etf-${etfWin}`} ariaLabel="核心宽基ETF净申赎柱状图" />
          </section>

          <section className="card divide-y hairline overflow-hidden">
            {etf.items.map((item) => {
              const flow = etfWin === '5d' ? item.net_inflow_5d : item.net_inflow_20d;
              return (
                <div key={item.code} className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-semibold">{item.name}</p>
                    <p className="num mt-0.5 truncate text-2xs text-ink-3">
                      {item.code} · 规模约 {fmt.amt(item.aum_est)} 亿
                    </p>
                  </div>
                  <div className="num shrink-0 text-right">
                    <p className={`text-xs font-semibold ${toneClass(flow)}`}>
                      {flow >= 0 ? '+' : ''}
                      {flow.toFixed(1)} 亿
                    </p>
                    <p className={`text-2xs ${toneClass(item.daily_change_pct)}`}>
                      今日 {item.daily_change_pct >= 0 ? '+' : ''}
                      {item.daily_change_pct.toFixed(2)}%
                    </p>
                  </div>
                </div>
              );
            })}
          </section>
        </div>
      )}

      {/* —— 子页 3：直接融资与券商生态 —— */}
      {sub === 'financing' && (
        <div className="space-y-3 animate-fade-up">
          <div className="grid grid-cols-3 gap-2">
            <div className="card min-w-0 overflow-hidden px-2.5 py-2">
              <p className="truncate text-2xs text-ink-3">近12月 IPO</p>
              <p className="num mt-0.5 truncate text-[15px] font-semibold">{fmt.amt(df.ytd_ipo_amount)}亿</p>
              <p className="num truncate text-2xs text-ink-3">{df.ytd_ipo_count} 家</p>
            </div>
            <div className="card min-w-0 overflow-hidden px-2.5 py-2">
              <p className="truncate text-2xs text-ink-3">再融资</p>
              <p className="num mt-0.5 truncate text-[15px] font-semibold">{fmt.amt(df.ytd_refinancing_amount)}亿</p>
              <p className="truncate text-2xs text-ink-3">定增/可转债</p>
            </div>
            <div className="card min-w-0 overflow-hidden px-2.5 py-2">
              <p className="truncate text-2xs text-ink-3">回购注销</p>
              <p className="num mt-0.5 truncate text-[15px] font-semibold text-down">{fmt.amt(df.ytd_buyback_cancel)}亿</p>
              <p className="truncate text-2xs text-ink-3">真金白银回报</p>
            </div>
          </div>

          <section className="card card-pad flex items-center justify-between gap-2 text-xs">
            <span className="truncate text-ink-2">近 12 月产业资本净增减持</span>
            <span className={`num shrink-0 font-semibold ${toneClass(df.ytd_insider_net)}`}>
              {df.ytd_insider_net >= 0 ? '+' : ''}
              {fmt.amt(df.ytd_insider_net)} 亿元
            </span>
          </section>

          <section className="card px-3 pb-2.5 pt-3">
            <div className="mb-1 px-1">
              <h2 className="text-[13px] font-semibold">月度直接融资 vs 回购注销（亿元）</h2>
              <p className="text-2xs text-ink-3">观察资本市场「抽血」与「回血」的动态平衡</p>
            </div>
            <EChart option={finOpt} height={225} themeKey={`${themeKey}-fin`} ariaLabel="月度IPO再融资与回购注销对比图" />
          </section>

          {/* 证券板块 PB 分位 */}
          <section className="card card-pad">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[13px] font-semibold">证券板块整体 PB 估值</span>
              <span className="num text-xs font-semibold text-accent">
                {df.broker_pb.toFixed(2)}x · 5年 {df.broker_pb_percentile_5y.toFixed(1)}% 分位
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-sunken">
              <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, df.broker_pb_percentile_5y)}%` }} />
            </div>
          </section>

          <SectionTitle title="头部券商与行业政策动态" />
          <section className="card divide-y hairline overflow-hidden">
            {df.broker_highlights.map((h, i) => (
              <div key={i} className="px-3.5 py-2.5">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold leading-snug">{h.title}</span>
                  <span className="chip-flat mt-0.5 shrink-0">{h.tag}</span>
                </div>
                <p className="mt-1 text-2xs leading-relaxed text-ink-2">{h.summary}</p>
                <p className="num mt-1 text-2xs text-ink-3">{h.date}</p>
              </div>
            ))}
          </section>
        </div>
      )}
    </div>
  );
}
