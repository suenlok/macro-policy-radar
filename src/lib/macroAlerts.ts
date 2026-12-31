import type { LiquiditySnapshot } from '../types/liquidity';
import type { FiscalSnapshot } from '../types/fiscal';
import type { BankingSnapshot } from '../types/banking';
import type { SecuritiesSnapshot } from '../types/securities';
import { MACRO_RULE_META, type MacroRule } from './storage';
import { deriveRegime } from './format';

export type LightTone = 'good' | 'neutral' | 'warn' | 'alert';

export interface QuadrantLight {
  key: 'liquidity' | 'fiscal' | 'banking' | 'securities';
  name: string;
  status: string;
  tone: LightTone;
  metric: string;
  summary: string;
}

export interface MacroAlertHit {
  rule: MacroRule['id'];
  sector: string;
  message: string;
}

export function buildFourLights(
  liq: LiquiditySnapshot | null,
  fis: FiscalSnapshot | null,
  bnk: BankingSnapshot | null,
  sec: SecuritiesSnapshot | null,
): { lights: QuadrantLight[]; transmissionNote: string } {
  const lights: QuadrantLight[] = [];

  if (liq) {
    const r = deriveRegime(liq);
    const tone: LightTone = r.level === 'loose' || r.level === 'neutral_loose' ? 'good' : r.level === 'neutral' ? 'neutral' : r.level === 'neutral_tight' ? 'warn' : 'alert';
    lights.push({
      key: 'liquidity',
      name: '货币流动性',
      status: r.label,
      tone,
      metric: `DR007 ${liq.money_market.dr007.toFixed(2)}%`,
      summary: `偏离 OMO ${liq.money_market.dr007_minus_omo_bp >= 0 ? '+' : ''}${liq.money_market.dr007_minus_omo_bp.toFixed(1)}BP`,
    });
  }

  if (fis) {
    const ov = fis.national_overview;
    const sci = ov.scissor_gap_pp ?? ov.tax_rev_yoy - ov.non_tax_yoy;
    const tone: LightTone = ov.land_sales_yoy <= -20 ? 'warn' : sci >= 0 ? 'good' : 'neutral';
    lights.push({
      key: 'fiscal',
      name: '财政发力度',
      status: sci >= 0 ? '税收修复' : '非税托底',
      tone,
      metric: `收入 ${ov.general_rev_yoy >= 0 ? '+' : ''}${ov.general_rev_yoy.toFixed(1)}%`,
      summary: `卖地 ${ov.land_sales_yoy.toFixed(1)}% · 专项债 ${fis.local_debt_wall.new_special_bond_progress.toFixed(0)}%`,
    });
  }

  if (bnk) {
    const cr = bnk.credit_transmission;
    const ncdBp = bnk.funding_and_valuations.ncd_minus_mlf_bp;
    const tone: LightTone = cr.m1_minus_m2 > -2 && ncdBp <= 0 ? 'good' : cr.m1_minus_m2 < -5 || ncdBp > 10 ? 'alert' : 'warn';
    lights.push({
      key: 'banking',
      name: '银行信用传导',
      status: cr.m1_minus_m2 > -3 ? '温和修复' : '活化偏弱',
      tone,
      metric: `M1-M2 ${cr.m1_minus_m2 >= 0 ? '+' : ''}${cr.m1_minus_m2.toFixed(1)}pt`,
      summary: `1Y NCD ${bnk.funding_and_valuations.ncd_1y_aaa.toFixed(2)}% · 息差 ${bnk.regulatory_quarterly.overall.nim.toFixed(2)}%`,
    });
  }

  if (sec) {
    const erp = sec.erp_valuation;
    const tone: LightTone = erp.csi300_erp_percentile_5y >= 75 ? 'good' : erp.csi300_erp_percentile_5y >= 40 ? 'neutral' : 'warn';
    lights.push({
      key: 'securities',
      name: '证券风险偏好',
      status: erp.csi300_erp_percentile_5y >= 80 ? '高赔率区' : sec.market_activity.a_share_turnover >= 12000 ? '交投活跃' : '情绪温和',
      tone,
      metric: `ERP ${erp.csi300_erp.toFixed(2)}%`,
      summary: `5年 ${erp.csi300_erp_percentile_5y.toFixed(0)}% 分位 · 两融 ${(sec.market_activity.margin_balance / 10000).toFixed(2)}万亿`,
    });
  }

  // 一句话跨板块传导点评
  const parts: string[] = [];
  if (liq) parts.push(liq.money_market.dr007_minus_omo_bp > 5 ? '短端资金偏紧' : '央行短端呵护');
  if (fis) parts.push(fis.national_overview.land_sales_yoy <= -15 ? '财政税收回暖但卖地仍承压' : '财政发力托底');
  if (bnk) parts.push(bnk.funding_and_valuations.ncd_minus_mlf_bp <= 0 ? '银行负债成本可控' : '存单利率上行压制负债');
  if (sec) parts.push(sec.erp_valuation.csi300_erp_percentile_5y >= 75 ? '权益 ERP 处历史高性价比区间' : '股债性价比中性');
  const transmissionNote = parts.length ? `${parts.join('，')}。` : '数据加载中…';

  return { lights, transmissionNote };
}

export function evaluateMacroRules(
  rules: MacroRule[],
  watchedProvinces: string[],
  liq: LiquiditySnapshot | null,
  fis: FiscalSnapshot | null,
  bnk: BankingSnapshot | null,
  sec: SecuritiesSnapshot | null,
): MacroAlertHit[] {
  const hits: MacroAlertHit[] = [];
  for (const r of rules) {
    if (!r.enabled) continue;
    const meta = MACRO_RULE_META[r.id];
    switch (r.id) {
      case 'dr_omo':
        if (liq && liq.money_market.dr007_minus_omo_bp > r.threshold) {
          hits.push({ rule: r.id, sector: meta.sector, message: `DR007 偏离 OMO +${liq.money_market.dr007_minus_omo_bp.toFixed(1)}BP（> ${r.threshold}BP）` });
        }
        break;
      case 'prov_nontax':
        if (fis) {
          const hitP = fis.provinces_31.filter((p) => watchedProvinces.includes(p.code) && 100 - p.tax_ratio > r.threshold);
          if (hitP.length) {
            hits.push({ rule: r.id, sector: meta.sector, message: `关注省非税占比超 ${r.threshold}%：${hitP.map((p) => `${p.name} ${(100 - p.tax_ratio).toFixed(1)}%`).join('、')}` });
          }
        }
        break;
      case 'land_drop':
        if (fis && -fis.national_overview.land_sales_yoy > r.threshold) {
          hits.push({ rule: r.id, sector: meta.sector, message: `全国卖地收入同比 ${fis.national_overview.land_sales_yoy.toFixed(1)}%（降幅超 ${r.threshold}%）` });
        }
        break;
      case 'ncd_mlf':
        if (bnk && bnk.funding_and_valuations.ncd_minus_mlf_bp > r.threshold) {
          hits.push({ rule: r.id, sector: meta.sector, message: `1Y AAA NCD 高于 MLF +${bnk.funding_and_valuations.ncd_minus_mlf_bp.toFixed(1)}BP` });
        }
        break;
      case 'icbc_ah':
        if (bnk) {
          const icbc = bnk.funding_and_valuations.listed_banks.find((b) => b.code === '601398');
          if (icbc?.ah_premium !== null && icbc?.ah_premium !== undefined && icbc.ah_premium > r.threshold) {
            hits.push({ rule: r.id, sector: meta.sector, message: `工商银行 A/H 溢价 ${icbc.ah_premium.toFixed(1)}%（> ${r.threshold}%）` });
          }
        }
        break;
      case 'erp_pct':
        if (sec && sec.erp_valuation.csi300_erp_percentile_5y >= r.threshold) {
          hits.push({ rule: r.id, sector: meta.sector, message: `沪深 300 ERP 达 ${sec.erp_valuation.csi300_erp.toFixed(2)}%（5年 ${sec.erp_valuation.csi300_erp_percentile_5y.toFixed(0)}% 分位）` });
        }
        break;
    }
  }
  return hits;
}

export function buildMacroWebhookText(
  lights: QuadrantLight[],
  note: string,
  hits: MacroAlertHit[],
): string {
  return [
    '【宏策雷达 · 四维早报预警】',
    ...lights.map((l) => `• ${l.name} [${l.status}]：${l.metric}（${l.summary}）`),
    `传导点评：${note}`,
    ...(hits.length ? ['触发红线：', ...hits.map((h) => `  - [${h.sector}] ${h.message}`)] : ['当前无红线触发']),
  ].join('\n');
}
