import { useMemo, useState } from 'react';
import type { FiscalSnapshot, LocalDebtMonthDue } from '../../types/fiscal';
import { EChart } from '../../components/EChart';
import { SectionTitle, Segmented, Sheet } from '../../components/ui';
import { localDebtWallOption } from '../../charts/fiscalOptions';
import { readPalette } from '../../charts/palette';
import { fmt } from '../../lib/format';
import { useSettings } from '../../hooks/useSettings';

type RankMode = 'progress' | 'refi';

function ProgressCard({ title, pct, sub, barClass }: { title: string; pct: number; sub: string; barClass: string }) {
  return (
    <div className="card min-w-0 overflow-hidden px-3 py-2.5">
      <p className="truncate text-2xs text-ink-3">{title}</p>
      <div className="mt-1 flex items-baseline gap-0.5">
        <span className="num text-[22px] font-semibold leading-tight tracking-tight">{pct.toFixed(1)}</span>
        <span className="text-2xs text-ink-3">%</span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-sunken">
        <div className={`h-full rounded-full ${barClass}`} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
      <p className="num mt-1.5 truncate text-2xs text-ink-3">{sub}</p>
    </div>
  );
}

export function LocalDebtPage({ data }: { data: FiscalSnapshot }) {
  const { isDark, settings } = useSettings();
  const [selected, setSelected] = useState<number | null>(null);
  const [rankMode, setRankMode] = useState<RankMode>('progress');

  const themeKey = `fiscal-${isDark}-${settings.colors}`;
  const palette = useMemo(() => readPalette(), [themeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const dw = data.local_debt_wall;
  const wall = dw.maturity_next_12m;
  const option = useMemo(() => localDebtWallOption(wall, palette, selected), [wall, palette, selected]);

  const total12m = wall.reduce((a, w) => a + w.total_due, 0);
  const peak = wall.reduce<LocalDebtMonthDue | null>((m, w) => (!m || w.total_due > m.total_due ? w : m), null);
  const sel = selected !== null ? wall[selected] : null;

  const ranked = useMemo(() => {
    return [...data.provinces_31].sort((a, b) =>
      rankMode === 'progress' ? b.special_bond_progress - a.special_bond_progress : b.refinancing_bond_issued - a.refinancing_bond_issued,
    );
  }, [data.provinces_31, rankMode]);

  const maxRefi = Math.max(1, ...data.provinces_31.map((p) => p.refinancing_bond_issued));

  return (
    <div className="space-y-3 pb-6 pt-3">
      {/* 顶部三大进度：2 + 1 排布防止窄屏挤压 */}
      <div className="grid grid-cols-2 gap-2.5 animate-fade-up">
        <ProgressCard
          title="新增专项债进度"
          pct={dw.new_special_bond_progress}
          sub={dw.new_special_issued_ytd && dw.new_special_quota ? `${fmt.amt(dw.new_special_issued_ytd)} / ${fmt.amt(dw.new_special_quota)}亿` : '全年新增限额'}
          barClass="bg-accent"
        />
        <ProgressCard
          title="新增一般债进度"
          pct={dw.new_general_bond_progress}
          sub={dw.new_general_issued_ytd && dw.new_general_quota ? `${fmt.amt(dw.new_general_issued_ytd)} / ${fmt.amt(dw.new_general_quota)}亿` : '全年新增限额'}
          barClass="bg-navy dark:bg-down"
        />
      </div>

      <section className="card card-pad flex items-center justify-between gap-3 animate-fade-up">
        <div className="min-w-0 flex-1">
          <p className="truncate text-2xs text-ink-3">化债置换 / 特殊再融资债累计发行</p>
          <p className="mt-0.5 truncate text-2xs text-ink-3">置换隐性债务与缓释城投到期压力</p>
        </div>
        <div className="shrink-0 text-right">
          <span className="num text-[22px] font-semibold leading-tight tracking-tight text-warn">{fmt.amt(dw.debt_swap_issued_ytd)}</span>
          <span className="ml-1 text-2xs text-ink-3">亿元</span>
        </div>
      </section>

      {/* 未来 12 个月地方债到期压力墙 */}
      <section className="card px-3 pb-2.5 pt-3 animate-fade-up">
        <div className="mb-1 flex items-center justify-between gap-2 px-1">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[13px] font-semibold">未来 12 个月到期压力墙</h2>
            <p className="truncate text-2xs text-ink-3">点击柱子查看单月一般债 / 专项债到期与接续提示</p>
          </div>
          <div className="shrink-0 text-right">
            <p className="num text-xs font-semibold">{fmt.amt(total12m)} 亿</p>
            {peak && <p className="num text-2xs text-warn">峰值 {peak.month.slice(5)}月</p>}
          </div>
        </div>
        <EChart option={option} height={245} themeKey={themeKey} onClick={(p) => setSelected(p.dataIndex)} ariaLabel="未来12个月地方债到期堆叠柱状图" />
      </section>

      {/* 各省专项债与化债额度排行 */}
      <SectionTitle
        title="各省专项债与化债进度"
        sub="31 省市按进度 / 规模降序"
        right={
          <Segmented
            id="debt-rank-seg"
            value={rankMode}
            onChange={setRankMode}
            options={[
              { value: 'progress', label: '专项债' },
              { value: 'refi', label: '再融资' },
            ]}
          />
        }
      />

      <section className="card divide-y hairline overflow-hidden">
        {ranked.map((p, idx) => {
          const pct = rankMode === 'progress' ? Math.min(100, p.special_bond_progress) : Math.min(100, (p.refinancing_bond_issued / maxRefi) * 100);
          return (
            <div key={p.code} className="flex items-center gap-2.5 px-3.5 py-2.5">
              <span className={`num w-5 shrink-0 text-center text-xs font-semibold ${idx < 3 ? 'text-warn' : 'text-ink-3'}`}>{idx + 1}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate text-[13px] font-semibold">{p.name}</span>
                    {p.is_key_debt_province && <span className="chip-warn shrink-0">化债</span>}
                  </span>
                  <span className="num shrink-0 whitespace-nowrap text-xs font-semibold">
                    {rankMode === 'progress' ? `${p.special_bond_progress.toFixed(1)}%` : `${fmt.amt(p.refinancing_bond_issued)} 亿`}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-sunken">
                  <div className={`h-full rounded-full ${rankMode === 'progress' ? 'bg-accent' : 'bg-warn'}`} style={{ width: `${Math.max(4, pct)}%` }} />
                </div>
                <p className="num mt-1 truncate text-2xs text-ink-3">
                  {rankMode === 'progress'
                    ? `已发 ${fmt.amt(p.special_bond_issued)} 亿 / 额度 ${fmt.amt(p.special_bond_quota)} 亿`
                    : `新增专项债 ${fmt.amt(p.special_bond_issued)} 亿 (${p.special_bond_progress.toFixed(1)}%)`}
                </p>
              </div>
            </div>
          );
        })}
      </section>

      {/* 单月到期详情抽屉 */}
      <Sheet open={!!sel} onClose={() => setSelected(null)} title={sel ? `${sel.month} 地方债到期明细` : ''}>
        {sel && (
          <div className="space-y-3.5">
            <div className="grid grid-cols-3 gap-2">
              <div className="card min-w-0 overflow-hidden px-2.5 py-2">
                <p className="truncate text-2xs text-ink-3">当月合计</p>
                <p className="num mt-0.5 truncate text-[15px] font-semibold">{fmt.amt(sel.total_due)}亿</p>
              </div>
              <div className="card min-w-0 overflow-hidden px-2.5 py-2">
                <p className="truncate text-2xs text-ink-3">专项债到期</p>
                <p className="num mt-0.5 truncate text-[15px] font-semibold text-accent">{fmt.amt(sel.special_due)}亿</p>
              </div>
              <div className="card min-w-0 overflow-hidden px-2.5 py-2">
                <p className="truncate text-2xs text-ink-3">一般债到期</p>
                <p className="num mt-0.5 truncate text-[15px] font-semibold text-warn">{fmt.amt(sel.general_due)}亿</p>
              </div>
            </div>
            <div className="rounded-xl bg-sunken/70 px-3.5 py-3 text-xs leading-relaxed text-ink-2">
              <p className="font-semibold text-ink">再融资接续提示</p>
              <p className="mt-1">
                {sel.peak_note || '月度到期规模处于平稳区间，通常以 80%–90% 比例发行再融资债借新还旧。'}
                专项债占比约 {((sel.special_due / Math.max(1, sel.total_due)) * 100).toFixed(0)}%，需结合同月新增专项债供给观察对银行间资金面与长债利率的扰动。
              </p>
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
}
