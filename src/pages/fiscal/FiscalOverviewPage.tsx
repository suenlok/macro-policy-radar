import { useMemo, useState } from 'react';
import type { FiscalLoadOrigin, FiscalSnapshot } from '../../types/fiscal';
import type { FiscalAlertHit } from '../../lib/fiscalAlerts';
import { EChart } from '../../components/EChart';
import { DetailPage, Explain, KVList, StatGrid } from '../../components/DetailPage';
import { SectionTitle, Segmented } from '../../components/ui';
import { IconChevron, IconInfo } from '../../components/Icons';
import { fiscalDeficitOption, fiscalLandSalesOption, fiscalTaxVsNonTaxOption } from '../../charts/fiscalOptions';
import { readPalette } from '../../charts/palette';
import { fmt, toneClass } from '../../lib/format';
import { useSettings } from '../../hooks/useSettings';

type TrendTab = 'tax' | 'land' | 'deficit';
type DetailKind = 'books' | 'quality' | 'sources';

const ORIGIN_SHORT: Record<FiscalLoadOrigin, string> = {
  remote: '远程',
  custom: '自定义',
  cache: '缓存',
  bundled: '内置',
};

const fmtYi = (v: number) => (Math.abs(v) >= 10000 ? `${(v / 10000).toFixed(2)}万亿` : `${fmt.amt(v)}亿`);
const fmtYoy = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%`;

export function FiscalOverviewPage({
  data,
  origin,
  fetchedAt,
  alerts,
  onNavigateReport,
}: {
  data: FiscalSnapshot;
  origin: FiscalLoadOrigin | null;
  fetchedAt: string | null;
  alerts: FiscalAlertHit[];
  onNavigateReport: () => void;
}) {
  const { isDark, settings } = useSettings();
  const [trend, setTrend] = useState<TrendTab>('tax');
  const [detail, setDetail] = useState<DetailKind | null>(null);
  const themeKey = `fiscal-${isDark}-${settings.colors}`;
  const palette = useMemo(() => readPalette(), [themeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const { meta, national_overview: ov, national_history_24m: hist } = data;
  const scissor = ov.scissor_gap_pp ?? Number((ov.tax_rev_yoy - ov.non_tax_yoy).toFixed(1));
  const mainTaxes = ov.tax_breakdown.slice(0, 4);

  const chartOption = useMemo(() => {
    if (trend === 'tax') return fiscalTaxVsNonTaxOption(hist, palette);
    if (trend === 'land') return fiscalLandSalesOption(hist, palette);
    return fiscalDeficitOption(hist, palette);
  }, [trend, hist, palette]);

  const qualityBadge =
    ov.non_tax_share >= 22
      ? { label: '非税偏高', cls: 'chip-warn' }
      : scissor >= 0
        ? { label: '税收修复', cls: 'chip-down' }
        : { label: '非税托底', cls: 'chip-warn' };

  return (
    <div className="space-y-3 pb-6 pt-3">
      {/* 顶部统计期与更新时间戳 */}
      <div className="num flex items-center justify-between gap-2 text-2xs text-ink-3 animate-fade-up">
        <span className="truncate">
          统计期 <b className="font-semibold text-ink-2">{meta.latest_period}</b>
        </span>
        <span className="shrink-0 whitespace-nowrap">{fmt.bjDateTime(meta.updated_at)} 更新</span>
      </div>

      {meta.data_source_status === 'fallback' && (
        <button type="button" onClick={() => setDetail('sources')} className="pressable flex w-full items-center gap-2 rounded-xl bg-warn/10 px-3 py-2 text-left text-xs text-warn">
          <IconInfo size={15} className="shrink-0" />
          <span className="min-w-0 flex-1 truncate">当前为离线基线数据，点击查看数据源口径</span>
          <IconChevron size={14} className="shrink-0" />
        </button>
      )}

      {alerts.length > 0 && (
        <button type="button" id="fiscal-alert-banner" onClick={onNavigateReport} className="pressable flex w-full items-center gap-2 rounded-xl bg-up/10 px-3 py-2 text-left text-xs text-up">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-up" />
          <span className="min-w-0 flex-1 truncate font-medium">{alerts[0].message}</span>
          {alerts.length > 1 && <span className="chip-up shrink-0">+{alerts.length - 1}</span>}
          <IconChevron size={15} className="shrink-0" />
        </button>
      )}

      {/* 双本账核心仪表卡：点击进入两本账详情 */}
      <button
        type="button"
        id="fiscal-books-card"
        onClick={() => setDetail('books')}
        className="dark pressable relative block w-full overflow-hidden rounded-[18px] bg-[#14284B] text-left text-ink shadow-lift animate-fade-up dark:bg-[#0b172c]"
      >
        <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full border border-white/[0.06]" />
        <div className="relative px-4 pb-3.5 pt-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="eyebrow truncate !text-ink-2">第一本账 · 一般公共预算</span>
            <span className="flex shrink-0 items-center gap-0.5 text-2xs text-ink-3">
              两本账明细
              <IconChevron size={13} />
            </span>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <p className="text-2xs text-ink-3">预算收入累计</p>
              <div className="mt-0.5 flex items-baseline gap-1.5">
                <span className="num truncate text-[22px] font-semibold leading-tight tracking-tight">{fmtYi(ov.general_rev_ytd)}</span>
              </div>
              <div className="mt-1 flex items-center justify-between gap-1 text-2xs">
                <span className={`num font-semibold ${toneClass(ov.general_rev_yoy)}`}>{fmtYoy(ov.general_rev_yoy)}</span>
                <span className="num text-ink-3">进度 {ov.general_rev_progress.toFixed(1)}%</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, ov.general_rev_progress)}%` }} />
              </div>
            </div>

            <div className="min-w-0">
              <p className="text-2xs text-ink-3">预算支出累计</p>
              <div className="mt-0.5 flex items-baseline gap-1.5">
                <span className="num truncate text-[22px] font-semibold leading-tight tracking-tight">{fmtYi(ov.general_exp_ytd)}</span>
              </div>
              <div className="mt-1 flex items-center justify-between gap-1 text-2xs">
                <span className={`num font-semibold ${toneClass(ov.general_exp_yoy)}`}>{fmtYoy(ov.general_exp_yoy)}</span>
                <span className="num text-ink-3">进度 {ov.general_exp_progress.toFixed(1)}%</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full bg-warn" style={{ width: `${Math.min(100, ov.general_exp_progress)}%` }} />
              </div>
            </div>
          </div>

          {/* 第二本账：政府性基金与卖地收入 */}
          <div className="mt-3.5 border-t border-white/10 pt-3">
            <div className="flex items-center justify-between gap-2">
              <span className="eyebrow truncate !text-ink-2">第二本账 · 政府性基金与卖地</span>
              <span className="num shrink-0 text-2xs text-ink-3">广义差额 {fmtYi(ov.broad_deficit_ytd)}</span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2.5">
              <div className="min-w-0 rounded-xl bg-white/[0.05] px-2.5 py-2">
                <p className="truncate text-2xs text-ink-3">政府性基金收入</p>
                <div className="mt-0.5 flex items-baseline justify-between gap-1">
                  <span className="num text-[14px] font-semibold">{fmtYi(ov.fund_rev_ytd)}</span>
                  <span className={`num shrink-0 text-2xs font-semibold ${toneClass(ov.fund_rev_yoy)}`}>{fmtYoy(ov.fund_rev_yoy)}</span>
                </div>
              </div>
              <div className="min-w-0 rounded-xl bg-white/[0.05] px-2.5 py-2">
                <p className="truncate text-2xs text-ink-3">国有土地出让收入</p>
                <div className="mt-0.5 flex items-baseline justify-between gap-1">
                  <span className="num text-[14px] font-semibold">{fmtYi(ov.land_sales_ytd)}</span>
                  <span className={`num shrink-0 text-2xs font-semibold ${toneClass(ov.land_sales_yoy)}`}>{fmtYoy(ov.land_sales_yoy)}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </button>

      {/* 财政质量体检条（核心洞察） */}
      <button type="button" id="fiscal-quality-card" onClick={() => setDetail('quality')} className="card card-pad pressable block w-full text-left animate-fade-up">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="truncate text-[13px] font-semibold">财政质量体检</h2>
            <span className={qualityBadge.cls}>{qualityBadge.label}</span>
          </div>
          <span className="flex shrink-0 items-center gap-0.5 text-2xs text-ink-3">
            五大税种
            <IconChevron size={13} />
          </span>
        </div>

        <div className="mt-2.5 grid grid-cols-3 gap-2 rounded-xl bg-sunken/70 px-3 py-2">
          <div className="min-w-0">
            <p className="truncate text-2xs text-ink-3">税收同比</p>
            <p className={`num truncate text-[15px] font-semibold ${toneClass(ov.tax_rev_yoy)}`}>{fmtYoy(ov.tax_rev_yoy)}</p>
          </div>
          <div className="min-w-0 text-center">
            <p className="truncate text-2xs text-ink-3">非税同比</p>
            <p className={`num truncate text-[15px] font-semibold ${toneClass(ov.non_tax_yoy)}`}>{fmtYoy(ov.non_tax_yoy)}</p>
          </div>
          <div className="min-w-0 text-right">
            <p className="truncate text-2xs text-ink-3">剪刀差</p>
            <p className={`num truncate text-[15px] font-semibold ${scissor >= 0 ? 'text-down' : 'text-warn'}`}>
              {scissor > 0 ? '+' : ''}
              {scissor.toFixed(1)}pt
            </p>
          </div>
        </div>

        {/* 非税收入占比条 */}
        <div className="mt-2.5">
          <div className="flex items-center justify-between text-2xs">
            <span className="text-ink-3">税收 {(100 - ov.non_tax_share).toFixed(1)}% · 非税占比</span>
            <span className={`num font-semibold ${ov.non_tax_share >= 22 ? 'text-warn' : 'text-ink'}`}>{ov.non_tax_share.toFixed(1)}%</span>
          </div>
          <div className="mt-1 flex h-2 overflow-hidden rounded-full bg-sunken">
            <div className="h-full bg-accent" style={{ width: `${Math.max(0, 100 - ov.non_tax_share)}%` }} />
            <div className="h-full bg-warn" style={{ width: `${Math.min(100, ov.non_tax_share)}%` }} />
          </div>
        </div>

        {/* 4 大主力税种增速小卡片 */}
        <div className="mt-3 grid grid-cols-2 gap-2">
          {mainTaxes.map((t) => (
            <div key={t.name} className="min-w-0 rounded-xl border border-line/70 bg-bg/60 px-2.5 py-2">
              <div className="flex items-center justify-between gap-1">
                <span className="truncate text-2xs font-medium text-ink-2">{t.name}</span>
                <span className={`num shrink-0 text-xs font-semibold ${toneClass(t.yoy)}`}>{fmtYoy(t.yoy)}</span>
              </div>
              {t.amount_ytd !== undefined && <p className="num mt-0.5 truncate text-2xs text-ink-3">{fmt.amt(t.amount_ytd)} 亿</p>}
            </div>
          ))}
        </div>
      </button>

      {/* 近 24 个月趋势折线图 */}
      <section className="card px-3 pb-3 pt-3 animate-fade-up">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <h2 className="truncate text-[13px] font-semibold">近 24 个月财政趋势</h2>
            <p className="truncate text-2xs text-ink-3">支持双指缩放 · 点击查看月度数值</p>
          </div>
          <Segmented
            id="fiscal-trend-seg"
            value={trend}
            onChange={setTrend}
            options={[
              { value: 'tax', label: '税/非税' },
              { value: 'land', label: '卖地同比' },
              { value: 'deficit', label: '广义缺口' },
            ]}
          />
        </div>
        <EChart option={chartOption} height={240} themeKey={`${themeKey}-${trend}`} ariaLabel="全国财政近24个月趋势图" />
      </section>

      {/* 数据源入口 */}
      <button type="button" id="fiscal-sources-card" onClick={() => setDetail('sources')} className="card pressable flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-2xs text-ink-3">
        <span className="flex min-w-0 items-center gap-2">
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${meta.data_source_status === 'live' ? 'bg-down' : 'bg-warn'}`} />
          <span className="truncate">
            数据源 · {origin ? ORIGIN_SHORT[origin] : '本地'}
            {fetchedAt ? ` · ${fmt.bjTime(fetchedAt)}` : ''}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-0.5 text-ink-2">
          口径与状态
          <IconChevron size={13} />
        </span>
      </button>

      {/* 二级详情页 */}
      <DetailPage
        open={detail !== null}
        onClose={() => setDetail(null)}
        title={detail === 'books' ? '全国财政两本账明细' : detail === 'quality' ? '税收与非税质量体检' : '财政数据源与口径'}
        sub={meta.latest_period}
      >
        {detail === 'books' && (
          <>
            <StatGrid
              items={[
                { label: '一般收入进度', value: `${ov.general_rev_progress.toFixed(1)}%` },
                { label: '一般支出进度', value: `${ov.general_exp_progress.toFixed(1)}%` },
                { label: '广义收支差额', value: fmtYi(ov.broad_deficit_ytd), tone: 'text-warn' },
              ]}
            />
            <KVList
              rows={[
                { k: '一般公共预算收入', hint: `同比 ${fmtYoy(ov.general_rev_yoy)}`, v: `${fmt.amt(ov.general_rev_ytd)} 亿` },
                { k: '其中：税收收入', hint: `同比 ${fmtYoy(ov.tax_rev_yoy)}`, v: `${fmt.amt(ov.tax_rev_ytd)} 亿` },
                { k: '其中：非税收入', hint: `同比 ${fmtYoy(ov.non_tax_yoy)}`, v: `${fmt.amt(ov.non_tax_rev_ytd)} 亿` },
                { k: '一般公共预算支出', hint: `同比 ${fmtYoy(ov.general_exp_yoy)}`, v: `${fmt.amt(ov.general_exp_ytd)} 亿` },
                { k: '政府性基金收入', hint: `同比 ${fmtYoy(ov.fund_rev_yoy)}`, v: `${fmt.amt(ov.fund_rev_ytd)} 亿` },
                ...(ov.fund_exp_ytd !== undefined ? [{ k: '政府性基金支出', hint: ov.fund_exp_yoy !== undefined ? `同比 ${fmtYoy(ov.fund_exp_yoy)}` : undefined, v: `${fmt.amt(ov.fund_exp_ytd)} 亿` }] : []),
                { k: '国有土地出让收入', hint: `同比 ${fmtYoy(ov.land_sales_yoy)}`, v: `${fmt.amt(ov.land_sales_ytd)} 亿` },
              ]}
            />
            <Explain>
              <p>中国财政核心看「两本账」：第一本账（一般公共预算）以税收为主，反映实体经济景气度；第二本账（政府性基金）约七成来自卖地收入，反映地产周期与基建弹药。</p>
              <p>广义财政收支差额 =（一般预算收入 − 支出）+（政府性基金收入 − 支出），缺口主要依靠国债、地方新增债与超长期特别国债弥补。</p>
            </Explain>
          </>
        )}

        {detail === 'quality' && (
          <>
            <StatGrid
              items={[
                { label: '税收同比', value: fmtYoy(ov.tax_rev_yoy), tone: toneClass(ov.tax_rev_yoy) },
                { label: '非税同比', value: fmtYoy(ov.non_tax_yoy), tone: toneClass(ov.non_tax_yoy) },
                { label: '非税占比', value: `${ov.non_tax_share.toFixed(2)}%` },
              ]}
            />
            <SectionTitle title="五大主要税种累计" sub="按财政部月度公告口径" />
            <KVList
              rows={ov.tax_breakdown.map((t) => ({
                k: t.name,
                hint: t.amount_ytd !== undefined ? `${fmt.amt(t.amount_ytd)} 亿${t.share ? ` · 占税收 ${t.share}%` : ''}` : undefined,
                v: fmtYoy(t.yoy),
                tone: toneClass(t.yoy),
              }))}
            />
            <Explain title="什么是税/非税剪刀差？">
              <p>剪刀差 = 税收同比 − 非税同比。正值扩大意味着企业盈利与流转税改善、财政「含金量」回升；若非税增速持续远高于税收，往往说明地方靠盘活资产与罚没收入托底。</p>
            </Explain>
          </>
        )}

        {detail === 'sources' && (
          <>
            <KVList
              rows={[
                { k: '数据状态', v: meta.data_source_status === 'live' ? '实盘' : '基线模拟', tone: meta.data_source_status === 'live' ? 'text-down' : 'text-warn' },
                { k: '最新统计期', v: meta.latest_period },
                { k: '更新时间', v: fmt.bjDateTime(meta.updated_at) },
              ]}
            />
            <section className="card divide-y hairline overflow-hidden">
              {(meta.sources ?? []).map((s) => (
                <div key={s.key} className="flex items-start gap-2.5 px-4 py-2.5">
                  <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${s.status === 'live' ? 'bg-down' : s.status === 'error' ? 'bg-up' : 'bg-warn'}`} />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium">{s.name}</p>
                    {s.note && <p className="mt-0.5 text-2xs leading-snug text-ink-3">{s.note}</p>}
                  </div>
                  <span className="shrink-0 text-2xs uppercase text-ink-3">{s.status}</span>
                </div>
              ))}
            </section>
            {(meta.notes ?? []).length > 0 && (
              <Explain title="口径说明">
                {meta.notes!.map((n) => (
                  <p key={n}>{n}</p>
                ))}
              </Explain>
            )}
          </>
        )}
      </DetailPage>
    </div>
  );
}
