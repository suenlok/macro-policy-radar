import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { toPng } from 'html-to-image';
import type { LiquiditySnapshot } from '../types/liquidity';
import type { AlertHit } from '../lib/alerts';
import { buildAlertText, evaluateRules, sendWebhook } from '../lib/alerts';
import { loadSnapshot } from '../lib/dataSource';
import { fmt } from '../lib/format';
import { ensureNotifyPermission, isNative, savePoster, scheduleMorningReminder, sharePoster } from '../lib/native';
import { DEFAULT_DATA_URL, RULE_META, detectWebhookKind, type AlertRule, type WebhookKind } from '../lib/storage';
import { useSettings } from '../hooks/useSettings';
import { POSTER_H, POSTER_W, Poster } from '../components/report/Poster';
import { SectionTitle, Segmented, Toggle, toast } from '../components/ui';
import { IconBell, IconDownload, IconLink, IconShare } from '../components/Icons';

const APP_VERSION = '1.0.0';

const WEBHOOK_LABEL: Record<WebhookKind, string> = {
  feishu: '飞书',
  wecom: '企业微信',
  serverchan: 'Server酱',
  generic: '通用 JSON',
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

/** 阈值步进器：± 按钮 + 可直接输入 */
function Stepper({ rule, onChange }: { rule: AlertRule; onChange: (v: number) => void }) {
  const meta = RULE_META[rule.id];
  const [text, setText] = useState(String(rule.threshold));
  useEffect(() => setText(String(rule.threshold)), [rule.threshold]);
  const commit = (v: number) => {
    const n = Math.max(0, Math.round(v / meta.step) * meta.step);
    onChange(Number(n.toFixed(2)));
  };
  return (
    <div className={`mt-2.5 flex items-center gap-2 transition-opacity ${rule.enabled ? '' : 'pointer-events-none opacity-40'}`}>
      <button type="button" aria-label="减少阈值" className="pressable h-9 w-9 rounded-lg bg-sunken text-lg text-ink-2" onClick={() => commit(rule.threshold - meta.step)}>
        −
      </button>
      <div className="relative flex-1">
        <input
          id={`rule-${rule.id}`}
          inputMode="decimal"
          className="field num py-2 pr-12 text-center text-[15px] font-semibold"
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

export function ReportPage({ data, alerts }: { data: LiquiditySnapshot; alerts: AlertHit[] }) {
  const { settings, update, reset } = useSettings();
  const posterRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const scale = usePosterScale(frameRef);
  const [busy, setBusy] = useState<'save' | 'share' | null>(null);
  const [urlDraft, setUrlDraft] = useState(settings.dataUrl);
  const [hookDraft, setHookDraft] = useState(settings.webhookUrl);
  const [testing, setTesting] = useState<'data' | 'hook' | null>(null);

  const fileName = `liquidity-brief-${data.meta.trading_date.replace(/-/g, '')}.png`;
  const shareText = `9:25 央行流动性早报｜${fmt.cnDate(data.meta.trading_date)} 公开市场${data.daily_omo.net_injection >= 0 ? '净投放' : '净回笼'} ${fmt.amt(Math.abs(data.daily_omo.net_injection))} 亿元，DR007 ${fmt.rate(data.money_market.dr007)}%`;

  const render = useCallback(async () => {
    const node = posterRef.current;
    if (!node) throw new Error('海报未就绪');
    await document.fonts?.ready;
    const opts = { pixelRatio: 3, cacheBust: true, backgroundColor: '#F8FAFC', width: POSTER_W, height: POSTER_H };
    // 首次调用预热字体/图片内联（部分 WebView 首帧会缺字），第二次为正式输出
    await toPng(node, opts).catch(() => undefined);
    return toPng(node, opts);
  }, []);

  const onSave = async () => {
    setBusy('save');
    try {
      const png = await render();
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
      const png = await render();
      await sharePoster(png, fileName, shareText);
    } catch (e) {
      const msg = (e as Error).message;
      if (!/cancel|abort/i.test(msg)) toast(`分享失败：${msg}`);
    } finally {
      setBusy(null);
    }
  };

  const setRule = (id: AlertRule['id'], patch: Partial<AlertRule>) =>
    update({ rules: settings.rules.map((r) => (r.id === id ? { ...r, ...patch } : r)) });

  const testDataUrl = async () => {
    const url = urlDraft.trim();
    setTesting('data');
    try {
      const r = await loadSnapshot(url);
      if (url && r.origin !== 'custom') throw new Error(r.warnings[0] ?? '自定义地址不可用，已回落到默认数据');
      update({ dataUrl: url });
      toast(url ? `连接成功 · 交易日 ${r.data.meta.trading_date}` : '已恢复默认数据源');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setTesting(null);
    }
  };

  const testWebhook = async () => {
    const url = hookDraft.trim();
    if (!/^https?:\/\//.test(url)) return toast('请输入有效的 Webhook 地址');
    setTesting('hook');
    try {
      const hits = evaluateRules(data, settings.rules);
      const text = buildAlertText(data, hits.length ? hits : [{ rule: 'net_drain', title: '测试推送', value: 0, threshold: 0, message: '这是一条来自「流动性雷达」的测试消息' }]);
      await sendWebhook(url, settings.webhookKind, text);
      update({ webhookUrl: url });
      toast('测试消息已发送');
    } catch (e) {
      toast(`发送失败：${(e as Error).message}${isNative() ? '' : '（浏览器可能被 CORS 拦截，App 内不受限）'}`);
    } finally {
      setTesting(null);
    }
  };

  const onLocalNotify = async (v: boolean) => {
    if (v && !(await ensureNotifyPermission())) return toast('通知权限被拒绝，请在系统设置中开启');
    update({ localNotify: v });
  };

  const onMorning = async (v: boolean) => {
    if (v && !(await ensureNotifyPermission())) return toast('通知权限被拒绝，请在系统设置中开启');
    try {
      await scheduleMorningReminder(v);
      update({ morningReminder: v });
      toast(v ? (isNative() ? '已设置工作日 9:25 提醒' : '提醒仅在 App 内生效') : '已关闭早报提醒');
    } catch (e) {
      toast((e as Error).message);
    }
  };

  return (
    <div className="animate-fade-up pb-6">
      {/* —— 一图流早报 —— */}
      <SectionTitle title="9:25 一图流早报" sub="9:16 竖版 · 1080×1920 高清导出" />
      <div ref={frameRef} className="mx-auto w-full max-w-[400px]">
        <div className="relative overflow-hidden rounded-2xl shadow-lift ring-1 ring-line" style={{ height: POSTER_H * scale }}>
          <div className="absolute left-0 top-0 origin-top-left" style={{ transform: `scale(${scale})` }}>
            <Poster ref={posterRef} data={data} />
          </div>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <button type="button" id="btn-save-poster" className="btn-ghost" disabled={!!busy} onClick={onSave}>
          <IconDownload size={17} />
          {busy === 'save' ? '生成中…' : '保存相册'}
        </button>
        <button type="button" id="btn-share-poster" className="btn-primary" disabled={!!busy} onClick={onShare}>
          <IconShare size={17} />
          {busy === 'share' ? '生成中…' : '一键分享'}
        </button>
      </div>

      {/* —— 红线预警 —— */}
      <SectionTitle
        title="红线阈值预警"
        sub="本地持久化 · 每次刷新自动评估，同一规则每日仅提醒一次"
        right={alerts.length ? <span className="chip-up">{alerts.length} 条触发</span> : <span className="chip-flat">未触发</span>}
      />
      {alerts.length > 0 && (
        <div className="card mb-2.5 border-up/30 px-4 py-3">
          {alerts.map((a) => (
            <div key={a.rule} className="flex items-start gap-2 py-0.5 text-xs">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-up" />
              <span className="text-ink-2">{a.message}</span>
            </div>
          ))}
        </div>
      )}
      <div className="card divide-y divide-line/70 overflow-hidden">
        {settings.rules.map((r) => {
          const meta = RULE_META[r.id];
          return (
            <Row key={r.id} title={meta.title} desc={meta.desc} right={<Toggle id={`toggle-${r.id}`} label={meta.title} checked={r.enabled} onChange={(v) => setRule(r.id, { enabled: v })} />}>
              <Stepper rule={r} onChange={(v) => setRule(r.id, { threshold: v })} />
            </Row>
          );
        })}
      </div>

      {/* —— 通知 —— */}
      <SectionTitle title="通知" />
      <div className="card divide-y divide-line/70 overflow-hidden">
        <Row
          title={<span className="flex items-center gap-1.5"><IconBell size={15} />触发红线时本地通知</span>}
          desc="App 打开或回到前台刷新数据时检查"
          right={<Toggle id="toggle-local-notify" label="本地通知" checked={settings.localNotify} onChange={onLocalNotify} />}
        />
        <Row
          title="工作日 9:25 早报提醒"
          desc="周一至周五 9:25 推送本地提醒（节假日无法本地识别）"
          right={<Toggle id="toggle-morning" label="早报提醒" checked={settings.morningReminder} onChange={onMorning} />}
        />
        <Row
          title="自动刷新间隔"
          right={
            <Segmented
              id="seg-refresh"
              value={String(settings.autoRefreshMin) as '5' | '15' | '30'}
              options={[
                { value: '5', label: '5分' },
                { value: '15', label: '15分' },
                { value: '30', label: '30分' },
              ]}
              onChange={(v) => update({ autoRefreshMin: Number(v) })}
            />
          }
        />
      </div>

      {/* —— 数据源 & Webhook —— */}
      <SectionTitle title="数据源与推送" sub="指向你自己的 GitHub Pages，即可每日自动更新" />
      <div className="card divide-y divide-line/70 overflow-hidden">
        <Row title={<span className="flex items-center gap-1.5"><IconLink size={15} />自定义数据源 JSON URL</span>} desc={`留空使用默认：${DEFAULT_DATA_URL || '随包内置数据'}`}>
          <input
            id="input-data-url"
            className="field mt-2.5 text-xs"
            placeholder="https://<用户名>.github.io/<仓库>/data/liquidity_latest.json"
            value={urlDraft}
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            onChange={(e) => setUrlDraft(e.target.value)}
          />
          <div className="mt-2 flex gap-2">
            <button type="button" id="btn-test-data" className="btn-ghost flex-1 py-2 text-xs" disabled={testing === 'data'} onClick={testDataUrl}>
              {testing === 'data' ? '连接中…' : '测试并保存'}
            </button>
            {settings.dataUrl && (
              <button
                type="button"
                className="btn-ghost py-2 text-xs"
                onClick={() => {
                  setUrlDraft('');
                  update({ dataUrl: '' });
                  toast('已恢复默认数据源');
                }}
              >
                恢复默认
              </button>
            )}
          </div>
        </Row>
        <Row title="Webhook 推送地址" desc="支持飞书 / 企业微信群机器人 / Server酱（sctapi.ftqq.com/<SendKey>.send）">
          <input
            id="input-webhook"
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
              id="seg-webhook"
              value={settings.webhookKind}
              options={(Object.keys(WEBHOOK_LABEL) as WebhookKind[]).filter((k) => k !== 'generic').map((k) => ({ value: k, label: WEBHOOK_LABEL[k] }))}
              onChange={(v) => update({ webhookKind: v })}
            />
            <button type="button" id="btn-test-webhook" className="btn-ghost shrink-0 px-3 py-2 text-xs" disabled={testing === 'hook'} onClick={testWebhook}>
              {testing === 'hook' ? '发送中…' : '测试推送'}
            </button>
          </div>
          {settings.webhookUrl && hookDraft !== settings.webhookUrl && <p className="mt-1.5 text-2xs text-warn">地址已修改，测试推送成功后保存</p>}
        </Row>
      </div>

      {/* —— 外观 —— */}
      <SectionTitle title="外观" />
      <div className="card divide-y divide-line/70 overflow-hidden">
        <Row
          title="主题"
          right={
            <Segmented
              id="seg-theme"
              value={settings.theme}
              options={[
                { value: 'light', label: '晨报' },
                { value: 'dark', label: '专业' },
                { value: 'system', label: '系统' },
              ]}
              onChange={(v) => update({ theme: v })}
            />
          }
        />
        <Row
          title="涨跌配色"
          desc="净投放 / 利率上行所用颜色"
          right={
            <Segmented
              id="seg-colors"
              value={settings.colors}
              options={[
                { value: 'cn', label: '红涨绿跌' },
                { value: 'intl', label: '绿涨红跌' },
              ]}
              onChange={(v) => update({ colors: v })}
            />
          }
        />
      </div>

      {/* —— 关于 —— */}
      <SectionTitle title="关于数据" />
      <div className="card card-pad text-2xs leading-relaxed text-ink-2">
        <div className="mb-2 flex items-center justify-between">
          <span className="num">v{APP_VERSION} · schema {data.meta.schema_version ?? '1.0'}</span>
          <span className={data.meta.data_source_status === 'live' ? 'chip-down' : 'chip-warn'}>{data.meta.data_source_status === 'live' ? '实盘数据' : '兜底 / 模拟数据'}</span>
        </div>
        <ul className="space-y-1">
          {(data.meta.sources ?? []).map((s) => (
            <li key={s.key} className="flex items-start justify-between gap-3">
              <span>
                {s.name}
                {s.note && <span className="block text-ink-3">{s.note}</span>}
              </span>
              <span className={`shrink-0 ${s.status === 'live' ? 'text-down' : s.status === 'proxy' || s.status === 'cached' ? 'text-warn' : 'text-up'}`}>{s.status}</span>
            </li>
          ))}
        </ul>
        {(data.meta.notes ?? []).map((n) => (
          <p key={n} className="mt-2 text-ink-3">
            ※ {n}
          </p>
        ))}
        <p className="mt-2 text-ink-3">本应用仅汇总公开数据，不构成任何投资建议。</p>
        <button
          type="button"
          id="btn-reset"
          className="mt-3 w-full rounded-lg border border-line py-2 text-xs text-ink-2 pressable"
          onClick={() => {
            if (window.confirm('恢复全部默认设置？')) {
              reset();
              setUrlDraft('');
              setHookDraft('');
              void scheduleMorningReminder(false).catch(() => undefined);
              toast('已恢复默认设置');
            }
          }}
        >
          恢复默认设置
        </button>
      </div>
    </div>
  );
}
