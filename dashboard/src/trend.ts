// PTT 趨勢頁（trend/，頁名「畢業文與創作文趨勢」）：只看 PTT 篇數的走勢，給鄉民看「現在多不多」，不談回測。
// 三個區塊：現在（三格）、篇數走勢（指數、畢業文、創作文三條）、跟過去幾次比（橫條）。
import type { DailyRow, EventRow, HistoryPost, HistoryRow } from './data.ts';
import type { Dashboard } from './runtime.ts';
import { chartLinkUrl } from './chart-link.ts';
import type { ArticleKind } from './chart-link.ts';
import { pageUrl } from './pages.ts';
import { drawChartLabels } from './chart-labels.ts';
import { registerChartTouch } from './chart-touch.ts';
import { dualLoss, shortDay } from './signals.ts';
import type { ChartWindow } from './chart-touch.ts';

type Charts = typeof import('./charts.ts');
type DropEvent = Extract<EventRow, { signal: 'drop' }>;
type Drop = { start: string; end: string; depth: number };

// 看板 2019 年 2 月以前的一般文章已被自動刪除：那之前的 0 篇不是真的沒有。2015/1–2019/2 的畢業文改用 PTT 備份網站 pttweb.cc
// 的資料（history.json），只當參考：跟首頁的試算溫度一樣畫灰色，不用燈號的藍色。備份資料沒載入時，畢業文從 3 月起畫
const PTT_SINCE = '2019-03-01';
// 正式資料裡 2019/3 以前的畢業文只有 1 篇（2017/10/2，連到 ptt.cc），其餘取自備份網站
const BACKUP_NOTE = '2019 年 3 月以前的 PTT 原文多已刪除，這段的畢業文收錄不完整，只當參考，不算進溫度與回測。';
const RANGE_YEARS: Partial<Record<string, number>> = { '1y': 1, '3y': 3, '5y': 5, '10y': 10 };   // 期間選單：近幾年
const LOSS_LINE = dualLoss;   // 畢業文燈號與雙重確認的畢業文門檻（2 篇）
const PAST = 250;      // 創作文平常範圍：過去 250 個交易日，跟創作文熱度同一段
const APART = 20;      // 創作文高峰相隔 20 個交易日以上才算另一次；畢業文達門檻的日子相隔 20 個交易日以內算同一波
const PEAKS = 6;
const CREATIVE_FLOOR = 15;   // 還沒有平常範圍的時候（2020/3/19–2021/3/26），5 日 15 篇以上才標高峰
const DROP_OFFSETS = [20, 34, 48, -14, -28, -42] as const;   // 大跌段的跌幅先試標在最低點下方，跟首頁走勢圖一樣

type TrendRow = {
  date: string; t: Date; taiex: number;
  l5: number | null;                       // 2019/3 以前用備份網站的篇數；備份資料沒載入就是 null
  backup: boolean;                         // 畢業文篇數取自 PTT 備份網站（2019/3 以前），只當參考
  posts?: HistoryPost[];                   // backup 的日子：這 5 日計入的備份網站文章
  c5: number | null;                       // 〔創作〕分類出現前沒有
  low: number | null; p90: number | null;  // 創作文平常範圍：過去 250 個交易日的中間八成（第 10 到第 90 百分位）
  dd: number; hi: number; hiDate: string;  // 加權距前 60 個交易日最高收盤
};

const parse = (date: string) => new Date(date + 'T00:00:00Z');
const slash = (date: string) => date.replaceAll('-', '/');
const md = (date: string) => { const [, mo, d] = date.split('-').map(Number); return mo + '/' + d; };   // 12/2，不補零
// 圖上標籤的日期：一年內寫「11/20」，更長的期間寫「2025/4/8」，都不補零
const shortDate = (date: string, withYear: boolean) => {
  const [y, mo, d] = date.split('-').map(Number);
  return (withYear ? y + '/' : '') + mo + '/' + d;
};
const weekday = (date: string) => '日一二三四五六'[parse(date).getUTCDay()];
const dateW = (date: string) => slash(date) + '（' + weekday(date) + '）';
const num = (x: number, d = 0) => x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (x: number) => (x * 100).toFixed(1) + '%';

type History = { rows: HistoryRow[]; posts: HistoryPost[] };
let cached: { source: DailyRow[]; history: HistoryRow[] | undefined; rows: TrendRow[] } | undefined;
// daily 從 2015/1/5 開始（2026/12/5 起，之前是 2019/1/2）；history.json 比 daily 早的日子接在前面（現在沒有）。daily 的 2019/3 以前用備份資料的畢業文篇數
function derive(source: DailyRow[], history?: History): TrendRow[] {
  if (cached?.source === source && cached.history === history?.rows) return cached.rows;
  const creativeSince = source.find((r) => r.c5 > 0)?.date;
  const c5 = source.map((r) => r.c5);
  const backup = new Map(history?.rows.map((r) => [r.date, r.l5]));
  const rows = (history?.rows ?? []).filter((r) => r.date < source[0].date).map((r): TrendRow => ({
    date: r.date, t: parse(r.date), taiex: r.taiex, l5: r.l5, backup: true,
    c5: null, low: null, p90: null, dd: 0, hi: r.taiex, hiDate: r.date,
  }));
  source.forEach((r, i) => {
    let low: number | null = null, p90: number | null = null;
    // 創作文熱度有值的日子，過去 250 天都在分類出現之後。取第 25、225 小的值（最近排名法），中間約八成的日子落在這裡；
    // 5 日篇數比第 225 小的值多，就是比過去 250 天中至少 225 天多，也就是熱度 ≥90
    if (r.cheat != null && i >= PAST) {
      const past = c5.slice(i - PAST, i).sort((a, b) => a - b);
      low = past[Math.ceil(PAST * 0.1) - 1];
      p90 = past[Math.ceil(PAST * 0.9) - 1];
    }
    const early = r.date < PTT_SINCE, l5 = early ? backup.get(r.date) ?? null : r.l5;
    rows.push({
      date: r.date, t: parse(r.date), taiex: r.taiex, l5, backup: early && l5 != null,
      c5: creativeSince && r.date >= creativeSince ? r.c5 : null,
      low, p90, dd: 0, hi: r.taiex, hiDate: r.date,
    });
  });
  // 加權距前 60 個交易日最高收盤：用接起來的整段算，2019 年初也比得到 2018 年的高點
  rows.forEach((r, k) => {
    for (let j = Math.max(0, k - 60); j <= k; j++) if (rows[j].taiex > r.hi) { r.hi = rows[j].taiex; r.hiDate = rows[j].date; }
    r.dd = r.taiex / r.hi - 1;
  });
  // 備份網站的文章：每篇算進它那天起的 5 個交易日（同 5 日篇數）
  if (history) {
    const position = new Map(rows.map((r, k) => [r.date, k]));
    for (const post of history.posts) {
      const k = position.get(post.day);
      if (k == null) continue;
      for (let j = k; j < Math.min(rows.length, k + 5); j++) if (rows[j].backup) (rows[j].posts ??= []).push(post);
    }
  }
  cached = { source, history: history?.rows, rows };
  return rows;
}

// 創作文：篇數最多的幾天，彼此相隔 20 個交易日以上
function creativePeaks(rows: TrendRow[]) {
  const order = rows.flatMap((r, i) => r.c5 == null ? [] : [i]).sort((a, b) => (rows[b].c5 ?? 0) - (rows[a].c5 ?? 0) || a - b);
  const picked: number[] = [];
  for (const i of order) {
    if (picked.every((j) => Math.abs(i - j) > APART)) picked.push(i);
    if (picked.length >= PEAKS) break;
  }
  return picked.map((i) => rows[i]);
}

// 畢業文：達門檻（LOSS_LINE）的日子相隔 20 個交易日以內算同一波，每一波取篇數最多的第一天
function lossWaves(rows: TrendRow[]) {
  const waves: { start: number; end: number }[] = [];
  rows.forEach((r, i) => {
    if (r.l5 == null || r.l5 < LOSS_LINE) return;
    const last = waves.at(-1);
    if (last && i - last.end <= APART) last.end = i;
    else waves.push({ start: i, end: i });
  });
  return waves.map(({ start, end }) => {
    let peak = start;
    for (let i = start; i <= end; i++) if ((rows[i].l5 ?? 0) > (rows[peak].l5 ?? 0)) peak = i;
    return rows[peak];
  }).reverse();
}

function placeTipBeside(tip: HTMLElement, from: number, to: number, bound: number, gap = 12) {
  const lo = Math.min(from, to), hi = Math.max(from, to);
  tip.style.left = '0px';
  const width = tip.offsetWidth;
  const left = bound - hi >= lo ? Math.min(hi + gap, bound - width) : lo - gap - width;
  tip.style.left = Math.max(0, left) + 'px';
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text != null) el.textContent = text;
  return el;
}

function postsLink(signal: 'loss' | 'creative', text: string) {
  const url = pageUrl('posts');
  url.search = new URLSearchParams({ post: signal, date: 'window-latest' }).toString();
  url.hash = 'lb-posts';
  const a = make('a', 'lb-trend-link', text);
  a.href = url.href;
  return a;
}

// 備份網站的文章：時間（含年份）、標題連到原文、推文數，格式同首頁的文章清單。PTT 上的原文已刪除，連到 pttweb.cc，開新分頁
function backupList(posts: HistoryPost[]) {
  const list = make('ol', 'lb-article-list');
  list.setAttribute('role', 'list');
  for (const post of posts) {
    const item = make('li');
    const time = make('time', 'lb-article-time', post.posted);
    const posted = /^(\d{4}-\d{2}-\d{2}) ((?:[01]\d|2[0-3]):[0-5]\d)$/.exec(post.posted);
    if (posted) {
      time.dateTime = posted[1] + 'T' + posted[2] + '+08:00';
      time.textContent = dateW(posted[1]) + ' ' + posted[2];
    }
    const title = make('div', 'lb-article-title');
    if (/^https:\/\/www\.ptt(?:web)?\.cc\/bbs\/Stock\//.test(post.url)) {
      const a = make('a', '', post.title);
      a.href = post.url; a.target = '_blank'; a.rel = 'noopener';
      title.append(a);
    } else title.append(post.title);
    item.append(time, title);
    if (post.nrec) item.append(make('span', 'lb-article-replies', '推文 ' + post.nrec));
    list.append(item);
  }
  return list;
}

function failed(el: HTMLElement, text: string) {
  el.classList.remove('dash-skeleton');
  el.replaceChildren(make('p', 'lb-err', text));
}

export function registerTrend(dash: Dashboard, charts: () => Charts) {
  // 期間與放大：滑鼠框選、雙指縮放後選單顯示「自訂期間」，出現「重設範圍」，按了回到上次選的期間
  const rangeSelect = document.getElementById('lb-trend-range');
  const resetButton = document.getElementById('lb-trend-zreset');
  const chartBox = document.getElementById('lb-trend-chart');
  const rangeLabel = document.getElementById('lb-trend-date-range');
  // 圖下方的讀數列：還沒選日期時寫操作提示，選了日期換成那天的篇數（同首頁走勢圖）
  const daySummary = document.getElementById('lb-trend-selection');
  const dayHint = document.getElementById('lb-trend-hint');
  const dayReading = daySummary?.querySelector<HTMLElement>('.lb-trend-reading');
  const dayArticles = daySummary?.querySelector('a');
  const dayBackup = make('div', 'lb-trend-backup');   // 備份網站的日子：說明與那 5 日的文章
  dayBackup.hidden = true;
  daySummary?.append(dayBackup);
  const trendRows = (source: DailyRow[]) => {
    const h = dash.data('history');
    return derive(source, h.status === 'ok' ? { rows: h.data, posts: h.posts } : undefined);
  };
  let lastRange = rangeSelect instanceof HTMLSelectElement ? rangeSelect.value : '1y';
  let zoom: [number, number] | null = null;
  let chartWindow: ChartWindow | null = null;
  let selectedDay: string | null = null;
  let selectedKind: ArticleKind | null = null;
  let revealDay = false;
  // 首頁「查交易日」2019/3 以前的日子連過來（?day=YYYY-MM-DD）：選那一天、放大到前後 15 個交易日，列出備份網站的文章
  let linkedDay = new URLSearchParams(location.search).get('day');
  let lastZoom = 0;   // 剛放大完的那一下不要當成「點一下查那天」
  let cancelDrag: (() => void) | undefined;
  const setZoom = (next: [number, number] | null) => {
    zoom = next;
    if (rangeSelect instanceof HTMLSelectElement) rangeSelect.value = next ? 'custom' : lastRange;
    if (resetButton) resetButton.hidden = !next;
    dash.draw('trend-chart');
  };
  if (rangeSelect instanceof HTMLSelectElement) rangeSelect.addEventListener('change', () => {
    if (rangeSelect.value === 'custom') return;
    lastRange = rangeSelect.value;
    setZoom(null);
  });
  resetButton?.addEventListener('click', () => {
    setZoom(null);
    if (rangeSelect instanceof HTMLSelectElement) rangeSelect.focus();   // 按鈕按完會藏起來，焦點交給期間選單
  });
  if (chartBox) {
    chartBox.addEventListener('pointerdown', () => { lastZoom = 0; });
    registerChartTouch(chartBox, () => chartWindow, (start, end) => setZoom([Math.round(start), Math.round(end)]), () => { lastZoom = Date.now(); });
  }
  const showDay = (row: TrendRow | undefined) => {
    if (!daySummary || !dayReading || !dayArticles) return;
    if (dayHint) dayHint.hidden = !!row;
    dayReading.hidden = !row;
    // 首頁走勢圖的文章從 2019/3 起：備份網站的日子改在這裡列出那 5 日的文章
    dayArticles.hidden = !row || row.backup || (row.l5 == null && row.c5 == null);
    dayBackup.hidden = !row?.backup;
    if (!row) return;
    if (row.backup) dayBackup.replaceChildren(make('p', 'lb-cap', BACKUP_NOTE), ...(row.posts ? [backupList(row.posts)] : []));
    const count = (value: number | null) => value == null ? '—' : value + ' 篇';
    const reading = make('p', 'lb-cap');
    reading.append(make('b', '', dateW(row.date)),
      make('span', '', '畢業／虧損文 ' + count(row.l5)), make('span', '', '創作文 ' + count(row.c5)));
    const context = make('p', 'lb-cap lb-trend-day-context');
    context.append(make('span', '', '加權收盤 ' + num(row.taiex, 2)),
      make('span', '', '距 60 日高點 ' + pct(row.dd)));
    if (row.c5 != null) context.append(make('span', '', '創作文平常範圍 ' +
      (row.low != null && row.p90 != null ? row.low + '–' + row.p90 + ' 篇' : '資料未滿一年')));
    dayReading.replaceChildren(reading, context);
    if (!dayArticles.hidden) {
      const kind = selectedKind ?? (row.c5 ? 'creative' : 'loss');
      dayArticles.href = chartLinkUrl(pageUrl('index'), { key: 'chart', day: row.date, market: 'TAIEX',
        range: null, strip: null, articles: kind });
    }
  };

  dash.draw('trend-now', (el) => {
    const d = dash.data('daily');
    if (d.status !== 'ok') { failed(el, '篇數資料載入失敗。'); return; }
    const rows = trendRows(d.data);
    const last = rows[rows.length - 1], prev = rows[rows.length - 6];
    // 大數字是近 5 個交易日；比較用的是再往前的 5 個交易日，寫出日期免得以為是同一段
    const prevRange = prev && rows.length >= 10 ? '（' + md(rows[rows.length - 10].date) + '–' + md(prev.date) + '）' : '';
    el.classList.remove('dash-skeleton');
    el.replaceChildren();
    // 每格：標題、數字（篇數旁是多不多的標籤，跟首頁溫度旁的等級一樣）、幾行說明。加權只當對照，數字小一級
    const cell = (title: string, value: string, unit: string, chip: { text: string; high: boolean } | null,
      lines: (string | Node)[], ref = false) => {
      const box = make('div', ref ? 'lb-trend-cell lb-trend-cell--ref' : 'lb-trend-cell');
      const big = make('p', 'lb-trend-num');
      const figure = make('span', 'lb-trend-figure');
      figure.append(make('b', '', value), make('small', '', unit));
      big.append(figure);
      if (chip) {
        const tag = make('span', 'lb-chip lb-level', chip.text);
        if (chip.high) tag.dataset.tone = 'bottom';   // 達到雙重確認那一項的條件：跟首頁一樣用藍色
        big.append(tag);
      }
      const text = make('div', 'lb-trend-lines');   // 手機上放在數字右邊
      lines.forEach((line) => text.append(typeof line === 'string' ? make('p', '', line) : line));
      box.append(make('h3', '', title), big, text);
      el.append(box);
    };
    const year = rows.slice(-PAST);
    // 數字和單位、括號裡的說明不拆行：窄欄時在詞與詞之間換行
    const nobr = (text: string) => make('span', 'lb-nobr', text);
    const line = (...parts: (string | Node)[]) => { const p = make('p'); p.append(...parts); return p; };
    // 篇數緊跟在「再前 5 個交易日」後面，日期放最後：手機上換行時換在日期前，不會只剩篇數掉到下一行
    const prevLine = (n: number) => line('再前 5 個交易日 ', nobr(n + ' 篇'), ...(prevRange ? [nobr(prevRange)] : []));

    // 畢業文：過去一年大多是 0 篇，所以 0 篇就是平常；LOSS_LINE 是畢業文燈號與雙重確認的門檻
    const l5 = last.l5 ?? 0;
    const zeroDays = year.filter((r) => r.l5 === 0).length;
    const lossDays = year.filter((r) => (r.l5 ?? 0) >= LOSS_LINE).length;
    cell('畢業／虧損文', String(last.l5 ?? '—'), '篇', last.l5 == null ? null
      : { text: l5 >= LOSS_LINE ? '達 ' + LOSS_LINE + ' 篇' : l5 > 0 ? '未達 ' + LOSS_LINE + ' 篇' : '平常', high: l5 >= LOSS_LINE }, [
      ...(prev?.l5 != null ? [prevLine(prev.l5)] : []),
      line('過去一年：', nobr(zeroDays + ' 天 0 篇'), '、', nobr(lossDays + ' 天達 ' + LOSS_LINE + ' 篇')),
      postsLink('loss', '看這幾天的畢業文'),
    ]);

    // 創作文：跟平常範圍（過去一年中間八成）比，再給過去一年最多的那次當尺度
    const c5 = last.c5 ?? 0;
    const band = last.low != null && last.p90 != null ? [last.low, last.p90] as const : null;
    const top = year.reduce((best, r) => (r.c5 ?? 0) > (best.c5 ?? 0) ? r : best, year[0]);
    cell('創作文', String(last.c5 ?? '—'), '篇', !band || last.c5 == null ? null
      : { text: c5 > band[1] ? '比平常多' : c5 >= band[0] ? '平常' : '比平常少', high: c5 > band[1] }, [
      ...(prev?.c5 != null ? [prevLine(prev.c5)] : []),
      ...(band ? [line('平常 ', nobr(band[0] + '–' + band[1] + ' 篇'), nobr('（過去一年中間八成）'))] : []),
      ...(top?.c5 ? [line('過去一年最多 ', nobr(top.c5 + ' 篇（' + md(top.date) + '）'))] : []),
      postsLink('creative', '看這幾天的創作文'),
    ]);

    // 加權：距前 60 個交易日最高收盤
    const ddLine = make('p');
    ddLine.append('距 60 日高點 ', make('b', last.dd < 0 ? 'lb-down' : '', pct(last.dd)));
    cell('加權指數', num(last.taiex), '點', null, [shortDay(last.date) + '收盤', ddLine], true);
  });

  dash.draw('trend-chart', (el) => {
    const d = dash.data('daily'), e = dash.data('events'), h = dash.data('history');
    cancelDrag?.();
    chartWindow = null;
    if (d.status !== 'ok') { failed(el, '篇數資料載入失敗。'); return; }
    const d3 = charts();
    const all = trendRows(d.data);
    // 「全部」從資料的第一年起（每日資料從 2015 年起）
    const allOption = rangeSelect?.querySelector('option[value="all"]');
    if (allOption && all.length) allOption.textContent = all[0].date.slice(0, 4) + ' 年至今';
    if (linkedDay) {
      const position = all.findIndex((row) => row.date === linkedDay);
      linkedDay = null;
      if (position >= 0) {
        selectedDay = all[position].date;
        revealDay = true;
        zoom = [Math.max(0, position - 15), Math.min(all.length - 1, position + 15)];
        if (rangeSelect instanceof HTMLSelectElement) rangeSelect.value = 'custom';
        if (resetButton) resetButton.hidden = false;
      }
    }
    const latestDate = all[all.length - 1]?.t;
    const back = latestDate && (lastRange === 'all' ? null : lastRange === '6m' ? d3.utcMonth.offset(latestDate, -6)
      : d3.utcYear.offset(latestDate, -(RANGE_YEARS[lastRange] ?? 1)));
    const dayIndex = d3.bisector((row: TrendRow) => row.date);
    const start = zoom?.[0] ?? (back ? dayIndex.left(all, back.toISOString().slice(0, 10)) : 0);
    const end = zoom?.[1] ?? all.length - 1;
    const rows = all.slice(start, end + 1);
    el.classList.remove('dash-skeleton');
    el.replaceChildren();
    if (rows.length < 2) {
      el.removeAttribute('tabindex');
      el.onkeydown = null;
      if (rangeLabel) rangeLabel.textContent = '';
      showDay(undefined);
      failed(el, '這段期間沒有資料，請按「重設範圍」。');
      return;
    }
    const lastSlot = rows.length - 1, firstRow = rows[0], lastRow = rows[lastSlot];
    const rangeText = slash(firstRow.date) + ' – ' + slash(lastRow.date);
    if (rangeLabel && rangeLabel.textContent !== rangeText) rangeLabel.textContent = rangeText;

    const W = Math.max(280, el.clientWidth), narrow = W < 560;
    const priceH = narrow ? 84 : 116, lossH = narrow ? 102 : 122, creH = narrow ? 134 : 166, gap = 34;
    const room = 26;   // 畢業文、創作文軌道頂端留給標籤：最高點的標籤放在點上方，不撞到軌道標題
    const pTop = 22, pBot = pTop + priceH, lTop = pBot + gap, lBot = lTop + lossH, cTop = lBot + gap, cBot = cTop + creH;
    const H = cBot + 26;
    const hasBackup = rows.some((r) => r.backup);
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img')
      .attr('aria-label', '加權指數（灰色區塊是大跌段）、畢業／虧損文與創作文近 5 個交易日篇數的走勢，創作文附平常範圍'
        + (hasBackup ? '。2019 年 3 月以前的畢業文畫成灰色線，收錄不完整，只當參考，不算進溫度與回測。' : ''));
    const backupKey = document.getElementById('lb-trend-legacy');
    if (backupKey) backupKey.hidden = !hasBackup;

    // 刻度
    const [lo, hi] = d3.extent(rows, (r) => r.taiex);
    if (lo == null || hi == null) return;
    const yP = d3.scaleLog().domain([lo * 0.97, hi * 1.03]).range([pBot, pTop]);
    // 對數刻度太多時，先留 1、2、5 開頭的整數（10,000、20,000、50,000），不夠再隔一個留一個
    let pTicks = yP.ticks(4).filter((v) => v >= lo * 0.97 && v <= hi * 1.03);
    if (pTicks.length > 4) {
      const round = pTicks.filter((v) => [1, 2, 5].includes(Math.round(v / 10 ** Math.floor(Math.log10(v)))));
      pTicks = round.length >= 2 ? round : pTicks;
    }
    while (pTicks.length > 4) pTicks = pTicks.filter((_, i) => i % 2 === 0);
    const lossMax = Math.max(LOSS_LINE + 1, d3.max(rows, (r) => r.l5) ?? 0);
    const yL = d3.scaleLinear().domain([0, lossMax]).range([lBot, lTop + room]);
    const lTicks = [0, LOSS_LINE, ...(lossMax >= LOSS_LINE * 2 ? [lossMax] : [])];
    const creMax = Math.max(8, d3.max(rows, (r) => Math.max(r.c5 ?? 0, r.p90 ?? 0)) ?? 0);
    const yC = d3.scaleLinear().domain([0, creMax]).nice(4).range([cBot, cTop + room]);
    const cTicks = yC.ticks(4).filter(Number.isInteger);

    const labels = [...pTicks.map((v) => num(v)), ...lTicks.map(String), ...cTicks.map(String)];
    const probe = svg.append('g').selectAll<SVGTextElement, string>('text').data(labels).join('text').text((t) => t);
    const labW = Math.max(...probe.nodes().map((n) => n.getComputedTextLength()));
    probe.remove();
    const m = { l: Math.ceil(labW) + 10, r: narrow ? 34 : 54 };   // 右邊留給最新一天的數值
    // 三條線與手勢共用交易日索引，週末與休市日不占空間。
    const x = d3.scaleLinear().domain([0, lastSlot]).range([m.l, W - m.r]).clamp(true);
    const slotAt = (px: number) => Math.round(x.invert(px));
    chartWindow = { start, end, min: 0, max: all.length - 1, minSpan: Math.min(lastSlot, 20),
      left: m.l, width: W - m.l - m.r, viewWidth: W };

    const grid = (ticks: number[], y: (v: number) => number, format: (v: number) => string) => {
      svg.append('g').attr('class', 'lb-grid').selectAll('line').data(ticks).join('line')
        .attr('x1', m.l).attr('x2', W - m.r).attr('y1', y).attr('y2', y);
      svg.append('g').selectAll('text').data(ticks).join('text')
        .attr('x', m.l - 6).attr('y', (v) => y(v) + 4).attr('text-anchor', 'end').text(format);
    };
    grid(pTicks, yP, (v) => num(v));
    grid(lTicks, yL, String);
    grid(cTicks, yC, String);
    const track = (y: number, text: string) => {
      const node = svg.append('text').attr('class', 'lb-chart-track').attr('x', m.l).attr('y', y).text(text).node();
      const box = node?.getBBox();
      return box ? { left: box.x - 4, top: box.y - 2, right: box.x + box.width + 6, bottom: box.y + box.height + 2 } : null;
    };
    const priceTitle = track(pTop - 9, '加權指數（點）');
    const lossTitle = track(lTop - 11, '畢業／虧損文（5 日篇數）');
    const creTitle = track(cTop - 11, '創作文（5 日篇數）');

    const withYear = +lastRow.t - +firstRow.t > 400 * 86400000;
    // 日期刻度跟首頁走勢圖一樣：挑年初、月初（落在當期第一個交易日），1 月標年份、其他月初標「3月」，其他刻度標最近的交易日。
    // 近 5 年、近 10 年也只標幾個年份，不會擠在一起
    const timeIndex = d3.bisector((row: TrendRow) => +row.t);
    const yearText = d3.utcFormat('%Y'), monthText = d3.utcFormat('%-m月');
    const tickLabels = new Map<number, string>();
    for (const date of d3.scaleUtc().domain([firstRow.t, lastRow.t]).ticks(narrow ? 4 : 8)) {
      const boundary = date.getUTCDate() === 1;
      const i = Math.min(lastSlot, boundary ? timeIndex.left(rows, +date) : timeIndex.center(rows, +date));
      if (boundary || !tickLabels.has(i)) tickLabels.set(i, !boundary ? md(rows[i].date) : date.getUTCMonth() === 0 ? yearText(date) : monthText(date));
    }
    svg.append('g').attr('class', 'lb-axis').attr('transform', `translate(0,${H - 20})`)
      .call(d3.axisBottom<number>(x).tickValues([...tickLabels.keys()]).tickSizeOuter(0).offset(0)
        .tickFormat((i) => tickLabels.get(i) ?? ''));

    // 大跌段（跟首頁走勢圖同一份資料）：加權比 60 日高點跌 10% 以上，灰色區塊從高點畫到最低收盤，只畫在指數軌。
    // 2026/12/5 回測延伸到 2015 年以後，2015–2018 的大跌段也在 events.json。事件資料載入失敗時照樣畫圖，只是沒有大跌段
    const drops: Drop[] = (e.status === 'ok' ? e.data.filter((r): r is DropEvent => r.signal === 'drop') : [])
      .filter((r) => r.end >= firstRow.date && r.start <= lastRow.date);
    const dropX0 = (r: Drop) => x(dayIndex.left(rows, r.start));
    const dropX1 = (r: Drop) => x(dayIndex.right(rows, r.end) - 1);
    svg.append('g').attr('aria-hidden', 'true').selectAll('rect').data(drops).join('rect').attr('class', 'lb-drop')
      .attr('x', dropX0).attr('width', (r) => Math.max(1, dropX1(r) - dropX0(r))).attr('y', pTop).attr('height', priceH);

    // 加權指數
    svg.append('path').datum(rows).attr('fill', 'none').attr('stroke-width', 1.4).style('stroke', 'var(--ink-2)')
      .attr('d', d3.line<TrendRow>().x((_, i) => x(i)).y((r) => yP(r.taiex)));

    // 畢業文：篇數是整數，畫成階梯。備份網站的日子只當參考，畫灰色線（同首頁的試算溫度），不填色
    const hasLoss = (r: TrendRow) => r.l5 != null && !r.backup;
    svg.append('path').datum(rows).style('fill', 'var(--wash-blue)')
      .attr('d', d3.area<TrendRow>().defined(hasLoss).curve(d3.curveStepAfter).x((_, i) => x(i)).y0(yL(0)).y1((r) => yL(r.l5 ?? 0)));
    svg.append('path').datum(rows).attr('fill', 'none').attr('stroke-width', 1.3).style('stroke', 'var(--lamp-blue)')
      .attr('d', d3.line<TrendRow>().defined(hasLoss).curve(d3.curveStepAfter).x((_, i) => x(i)).y((r) => yL(r.l5 ?? 0)));
    if (hasBackup) svg.append('path').datum(rows).attr('class', 'lb-legacy-line')
      .attr('d', d3.line<TrendRow>().defined((r) => r.backup).curve(d3.curveStepAfter).x((_, i) => x(i)).y((r) => yL(r.l5 ?? 0)));
    svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', yL(LOSS_LINE)).attr('y2', yL(LOSS_LINE))
      .style('stroke', 'var(--ink-3)').attr('stroke-dasharray', '4 3');

    // 創作文：灰色帶是平常範圍，超出的部分填淺藍
    const hasBand = (r: TrendRow) => r.low != null && r.p90 != null;
    svg.append('path').datum(rows).attr('class', 'lb-trend-band')
      .attr('d', d3.area<TrendRow>().defined(hasBand).x((_, i) => x(i)).y0((r) => yC(r.low ?? 0)).y1((r) => yC(r.p90 ?? 0)));
    const hasCreative = (r: TrendRow) => r.c5 != null;
    svg.append('path').datum(rows).style('fill', 'var(--wash-blue)')
      .attr('d', d3.area<TrendRow>().defined((r) => hasCreative(r) && hasBand(r)).x((_, i) => x(i))
        .y0((r) => yC(r.p90 ?? 0)).y1((r) => yC(Math.max(r.c5 ?? 0, r.p90 ?? 0))));
    svg.append('path').datum(rows).attr('fill', 'none').attr('stroke-width', 1.4).style('stroke', 'var(--lamp-blue)')
      .attr('d', d3.line<TrendRow>().defined(hasCreative).x((_, i) => x(i)).y((r) => yC(r.c5 ?? 0)));

    // 自動標點：畫面內創作文的高峰（高出平常範圍、彼此相隔夠遠，手機 2 個、電腦 4 個）、
    // 畢業文達門檻的每一波（標篇數最多的那天）。標籤放不下就略過，不蓋到線、標題和其他標籤。
    // 畫面包含最新一天時，三條線的尾端畫空心圈，右邊留白寫最新的數值
    const latest = end === all.length - 1;
    const inner = (i: number) => i > 0 && i < lastSlot;   // 頭尾可能是被切掉的半段，不算高峰
    const peakIdx: number[] = [];
    const apart = Math.max(5, Math.min(APART, Math.round(rows.length / 12)));   // 放大後高峰可以靠近一點（最少 5 個交易日）
    rows.flatMap((r, i) => r.c5 != null && inner(i) && r.c5 >= (rows[i - 1].c5 ?? 0) && r.c5 >= (rows[i + 1].c5 ?? 0)
      && (r.p90 != null ? r.c5 > r.p90 : r.c5 >= CREATIVE_FLOOR) ? [i] : [])
      .sort((a, b) => (rows[b].c5 ?? 0) - (rows[a].c5 ?? 0) || b - a)
      .forEach((i) => { if (peakIdx.length < (narrow ? 2 : 4) && peakIdx.every((j) => Math.abs(i - j) > apart)) peakIdx.push(i); });
    const waves: { last: number; peak: number }[] = [];
    rows.forEach((r, i) => {
      if (r.l5 == null || r.l5 < LOSS_LINE) return;
      const wave = waves[waves.length - 1];
      if (wave && i - wave.last <= APART) { wave.last = i; if (r.l5 > (rows[wave.peak].l5 ?? 0)) wave.peak = i; }
      else waves.push({ last: i, peak: i });
    });
    const waveIdx = waves.map((w) => w.peak).filter(inner);   // 最多的那天在畫面頭尾：那一波被切到，不標
    const stepLine = rows.flatMap((r, i) => r.l5 == null ? [] : [{ x: x(i), y: yL(r.l5) }, ...(i < lastSlot ? [{ x: x(i + 1), y: yL(r.l5) }] : [])]);
    const creLine = rows.flatMap((r, i) => r.c5 == null ? [] : [{ x: x(i), y: yC(r.c5) }]);
    const markGroup = svg.append('g').attr('aria-hidden', 'true');
    const ends = !latest ? [] : [
      ...(lastRow.c5 == null ? [] : [{ y: yC(lastRow.c5), text: lastRow.c5 + '篇' }]),
      ...(lastRow.l5 == null ? [] : [{ y: yL(lastRow.l5), text: lastRow.l5 + '篇' }]),
      ...(narrow ? [] : [{ y: yP(lastRow.taiex), text: num(lastRow.taiex) }]),   // 手機右邊放不下指數
    ].map((end) => ({ ...end, x: x(lastSlot), radius: 4 }));
    ([[peakIdx, (r: TrendRow) => r.c5, yC, lBot + 6, cBot + 2, creLine, creTitle],
      [waveIdx, (r: TrendRow) => r.l5, yL, pBot + 6, lBot + 2, stepLine, lossTitle]] as const).forEach(([idx, value, y, top, bottom, line, title]) => {
      const points = idx.map((i) => ({ x: x(i), y: y(value(rows[i]) ?? 0), radius: 4 }));
      // 放不下全部時，篇數多的先標，一樣多就先標近的
      const rank = [...idx].sort((a, b) => (value(rows[b]) ?? 0) - (value(rows[a]) ?? 0) || b - a);
      const placed = drawChartLabels(svg, idx.map((i, k) => ({ x: points[k].x, y: points[k].y, day: i, priority: rank.indexOf(i), manual: false,
        text: shortDate(rows[i].date, withYear) + ' ' + (value(rows[i]) ?? 0) + '篇' })), [...points, ...ends],
      { left: m.l, top, right: W - m.r, bottom }, line, title ? [title] : []);
      // 只替放得下標籤的高峰畫點，免得圖上有點沒字；備份網站的日子畫灰點
      placed.forEach((label) => markGroup.append('circle').attr('class', rows[label.day].backup ? 'lb-trend-mark lb-trend-mark--ref' : 'lb-trend-mark')
        .attr('cx', label.x).attr('cy', label.y).attr('r', 3.5));
    });
    ends.forEach((end) => {
      markGroup.append('circle').attr('class', 'lb-trend-mark lb-trend-mark--now').attr('cx', end.x).attr('cy', end.y).attr('r', 3.5);
      markGroup.append('text').attr('class', 'lb-chart-label').attr('data-manual', '').attr('x', W - m.r + 7).attr('y', end.y + 4).text(end.text);
    });
    // 大跌段的最低點：小圓點，下方標這段的跌幅（放不下改標上方，再不行標在這段的中間）；跌得深的先標
    const dayOf = new Map(rows.map((r, i) => [r.date, i]));
    const lows = drops.flatMap((r) => {
      const i = dayOf.get(r.end);
      if (i == null) return [];
      const mid = Math.round((dayIndex.left(rows, r.start) + i) / 2);
      return [{ depth: r.depth, day: i, x: x(i), y: yP(rows[i].taiex), radius: 4, alternates: [{ x: x(mid), y: yP(rows[mid].taiex) }] }];
    });
    lows.forEach((low) => markGroup.append('circle').attr('class', 'lb-drop-low').attr('cx', low.x).attr('cy', low.y).attr('r', 2.5));
    const dropRank = [...lows].sort((a, b) => a.depth - b.depth || b.day - a.day);
    drawChartLabels(svg, lows.map((low) => ({ x: low.x, y: low.y, day: low.day, text: low.depth.toFixed(1) + '%',
      priority: dropRank.indexOf(low), manual: false, offsets: DROP_OFFSETS, alternates: low.alternates })),
    [...lows, ...ends], { left: m.l, top: 4, right: W - m.r, bottom: pBot + 10 }, rows.map((r, i) => ({ x: x(i), y: yP(r.taiex) })),
    [priceTitle, lossTitle].filter((box) => box != null));

    // 查某一天
    const tip = make('div', 'lb-tip');
    tip.hidden = true;
    tip.setAttribute('aria-hidden', 'true');
    el.append(tip);
    const rule = svg.append('line').attr('y1', pTop - 4).attr('y2', H - 20).style('stroke', 'var(--cds-chart-reference)').attr('opacity', 0);
    // 游標那天在三條線上的點
    const dots = ([['taiex', yP], ['l5', yL], ['c5', yC]] as const).map(([key, y]) => ({ key, y,
      dot: svg.append('circle').attr('class', 'lb-trend-dot').attr('r', 3.5).attr('opacity', 0) }));
    let activeSlot = selectedDay ? dayOf.get(selectedDay) ?? -1 : -1;
    let hoverSlot = -1;
    const mark = (slot: number, selected = false) => {
      const r = rows[slot];
      const cx = r ? x(slot) : 0;
      rule.attr('x1', cx).attr('x2', cx).attr('opacity', r ? 1 : 0).classed('lb-pick', selected);
      dots.forEach(({ key, y, dot }) => {
        const value = r?.[key];
        dot.attr('opacity', value == null ? 0 : 1).attr('cx', cx).attr('cy', value == null ? 0 : y(value));
      });
    };
    const hide = () => {
      hoverSlot = -1;
      tip.hidden = true;
      mark(activeSlot, true);
    };
    const select = (slot: number, kind: ArticleKind | null = null) => {
      activeSlot = slot;
      selectedDay = rows[slot].date;
      selectedKind = kind;
      hide();
      showDay(rows[slot]);
    };
    const show = (px: number) => {
      const slot = slotAt(px);
      if (slot === hoverSlot) return;
      hoverSlot = slot;
      const r = rows[slot];
      mark(slot);
      const count = (n: number | null) => n == null ? '—' : n + ' 篇';
      tip.replaceChildren(make('b', '', dateW(r.date)), make('div', '', '畢業／虧損文 ' + count(r.l5) + (r.backup ? '（參考）' : '')),
        make('div', '', '創作文 ' + count(r.c5)));
      tip.hidden = false;
      const k = el.clientWidth / W;
      const center = x(slot) * k;
      placeTipBeside(tip, center, center, el.clientWidth);
      tip.style.top = '8px';
    };
    el.tabIndex = 0;
    el.onkeydown = (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        if (activeSlot < 0) select(lastSlot);
        if (dayArticles && !dayArticles.hidden) dayArticles.click();
        return;
      }
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const offset = event.key === 'ArrowLeft' ? -1 : 1;
      select(activeSlot < 0 ? lastSlot : Math.max(0, Math.min(lastSlot, activeSlot + offset)));
    };
    hide();
    showDay(rows[activeSlot]);
    if (revealDay) {
      revealDay = false;
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: 'center' });
    }
    // 電腦：按住滑鼠左右拖曳放大（手機的雙指縮放在 chart-touch.ts）
    const selection = svg.append('rect').attr('y', pTop - 4).attr('height', H - 20 - (pTop - 4)).attr('width', 0)
      .style('fill', 'var(--cds-chart-muted)').style('pointer-events', 'none').attr('opacity', 0.35);
    const node = svg.node();
    // 刻度旁與底部日期軸都能起拖；查那天與提示框仍由繪圖區接收（同首頁走勢圖）
    const interaction = svg.append('g').attr('fill', 'transparent').style('cursor', 'crosshair')
      .on('pointerdown', (evt: PointerEvent) => {
        if (evt.pointerType !== 'mouse' || evt.button !== 0 || !node) return;
        evt.preventDefault();
        cancelDrag?.();
        const plotX = (event: PointerEvent) => Math.max(m.l, Math.min(W - m.r, d3.pointer(event, node)[0]));
        const startX = plotX(evt), { pointerId } = evt;
        const drag = new AbortController();
        const finish = (next: [number, number] | null = null) => {
          drag.abort();
          cancelDrag = undefined;
          selection.attr('width', 0);
          if (next) setZoom(next);
        };
        cancelDrag = () => finish();
        hide();
        let endX = startX;   // 灰框目前的另一端
        const release = (px: number) => {
          if (Math.abs(px - startX) <= 8) { finish(); return; }   // 沒拖動：當成點一下
          lastZoom = Date.now();
          const a = slotAt(Math.min(px, startX)), b = slotAt(Math.max(px, startX));
          finish(a < b ? [start + a, start + b] : null);
        };
        const options = { capture: true, signal: drag.signal };
        window.addEventListener('pointermove', (event) => {
          if (event.pointerId !== pointerId) return;
          // 已經沒按著，pointerup 卻還沒到：當成在灰框的位置放開。Mac 用觸控板按壓拖動時，Chrome 放開前有時會先送來這種移動
          if (!(event.buttons & 1)) { release(endX); return; }
          endX = plotX(event);
          selection.attr('x', Math.min(endX, startX)).attr('width', Math.abs(endX - startX));
        }, options);
        window.addEventListener('pointerup', (event) => {
          if (event.pointerId === pointerId) release(plotX(event));
        }, options);
        window.addEventListener('pointercancel', (event) => { if (event.pointerId === pointerId) finish(); }, options);
        window.addEventListener('blur', () => finish(), { signal: drag.signal });
      });
    interaction.append('rect').attr('width', W).attr('height', H);
    interaction.append('rect').attr('x', m.l).attr('width', W - m.l - m.r).attr('height', H - 20)
      .on('pointermove', (evt: PointerEvent) => { if (evt.pointerType !== 'touch' && !cancelDrag) show(d3.pointer(evt)[0]); })
      .on('click', (evt: MouseEvent) => {
        if (Date.now() - lastZoom < 400) return;
        const [px, py] = d3.pointer(evt);
        select(slotAt(px), py >= cTop - 15 ? 'creative' : py >= lTop - 15 ? 'loss' : null);
      })
      .on('pointerleave', (evt: PointerEvent) => { if (evt.pointerType !== 'touch' && !cancelDrag) hide(); });
  });

  dash.draw('trend-waves', (el) => {
    const d = dash.data('daily');
    if (d.status !== 'ok') { failed(el, '篇數資料載入失敗。'); return; }
    const rows = trendRows(d.data);
    const last = rows[rows.length - 1];
    el.classList.remove('dash-skeleton');
    el.replaceChildren();
    const wrap = make('div', 'lb-trend-waves');
    const list = (title: string, now: number, past: TrendRow[], kind: ArticleKind, value: (r: TrendRow) => number) => {
      const box = make('div', 'lb-trend-list');
      const ul = make('ul', 'lb-trend-bars');
      const max = Math.max(now, ...past.map(value), 1);
      const item = (row: TrendRow, v: number, current: boolean) => {
        const li = make('li', current ? 'is-now' : row.backup ? 'is-ref' : '');
        const name = make('span', 'lb-trend-bar-label');
        if (current) name.append('現在（' + md(row.date) + '）');
        else {
          const date = make('button', 'lb-trend-wave-date', slash(row.date));
          date.type = 'button';
          date.setAttribute('aria-label', '在篇數走勢查看 ' + slash(row.date));
          date.onclick = () => {
            selectedDay = row.date;
            selectedKind = kind;
            revealDay = true;
            const position = rows.indexOf(row);
            if (chartWindow && position >= chartWindow.start && position <= chartWindow.end) dash.draw('trend-chart');
            else setZoom([Math.max(0, position - 15), Math.min(rows.length - 1, position + 15)]);
            dash.openSection?.('lb-trend');
          };
          name.append(date);
        }
        name.append(make('small', '', '加權距高點 ' + pct(row.dd)));
        if (row.backup) name.append(make('small', '', '只當參考'));
        const bar = make('span', 'lb-trend-bar');
        const fill = make('i');
        fill.style.width = (v / max * 100).toFixed(1) + '%';
        bar.append(fill);
        li.append(name, bar, make('b', '', String(v)));
        ul.append(li);
      };
      item(last, now, true);
      past.forEach((r) => item(r, value(r), false));
      box.append(make('h3', '', title), ul);
      wrap.append(box);
    };
    const peaks = creativePeaks(rows), waves = lossWaves(rows);
    list('創作文：5 日篇數最多的 ' + peaks.length + ' 次', last.c5 ?? 0, peaks, 'creative', (r) => r.c5 ?? 0);
    list('畢業／虧損文：5 日達 ' + LOSS_LINE + ' 篇的 ' + waves.length + ' 波', last.l5 ?? 0, waves, 'loss', (r) => r.l5 ?? 0);
    el.append(wrap);
  });
}
