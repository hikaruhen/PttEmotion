import { validDate } from './data.ts';
import type { Today } from './data.ts';

const hour = 60 * 60 * 1000;
const checkInterval = hour / 2;

export function reloadReport(version = Date.now()) {
  const next = new URL(location.href);
  next.searchParams.set('report', String(version));
  location.replace(next.href);
}

export function taiwanTime(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4}-\d{2}-\d{2}) ((?:[01]\d|2[0-3]):[0-5]\d)$/.exec(value);
  return match && validDate(match[1]) ? Date.parse(match[1] + 'T' + match[2] + ':00+08:00') : null;
}

// checked：負責抓 PTT 的電腦最近一次成功抓取的時間（每小時 00、30 分）。有這個時間就只在抓取停了時提醒；
// 看板沒人發文（週末、深夜）時最新發文會是幾小時前，但資料是新的，不需要提醒。舊資料沒有 checked，才退回看最新發文。
export function reportNotice(now: number, generated: number | null, posted: number | null, checked: number | null = null): string {
  const age = (time: number | null) => time == null ? 0 : Math.floor((now - time) / hour);
  // 從讀者的角度寫：哪裡可能不是最新，影響到什麼
  if (age(generated) >= 3) return '網頁資料約 ' + age(generated) + ' 小時前產生，可能不是最新';
  if (checked != null) return age(checked) >= 2 ? '距上次檢查 PTT 約 ' + age(checked) + ' 小時，較新的文章可能還沒收錄' : '';
  if (age(posted) >= 3) return '最新收錄的文章約 ' + age(posted) + ' 小時前發出';
  return '';
}

// 每頁都會提醒並可載入新版。「資料時間與更新」和手動檢查按鈕在首頁。
export function registerReportStatus(today: Today | undefined, dataUrl?: (file: string) => string) {
  const panel = document.querySelector<HTMLDetailsElement>('#lb-report-times');
  const notices = document.querySelectorAll<HTMLElement>('[data-report-notice]');
  if (!panel && !notices.length) return;
  const thermostatus = today?.status.find((row) => row.signal === 'thermo');
  const generatedAt = taiwanTime(today?.generated_at);
  const lastArticle = taiwanTime(thermostatus?.ptt_asof);
  const lastCheck = taiwanTime(thermostatus?.ptt_checked);
  const controls = panel?.querySelector<HTMLElement>('[data-report-controls]');
  const checkButton = panel?.querySelector<HTMLButtonElement>('[data-report-check]');
  const loadButton = panel?.querySelector<HTMLButtonElement>('[data-report-load]');
  const result = panel?.querySelector<HTMLElement>('[data-report-result]');
  const open = () => {
    if (!panel) return;
    const parent = panel.parentElement;
    if (parent instanceof HTMLDetailsElement) parent.open = true;
    panel.open = true;
  };
  const restore = () => { if (location.hash === '#lb-report-times') open(); };
  document.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.defaultPrevented) return;
    if (event.target instanceof Element && event.target.closest('a[href="#lb-report-times"]')) open();
  });
  window.addEventListener('hashchange', restore);
  restore();

  let newer: { at: number; label: string } | null = null;
  const loadNewer = () => {
    if (newer) reloadReport(newer.at);
  };
  function updateNotice(now: number) {
    const text = reportNotice(now, generatedAt, lastArticle, lastCheck);
    for (const notice of notices) {
      if (newer) {
        if (!notice.querySelector('button')) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'lb-btn';
          button.textContent = '載入新版資料';
          button.addEventListener('click', loadNewer);
          notice.replaceChildren(button);
        }
        notice.hidden = false;
        continue;
      }
      if (notice.textContent !== text) notice.textContent = text;
      notice.hidden = !text;
    }
  }
  updateNotice(Date.now());
  if (generatedAt == null) return;
  const ui = controls && checkButton && loadButton && result ? { checkButton, loadButton, result } : null;
  if (controls && ui) controls.hidden = false;
  let checkedAt = 0;
  let checking = false;
  const check = async (manual: boolean) => {
    if (checking) return;
    checking = true;
    checkedAt = Date.now();
    ui?.checkButton.setAttribute('aria-disabled', 'true');
    if (manual && ui) ui.result.textContent = '正在檢查更新…';
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(dataUrl ? dataUrl('report.json') : 'data/report.json', { cache: 'no-cache', signal: controller.signal });
      if (!response.ok) throw new Error('資料時間載入失敗');
      const timestamp: unknown = (await response.json())?.generated_at;
      const remote = taiwanTime(timestamp);
      if (remote == null || typeof timestamp !== 'string') throw new Error('資料時間格式有誤');
      if (remote > generatedAt && (!newer || remote > newer.at)) newer = { at: remote, label: timestamp.replaceAll('-', '/') };
      if (newer && ui) {
        ui.loadButton.hidden = false;
        ui.result.textContent = '新版資料於 ' + newer.label + ' 產生。';
      } else if (manual && ui) ui.result.textContent = '目前沒有新版資料。';
    } catch {
      if (manual && ui) ui.result.textContent = '暫時無法檢查更新，請稍後再試。';
    } finally {
      clearTimeout(timeout);
      checking = false;
      ui?.checkButton.removeAttribute('aria-disabled');
      updateNotice(Date.now());
    }
  };
  const tick = () => {
    if (document.hidden) return;
    const now = Date.now();
    updateNotice(now);
    if (!newer && now - Math.max(generatedAt, checkedAt) >= checkInterval) void check(false);
  };
  ui?.checkButton.addEventListener('click', () => void check(true));
  ui?.loadButton.addEventListener('click', loadNewer);
  window.addEventListener('pageshow', tick);
  document.addEventListener('visibilitychange', tick);
  window.setInterval(tick, 60000);
  tick();
}
