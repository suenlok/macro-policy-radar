import type { LiquiditySnapshot } from '../types/liquidity';
import type { AlertRule, Settings, WebhookKind } from './storage';
import { RULE_META } from './storage';
import { fmt, sumDue } from './format';
import { notify } from './native';

export interface AlertHit {
  rule: AlertRule['id'];
  title: string;
  value: number;
  threshold: number;
  message: string;
}

export function evaluateRules(s: LiquiditySnapshot, rules: AlertRule[]): AlertHit[] {
  const hits: AlertHit[] = [];
  const om = s.daily_omo;
  const mm = s.money_market;
  for (const r of rules) {
    if (!r.enabled) continue;
    const meta = RULE_META[r.id];
    let value = 0;
    let hit = false;
    switch (r.id) {
      case 'net_drain':
        value = -om.net_injection;
        hit = value > r.threshold;
        break;
      case 'dr_omo':
        value = mm.dr007_minus_omo_bp;
        hit = value > r.threshold;
        break;
      case 'layer':
        value = mm.r007_minus_dr007_bp;
        hit = value > r.threshold;
        break;
      case 'gc001':
        value = mm.gc001_close;
        hit = value > r.threshold;
        break;
      case 'wall5':
        value = sumDue(s.maturity_wall_30d, 5);
        hit = value > r.threshold;
        break;
    }
    if (hit) {
      const v = meta.unit === '亿元' ? fmt.amt(value) : value.toFixed(meta.unit === '%' ? 3 : 1);
      hits.push({
        rule: r.id,
        title: meta.title,
        value,
        threshold: r.threshold,
        message: `${meta.title} ${r.threshold}${meta.unit}：当前 ${v}${meta.unit}`,
      });
    }
  }
  return hits;
}

const FIRED_KEY = 'radar.alerts.fired.v1';

function firedSet(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(FIRED_KEY) || '{}');
  } catch {
    return {};
  }
}

/** 同一交易日同一规则只提醒一次 */
export async function dispatchAlerts(s: LiquiditySnapshot, settings: Settings): Promise<AlertHit[]> {
  const hits = evaluateRules(s, settings.rules);
  if (!hits.length) return hits;
  const fired = firedSet();
  const fresh = hits.filter((h) => !fired[`${s.meta.trading_date}|${h.rule}`]);
  if (!fresh.length) return hits;
  if (settings.localNotify) {
    await Promise.all(
      fresh.map((h, i) => notify(1000 + i + Object.keys(RULE_META).indexOf(h.rule) * 10, '流动性雷达 · 红线预警', h.message).catch(() => undefined)),
    );
  }
  if (settings.webhookUrl) {
    await sendWebhook(settings.webhookUrl, settings.webhookKind, buildAlertText(s, fresh)).catch(() => undefined);
  }
  const now = Date.now();
  fresh.forEach((h) => (fired[`${s.meta.trading_date}|${h.rule}`] = now));
  // 仅保留近 30 条
  const trimmed = Object.fromEntries(Object.entries(fired).sort((a, b) => b[1] - a[1]).slice(0, 30));
  localStorage.setItem(FIRED_KEY, JSON.stringify(trimmed));
  return hits;
}

export function buildAlertText(s: LiquiditySnapshot, hits: AlertHit[]): string {
  const om = s.daily_omo;
  const mm = s.money_market;
  return [
    `【流动性雷达】${s.meta.trading_date} 红线预警`,
    ...hits.map((h) => `⚠ ${h.message}`),
    `净投放 ${fmt.amt(om.net_injection, true)} 亿｜DR007 ${mm.dr007.toFixed(4)}%（${fmt.bp(mm.dr007_minus_omo_bp)}BP）`,
    `R007-DR007 ${mm.r007_minus_dr007_bp.toFixed(1)}BP｜GC001 ${mm.gc001_close.toFixed(3)}%｜10Y ${mm.cgb_10y.toFixed(4)}%`,
  ].join('\n');
}

/**
 * Webhook 推送。原生端由 CapacitorHttp 代理 fetch，不受 CORS 限制；
 * 浏览器端调用飞书/企业微信可能被 CORS 拦截（建议使用 GitHub Actions 侧推送）。
 */
export async function sendWebhook(url: string, kind: WebhookKind, text: string): Promise<void> {
  const [title, ...rest] = text.split('\n');
  let body: BodyInit;
  let headers: Record<string, string> = { 'Content-Type': 'application/json' };
  switch (kind) {
    case 'feishu':
      body = JSON.stringify({ msg_type: 'text', content: { text } });
      break;
    case 'wecom':
      body = JSON.stringify({ msgtype: 'markdown', markdown: { content: `**${title}**\n${rest.join('\n')}` } });
      break;
    case 'serverchan':
      headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
      body = new URLSearchParams({ title, desp: rest.join('\n\n') }).toString();
      break;
    default:
      body = JSON.stringify({ title, text });
  }
  const res = await fetch(url, { method: 'POST', headers, body });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}
