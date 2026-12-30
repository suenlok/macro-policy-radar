import { clamp, fmt } from '../lib/format';

/**
 * 资金面松紧温度计：0（极松）→ 100（极紧）
 * 渐变：绿 → 中性灰蓝 → 琥珀 → 红
 */
export function Thermometer({
  percentile,
  spreadBp,
  minBp,
  maxBp,
  compact = false,
}: {
  percentile: number;
  spreadBp: number;
  minBp: number;
  maxBp: number;
  compact?: boolean;
}) {
  const p = clamp(percentile, 0, 100);
  const zone = p >= 80 ? '偏紧区间' : p >= 60 ? '中性偏紧' : p > 40 ? '中性区间' : p > 20 ? '中性偏松' : '宽松区间';
  return (
    <div>
      {!compact && (
        <div className="mb-2.5 flex items-baseline justify-between">
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xs text-ink-3">近 60 日第</span>
            <span className="num text-[26px] font-semibold leading-none tracking-tight">{fmt.pct(p)}</span>
            <span className="text-xs text-ink-3">% 分位</span>
          </div>
          <span className="text-xs font-medium text-ink-2">{zone}</span>
        </div>
      )}
      <div className="relative h-2.5 rounded-full" style={{ background: 'linear-gradient(90deg, rgb(var(--c-down)) 0%, rgb(var(--c-down) / .55) 22%, rgb(var(--c-ink-3) / .45) 50%, rgb(var(--c-warn)) 76%, rgb(var(--c-up)) 100%)' }}>
        {[25, 50, 75].map((t) => (
          <span key={t} className="absolute top-0 h-full w-px bg-surface/80" style={{ left: `${t}%` }} />
        ))}
        <span
          className="absolute top-1/2 h-[18px] w-[18px] -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-surface bg-ink shadow-lift transition-[left] duration-700 ease-out"
          style={{ left: `clamp(9px, ${p}%, calc(100% - 9px))` }}
          aria-label={`当前分位 ${fmt.pct(p)}%`}
        />
      </div>
      <div className="num mt-1.5 flex items-center justify-between gap-1 text-2xs text-ink-3">
        <span className="whitespace-nowrap">松 {fmt.bp(minBp)}</span>
        <span className="truncate font-medium text-ink-2">当前 {fmt.bp(spreadBp)}BP</span>
        <span className="whitespace-nowrap">{fmt.bp(maxBp)} 紧</span>
      </div>
    </div>
  );
}
