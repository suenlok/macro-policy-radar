import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useBackHandler } from '../lib/backStack';
import { IconChevron } from './Icons';

/**
 * 全屏二级详情页：首页只放摘要，完整数据 / 说明放这里。
 * 右侧滑入，顶部返回；支持 Android 返回键与 Esc。
 */
export function DetailPage({
  open,
  onClose,
  title,
  sub,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  sub?: string;
  children: ReactNode;
}) {
  useBackHandler(open, onClose);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-40 flex justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-[#06101c]/35 animate-fade-in" aria-hidden />
      <div className="relative flex h-full w-full max-w-[480px] flex-col bg-bg shadow-lift animate-slide-in" style={{ isolation: 'isolate' }}>
        <header className="shrink-0 border-b hairline bg-bg pt-safe">
          <div className="flex min-h-[var(--topbar-h)] items-center gap-1 px-2 py-1.5">
            <button type="button" id="detail-back" aria-label="返回" onClick={onClose} className="pressable shrink-0 rounded-full p-2 text-ink-2 hover:bg-sunken">
              <IconChevron size={22} style={{ transform: 'rotate(180deg)' }} />
            </button>
            <div className="min-w-0 flex-1 pr-3">
              <h2 className="truncate text-[15px] font-semibold leading-snug">{title}</h2>
              {sub && <p className="truncate text-2xs leading-snug text-ink-3">{sub}</p>}
            </div>
          </div>
        </header>
        <div className="scroll-area flex-1 overflow-y-auto overscroll-contain bg-bg px-4 pb-safe">
          <div className="space-y-3 pb-8 pt-3">{children}</div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** 详情页里的键值行列表：标签可换行，数值不换行 */
export function KVList({ rows }: { rows: { k: string; hint?: string; v: ReactNode; tone?: string }[] }) {
  return (
    <section className="card divide-y hairline overflow-hidden">
      {rows.map((r) => (
        <div key={r.k} className="flex items-center gap-3 px-4 py-2.5">
          <div className="min-w-0 flex-1">
            <p className="text-[13px]">{r.k}</p>
            {r.hint && <p className="mt-0.5 text-2xs leading-snug text-ink-3">{r.hint}</p>}
          </div>
          <div className={`num shrink-0 text-right text-[14px] font-semibold ${r.tone ?? ''}`}>{r.v}</div>
        </div>
      ))}
    </section>
  );
}

/** 三列统计格：标签单行截断，数值自适应 */
export function StatGrid({ items }: { items: { label: string; value: string; tone?: string }[] }) {
  return (
    <section className="card grid grid-cols-3 divide-x hairline py-2.5">
      {items.map((s) => (
        <div key={s.label} className="min-w-0 px-3">
          <p className="truncate text-2xs text-ink-3">{s.label}</p>
          <p className={`num mt-0.5 truncate text-[14px] font-semibold ${s.tone ?? ''}`}>{s.value}</p>
        </div>
      ))}
    </section>
  );
}

/** 说明文字卡片 */
export function Explain({ title = '怎么看', children }: { title?: string; children: ReactNode }) {
  return (
    <section className="card card-pad text-xs leading-relaxed text-ink-2">
      <p className="eyebrow mb-1.5">{title}</p>
      <div className="space-y-1.5">{children}</div>
    </section>
  );
}
