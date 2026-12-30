import { useMemo, useState } from 'react';
import type { HistoryPoint, LiquiditySnapshot } from '../types/liquidity';
import { EChart } from '../components/EChart';
import { Segmented, SectionTitle } from '../components/ui';
import { corridorOption, layerOption, netInjectionOption } from '../charts/options';
import { readPalette } from '../charts/palette';
import { fmt, toneClass } from '../lib/format';
import { useSettings } from '../hooks/useSettings';

type View = 'corridor' | 'layer' | 'net';

const VIEW_META: Record<View, { title: string; sub: string }> = {
  corridor: { title: 'DR007 vs OMO 政策利率走廊', sub: '阴影 = 7D OMO ±10BP · 支持双指缩放' },
  layer: { title: 'R007 − DR007 流动性分层', sub: '柱 = 分层利差（右轴 BP）；线 = 利率（左轴 %）' },
  net: { title: '净投放 × 10Y 国债收益率', sub: '柱 = 逆回购净投放（左轴 亿元）；线 = 10Y（右轴 %）' },
};

export function TrendsPage({ data }: { data: LiquiditySnapshot }) {
  const { isDark, settings } = useSettings();
  const [view, setView] = useState<View>('corridor');
  const hist = data.history_60d;
  const themeKey = `${isDark}-${settings.colors}`;
  const palette = useMemo(() => readPalette(), [themeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const layerAlert = settings.rules.find((r) => r.id === 'layer')?.threshold ?? 35;
  const option = useMemo(() => {
    if (view === 'corridor') return corridorOption(hist, palette, data.daily_omo.rate_on);
    if (view === 'layer') return layerOption(hist, palette, layerAlert);
    return netInjectionOption(hist, palette);
  }, [view, hist, palette, data.daily_omo.rate_on, layerAlert]);

  const stats = useMemo(() => statsFor(view, hist), [view, hist]);
  const rows = useMemo(() => [...hist].reverse(), [hist]);

  return (
    <div className="pb-6 pt-3">
      <div className="flex justify-center animate-fade-up">
        <Segmented
          id="trend-view"
          value={view}
          onChange={setView}
          options={[
            { value: 'corridor', label: '政策走廊' },
            { value: 'layer', label: '流动性分层' },
            { value: 'net', label: '净投放×10Y' },
          ]}
        />
      </div>

      <section className="card mt-3 px-3 pb-3 pt-3 animate-fade-up">
        <div className="mb-1 px-1">
          <h2 className="text-[13px] font-semibold">{VIEW_META[view].title}</h2>
          <p className="text-2xs text-ink-3">{VIEW_META[view].sub}</p>
        </div>
        <EChart option={option} height={270} themeKey={`${themeKey}-${view}`} ariaLabel={VIEW_META[view].title} />
        <div className="mt-2 grid grid-cols-3 gap-2 border-t hairline px-1 pt-2.5">
          {stats.map((s) => (
            <div key={s.label} className="min-w-0">
              <p className="truncate text-2xs text-ink-3">{s.label}</p>
              <p className={`num truncate text-[13.5px] font-semibold ${s.tone ?? ''}`}>{s.value}</p>
            </div>
          ))}
        </div>
      </section>

      <SectionTitle title="历史数据明细" sub={`近 ${hist.length} 个交易日 · 按日期倒序 · 左右滑动查看更多列`} />
      <section className="card overflow-hidden">
        <div className="max-h-[440px] overflow-auto scroll-area">
          <table className="w-full min-w-[520px] border-separate border-spacing-0 text-[11.5px] num">
            <thead>
              <tr className="text-2xs text-ink-3">
                {['日期', 'DR007', '偏离BP', 'R007', '分层BP', '净投放', 'GC001', '10Y'].map((h, i) => (
                  <th
                    key={h}
                    className={`sticky top-0 whitespace-nowrap border-b hairline bg-surface px-2.5 py-2 font-medium ${i === 0 ? 'left-0 z-20 text-left' : 'z-10 text-right'}`}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => {
                const sep = ri < rows.length - 1 ? 'border-b hairline' : '';
                return (
                  <tr key={r.date}>
                    <td className={`sticky left-0 z-[1] whitespace-nowrap bg-surface px-2.5 py-2 font-medium ${sep}`}>{fmt.md(r.date)}</td>
                    <td className={`px-2.5 py-2 text-right ${sep}`}>{r.dr007.toFixed(4)}</td>
                    <td className={`px-2.5 py-2 text-right ${sep} ${toneClass(r.dr007_minus_omo_bp)}`}>{fmt.bp(r.dr007_minus_omo_bp)}</td>
                    <td className={`px-2.5 py-2 text-right ${sep}`}>{r.r007.toFixed(4)}</td>
                    <td className={`px-2.5 py-2 text-right ${sep} ${r.r007_minus_dr007_bp >= layerAlert ? 'font-semibold text-up' : ''}`}>{r.r007_minus_dr007_bp.toFixed(1)}</td>
                    <td className={`px-2.5 py-2 text-right ${sep} ${toneClass(r.net_injection)}`}>{fmt.amt(r.net_injection, true)}</td>
                    <td className={`px-2.5 py-2 text-right ${sep}`}>{r.gc001.toFixed(3)}</td>
                    <td className={`px-2.5 py-2 text-right ${sep}`}>{r.cgb_10y.toFixed(4)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function statsFor(view: View, h: HistoryPoint[]): { label: string; value: string; tone?: string }[] {
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  if (view === 'corridor') {
    const s = h.map((x) => x.dr007_minus_omo_bp);
    const above = s.filter((x) => x > 0).length;
    return [
      { label: '60 日平均偏离', value: `${fmt.bp(avg(s))}BP`, tone: toneClass(avg(s)) },
      { label: '偏离区间', value: `${Math.min(...s).toFixed(0)} ~ ${Math.max(...s).toFixed(0)}` },
      { label: '高于 OMO', value: `${above}/${s.length}` },
    ];
  }
  if (view === 'layer') {
    const s = h.map((x) => x.r007_minus_dr007_bp);
    return [
      { label: '60 日平均分层', value: `${avg(s).toFixed(1)}BP` },
      { label: '最大分层', value: `${Math.max(...s).toFixed(1)}BP`, tone: Math.max(...s) >= 35 ? 'text-up' : '' },
      { label: '最新', value: `${s[s.length - 1].toFixed(1)}BP` },
    ];
  }
  const n = h.map((x) => x.net_injection);
  const sum = n.reduce((a, b) => a + b, 0);
  const y = h.map((x) => x.cgb_10y);
  const dy = (y[y.length - 1] - y[0]) * 100;
  return [
    { label: '60 日累计净投放', value: `${fmt.amt(sum, true)}亿`, tone: toneClass(sum) },
    { label: '10Y 区间变动', value: `${fmt.bp(dy)}BP`, tone: toneClass(dy) },
    { label: '10Y 最新', value: `${y[y.length - 1].toFixed(4)}%` },
  ];
}
