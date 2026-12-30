import type { FiscalSnapshot } from '../types/fiscal';
import type { FiscalAlertRule, Settings } from './storage';
import { FISCAL_RULE_META } from './storage';
import { fmt } from './format';
import { notify } from './native';
import { sendWebhook } from './alerts';

export interface FiscalAlertHit {
  rule: FiscalAlertRule['id'];
  title: string;
  message: string;
}

export function evaluateFiscalRules(s: FiscalSnapshot, rules: FiscalAlertRule[], watchedCodes: string[]): FiscalAlertHit[] {
  const hits: FiscalAlertHit[] = [];
  const ov = s.national_overview;
  const dw = s.local_debt_wall;
  const watched = s.provinces_31.filter((p) => watchedCodes.includes(p.code));

  for (const r of rules) {
    if (!r.enabled) continue;
    const meta = FISCAL_RULE_META[r.id];
    switch (r.id) {
      case 'prov_nontax': {
        const hitProvs = watched.filter((p) => 100 - p.tax_ratio > r.threshold);
        if (hitProvs.length > 0) {
          const detail = hitProvs.map((p) => `${p.name} ${(100 - p.tax_ratio).toFixed(1)}%`).join('、');
          hits.push({ rule: r.id, title: meta.title, message: `关注省非税占比超 ${r.threshold}%：${detail}` });
        }
        break;
      }
      case 'land_drop': {
        const drop = -ov.land_sales_yoy;
        if (drop > r.threshold) {
          hits.push({ rule: r.id, title: meta.title, message: `全国卖地收入同比 ${ov.land_sales_yoy.toFixed(1)}%（降幅超 ${r.threshold}%）` });
        }
        break;
      }
      case 'special_prog': {
        if (dw.new_special_bond_progress >= r.threshold) {
          hits.push({ rule: r.id, title: meta.title, message: `全国新增专项债进度达 ${dw.new_special_bond_progress.toFixed(1)}%（≥ ${r.threshold}%）` });
        }
        break;
      }
      case 'prov_self_suff': {
        const hitProvs = watched.filter((p) => p.self_sufficiency_rate < r.threshold);
        if (hitProvs.length > 0) {
          const detail = hitProvs.map((p) => `${p.name} ${p.self_sufficiency_rate.toFixed(1)}%`).join('、');
          hits.push({ rule: r.id, title: meta.title, message: `关注省自给率低于 ${r.threshold}%：${detail}` });
        }
        break;
      }
    }
  }
  return hits;
}

const FIRED_KEY = 'radar.fiscal.alerts.fired.v1';

export function buildFiscalAlertText(s: FiscalSnapshot, hits: FiscalAlertHit[]): string {
  const ov = s.national_overview;
  return [
    `【财政雷达预警】${s.meta.latest_period}`,
    ...hits.map((h) => `• ${h.message}`),
    `一般预算收入 ${fmt.amt(ov.general_rev_ytd)} 亿（${ov.general_rev_yoy >= 0 ? '+' : ''}${ov.general_rev_yoy.toFixed(1)}%）｜税收 ${ov.tax_rev_yoy >= 0 ? '+' : ''}${ov.tax_rev_yoy.toFixed(1)}%｜非税 ${ov.non_tax_yoy >= 0 ? '+' : ''}${ov.non_tax_yoy.toFixed(1)}%`,
    `卖地收入 ${fmt.amt(ov.land_sales_ytd)} 亿（${ov.land_sales_yoy >= 0 ? '+' : ''}${ov.land_sales_yoy.toFixed(1)}%）｜新增专项债进度 ${s.local_debt_wall.new_special_bond_progress.toFixed(1)}%`,
  ].join('\n');
}

export async function dispatchFiscalAlerts(s: FiscalSnapshot, settings: Settings): Promise<FiscalAlertHit[]> {
  const hits = evaluateFiscalRules(s, settings.fiscalRules, settings.watchedProvinces);
  if (!hits.length) return [];

  let fired: Record<string, string[]> = {};
  try {
    fired = JSON.parse(localStorage.getItem(FIRED_KEY) || '{}');
  } catch {
    fired = {};
  }
  const period = s.meta.latest_period;
  const seen = new Set(fired[period] ?? []);
  const fresh = hits.filter((h) => !seen.has(h.rule));
  if (!fresh.length) return hits;

  const text = buildFiscalAlertText(s, fresh);
  if (settings.localNotify) {
    await notify(9320, `财政雷达预警（${fresh.length} 条）`, fresh.map((h) => h.message).join('；')).catch(() => undefined);
  }
  if (settings.webhookUrl.trim()) {
    await sendWebhook(settings.webhookUrl.trim(), settings.webhookKind, text).catch(() => undefined);
  }
  try {
    localStorage.setItem(FIRED_KEY, JSON.stringify({ [period]: [...seen, ...fresh.map((h) => h.rule)] }));
  } catch {
    /* 忽略 */
  }
  return hits;
}
