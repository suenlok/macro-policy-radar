import { useMemo, useState } from 'react';
import type { BankingSnapshot } from '../../types/banking';
import type { LiveQuoteTick } from '../../lib/liveQuotes';
import { EChart } from '../../components/EChart';
import { SectionTitle, Segmented } from '../../components/ui';
import { bankTypeNimNplOption, creditScissorOption, ncdVsMlfOption } from '../../charts/bankingOptions';
import { readPalette } from '../../charts/palette';
import { fmt, toneClass } from '../../lib/format';
import { useSettings } from '../../hooks/useSettings';

type Sub = 'quality' | 'credit' | 'valuation';

export function BankingTab({
  data,
  liveTick,
  liveConnected,
  liveOn = true,
  onToggleLive,
}: {
  data: BankingSnapshot;
  liveTick?: LiveQuoteTick | null;
  liveConnected?: boolean;
  liveOn?: boolean;
  onToggleLive?: () => void;
}) {
  const { isDark, settings } = useSettings();
  const [sub, setSub] = useState<Sub>('quality');
  const themeKey = `banking-${isDark}-${settings.colors}`;
  const palette = useMemo(() => readPalette(), [themeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const { meta, regulatory_quarterly: rq, credit_transmission: cr, funding_and_valuations: fv } = data;
  const ov = rq.overall;

  const nimNplOpt = useMemo(() => bankTypeNimNplOption(rq.by_type, palette), [rq.by_type, palette]);
  const creditOpt = useMemo(() => creditScissorOption(cr.history_24m, palette), [cr.history_24m, palette]);
  const ncdOpt = useMemo(() => ncdVsMlfOption(fv.ncd_history_60d, palette), [fv.ncd_history_60d, palette]);

  const loanSum = Math.max(1, cr.corp_mid_long_loan + cr.hh_mid_long_loan + cr.bill_financing);

  return (
    <div className="space-y-3 pb-6 pt-3">
      <div className="flex justify-center">
        <Segmented
          id="bank-sub"
          value={sub}
          onChange={setSub}
          options={[
            { value: 'quality', label: '息差与质量' },
            { value: 'credit', label: '社融与信贷' },
            { value: 'valuation', label: '估值与NCD' },
          ]}
        />
      </div>

      {/* 状态行 */}
      <div className="num flex items-center justify-between gap-2 text-2xs text-ink-3">
        <span className="truncate">
          {sub === 'quality' ? `监管季报 ${rq.period}` : sub === 'credit' ? `社融月报 ${cr.latest_month}` : `行情 ${meta.trading_date}`}
        </span>
        <span className="shrink-0 whitespace-nowrap">{fmt.bjDateTime(meta.updated_at)} 更新</span>
      </div>

      {/* —— 子页 1：息差与资产质量 —— */}
      {sub === 'quality' && (
        <div className="space-y-3 animate-fade-up">
          {/* 行业整体英雄卡 */}
          <section className="dark rounded-[18px] bg-[#0F2942] px-4 py-3.5 text-ink shadow-lift dark:bg-[#0c1a2e]">
            <div className="flex items-center justify-between gap-2">
              <span className="eyebrow !text-ink-2">商业银行整体 · {rq.period}</span>
              <span className="chip-flat !bg-white/10 !text-ink">{ov.source === 'override' ? 'CSV 校对' : '监管基线'}</span>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-3">
              <div className="min-w-0">
                <p className="text-2xs text-ink-3">净息差 (NIM)</p>
                <p className="num mt-0.5 text-[26px] font-semibold leading-tight text-warn">
                  {ov.nim.toFixed(2)}
                  <span className="ml-0.5 text-xs text-ink-2">%</span>
                </p>
              </div>
              <div className="min-w-0 text-right">
                <p className="text-2xs text-ink-3">不良贷款率 (NPL)</p>
                <p className="num mt-0.5 text-[26px] font-semibold leading-tight">
                  {ov.npl.toFixed(2)}
                  <span className="ml-0.5 text-xs text-ink-2">%</span>
                </p>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2.5 border-t border-white/10 pt-2.5 text-xs">
              <div className="flex items-baseline justify-between gap-1">
                <span className="text-2xs text-ink-3">拨备覆盖率</span>
                <span className="num font-semibold text-down">{ov.provision_coverage.toFixed(1)}%</span>
              </div>
              <div className="flex items-baseline justify-between gap-1">
                <span className="text-2xs text-ink-3">核心一级资本</span>
                <span className="num font-semibold">{ov.cet1_ratio.toFixed(2)}%</span>
              </div>
            </div>
          </section>

          {/* 四类银行 NIM 与 NPL 分组对比 */}
          <section className="card px-3 pb-2.5 pt-3">
            <div className="mb-1 px-1">
              <h2 className="text-[13px] font-semibold">分机构净息差 vs 不良率</h2>
              <p className="text-2xs text-ink-3">国有大行 / 股份行 / 城商行 / 农商行（%）</p>
            </div>
            <EChart option={nimNplOpt} height={225} themeKey={`${themeKey}-nim`} ariaLabel="四类银行净息差与不良率对比" />
          </section>

          {/* 四类银行明细卡 */}
          <section className="card divide-y hairline overflow-hidden">
            {rq.by_type.map((b) => (
              <div key={b.bank_type} className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold">{b.bank_type}</p>
                  <p className="num mt-0.5 truncate text-2xs text-ink-3">
                    拨备 {b.provision_coverage.toFixed(1)}% · CET1 {b.cet1_ratio.toFixed(2)}%
                  </p>
                </div>
                <div className="num flex shrink-0 items-center gap-3 text-right">
                  <div>
                    <p className="text-2xs text-ink-3">息差</p>
                    <p className="text-xs font-semibold text-accent">{b.nim.toFixed(2)}%</p>
                  </div>
                  <div>
                    <p className="text-2xs text-ink-3">不良</p>
                    <p className={`text-xs font-semibold ${b.npl >= 2 ? 'text-warn' : ''}`}>{b.npl.toFixed(2)}%</p>
                  </div>
                </div>
              </div>
            ))}
          </section>

          {/* 中小银行化险动态 */}
          <SectionTitle title="中小银行合并重组与化险动态" sub="追踪省联社改革、村改支与大行注资进展" />
          <section className="card divide-y hairline overflow-hidden">
            {fv.reform_events.map((ev, i) => (
              <div key={i} className="px-3.5 py-2.5">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold leading-snug">{ev.title}</span>
                  <span className="chip-warn mt-0.5 shrink-0">{ev.tag}</span>
                </div>
                <p className="mt-1 text-2xs leading-relaxed text-ink-2">{ev.summary}</p>
                <p className="num mt-1 text-2xs text-ink-3">
                  {ev.date} · {ev.region}
                </p>
              </div>
            ))}
          </section>
        </div>
      )}

      {/* —— 子页 2：社融与信贷结构 —— */}
      {sub === 'credit' && (
        <div className="space-y-3 animate-fade-up">
          <div className="grid grid-cols-3 gap-2">
            <div className="card min-w-0 overflow-hidden px-2.5 py-2">
              <p className="truncate text-2xs text-ink-3">社融存量同比</p>
              <p className="num mt-0.5 truncate text-[16px] font-semibold">{cr.tsf_stock_yoy.toFixed(1)}%</p>
            </div>
            <div className="card min-w-0 overflow-hidden px-2.5 py-2">
              <p className="truncate text-2xs text-ink-3">M1−M2 剪刀差</p>
              <p className={`num mt-0.5 truncate text-[16px] font-semibold ${cr.m1_minus_m2 >= 0 ? 'text-up' : 'text-warn'}`}>
                {cr.m1_minus_m2 >= 0 ? '+' : ''}
                {cr.m1_minus_m2.toFixed(1)}pt
              </p>
            </div>
            <div className="card min-w-0 overflow-hidden px-2.5 py-2">
              <p className="truncate text-2xs text-ink-3">票据冲量占比</p>
              <p className={`num mt-0.5 truncate text-[16px] font-semibold ${cr.bill_share_pct >= 20 ? 'text-warn' : ''}`}>{cr.bill_share_pct.toFixed(1)}%</p>
            </div>
          </div>

          <section className="card card-pad">
            <div className="flex items-center justify-between text-xs">
              <span className="text-ink-2">货币供应量 ({cr.latest_month})</span>
              <span className="num font-semibold">
                M1 {cr.m1_yoy >= 0 ? '+' : ''}
                {cr.m1_yoy.toFixed(1)}% · M2 +{cr.m2_yoy.toFixed(1)}%
              </span>
            </div>
          </section>

          <section className="card px-3 pb-2.5 pt-3">
            <div className="mb-1 px-1">
              <h2 className="text-[13px] font-semibold">M1−M2 剪刀差 × 票据冲量占比</h2>
              <p className="text-2xs text-ink-3">线 = M1−M2（左轴 pt）；柱 = 票据占比（右轴 %）</p>
            </div>
            <EChart option={creditOpt} height={240} themeKey={`${themeKey}-credit`} ariaLabel="M1-M2剪刀差与票据占比双轴图" />
          </section>

          {/* 新增贷款拆解 */}
          <section className="card card-pad space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-[13px] font-semibold">当月新增人民币贷款拆解</h3>
              <span className="num text-xs font-semibold text-accent">合计 {fmt.amt(cr.new_rmb_loan)} 亿</span>
            </div>
            {[
              { name: '企业中长期贷款（实体资本开支）', val: cr.corp_mid_long_loan, cls: 'bg-accent' },
              { name: '居民中长期贷款（按揭房贷）', val: cr.hh_mid_long_loan, cls: 'bg-down' },
              { name: '票据融资（银行冲量指标）', val: cr.bill_financing, cls: 'bg-warn' },
            ].map((item) => (
              <div key={item.name}>
                <div className="flex items-center justify-between gap-2 text-2xs">
                  <span className="truncate text-ink-2">{item.name}</span>
                  <span className="num shrink-0 font-semibold">{fmt.amt(item.val)} 亿</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-sunken">
                  <div className={`h-full rounded-full ${item.cls}`} style={{ width: `${Math.min(100, (item.val / loanSum) * 100)}%` }} />
                </div>
              </div>
            ))}
          </section>
        </div>
      )}

      {/* —— 子页 3：大行估值与 NCD —— */}
      {sub === 'valuation' && (
        <div className="space-y-3 animate-fade-up">
          <div className="grid grid-cols-3 gap-2">
            <div className="card min-w-0 overflow-hidden px-2.5 py-2">
              <p className="truncate text-2xs text-ink-3">1Y AAA 存单</p>
              <p className="num mt-0.5 truncate text-[16px] font-semibold">{fv.ncd_1y_aaa.toFixed(2)}%</p>
            </div>
            <div className="card min-w-0 overflow-hidden px-2.5 py-2">
              <p className="truncate text-2xs text-ink-3">偏离 MLF</p>
              <p className={`num mt-0.5 truncate text-[16px] font-semibold ${toneClass(fv.ncd_minus_mlf_bp)}`}>{fmt.bp(fv.ncd_minus_mlf_bp)}BP</p>
            </div>
            <div className="card min-w-0 overflow-hidden px-2.5 py-2">
              <p className="truncate text-2xs text-ink-3">1Y / 5Y LPR</p>
              <p className="num mt-0.5 truncate text-[14px] font-semibold">
                {fv.lpr_1y.toFixed(2)}/{fv.lpr_5y.toFixed(2)}
              </p>
            </div>
          </div>

          <section className="card px-3 pb-2.5 pt-3">
            <div className="mb-1 px-1">
              <h2 className="text-[13px] font-semibold">1Y AAA 同业存单 vs MLF 利率</h2>
              <p className="text-2xs text-ink-3">存单利率突破 MLF 往往预示银行负债端承压</p>
            </div>
            <EChart option={ncdOpt} height={220} themeKey={`${themeKey}-ncd`} ariaLabel="1年期AAA同业存单走势图" />
          </section>

          <SectionTitle
            title="代表性上市银行 A/H 估值与股息"
            sub={`左右滑动查看完整列 · 实时 HKD/CNY ${fv.hkd_cny_rate ? fv.hkd_cny_rate.toFixed(4) : '0.8500'}${fv.hkd_cny_source ? `（${fv.hkd_cny_source}）` : ''}`}
          />
          {liveTick && (
            <div className="card flex items-center justify-between gap-2 px-3 py-1.5 text-2xs">
              <div className="num flex min-w-0 items-center gap-1.5">
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${liveOn && liveConnected ? 'animate-pulse bg-down' : 'bg-ink-3'}`} />
                <span className="truncate font-medium text-ink">
                  {liveOn ? `实时跳动 · ${liveTick.timeText} · 每5秒直连` : '实时行情已暂停'}
                </span>
              </div>
              {onToggleLive && (
                <button type="button" onClick={onToggleLive} className="chip-flat shrink-0 pressable">
                  {liveOn ? '暂停' : '开启'}
                </button>
              )}
            </div>
          )}
          <section className="card overflow-hidden">
            <div className="overflow-x-auto scroll-area">
              <table className="num w-full min-w-[440px] border-separate border-spacing-0 text-[11.5px]">
                <thead>
                  <tr className="text-2xs text-ink-3">
                    {['银行', 'A股/涨跌', 'PB', '股息率', 'H股(HK$/¥)', 'AH溢价'].map((h, i) => (
                      <th
                        key={h}
                        className={`sticky top-0 whitespace-nowrap border-b hairline bg-surface px-2.5 py-2 font-medium ${i === 0 ? 'left-0 z-20 text-left' : 'text-right'}`}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {fv.listed_banks.map((b, ri) => {
                    const sep = ri < fv.listed_banks.length - 1 ? 'border-b hairline' : '';
                    const hCny =
                      b.h_price_cny ??
                      (b.h_price_hkd && fv.hkd_cny_rate ? Number((b.h_price_hkd * fv.hkd_cny_rate).toFixed(2)) : null);
                    const dir = liveTick?.banks[b.code]?.dir;
                    const flashCls = dir === 'up' ? 'tick-up' : dir === 'down' ? 'tick-down' : '';
                    return (
                      <tr key={b.code}>
                        <td className={`sticky left-0 z-[1] whitespace-nowrap bg-surface px-2.5 py-2 font-semibold ${sep}`}>
                          {b.name}
                          <span className="ml-1 text-[9.5px] font-normal text-ink-3">{b.bank_type.slice(0, 2)}</span>
                        </td>
                        <td key={`${b.code}-${b.a_price}-${liveTick?.fetchedAt ?? 0}`} className={`px-2.5 py-2 text-right ${flashCls} ${sep}`}>
                          <div className="leading-tight">
                            <div className="font-semibold">{b.a_price.toFixed(2)}</div>
                            <div className={`text-[9.5px] ${toneClass(b.a_change_pct)}`}>
                              {b.a_change_pct >= 0 ? '+' : ''}
                              {b.a_change_pct.toFixed(2)}%
                            </div>
                          </div>
                        </td>
                        <td className={`px-2.5 py-2 text-right ${sep}`}>{b.pb.toFixed(2)}</td>
                        <td className={`px-2.5 py-2 text-right font-semibold text-down ${sep}`}>{b.dividend_yield.toFixed(2)}%</td>
                        <td className={`px-2.5 py-2 text-right text-ink-2 ${sep}`}>
                          {b.h_price_hkd ? (
                            <div className="leading-tight">
                              <div>{b.h_price_hkd.toFixed(2)}</div>
                              {hCny !== null && <div className="text-[9.5px] text-ink-3">≈¥{hCny.toFixed(2)}</div>}
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className={`px-2.5 py-2 text-right font-semibold ${b.ah_premium !== null && b.ah_premium >= 38 ? 'text-warn' : ''} ${sep}`}>
                          {b.ah_premium !== null ? `${b.ah_premium >= 0 ? '+' : ''}${b.ah_premium.toFixed(1)}%` : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
