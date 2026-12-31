import type { EChartsCoreOption } from 'echarts/core';
import type { ErpHistoryPoint, EtfFlowItem, FinancingMonthPoint, MarginHistoryPoint } from '../types/securities';
import { baseAxis, baseTooltip, type Palette } from './palette';
import { fmt } from '../lib/format';

const shortYm = (ym: string) => {
  const [y, m] = ym.split('-');
  return `${y.slice(2)}/${Number(m)}`;
};

/* ------------------------------------------------------------------ */
/* 1. 沪深 300 / 中证红利 ERP 近 5 年分位走廊图                          */
/* ------------------------------------------------------------------ */
export function erpCorridorOption(h: ErpHistoryPoint[], mean300: number, p: Palette): EChartsCoreOption {
  const cats = h.map((x) => shortYm(x.month));
  return {
    animationDuration: 550,
    grid: { left: 6, right: 8, top: 40, bottom: 8, containLabel: true },
    legend: { top: 0, left: 0, itemWidth: 12, itemHeight: 3, itemGap: 10, textStyle: { color: p.ink2, fontSize: 10 } },
    tooltip: { ...baseTooltip(p), valueFormatter: (v: number) => `${Number(v).toFixed(2)}%` },
    dataZoom: [{ type: 'inside', minSpan: 25 }],
    xAxis: { type: 'category', data: cats, boundaryGap: false, ...baseAxis(p), splitLine: { show: false } },
    yAxis: {
      type: 'value',
      scale: true,
      ...baseAxis(p),
      axisLabel: { ...baseAxis(p).axisLabel, formatter: (v: number) => `${v.toFixed(0)}%` },
    },
    series: [
      {
        name: '沪深300 ERP',
        type: 'line',
        data: h.map((x) => x.csi300_erp),
        symbol: 'none',
        smooth: 0.25,
        lineStyle: { color: p.accent, width: 2 },
        itemStyle: { color: p.accent },
        areaStyle: { color: p.alpha('accent', p.isDark ? 0.14 : 0.08) },
        markLine: {
          silent: true,
          symbol: 'none',
          lineStyle: { color: p.ink3, type: 'dashed', width: 1 },
          label: {
            formatter: `5年均值 ${mean300.toFixed(1)}%`,
            color: p.ink2,
            fontSize: 9.5,
            backgroundColor: p.surface,
            padding: [1, 4],
            borderRadius: 3,
            position: 'insideStartTop',
            distance: [4, 4],
          },
          data: [{ yAxis: mean300 }],
        },
      },
      {
        name: '中证红利 ERP',
        type: 'line',
        data: h.map((x) => x.dividend_erp),
        symbol: 'none',
        smooth: 0.25,
        lineStyle: { color: p.warn, width: 1.8 },
        itemStyle: { color: p.warn },
      },
    ],
  };
}

/* ------------------------------------------------------------------ */
/* 2. 两融余额与全市场成交额 联动双轴图                                   */
/* ------------------------------------------------------------------ */
export function marginTurnoverOption(h: MarginHistoryPoint[], p: Palette): EChartsCoreOption {
  const cats = h.map((x) => fmt.mdSlash(x.date));
  return {
    animationDuration: 550,
    grid: { left: 6, right: 6, top: 40, bottom: 8, containLabel: true },
    legend: { top: 0, left: 0, itemWidth: 11, itemHeight: 7, itemGap: 10, textStyle: { color: p.ink2, fontSize: 10 } },
    tooltip: baseTooltip(p),
    dataZoom: [{ type: 'inside', minSpan: 20 }],
    xAxis: { type: 'category', data: cats, ...baseAxis(p), splitLine: { show: false } },
    yAxis: [
      { type: 'value', ...baseAxis(p), axisLabel: { ...baseAxis(p).axisLabel, formatter: (v: number) => `${(v / 10000).toFixed(1)}万` } },
      { type: 'value', scale: true, ...baseAxis(p), splitLine: { show: false }, axisLabel: { ...baseAxis(p).axisLabel, formatter: (v: number) => `${(v / 10000).toFixed(2)}万` } },
    ],
    series: [
      {
        name: '成交额(亿)',
        type: 'bar',
        color: p.alpha('accent', 0.55),
        barMaxWidth: 7,
        data: h.map((x) => ({ value: x.turnover, itemStyle: { color: p.alpha('accent', 0.45), borderRadius: [2, 2, 0, 0] } })),
        tooltip: { valueFormatter: (v: number) => `${fmt.amt(Number(v))} 亿` },
      },
      {
        name: '两融余额',
        type: 'line',
        yAxisIndex: 1,
        data: h.map((x) => x.margin_balance),
        symbol: 'none',
        smooth: 0.2,
        lineStyle: { color: p.up, width: 2 },
        itemStyle: { color: p.up },
        tooltip: { valueFormatter: (v: number) => `${fmt.amt(Number(v))} 亿` },
      },
    ],
  };
}

/* ------------------------------------------------------------------ */
/* 3. 核心宽基 ETF 净申赎柱状图（5日 / 20日切换）                         */
/* ------------------------------------------------------------------ */
export function etfFlowOption(items: EtfFlowItem[], windowKey: '5d' | '20d', p: Palette): EChartsCoreOption {
  const vals = items.map((x) => (windowKey === '5d' ? x.net_inflow_5d : x.net_inflow_20d));
  return {
    animationDuration: 450,
    grid: { left: 6, right: 8, top: 30, bottom: 8, containLabel: true },
    tooltip: { ...baseTooltip(p), valueFormatter: (v: number) => `${Number(v) >= 0 ? '+' : ''}${Number(v).toFixed(1)} 亿` },
    xAxis: { type: 'category', data: items.map((x) => x.index_name), ...baseAxis(p), splitLine: { show: false } },
    yAxis: {
      type: 'value',
      ...baseAxis(p),
      name: '亿元',
      nameGap: 8,
      nameTextStyle: { color: p.ink3, fontSize: 10, align: 'left', padding: [0, 0, 0, -22] },
    },
    series: [
      {
        name: windowKey === '5d' ? '近5日净申赎' : '近20日净申赎',
        type: 'bar',
        barMaxWidth: 26,
        data: vals.map((v) => ({
          value: v,
          itemStyle: { color: v >= 0 ? p.up : p.down, borderRadius: v >= 0 ? [3, 3, 0, 0] : [0, 0, 3, 3] },
        })),
      },
    ],
  };
}

/* ------------------------------------------------------------------ */
/* 4. 月度直接融资（IPO + 再融资）vs 真回购注销 对比柱图                   */
/* ------------------------------------------------------------------ */
export function financingVsBuybackOption(h: FinancingMonthPoint[], p: Palette): EChartsCoreOption {
  const cats = h.map((x) => shortYm(x.month));
  return {
    animationDuration: 500,
    grid: { left: 6, right: 8, top: 40, bottom: 8, containLabel: true },
    legend: { top: 0, left: 0, itemWidth: 10, itemHeight: 8, itemGap: 10, textStyle: { color: p.ink2, fontSize: 10 } },
    tooltip: { ...baseTooltip(p), valueFormatter: (v: number) => `${Number(v).toFixed(1)} 亿` },
    xAxis: { type: 'category', data: cats, ...baseAxis(p), splitLine: { show: false } },
    yAxis: { type: 'value', ...baseAxis(p), axisLabel: { ...baseAxis(p).axisLabel, formatter: (v: number) => `${v}` } },
    series: [
      {
        name: 'IPO',
        type: 'bar',
        stack: 'fin',
        barMaxWidth: 10,
        color: p.warn,
        data: h.map((x) => x.ipo_amount),
      },
      {
        name: '再融资',
        type: 'bar',
        stack: 'fin',
        barMaxWidth: 10,
        color: p.alpha('warn', 0.45),
        data: h.map((x) => x.refinancing_amount),
        itemStyle: { borderRadius: [2, 2, 0, 0] },
      },
      {
        name: '回购注销',
        type: 'bar',
        barMaxWidth: 10,
        color: p.down,
        data: h.map((x) => x.buyback_cancel_amount),
        itemStyle: { borderRadius: [2, 2, 0, 0] },
      },
    ],
  };
}
