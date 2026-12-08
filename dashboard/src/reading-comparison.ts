import { validDate } from './data.ts';
import type { DailyRow, Today } from './data.ts';
import { taiwanTime } from './report-status.ts';
import { shortDay } from './signals.ts';

const storageKey = 'ptt-indicator:comparison:v1';
// 2026/12/1 以前還比偏空警示（warnings）；舊記錄裡的這個欄位直接略過
type Reading = { date: string; fear: number; dual: 0 | 1 };
type SavedReading = Reading & { savedAt?: number; generatedAt?: number };
const taipeiDateTime = new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit',
  day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const timestamp = (value: unknown) => typeof value === 'number' && Number.isFinite(new Date(value).getTime()) ? value : undefined;

function reading(row: DailyRow | null | undefined): Reading | null {
  if (!row || row.fear == null) return null;
  return { date: row.date, fear: row.fear, dual: row.f_dual };
}

function savedReading(): SavedReading | null {
  try {
    const item = JSON.parse(localStorage.getItem(storageKey) ?? 'null') as Partial<SavedReading> | null;
    if (item && validDate(item.date) && typeof item.fear === 'number' && item.fear >= 0 && item.fear <= 100 &&
        (item.dual === 0 || item.dual === 1)) {
      return { date: item.date, fear: item.fear, dual: item.dual,
        savedAt: timestamp(item.savedAt), generatedAt: timestamp(item.generatedAt) };
    }
  } catch { /* 有些瀏覽器模式無法讀取網站儲存。 */ }
  return null;
}

// 一個交易日的文章從當天 09:00 算到下一個交易日 09:00（台灣時間）。最新一天的下一個交易日跟 build_dashboard_data.py 一樣先按下一個平日估計；
// 日期當成 UTC 零點解析、星期用 getUTCDay，09:00 寫明 +08:00，不受讀者所在時區影響
function postsEnd(date: string) {
  const next = new Date(date + 'T00:00:00Z');
  do next.setUTCDate(next.getUTCDate() + 1); while (next.getUTCDay() === 0 || next.getUTCDay() === 6);
  const day = next.toISOString().slice(0, 10);
  return { day, at: Date.parse(day + 'T09:00:00+08:00') };
}

// 累計中的讀值只說目前比較高或低：之後的文章只會讓溫度持平或上升，說「降」會誤導。
// 數字一樣時仍回傳「持平」，摘要才會接著比雙重確認
function temperatureChange(current: Reading, base: Reading, accumulating: boolean): string {
  const points = Math.round((current.fear - base.fear) * 10) / 10;
  if (accumulating && points !== 0) return '目前' + (points > 0 ? '高 ' : '低 ') + Math.abs(points).toFixed(1) + ' 點';
  return points === 0 ? '持平' : (points > 0 ? '升 ' : '降 ') + Math.abs(points).toFixed(1) + ' 點';
}

export function registerReadingComparison(today: Today | undefined) {
  const current = reading(today?.daily), previous = reading(today?.previous_daily);
  const panel = document.querySelector<HTMLDetailsElement>('#lb-reading-comparison');
  if (!panel || !current) return;
  const summary = panel.querySelector('.lb-compare-summary');
  const choice = panel.querySelector<HTMLElement>('[data-comparison-choice]');
  const source = choice?.querySelector('select');
  const date = panel.querySelector<HTMLElement>('[data-comparison-date]');
  const newer = panel.querySelector<HTMLElement>('[data-comparison-newer]');
  const baseHeading = panel.querySelector('[data-comparison-base]');
  const baseDate = panel.querySelector('[data-comparison-base-date]');
  const currentDate = panel.querySelector('[data-comparison-current-date]');
  const currentNote = panel.querySelector('[data-comparison-current-note]');
  const pending = panel.querySelector<HTMLElement>('[data-comparison-pending]');
  const table = panel.querySelector('table');
  const tbody = table?.tBodies[0];
  const save = panel.querySelector<HTMLButtonElement>('[data-comparison-save]');
  const clear = panel.querySelector<HTMLButtonElement>('[data-comparison-clear]');
  const message = panel.querySelector<HTMLElement>('[data-comparison-message]');
  if (!summary || !choice || !source || !date || !newer || !baseHeading || !baseDate || !currentDate || !currentNote || !pending ||
      !table || !tbody || !save || !clear || !message) return;

  const generatedAt = taiwanTime(today?.generated_at);
  // 本次讀值的文章還沒算完（資料在下一個交易日 09:00 前產生）就標成累計中。收錄到哪裡看抓 PTT 的電腦最後一次成功檢查的時間，
  // 舊資料沒有就看資料產生時間；網頁開著跨過 09:00 也還是同一份資料，要載入新版才算完
  const thermo = today?.status.find((row) => row.signal === 'thermo');
  const postsUntil = postsEnd(current.date);
  const accumulating = (taiwanTime(thermo?.ptt_checked) ?? generatedAt ?? Date.now()) < postsUntil.at;
  pending.textContent = '本次讀值累計中：文章算到台灣時間 ' + shortDay(postsUntil.day) + ' 09:00，在那之前溫度可能再升。';
  let stored = savedReading();
  let compareToSaved = true;
  const asDate = (value: string) => value.replaceAll('-', '/');
  const savedCurrent = () => stored?.date === current.date && stored.fear === current.fear &&
    stored.dual === current.dual;
  const savedIsNewer = () => stored != null && (stored.date > current.date ||
    (stored.date === current.date && stored.generatedAt != null && generatedAt != null && stored.generatedAt > generatedAt));
  const announce = (text: string) => { message.hidden = false; message.textContent = text; };
  const render = () => {
    const stale = savedIsNewer();
    const unchanged = savedCurrent();
    const savedBase = !stale && (compareToSaved || !previous) ? stored : null;
    const base = savedBase ?? previous;
    choice.hidden = stale || !stored || !previous;
    source.value = savedBase ? 'saved' : 'previous';
    newer.hidden = !stale;
    const compareLabel = savedBase ? '上次記錄' : '上個交易日';
    const tempChange = base ? temperatureChange(current, base, accumulating) : '';
    const change = tempChange && tempChange !== '持平' ? '溫度' + tempChange
      : base && base.dual !== current.dual ? '雙重確認改為' + (current.dual ? '達標' : '未達標') : '';
    summary.replaceChildren(stale ? '有較新的記錄' : base ? (change ? '較' + compareLabel + '，' + change : '與' + compareLabel + '相同') : '');
    if (accumulating && base && !stale) {   // 收合時也看得到；括號整段不拆行
      const note = document.createElement('span'); note.className = 'lb-nobr'; note.textContent = change.startsWith('溫度') ? '（文章累計中，可能再升）' : '（文章累計中，溫度可能再升）';
      summary.append(note);
    }
    baseHeading.textContent = compareLabel;
    baseDate.textContent = base ? asDate(base.date) : '';
    currentDate.textContent = asDate(current.date);
    currentNote.textContent = accumulating ? '累計中' : '';
    pending.hidden = !accumulating;
    date.textContent = savedBase?.savedAt != null ? '記錄時間 ' + taipeiDateTime.format(savedBase.savedAt) + '（台灣時間）'
      : savedBase?.date === current.date && !unchanged ? '兩筆讀值屬於同一個收盤資料日。'
      : !base && !stale ? '暫無上個交易日的讀值。' : '';
    date.hidden = !date.textContent;
    table.hidden = !base;
    tbody.replaceChildren();
    if (base) {
      for (const [name, from, to, delta] of [
        ['鄉民恐慌溫度', base.fear.toFixed(1), current.fear.toFixed(1), tempChange === '持平' ? '' : tempChange],
        ['雙重確認', base.dual ? '達標' : '未達標', current.dual ? '達標' : '未達標'],
      ]) {
        const row = tbody.insertRow();
        const label = document.createElement('th'); label.scope = 'row'; label.textContent = name;
        row.append(label);
        row.insertCell().textContent = from;
        const value = row.insertCell(); value.textContent = to;
        if (delta) {
          const detail = document.createElement('small'); detail.className = 'lb-cell-note'; detail.textContent = delta;
          value.append(detail);
        }
      }
    }
    clear.hidden = !stored;
    save.textContent = stale ? '已保留較新的記錄' : unchanged ? '已記住這次讀值' : stored ? '用本次更新記錄' : '記住這次讀值';
    save.setAttribute('aria-disabled', String(unchanged || stale));
  };

  source.addEventListener('change', () => { compareToSaved = source.value === 'saved'; message.hidden = true; render(); });
  save.addEventListener('click', () => {
    stored = savedReading();
    if (savedCurrent() || savedIsNewer()) { render(); return; }
    try {
      const record = { ...current, savedAt: Date.now(), generatedAt: generatedAt ?? undefined };
      localStorage.setItem(storageKey, JSON.stringify(record));
      stored = record;
      compareToSaved = true;
      render();
      announce('已記住 ' + asDate(current.date) + ' 的讀值。');
    } catch { announce('這個瀏覽器目前無法儲存讀值。'); }
  });
  clear.addEventListener('click', () => {
    try {
      localStorage.removeItem(storageKey);
      stored = null;
      render();
      save.focus({ preventScroll: true });
      announce('已清除記錄。');
    } catch { announce('目前無法清除讀值記錄，請再試一次。'); }
  });
  const sync = () => {
    stored = savedReading();
    message.hidden = true;
    render();
  };
  window.addEventListener('storage', (event) => {
    if (event.key === storageKey || event.key === null) sync();
  });
  window.addEventListener('pageshow', sync);
  render();
  panel.hidden = false;
}
