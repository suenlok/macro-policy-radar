import type { EChartsCoreOption } from 'echarts/core';
import type { HistoryPoint, MaturityDay } from '../types/liquidity';
import { FONT_NUM, baseAxis, baseTooltip, type Palette } from './palette';
import { fmt } from '../lib/format';

const TAG_COLOR = (p: Palette, tag: string) =>
  tag.includes('年末') || tag.includes('季末') ? p.up : tag.includes('月末') ? p.up : tag.includes('税') ? p.warn : p.ink3;

const keyTag = (tags: string[] = []) =>
  tags.find((t) => t === '年末') ?? tags.find((t) => t === '季末') ?? tags.find((t) => t === '大税期') ?? tags.find((t) => t === '月末') ?? tags.find((t) => t === '税期') ?? tags.find((t) => t === '节前') ?? '';

/* ------------------------------------------------------------------ */
/* 到期压力墙：堆叠柱状图                                               */
/* ------------------------------------------------------------------ */
/** 30 天模式下挑选不重叠的 X 轴刻度：每个连续标签段只标 1 个代表日（优先到期额最大日），且任意两个刻度至少隔 3 根柱子 */
function pickDenseTicks(wall: MaturityDay[], minGap = 4): Set<number> {
  const picked: number[] = [];
  const farEnough = (i: number) => picked.every((j) => Math.abs(i - j) >= minGap);

  // 1. 连续同标签段取代表日（如 4 天连续「大税期」只标到期峰值那一天）
  let i = 0;
  while (i < wall.length) {
    const t = keyTag(wall[i].tags);
    if (!t) {
      i++;
      continue;
    }
    let best = i;
    let j = i + 1;
    while (j < wall.length && keyTag(wall[j].tags) === t) {
      if (wall[j].total_due > wall[best].total_due) best = j;
      j++;
    }
    if (farEnough(best)) picked.push(best);
    i = j;
  }

  // 2. 其余空档按固定步长补齐日期刻度
  for (let k = 0; k < wall.length; k++) {
    if (farEnough(k)) picked.push(k);
  }
  return new Set(picked);
}

export function maturityWallOption(wall: MaturityDay[], p: Palette, selected: number | null): EChartsCoreOption {
  const cats = wall.map((w) => w.date);
  const dim = (i: number) => selected !== null && selected !== i;
  const bar = (key: 'reverse_repo_due' | 'mlf_due' | 'outright_due', color: string) =>
    wall.map((w, i) => ({
      value: Math.round((w[key] ?? 0) as number),
      itemStyle: { color, opacity: dim(i) ? 0.28 : 1 },
    }));
  const dense = wall.length > 12;
  const denseTicks = dense ? pickDenseTicks(wall, 4) : null;
  const bands = wall
    .map((w, i) => ({ w, i }))
    .filter(({ w }) => w.is_tax_period_or_month_end)
    .map(({ w }) => [{ xAxis: w.date, itemStyle: { color: TAG_COLOR(p, keyTag(w.tags)), opacity: p.isDark ? 0.1 : 0.07 } }, { xAxis: w.date }]);

  return {
    animationDuration: 500,
    grid: { left: 6, right: 8, top: 48, bottom: dense ? 16 : 14, containLabel: true },
    legend: {
      top: 0,
      left: 0,
      itemWidth: 10,
      itemHeight: 10,
      itemGap: 10,
      icon: 'roundRect',
      textStyle: { color: p.ink2, fontSize: 10 },
    },
    tooltip: {
      ...baseTooltip(p),
      axisPointer: { type: 'shadow', shadowStyle: { color: p.alpha('accent', 0.06) } },
      formatter: (items: any[]) => {
        const i = items[0]?.dataIndex ?? 0;
        const w = wall[i];
        const rows = items
          .filter((it) => it.value > 0)
          .map((it) => `<div style="display:flex;justify-content:space-between;gap:16px">${it.marker}${it.seriesName}<b style="font-variant-numeric:tabular-nums">${fmt.amt(it.value)}</b></div>`)
          .join('');
        const tags = (w.tags ?? []).join(' · ');
        return `<div style="font-weight:600;margin-bottom:4px">${fmt.mdSlash(w.date)} ${w.weekday}${tags ? ` <span style="color:${p.warn}">${tags}</span>` : ''}</div>${rows || '<span style="opacity:.6">无到期</span>'}<div style="margin-top:4px;opacity:.7">合计 ${fmt.amt(w.total_due)} 亿</div>`;
      },
    },
    xAxis: {
      type: 'category',
      data: cats,
      ...baseAxis(p),
      splitLine: { show: false },
      axisLabel: {
        interval: dense ? (idx: number) => denseTicks!.has(idx) : 0,
        hideOverlap: true,
        fontFamily: FONT_NUM,
        color: p.ink3,
        fontSize: 10,
        lineHeight: 15,
        margin: 8,
        formatter: (v: string, idx: number) => {
          const w = wall[idx];
          const tag = keyTag(w?.tags);
          const top = `${fmt.mdSlash(v)}`;
          if (dense) return tag ? `${top}\n{tag|${tag}}` : `${top}`;
          return tag ? `${top}\n{wd|${w.weekday.replace('周', '')}}\n{tag|${tag}}` : `${top}\n{wd|${w.weekday.replace('周', '')}}`;
        },
        rich: {
          wd: { color: p.ink3, fontSize: 9, lineHeight: 13 },
          tag: { color: '#fff', backgroundColor: p.warn, borderRadius: 3, padding: [2, 3], fontSize: 9, fontWeight: 600, lineHeight: 12 },
        },
      },
    },
    yAxis: {
      type: 'value',
      ...baseAxis(p),
      axisLabel: { ...baseAxis(p).axisLabel, formatter: (v: number) => (v >= 10000 ? `${v / 10000}万` : `${v}`) },
      name: '亿元',
      nameGap: 10,
      nameTextStyle: { color: p.ink3, fontSize: 10, align: 'left', padding: [0, 0, 0, -24] },
    },
    series: [
      {
        name: '逆回购到期',
        type: 'bar',
        stack: 'due',
        barMaxWidth: 22,
        color: p.accent,
        data: bar('reverse_repo_due', p.accent),
        markArea: { silent: true, data: bands },
      },
      { name: 'MLF 到期', type: 'bar', stack: 'due', barMaxWidth: 22, color: p.warn, data: bar('mlf_due', p.warn) },
      {
        name: '买断式/其他',
        type: 'bar',
        stack: 'due',
        barMaxWidth: 22,
        color: p.alpha('ink3', 0.75),
        data: bar('outright_due', p.alpha('ink3', 0.75)),
        itemStyle: { borderRadius: [3, 3, 0, 0] },
      },
    ],
  };
}

/* ------------------------------------------------------------------ */
/* DR007 vs OMO 政策利率走廊                                            */
/* ------------------------------------------------------------------ */
export function corridorOption(h: HistoryPoint[], p: Palette, rateOn?: number): EChartsCoreOption {
  const dates = h.map((x) => fmt.mdSlash(x.date));
  const omo = h.map((x) => x.omo_rate_7d);
  const all = h.flatMap((x) => [x.dr007, x.dr001, x.omo_rate_7d + 0.1, rateOn ?? x.dr001]);
  const lo = Math.floor((Math.min(...all) - 0.03) * 20) / 20;
  const hi = Math.ceil((Math.max(...all) + 0.03) * 20) / 20;
  return {
    animationDuration: 600,
    grid: { left: 4, right: 44, top: 52, bottom: 8, containLabel: true },
    legend: { top: 0, left: 0, itemWidth: 12, itemHeight: 3, itemGap: 8, textStyle: { color: p.ink2, fontSize: 10 } },
    tooltip: { ...baseTooltip(p), valueFormatter: (v: number) => `${Number(v).toFixed(4)}%` },
    dataZoom: [{ type: 'inside', minSpan: 20 }],
    xAxis: { type: 'category', data: dates, boundaryGap: false, ...baseAxis(p), splitLine: { show: false } },
    yAxis: { type: 'value', min: lo, max: hi, ...baseAxis(p), axisLabel: { ...baseAxis(p).axisLabel, formatter: (v: number) => v.toFixed(2) } },
    series: [
      {
        name: '±10BP 走廊',
        type: 'line',
        data: omo.map((v) => v - 0.1),
        stack: 'band',
        lineStyle: { opacity: 0 },
        symbol: 'none',
        silent: true,
        tooltip: { show: false },
      },
      {
        name: '±10BP 走廊',
        type: 'line',
        data: omo.map(() => 0.2),
        stack: 'band',
        lineStyle: { opacity: 0 },
        symbol: 'none',
        areaStyle: { color: p.alpha('accent', p.isDark ? 0.12 : 0.08) },
        silent: true,
        tooltip: { show: false },
      },
      {
        name: '7D OMO',
        type: 'line',
        step: 'middle',
        data: omo,
        symbol: 'none',
        lineStyle: { color: p.ink2, width: 1.4, type: [6, 4] },
        itemStyle: { color: p.ink2 },
      },
      ...(rateOn
        ? [
            {
              name: '隔夜 OMO',
              type: 'line',
              data: h.map(() => rateOn),
              symbol: 'none',
              lineStyle: { color: p.ink3, width: 1, type: [2, 3] },
              itemStyle: { color: p.ink3 },
            },
          ]
        : []),
      {
        name: 'DR001',
        type: 'line',
        data: h.map((x) => x.dr001),
        symbol: 'none',
        smooth: 0.2,
        lineStyle: { color: p.alpha('down', 0.85), width: 1.3 },
        itemStyle: { color: p.down },
      },
      {
        name: 'DR007',
        type: 'line',
        data: h.map((x) => x.dr007),
        symbol: 'none',
        smooth: 0.2,
        lineStyle: { color: p.up, width: 2 },
        itemStyle: { color: p.up },
        endLabel: { show: true, formatter: (v: any) => Number(v.value).toFixed(3), color: p.up, fontSize: 10, fontFamily: FONT_NUM },
      },
    ],
  };
}

/* ------------------------------------------------------------------ */
/* R007 − DR007 流动性分层（双轴）                                      */
/* ------------------------------------------------------------------ */
export function layerOption(h: HistoryPoint[], p: Palette, alertBp: number): EChartsCoreOption {
  const dates = h.map((x) => fmt.mdSlash(x.date));
  const maxBp = Math.max(alertBp * 1.22, ...h.map((x) => x.r007_minus_dr007_bp * 1.15));
  const bpTop = Math.ceil(maxBp / 10) * 10;
  return {
    animationDuration: 600,
    grid: { left: 4, right: 6, top: 40, bottom: 8, containLabel: true },
    legend: { top: 0, left: 0, itemWidth: 11, itemHeight: 7, itemGap: 10, textStyle: { color: p.ink2, fontSize: 10 } },
    tooltip: baseTooltip(p),
    dataZoom: [{ type: 'inside', minSpan: 20 }],
    xAxis: { type: 'category', data: dates, ...baseAxis(p), splitLine: { show: false } },
    yAxis: [
      { type: 'value', scale: true, ...baseAxis(p), axisLabel: { ...baseAxis(p).axisLabel, formatter: (v: number) => v.toFixed(2) } },
      { type: 'value', min: 0, max: bpTop, interval: bpTop <= 50 ? 10 : undefined, ...baseAxis(p), splitLine: { show: false }, axisLabel: { ...baseAxis(p).axisLabel, formatter: '{value}bp' } },
    ],
    series: [
      {
        name: '分层利差',
        color: p.warn,
        type: 'bar',
        yAxisIndex: 1,
        barMaxWidth: 6,
        data: h.map((x) => ({
          value: x.r007_minus_dr007_bp,
          itemStyle: { color: x.r007_minus_dr007_bp >= alertBp ? p.up : p.alpha('warn', 0.55), borderRadius: [2, 2, 0, 0] },
        })),
        tooltip: { valueFormatter: (v: number) => `${Number(v).toFixed(1)} BP` },
        markLine: {
          silent: true,
          symbol: 'none',
          lineStyle: { color: p.up, type: 'dashed', width: 1 },
          label: {
            formatter: `红线 ${alertBp}bp`,
            color: p.up,
            fontSize: 10,
            backgroundColor: p.surface,
            borderRadius: 3,
            padding: [1, 4],
            position: 'insideStartTop',
            distance: [4, 4],
          },
          data: [{ yAxis: alertBp }],
        },
      },
      {
        name: 'R007',
        type: 'line',
        data: h.map((x) => x.r007),
        symbol: 'none',
        smooth: 0.2,
        lineStyle: { color: p.warn, width: 1.6 },
        itemStyle: { color: p.warn },
        tooltip: { valueFormatter: (v: number) => `${Number(v).toFixed(4)}%` },
      },
      {
        name: 'DR007',
        type: 'line',
        data: h.map((x) => x.dr007),
        symbol: 'none',
        smooth: 0.2,
        lineStyle: { color: p.accent, width: 1.6 },
        itemStyle: { color: p.accent },
        tooltip: { valueFormatter: (v: number) => `${Number(v).toFixed(4)}%` },
      },
    ],
  };
}

/* ------------------------------------------------------------------ */
/* 净投放柱 + 10Y 国债收益率（双轴）                                     */
/* ------------------------------------------------------------------ */
export function netInjectionOption(h: HistoryPoint[], p: Palette): EChartsCoreOption {
  const dates = h.map((x) => fmt.mdSlash(x.date));
  return {
    animationDuration: 600,
    grid: { left: 4, right: 6, top: 40, bottom: 8, containLabel: true },
    legend: { top: 0, left: 0, itemWidth: 11, itemHeight: 7, itemGap: 10, textStyle: { color: p.ink2, fontSize: 10 } },
    tooltip: baseTooltip(p),
    dataZoom: [{ type: 'inside', minSpan: 20 }],
    xAxis: { type: 'category', data: dates, ...baseAxis(p), splitLine: { show: false } },
    yAxis: [
      {
        type: 'value',
        ...baseAxis(p),
        axisLabel: { ...baseAxis(p).axisLabel, formatter: (v: number) => (Math.abs(v) >= 10000 ? `${v / 10000}万` : `${v}`) },
      },
      { type: 'value', scale: true, ...baseAxis(p), splitLine: { show: false }, axisLabel: { ...baseAxis(p).axisLabel, formatter: (v: number) => v.toFixed(2) } },
    ],
    series: [
      {
        name: '净投放(亿)',
        color: p.up,
        type: 'bar',
        barMaxWidth: 8,
        data: h.map((x) => ({
          value: x.net_injection,
          itemStyle: { color: x.net_injection >= 0 ? p.up : p.down, borderRadius: x.net_injection >= 0 ? [2, 2, 0, 0] : [0, 0, 2, 2] },
        })),
        tooltip: { valueFormatter: (v: number) => `${fmt.amt(Number(v), true)} 亿` },
      },
      {
        name: '10Y 国债',
        type: 'line',
        yAxisIndex: 1,
        data: h.map((x) => x.cgb_10y),
        symbol: 'none',
        smooth: 0.25,
        lineStyle: { color: p.navy === p.ink ? p.accent : p.isDark ? p.accent : p.navy, width: 1.8 },
        itemStyle: { color: p.isDark ? p.accent : p.navy },
        tooltip: { valueFormatter: (v: number) => `${Number(v).toFixed(4)}%` },
      },
    ],
  };
}

/* ------------------------------------------------------------------ */
/* 迷你走势（指标卡 sparkline）                                          */
/* ------------------------------------------------------------------ */
export function sparkOption(values: number[], color: string, fill: string): EChartsCoreOption {
  return {
    animation: false,
    grid: { left: 0, right: 0, top: 2, bottom: 2 },
    xAxis: { type: 'category', show: false, boundaryGap: false, data: values.map((_, i) => i) },
    yAxis: { type: 'value', show: false, scale: true },
    series: [
      {
        type: 'line',
        data: values,
        symbol: 'none',
        smooth: 0.3,
        lineStyle: { color, width: 1.4 },
        areaStyle: { color: fill },
        silent: true,
      },
    ],
  };
}

/* ------------------------------------------------------------------ */
/* 详情页通用折线（GC001 / 国债收益率 等）                               */
/* ------------------------------------------------------------------ */
export interface LineSpec {
  name: string;
  values: number[];
  color: string;
  width?: number;
  dashed?: boolean;
  endLabel?: boolean;
}

export function metricLineOption(dates: string[], lines: LineSpec[], p: Palette, digits = 3, unit = '%'): EChartsCoreOption {
  const all = lines.flatMap((l) => l.values).filter((v) => Number.isFinite(v));
  const span = Math.max(...all) - Math.min(...all) || 0.1;
  const lo = Math.min(...all) - span * 0.12;
  const hi = Math.max(...all) + span * 0.12;
  return {
    animationDuration: 500,
    grid: { left: 4, right: lines.some((l) => l.endLabel) ? 46 : 8, top: lines.length > 1 ? 34 : 14, bottom: 6, containLabel: true },
    legend: lines.length > 1 ? { top: 0, left: 0, itemWidth: 12, itemHeight: 3, itemGap: 10, textStyle: { color: p.ink2, fontSize: 10 } } : { show: false },
    tooltip: { ...baseTooltip(p), valueFormatter: (v: number) => `${Number(v).toFixed(digits)}${unit}` },
    dataZoom: [{ type: 'inside', minSpan: 20 }],
    xAxis: { type: 'category', data: dates.map((d) => fmt.mdSlash(d)), boundaryGap: false, ...baseAxis(p), splitLine: { show: false } },
    yAxis: {
      type: 'value',
      min: lo,
      max: hi,
      ...baseAxis(p),
      axisLabel: { ...baseAxis(p).axisLabel, formatter: (v: number) => v.toFixed(digits > 2 ? 2 : digits) },
    },
    series: lines.map((l) => ({
      name: l.name,
      type: 'line',
      data: l.values,
      symbol: 'none',
      smooth: 0.2,
      lineStyle: { color: l.color, width: l.width ?? 1.8, type: l.dashed ? [5, 4] : 'solid' },
      itemStyle: { color: l.color },
      ...(l.endLabel
        ? {
            labelLayout: { hideOverlap: true },
            endLabel: { show: true, formatter: (v: any) => Number(v.value).toFixed(digits), color: l.color, fontSize: 10, fontFamily: FONT_NUM },
          }
        : {}),
    })),
  };
}
