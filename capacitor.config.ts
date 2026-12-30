import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.pboc.liquidityradar',
  appName: '宏观政策雷达',
  webDir: 'dist',
  android: {
    // 允许 WebView 内部 http 调试；生产数据源均为 https
    allowMixedContent: false,
    backgroundColor: '#F8FAFC',
  },
  plugins: {
    // Capacitor 9 默认 native；这里显式使用 css，额外注入 --safe-area-inset-* 变量，
    // 兼容 Chromium < 140 的旧 Android WebView（CSS 中以 env() 兜底）。
    SystemBars: {
      insetsHandling: 'css',
      style: 'LIGHT',
      initialViewportFitValueHint: 'cover',
    },
    // 原生层发起 fetch，绕过 CORS，便于直连 飞书/企业微信/Server酱 Webhook 与自定义数据源。
    CapacitorHttp: {
      enabled: true,
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_radar',
      iconColor: '#0F2942',
    },
  },
};

export default config;
