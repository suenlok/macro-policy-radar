import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { toPng } from 'html-to-image';
import type { LiquiditySnapshot } from '../../types/liquidity';
import type { FiscalSnapshot } from '../../types/fiscal';
import type { BankingSnapshot } from '../../types/banking';
import type { SecuritiesSnapshot } from '../../types/securities';
import type { MainTabKey } from '../../components/Chrome';
import { buildFourLights, buildMacroWebhookText, evaluateMacroRules, type LightTone } from '../../lib/macroAlerts';
import { sendWebhook } from '../../lib/alerts';
import { ensureNotifyPermission, isNative, savePoster, scheduleMorningReminder, sharePoster } from '../../lib/native';
import {
  DEFAULT_DATA_BASE_URL,
  MACRO_RULE_META,
  detectWebhookKind,
  type MacroRule,
  type PosterSections,
  type WebhookKind,
} from '../../lib/storage';
import { useSettings } from '../../hooks/useSettings';
import { POSTER_H, POSTER_W } from '../../components/report/Poster';
import { MacroPoster } from './MacroPoster';
import { SectionTitle, Segmented, Sheet, Toggle, toast } from '../../components/ui';
import { IconBell, IconChevron, IconDownload, IconLink, IconShare } from '../../components/Icons';

const WEBHOOK_LABEL: Record<WebhookKind, string> = {
  feishu: '飞书',
  wecom: '企业微信',
  serverchan: 'Server酱',
  generic: '通用 JSON',
};

const TONE_BADGE: Record<LightTone, { dot: string; chip: string }> = {
  good: { dot: 'bg-down', chip: 'chip-down' },
  neutral: { dot: 'bg-ink-3', chip: 'chip-flat' },
  warn: { dot: 'bg-warn', chip: 'chip-warn' },
  alert: { dot: 'bg-up', chip: 'chip-up' },
};

function Row({ title, desc, right, children }: { title: ReactNode; desc?: ReactNode; right?: ReactNode; children?: ReactNode }) {
  return (
    <div className="px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-[120px]">
          <div className="text-[13.5px] font-medium">{title}</div>
          {desc && <div className="mt-0.5 text-2xs leading-relaxed text-ink-3">{desc}</div>}
        </div>
        {right && <div className="shrink-0">{right}</div>}
      </div>
      {children}
    </div>
  );
}

function Stepper({ rule, onChange }: { rule: MacroRule; onChange: (v: number) => void }) {
  const meta = MACRO_RULE_META[rule.id];
  const [text, setText] = useState(String(rule.threshold));
  useEffect(() => setText(String(rule.threshold)), [rule.threshold]);
  const commit = (v: number) => {
    const n = Math.round(v / meta.step) * meta.step;
    onChange(Number(n.toFixed(1)));
  };
  return (
    <div className={`mt-2.5 flex items-center gap-2 transition-opacity ${rule.enabled ? '' : 'pointer-events-none opacity-40'}`}>
      <button type="button" aria-label="减少阈值" className="pressable h-9 w-9 rounded-lg bg-sunken text-lg text-ink-2" onClick={() => commit(rule.threshold - meta.step)}>
        −
      </button>
      <div className="relative flex-1">
        <input
          id={`macro-rule-${rule.id}`}
          inputMode="decimal"
          className="field num py-2 pr-10 text-center text-[15px] font-semibold"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            const n = Number(text);
            if (Number.isFinite(n)) commit(n);
            else setText(String(rule.threshold));
          }}
        />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-2xs text-ink-3">{meta.unit}</span>
      </div>
      <button type="button" aria-label="增加阈值" className="pressable h-9 w-9 rounded-lg bg-sunken text-lg text-ink-2" onClick={() => commit(rule.threshold + meta.step)}>
        +
      </button>
    </div>
  );
}

function usePosterScale(ref: RefObject<HTMLDivElement | null>) {
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setScale(Math.min(1.25, e.contentRect.width / POSTER_W)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return scale;
}

export function BriefingTab({
  liq,
  fis,
  bnk,
  sec,
  onNavigate,
  onRefreshAll,
}: {
  liq: LiquiditySnapshot | null;
  fis: FiscalSnapshot | null;
  bnk: BankingSnapshot | null;
  sec: SecuritiesSnapshot | null;
  onNavigate: (t: MainTabKey) => void;
  onRefreshAll: () => Promise<void>;
}) {
  const { settings, update, reset } = useSettings();
  const posterRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const scale = usePosterScale(frameRef);

  const [busy, setBusy] = useState<'save' | 'share' | null>(null);
  const [baseDraft, setBaseDraft] = useState(settings.dataBaseUrl);
  const [hookDraft, setHookDraft] = useState(settings.webhookUrl);
  const [testing, setTesting] = useState<'data' | 'hook' | null>(null);
  const [watchOpen, setWatchOpen] = useState(false);

  const { lights, transmissionNote } = useMemo(() => buildFourLights(liq, fis, bnk, sec), [liq, fis, bnk, sec]);
  const hits = useMemo(
    () => evaluateMacroRules(settings.macroRules, settings.watchedProvinces, liq, fis, bnk, sec),
    [settings.macroRules, settings.watchedProvinces, liq, fis, bnk, sec],
  );

  const fileName = `macrofin-brief-${(liq?.meta.trading_date ?? new Date().toISOString().slice(0, 10)).replace(/-/g, '')}.png`;
  const shareText = `宏策雷达 · 每日四维宏策早报｜${transmissionNote}`;

  const renderPoster = useCallback(async () => {
    const node = posterRef.current;
    if (!node) throw new Error('海报未就绪');
    await document.fonts?.ready;
    const opts = { pixelRatio: 3, cacheBust: true, backgroundColor: '#F8FAFC', width: POSTER_W, height: POSTER_H };
    await toPng(node, opts).catch(() => undefined);
    return toPng(node, opts);
  }, []);

  const onSave = async () => {
    setBusy('save');
    try {
      const png = await renderPoster();
      const r = await savePoster(png, fileName);
      toast(`已保存至 ${r.where}`);
    } catch (e) {
      toast(`保存失败：${(e as Error).message}`);
    } finally {
      setBusy(null);
    }
  };

  const onShare = async () => {
    setBusy('share');
    try {
      const png = await renderPoster();
      await sharePoster(png, fileName, shareText);
    } catch (e) {
      const msg = (e as Error).message;
      if (!/cancel|abort/i.test(msg)) toast(`分享失败：${msg}`);
    } finally {
      setBusy(null);
    }
  };

  const toggleSection = (k: keyof PosterSections) => {
    const next = { ...settings.posterSections, [k]: !settings.posterSections[k] };
    if (!Object.values(next).some(Boolean)) return toast('至少保留一个板块');
    update({ posterSections: next });
  };

  const setRule = (id: MacroRule['id'], patch: Partial<MacroRule>) =>
    update({ macroRules: settings.macroRules.map((r) => (r.id === id ? { ...r, ...patch } : r)) });

  const toggleProv = (code: string) => {
    const has = settings.watchedProvinces.includes(code);
    update({ watchedProvinces: has ? settings.watchedProvinces.filter((c) => c !== code) : [...settings.watchedProvinces, code] });
  };

  const saveBaseUrl = async () => {
    const clean = baseDraft.trim().replace(/\/+$/, '');
    if (clean && !/^https?:\/\//.test(clean)) return toast('请输入以 http:// 或 https:// 开头的目录地址');
    setTesting('data');
    try {
      update({ dataBaseUrl: clean, dataUrl: '', fiscalDataUrl: '' });
      await onRefreshAll();
      toast(clean ? '已切换统一数据源 Base URL 并刷新四板块' : '已恢复默认数据源');
    } finally {
      setTesting(null);
    }
  };

  const testWebhook = async () => {
    const url = hookDraft.trim();
    if (!/^https?:\/\//.test(url)) return toast('请输入有效的 Webhook 地址');
    setTesting('hook');
    try {
      const text = buildMacroWebhookText(lights, transmissionNote, hits);
      await sendWebhook(url, settings.webhookKind, text);
      update({ webhookUrl: url });
      toast('四维宏策测试消息已发送');
    } catch (e) {
      toast(`发送失败：${(e as Error).message}${isNative() ? '' : '（浏览器可能被 CORS 拦截）'}`);
    } finally {
      setTesting(null);
    }
  };

  const secButtons: { key: keyof PosterSections; label: string }[] = [
    { key: 'liquidity', label: '央行' },
    { key: 'fiscal', label: '财政' },
    { key: 'banking', label: '银行' },
    { key: 'securities', label: '证券' },
  ];

  return (
    <div className="animate-fade-up pb-6">
      {/* —— 1. 四维宏观状态灯总览 —— */}
      <SectionTitle title="四维宏观状态灯" sub="点击任意象限直达对应监控板块" />
      <div className="grid grid-cols-2 gap-2.5">
        {lights.map((l) => {
          const st = TONE_BADGE[l.tone];
          return (
            <button
              key={l.key}
              type="button"
              id={`light-${l.key}`}
              onClick={() => onNavigate(l.key)}
              className="card pressable flex min-w-0 flex-col overflow-hidden px-3 py-2.5 text-left"
            >
              <div className="flex w-full items-center justify-between gap-1">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${st.dot}`} />
                  <span className="truncate text-xs font-semibold">{l.name}</span>
                </span>
                <IconChevron size={12} className="shrink-0 text-ink-3" />
              </div>
              <div className="num mt-1.5 text-[14px] font-semibold leading-tight tracking-tight text-ink">{l.metric}</div>
              <div className="mt-1.5 flex items-center gap-1.5">
                <span className={st.chip}>{l.status}</span>
              </div>
              <p className="num mt-1.5 text-2xs leading-snug text-ink-3">{l.summary}</p>
            </button>
          );
        })}
      </div>

      <section className="card card-pad mt-2.5 text-xs leading-relaxed text-ink-2">
        <span className="eyebrow mr-1.5 text-accent">传导点评</span>
        {transmissionNote}
      </section>

      {/* —— 2. 自定义四维早报海报 —— */}
      <SectionTitle title="每日四维宏策早报" sub="自由勾选板块 · 9:16 竖版 1080×1920 高清导出" />
      <div className="mb-2.5 flex flex-wrap gap-1.5">
        {secButtons.map((b) => {
          const on = settings.posterSections[b.key];
          return (
            <button
              key={b.key}
              type="button"
              id={`poster-sec-${b.key}`}
              onClick={() => toggleSection(b.key)}
              className={`pressable rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                on ? 'bg-navy text-white dark:bg-accent dark:text-[#06101c]' : 'bg-sunken text-ink-3'
              }`}
            >
              {on ? '✓ ' : '+ '}
              {b.label}
            </button>
          );
        })}
      </div>

      <div ref={frameRef} className="mx-auto w-full max-w-[400px]">
        <div className="relative overflow-hidden rounded-2xl shadow-lift ring-1 ring-line" style={{ height: POSTER_H * scale }}>
          <div className="absolute left-0 top-0 origin-top-left" style={{ transform: `scale(${scale})` }}>
            <MacroPoster ref={posterRef} liq={liq} fis={fis} bnk={bnk} sec={sec} sections={settings.posterSections} lights={lights} transmissionNote={transmissionNote} />
          </div>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <button type="button" id="btn-save-macro-poster" className="btn-ghost" disabled={!!busy} onClick={onSave}>
          <IconDownload size={17} />
          {busy === 'save' ? '生成中…' : '保存相册'}
        </button>
        <button type="button" id="btn-share-macro-poster" className="btn-primary" disabled={!!busy} onClick={onShare}>
          <IconShare size={17} />
          {busy === 'share' ? '生成中…' : '一键分享'}
        </button>
      </div>

      {/* —— 3. 跨板块红线阈值预警 —— */}
      <SectionTitle
        title="跨板块红线预警"
        sub="本地持久化 · 覆盖货币 / 财政 / 银行 / 证券"
        right={hits.length ? <span className="chip-up">{hits.length} 条触发</span> : <span className="chip-flat">未触发</span>}
      />
      {hits.length > 0 && (
        <div className="card mb-2.5 border-up/30 px-4 py-3">
          {hits.map((h) => (
            <div key={h.rule} className="flex items-start gap-2 py-0.5 text-xs">
              <span className="chip-up mt-px shrink-0">{h.sector}</span>
              <span className="text-ink-2">{h.message}</span>
            </div>
          ))}
        </div>
      )}

      <div className="card divide-y divide-line/70 overflow-hidden">
        {fis && (
          <Row
            title="关注省份列表"
            desc={`当前已关注 ${settings.watchedProvinces.length} 省（用于财政非税红线）`}
            right={
              <button type="button" id="btn-watch-provs" onClick={() => setWatchOpen(true)} className="text-xs font-semibold text-accent">
                管理关注省
              </button>
            }
          />
        )}
        {settings.macroRules.map((r) => {
          const meta = MACRO_RULE_META[r.id];
          return (
            <Row
              key={r.id}
              title={
                <span className="flex items-center gap-1.5">
                  <span className="chip-flat">{meta.sector}</span>
                  <span>{meta.title}</span>
                </span>
              }
              desc={meta.desc}
              right={<Toggle id={`macro-toggle-${r.id}`} label={meta.title} checked={r.enabled} onChange={(v) => setRule(r.id, { enabled: v })} />}
            >
              <Stepper rule={r} onChange={(v) => setRule(r.id, { threshold: v })} />
            </Row>
          );
        })}
        <Row
          title={<span className="flex items-center gap-1.5"><IconBell size={15} />触发红线时本地通知</span>}
          desc="工作日 9:25 提醒与跨板块红线共用"
          right={
            <Toggle
              id="macro-local-notify"
              label="本地通知"
              checked={settings.localNotify}
              onChange={async (v) => {
                if (v && !(await ensureNotifyPermission())) return toast('通知权限被拒绝');
                update({ localNotify: v });
              }}
            />
          }
        />
        <Row
          title="工作日 9:25 早报提醒"
          desc="周一至周五 9:25 本地推送"
          right={
            <Toggle
              id="macro-morning"
              label="早报提醒"
              checked={settings.morningReminder}
              onChange={async (v) => {
                if (v && !(await ensureNotifyPermission())) return toast('通知权限被拒绝');
                await scheduleMorningReminder(v).catch(() => undefined);
                update({ morningReminder: v });
                toast(v ? (isNative() ? '已开启工作日 9:25 提醒' : '仅在 Android App 内生效') : '已关闭提醒');
              }}
            />
          }
        />
      </div>

      {/* —— 4. 统一数据源 Base URL & Webhook —— */}
      <SectionTitle title="数据源与推送" sub="填写 GitHub Pages /data 目录即可一键托管四大 JSON" />
      <div className="card divide-y divide-line/70 overflow-hidden">
        <Row title={<span className="flex items-center gap-1.5"><IconLink size={15} />数据源 Base URL</span>} desc={`默认：${DEFAULT_DATA_BASE_URL || '随包内置 ./data'}`}>
          <input
            id="input-base-url"
            className="field mt-2.5 text-xs"
            placeholder="https://<用户名>.github.io/<仓库>/data"
            value={baseDraft}
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            onChange={(e) => setBaseDraft(e.target.value)}
          />
          <div className="mt-2 flex gap-2">
            <button type="button" id="btn-save-base-url" className="btn-ghost flex-1 py-2 text-xs" disabled={testing === 'data'} onClick={saveBaseUrl}>
              {testing === 'data' ? '拉取中…' : '保存并刷新四板块'}
            </button>
            {settings.dataBaseUrl && (
              <button
                type="button"
                className="btn-ghost py-2 text-xs"
                onClick={() => {
                  setBaseDraft('');
                  update({ dataBaseUrl: '' });
                  void onRefreshAll();
                  toast('已恢复默认数据源');
                }}
              >
                恢复默认
              </button>
            )}
          </div>
        </Row>

        <Row title="Webhook 推送地址" desc="飞书 / 企业微信群机器人 / Server酱（推送四维早报与红线）">
          <input
            id="input-macro-webhook"
            className="field mt-2.5 text-xs"
            placeholder="https://open.feishu.cn/open-apis/bot/v2/hook/…"
            value={hookDraft}
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            onChange={(e) => {
              setHookDraft(e.target.value);
              if (e.target.value) update({ webhookKind: detectWebhookKind(e.target.value) });
            }}
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <Segmented
              id="seg-macro-webhook"
              value={settings.webhookKind}
              options={(Object.keys(WEBHOOK_LABEL) as WebhookKind[]).filter((k) => k !== 'generic').map((k) => ({ value: k, label: WEBHOOK_LABEL[k] }))}
              onChange={(v) => update({ webhookKind: v })}
            />
            <button type="button" id="btn-test-macro-webhook" className="btn-ghost shrink-0 px-3 py-2 text-xs" disabled={testing === 'hook'} onClick={testWebhook}>
              {testing === 'hook' ? '发送中…' : '测试推送'}
            </button>
          </div>
        </Row>
      </div>

      {/* —— 5. 外观与四板块状态 —— */}
      <SectionTitle title="外观与系统" />
      <div className="card divide-y divide-line/70 overflow-hidden">
        <Row
          title="主题模式"
          right={
            <Segmented
              id="seg-macro-theme"
              value={settings.theme}
              options={[
                { value: 'light', label: '晨报' },
                { value: 'dark', label: '暗盘' },
                { value: 'system', label: '系统' },
              ]}
              onChange={(v) => update({ theme: v })}
            />
          }
        />
        <Row
          title="涨跌配色"
          right={
            <Segmented
              id="seg-macro-colors"
              value={settings.colors}
              options={[
                { value: 'cn', label: '红涨绿跌' },
                { value: 'intl', label: '绿涨红跌' },
              ]}
              onChange={(v) => update({ colors: v })}
            />
          }
        />
        <Row title="四板块数据状态">
          <div className="mt-2 grid grid-cols-2 gap-1.5 text-2xs">
            {[
              { name: '流动性 JSON', st: liq?.meta.data_source_status, t: liq?.meta.trading_date },
              { name: '财政 JSON', st: fis?.meta.data_source_status, t: fis?.meta.latest_period },
              { name: '银行业 JSON', st: bnk?.meta.data_source_status, t: bnk?.meta.trading_date },
              { name: '证券业 JSON', st: sec?.meta.data_source_status, t: sec?.meta.trading_date },
            ].map((x) => (
              <div key={x.name} className="flex items-center justify-between gap-1 rounded-lg bg-sunken/70 px-2.5 py-1.5">
                <span className="truncate text-ink-2">{x.name}</span>
                <span className={`shrink-0 font-semibold ${x.st === 'live' ? 'text-down' : 'text-warn'}`}>{x.st ?? '—'}</span>
              </div>
            ))}
          </div>
          <button
            type="button"
            id="btn-macro-reset"
            className="mt-3 w-full rounded-lg border border-line py-2 text-xs text-ink-2 pressable"
            onClick={() => {
              if (window.confirm('恢复全部默认设置？')) {
                reset();
                setBaseDraft('');
                setHookDraft('');
                void scheduleMorningReminder(false).catch(() => undefined);
                toast('已恢复默认设置');
              }
            }}
          >
            恢复默认设置
          </button>
        </Row>
      </div>

      {/* 关注省份管理抽屉 */}
      <Sheet open={watchOpen} onClose={() => setWatchOpen(false)} title="选择关注省份">
        <div className="grid grid-cols-3 gap-2 pt-1">
          {(fis?.provinces_31 ?? []).map((p) => {
            const on = settings.watchedProvinces.includes(p.code);
            return (
              <button
                key={p.code}
                type="button"
                onClick={() => toggleProv(p.code)}
                className={`pressable flex items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium ${
                  on ? 'bg-navy text-white dark:bg-accent dark:text-[#06101c]' : 'bg-sunken text-ink-2'
                }`}
              >
                <span className="truncate">{p.name}</span>
                {p.is_key_debt_province && <span className={`text-[9px] ${on ? 'opacity-80' : 'text-warn'}`}>化</span>}
              </button>
            );
          })}
        </div>
      </Sheet>
    </div>
  );
}
