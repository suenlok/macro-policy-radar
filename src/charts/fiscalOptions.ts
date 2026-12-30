import type { EChartsCoreOption } from 'echarts/core';
import type { FiscalHistoryPoint, LocalDebtMonthDue, ProvinceFiscal } from '../types/fiscal';
import { FONT_NUM, baseAxis, baseTooltip, type Palette } from './palette';
import { fmt } from '../lib/format';

const shortMonth = (ym: string) => {
  const [y, m] = ym.split('-');
  return `${y.slice(2)}/${Number(m)}`;
};

/* ------------------------------------------------------------------ */
/* 1. 全国近 24 个月：税收 vs 非税累计同比                               */
/* ------------------------------------------------------------------ */
export function fiscalTaxVsNonTaxOption(h: FiscalHistoryPoint[], p: Palette): EChartsCoreOption {
  const cats = h.map((x) => x.label ?? shortMonth(x.month));
  return {
    animationDuration: 550,
    grid: { left: 6, right: 8, top: 40, bottom: 8, containLabel: true },
    legend: { top: 0, left: 0, itemWidth: 12, itemHeight: 3, itemGap: 10, textStyle: { color: p.ink2, fontSize: 10 } },
    tooltip: { ...baseTooltip(p), valueFormatter: (v: number) => `${Number(v) >= 0 ? '+' : ''}${Number(v).toFixed(1)}%` },
    dataZoom: [{ type: 'inside', minSpan: 25 }],
    xAxis: { type: 'category', data: cats, boundaryGap: false, ...baseAxis(p), splitLine: { show: false } },
    yAxis: {
      type: 'value',
      ...baseAxis(p),
      axisLabel: { ...baseAxis(p).axisLabel, formatter: (v: number) => `${v}%` },
    },
    series: [
      {
        name: '税收同比',
        type: 'line',
        data: h.map((x) => x.tax_rev_yoy),
        symbol: 'none',
        smooth: 0.25,
        lineStyle: { color: p.accent, width: 2 },
        itemStyle: { color: p.accent },
      },
      {
        name: '非税同比',
        type: 'line',
        data: h.map((x) => x.non_tax_yoy),
        symbol: 'none',
        smooth: 0.25,
        lineStyle: { color: p.warn, width: 1.8 },
        itemStyle: { color: p.warn },
      },
      {
        name: '一般预算',
        type: 'line',
        data: h.map((x) => x.general_rev_yoy),
        symbol: 'none',
        smooth: 0.25,
        lineStyle: { color: p.ink3, width: 1.2, type: [4, 3] },
        itemStyle: { color: p.ink3 },
        markLine: {
          silent: true,
          symbol: 'none',
          lineStyle: { color: p.line, width: 1 },
          label: { show: false },
          data: [{ yAxis: 0 }],
        },
      },
    ],
  };
}

/* ------------------------------------------------------------------ */
/* 2. 全国近 24 个月：卖地收入累计同比                                   */
/* ------------------------------------------------------------------ */
export function fiscalLandSalesOption(h: FiscalHistoryPoint[], p: Palette): EChartsCoreOption {
  const cats = h.map((x) => x.label ?? shortMonth(x.month));
  return {
    animationDuration: 550,
    grid: { left: 6, right: 8, top: 34, bottom: 8, containLabel: true },
    legend: { top: 0, left: 0, itemWidth: 12, itemHeight: 3, itemGap: 10, textStyle: { color: p.ink2, fontSize: 10 } },
    tooltip: { ...baseTooltip(p), valueFormatter: (v: number) => `${Number(v) >= 0 ? '+' : ''}${Number(v).toFixed(1)}%` },
    dataZoom: [{ type: 'inside', minSpan: 25 }],
    xAxis: { type: 'category', data: cats, boundaryGap: false, ...baseAxis(p), splitLine: { show: false } },
    yAxis: {
      type: 'value',
      ...baseAxis(p),
      axisLabel: { ...baseAxis(p).axisLabel, formatter: (v: number) => `${v}%` },
    },
    series: [
      {
        name: '卖地收入同比',
        type: 'line',
        data: h.map((x) => x.land_sales_yoy),
        symbol: 'none',
        smooth: 0.25,
        lineStyle: { color: p.warn, width: 2 },
        itemStyle: { color: p.warn },
        areaStyle: { color: p.alpha('warn', p.isDark ? 0.14 : 0.1) },
        markLine: {
          silent: true,
          symbol: 'none',
          lineStyle: { color: p.line, width: 1 },
          label: { show: false },
          data: [{ yAxis: 0 }],
        },
      },
    ],
  };
}

/* ------------------------------------------------------------------ */
/* 3. 全国近 24 个月：广义财政收支缺口（万亿柱 + 广义赤字率折线）         */
/* ------------------------------------------------------------------ */
export function fiscalDeficitOption(h: FiscalHistoryPoint[], p: Palette): EChartsCoreOption {
  const cats = h.map((x) => x.label ?? shortMonth(x.month));
  return {
    animationDuration: 550,
    grid: { left: 6, right: 6, top: 40, bottom: 8, containLabel: true },
    legend: { top: 0, left: 0, itemWidth: 11, itemHeight: 7, itemGap: 10, textStyle: { color: p.ink2, fontSize: 10 } },
    tooltip: baseTooltip(p),
    dataZoom: [{ type: 'inside', minSpan: 25 }],
    xAxis: { type: 'category', data: cats, ...baseAxis(p), splitLine: { show: false } },
    yAxis: [
      {
        type: 'value',
        ...baseAxis(p),
        axisLabel: { ...baseAxis(p).axisLabel, formatter: (v: number) => `${(v / 10000).toFixed(0)}万` },
      },
      {
        type: 'value',
        ...baseAxis(p),
        splitLine: { show: false },
        axisLabel: { ...baseAxis(p).axisLabel, formatter: (v: number) => `${v.toFixed(1)}%` },
      },
    ],
    series: [
      {
        name: '广义赤字(亿)',
        type: 'bar',
        color: p.alpha('accent', 0.65),
        barMaxWidth: 9,
        data: h.map((x) => ({
          value: Math.round(Math.abs(x.broad_deficit_ytd ?? 0)),
          itemStyle: { color: p.alpha('accent', 0.6), borderRadius: [2, 2, 0, 0] },
        })),
        tooltip: { valueFormatter: (v: number) => `−${fmt.amt(Number(v))} 亿` },
      },
      {
        name: '年化赤字率',
        type: 'line',
        yAxisIndex: 1,
        data: h.map((x) => x.broad_deficit_ratio),
        symbol: 'none',
        smooth: 0.25,
        lineStyle: { color: p.up, width: 1.8 },
        itemStyle: { color: p.up },
        tooltip: { valueFormatter: (v: number) => `${Number(v).toFixed(2)}%` },
      },
    ],
  };
}

/* ------------------------------------------------------------------ */
/* 4. 双省 PK 对比：5 维雷达图                                          */
/* ------------------------------------------------------------------ */
export interface RadarTarget {
  name: string;
  self_sufficiency_rate: number;
  tax_ratio: number;
  general_rev_yoy: number;
  land_dependency_ratio: number;
  special_bond_progress: number;
}

export function provinceRadarOption(a: RadarTarget, b: RadarTarget, p: Palette): EChartsCoreOption {
  const normYoy = (v: number) => Math.max(0, Math.min(100, (v + 5) * 6.5)); // -5%~+10% 映射到 0~100
  const lowLand = (v: number) => Math.max(0, Math.min(100, 100 - v * 2)); // 土地依赖越低越稳健
  const vec = (x: RadarTarget) => [
    Math.min(100, x.self_sufficiency_rate),
    Math.min(100, x.tax_ratio),
    Number(normYoy(x.general_rev_yoy).toFixed(1)),
    Number(lowLand(x.land_dependency_ratio).toFixed(1)),
    Math.min(100, x.special_bond_progress),
  ];

  return {
    animationDuration: 500,
    legend: { top: 0, left: 'center', itemWidth: 12, itemHeight: 4, itemGap: 14, textStyle: { color: p.ink2, fontSize: 11 } },
    tooltip: { trigger: 'item', confine: true, backgroundColor: p.isDark ? 'rgba(15,25,41,0.96)' : 'rgba(255,255,255,0.97)', borderColor: p.line, textStyle: { color: p.ink, fontSize: 11, fontFamily: FONT_NUM } },
    radar: {
      center: ['50%', '58%'],
      radius: '62%',
      splitNumber: 4,
      axisName: { color: p.ink2, fontSize: 10, fontFamily: FONT_NUM },
      splitLine: { lineStyle: { color: p.alpha('line', 0.9) } },
      splitArea: { areaStyle: { color: [p.alpha('sunken', 0.35), 'transparent'] } },
      axisLine: { lineStyle: { color: p.line } },
      indicator: [
        { name: '财政自给率', max: 100 },
        { name: '税收含金量', max: 100 },
        { name: '收入增速', max: 100 },
        { name: '低土地依赖', max: 100 },
        { name: '专项债进度', max: 100 },
      ],
    },
    series: [
      {
        type: 'radar',
        symbolSize: 4,
        data: [
          {
            name: a.name,
            value: vec(a),
            lineStyle: { color: p.accent, width: 2 },
            itemStyle: { color: p.accent },
            areaStyle: { color: p.alpha('accent', 0.18) },
          },
          {
            name: b.name,
            value: vec(b),
            lineStyle: { color: p.warn, width: 2 },
            itemStyle: { color: p.warn },
            areaStyle: { color: p.alpha('warn', 0.18) },
          },
        ],
      },
    ],
  };
}

/* ------------------------------------------------------------------ */
/* 5. 单省详情：近 12 个月收支同比折线图                                 */
/* ------------------------------------------------------------------ */
export function provinceTrend12mOption(prov: ProvinceFiscal, p: Palette): EChartsCoreOption {
  const h = prov.monthly_trend_12m;
  return {
    animationDuration: 450,
    grid: { left: 6, right: 8, top: 34, bottom: 8, containLabel: true },
    legend: { top: 0, left: 0, itemWidth: 12, itemHeight: 3, itemGap: 12, textStyle: { color: p.ink2, fontSize: 10 } },
    tooltip: { ...baseTooltip(p), valueFormatter: (v: number) => `${Number(v) >= 0 ? '+' : ''}${Number(v).toFixed(1)}%` },
    xAxis: { type: 'category', data: h.map((x) => shortMonth(x.month)), boundaryGap: false, ...baseAxis(p), splitLine: { show: false } },
    yAxis: { type: 'value', ...baseAxis(p), axisLabel: { ...baseAxis(p).axisLabel, formatter: (v: number) => `${v}%` } },
    series: [
      {
        name: '一般收入同比',
        type: 'line',
        data: h.map((x) => x.rev_yoy),
        symbol: 'none',
        smooth: 0.25,
        lineStyle: { color: p.accent, width: 2 },
        itemStyle: { color: p.accent },
      },
      {
        name: '一般支出同比',
        type: 'line',
        data: h.map((x) => x.exp_yoy),
        symbol: 'none',
        smooth: 0.25,
        lineStyle: { color: p.warn, width: 1.7, type: [4, 3] },
        itemStyle: { color: p.warn },
      },
    ],
  };
}

/* ------------------------------------------------------------------ */
/* 6. 未来 12 个月地方债到期压力墙（一般债 + 专项债 堆叠柱状图）           */
/* ------------------------------------------------------------------ */
export function localDebtWallOption(wall: LocalDebtMonthDue[], p: Palette, selected: number | null): EChartsCoreOption {
  const cats = wall.map((w) => shortMonth(w.month));
  const dim = (i: number) => selected !== null && selected !== i;
  const maxTot = Math.max(1, ...wall.map((w) => w.total_due));
  return {
    animationDuration: 500,
    grid: { left: 6, right: 8, top: 44, bottom: 10, containLabel: true },
    legend: { top: 0, left: 0, itemWidth: 10, itemHeight: 10, itemGap: 12, icon: 'roundRect', textStyle: { color: p.ink2, fontSize: 10 } },
    tooltip: {
      ...baseTooltip(p),
      axisPointer: { type: 'shadow', shadowStyle: { color: p.alpha('accent', 0.06) } },
      formatter: (items: any[]) => {
        const i = items[0]?.dataIndex ?? 0;
        const w = wall[i];
        return [
          `<div style="font-weight:600;margin-bottom:4px">${w.month}${w.total_due >= maxTot * 0.8 ? ` <span style="color:${p.up}">高峰</span>` : ''}</div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px"><span>专项债到期</span><b>${fmt.amt(w.special_due)} 亿</b></div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px"><span>一般债到期</span><b>${fmt.amt(w.general_due)} 亿</b></div>`,
          `<div style="margin-top:4px;opacity:.75">合计 ${fmt.amt(w.total_due)} 亿</div>`,
        ].join('');
      },
    },
    xAxis: {
      type: 'category',
      data: cats,
      ...baseAxis(p),
      splitLine: { show: false },
      axisLabel: { ...baseAxis(p).axisLabel, interval: 0, hideOverlap: true, fontSize: 9.5 },
    },
    yAxis: {
      type: 'value',
      ...baseAxis(p),
      name: '亿元',
      nameGap: 10,
      nameTextStyle: { color: p.ink3, fontSize: 10, align: 'left', padding: [0, 0, 0, -24] },
      axisLabel: { ...baseAxis(p).axisLabel, formatter: (v: number) => (v >= 10000 ? `${v / 10000}万` : `${v}`) },
    },
    series: [
      {
        name: '专项债到期',
        type: 'bar',
        stack: 'due',
        barMaxWidth: 18,
        color: p.accent,
        data: wall.map((w, i) => ({ value: Math.round(w.special_due), itemStyle: { color: p.accent, opacity: dim(i) ? 0.28 : 1 } })),
      },
      {
        name: '一般债到期',
        type: 'bar',
        stack: 'due',
        barMaxWidth: 18,
        color: p.warn,
        data: wall.map((w, i) => ({
          value: Math.round(w.general_due),
          itemStyle: { color: p.warn, opacity: dim(i) ? 0.28 : 1, borderRadius: [3, 3, 0, 0] },
        })),
      },
    ],
  };
}
