import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { toPng } from 'html-to-image';
import type { FiscalSnapshot } from '../../types/fiscal';
import type { FiscalAlertHit } from '../../lib/fiscalAlerts';
import { buildFiscalAlertText, evaluateFiscalRules } from '../../lib/fiscalAlerts';
import { sendWebhook } from '../../lib/alerts';
import { loadFiscalSnapshot } from '../../lib/fiscalDataSource';
import { ensureNotifyPermission, isNative, savePoster, sharePoster } from '../../lib/native';
import { DEFAULT_FISCAL_DATA_URL, FISCAL_RULE_META, detectWebhookKind, type FiscalAlertRule, type WebhookKind } from '../../lib/storage';
import { useSettings } from '../../hooks/useSettings';
import { POSTER_H, POSTER_W } from '../../components/report/Poster';
import { FiscalPoster } from '../../components/report/FiscalPoster';
import { SectionTitle, Segmented, Sheet, Toggle, toast } from '../../components/ui';
import { IconBell, IconDownload, IconLink, IconShare, IconStar } from '../../components/Icons';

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

function Stepper({ rule, onChange }: { rule: FiscalAlertRule; onChange: (v: number) => void }) {
  const meta = FISCAL_RULE_META[rule.id];
  const [text, setText] = useState(String(rule.threshold));
  useEffect(() => setText(String(rule.threshold)), [rule.threshold]);
  const commit = (v: number) => {
    const n = Math.max(0, Math.round(v / meta.step) * meta.step);
    onChange(Number(n.toFixed(1)));
  };
  return (
    <div className={`mt-2.5 flex items-center gap-2 transition-opacity ${rule.enabled ? '' : 'pointer-events-none opacity-40'}`}>
      <button type="button" aria-label="减少阈值" className="pressable h-9 w-9 rounded-lg bg-sunken text-lg text-ink-2" onClick={() => commit(rule.threshold - meta.step)}>
        −
      </button>
      <div className="relative flex-1">
        <input
          id={`fiscal-rule-${rule.id}`}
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

export function FiscalReportPage({ data, alerts }: { data: FiscalSnapshot; alerts: FiscalAlertHit[] }) {
  const { settings, update } = useSettings();
  const posterRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const scale = usePosterScale(frameRef);
  const [busy, setBusy] = useState<'save' | 'share' | null>(null);
  const [pickOpen, setPickOpen] = useState(false);
  const [urlDraft, setUrlDraft] = useState(settings.fiscalDataUrl);
  const [hookDraft, setHookDraft] = useState(settings.webhookUrl);
  const [testing, setTesting] = useState<'data' | 'hook' | null>(null);

  const fileName = `fiscal-brief-${data.meta.latest_period.replace(/[^\d]/g, '') || 'latest'}.png`;
  const shareText = `月度财政体检一图流｜${data.meta.latest_period} 全国一般预算收入 ${(data.national_overview.general_rev_ytd / 10000).toFixed(2)} 万亿（${data.national_overview.general_rev_yoy >= 0 ? '+' : ''}${data.national_overview.general_rev_yoy.toFixed(1)}%），卖地收入同比 ${data.national_overview.land_sales_yoy.toFixed(1)}%`;

  const render = useCallback(async () => {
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

  const setRule = (id: FiscalAlertRule['id'], patch: Partial<FiscalAlertRule>) =>
    update({ fiscalRules: settings.fiscalRules.map((r) => (r.id === id ? { ...r, ...patch } : r)) });

  const toggleProv = (code: string) => {
    const has = settings.watchedProvinces.includes(code);
    update({
      watchedProvinces: has ? settings.watchedProvinces.filter((c) => c !== code) : [...settings.watchedProvinces, code],
    });
  };

  const testDataUrl = async () => {
    const url = urlDraft.trim();
    setTesting('data');
    try {
      const r = await loadFiscalSnapshot(url);
      if (url && r.origin !== 'custom') throw new Error(r.warnings[0] ?? '自定义地址不可用');
      update({ fiscalDataUrl: url });
      toast(url ? `连接成功 · ${r.data.meta.latest_period}` : '已恢复默认财政数据源');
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
      const hits = evaluateFiscalRules(data, settings.fiscalRules, settings.watchedProvinces);
      const text = buildFiscalAlertText(data, hits.length ? hits : [{ rule: 'land_drop', title: '测试推送', message: '这是一条来自「财政雷达」的测试推送' }]);
      await sendWebhook(url, settings.webhookKind, text);
      update({ webhookUrl: url });
      toast('测试消息已发送');
    } catch (e) {
      toast(`发送失败：${(e as Error).message}${isNative() ? '' : '（浏览器可能被 CORS 拦截）'}`);
    } finally {
      setTesting(null);
    }
  };

  const watchedList = data.provinces_31.filter((p) => settings.watchedProvinces.includes(p.code));

  return (
    <div className="animate-fade-up pb-6">
      {/* 9:16 财政体检海报 */}
      <SectionTitle title="月度财政体检一图流" sub="9:16 竖版 · 1080×1920 高清导出" />
      <div ref={frameRef} className="mx-auto w-full max-w-[400px]">
        <div className="relative overflow-hidden rounded-2xl shadow-lift ring-1 ring-line" style={{ height: POSTER_H * scale }}>
          <div className="absolute left-0 top-0 origin-top-left" style={{ transform: `scale(${scale})` }}>
            <FiscalPoster ref={posterRef} data={data} />
          </div>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <button type="button" id="btn-save-fiscal-poster" className="btn-ghost" disabled={!!busy} onClick={onSave}>
          <IconDownload size={17} />
          {busy === 'save' ? '生成中…' : '保存相册'}
        </button>
        <button type="button" id="btn-share-fiscal-poster" className="btn-primary" disabled={!!busy} onClick={onShare}>
          <IconShare size={17} />
          {busy === 'share' ? '生成中…' : '一键分享'}
        </button>
      </div>

      {/* 自选关注省份 */}
      <SectionTitle
        title="自选关注省份"
        sub="本地持久化 · 用于触发「关注省」红线预警"
        right={
          <button type="button" id="btn-manage-watch" onClick={() => setPickOpen(true)} className="text-xs font-semibold text-accent">
            管理 ({watchedList.length})
          </button>
        }
      />
      <section className="card card-pad">
        {watchedList.length === 0 ? (
          <p className="text-xs text-ink-3">尚未收藏关注省份，点击右上角「管理」添加。</p>
        ) : (
          <div className="space-y-2">
            {watchedList.map((p) => (
              <div key={p.code} className="flex items-center justify-between gap-2 rounded-xl bg-sunken/70 px-3 py-2">
                <div className="min-w-0">
                  <span className="text-xs font-semibold">{p.name}</span>
                  <span className="num ml-2 text-2xs text-ink-3">
                    自给 {p.self_sufficiency_rate.toFixed(1)}% · 非税 {(100 - p.tax_ratio).toFixed(1)}%
                  </span>
                </div>
                <button type="button" aria-label={`取消关注 ${p.name}`} onClick={() => toggleProv(p.code)} className="shrink-0 text-warn">
                  <IconStar size={15} filled />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 财政红线预警 */}
      <SectionTitle
        title="财政红线预警"
        sub="每个统计期同一规则仅提醒一次"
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
        {settings.fiscalRules.map((r) => {
          const meta = FISCAL_RULE_META[r.id];
          return (
            <Row key={r.id} title={meta.title} desc={meta.desc} right={<Toggle id={`fiscal-toggle-${r.id}`} label={meta.title} checked={r.enabled} onChange={(v) => setRule(r.id, { enabled: v })} />}>
              <Stepper rule={r} onChange={(v) => setRule(r.id, { threshold: v })} />
            </Row>
          );
        })}
        <Row
          title={<span className="flex items-center gap-1.5"><IconBell size={15} />触发红线时本地通知</span>}
          desc="与央行流动性雷达共用本地通知开关"
          right={
            <Toggle
              id="fiscal-local-notify"
              label="本地通知"
              checked={settings.localNotify}
              onChange={async (v) => {
                if (v && !(await ensureNotifyPermission())) return toast('通知权限被拒绝');
                update({ localNotify: v });
              }}
            />
          }
        />
      </div>

      {/* 财政数据源 & 共用 Webhook */}
      <SectionTitle title="财政数据源与推送" sub="支持指向个人 GitHub Pages 的 fiscal_latest.json" />
      <div className="card divide-y divide-line/70 overflow-hidden">
        <Row title={<span className="flex items-center gap-1.5"><IconLink size={15} />财政数据源 JSON URL</span>} desc={`留空使用默认：${DEFAULT_FISCAL_DATA_URL || '随包内置数据'}`}>
          <input
            id="input-fiscal-url"
            className="field mt-2.5 text-xs"
            placeholder="https://<用户名>.github.io/<仓库>/data/fiscal_latest.json"
            value={urlDraft}
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            onChange={(e) => setUrlDraft(e.target.value)}
          />
          <div className="mt-2 flex gap-2">
            <button type="button" id="btn-test-fiscal-data" className="btn-ghost flex-1 py-2 text-xs" disabled={testing === 'data'} onClick={testDataUrl}>
              {testing === 'data' ? '连接中…' : '测试并保存'}
            </button>
            {settings.fiscalDataUrl && (
              <button
                type="button"
                className="btn-ghost py-2 text-xs"
                onClick={() => {
                  setUrlDraft('');
                  update({ fiscalDataUrl: '' });
                  toast('已恢复默认财政数据源');
                }}
              >
                恢复默认
              </button>
            )}
          </div>
        </Row>

        <Row title="Webhook 推送地址（全局共用）" desc="支持飞书 / 企业微信群机器人 / Server酱">
          <input
            id="input-fiscal-webhook"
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
              id="seg-fiscal-webhook"
              value={settings.webhookKind}
              options={(Object.keys(WEBHOOK_LABEL) as WebhookKind[]).filter((k) => k !== 'generic').map((k) => ({ value: k, label: WEBHOOK_LABEL[k] }))}
              onChange={(v) => update({ webhookKind: v })}
            />
            <button type="button" id="btn-test-fiscal-webhook" className="btn-ghost shrink-0 px-3 py-2 text-xs" disabled={testing === 'hook'} onClick={testWebhook}>
              {testing === 'hook' ? '发送中…' : '测试推送'}
            </button>
          </div>
        </Row>
      </div>

      {/* 管理关注省份抽屉 */}
      <Sheet open={pickOpen} onClose={() => setPickOpen(false)} title="选择关注省份（可多选）">
        <div className="grid grid-cols-3 gap-2 pt-1">
          {data.provinces_31.map((p) => {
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
