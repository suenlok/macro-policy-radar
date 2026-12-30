import { useMemo, useState } from 'react';
import type { LiquiditySnapshot, MaturityDay } from '../types/liquidity';
import { EChart } from '../components/EChart';
import { Segmented, SectionTitle, Sheet } from '../components/ui';
import { maturityWallOption } from '../charts/options';
import { readPalette } from '../charts/palette';
import { TOOL_LABEL, fmt } from '../lib/format';
import { useSettings } from '../hooks/useSettings';

type Range = '7' | '30';

export function MaturityWallPage({ data }: { data: LiquiditySnapshot }) {
  const { isDark, settings } = useSettings();
  const [range, setRange] = useState<Range>('7');
  const [selected, setSelected] = useState<number | null>(null);
  const wallAll = data.maturity_wall_30d;
  const wall = range === '7' ? wallAll.slice(0, 7) : wallAll;
  const themeKey = `${isDark}-${settings.colors}`;
  const palette = useMemo(() => readPalette(), [themeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const option = useMemo(() => maturityWallOption(wall, palette, selected), [wall, palette, selected]);

  const total7 = wallAll.slice(0, 7).reduce((a, w) => a + w.total_due, 0);
  const total30 = wallAll.reduce((a, w) => a + w.total_due, 0);
  const peak = wallAll.reduce<MaturityDay | null>((m, w) => (!m || w.total_due > m.total_due ? w : m), null);
  const maxDue = Math.max(1, ...wall.map((w) => w.total_due));
  const sel = selected !== null ? wall[selected] : null;
  const hasEstimate = wallAll.some((w) => w.items?.some((i) => (i as { source?: string }).source === 'seed'));

  return (
    <div className="pb-6 pt-3">
      <div className="grid grid-cols-3 gap-2.5 animate-fade-up">
        <Stat label="近 7 交易日" value={fmt.amt(total7)} unit="亿" />
        <Stat label="未来 30 天" value={fmt.amt(total30)} unit="亿" />
        <Stat label="单日峰值" value={peak ? fmt.amt(peak.total_due) : '—'} unit={peak ? fmt.mdSlash(peak.date) : ''} />
      </div>

      <section className="card mt-3 px-3 pb-2 pt-3 animate-fade-up">
        <div className="mb-1 flex items-center justify-between gap-2 px-1">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[13px] font-semibold">滚动到期压力墙</h2>
            <p className="truncate text-2xs text-ink-3">点击柱子查看当日明细</p>
          </div>
          <Segmented
            id="wall-range"
            value={range}
            onChange={(v) => {
              setRange(v);
              setSelected(null);
            }}
            options={[
              { value: '7', label: '7 天' },
              { value: '30', label: '30 天' },
            ]}
          />
        </div>
        <EChart option={option} height={range === '7' ? 260 : 280} themeKey={themeKey} onClick={(p) => setSelected(p.dataIndex)} ariaLabel="未来到期压力堆叠柱状图" />
        <div className="flex flex-wrap gap-x-3 gap-y-1 px-1 pb-1 text-2xs text-ink-3">
          <span>
            <i className="mr-1 inline-block rounded-sm bg-warn px-1 text-[9px] font-semibold not-italic text-white">税期</i>纳税申报截止前后
          </span>
          <span>月末 / 季末 / 年末：跨期资金需求抬升</span>
          {hasEstimate && <span className="text-warn">MLF / 买断式含估算项</span>}
        </div>
      </section>

      <SectionTitle title="逐日明细" sub="逆回购到期依据人民银行公告逐笔滚动推算；节假日到期顺延至下一交易日" />
      <section className="card divide-y hairline overflow-hidden">
        {wall.map((w, i) => (
          <button
            key={w.date}
            type="button"
            id={`wall-row-${w.date}`}
            onClick={() => setSelected(i)}
            className={`pressable flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors ${selected === i ? 'bg-sunken' : ''}`}
          >
            <div className="w-[48px] shrink-0">
              <p className="num text-[13px] font-semibold">{fmt.mdSlash(w.date)}</p>
              <p className="text-2xs text-ink-3">{w.weekday}</p>
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex h-1.5 overflow-hidden rounded-full bg-sunken">
                <span className="h-full bg-accent" style={{ width: `${(w.reverse_repo_due / maxDue) * 100}%` }} />
                <span className="h-full bg-warn" style={{ width: `${(w.mlf_due / maxDue) * 100}%` }} />
                <span className="h-full bg-ink-3/70" style={{ width: `${((w.outright_due ?? 0) / maxDue) * 100}%` }} />
              </div>
              <div className="mt-1 flex flex-wrap gap-1">
                {(w.tags ?? []).map((t) => (
                  <span key={t} className={t.includes('税') ? 'chip-warn' : t === '缴准' || t === '节前' ? 'chip-flat' : 'chip-up'}>
                    {t}
                  </span>
                ))}
              </div>
            </div>
            <div className="w-[68px] shrink-0 text-right">
              <p className={`num truncate text-[14px] font-semibold ${w.total_due === 0 ? 'text-ink-3' : ''}`}>{fmt.amt(w.total_due)}</p>
              <p className="text-2xs text-ink-3">{w.items?.length ?? 0} 笔</p>
            </div>
          </button>
        ))}
      </section>

      <Sheet open={!!sel} onClose={() => setSelected(null)} title={sel ? `${fmt.cnDate(sel.date)} ${sel.weekday}` : ''}>
        {sel && <DayDetail day={sel} wall={wallAll} index={selected!} />}
      </Sheet>
    </div>
  );
}

function DayDetail({ day, wall, index }: { day: MaturityDay; wall: MaturityDay[]; index: number }) {
  const next5 = wall.slice(index, index + 5);
  const cum5 = next5.reduce((a, w) => a + w.total_due, 0);
  const items = day.items ?? [];
  return (
    <div className="space-y-4">
      {(day.tags?.length ?? 0) > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {day.tags!.map((t) => (
            <span key={t} className={t.includes('税') ? 'chip-warn' : t === '缴准' || t === '节前' ? 'chip-flat' : 'chip-up'}>
              {t}
            </span>
          ))}
        </div>
      )}
      <div className="grid grid-cols-3 gap-2">
        <Stat label="当日到期" value={fmt.amt(day.total_due)} unit="亿" />
        <Stat label="到期笔数" value={String(items.length)} unit="笔" />
        <Stat label="5 日累计" value={fmt.amt(cum5)} unit="亿" />
      </div>
      <div>
        <p className="eyebrow mb-2">到期明细</p>
        {items.length === 0 ? (
          <p className="rounded-xl bg-sunken px-3 py-4 text-center text-xs text-ink-3">当日无已知到期操作</p>
        ) : (
          <div className="divide-y hairline rounded-xl bg-sunken/60">
            {items.map((it, i) => (
              <div key={i} className="flex items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold">
                    {it.term} {TOOL_LABEL[it.tool] ?? it.tool}
                    {(it as { source?: string }).source === 'seed' && <span className="chip-warn ml-1.5">估算</span>}
                  </p>
                  <p className="num text-2xs text-ink-3">
                    {it.op_date} 操作 · 利率 {it.rate ? `${it.rate.toFixed(2)}%` : '—'}
                  </p>
                </div>
                <p className="num shrink-0 text-[15px] font-semibold">{fmt.amt(it.amount)}</p>
              </div>
            ))}
          </div>
        )}
      </div>
      <div>
        <p className="eyebrow mb-2">未来 5 日到期分布</p>
        <div className="flex items-end gap-2">
          {next5.map((w) => {
            const max = Math.max(1, ...next5.map((x) => x.total_due));
            return (
              <div key={w.date} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                <span className="num max-w-full truncate text-2xs text-ink-2">{w.total_due >= 10000 ? `${(w.total_due / 10000).toFixed(1)}万` : fmt.amt(w.total_due)}</span>
                <div className="flex h-16 w-full items-end overflow-hidden rounded-md bg-sunken">
                  <span className={`w-full rounded-md ${w.date === day.date ? 'bg-navy dark:bg-accent' : 'bg-ink-3/50'}`} style={{ height: `${Math.max(4, (w.total_due / max) * 100)}%` }} />
                </div>
                <span className="num whitespace-nowrap text-2xs text-ink-3">{fmt.mdSlash(w.date)}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <div className="card min-w-0 overflow-hidden px-2.5 py-2">
      <p className="truncate text-2xs text-ink-3">{label}</p>
      <p className="mt-0.5 flex items-baseline gap-0.5">
        <span className="num truncate text-[15px] font-semibold tracking-tight sm:text-[17px]">{value}</span>
        <span className="num shrink-0 whitespace-nowrap text-2xs text-ink-3">{unit}</span>
      </p>
    </div>
  );
}
