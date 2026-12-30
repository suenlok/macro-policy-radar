import { useEffect, useRef } from 'react';

/**
 * 统一返回栈：详情页 / 底部面板打开时登记关闭函数，
 * Android 物理返回键与 Esc 优先关闭最上层，栈空时再交给 App 处理（回首页 / 退到后台）。
 */
const stack: (() => void)[] = [];

export function popBack(): boolean {
  const fn = stack[stack.length - 1];
  if (!fn) return false;
  fn();
  return true;
}

export function useBackHandler(open: boolean, onClose: () => void): void {
  const ref = useRef(onClose);
  ref.current = onClose;
  useEffect(() => {
    if (!open) return;
    const fn = () => ref.current();
    stack.push(fn);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && stack[stack.length - 1] === fn) fn();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      const i = stack.lastIndexOf(fn);
      if (i >= 0) stack.splice(i, 1);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);
}
