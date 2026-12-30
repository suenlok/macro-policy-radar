import { useMemo } from 'react';
import type { EChartsCoreOption } from 'echarts/core';
import type { HistoryPoint, LiquiditySnapshot, LoadOrigin } from '../../types/liquidity';
import { EChart } from '../../components/EChart';
import { Explain, KVList, StatGrid } from '../../components/DetailPage';
import { Thermometer } from '../../components/Thermometer';
import { corridorOption, layerOption, metricLineOption, netInjectionOption } from '../../charts/options';
import { readPalette } from '../../charts/palette';
import { REGIME_META, TOOL_LABEL, changeVs, deriveRegime, fmt, toneClass, weekdayOf } from '../../lib/format';
import { useSettings } from '../../hooks/useSettings';

export type RadarDetailKind = 'omo' | 'dr007' | 'layer' | 'gc001' | 'cgb10' | 'tight' | 'rates' | 'sources';

export const DETAIL_TITLE: Record<RadarDetailKind, { title: string; sub: string }> = {
  omo: { title: '今日公开市场操作', sub: '逆回购投放 · 到期 · 中期工具' },
  dr007: { title: 'DR007 加权利率', sub: '银存间 7 天质押式回购 vs 7D OMO' },
  layer: { title: 'R007−DR007 流动性分层', sub: '非银机构融资溢价' },
  gc001: { title: 'GC001 国债逆回购', sub: '上交所 1 天期 · 年化收益率' },
  cgb10: { title: '国债收益率', sub: '10 年期 · 30 年期' },
  tight: { title: '资金面松紧温度计', sub: '基于近 60 日 DR007 偏离度' },
  rates: { title: '资金利率一览', sub: '银行间 · 交易所 · 国债' },
  sources: { title: '数据源状态', sub: '来源 · 口径 · 更新时间' },
};

const ORIGIN_LABEL: Record<LoadOrigin, string> = {
  remote: '远程数据源（GitHub Pages）',
  custom: '自定义数据源',
  cache: '本地缓存',
  bundled: '随包内置离线数据',
};

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0;
};

function Hero({ label, value, unit, chips }: { label: string; value: string; unit: string; chips?: { text: string; cls: string }[] }) {
  return (
    <section className="card card-pad">
      <p className="text-2xs text-ink-3">{label}</p>
      <div className="mt-1 flex items-baseline gap-1">
        <span className="num text-[32px] font-semibold leading-none tracking-tight">{value}</span>
        <span className="text-xs text-ink-3">{unit}</span>
      </div>
      {chips && chips.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <span key={c.text} className={c.cls}>
              {c.text}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}

function ChartCard({ title, sub, option, themeKey, height = 240 }: { title: string; sub?: string; option: EChartsCoreOption; themeKey: string; height?: number }) {
  return (
    <section className="card px-3 pb-2 pt-3">
      <div className="mb-1 px-1">
        <h3 className="text-[13px] font-semibold">{title}</h3>
        {sub && <p className="text-2xs text-ink-3">{sub}</p>}
      </div>
      <EChart option={option} height={height} themeKey={themeKey} ariaLabel={title} />
    </section>
  );
}

function rangeStats(h: HistoryPoint[], key: keyof HistoryPoint, digits: number, unit = '') {
  const xs = h.map((x) => x[key] as number);
  return [
    { label: '60 日均值', value: `${avg(xs).toFixed(digits)}${unit}` },
    { label: '60 日最高', value: `${Math.max(...xs).toFixed(digits)}${unit}` },
    { label: '60 日最低', value: `${Math.min(...xs).toFixed(digits)}${unit}` },
  ];
}

export function RadarDetail({
  kind,
  data,
  origin,
  fetchedAt,
}: {
  kind: RadarDetailKind;
  data: LiquiditySnapshot;
  origin: LoadOrigin | null;
  fetchedAt: string | null;
}) {
  const { isDark, settings } = useSettings();
  const themeKey = `${isDark}-${settings.colors}`;
  const p = useMemo(() => readPalette(), [themeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const { meta, daily_omo: om, money_market: mm, history_60d: hist } = data;
  const dates = hist.map((x) => x.date);
  const layerAlert = settings.rules.find((r) => r.id === 'layer')?.threshold ?? 35;

  switch (kind) {
    /* ---------------- 公开市场操作 ---------------- */
    case 'omo': {
      const ops = om.operations ?? [];
      const totalInj = om.total_injection ?? om.injection_7d + om.injection_14d + (om.injection_on ?? 0);
      const terms = [
        { t: '隔夜', amt: om.injection_on ?? 0, rate: om.rate_on ?? null },
        { t: '7 天', amt: om.injection_7d, rate: ops.find((o) => o.term === '7天')?.rate ?? null },
        { t: '14 天', amt: om.injection_14d, rate: ops.find((o) => o.term === '14天')?.rate ?? null },
      ];
      const recent = [...hist].slice(-10).reverse();
      return (
        <>
          <Hero
            label={`${fmt.cnDate(meta.trading_date)} ${weekdayOf(meta.trading_date)} · ${om.net_injection >= 0 ? '净投放' : '净回笼'}`}
            value={fmt.amt(om.net_injection, true)}
            unit="亿元"
            chips={[
              { text: `投放 ${fmt.amt(totalInj)}`, cls: 'chip-flat' },
              { text: `到期 ${fmt.amt(om.maturity_today)}`, cls: 'chip-flat' },
            ]}
          />
          <section className="card overflow-hidden">
            <p className="eyebrow px-4 pb-1 pt-3">逆回购期限拆解</p>
            <div className="grid grid-cols-3 divide-x hairline pb-3">
              {terms.map((x) => (
                <div key={x.t} className="min-w-0 px-2 text-center">
                  <p className="text-2xs text-ink-3">{x.t}</p>
                  <p className={`num mt-0.5 truncate text-[16px] font-semibold ${x.amt > 0 ? '' : 'text-ink-3'}`}>{fmt.amt(x.amt)}</p>
                  <p className="num truncate text-2xs text-ink-3">{x.amt > 0 ? (x.rate ? `${fmt.rate(x.rate)}%` : '多重价位') : '未操作'}</p>
                </div>
              ))}
            </div>
          </section>
          {ops.length > 0 && (
            <section className="card divide-y hairline overflow-hidden">
              <p className="eyebrow px-4 pb-2 pt-3">今日操作明细</p>
              {ops.map((o, i) => (
                <div key={i} className="flex items-center gap-3 px-4 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium">
                      {o.term}
                      {TOOL_LABEL[o.tool] ?? o.tool}
                    </p>
                    <p className="num text-2xs text-ink-3">
                      利率 {o.rate ? `${fmt.rate(o.rate)}%` : '多重价位'}
                      {o.maturity_date ? ` · ${fmt.mdSlash(o.maturity_date)} 到期` : ''}
                    </p>
                  </div>
                  <p className="num shrink-0 text-[15px] font-semibold">{fmt.amt(o.amount)}</p>
                </div>
              ))}
            </section>
          )}
          <KVList
            rows={[
              { k: '7D OMO 政策利率', v: `${fmt.rate(om.rate_7d)}%` },
              ...(om.rate_on ? [{ k: '隔夜逆回购利率', v: `${fmt.rate(om.rate_on)}%` }] : []),
            ]}
          />
          <Explain title="中期工具（MLF / 买断式 / 国债买卖）">
            <p>{om.mlf_and_other || '暂无'}</p>
            <p className="text-ink-3">今日净投放与到期仅统计逆回购（市场惯例），中期工具单独列示；标注「估算」的数据可在 data/manual_ops.json 补录官方数据替换。</p>
          </Explain>
          <ChartCard title="近 60 日净投放 × 10Y 国债" sub="柱 = 净投放（亿元）；线 = 10Y（%）" option={netInjectionOption(hist, p)} themeKey={`${themeKey}-net`} />
          <section className="card overflow-hidden">
            <p className="eyebrow px-4 pb-1 pt-3">近 10 个交易日</p>
            <table className="num w-full text-[12px]">
              <thead>
                <tr className="text-2xs text-ink-3">
                  <th className="px-4 py-1.5 text-left font-medium">日期</th>
                  <th className="px-2 py-1.5 text-right font-medium">投放</th>
                  <th className="px-2 py-1.5 text-right font-medium">到期</th>
                  <th className="px-4 py-1.5 text-right font-medium">净投放</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((r) => (
                  <tr key={r.date} className="border-t hairline">
                    <td className="px-4 py-2">{fmt.mdSlash(r.date)}</td>
                    <td className="px-2 py-2 text-right">{fmt.amt(r.injection)}</td>
                    <td className="px-2 py-2 text-right">{fmt.amt(r.maturity)}</td>
                    <td className={`px-4 py-2 text-right font-semibold ${toneClass(r.net_injection)}`}>{fmt.amt(r.net_injection, true)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      );
    }

    /* ---------------- DR007 ---------------- */
    case 'dr007': {
      const chg = changeVs(hist, 'dr007');
      const above = hist.filter((x) => x.dr007_minus_omo_bp > 0).length;
      return (
        <>
          <Hero
            label="DR007 加权（%）"
            value={fmt.rate(mm.dr007, 4)}
            unit="%"
            chips={[
              { text: `${fmt.bp(mm.dr007_minus_omo_bp)}BP vs 7D OMO`, cls: toneClass(mm.dr007_minus_omo_bp, 'chip') },
              ...(chg !== null ? [{ text: `较前日 ${fmt.bp(chg * 100)}BP`, cls: toneClass(chg, 'chip') }] : []),
            ]}
          />
          <ChartCard title="DR007 vs OMO 政策利率走廊" sub="阴影 = 7D OMO ±10BP；双指缩放" option={corridorOption(hist, p, om.rate_on)} themeKey={`${themeKey}-cor`} height={260} />
          <StatGrid items={[...rangeStats(hist, 'dr007', 3).slice(0, 2), { label: '高于政策利率', value: `${above}/${hist.length} 天` }]} />
          <KVList
            rows={[
              { k: '7D OMO 政策利率', v: `${fmt.rate(om.rate_7d)}%` },
              { k: 'DR001 加权', hint: '银存间隔夜', v: mm.dr001 !== undefined ? `${fmt.rate(mm.dr001, 4)}%` : '—' },
              ...(mm.dr001_minus_on_bp !== undefined ? [{ k: 'DR001 − 隔夜 OMO', v: `${fmt.bp(mm.dr001_minus_on_bp)}BP`, tone: toneClass(mm.dr001_minus_on_bp) }] : []),
              { k: 'Shibor 1W', v: `${fmt.rate(mm.shibor_1w, 3)}%` },
            ]}
          />
          <Explain>
            <p>DR007 是存款类机构之间以利率债质押的 7 天回购加权利率，是央行最关注的短端资金价格。</p>
            <p>持续高于 7D OMO 政策利率 10BP 以上通常意味着资金偏紧；明显低于政策利率则说明流动性充裕。</p>
          </Explain>
        </>
      );
    }

    /* ---------------- 分层 ---------------- */
    case 'layer': {
      const xs = hist.map((x) => x.r007_minus_dr007_bp);
      const lvl = mm.r007_minus_dr007_bp >= 35 ? ['显著分层', 'chip-up'] : mm.r007_minus_dr007_bp >= 20 ? ['分层抬升', 'chip-warn'] : ['分层温和', 'chip-flat'];
      return (
        <>
          <Hero label="R007 − DR007" value={mm.r007_minus_dr007_bp.toFixed(1)} unit="BP" chips={[{ text: lvl[0], cls: lvl[1] }, { text: `预警线 ${layerAlert}BP`, cls: 'chip-flat' }]} />
          <ChartCard title="流动性分层走势" sub="柱 = 分层利差（BP）；线 = R007 / DR007（%）" option={layerOption(hist, p, layerAlert)} themeKey={`${themeKey}-layer`} height={260} />
          <StatGrid
            items={[
              { label: '60 日均值', value: `${avg(xs).toFixed(1)}BP` },
              { label: '60 日最大', value: `${Math.max(...xs).toFixed(1)}BP`, tone: Math.max(...xs) >= layerAlert ? 'text-up' : '' },
              { label: '超预警线', value: `${xs.filter((x) => x >= layerAlert).length} 天` },
            ]}
          />
          <KVList
            rows={[
              { k: 'R007', hint: '以 FR007 定盘利率代理', v: `${fmt.rate(mm.r007, 4)}%` },
              { k: 'DR007', v: `${fmt.rate(mm.dr007, 4)}%` },
            ]}
          />
          <Explain>
            <p>R007 覆盖全市场（含非银机构），DR007 仅限存款类机构。两者之差反映非银机构的融资溢价。</p>
            <p>利差走阔（如超过 35BP）说明银行融出意愿下降、非银“借钱难”，常见于月末、季末、税期及资管赎回期。</p>
            <p className="text-ink-3">全市场 R007 加权利率暂无稳定公开接口，这里以 FR007 回购定盘利率代理。</p>
          </Explain>
        </>
      );
    }

    /* ---------------- GC001 ---------------- */
    case 'gc001': {
      const chg = changeVs(hist, 'gc001');
      const spread = mm.dr001 !== undefined ? (mm.gc001_close - mm.dr001) * 100 : null;
      return (
        <>
          <Hero
            label="GC001 收盘 / 最新年化"
            value={fmt.rate(mm.gc001_close, 3)}
            unit="%"
            chips={chg !== null ? [{ text: `较前日 ${fmt.bp(chg * 100, 0)}BP`, cls: toneClass(chg, 'chip') }] : []}
          />
          <ChartCard
            title="GC001 vs DR001 · 近 60 日"
            option={metricLineOption(
              dates,
              [
                { name: 'GC001', values: hist.map((x) => x.gc001), color: p.accent, endLabel: true },
                { name: 'DR001', values: hist.map((x) => x.dr001), color: p.ink3, width: 1.2, dashed: true },
              ],
              p,
              3,
            )}
            themeKey={`${themeKey}-gc`}
          />
          <StatGrid items={rangeStats(hist, 'gc001', 3)} />
          <KVList
            rows={[
              { k: 'DR001 加权', v: mm.dr001 !== undefined ? `${fmt.rate(mm.dr001, 4)}%` : '—' },
              ...(spread !== null ? [{ k: 'GC001 − DR001', hint: '交易所相对银行间溢价', v: `${fmt.bp(spread)}BP` }] : []),
              { k: 'Shibor O/N', v: `${fmt.rate(mm.shibor_on, 3)}%` },
            ]}
          />
          <Explain>
            <p>GC001 是上交所 1 天期国债逆回购（代码 204001），个人闲置资金可借出赚取利息。</p>
            <p>按实际占款天数计息：周四、节前操作可覆盖周末 / 假期。月末、季末、节前资金需求上升时年化往往冲高。</p>
          </Explain>
        </>
      );
    }

    /* ---------------- 国债 ---------------- */
    case 'cgb10': {
      const y = hist.map((x) => x.cgb_10y);
      const d60 = (y[y.length - 1] - y[0]) * 100;
      const term = (mm.cgb_30y - mm.cgb_10y) * 100;
      return (
        <>
          <Hero
            label="10 年期国债收益率"
            value={fmt.rate(mm.cgb_10y, 4)}
            unit="%"
            chips={[{ text: `60 日 ${fmt.bp(d60)}BP`, cls: toneClass(d60, 'chip') }]}
          />
          <ChartCard
            title="10Y / 30Y 国债收益率 · 近 60 日"
            option={metricLineOption(
              dates,
              [
                { name: '10Y', values: y, color: p.isDark ? p.accent : p.navy, endLabel: true },
                { name: '30Y', values: hist.map((x) => x.cgb_30y), color: p.warn, endLabel: true },
              ],
              p,
              3,
            )}
            themeKey={`${themeKey}-cgb`}
          />
          <StatGrid items={rangeStats(hist, 'cgb_10y', 3)} />
          <KVList
            rows={[
              { k: '30 年期国债', v: `${fmt.rate(mm.cgb_30y, 4)}%` },
              { k: '30Y − 10Y 期限利差', v: `${term.toFixed(1)}BP` },
              { k: '10Y − DR007', hint: '长端相对资金成本的利差', v: `${((mm.cgb_10y - mm.dr007) * 100).toFixed(1)}BP` },
            ]}
          />
          <Explain>
            <p>资金面宽松通常压低短端利率并向长端传导；10Y 与 DR007 的利差越窄，债券的杠杆套息空间越小。</p>
          </Explain>
        </>
      );
    }

    /* ---------------- 松紧温度计 ---------------- */
    case 'tight': {
      const xs = hist.map((x) => x.dr007_minus_omo_bp);
      const regime = deriveRegime(data);
      return (
        <>
          <section className="card card-pad">
            <Thermometer percentile={mm.tightness_percentile} spreadBp={mm.dr007_minus_omo_bp} minBp={Math.min(...xs)} maxBp={Math.max(...xs)} />
          </section>
          <KVList
            rows={[
              { k: '今日定性', hint: REGIME_META[regime.level].hint, v: regime.label },
              { k: 'DR007 − 7D OMO', v: `${fmt.bp(mm.dr007_minus_omo_bp)}BP`, tone: toneClass(mm.dr007_minus_omo_bp) },
              { k: '60 日中位数', v: `${fmt.bp(median(xs))}BP` },
              { k: '60 日区间', v: `${fmt.bp(Math.min(...xs))} ~ ${fmt.bp(Math.max(...xs))}` },
            ]}
          />
          <Explain title="计算方法">
            <p>取近 60 个交易日 DR007 相对 7D OMO 政策利率的偏离（BP），计算今日偏离所处的百分位：0 = 60 日最松，100 = 60 日最紧。</p>
            <p>≤20 宽松 · 20–40 中性偏松 · 40–60 中性 · 60–80 中性偏紧 · ≥80 偏紧。分位只反映相对位置，需结合绝对偏离与跨期因素判断。</p>
          </Explain>
        </>
      );
    }

    /* ---------------- 利率一览 ---------------- */
    case 'rates':
      return (
        <KVList
          rows={[
            { k: 'DR001', hint: '银存间隔夜加权', v: mm.dr001 !== undefined ? `${fmt.rate(mm.dr001, 4)}%` : '—' },
            { k: 'DR007', hint: '银存间 7 天加权', v: `${fmt.rate(mm.dr007, 4)}%` },
            { k: 'R007', hint: 'FR007 代理', v: `${fmt.rate(mm.r007, 4)}%` },
            { k: 'Shibor O/N', v: `${fmt.rate(mm.shibor_on, 3)}%` },
            { k: 'Shibor 1W', v: `${fmt.rate(mm.shibor_1w, 3)}%` },
            { k: 'Shibor 3M', v: `${fmt.rate(mm.shibor_3m, 3)}%` },
            { k: 'GC001', hint: '上交所 1 天国债逆回购', v: `${fmt.rate(mm.gc001_close, 3)}%` },
            { k: '10Y 国债', v: `${fmt.rate(mm.cgb_10y, 4)}%` },
            { k: '30Y 国债', v: `${fmt.rate(mm.cgb_30y, 4)}%` },
            { k: '7D OMO 政策利率', v: `${fmt.rate(om.rate_7d)}%` },
            ...(om.rate_on ? [{ k: '隔夜逆回购利率', v: `${fmt.rate(om.rate_on)}%` }] : []),
          ]}
        />
      );

    /* ---------------- 数据源 ---------------- */
    case 'sources':
      return (
        <>
          <KVList
            rows={[
              { k: '数据状态', v: meta.data_source_status === 'live' ? '实盘' : '兜底 / 模拟', tone: meta.data_source_status === 'live' ? 'text-down' : 'text-warn' },
              { k: '交易日', v: meta.trading_date },
              { k: '生成时间', hint: meta.run_slot, v: fmt.bjDateTime(meta.updated_at) },
              { k: '本机来源', hint: origin ? ORIGIN_LABEL[origin] : undefined, v: fetchedAt ? fmt.bjTime(fetchedAt) : '—' },
            ]}
          />
          <section className="card divide-y hairline overflow-hidden">
            {(meta.sources ?? []).map((s) => (
              <div key={s.key} className="flex items-start gap-2.5 px-4 py-2.5">
                <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${s.status === 'live' ? 'bg-down' : s.status === 'error' ? 'bg-up' : 'bg-warn'}`} />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium">{s.name}</p>
                  {s.note && <p className="mt-0.5 text-2xs leading-snug text-ink-3">{s.note}</p>}
                </div>
                <span className="shrink-0 text-2xs uppercase text-ink-3">{s.status}</span>
              </div>
            ))}
          </section>
          {(meta.notes ?? []).length > 0 && (
            <Explain title="说明">
              {meta.notes!.map((n) => (
                <p key={n}>{n}</p>
              ))}
            </Explain>
          )}
          <p className="px-1 text-center text-2xs text-ink-3">数据来自人民银行、中国货币网及交易所公开信息，仅供研究参考，不构成投资建议。</p>
        </>
      );
  }
}
