import type { EChartsCoreOption } from 'echarts/core';
import type { BankTypeMetric, CreditMonthPoint, NcdPoint } from '../types/banking';
import { baseAxis, baseTooltip, type Palette } from './palette';
import { fmt } from '../lib/format';

const shortYm = (ym: string) => {
  const [y, m] = ym.split('-');
  return `${y.slice(2)}/${Number(m)}`;
};

/* ------------------------------------------------------------------ */
/* 1. 四类银行：净息差（NIM）与不良贷款率（NPL）分组对比柱状图             */
/* ------------------------------------------------------------------ */
export function bankTypeNimNplOption(rows: BankTypeMetric[], p: Palette): EChartsCoreOption {
  const shortName = (n: string) => n.replace('大型银行', '大行').replace('制银行', '行').replace('城市商业银行', '城商行').replace('农村商业银行', '农商行');
  return {
    animationDuration: 500,
    grid: { left: 6, right: 6, top: 40, bottom: 8, containLabel: true },
    legend: { top: 0, left: 0, itemWidth: 10, itemHeight: 8, itemGap: 12, textStyle: { color: p.ink2, fontSize: 10 } },
    tooltip: { ...baseTooltip(p), valueFormatter: (v: number) => `${Number(v).toFixed(2)}%` },
    xAxis: { type: 'category', data: rows.map((r) => shortName(r.bank_type)), ...baseAxis(p), splitLine: { show: false } },
    yAxis: {
      type: 'value',
      ...baseAxis(p),
      axisLabel: { ...baseAxis(p).axisLabel, formatter: (v: number) => `${v.toFixed(1)}%` },
    },
    series: [
      {
        name: '净息差 NIM',
        type: 'bar',
        barMaxWidth: 18,
        color: p.accent,
        data: rows.map((r) => r.nim),
        itemStyle: { color: p.accent, borderRadius: [3, 3, 0, 0] },
      },
      {
        name: '不良率 NPL',
        type: 'bar',
        barMaxWidth: 18,
        color: p.warn,
        data: rows.map((r) => r.npl),
        itemStyle: { color: p.warn, borderRadius: [3, 3, 0, 0] },
      },
    ],
  };
}

/* ------------------------------------------------------------------ */
/* 2. M1−M2 剪刀差与票据冲量占比 双轴图                                  */
/* ------------------------------------------------------------------ */
export function creditScissorOption(h: CreditMonthPoint[], p: Palette): EChartsCoreOption {
  const cats = h.map((x) => shortYm(x.month));
  return {
    animationDuration: 550,
    grid: { left: 6, right: 6, top: 40, bottom: 8, containLabel: true },
    legend: { top: 0, left: 0, itemWidth: 11, itemHeight: 7, itemGap: 10, textStyle: { color: p.ink2, fontSize: 10 } },
    tooltip: baseTooltip(p),
    dataZoom: [{ type: 'inside', minSpan: 25 }],
    xAxis: { type: 'category', data: cats, ...baseAxis(p), splitLine: { show: false } },
    yAxis: [
      { type: 'value', ...baseAxis(p), axisLabel: { ...baseAxis(p).axisLabel, formatter: (v: number) => `${v}pt` } },
      { type: 'value', min: 0, max: 45, ...baseAxis(p), splitLine: { show: false }, axisLabel: { ...baseAxis(p).axisLabel, formatter: '{value}%' } },
    ],
    series: [
      {
        name: '票据冲量占比',
        type: 'bar',
        yAxisIndex: 1,
        barMaxWidth: 8,
        color: p.alpha('warn', 0.65),
        data: h.map((x) => ({
          value: x.bill_share_pct,
          itemStyle: { color: x.bill_share_pct >= 20 ? p.warn : p.alpha('warn', 0.45), borderRadius: [2, 2, 0, 0] },
        })),
        tooltip: { valueFormatter: (v: number) => `${Number(v).toFixed(1)}%` },
      },
      {
        name: 'M1−M2剪刀差',
        type: 'line',
        data: h.map((x) => x.m1_minus_m2),
        symbol: 'none',
        smooth: 0.25,
        lineStyle: { color: p.accent, width: 2 },
        itemStyle: { color: p.accent },
        tooltip: { valueFormatter: (v: number) => `${Number(v) >= 0 ? '+' : ''}${Number(v).toFixed(2)}pt` },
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
/* 3. 1Y AAA 同业存单（NCD）利率 vs MLF 走势（60 交易日）                */
/* ------------------------------------------------------------------ */
export function ncdVsMlfOption(h: NcdPoint[], p: Palette): EChartsCoreOption {
  const cats = h.map((x) => fmt.mdSlash(x.date));
  const all = h.flatMap((x) => [x.ncd_1y_aaa, x.mlf_1y]);
  const lo = Math.floor((Math.min(...all) - 0.05) * 20) / 20;
  const hi = Math.ceil((Math.max(...all) + 0.05) * 20) / 20;
  return {
    animationDuration: 500,
    grid: { left: 6, right: 8, top: 40, bottom: 8, containLabel: true },
    legend: { top: 0, left: 0, itemWidth: 12, itemHeight: 3, itemGap: 12, textStyle: { color: p.ink2, fontSize: 10 } },
    tooltip: { ...baseTooltip(p), valueFormatter: (v: number) => `${Number(v).toFixed(3)}%` },
    dataZoom: [{ type: 'inside', minSpan: 20 }],
    xAxis: { type: 'category', data: cats, boundaryGap: false, ...baseAxis(p), splitLine: { show: false } },
    yAxis: { type: 'value', min: lo, max: hi, ...baseAxis(p), axisLabel: { ...baseAxis(p).axisLabel, formatter: (v: number) => v.toFixed(2) } },
    series: [
      {
        name: '1Y AAA 存单',
        type: 'line',
        data: h.map((x) => x.ncd_1y_aaa),
        symbol: 'none',
        smooth: 0.2,
        lineStyle: { color: p.accent, width: 2 },
        itemStyle: { color: p.accent },
        areaStyle: { color: p.alpha('accent', p.isDark ? 0.14 : 0.08) },
      },
      {
        name: '1Y MLF 基准',
        type: 'line',
        data: h.map((x) => x.mlf_1y),
        symbol: 'none',
        lineStyle: { color: p.warn, width: 1.5, type: [5, 4] },
        itemStyle: { color: p.warn },
      },
    ],
  };
}
