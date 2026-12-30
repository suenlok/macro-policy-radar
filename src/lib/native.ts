/**
 * 原生能力封装：Web 端自动降级（下载 / Web Share / Notification API）
 */
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { LocalNotifications } from '@capacitor/local-notifications';

export const isNative = (): boolean => Capacitor.isNativePlatform();

export async function applySystemBars(dark: boolean): Promise<void> {
  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute('content', dark ? '#09101C' : '#F8FAFC');
  if (!isNative()) return;
  try {
    // Dark = 浅色图标（深色背景）；Light = 深色图标（浅色背景）
    await SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light });
  } catch {
    /* 旧版 WebView / 插件不可用时忽略 */
  }
}

function dataUrlToBase64(dataUrl: string): string {
  return dataUrl.substring(dataUrl.indexOf(',') + 1);
}

export interface SaveResult {
  ok: boolean;
  where: string;
}

/** 保存海报：Android 写入 Documents/流动性雷达/，Web 触发下载 */
export async function savePoster(dataUrl: string, fileName: string): Promise<SaveResult> {
  if (!isNative()) {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    return { ok: true, where: '浏览器下载目录' };
  }
  const data = dataUrlToBase64(dataUrl);
  try {
    const perm = await Filesystem.checkPermissions();
    if (perm.publicStorage !== 'granted') await Filesystem.requestPermissions();
    await Filesystem.writeFile({ path: `流动性雷达/${fileName}`, data, directory: Directory.Documents, recursive: true });
    return { ok: true, where: '文件管理 › Documents › 流动性雷达' };
  } catch {
    // Android 11+ 部分机型对公共目录有限制：回落到应用私有目录 + 系统分享（可选“保存到相册”）
    const res = await Filesystem.writeFile({ path: fileName, data, directory: Directory.Cache });
    await Share.share({ title: '保存早报', files: [res.uri], dialogTitle: '保存或分享早报' });
    return { ok: true, where: '系统分享面板' };
  }
}

/** 原生分享（微信 / 雪球 / 小红书 / 相册） */
export async function sharePoster(dataUrl: string, fileName: string, text: string): Promise<void> {
  if (isNative()) {
    const res = await Filesystem.writeFile({ path: fileName, data: dataUrlToBase64(dataUrl), directory: Directory.Cache });
    await Share.share({ title: '9:25 央行流动性早报', text, files: [res.uri], dialogTitle: '分享早报' });
    return;
  }
  const blob = await (await fetch(dataUrl)).blob();
  const file = new File([blob], fileName, { type: 'image/png' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    await navigator.share({ title: '9:25 央行流动性早报', text, files: [file] });
  } else {
    await savePoster(dataUrl, fileName);
  }
}

export async function ensureNotifyPermission(): Promise<boolean> {
  if (isNative()) {
    const p = await LocalNotifications.checkPermissions();
    if (p.display === 'granted') return true;
    const r = await LocalNotifications.requestPermissions();
    return r.display === 'granted';
  }
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  return (await Notification.requestPermission()) === 'granted';
}

export async function notify(id: number, title: string, body: string): Promise<void> {
  if (isNative()) {
    await LocalNotifications.schedule({
      notifications: [{ id, title, body, schedule: { at: new Date(Date.now() + 500), allowWhileIdle: true } }],
    });
    return;
  }
  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification(title, { body, icon: './favicon.svg', tag: String(id) });
  }
}

const MORNING_IDS = [9251, 9252, 9253, 9254, 9255];

/** 工作日 9:25 早报提醒（周一至周五；节假日无法在本地精确识别，按工作日推送） */
export async function scheduleMorningReminder(enable: boolean): Promise<void> {
  if (!isNative()) return;
  await LocalNotifications.cancel({ notifications: MORNING_IDS.map((id) => ({ id })) });
  if (!enable) return;
  await LocalNotifications.schedule({
    notifications: MORNING_IDS.map((id, i) => ({
      id,
      title: '9:25 央行流动性早报已就绪',
      body: '公开市场操作已公告，打开查看今日净投放与资金价格',
      schedule: { on: { weekday: i + 2, hour: 9, minute: 25 }, allowWhileIdle: true },
    })),
  });
}
