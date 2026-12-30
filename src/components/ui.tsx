import { useEffect, useState, type ReactNode } from 'react';
import { IconX } from './Icons';

export function SectionTitle({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <div className="mb-2 mt-5 flex items-end justify-between px-1">
      <div>
        <h2 className="text-[13px] font-semibold tracking-wide text-ink">{title}</h2>
        {sub && <p className="mt-0.5 text-2xs text-ink-3">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  id,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  id?: string;
}) {
  return (
    <div className="seg" role="group" id={id}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)} id={id ? `${id}-${o.value}` : undefined}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** 纯 SVG 迷你走势：比 canvas 更清晰，也能被 html-to-image 完整导出 */
export function Sparkline({
  values,
  className = 'text-accent',
  height = 28,
  baseline,
}: {
  values: number[];
  className?: string;
  height?: number;
  baseline?: number;
}) {
  if (values.length < 2) return null;
  const w = 100;
  const min = Math.min(...values, baseline ?? Infinity);
  const max = Math.max(...values, baseline ?? -Infinity);
  const span = max - min || 1;
  const y = (v: number) => height - 2 - ((v - min) / span) * (height - 4);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${y(v).toFixed(2)}`);
  const area = `M0,${height} L${pts.join(' L')} L${w},${height} Z`;
  return (
    <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" className={`block w-full ${className}`} style={{ height }} aria-hidden>
      <path d={area} fill="currentColor" opacity={0.08} />
      {baseline !== undefined && (
        <line x1="0" x2={w} y1={y(baseline)} y2={y(baseline)} stroke="currentColor" strokeOpacity={0.35} strokeDasharray="2 2" vectorEffect="non-scaling-stroke" />
      )}
      <polyline points={pts.join(' ')} fill="none" stroke="currentColor" strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      <circle cx={w} cy={y(values[values.length - 1])} r={1.8} fill="currentColor" />
    </svg>
  );
}

/** 底部弹出面板 */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true">
      <button type="button" aria-label="关闭" className="absolute inset-0 animate-fade-in bg-[#06101c]/45 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative w-full max-w-[480px] animate-sheet-in rounded-t-[20px] bg-surface pb-safe shadow-lift">
        <div className="mx-auto mt-2 h-1 w-9 rounded-full bg-line" />
        <div className="flex items-center justify-between px-5 pb-1 pt-3">
          <div className="text-[15px] font-semibold">{title}</div>
          <button type="button" onClick={onClose} className="pressable -mr-2 rounded-full p-2 text-ink-3" aria-label="关闭" id="sheet-close">
            <IconX size={18} />
          </button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-5 pb-5 scroll-area">{children}</div>
      </div>
    </div>
  );
}

/** 轻提示 */
let pushToast: ((msg: string) => void) | null = null;
export function toast(msg: string): void {
  pushToast?.(msg);
}
export function ToastHost() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let t: number | undefined;
    pushToast = (m) => {
      setMsg(m);
      window.clearTimeout(t);
      t = window.setTimeout(() => setMsg(null), 2600);
    };
    return () => {
      pushToast = null;
      window.clearTimeout(t);
    };
  }, []);
  if (!msg) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 z-[60] flex justify-center px-6" style={{ bottom: 'calc(var(--tabbar-h) + var(--safe-bottom) + 16px)' }}>
      <div className="animate-fade-up rounded-xl bg-navy px-4 py-2.5 text-center text-xs font-medium text-white shadow-lift dark:bg-[#e6edf7] dark:text-[#0f2942]">{msg}</div>
    </div>
  );
}

export function Toggle({ checked, onChange, id, label }: { checked: boolean; onChange: (v: boolean) => void; id: string; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      id={id}
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-[26px] w-[44px] shrink-0 rounded-full transition-colors duration-200 ${checked ? 'bg-navy dark:bg-accent' : 'bg-line'}`}
    >
      <span className={`absolute left-0 top-[3px] h-5 w-5 rounded-full bg-white shadow transition-transform duration-200 ${checked ? 'translate-x-[21px]' : 'translate-x-[3px]'}`} />
    </button>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-sunken ${className}`} />;
}
