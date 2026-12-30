import { useEffect, useRef } from 'react';
import * as echarts from 'echarts/core';
import { BarChart, LineChart, RadarChart } from 'echarts/charts';
import {
  GridComponent,
  RadarComponent,
  TooltipComponent,
  LegendComponent,
  MarkLineComponent,
  MarkAreaComponent,
  MarkPointComponent,
  DataZoomComponent,
  AxisPointerComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type { EChartsCoreOption, ECharts } from 'echarts/core';

echarts.use([
  BarChart,
  LineChart,
  RadarChart,
  GridComponent,
  RadarComponent,
  TooltipComponent,
  LegendComponent,
  MarkLineComponent,
  MarkAreaComponent,
  MarkPointComponent,
  DataZoomComponent,
  AxisPointerComponent,
  CanvasRenderer,
]);

export interface EChartClickParams {
  dataIndex: number;
  seriesName?: string;
  name?: string;
}

interface Props {
  option: EChartsCoreOption;
  height: number;
  onClick?: (p: EChartClickParams) => void;
  className?: string;
  /** 用于主题切换时强制重建 */
  themeKey?: string;
  ariaLabel?: string;
}

/** 轻量 ECharts 封装：按需引入、ResizeObserver 自适应、点击回调（含柱状图空白区域） */
export function EChart({ option, height, onClick, className, themeKey, ariaLabel }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<ECharts | null>(null);
  const clickRef = useRef(onClick);
  clickRef.current = onClick;

  useEffect(() => {
    if (!ref.current) return;
    const chart = echarts.init(ref.current, undefined, { renderer: 'canvas', devicePixelRatio: Math.min(window.devicePixelRatio || 2, 3) });
    chartRef.current = chart;
    chart.on('click', (p) => {
      const pp = p as unknown as EChartClickParams;
      clickRef.current?.({ dataIndex: pp.dataIndex, seriesName: pp.seriesName, name: pp.name });
    });
    // 点击柱子之间的空白也能命中对应类目
    chart.getZr().on('click', (e) => {
      if (e.target) return;
      const pt = [e.offsetX, e.offsetY];
      if (!chart.containPixel('grid', pt)) return;
      const idx = chart.convertFromPixel({ seriesIndex: 0 }, pt) as number[] | number;
      const i = Array.isArray(idx) ? idx[0] : idx;
      if (typeof i === 'number' && i >= 0) clickRef.current?.({ dataIndex: Math.round(i) });
    });
    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, [themeKey]);

  useEffect(() => {
    chartRef.current?.setOption(option, { notMerge: true, lazyUpdate: true });
  }, [option, themeKey]);

  return <div ref={ref} className={className} style={{ height, width: '100%' }} role="img" aria-label={ariaLabel} />;
}
