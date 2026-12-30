import { useMemo, useState } from 'react';
import type { FiscalRegion, FiscalSnapshot, ProvinceFiscal } from '../../types/fiscal';
import { EChart } from '../../components/EChart';
import { DetailPage, Explain, KVList, StatGrid } from '../../components/DetailPage';
import { IconCompare, IconStar } from '../../components/Icons';
import { provinceRadarOption, provinceTrend12mOption, type RadarTarget } from '../../charts/fiscalOptions';
import { readPalette } from '../../charts/palette';
import { fmt, toneClass } from '../../lib/format';
import { useSettings } from '../../hooks/useSettings';
import { toast } from '../../components/ui';

type RegionFilter = 'ALL' | FiscalRegion | 'KEY_DEBT';
type SortKey = 'self_sufficiency_rate' | 'tax_ratio' | 'general_rev_yoy' | 'land_dependency_ratio' | 'special_bond_progress';

const REGIONS: { key: RegionFilter; label: string }[] = [
  { key: 'ALL', label: '全部 31 省' },
  { key: '东部', label: '东部' },
  { key: '中部', label: '中部' },
  { key: '西部', label: '西部' },
  { key: '东北', label: '东北' },
  { key: 'KEY_DEBT', label: '重点化债' },
];

const SORTS: { key: SortKey; label: string; unit: string; max: number }[] = [
  { key: 'self_sufficiency_rate', label: '自给率', unit: '%', max: 100 },
  { key: 'tax_ratio', label: '税收含金量', unit: '%', max: 100 },
  { key: 'general_rev_yoy', label: '收入增速', unit: '%', max: 10 },
  { key: 'land_dependency_ratio', label: '土地依赖', unit: '%', max: 50 },
  { key: 'special_bond_progress', label: '专项债进度', unit: '%', max: 100 },
];

const fmtSigned = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%`;

function avgTarget(list: ProvinceFiscal[]): RadarTarget {
  const mean = (fn: (p: ProvinceFiscal) => number) => Number((list.reduce((a, x) => a + fn(x), 0) / Math.max(1, list.length)).toFixed(1));
  return {
    name: '31省均值',
    self_sufficiency_rate: mean((p) => p.self_sufficiency_rate),
    tax_ratio: mean((p) => p.tax_ratio),
    general_rev_yoy: mean((p) => p.general_rev_yoy),
    land_dependency_ratio: mean((p) => p.land_dependency_ratio),
    special_bond_progress: mean((p) => p.special_bond_progress),
  };
}

export function ProvincesPage({ data }: { data: FiscalSnapshot }) {
  const { isDark, settings, update } = useSettings();
  const [region, setRegion] = useState<RegionFilter>('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('self_sufficiency_rate');
  const [pkMode, setPkMode] = useState(false);
  const [pkCodes, setPkCodes] = useState<string[]>(['GD', 'JS']);
  const [pkOpen, setPkOpen] = useState(false);
  const [pkVsAvg, setPkVsAvg] = useState<ProvinceFiscal | null>(null);
  const [activeProv, setActiveProv] = useState<ProvinceFiscal | null>(null);

  const themeKey = `fiscal-${isDark}-${settings.colors}`;
  const palette = useMemo(() => readPalette(), [themeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const nationalAvg = useMemo(() => avgTarget(data.provinces_31), [data.provinces_31]);

  const sortMeta = SORTS.find((s) => s.key === sortKey)!;

  const filtered = useMemo(() => {
    const base = data.provinces_31.filter((p) => {
      if (region === 'ALL') return true;
      if (region === 'KEY_DEBT') return p.is_key_debt_province;
      return p.region === region;
    });
    return [...base].sort((a, b) => b[sortKey] - a[sortKey]);
  }, [data.provinces_31, region, sortKey]);

  const toggleWatch = (code: string, name: string) => {
    const has = settings.watchedProvinces.includes(code);
    const next = has ? settings.watchedProvinces.filter((c) => c !== code) : [...settings.watchedProvinces, code];
    update({ watchedProvinces: next });
    toast(has ? `已取消关注 ${name}` : `已加入关注省：${name}`);
  };

  const togglePk = (code: string) => {
    setPkCodes((prev) => {
      if (prev.includes(code)) return prev.filter((c) => c !== code);
      if (prev.length >= 2) return [prev[1], code];
      return [...prev, code];
    });
  };

  const pkA = pkVsAvg ?? data.provinces_31.find((p) => p.code === pkCodes[0]) ?? null;
  const pkB: RadarTarget | null = pkVsAvg ? nationalAvg : data.provinces_31.find((p) => p.code === pkCodes[1]) ?? null;

  return (
    <div className="space-y-3 pb-6 pt-3">
      {/* 区域筛选条 + PK 切换 */}
      <div className="flex items-center gap-2">
        <div className="scroll-area flex min-w-0 flex-1 gap-1.5 overflow-x-auto py-0.5">
          {REGIONS.map((r) => {
            const on = r.key === region;
            return (
              <button
                key={r.key}
                type="button"
                id={`reg-${r.key}`}
                onClick={() => setRegion(r.key)}
                className={`pressable shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  on ? 'bg-navy text-white dark:bg-accent dark:text-[#06101c]' : 'bg-surface text-ink-2 ring-1 ring-line/80'
                }`}
              >
                {r.label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          id="btn-pk-mode"
          onClick={() => {
            setPkMode((v) => !v);
            setPkVsAvg(null);
          }}
          className={`pressable flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
            pkMode ? 'bg-warn text-white' : 'bg-sunken text-ink'
          }`}
        >
          <IconCompare size={14} />
          {pkMode ? '退出 PK' : '双省 PK'}
        </button>
      </div>

      {/* 排序指标条 */}
      <div className="scroll-area flex gap-1.5 overflow-x-auto pb-0.5">
        {SORTS.map((s) => {
          const on = s.key === sortKey;
          return (
            <button
              key={s.key}
              type="button"
              id={`sort-${s.key}`}
              onClick={() => setSortKey(s.key)}
              className={`pressable shrink-0 whitespace-nowrap rounded-md px-2.5 py-1 text-2xs font-medium transition-colors ${
                on ? 'bg-accent/15 text-accent ring-1 ring-accent/35' : 'bg-sunken text-ink-2'
              }`}
            >
              按{s.label}
            </button>
          );
        })}
      </div>

      {/* PK 模式操作栏 */}
      {pkMode && (
        <section className="card flex items-center justify-between gap-2 border-warn/40 bg-warn/5 px-3.5 py-2.5 animate-fade-up">
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold">
              已选对比：{pkCodes.map((c) => data.provinces_31.find((p) => p.code === c)?.name).filter(Boolean).join(' vs ') || '请勾选 2 个省份'}
            </p>
            <p className="truncate text-2xs text-ink-3">勾选任意两省，生成五维雷达与指标对照</p>
          </div>
          <button
            type="button"
            id="btn-start-pk"
            disabled={pkCodes.length !== 2}
            onClick={() => {
              setPkVsAvg(null);
              setPkOpen(true);
            }}
            className="btn-primary shrink-0 px-3 py-1.5 text-xs"
          >
            开始 PK
          </button>
        </section>
      )}

      {/* 31 省排行列表 */}
      <section className="card divide-y hairline overflow-hidden">
        {filtered.map((p, idx) => {
          const val = p[sortKey];
          const barPct = sortKey === 'general_rev_yoy' ? Math.max(4, Math.min(100, ((val + 4) / 14) * 100)) : Math.max(4, Math.min(100, (val / sortMeta.max) * 100));
          const watched = settings.watchedProvinces.includes(p.code);
          const picked = pkMode && pkCodes.includes(p.code);
          const barColor =
            sortKey === 'land_dependency_ratio'
              ? val >= 25
                ? 'bg-warn'
                : 'bg-accent'
              : sortKey === 'general_rev_yoy'
                ? val >= 0
                  ? 'bg-up'
                  : 'bg-down'
                : 'bg-accent';

          return (
            <div
              key={p.code}
              className={`flex items-center gap-2 px-3 py-2.5 transition-colors ${picked ? 'bg-warn/10' : ''}`}
            >
              <button
                type="button"
                id={`prov-row-${p.code}`}
                onClick={() => (pkMode ? togglePk(p.code) : setActiveProv(p))}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
              >
                {pkMode ? (
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border text-[11px] font-bold ${
                      picked ? 'border-warn bg-warn text-white' : 'border-line bg-sunken text-transparent'
                    }`}
                  >
                    ✓
                  </span>
                ) : (
                  <span className={`num w-5 shrink-0 text-center text-xs font-semibold ${idx < 3 ? 'text-warn' : 'text-ink-3'}`}>{idx + 1}</span>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[13.5px] font-semibold">{p.name}</span>
                    <span className="shrink-0 text-2xs text-ink-3">{p.region}</span>
                    {p.is_key_debt_province && <span className="chip-warn shrink-0">化债</span>}
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-sunken">
                    <div className={`h-full rounded-full ${barColor}`} style={{ width: `${barPct}%` }} />
                  </div>
                  <p className="num mt-1 truncate text-2xs text-ink-3">
                    收入 {fmt.amt(p.general_rev_ytd)}亿 · {sortKey === 'tax_ratio' ? `土地 ${p.land_dependency_ratio.toFixed(1)}%` : `税比 ${p.tax_ratio.toFixed(1)}%`}
                  </p>
                </div>

                <div className="w-[62px] shrink-0 text-right">
                  <p className={`num truncate text-[15px] font-semibold ${sortKey === 'general_rev_yoy' ? toneClass(val) : ''}`}>
                    {sortKey === 'general_rev_yoy' ? fmtSigned(val) : `${val.toFixed(1)}%`}
                  </p>
                  <p className="truncate text-2xs text-ink-3">{sortMeta.label}</p>
                </div>
              </button>

              {!pkMode && (
                <button
                  type="button"
                  aria-label={watched ? `取消关注 ${p.name}` : `关注 ${p.name}`}
                  onClick={() => toggleWatch(p.code, p.name)}
                  className={`pressable shrink-0 rounded-full p-1.5 ${watched ? 'text-warn' : 'text-ink-3/60 hover:text-ink-2'}`}
                >
                  <IconStar size={16} filled={watched} />
                </button>
              )}
            </div>
          );
        })}
      </section>

      <p className="px-1 text-center text-2xs text-ink-3">点击省份查看 12 个月收支趋势与化债结构 · 省级数据支持 CSV 校对覆盖</p>

      {/* 单省详情全屏页 */}
      <DetailPage
        open={activeProv !== null}
        onClose={() => setActiveProv(null)}
        title={activeProv ? `${activeProv.name} · 财政体检` : ''}
        sub={activeProv ? `${activeProv.region}${activeProv.is_key_debt_province ? ' · 重点化债观察省份' : ''} · ${data.meta.latest_period}` : undefined}
      >
        {activeProv && (
          <>
            <StatGrid
              items={[
                { label: '财政自给率', value: `${activeProv.self_sufficiency_rate.toFixed(1)}%` },
                { label: '税收含金量', value: `${activeProv.tax_ratio.toFixed(1)}%` },
                { label: '土地依赖度', value: `${activeProv.land_dependency_ratio.toFixed(1)}%`, tone: activeProv.land_dependency_ratio >= 25 ? 'text-warn' : '' },
              ]}
            />

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                className="btn-ghost py-2.5 text-xs"
                onClick={() => toggleWatch(activeProv.code, activeProv.name)}
              >
                <IconStar size={15} filled={settings.watchedProvinces.includes(activeProv.code)} className={settings.watchedProvinces.includes(activeProv.code) ? 'text-warn' : ''} />
                {settings.watchedProvinces.includes(activeProv.code) ? '已关注' : '加入关注省'}
              </button>
              <button
                type="button"
                className="btn-primary py-2.5 text-xs"
                onClick={() => {
                  const target = activeProv;
                  setActiveProv(null);
                  setPkVsAvg(target);
                  setPkOpen(true);
                }}
              >
                <IconCompare size={15} />
                对比全国均值
              </button>
            </div>

            <section className="card px-3 pb-2 pt-3">
              <div className="mb-1 px-1">
                <h3 className="text-[13px] font-semibold">近 12 个月一般预算收支同比</h3>
                <p className="text-2xs text-ink-3">实线 = 收入同比；虚线 = 支出同比（%）</p>
              </div>
              <EChart option={provinceTrend12mOption(activeProv, palette)} height={220} themeKey={`${themeKey}-${activeProv.code}`} ariaLabel={`${activeProv.name}近12个月收支同比`} />
            </section>

            <KVList
              rows={[
                { k: '一般公共预算收入', hint: `同比 ${fmtSigned(activeProv.general_rev_yoy)}`, v: `${fmt.amt(activeProv.general_rev_ytd)} 亿` },
                { k: '一般公共预算支出', hint: `同比 ${fmtSigned(activeProv.general_exp_yoy)}`, v: `${fmt.amt(activeProv.general_exp_ytd)} 亿` },
                { k: '非税收入占比', hint: '100% − 税收占比', v: `${(100 - activeProv.tax_ratio).toFixed(1)}%`, tone: 100 - activeProv.tax_ratio > 30 ? 'text-warn' : '' },
                ...(activeProv.land_sales_ytd !== undefined ? [{ k: '卖地收入累计', v: `${fmt.amt(activeProv.land_sales_ytd)} 亿` }] : []),
                { k: '新增专项债发行', hint: `额度 ${fmt.amt(activeProv.special_bond_quota)} 亿`, v: `${fmt.amt(activeProv.special_bond_issued)} 亿 (${activeProv.special_bond_progress.toFixed(1)}%)` },
                { k: '再融资 / 化债置换债', v: `${fmt.amt(activeProv.refinancing_bond_issued)} 亿` },
              ]}
            />

            <Explain title="数据来源">
              <p>当前省份数据来源：{activeProv.source === 'live' ? '省级实盘' : activeProv.source === 'override' ? 'CSV 人工校对覆盖' : '区域财政基线模型（可在 data/provincial_overrides.csv 填入省厅月报覆盖）'}。</p>
            </Explain>
          </>
        )}
      </DetailPage>

      {/* 双省 PK 对比全屏页 */}
      <DetailPage
        open={pkOpen && !!pkA && !!pkB}
        onClose={() => {
          setPkOpen(false);
          setPkVsAvg(null);
        }}
        title={pkA && pkB ? `${pkA.name} vs ${pkB.name}` : '双省 PK 对比'}
        sub="五维财政质量雷达 · 核心指标并排对照"
      >
        {pkA && pkB && (
          <>
            <section className="card px-3 pb-2 pt-3">
              <EChart option={provinceRadarOption(pkA, pkB, palette)} height={260} themeKey={`${themeKey}-pk-${pkA.name}-${pkB.name}`} ariaLabel="双省五维财政雷达图" />
              <p className="px-1 text-center text-2xs text-ink-3">「低土地依赖」分值越高代表对卖地收入依赖越低、结构越稳健</p>
            </section>

            <section className="card overflow-hidden">
              <table className="num w-full border-separate border-spacing-0 text-xs">
                <thead>
                  <tr className="bg-sunken/70 text-2xs text-ink-3">
                    <th className="border-b hairline px-3 py-2 text-left font-medium">核心指标</th>
                    <th className="border-b hairline px-3 py-2 text-right font-semibold text-accent">{pkA.name}</th>
                    <th className="border-b hairline px-3 py-2 text-right font-semibold text-warn">{pkB.name}</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    { k: '财政自给率', a: `${pkA.self_sufficiency_rate.toFixed(1)}%`, b: `${pkB.self_sufficiency_rate.toFixed(1)}%` },
                    { k: '税收含金量', a: `${pkA.tax_ratio.toFixed(1)}%`, b: `${pkB.tax_ratio.toFixed(1)}%` },
                    { k: '收入同比增速', a: fmtSigned(pkA.general_rev_yoy), b: fmtSigned(pkB.general_rev_yoy) },
                    { k: '土地财政依赖度', a: `${pkA.land_dependency_ratio.toFixed(1)}%`, b: `${pkB.land_dependency_ratio.toFixed(1)}%` },
                    { k: '专项债发行进度', a: `${pkA.special_bond_progress.toFixed(1)}%`, b: `${pkB.special_bond_progress.toFixed(1)}%` },
                  ].map((r, i, arr) => {
                    const sep = i < arr.length - 1 ? 'border-b hairline' : '';
                    return (
                      <tr key={r.k}>
                        <td className={`px-3 py-2.5 text-ink-2 ${sep}`}>{r.k}</td>
                        <td className={`px-3 py-2.5 text-right font-semibold ${sep}`}>{r.a}</td>
                        <td className={`px-3 py-2.5 text-right font-semibold ${sep}`}>{r.b}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>

            {'general_rev_ytd' in pkA && 'general_rev_ytd' in pkB && (
              <section className="card overflow-hidden">
                <table className="num w-full border-separate border-spacing-0 text-xs">
                  <thead>
                    <tr className="bg-sunken/70 text-2xs text-ink-3">
                      <th className="border-b hairline px-3 py-2 text-left font-medium">体量与化债（亿元）</th>
                      <th className="border-b hairline px-3 py-2 text-right font-semibold text-accent">{pkA.name}</th>
                      <th className="border-b hairline px-3 py-2 text-right font-semibold text-warn">{pkB.name}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      { k: '一般预算收入', a: fmt.amt((pkA as ProvinceFiscal).general_rev_ytd), b: fmt.amt((pkB as ProvinceFiscal).general_rev_ytd) },
                      { k: '一般预算支出', a: fmt.amt((pkA as ProvinceFiscal).general_exp_ytd), b: fmt.amt((pkB as ProvinceFiscal).general_exp_ytd) },
                      { k: '新增专项债已发', a: fmt.amt((pkA as ProvinceFiscal).special_bond_issued), b: fmt.amt((pkB as ProvinceFiscal).special_bond_issued) },
                      { k: '再融资 / 化债债', a: fmt.amt((pkA as ProvinceFiscal).refinancing_bond_issued), b: fmt.amt((pkB as ProvinceFiscal).refinancing_bond_issued) },
                    ].map((r, i, arr) => {
                      const sep = i < arr.length - 1 ? 'border-b hairline' : '';
                      return (
                        <tr key={r.k}>
                          <td className={`px-3 py-2.5 text-ink-2 ${sep}`}>{r.k}</td>
                          <td className={`px-3 py-2.5 text-right font-semibold ${sep}`}>{r.a}</td>
                          <td className={`px-3 py-2.5 text-right font-semibold ${sep}`}>{r.b}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </section>
            )}
          </>
        )}
      </DetailPage>
    </div>
  );
}
