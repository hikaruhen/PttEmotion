import type { BaseType, Selection } from 'd3';
import { backtestSignals, eventColumnNames, families, isOption, markets, postSignals, statusSignals, validDate } from './data.ts';
import type { BacktestEvent, BacktestSignal, DailyRow, EarlySignal, EventField, EventRow, Family, LampSignal, LampState, Market, PostRow, PostSignal, StatusRow, StatusSignal, SummaryRow } from './data.ts';
import type { Dashboard } from './runtime.ts';
import { articleKinds, chartLinkUrl, chartSections, readChartLink } from './chart-link.ts';
import type { ArticleKind, ChartKey } from './chart-link.ts';
import { drawChartLabels } from './chart-labels.ts';
import { registerChartTouch } from './chart-touch.ts';
import type { ChartWindow } from './chart-touch.ts';
import { registerReadingComparison } from './reading-comparison.ts';
import { registerReportStatus } from './report-status.ts';
import { registerBacktestTabs } from './backtest-tabs.ts';
import { registerTableHeads } from './table-head.ts';
import { registerTrend } from './trend.ts';
import { pageUrl, sectionBase, sectionHref } from './pages.ts';
import { dualDrop, dualLoss, dualStatus, FAM, plainLabel, shortDay, temperatureLevels as T_LEVELS } from './signals.ts';

type MaybeNumber = number | null | undefined;
type Zoom = [Date, Date] | null;
type UrlParams = Record<string, string | null>;
type Cell = [text: string | null | undefined, value?: MaybeNumber, note?: string];
type SignalLabels = [LampSignal, string][];
const ranges = ['all', '10y', '5y', '3y', '1y', '6m', '3m', '1m'] as const;
type Range = typeof ranges[number];

// 比例的分母不到這個數時寫成次數（4/4 次）而不是百分比，回測表與首頁說明都照這個
const FEW = 10;
const signedReturn = (value: number) => (value > 0 ? '+' : '') + value.toFixed(2);
const excessPoints = (value: MaybeNumber, showUnit = false) => value == null ? '—' : signedReturn(value) + (showUnit ? ' 個百分點' : '');

function eventArticlePeriod(signal: BacktestSignal, date: string) {
  if (isOption(postSignals, signal)) return date;
  if (signal === 'dual' || signal.startsWith('thermo')) return 'window-' + date;
  return null;
}

// 圖表提示框放在空間比較多的一側：游標在圖的左半邊就放右邊，右半邊就放左邊，不蓋住正在看的地方（最近的資料都在圖的右邊）。
// from、to 是要露出來的範圍（游標與它對到的那一天；假日的空檔裡兩者會差一段），提示框放在範圍外。
// 只看位置、不看提示框寬度，每天內容長短不同也不會在兩側之間來回跳；那一側放不下（圖太窄）才貼齊邊緣。
// 先把 left 歸零再量寬度，不然絕對定位的寬度會被右邊剩下的空間壓窄
function placeTipBeside(tip: HTMLElement, from: number, to: number, bound: number, gap = 12) {
  const lo = Math.min(from, to), hi = Math.max(from, to);
  tip.style.left = '0px';
  const width = tip.offsetWidth;
  const left = bound - hi >= lo ? Math.min(hi + gap, bound - width) : lo - gap - width;
  tip.style.left = Math.max(0, left) + 'px';
}

function present<T>(value: T): value is NonNullable<T> {
  return value != null;
}

function candleReadings(row: DailyRow, index: 'taiex' | 'tpex') {
  const candle = row[`${index}_candle`], close = row[index];
  return candle && close != null
    ? [['開盤', candle.open], ['最高', candle.high], ['最低', candle.low], ['收盤', close]] as const
    : undefined;
}

function requireElement<T extends HTMLElement>(element: Element | null | undefined, type: new () => T): T {
  if (!(element instanceof type)) throw new Error('儀表板缺少 ' + type.name);
  return element;
}

function byId<T extends HTMLElement>(id: string, type: new () => T): T {
  return requireElement(document.getElementById(id), type);
}

// 網站分頁之後，各區段只在自己那一頁：找不到就回傳 null，由呼叫的地方略過
function optionalById<T extends HTMLElement>(id: string, type: new () => T): T | null {
  const element = document.getElementById(id);
  return element ? requireElement(element, type) : null;
}

type ViewState = {
  ix: Market;
  range: Range;
  evsig: BacktestSignal;
  eventIndex: Market;
  eventDate: string | null;
  psig: PostSignal;
  pevent: string | null;
  zMain: Zoom;
};

// 燈號短名（回測頁的訊號名稱也用）；圖下燈號列只畫落底訊號，單日跌 3% 不計分，標「對照」
const famLabels = (family: Family): SignalLabels => FAM[family].map(([signal, label]) => [signal, plainLabel(label)]);
const strips: Record<Family, SignalLabels> = {
  bottom: [...famLabels('bottom'), ['bigdrop', '單日跌3%（對照）']],
  warn: famLabels('warn'),
  top: famLabels('top'),
};
const lampShort = Object.fromEntries([...strips.bottom, ...strips.top, ...strips.warn]) as Record<LampSignal, string>;

export function registerDashboard(dash: Dashboard, charts: () => typeof import('./charts.ts')) {
  registerReadingComparison(dash.today);
  registerReportStatus(dash.today, dash.dataUrl);
  registerTrend(dash, charts);   // PTT 趨勢頁（trend/）
  let sharedDay = readChartLink(new URL(location.href));
  const state: ViewState = {
    ix: sharedDay?.market ?? 'TAIEX', range: '1y',
    evsig: 'thermo95', eventIndex: 'TAIEX', eventDate: null, psig: 'creative', pevent: null,
    zMain: null,
  };
  const LB = {
    ...state,
    BORDER: ['dual', 'thermo95', 'thermo90', 'combo4', 'combo3', 'combo5_3', 'vix_high', 'pc_high', 'foreign', 'margin', 'default', 'loss', 'creative', 'bigdrop'] satisfies BacktestSignal[],
    WORDER: ['fut_short', 'fut_ratio_short', 'fut_chg_short'] satisfies BacktestSignal[],
    TORDER: ['gcombo4', 'gcombo3', 'vix_low', 'pc_low', 'fut_long', 'foreign_buy', 'margin_up', 'turnover', 'hot_ptt', 'stretch'] satisfies BacktestSignal[],
    STRIP: strips.bottom,
    FAM,
    FAMC: { bottom: 'var(--lamp-blue)', top: 'var(--lamp-red)', warn: 'var(--lamp-amber)' },
    // 短名：燈號跟首頁燈號列同一個（signals.ts 的 FAM）
    SHORT: { ...lampShort, dual: '雙重確認', thermo95: '溫度≥95', thermo90: '溫度≥90', thermo85: '溫度≥85', thermo80: '溫度≥80', combo4: '落底≥4', combo3: '落底≥3', combo5_3: '原5訊號≥3',
      bigdrop: '單日跌3%', gcombo4: '過熱≥4', gcombo3: '過熱≥3' } satisfies Record<BacktestSignal, string>,
    parse: (date: string) => new Date(date + 'T00:00:00Z'),
    iso: (date: Date) => date.toISOString().slice(0, 10),
    date: (date: Date) => date.toISOString().slice(0, 10).replaceAll('-', '/'),
    dateW: (date: Date) => date.toISOString().slice(0, 10).replaceAll('-', '/') + '（' + '日一二三四五六'[date.getUTCDay()] + '）',
    // 1 月 1 日的刻度標年份，其他月初標「3月」，月中標「月/日」；不論期間長短都看刻度本身，才不會出現一排重複的年份（「2026/03」在窄一點的寬度也會互相擠到）
    axisFormat: () => {
      const d3 = charts(), year = d3.utcFormat('%Y'), month = d3.utcFormat('%-m月'), day = d3.utcFormat('%m/%d');
      return (date: Date) => date.getUTCDate() !== 1 ? day(date) : date.getUTCMonth() === 0 ? year(date) : month(date);
    },
    pct: (x: MaybeNumber) => x == null ? '—' : signedReturn(x) + '%',
    pct0: (x: MaybeNumber) => x == null ? '—' : Math.round(x) + '%',
    // 樣本不到 10 筆只寫次數（3/5 次），10 筆以上只寫百分比：同 share，同一列的比例才是同一種寫法
    within5: (r: SummaryRow): string => r.ext_within5 == null ? '—' :
      r.ext_n && r.ext_n < FEW ? r.ext_within5_n + '/' + r.ext_n + ' 次' : LB.pct0(r.ext_within5),
    // 一波亮燈的期間「2026/11/17–11/26」：開頭是事件明細記的那天（last_event），結尾是最後亮燈的那天（last_lit）
    span: (start: string | null | undefined, end: string | null | undefined): string => {
      if (!end) return '無';
      const e = LB.date(LB.parse(end));
      if (!start || start >= end) return e;
      const b = LB.date(LB.parse(start));
      return b + '–' + (b.slice(0, 4) === e.slice(0, 4) ? e.slice(5) : e);
    },
    num: (x: MaybeNumber, d?: number) => x == null ? '—' : Number(x).toLocaleString('en-US', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }),
    cls: (x: number) => x == null ? '' : x > 0 ? 'lb-up' : x < 0 ? 'lb-down' : '',
    done: (el: HTMLElement) => el.classList.remove('dash-skeleton'),
    titles: (r: EventRow) => (r.loss_titles == null || r.loss_titles === '' ? [] : Array.isArray(r.loss_titles) ? r.loss_titles : String(r.loss_titles).split('｜')).filter(Boolean),
    evLines: (r: EventRow, includeTitles = true) => [r.note ? '事件：' + r.note : '', r.themes ? '標題主題：' + r.themes : '', includeTitles && LB.titles(r).length ? '畢業文：' + LB.titles(r).slice(0, 2).join('、') : ''].filter(Boolean),
    // 在圖上畫一顆燈：s = 'on' 實心、'recent' 外圈加內點、'off' 空心
    lampSvg: <P extends BaseType, PD>(g: Selection<SVGGElement, unknown, P, PD>, cx: number, cy: number, r: number, color: string, s: LampState) => {
      g.append('circle').attr('cx', cx).attr('cy', cy).attr('r', r - 1).style('fill', s === 'on' ? color : 'var(--color-bg)').style('stroke', color).attr('stroke-width', 2);
      if (s === 'recent') g.append('circle').attr('cx', cx).attr('cy', cy).attr('r', Math.max(1.5, r * 0.42)).style('fill', color);
    },
  };
  const eventSelect = optionalById('lb-evsig', HTMLSelectElement);
  // 事件明細的訊號分成四類（選單裡的 optgroup）：前面多一個類別選單，訊號選單只列那一類，最多 11 個，不用在 29 個裡面找。
  // 訊號選單只放一類，所以網址帶來的訊號要跟全部的選項比對；沒有執行程式時照樣是完整的選單
  const eventGroups = eventSelect ? [...eventSelect.querySelectorAll('optgroup')] : [];
  const eventValues = new Set(eventGroups.flatMap((group) => [...group.querySelectorAll('option')].map((option) => option.value)));
  let eventCategory: HTMLSelectElement | null = null;
  const eventGroupChoice = new Map<HTMLOptGroupElement, string>();
  const showEventGroup = (sig: string) => {
    const group = eventGroups.find((g) => [...g.querySelectorAll('option')].some((option) => option.value === sig));
    if (!eventSelect || !group || !eventCategory) return;
    eventGroupChoice.set(group, sig);
    if (eventSelect.children.length !== 1 || eventSelect.firstElementChild !== group) eventSelect.replaceChildren(group);
    eventCategory.value = String(eventGroups.indexOf(group));
  };
  const eventIndexSelect = optionalById('lb-event-index', HTMLSelectElement);
  const indexSelects = document.querySelectorAll<HTMLSelectElement>('select[data-ix]');
  const isBacktestPage = document.querySelector('main[data-page="backtest"]') !== null;
  const postSelect = optionalById('lb-psig', HTMLSelectElement);
  const dualDetails = optionalById('lb-dual-conditions', HTMLDetailsElement);
  // 頁首的實際高度（隨寬度與提醒行改變）：回測分段列黏在它下方
  const topBar = document.querySelector<HTMLElement>('.lb-top');
  if (topBar && typeof ResizeObserver === 'function') {
    new ResizeObserver(() => document.documentElement.style.setProperty('--lb-top-h', topBar.offsetHeight + 'px')).observe(topBar);
  }
  // 回測頁的分段：藏起來的圖量不到寬度，切到那一段時再畫
  const tabs = registerBacktestTabs(() => { dash.draw('excess-bars'); dash.draw('timing'); });
  registerTableHeads();
  const mobileLayout = matchMedia('(max-width: 720px)');
  let pendingEventReveal: 'scroll' | 'focus' | null = null;
  const arrivalDraws = { 'lb-lamps': 'matrix', 'lb-posts': 'post-body' } as const;
  type ArrivalSection = keyof typeof arrivalDraws;
  let sectionArrival: { id: ArrivalSection; controller: AbortController } | null = null;
  const prepareSectionArrival = (id: ArrivalSection) => {
    sectionArrival?.controller.abort();
    const arrival = new AbortController();
    sectionArrival = { id, controller: arrival };
    const cancel = () => arrival.abort();
    for (const type of ['pointerdown', 'wheel', 'keydown']) {
      window.addEventListener(type, cancel, { once: true, passive: true, signal: arrival.signal });
    }
  };
  const prepareLinkedSection = () => {
    const id = location.hash.slice(1);
    if (!isOption(['lb-lamps', 'lb-posts'], id)) return;
    prepareSectionArrival(id);
    dash.draw(arrivalDraws[id]);
  };
  const revealLinkedSection = (element: HTMLElement) => {
    const section = element.closest('section');
    if (!sectionArrival || sectionArrival.id !== section?.id) return;
    const { controller: arrival } = sectionArrival;
    sectionArrival = null;
    if (arrival.signal.aborted) return;
    const reveal = () => {
      if (arrival.signal.aborted) return;
      if (location.hash === '#' + section.id) section.scrollIntoView();
      else arrival.abort();
    };
    // Sections above an incoming link can grow as their data arrives.
    const observer = new ResizeObserver(() => {
      const top = section.getBoundingClientRect().top;
      if (top < 0 || top >= window.innerHeight - 48) reveal();
    });
    observer.observe(section.parentElement ?? section);
    const timeout = window.setTimeout(() => arrival.abort(), 8000);
    arrival.signal.addEventListener('abort', () => { observer.disconnect(); clearTimeout(timeout); }, { once: true });
    requestAnimationFrame(reveal);
  };
  prepareLinkedSection();
  const selectedOption = <T extends string>(select: HTMLSelectElement | null, options: readonly T[], value: string | null, fallback: T) =>
    isOption(options, value) && (!select || [...select.options].some((o) => o.value === value)) ? value : fallback;
  const eventSignal = (value: string | null, fallback: BacktestSignal): BacktestSignal =>
    isOption(backtestSignals, value) && (!eventSelect || eventValues.has(value)) ? value : fallback;
  const isPostWindow = (date: string | null) => date === 'window-latest' || date?.startsWith('window-') && validDate(date.slice(7));
  const nativeClick = (event: MouseEvent) => event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
  const sectionUrl = (id: string, params: UrlParams) => {
    const url = sectionBase(id);
    for (const key of ['day', 'strip', 'from', 'to', 'articles']) url.searchParams.delete(key);
    Object.entries(params).forEach(([k, v]) => v == null ? url.searchParams.delete(k) : url.searchParams.set(k, v));
    url.hash = id;
    return url;
  };
  const setIndex = (index: Market) => {
    if (LB.ix === index) return;
    LB.ix = index;
    indexSelects.forEach((select) => { select.value = index; });
    ['chart', 'thermo-levels', 'sum-body', 'excess-bars', 'timing', 'timing-body', 'nsf-body'].forEach((name) => dash.draw(name));
  };
  const setEvents = (sig: BacktestSignal, date: string | null, index: Market) => {
    if (isBacktestPage) setIndex(index);
    LB.evsig = sig;
    LB.eventIndex = index;
    LB.eventDate = date;
    if (eventSelect) { showEventGroup(sig); eventSelect.value = sig; }
    if (eventIndexSelect) eventIndexSelect.value = index;
    dash.draw('ev-body');
  };
  const setPosts = (sig: PostSignal, date: string | null) => {
    LB.psig = sig; LB.pevent = date;
    if (postSelect) postSelect.value = sig;
    dash.draw('pevent'); dash.draw('post-body'); dash.draw('post-window'); dash.draw('post-origin');
  };
  const openDisclosures = () => {
    if (dualDetails && location.hash === '#lb-dual-conditions') dualDetails.open = true;
  };
  openDisclosures();
  const syncSectionUrl = () => {
    const query = new URLSearchParams(location.search);
    const eventDate = query.get('event');
    const index = selectedOption(eventIndexSelect, markets, query.get('index'), 'TAIEX');
    const event = validDate(eventDate) ? eventDate : null;
    pendingEventReveal = event && location.hash === '#lb-events' ? 'scroll' : null;
    setEvents(eventSignal(query.get('signal'), 'thermo95'), event, index);
    const date = query.get('date');
    const post = selectedOption(postSelect, postSignals, query.get('post'), 'creative');
    setPosts(post, date === 'latest' || validDate(date) || (post !== 'hot_ptt' && isPostWindow(date)) ? date : null);
    openDisclosures();
  };
  // 區段在別頁就整頁換過去，那一頁會照網址的參數顯示
  const jumpToSection = (id: string, url: URL, prepare: () => void) => {
    const section = document.getElementById(id);
    if (!section) { location.assign(url.href); return; }
    if (url.href !== location.href) history.pushState(null, '', url);
    tabs?.show(id);
    prepare();
    dash.openSection?.(id);
    section.querySelector('h2')?.focus({ preventScroll: true });
    section.scrollIntoView();
  };
  function goEvents(sig: BacktestSignal, date: string | null = null, index = LB.ix) {
    jumpToSection('lb-events', sectionUrl('lb-events', { signal: sig, event: date, index }), () => {
      pendingEventReveal = date ? 'focus' : null;
      setEvents(sig, date, index);
    });
  }
  const goPosts = (sig: PostSignal, date: string, params: UrlParams = {}) => {
    jumpToSection('lb-posts', sectionUrl('lb-posts', { ...params, post: sig, date }), () => {
      prepareSectionArrival('lb-posts');
      setPosts(sig, date);
    });
  };
  document.querySelectorAll<HTMLAnchorElement>('[data-post-window]').forEach((link) => link.addEventListener('click', (event) => {
    if (nativeClick(event)) return;
    event.preventDefault();
    if (isOption(postSignals, link.dataset.postWindow)) goPosts(link.dataset.postWindow, 'window-latest');
  }));
  syncSectionUrl();
  window.addEventListener('popstate', syncSectionUrl);
  window.addEventListener('hashchange', () => {
    openDisclosures();
    prepareLinkedSection();
  });

  indexSelects.forEach((select) => {
    select.value = LB.ix;
    select.addEventListener('change', () => {
      const index = select.value;
      if (!isOption(markets, index)) return;
      if (isBacktestPage) {
        const url = new URL(location.href);
        url.searchParams.set('index', index);
        history.replaceState(null, '', url);
        setEvents(LB.evsig, LB.eventDate, index);
      } else setIndex(index);
    });
  });
  const chartRange = (formId: string, fromId: string, toId: string, rangeId: string, resetId: string, errorId: string, key: 'zMain', name: ChartKey, rangeKey: 'range') => {
    const form = byId(formId, HTMLFormElement);
    const from = byId(fromId, HTMLInputElement), to = byId(toId, HTMLInputElement);
    const range = byId(rangeId, HTMLSelectElement), error = byId(errorId, HTMLElement);
    const resetButton = byId(resetId, HTMLButtonElement);   // 放大或自訂日期後才出現
    let draft = false;
    const showError = (text: string) => {
      error.textContent = text;
      [from, to].forEach((i) => i.setAttribute('aria-invalid', String(!!text)));
    };
    const setZoom = (zoom: Zoom, redraw = true) => {
      draft = false;
      showError('');
      LB[key] = zoom;
      range.value = zoom ? 'custom' : LB[rangeKey];
      resetButton.hidden = !zoom;
      if (redraw) dash.draw(name);
    };
    [from, to].forEach((i) => i.addEventListener('input', () => { draft = true; showError(''); }));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!validDate(from.value) || !validDate(to.value)) { showError('請填寫開始和結束日期。'); return; }
      if (from.value >= to.value) { showError('結束日期須晚於開始日期。'); return; }
      const daily = dash.data('daily');
      const price = LB.ix === 'TAIEX' ? 'taiex' : 'tpex';
      if (daily.status !== 'ok') { showError('交易日資料尚未載入。'); return; }
      const count = daily.data.filter((row) => row.date >= from.value && row.date <= to.value &&
        row[price] != null).length;
      if (count < 2) { showError('這段期間少於 2 個有資料的交易日，請加大範圍。'); return; }
      setZoom([LB.parse(from.value), LB.parse(to.value)]);
    });
    const reset = () => setZoom(null);
    resetButton.addEventListener('click', () => { reset(); range.focus(); });   // 按鈕按完會藏起來，焦點交給期間選單
    range.addEventListener('change', () => { if (isOption(ranges, range.value)) { LB[rangeKey] = range.value; reset(); } });
    return {
      setZoom,
      sync(rows: readonly { date: string }[]) {
        if (draft) return;
        from.value = rows[0].date;
        to.value = rows[rows.length - 1].date;
      },
    };
  };
  const indexRange = document.getElementById('lb-index-range-form') ? chartRange('lb-index-range-form', 'lb-from', 'lb-to', 'lb-range', 'lb-zreset', 'lb-date-error', 'zMain', 'chart', 'range') : null;
  const restoreSharedRange = (key: ChartKey, rows: readonly { date: string; t: Date }[], range: ReturnType<typeof chartRange>) => {
    if (sharedDay?.key !== key) return null;
    const link = sharedDay;
    sharedDay = null;
    const position = rows.findIndex((row) => row.date === link.day);
    if (position < 0 || rows.length < 2) return link;
    const bounds = link.range;
    const shared = bounds ? rows.filter((row) => row.date >= bounds[0] && row.date <= bounds[1]) : [];
    const nearby = shared.length >= 2 ? shared : rows.slice(Math.max(0, position - 10), position + 11);
    range.setZoom([nearby[0].t, nearby[nearby.length - 1].t], false);
    return link;
  };
  // 下方燈號列預設不顯示；選了落底訊號才畫（分享的連結帶 strip 時照連結）。2026/12/1 起首頁不放過熱訊號與偏空警示
  let stripsOn = !!sharedDay?.strip;
  const stripSelect = optionalById('lb-strip', HTMLSelectElement);
  if (stripSelect) {
    stripSelect.value = stripsOn ? 'bottom' : 'none';
    stripSelect.addEventListener('change', () => {
      stripsOn = stripSelect.value === 'bottom';
      dash.draw('chart');
    });
  }
  const chooseEventSignal = (value: string | null) => {
    pendingEventReveal = null;
    setEvents(eventSignal(value, LB.evsig), null, LB.eventIndex);
    history.replaceState(null, '', sectionUrl('lb-events', { signal: LB.evsig, event: null, index: LB.eventIndex }));
  };
  if (eventSelect) eventSelect.addEventListener('change', () => chooseEventSignal(eventSelect.value));
  // 類別選單：換一類就看那一類上次看的訊號（第一次是選單預設的或第一個）。
  // 用選單不用按鈕：按鈕跟正上方的回測分段列同名，手機上會變成上下兩排一樣的「溫度 落底 過熱 偏空」，功能卻不同
  if (eventSelect && eventGroups.length > 1) {
    const category = document.createElement('select');
    category.id = 'lb-evcat';
    category.setAttribute('aria-label', '訊號類別');
    eventGroups.forEach((group, i) => category.append(new Option(group.label, String(i))));
    category.addEventListener('change', () => {
      const group = eventGroups[Number(category.value)];
      if (!group) return;
      const first = group.querySelector<HTMLOptionElement>('option[selected]') ?? group.querySelector('option');
      chooseEventSignal(eventGroupChoice.get(group) ?? first?.value ?? null);
    });
    eventCategory = category;
    eventSelect.before(category);
    showEventGroup(LB.evsig);
  }
  if (eventIndexSelect) eventIndexSelect.addEventListener('change', () => {
    setEvents(LB.evsig, LB.eventDate, selectedOption(eventIndexSelect, markets, eventIndexSelect.value, LB.eventIndex));
    history.replaceState(null, '', sectionUrl('lb-events', { signal: LB.evsig, event: LB.eventDate, index: LB.eventIndex }));
  });
  if (postSelect) postSelect.addEventListener('change', () => {
    const date = postSelect.value !== 'hot_ptt' && isPostWindow(LB.pevent) ? LB.pevent : 'latest';
    setPosts(selectedOption(postSelect, postSignals, postSelect.value, LB.psig), date);
    history.replaceState(null, '', sectionUrl('lb-posts', { post: LB.psig, date }));
  });

  // 今天：溫度、分數、燈號
  const statusRow = (sig: StatusSignal) => { const s = dash.data('status'); return s.status === 'ok' ? s.data.find((r) => r.signal === sig) : null; };
  const sumRow = (sig: BacktestSignal, ix: Market) => { const s = dash.data('summary'); return s.status === 'ok' ? s.data.find((r) => r.signal === sig && r.index === ix) : null; };
  const lastDaily = () => {
    const daily = dash.data('daily');
    return dash.today?.daily ?? (daily.status === 'ok' ? daily.data.at(-1) ?? null : null);
  };
  // 落底訊號近 5 個交易日亮過幾項（/7）；過熱訊號與偏空警示 2026/12/1 起首頁不放
  dash.draw('sc-score', (el) => { const r = statusRow('score'); el.textContent = r ? String(r.value) : '—'; });
  // 首頁的回測摘要：術語就地說白話，報酬照紅漲綠跌上色，再連到回測頁的「樣本與比較怎麼看」
  const colored = (text: string, value: MaybeNumber) => {
    const span = document.createElement('span'); span.textContent = text;
    if (value != null) span.className = LB.cls(value);
    return span;
  };
  const versusPeers = (value: MaybeNumber, note = ''): (string | Node)[] => value == null ? ['（比較資料不足）'] :
    ['比同年、前 5 日漲跌相近的日子' + (value >= 0 ? '多 ' : '少 '), colored(Math.abs(value).toFixed(2), value), ' 個百分點（超額' + (note ? '，' + note : '') + '）'];
  // 平均數旁邊寫出幾次贏過：雙重確認跟跌深配對比平均多 3.80 個百分點，其實 4 次只有 2 次贏過（2026/12/5 檢查時發現平均會蓋掉輸的那幾次）
  const beatShare = (pct: MaybeNumber, n: MaybeNumber) => pct == null ? '' :
    n != null && n > 0 && n < FEW ? n + ' 次中 ' + Math.round(pct * n / 100) + ' 次贏過' : LB.pct0(pct) + ' 贏過';
  // 跌深配對：跟距 60 日高點跌幅最接近的日子比，大跌後本來就容易反彈，這個數字扣掉了那一段
  const versusDeep = (r: SummaryRow): (string | Node)[] => {
    const value = r.excess_dd20, beat = beatShare(r.beat_dd20, r.beat_dd20_n);
    return value == null ? [] : ['；跟跌得一樣深的日子比，' + (value >= 0 ? '多 ' : '少 '), colored(Math.abs(value).toFixed(2), value),
      ' 個百分點（跌深配對' + (beat ? '，' + beat : '') + '）'];
  };
  const deepNote = (r: SummaryRow) => r.dd_gap20 != null && r.dd_gap20 >= 3 ? '配對日跌幅平均差 ' + r.dd_gap20.toFixed(1) + ' 個百分點' : '';
  const howToRead = (section: string) => {
    const link = document.createElement('a'); link.href = sectionHref(section); link.textContent = '樣本與比較怎麼看'; return link;
  };
  // 共幾次、其中幾次已滿 20 個交易日：報酬只算滿 20 日的，筆數不同時講清楚是哪幾次
  const completeCount = (r: SummaryRow) => r.n20 == null || r.n20 === r.n ? '。' : '，其中 ' + r.n20 + ' 次已滿 20 個交易日；這 ' + r.n20 + ' 次';
  // 首頁只剩落底訊號這一類（落底分數 ≥4）。「效果不明顯」要附上根據：贏過配對的比例與 p 值（隨機挑同年度的日子有多少機會一樣好）
  dash.draw('reference-backtest', (el) => {
    const r = sumRow('combo4', 'TAIEX');
    if (!r) { el.textContent = '回測資料暫時無法顯示，可到回測頁查看。'; return; }
    const odds = r.p20 == null ? [] : ['隨機挑同年度同樣多天，有 ' + Math.round(r.p20 * 100) + '% 的機會平均報酬不輸它（p 值 ' + pValue(r.p20) + '），所以效果不明顯。'];
    el.replaceChildren('7 個訊號中至少 4 個在近 5 個交易日亮過，2019 年 3 月有 PTT 資料以來共 ' + r.n + ' 次' + completeCount(r) + '加權指數 20 日平均報酬 ',
      colored(LB.pct(r.ret20), r.ret20), '，', ...versusPeers(r.excess20),
      r.beat20 == null ? '。' : '，' + LB.pct0(r.beat20) + ' 贏過配對日。', ...odds, ' ', howToRead('lb-bottom'));
  });

  const UNIT: Record<StatusSignal, (value: number) => string> = { foreign: LB.pct, foreign_buy: LB.pct, margin: LB.pct, margin_up: LB.pct, turnover: (v) => (v > 0 ? '+' : '') + v.toFixed(1) + '%',
    stretch: LB.pct, bigdrop: LB.pct, default: (v) => '萬分之 ' + v.toFixed(3), loss: (v) => v + ' 篇', creative: (v) => v + ' 篇', hot_ptt: (v) => v + ' 篇',
    pc_high: (v) => v.toFixed(2) + '%', pc_low: (v) => v.toFixed(2) + '%', fut_short: (v) => (v > 0 ? '+' : '') + LB.num(v) + ' 口', fut_long: (v) => (v > 0 ? '+' : '') + LB.num(v) + ' 口',
    vix_high: (v) => v.toFixed(2), vix_low: (v) => v.toFixed(2), score: (v) => String(v), gscore: (v) => String(v), wscore: (v) => String(v),
    fut_ratio_short: (v) => (v > 0 ? '+' : '') + v.toFixed(1) + ' 個百分點', fut_chg_short: (v) => (v > 0 ? '+' : '') + LB.num(v) + ' 口',
    thermo: (v) => v.toFixed(1), dual: (v) => (v === 1 ? '成立' : '未成立') };
  const sourceDate = (r: StatusRow) => r.source_asof || r.asof;
  const displayDate = (date: string | null | undefined) => date ? LB.date(LB.parse(date)) : '—';
  const signalThreshold = (r: StatusRow, sig: StatusSignal) => r.rule === '=' ? '條件同時成立' : r.threshold == null ? '—' : r.rule + ' ' + UNIT[sig](r.threshold);
  // 最新交易日還沒有這個訊號的數值：成交金額約 18:00 後才定稿（外資大賣、外資大買、量能爆量要等它），融資、違約晚上 22:10 才更新，VIX 要等隔天 08:50
  const awaitingData = (r: StatusRow | null | undefined, dl: DailyRow | null) => !!r && !!dl && r.asof < dl.date;
  // 燈號要跟分數對得上：近 5 個交易日亮過的訊號都算進分數，最新一天的數值還沒到也一樣畫成圈中有點（同 card.ts 的 lamp）
  const lampState = (sig: LampSignal, dl: DailyRow | null): LampState => {
    const r = statusRow(sig);
    if (!r || !dl || r.threshold == null || r.asof > dl.date) return 'missing';
    if (awaitingData(r, dl)) return r.lit5 === 1 ? 'recent' : 'missing';
    if (dl[`f_${sig}`] === 1) return 'on';
    return r.lit5 === 1 ? 'recent' : 'off';
  };
  // 還沒有數值的那一天不說「未亮」：還不知道有沒有亮。今天的虛線多半是還沒公布（VIX、融資、違約幾乎每天晚一兩天），
  // 寫「還沒公布」與最新一筆的日期；以前的日子才是「沒有資料」（燈號還不存在或缺資料）
  const monthDay = (iso: string) => Number(iso.slice(5, 7)) + '/' + Number(iso.slice(8, 10));
  const stateText = (s: LampState, day: string, latest: string | null = null) => latest ? day + ' 還沒公布，最新一筆是 ' + monthDay(latest) + (s === 'recent' ? '；近 5 個交易日亮過' : '')
    : ({ on: day + ' 亮燈', recent: day + ' 未亮，近 5 個交易日亮過', off: '近 5 個交易日沒亮', missing: day + ' 沒有資料' })[s];
  // 點燈看的白話說明（門檻都是跟過去 250 個交易日比，約一年）。首頁只放落底訊號
  const EXPLAIN: Partial<Record<StatusSignal, string>> = {
    vix_high: '美國 VIX 是美股的「恐慌指數」，從 S&P 500 選擇權價格算出市場預期的波動。高到過去一年最高的 5%，代表美股很恐慌。',
    pc_high: 'P/C＝台指選擇權「賣權」成交量 ÷「買權」成交量。賣權像跌價保險，比值高到過去一年最高的 5%，代表大家搶買保險、很恐慌。這裡用成交量比，跟常聽到的「未平倉量比」解讀方向相反。',
    foreign: '外資最近 5 天合計賣超，佔同期成交金額的比例，賣得比過去一年 95% 的日子都兇。',
    margin: '上市融資金額 5 天內大減，減幅是過去一年最大的 5%。常見於斷頭、追繳後被迫賣出。',
    default: '投資人違約交割（買了股票付不出錢）的金額佔成交金額的比例，高到過去一年最高的 5%。',
    loss: 'PTT 股票版有人發〔心得〕文說自己賠錢賣出（停損、認賠或被斷頭，放空不算）而「畢業」，而且寫出虧損金額或比例、附對帳單，或推文對圖上的虧損有反應；5 個交易日內 ' + dualLoss + ' 篇以上。由 AI 讀內文和推文判斷。',
    creative: 'PTT 股票版〔創作〕分類裡的作品（打油詩、改編歌詞、梗圖之類，由 AI 讀內文判斷，工具、廣告不算；大跌時常爆量）當天 5 篇以上，而且是前 60 個交易日平均的 4 倍以上。連假前最後一個交易日會算進整個連假的文章，篇數容易偏高。',
  };
  const lampTip = (() => {
    let tip: HTMLDivElement | undefined;
    let owner: HTMLButtonElement | undefined;
    let y0 = 0;
    const close = (refocus = false) => {
      if (!owner || !tip) return;
      tip.hidden = true; owner.setAttribute('aria-expanded', 'false'); owner.removeAttribute('aria-describedby');
      if (refocus) owner.focus();
      owner = undefined;
    };
    const open = (btn: HTMLButtonElement, parts: HTMLElement[]) => {
      if (owner === btn) { close(); return; }
      close();
      if (!tip) { tip = document.createElement('div'); tip.id = 'lb-ltip'; tip.className = 'lb-tip lb-tip--fixed lb-ltip'; tip.setAttribute('role', 'status'); tip.hidden = true; document.body.append(tip); }
      owner = btn; y0 = window.scrollY;
      tip.replaceChildren(...parts); tip.hidden = false;
      btn.setAttribute('aria-expanded', 'true'); btn.setAttribute('aria-describedby', 'lb-ltip');
      const c = btn.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
      const x = Math.max(8, Math.min(c.left + c.width / 2 - w / 2, window.innerWidth - w - 8));
      let y = c.bottom + 6; if (y + h > window.innerHeight - 8) y = Math.max(8, c.top - h - 6);
      tip.style.left = x + 'px'; tip.style.top = y + 'px';
    };
    document.addEventListener('click', (e) => { if (e.target instanceof Node && owner && tip && !owner.contains(e.target) && !tip.contains(e.target)) close(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(true); });
    window.addEventListener('scroll', () => { if (owner && Math.abs(window.scrollY - y0) > 40) close(); }, { passive: true });
    window.addEventListener('resize', () => close());
    return { open };
  })();

  // 四個字的燈號短名分成兩半：窄的時候整齊斷成兩行（「空單／佔比」），不會斷成「空單佔／比」
  const lampLabel = (short: string) => {
    const label = document.createElement('span');
    const parts = short.includes('|') ? short.split('|') : /^[\u4e00-\u9fff]{4}$/.test(short) ? [short.slice(0, 2), short.slice(2)] : null;
    if (parts) {
      for (const half of parts) {
        const part = document.createElement('span'); part.className = 'lb-nobr'; part.textContent = half; label.append(part);
      }
    } else label.textContent = short;
    return label;
  };
  dash.draw('fam-lamps', (el) => {
    const fam = el.dataset.fam, dl = lastDaily(); el.replaceChildren();
    if (dash.data('status').status !== 'ok') return;
    if (!isOption(families, fam)) return;
    LB.FAM[fam].forEach(([sig, short]) => {
      const r = statusRow(sig), s = lampState(sig, dl);
      const li = document.createElement('li'); li.dataset.s = s;
      const i = document.createElement('i'); i.className = 'lamp lamp--' + fam; i.dataset.s = s; i.setAttribute('aria-hidden', 'true');
      const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'lb-lampbtn'; btn.setAttribute('aria-expanded', 'false');
      btn.append(i, lampLabel(short)); li.append(btn);
      const full = r ? r.name : plainLabel(short);
      const val = r && r.value != null ? '最新值 ' + UNIT[sig](r.value) + '（' + displayDate(sourceDate(r)) + '），門檻 ' + signalThreshold(r, sig) : '';
      const state = stateText(s, dl ? shortDay(dl.date) : '最新交易日', r && awaitingData(r, dl) ? sourceDate(r) : null);
      btn.setAttribute('aria-label', full + '，' + state + '。點一下看說明');
      btn.addEventListener('click', () => {
        const h = document.createElement('b'); h.textContent = full;
        const st = document.createElement('div'); st.className = 'lb-ltip-s'; st.textContent = state + (val ? '・' + val : '');
        const p = document.createElement('p'); p.textContent = EXPLAIN[sig] || '';
        const go = document.createElement('a'); go.className = 'lb-row-link'; go.textContent = '看歷史上每一次亮燈';
        go.href = sectionUrl('lb-events', { signal: sig, event: null, index: LB.ix }).href;
        go.addEventListener('click', (evt) => { if (!nativeClick(evt)) { evt.preventDefault(); goEvents(sig); } });
        lampTip.open(btn, [h, st, p, go]);
      });
      el.append(li);
    });
  });
  dash.draw('asof-day', (el) => { const r = statusRow('thermo'); el.textContent = r ? shortDay(r.asof) : '最新交易日'; });
  dash.draw('stamp', (el) => {
    const r = statusRow('thermo'); if (!r) { el.textContent = '—'; return; }
    el.textContent = '收盤資料日 ' + displayDate(r.asof) + (r.ptt_asof ? '・PTT 最新發文 ' + r.ptt_asof.slice(5).replace('-', '/') : '');
  });
  dash.draw('reading-status', (el) => {
    const status = dash.data('status').status;
    el.hidden = status === 'ok' && !!statusRow('thermo');
    el.classList.toggle('lb-err', status !== 'loading' && !el.hidden);
    if (el.hidden) { el.replaceChildren(); return; }
    el.textContent = status === 'loading' ? '正在載入恐慌溫度…' : '恐慌溫度暫時無法顯示。';
    const reload = dash.reload;
    if (status === 'loading' || !reload) return;
    const retry = document.createElement('button');
    retry.type = 'button'; retry.className = 'lb-btn'; retry.textContent = '重試載入';
    retry.addEventListener('click', () => reload('status'));
    el.append(' ', retry);
  });

  // 分享今天的圖卡：畫法在 card.js（連結預覽圖用的是同一份）
  // 面板浮在按鈕旁邊，不推開頁面：桌機往上開（按鈕在第一個畫面的下緣），上面放不下才往下；手機從畫面底部升起
  (() => {
    const btn = document.querySelector<HTMLButtonElement>('#lb-share-btn'), panel = document.getElementById('lb-share-panel');
    if (!btn || !(panel instanceof HTMLDialogElement)) return;
    const loadCard = dash.loadCard;
    if (!loadCard) { const share = btn.closest<HTMLElement>('.lb-share'); if (share) share.hidden = true; return; }
    const prev = byId('lb-share-prev', HTMLElement), go = byId('lb-share-go', HTMLButtonElement), shut = byId('lb-share-close', HTMLButtonElement);
    const dl = byId('lb-share-dl', HTMLButtonElement), cp = byId('lb-share-copy', HTMLElement), msg = byId('lb-share-msg', HTMLElement);
    const copyText = byId('lb-share-text', HTMLTextAreaElement);
    const asSheet = window.matchMedia('(max-width: 720px)');
    const pageUrl = () => location.origin + location.pathname;
    // 分享到社群：各平台的分享網址只帶文字與連結；圖卡由連結預覽（og:image，同一張圖）顯示
    const FALLBACK = '台股落底訊號回測：PTT 股票版鄉民恐慌溫度與歷史回測';
    const targets: Record<string, (text: string, url: string) => string> = {
      line: (text, url) => 'https://line.me/R/share?text=' + encodeURIComponent(text + '\n' + url),
      facebook: (_text, url) => 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(url),
      threads: (text, url) => 'https://www.threads.net/intent/post?text=' + encodeURIComponent(text + '\n' + url),
      x: (text, url) => 'https://x.com/intent/post?text=' + encodeURIComponent(text) + '&url=' + encodeURIComponent(url),
    };
    const setLinks = (text: string) => Object.entries(targets).forEach(([key, link]) => {
      const a = document.getElementById('lb-share-' + key);
      if (a instanceof HTMLAnchorElement) a.href = link(text, pageUrl());
    });
    let card: Awaited<ReturnType<typeof make>> | null = null, cardFor: unknown[] = [], run = 0;
    const say = (t: string) => { msg.textContent = t; };
    const make = async () => {
      const st = dash.data('status'), sm = dash.data('summary');
      if (st.status !== 'ok') throw new Error(st.status === 'loading' ? '資料還在載入，請稍候再試' : '資料載入失敗');
      const renderer = await loadCard();
      const m = renderer.model(st.data, lastDaily(), sm.status === 'ok' ? sm.data : dash.today?.summary || []);
      if (!m) throw new Error('找不到溫度資料');
      await renderer.fontsReady(m);
      const c = document.createElement('canvas'); renderer.draw(c, m, 2);
      const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('瀏覽器無法產生圖片'))), 'image/png'));
      const name = 'ptt-indicator-' + m.asof.replaceAll('/', '') + '.png';
      return { description: renderer.text(m), name, file: new File([blob], name, { type: 'image/png' }), url: URL.createObjectURL(blob) };
    };
    // 支援分享檔案的瀏覽器（多半是手機）才放「分享圖卡」，交給系統的分享選單
    const canShareFile = (file: File) => !!navigator.canShare && navigator.canShare({ files: [file] });
    go.hidden = !canShareFile(new File([''], 'card.png', { type: 'image/png' }));
    // 資料沒變就沿用上一張圖卡；畫圖卡要等字型，先放同尺寸的佔位框，面板可以馬上打開
    const fill = async () => {
      const st = dash.data('status'), sm = dash.data('summary');
      const key = [st.status === 'ok' ? st.data : null, sm.status === 'ok' ? sm.data : null, lastDaily()];
      if (cardFor.length && key.every((k, i) => k === cardFor[i])) return;
      const mine = ++run; cardFor = key;
      if (card) { URL.revokeObjectURL(card.url); card = null; }
      const wait = document.createElement('p'); wait.className = 'lb-cap lb-share-wait'; wait.textContent = '正在產生圖卡…';
      prev.hidden = false; prev.replaceChildren(wait);
      dl.hidden = false; dl.disabled = true; go.disabled = true; setLinks(FALLBACK);
      try {
        const made = await make();
        if (mine !== run) { URL.revokeObjectURL(made.url); return; }
        card = made;
        const img = new Image(1200, 630); img.src = made.url; img.alt = '今日圖卡：' + made.description; prev.replaceChildren(img);
        go.hidden = !canShareFile(made.file); dl.disabled = false; go.disabled = false;
        setLinks(made.description);
      } catch (e) {
        if (mine !== run) return;
        cardFor = [];   // 下次打開再試一次
        prev.replaceChildren(); prev.hidden = true; go.hidden = true; dl.hidden = true;
        say('產生圖卡失敗：' + (e instanceof Error ? e.message : String(e)) + '。仍可分享連結。');
      }
    };
    // 桌機：上面放得下就往上開；放不下就開在空間比較大的那一邊，再捲到看得見
    const place = () => {
      if (!panel.open || panel.dataset.mode === 'sheet') return;
      panel.dataset.side = 'up';
      const bar = document.querySelector('.lb-top')?.getBoundingClientRect().bottom ?? 0;
      const b = btn.getBoundingClientRect(), h = panel.offsetHeight;
      const above = b.top - bar - 16, below = window.innerHeight - b.bottom - 16;
      if (h > above && below > above) panel.dataset.side = 'down';
      const r = panel.getBoundingClientRect();
      if (r.top < bar || r.bottom > window.innerHeight) panel.scrollIntoView({ block: 'nearest' });
    };
    // close 事件是非同步送出的，快速開關時可能在重新打開之後才到：一律照面板當下開著沒有
    const sync = () => btn.setAttribute('aria-expanded', String(panel.open));
    const open = () => {
      say(''); copyText.hidden = true;
      panel.dataset.mode = asSheet.matches ? 'sheet' : 'pop';
      // show() 會把焦點移進面板；面板還沒決定往上或往下開，瀏覽器可能先捲頁面去追焦點，捲回原位再由 place() 決定
      const y = window.scrollY;
      if (asSheet.matches) panel.showModal(); else { panel.show(); window.scrollTo(window.scrollX, y); }
      sync();
      void fill();   // 先放進佔位框，量到的高度才是最後的高度
      place();
    };
    const close = (refocus = false) => {
      if (!panel.open) return;
      const inside = panel.contains(document.activeElement);   // 焦點不能留在收起來的面板裡
      panel.close(); sync();
      if (refocus || inside) btn.focus({ preventScroll: true });
    };
    panel.addEventListener('close', sync);   // 手機按 Esc 或返回時由瀏覽器關閉
    btn.addEventListener('click', () => { if (panel.open) close(); else open(); });
    shut.addEventListener('click', () => close(true));
    // 點面板以外的地方就收起來；手機點的是面板外的半透明底（點擊落在 dialog 本身、但在面板範圍外）
    document.addEventListener('click', (e) => {
      if (!panel.open || !(e.target instanceof Node)) return;
      if (panel.dataset.mode === 'sheet') {
        const r = panel.getBoundingClientRect();
        if (e.target === panel && (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right)) close(true);
      } else if (!panel.contains(e.target) && !btn.contains(e.target)) close();
    });
    // 手機的面板用 showModal，Esc 由瀏覽器處理；桌機的自己收，用 Tab 移到面板外也收起來
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && panel.open && panel.dataset.mode !== 'sheet') close(true); });
    panel.addEventListener('focusout', (e) => {
      const to = e.relatedTarget;
      if (panel.dataset.mode !== 'sheet' && to instanceof Node && !panel.contains(to) && !btn.contains(to)) close();
    });
    asSheet.addEventListener('change', () => close());
    window.addEventListener('resize', place);
    go.addEventListener('click', async () => {
      if (!card) return;
      try { await navigator.share({ files: [card.file], title: '台股落底訊號回測', text: card.description + ' ' + pageUrl() }); say('已開啟分享'); }
      catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) say('分享失敗，可以改用「下載圖卡」'); }
    });
    dl.addEventListener('click', () => {
      if (!card) return;
      const a = document.createElement('a'); a.href = card.url; a.download = card.name; document.body.append(a); a.click(); a.remove();
      say('已下載 ' + card.name);
    });
    cp.addEventListener('click', async () => {
      const text = (card?.description ?? FALLBACK) + '\n' + pageUrl();
      try { await navigator.clipboard.writeText(text); copyText.hidden = true; say('已複製文字和連結'); }
      catch {   // 有些瀏覽器不允許自動複製：把文字放進可選取的框，選好讓使用者自己複製
        copyText.value = text; copyText.hidden = false; copyText.focus(); copyText.select();
        say('瀏覽器不允許自動複製，請複製下方的文字和連結');
      }
    });
  })();

  // 燈號明細：訊號 × 最近 20 個交易日
  type MatrixSignal = {
    signal: LampSignal | 'thermo' | 'dual';
    event: BacktestSignal;
    flag: (row: DailyRow) => number;
    label?: string;
  };
  let matrixCell: HTMLTableCellElement | undefined;
  let explainSignal: (cell: HTMLTableCellElement, name: string, sig: LampSignal | 'thermo' | 'dual') => void = () => {};
  let hideMatrixTip = () => {};
  let matrixFocus: ((event: Event) => void) | undefined;
  const matrixDays = 20, mobileMatrixDays = 5;
  const matrixUi = document.getElementById('lb-lamp-table') ? {
    pager: byId('lb-matrix-pager', HTMLElement), matrixRange: byId('lb-matrix-range', HTMLElement),
    olderDays: byId('lb-matrix-older', HTMLButtonElement), newerDays: byId('lb-matrix-newer', HTMLButtonElement),
  } : null;
  const lastMatrixPage = (length: number) => Math.ceil(Math.min(length, matrixDays) / mobileMatrixDays) - 1;
  let matrixPage = 0;
  const pageMatrix = (offset: number) => {
    const daily = dash.data('daily'), next = matrixPage + offset;
    if (daily.status !== 'ok' || next < 0 || next > lastMatrixPage(daily.data.length)) return false;
    matrixPage = next;
    dash.draw('matrix');
    return true;
  };
  matrixUi?.olderDays.addEventListener('click', () => pageMatrix(1));
  matrixUi?.newerDays.addEventListener('click', () => pageMatrix(-1));
  mobileLayout.addEventListener('change', () => dash.draw('matrix'));
  dash.draw('matrix', (element) => {
    const el = requireElement(element, HTMLTableElement);
    if (!matrixUi) return;
    const { pager, matrixRange, olderDays, newerDays } = matrixUi;
    const d = dash.data('daily'), st = dash.data('status');
    pager.hidden = true;
    const existingTip = document.getElementById('lb-mtip');
    if (existingTip) existingTip.hidden = true;
    el.replaceChildren();
    revealLinkedSection(el);
    if (d.status !== 'ok' || st.status !== 'ok') {
      if (d.status === 'error' || st.status === 'error') { const c = el.createTBody().insertRow().insertCell(); c.className = 'lb-err'; c.textContent = '燈號資料載入失敗。'; }
      return;
    }
    const newest = d.data[d.data.length - 1].date;
    const mobile = mobileLayout.matches, lastPage = lastMatrixPage(d.data.length);
    matrixPage = Math.min(matrixPage, lastPage);
    const end = d.data.length - (mobile ? matrixPage * mobileMatrixDays : 0);
    const start = Math.max(0, end - (mobile ? mobileMatrixDays : matrixDays));
    const days = d.data.slice(start, end), last = days.length - 1;
    if (mobile && lastPage > 0) {
      pager.hidden = false;
      const firstDate = displayDate(days[0].date), lastDate = displayDate(days[last].date);
      const sameYear = firstDate.slice(0, 4) === lastDate.slice(0, 4);
      matrixRange.textContent = sameYear ? firstDate.slice(5) + '–' + lastDate.slice(5) : firstDate + '–' + lastDate;
      olderDays.setAttribute('aria-disabled', String(matrixPage === lastPage));
      newerDays.setAttribute('aria-disabled', String(matrixPage === 0));
    }
    const head = el.createTHead(), r1 = head.insertRow(), r2 = head.insertRow();
    const h0 = document.createElement('th'); h0.className = 'lb-name'; h0.rowSpan = 2; h0.textContent = '訊號'; h0.style.verticalAlign = 'bottom'; h0.style.paddingBottom = '4px'; r1.append(h0);
    let run: { m: string; th: HTMLTableCellElement } | null = null;
    days.forEach((r) => {
      const m = r.date.slice(5, 7);
      if (run?.m !== m) {
        run = { m, th: document.createElement('th') }; run.th.className = 'lb-d'; run.th.style.textAlign = 'left';
        run.th.textContent = (+m) + ' 月';
        run.th.colSpan = 1; r1.append(run.th);
      } else run.th.colSpan += 1;
      const th = document.createElement('th'); th.className = 'lb-d' + (r.date === newest ? ' is-today' : ''); th.textContent = String(+r.date.slice(8)); th.scope = 'col'; r2.append(th);
    });
    r1.querySelectorAll<HTMLTableCellElement>('th.lb-d').forEach((th) => { if (th.colSpan === 1) { th.textContent = (th.textContent ?? '').replace(' ', ''); th.classList.add('lb-d-short'); } });   // 只占一欄的月份寫成緊湊的「12月」，不省略：跨月時才看得出是哪一天
    [['最新值', ''], ['亮燈門檻', ' lb-hide-sm'], ['上次亮燈', ' lb-hide-sm']].forEach(([t, c]) => { const th = document.createElement('th'); th.className = 'lb-v' + c; th.rowSpan = 2; th.textContent = t;
      if (t === '最新值') { const day = document.createElement('small'); day.className = 'lb-cell-note'; day.textContent = displayDate(newest).slice(5); th.append(day); } th.style.verticalAlign = 'bottom'; th.style.paddingBottom = '4px'; r1.append(th); });
    const body = el.createTBody(), cols = days.length + 4;
    const signalRow = (signal: LampSignal): MatrixSignal => ({ signal, event: signal, flag: (row) => row[`f_${signal}`] });
    const basicSignals = (family: Family) => LB.FAM[family].map(([signal]) => signalRow(signal));
    // 2026/12/1 起不列過熱訊號與偏空警示（回測效果不明顯，只放在回測頁）
    const groups: { name: string; family: Family; signals: MatrixSignal[]; score?: 'score'; total?: number; muted?: boolean }[] = [
      { name: '鄉民恐慌', family: 'bottom', signals: [
        { signal: 'thermo', label: '恐慌溫度 ≥95', flag: (r) => Number(r.fear != null && r.fear >= 95), event: 'thermo95' },
        { signal: 'dual', label: '雙重確認', flag: (r) => r.f_dual, event: 'dual' },
      ] },
      { name: '落底訊號（參考）', family: 'bottom', signals: basicSignals('bottom'), score: 'score', total: 7 },
      { name: '對照（不計分）', family: 'bottom', signals: [signalRow('bigdrop')], muted: true },
    ];
    groups.forEach(({ name: gname, family: fam, signals, score, total, muted }, gi) => {
      const g = body.insertRow(); g.className = 'lb-grp';
      const gh = document.createElement('th'); gh.colSpan = cols; gh.scope = 'rowgroup';
      const gl = document.createElement('i'); gl.className = 'lamp lamp--' + fam; gl.dataset.s = muted ? 'off' : 'on'; gl.setAttribute('aria-hidden', 'true');
      const sc = score ? statusRow(score) : null;
      const gs = document.createElement('span'); gs.className = 'lb-grp-l'; gs.append(gl, gname + (sc ? '・近 5 個交易日 ' + sc.value + '／' + total + ' 項' : '')); gh.append(gs);
      g.append(gh);
      if (mobile && gi > 0) {
        const dates = body.insertRow(); dates.className = 'lb-dates'; dates.setAttribute('aria-hidden', 'true');
        dates.insertCell();
        days.forEach((dr) => { const c = dates.insertCell(); c.className = 'lb-d' + (dr.date === newest ? ' is-today' : ''); c.textContent = String(+dr.date.slice(8)); });
        ['lb-v', 'lb-v lb-hide-sm', 'lb-v lb-hide-sm'].forEach((cls) => { dates.insertCell().className = cls; });
      }
      signals.forEach(({ signal: sig, label, flag, event }) => {
        const r = statusRow(sig); if (!r) return;
        const recent = new Map((r.recent || []).map((row) => [row[0], row]));
        const tr = body.insertRow();
        tr.dataset.sig = sig; tr.dataset.fam = fam; tr.dataset.label = label || r.name;
        const nh = document.createElement('th'); nh.className = 'lb-name'; nh.scope = 'row';
        const b = document.createElement('button'); b.type = 'button';
        const fl = document.createElement('span'); fl.className = 'lb-full'; fl.append(...keepTail(label || r.name));
        const sl = document.createElement('span'); sl.className = 'lb-short'; sl.textContent = label || (sig === 'thermo' ? r.name : LB.SHORT[sig]);
        b.append(fl, sl);
        const signalName = label || r.name;
        b.setAttribute('aria-describedby', 'lb-mtip');
        b.addEventListener('mouseenter', () => explainSignal(nh, signalName, sig));
        b.addEventListener('focus', () => explainSignal(nh, signalName, sig));
        b.addEventListener('mouseleave', () => { if (document.activeElement !== b) hideMatrixTip(); });
        b.addEventListener('blur', hideMatrixTip);
        let touched = false;
        b.addEventListener('pointerdown', (evt) => { touched = evt.pointerType === 'touch'; });
        b.addEventListener('click', () => {
          if (!touched) { goEvents(event); return; }
          touched = false;
          hideMatrixTip();
          const h = document.createElement('b'); h.textContent = signalName;
          const p = document.createElement('p'); p.textContent = EXPLAIN[sig] || '';
          const go = document.createElement('a'); go.className = 'lb-row-link'; go.textContent = '看歷史上每一次亮燈';
          go.href = sectionUrl('lb-events', { signal: event, event: null, index: LB.ix }).href;
          go.addEventListener('click', (evt) => { if (!nativeClick(evt)) { evt.preventDefault(); goEvents(event); } });
          lampTip.open(b, [h, ...(p.textContent ? [p] : []), go]);
        });
        const sm = document.createElement('small'); sm.append('最新門檻 ', nobr(signalThreshold(r, sig)));
        nh.append(b, sm); tr.append(nh);
        days.forEach((dr, i) => {
          const td = tr.insertCell(); td.className = 'lb-d' + (dr.date === newest ? ' is-today' : '');
          const rec = recent.get(dr.date);
          const missing = (rec && (rec[1] == null || rec[2] == null)) || (sig === 'thermo' && dr.fear == null) ||
            (sig === 'dual' && dr.cheat == null) || (r.asof && dr.date > r.asof);
          const on = flag(dr) === 1;
          const state = missing ? 'missing' : on ? 'on' : 'off';
          const lamp = document.createElement('i'); lamp.className = 'lamp lamp--' + fam; lamp.dataset.s = state;
          if (state === 'off') { lamp.style.setProperty('--ls', '6px'); lamp.style.borderWidth = '0'; lamp.style.background = 'var(--lamp-off)'; }
          td.dataset.i = String(i); td.dataset.s = state; td.tabIndex = i === last ? 0 : -1;
          td.setAttribute('aria-label', LB.dateW(LB.parse(dr.date)) + ' ' + (label || r.name) + ' ' + (missing ? (r.asof && dr.date > r.asof ? '還沒公布' : '沒有資料') : on ? '亮燈' : '未亮'));
          td.append(lamp);
        });
        const v = tr.insertCell(); v.className = 'lb-v'; v.textContent = r.value == null ? '—' : UNIT[sig](r.value);
        if (r.value != null && sourceDate(r) && (r.asof !== newest || sourceDate(r) !== r.asof)) {
          const date = document.createElement('small'); date.className = 'lb-cell-note';
          const fullDate = displayDate(sourceDate(r)); date.textContent = fullDate.slice(0, 4) === newest.slice(0, 4) ? fullDate.slice(5) : fullDate;
          v.append(date);
        }
        const t = tr.insertCell(); t.className = 'lb-v lb-hide-sm'; t.textContent = signalThreshold(r, sig);
        const l = tr.insertCell(); l.className = 'lb-v lb-hide-sm'; l.textContent = r.last_lit ? LB.span(r.last_event, r.last_lit) : '—';   // 同首頁「上次 ≥95」：從事件明細記的那天到最後亮燈
      });
    });
    // 指向、聚焦或點一格即可核對當天的燈號、數值與門檻。
    const tip = existingTip ?? document.createElement('div');
    const place = () => {
      const td = matrixCell;
      if (!td?.isConnected) { tip.hidden = true; return; }
      const c = td.getBoundingClientRect(); if (c.bottom < 0 || c.top > window.innerHeight) { tip.hidden = true; return; }
      const w = tip.offsetWidth, h = tip.offsetHeight;
      let x = c.left + c.width / 2 - w / 2; x = Math.max(8, Math.min(x, window.innerWidth - w - 8));
      const above = c.top - h - 8;
      const y = above >= 72 ? above : Math.max(8, Math.min(c.bottom + 8, window.innerHeight - h - 8));
      tip.style.left = x + 'px'; tip.style.top = y + 'px';
    };
    if (!existingTip) {
      tip.id = 'lb-mtip'; tip.className = 'lb-tip lb-tip--fixed'; tip.hidden = true; tip.setAttribute('role', 'status'); document.body.append(tip);
      const re = () => { if (!tip.hidden) place(); };
      window.addEventListener('scroll', re, { passive: true });
      el.closest('.lb-tablewrap')?.addEventListener('scroll', re, { passive: true });
      el.addEventListener('focusin', (event) => matrixFocus?.(event));
      el.addEventListener('focusout', () => { tip.hidden = true; });
      document.addEventListener('click', (event) => { if (event.target instanceof Node && !el.contains(event.target)) tip.hidden = true; });
    }
    explainSignal = (cell, name, sig) => {
      tip.replaceChildren();
      const b = document.createElement('b'); b.textContent = name; tip.append(b);
      for (const line of [EXPLAIN[sig] ?? '', '點一下看歷史上每一次亮燈']) {
        if (!line) continue;
        const dv = document.createElement('div'); dv.textContent = line; tip.append(dv);
      }
      tip.hidden = false; matrixCell = cell; place();
    };
    hideMatrixTip = () => { tip.hidden = true; };
    const show = (td: HTMLTableCellElement) => {
      const tr = td.parentElement;
      const sig = tr?.dataset.sig;
      const i = Number(td.dataset.i), dr = days[i];
      if (!tr || !dr || !isOption(statusSignals, sig)) return;
      const r = statusRow(sig); if (!r) return;
      const state = td.dataset.s, isToday = dr.date === newest;
      tip.replaceChildren();
      const b = document.createElement('b'); b.textContent = LB.dateW(LB.parse(dr.date)) + (isToday ? '・最新交易日' : ''); tip.append(b);
      const lines = [tr.dataset.label + '・' + (state === 'missing' ? (r.asof && dr.date > r.asof ? '還沒公布，最新一筆是 ' + monthDay(r.asof) : '沒有資料') : state === 'on' ? '亮燈' : '未亮')];
      if (sig === 'thermo') {
        lines.push('當日溫度 ' + (dr.fear?.toFixed(1) ?? '—') + '・門檻 ' + signalThreshold(r, sig));
      } else if (sig === 'dual') {
        // Match the signal's 60 prior closes plus the selected close.
        const day = start + i;
        const high = day >= 60 ? Math.max(...d.data.slice(day - 60, day + 1).map((row) => row.taiex)) : null;
        const drawdown = high ? (dr.taiex / high - 1) * 100 : null;
        lines.push('近 5 日畢業／虧損文 ' + dr.l5 + ' 篇・門檻 ≥ ' + dualLoss + ' 篇',
          '創作文熱度 ' + (dr.cheat?.toFixed(1) ?? '—') + '・門檻 ≥ 90',
          '加權距 60 日高點 ' + LB.pct(drawdown) + '・門檻 ≤ -' + dualDrop + '%');
      } else {
        const rec = r.recent?.find((entry) => entry[0] === dr.date);
        const sameDay = r.asof === dr.date;
        const value = rec ? rec[1] : sameDay ? r.value : null;
        const threshold = rec ? rec[2] : sameDay ? r.threshold : null;
        lines.push('當日數值 ' + (value == null ? '—' : UNIT[sig](value)) +
          '・門檻 ' + (threshold == null ? '—' : r.rule + ' ' + UNIT[sig](threshold)));
        if (sameDay && sourceDate(r) !== dr.date) lines.push('數值資料日 ' + displayDate(sourceDate(r)));
      }
      // 事件明細記的是一波亮燈的第一天，這裡是最後亮燈的那天：不同天時寫出這一波從哪天起，兩邊才對得上
      lines.push('最近一次亮燈 ' + displayDate(r.last_lit) +
        (r.last_event && r.last_lit && r.last_event < r.last_lit ? '（這一波從 ' + displayDate(r.last_event).slice(5) + ' 起，事件明細記在那天）' : ''));
      lines.forEach((t) => { const dv = document.createElement('div'); dv.textContent = t; tip.append(dv); });
      tip.hidden = false; matrixCell = td; place();
    };
    const cell = (e: Event) => e.target instanceof Element ? e.target.closest<HTMLTableCellElement>('td.lb-d') : null;
    el.onpointerover = (e) => { const td = cell(e); if (td) show(td); };
    el.onpointerleave = () => { if (!el.contains(document.activeElement)) tip.hidden = true; };
    el.onclick = (e) => { const td = cell(e); if (td) show(td); };
    matrixFocus = (event) => { const td = cell(event); if (td) show(td); };
    el.onkeydown = (e) => {
      const td = cell(e); if (!td) return;
      if (e.key === 'Escape') { tip.hidden = true; return; }
      const tr = td.parentElement;
      if (!tr) return;
      const cells = [...tr.querySelectorAll<HTMLTableCellElement>('td.lb-d')], k = cells.indexOf(td);
      let next: HTMLTableCellElement | null | undefined;
      if (e.key === 'ArrowLeft') next = cells[k - 1];
      else if (e.key === 'ArrowRight') next = cells[k + 1];
      else if (e.key === 'Home') next = cells[0];
      else if (e.key === 'End') next = cells[cells.length - 1];
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        let o: Element | null = tr; do { o = e.key === 'ArrowUp' ? o.previousElementSibling : o.nextElementSibling; } while (o && (o.classList.contains('lb-grp') || o.classList.contains('lb-dates')));
        if (o) next = o.querySelector<HTMLTableCellElement>('td.lb-d[data-i="' + td.dataset.i + '"]');
      }
      if (!next && mobile && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        const offset = e.key === 'ArrowLeft' ? 1 : -1;
        if (pageMatrix(offset)) {
          const row = [...el.querySelectorAll('tr[data-sig]')].find((row) => row.getAttribute('data-sig') === tr.dataset.sig);
          const dayCells = row?.querySelectorAll<HTMLTableCellElement>('td.lb-d');
          if (dayCells?.length) next = dayCells[offset > 0 ? dayCells.length - 1 : 0];
        }
      }
      if (!next) return;
      e.preventDefault();
      const previous = next.parentElement?.querySelector<HTMLTableCellElement>('td.lb-d[tabindex="0"]');
      if (previous) previous.tabIndex = -1;
      next.tabIndex = 0; next.focus();
    };
  });

  // PTT 原文；2019/3 以前的參考事件連到備份網站 pttweb.cc（PTT 上的原文已刪除，同 trend.ts 的 backupList）
  const articleLink = (article: { title: string; url: string }) => {
    if (!/^https:\/\/www\.ptt(?:web)?\.cc\/bbs\/Stock\//.test(article.url)) return null;
    const a = document.createElement('a');
    a.href = article.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = article.title;
    return a;
  };
  const DUAL_LIT = '雙重確認：畢業文、創作文與大盤跌幅都達標';
  const dayPick: Record<ChartKey, string | null> = { chart: null };
  const displayedDay: Record<ChartKey, string | null> = { chart: null };
  const articleLabels = { loss: '畢業／虧損文', creative: '創作文' };
  const dayKind: Partial<Record<ChartKey, ArticleKind>> = {};
  let lastZoom = 0;
  let indexedPosts: PostRow[] | undefined;
  const postsByDay = new Map<string, PostRow[]>();
  const articleWindow = (date: string) => {
    const p = dash.data('post_days'), d = dash.data('daily');
    if (p.status !== 'ok' || d.status !== 'ok') return null;
    if (indexedPosts !== p.data) {
      indexedPosts = p.data;
      postsByDay.clear();
      for (const post of p.data) {
        if (!post.event.startsWith('day-')) continue;
        const day = post.event.slice(4);
        const posts = postsByDay.get(day);
        if (posts) posts.push(post);
        else postsByDay.set(day, [post]);
      }
    }
    const row = d.data.find((row) => row.date === date);
    const dates = p.trading_days;
    const i = dates.indexOf(date);
    if (i < 0 || !row) return null;
    const days = dates.slice(Math.max(0, i - 4), i + 1);
    const next = dates[i + 1];
    // 2019/3 以前的日子列備份網站的畢業文（試算溫度用的），之後只列正式資料：5 日跨過 2019/3/4 時兩邊不混在一起，篇數才對得上
    const backup = date < PTT_SINCE;
    return { days, row, backup, end: next ?? p.latest_window.end, estimated: !next && p.latest_window.end_estimated,
      posts: days.filter((day) => (day < PTT_SINCE) === backup).flatMap((day) => postsByDay.get(day) ?? []) };
  };
  const articleKindFor = (key: ChartKey, row: DailyRow, posts: readonly PostRow[]) =>
    dayKind[key] ?? articleKinds.find((kind) => posts.some((post) => post.signal === kind)) ??
    (row.l5 || !row.c5 ? 'loss' : 'creative');
  const articleList = (rows: readonly PostRow[], showYear = false) => {
    const list = document.createElement('ol');
    list.className = 'lb-article-list';
    list.setAttribute('role', 'list');
    for (const row of rows) {
      const item = document.createElement('li');
      const time = document.createElement('time'); time.className = 'lb-article-time';
      const posted = /^(\d{4}-\d{2}-\d{2}) ((?:[01]\d|2[0-3]):[0-5]\d)$/.exec(row.posted);
      if (posted && validDate(posted[1])) {
        const label = LB.dateW(LB.parse(posted[1]));
        time.dateTime = posted[1] + 'T' + posted[2] + '+08:00';
        time.textContent = (showYear ? label : label.slice(5)) + ' ' + posted[2];
      } else time.textContent = row.posted;
      const title = document.createElement('div'); title.className = 'lb-article-title';
      title.append(articleLink(row) || row.title);
      // 畢業文與創作文本來就是讀過內文才算，只標還沒讀到內文、暫時照標題計入的例外
      if (row.judge === 'title') {
        const judge = document.createElement('small');
        judge.className = 'lb-pend';
        judge.textContent = row.pending ? '待確認內文' : '待確認內文・暫按標題計入';
        title.append(judge);
      }
      item.append(time, title);
      if (row.nrec) {
        const replies = document.createElement('span'); replies.className = 'lb-article-replies';
        replies.textContent = '推文 ' + row.nrec;
        item.append(replies);
      }
      list.append(item);
    }
    return list;
  };
  const dayPicker = (sectionId: string) => {
    const section = byId(sectionId, HTMLElement);
    const details = requireElement(section.querySelector('.lb-day-picker'), HTMLDetailsElement);
    const summary = requireElement(details.firstElementChild, HTMLElement);
    summary.after(byId('lb-chart-day-controls', HTMLTemplateElement).content.cloneNode(true));
    const evidence = requireElement(details.querySelector('.lb-day-evidence'), HTMLDetailsElement);
    const input = requireElement(details.querySelector('input[type="date"]'), HTMLInputElement);
    const prev = requireElement(details.querySelector('[data-step="-1"]'), HTMLButtonElement);
    const next = requireElement(details.querySelector('[data-step="1"]'), HTMLButtonElement);
    const message = requireElement(details.querySelector('.lb-day-date-status'), HTMLElement);
    const reading = requireElement(details.querySelector('.lb-day-reading'), HTMLElement);
    const shareButton = requireElement(details.querySelector('.lb-day-share button'), HTMLButtonElement);
    const shareInput = requireElement(details.querySelector('.lb-day-share input'), HTMLInputElement);
    const shareStatus = requireElement(details.querySelector('.lb-day-share p'), HTMLElement);
    message.id = sectionId + '-day-status';
    input.setAttribute('aria-describedby', message.id);
    return { details, summary, evidence, input, prev, next, message, reading, shareButton, shareInput, shareStatus };
  };
  const dayPickers: Record<ChartKey, ReturnType<typeof dayPicker> | null> = { chart: document.getElementById('lb-thermo') ? dayPicker('lb-thermo') : null };
  // 圖下方的讀數列：還沒選日期時寫操作提示，選了日期換成那天的數值（同一個位置，不另佔一行）
  const chartStatus = document.getElementById('lb-chart-status');
  const chartHint = document.getElementById('lb-chart-hint');
  const chartReading = chartStatus?.querySelector<HTMLElement>('.lb-chart-reading');
  const chartMore = chartStatus?.querySelector('button');
  // 2021/3/29 以前沒有鄉民恐慌溫度，原因分三段（界線同 build_dashboard_data.py）：PTT_SINCE（2019/3/4）以前看板沒有留下文章，
  // 試算溫度（fear_ref）的畢業文改用備份網站的篇數；CREATIVE_SINCE（2020/3/19）以前還沒有〔創作〕文；之後創作文還不滿 250 個交易日
  type FearGap = 'noposts' | 'nocreative' | 'young';
  const PTT_SINCE = '2019-03-01', CREATIVE_SINCE = '2020-03-19';   // PTT_SINCE 同 trend.ts
  const fearGap = (row: DailyRow): FearGap | null =>
    row.fear != null ? null : row.date < PTT_SINCE ? 'noposts' : row.date < CREATIVE_SINCE ? 'nocreative' : 'young';
  const FEAR_GAP_NOTE: Record<FearGap, string> = {   // 交易日區塊寫在數字下面
    noposts: 'PTT 股票版有文章數上限，2019/2 以前的一般文章已被自動刪除，看板上沒有這天的文章，算不出溫度。試算溫度的畢業文改用另外收錄的文章（收錄不完整），那時也還沒有〔創作〕文，只反映畢業文，最高 50；只當參考，不算進回測。',
    nocreative: '〔創作〕分類 2020/3/19 才出現第一篇，這天算不出溫度。試算溫度把創作文當成 0 篇，只反映畢業文，最高 50；只當參考，不算進回測。',
    young: '〔創作〕分類 2020/3/19 才出現第一篇，要累積滿 250 個交易日才能比，溫度 2021/3/29 起才有。試算溫度先把第一篇出現以前都當成 0 篇來比，偏高；只當參考，不算進回測。',
  };
  const chartFearReading = (row: DailyRow) => {
    if (row.fear != null) return '鄉民恐慌溫度 ' + row.fear.toFixed(1);
    return row.fear_ref == null ? '沒有溫度資料' : '試算溫度 ' + row.fear_ref.toFixed(1) + '（參考）';
  };
  // 溫度是用近 5 日的創作文與畢業文篇數算的：讀值旁寫出篇數，看得出溫度為什麼升降。2019/3 以前的試算溫度只看備份網站的畢業文
  // （例如 2018/10/11 晚上備份網站有 1 篇，過去 250 個交易日有 232 天是 0 篇，試算溫度就到 46.4）；2020/3/19 以前還沒有創作文
  const chartPostReading = (row: DailyRow) => {
    const gap = fearGap(row);
    if (gap === 'noposts') return row.fear_ref == null ? '' : '近 5 日畢業文 ' + (row.l5_backup ?? 0) + ' 篇';
    if (gap === 'nocreative') return '近 5 日畢業文 ' + row.l5 + ' 篇';
    return '近 5 日創作文 ' + row.c5 + ' 篇・畢業文 ' + row.l5 + ' 篇';
  };

  const showChartDay = (row: DailyRow | null, market: Market, more: (() => void) | null) => {
    if (!chartStatus || !chartReading || !chartMore) return;
    if (chartHint) chartHint.hidden = !!row;
    chartReading.hidden = !row;
    chartMore.hidden = !row;
    chartMore.onclick = row ? more : null;
    if (!row) { chartReading.replaceChildren(); return; }
    const day = document.createElement('b'); day.textContent = LB.dateW(LB.parse(row.date));
    const close = (market === 'TAIEX' ? '加權收盤 ' : '櫃買收盤 ') + LB.num(market === 'TAIEX' ? row.taiex : row.tpex, 2);
    const fear = chartFearReading(row);
    chartReading.replaceChildren(day, ...[fear, chartPostReading(row), close, ...(row.f_dual === 1 ? ['雙重確認達標'] : [])].filter(Boolean).map((value) => {
      const item = document.createElement('span'); item.textContent = value; return item;
    }));
  };
  const connectDayPicker = (key: ChartKey, rows: readonly DailyRow[], market: Market, showPick: (date: string | null) => void,
    link: ReturnType<typeof readChartLink>) => {
    const picker = dayPickers[key];
    if (!picker) throw new Error('儀表板缺少交易日選單');
    const { details, summary, evidence, input, prev, next, message, reading, shareButton, shareInput, shareStatus } = picker;
    const price = market === 'TAIEX' ? 'taiex' : 'tpex';
    const requestedDay = link?.day ?? dayPick[key];
    let selected = rows.findIndex((row) => row.date === requestedDay);
    input.min = rows[0].date;
    input.max = rows[rows.length - 1].date;
    details.hidden = false;
    if (link && (!link.showPlot || selected < 0)) {
      details.open = true;
      if (selected >= 0 && link.articles) {
        dayKind[key] = link.articles;
        evidence.open = true;
      }
      requestAnimationFrame(() => {
        if (location.hash === '#' + chartSections[key]) summary.scrollIntoView({ block: 'start' });
      });
    }
    // 點了「看數值與文章」：打開圖下方的交易日區塊與 5 日文章，捲過去
    const openDetails = () => {
      details.open = true;
      evidence.open = true;
      summary.focus({ preventScroll: true });
      summary.scrollIntoView({ block: 'start' });
    };
    // 查交易日的區塊可以獨立開合。縮放到另一段時保留選取，回到原期間會再次標出。
    const syncPick = () => {
      const row = rows[selected], picked = row.date === dayPick[key];
      showPick(picked ? row.date : null);
      showChartDay(picked ? row : null, market, openDetails);
    };
    const clearShare = () => {
      shareInput.hidden = true;
      shareStatus.textContent = '';
    };
    const select = (position: number, remember = true) => {
      selected = position;
      const row = rows[selected];
      input.value = row.date;
      displayedDay[key] = row.date;
      if (remember) dayPick[key] = row.date;
      input.removeAttribute('aria-invalid');
      message.hidden = true;
      clearShare();
      prev.setAttribute('aria-disabled', String(selected === 0));
      next.setAttribute('aria-disabled', String(selected === rows.length - 1));
      const title = document.createElement('b'); title.textContent = LB.dateW(LB.parse(row.date));
      const metrics = document.createElement('dl');
      const close = [market === 'TAIEX' ? '加權收盤' : '櫃買收盤', row[price]] as const;
      const candles = candleReadings(row, price);
      const gap = fearGap(row), posts = (n: number) => gap === 'noposts' ? '—' : n + ' 篇';   // 2019/2 以前沒有文章資料，不寫 0 篇
      // 2019/2 以前看板上沒有文章：畢業文寫另外收錄的篇數並標「參考」（只算進試算溫度），創作文寫「—」；那幾篇列在「計入溫度的 5 日文章」（見 day-posts）
      const lit = LB.STRIP.filter(([signal]) => signal !== 'bigdrop' && row[`f_${signal}`] === 1).map(([, label]) => label);
      for (const [label, value] of [
        ['鄉民恐慌溫度', row.fear?.toFixed(1) ?? '—'],
        ...(row.fear_ref != null ? [['試算溫度', row.fear_ref.toFixed(1)]] : []),
        ...[close, ...(candles?.slice(0, 3) ?? [])].map(([label, value]) => [label, LB.num(value, 2)]),
        ['畢業／虧損文（近 5 日）', gap === 'noposts' ? (row.l5_backup ?? 0) + ' 篇（參考）' : posts(row.l5)], ['創作文（近 5 日）', posts(row.c5)],
        ...(row.cheat == null ? [] : [['創作文熱度', row.cheat.toFixed(1)]]),
      ]) {
        const item = document.createElement('div'), term = document.createElement('dt'), data = document.createElement('dd');
        term.append(...keepTail(label)); data.textContent = value; item.append(term, data); metrics.append(item);
      }
      reading.replaceChildren(title, metrics);
      if (gap) {
        const note = document.createElement('p'); note.className = 'lb-cap'; note.textContent = FEAR_GAP_NOTE[gap];
        if (gap === 'noposts') {
          const url = pageUrl('trend'); url.search = new URLSearchParams({ day: row.date }).toString(); url.hash = 'lb-trend';
          const more = document.createElement('a'); more.href = url.href; more.textContent = '到 PTT 趨勢頁看這天前後的畢業文';
          note.append(' ', more);
        }
        reading.append(note);
      }
      const notes = [row.f_dual === 1 ? DUAL_LIT : '', lit.length ? '當天亮燈：' + lit.join('、') : '',
        row.f_bigdrop === 1 ? '對照（不計分）：加權單日跌 ≥3%' : ''];
      for (const note of notes.filter(Boolean)) {
        const text = document.createElement('p'); text.className = 'lb-cap'; text.textContent = note; reading.append(text);
      }
      syncPick();
      dash.draw('day-posts');
    };
    const outsideRange = selected < 0;
    if (outsideRange) select(rows.length - 1, false);
    else select(selected);
    if (requestedDay && outsideRange) {
      const date = displayDate(requestedDay);
      message.textContent = link ? '找不到連結中的 ' + date + '，目前顯示這張圖的最新交易日。'
        : date + ' 不在目前的圖表範圍，這裡顯示範圍內最後一個交易日。';
      message.hidden = false;
    }
    evidence.ontoggle = clearShare;
    input.onchange = () => {
      const position = rows.findIndex((row) => row.date === input.value);
      if (position >= 0) { select(position); return; }
      input.setAttribute('aria-invalid', 'true');
      message.textContent = '這天在圖上沒有交易資料。可改選日期，或用前後一個交易日。';
      message.hidden = false;
    };
    prev.onclick = () => { if (selected > 0) select(selected - 1); };
    next.onclick = () => { if (selected < rows.length - 1) select(selected + 1); };
    const shareUrl = () => {
      const row = rows[selected];
      return chartLinkUrl(new URL(location.href), {
        key, day: row.date, market, strip: stripsOn ? 'bottom' : null,
        range: [rows[0].date, rows[rows.length - 1].date],
        articles: evidence.open ? articleKindFor(key, row, articleWindow(row.date)?.posts ?? []) : null,
      });
    };
    shareButton.onclick = async () => {
      const url = shareUrl();
      try {
        await navigator.clipboard.writeText(url);
        if (url !== shareUrl()) return;
        shareInput.hidden = true;
        shareStatus.textContent = '已複製交易日連結';
      } catch {
        if (url !== shareUrl()) return;
        shareInput.value = url;
        shareInput.hidden = false;
        shareInput.focus();
        shareInput.select();
        shareStatus.textContent = '請複製下方連結';
      }
    };
    return { select, openDetails, selected: () => selected };
  };
  dash.draw('day-posts', (el) => {
    const key: ChartKey = 'chart', date = displayedDay[key];
    el.replaceChildren();
    if (!date) return;
    const posts = dash.data('post_days');
    const window = articleWindow(date);
    if (posts.status !== 'ok') return; // 載入與重試由區塊狀態顯示。
    if (!window) { el.textContent = '這個交易日沒有可核對的文章範圍。'; return; }
    const start = displayDate(window.days[0]);
    const range = document.createElement('p'); range.className = 'lb-cap';
    range.textContent = '台灣時間 ' + start + ' 09:00 至 ' + displayDate(window.end) + ' 09:00' +
      (window.estimated ? '（結束日暫按下一個平日估計）' : '') + '。';
    const count = { loss: window.backup ? window.row.l5_backup ?? 0 : window.row.l5, creative: window.row.c5 };
    // 2017/10/2 那篇是正式資料留下的 ptt.cc 原文，其他都取自備份網站：寫「主要」，跟 PTT 趨勢頁的說明一樣
    if (window.backup) range.textContent += '2019 年 3 月以前的 PTT 原文多已刪除，這段的畢業文收錄不完整，只計入試算溫度，不算進回測。';
    const filter = document.createElement('div');
    filter.className = 'lb-bar';
    filter.setAttribute('role', 'group');
    filter.setAttribute('aria-label', '計入溫度的文章類別');
    const buttons = articleKinds.map((kind) => {
      const button = document.createElement('button');
      button.className = 'lb-btn';
      button.type = 'button';
      button.textContent = articleLabels[kind] + '（' + count[kind] + ' 篇）';
      button.onclick = () => {
        dayKind[key] = kind;
        const picker = dayPickers[key];
        if (picker) { picker.shareStatus.textContent = ''; picker.shareInput.hidden = true; }
        render(kind);
      };
      filter.append(button);
      return { button, kind };
    });
    const result = document.createElement('div');
    const render = (kind: ArticleKind) => {
      for (const option of buttons) option.button.setAttribute('aria-pressed', String(option.kind === kind));
      const rows = window.posts.filter((post) => post.signal === kind).reverse();
      result.replaceChildren();
      if (rows.length !== count[kind] || !rows.length) {
        const cap = document.createElement('p'); cap.className = 'lb-cap'; cap.setAttribute('role', 'status');
        cap.textContent = rows.length !== count[kind] ? '已留存 ' + rows.length + ' 篇明細，這段期間共計入 ' + count[kind] + ' 篇。'
          : window.backup && kind === 'loss' ? '這段期間沒有計入試算溫度的畢業文。'
          : '這段期間沒有計入溫度的' + articleLabels[kind] + '。';
        result.append(cap);
      }
      if (rows.length) result.append(articleList(rows));
    };
    el.append(range, filter, result);
    render(articleKindFor(key, window.row, window.posts));
  });

  const eventEvidence = (event: EventRow) => {
    const links = (event.loss_sources || []).slice(0, 2).map(articleLink).filter(present);
    if (!links.length) return null;
    const group = document.createElement('span'); group.className = 'lb-evidence';
    group.append((event.loss_sources || []).some((article) => article.url.includes('pttweb.cc')) ? '畢業文（參考）　' : '畢業文原文　');
    links.forEach((link, i) => {
      if (i) group.append('、');
      group.append(link);
    });
    return group;
  };

  // 大跌段：加權比 60 日高點跌 10% 以上起算、收盤回到高點九成以上才結束，灰色區塊從高點畫到這段的最低收盤（規則與資料在 build_dashboard_data.py）
  type DropEvent = Extract<EventRow, { signal: 'drop' }>;
  const dropPct = (r: DropEvent) => r.depth.toFixed(1) + '%';
  const tpDropPct = (r: DropEvent) => r.tp_depth == null ? '' : (r.tp_depth > 0 ? '+' : '') + r.tp_depth.toFixed(1) + '%';
  const bothDrops = (r: DropEvent) => '加權 ' + dropPct(r) + (r.tp_depth == null ? '' : '、櫃買同期 ' + tpDropPct(r));
  // 圖上只標跌幅（短，才放得下每一段）；「進行中」與人工說明放在「查看圖上事件」。
  // 大跌段一律用加權認定；圖切到櫃買時最低點畫在櫃買線上，所以標櫃買同一段的漲跌，數字才對得上畫的那條線
  const dropLabel = (r: DropEvent, index: Market) => index !== 'TPEx' ? dropPct(r) : r.tp_depth != null ? tpDropPct(r) : '加權 ' + dropPct(r);
  // 最低點通常是局部低點：先試下方，放不下再往上找（最低點貼著底邊、V 形很陡時要找遠一點）
  const DROP_OFFSETS = [20, 34, 48, 62, -14, -28, -42, -56, -70, -84, -98] as const;
  // 數字都來自本站資料：最大單日跌幅、外資累計買賣超、融資金額變化、恐慌溫度最高（含最低點後 5 個交易日）
  const money = (yi: number) => Math.abs(yi) >= 10000 ? (Math.abs(yi) / 10000).toFixed(2) + ' 兆元' : LB.num(Math.abs(yi)) + ' 億元';
  const signedPct1 = (x: number) => (x > 0 ? '+' : '') + x.toFixed(1) + '%';
  // 「查看圖上事件」用：完整列出
  const dropDetail = (r: DropEvent) => [
    displayDate(r.start) + ' 高點到 ' + displayDate(r.end) + ' 最低收盤，共 ' + r.days + ' 個交易日，' + bothDrops(r) + (r.ongoing ? '；目前收盤仍比高點低 10% 以上' : ''),
    '最大單日跌幅：' + displayDate(r.worst_date) + ' ' + LB.pct(r.worst),
    r.foreign == null ? '' : '外資累計' + (r.foreign < 0 ? '賣超' : '買超') + '：' + money(r.foreign),
    r.margin == null ? '' : '融資金額：' + signedPct1(r.margin),
    r.fear_max == null ? '' : '恐慌溫度最高：' + r.fear_max.toFixed(1) + '（' + displayDate(r.fear_date) + '）',
    r.note ? '說明：' + r.note : '',
  ].filter(Boolean);
  const dropsIn = (events: readonly EventRow[], first: Date, last: Date) =>
    events.filter((r): r is DropEvent => r.signal === 'drop' && LB.parse(r.end) >= first && LB.parse(r.start) <= last);
  const drawDrops = (svg: Selection<SVGSVGElement, unknown, null, undefined>, drops: readonly DropEvent[], x: (date: Date) => number,
    left: number, right: number, top: number, bottom: number) => {
    const x0 = (r: DropEvent) => Math.max(left, x(LB.parse(r.start))), x1 = (r: DropEvent) => Math.min(right, x(LB.parse(r.end)));
    svg.append('g').attr('aria-hidden', 'true').selectAll('rect').data(drops).join('rect').attr('class', 'lb-drop')
      .attr('x', x0).attr('width', (r) => Math.max(1, x1(r) - x0(r))).attr('y', top).attr('height', bottom - top);
  };

  // 國安基金決議進場（nsf）與退場（nsf_exit）日（依財政部新聞稿與公開報導整理，資料與出處在 build_dashboard_data.py 的 NSF、NSF_EXIT）：
  // 只當對照，不是本站訊號。每次進場、退場後的報酬在回測頁落底訊號分段的「對照：國安基金進場與退場」（#lb-nsf）
  type FundEvent = Extract<EventRow, { signal: 'nsf' | 'nsf_exit' }>;
  const FUND_NOTE = '決議日依財政部新聞稿與公開報導整理，只當對照，不是本站的訊號，也不算進回測。';
  const FUND_HOLD = '（進場、退場決議各自隔天的收盤相比）';
  // 說明句最後的 2–4 個中文字（含句末標點）不拆開：手機上不會只剩一個字掉到最後一行（孤字），例如「…20 個交易／日」
  const keepLineEnd = (line: string): (string | Node)[] => {
    const m = /^([\s\S]*?)([\p{Script=Han}\p{P}]{2,4})$/u.exec(line);
    if (!m || !m[1]) return [line];
    const tail = document.createElement('span'); tail.className = 'lb-nobr'; tail.textContent = m[2];
    return [m[1], tail];
  };
  const fundDetail = (r: FundEvent, index: Market) => {
    const name = index === 'TAIEX' ? '加權' : '櫃買', low = r[index === 'TAIEX' ? 'tw_further' : 'tp_further'], hold = r[index === 'TAIEX' ? 'tw_hold' : 'tp_hold'];
    const period = r.signal === 'nsf_exit' ? '執行期間' + name + ' ' + LB.pct(hold) + FUND_HOLD
      : r.exit ? displayDate(r.exit) + ' 決議退場，相隔 ' + r.held + ' 個交易日；執行期間' + name + ' ' + LB.pct(hold) + FUND_HOLD
        : '還沒有退場決議：決議後已過 ' + r.held + ' 個交易日，' + name + '從進場價（隔天收盤）到最新收盤 ' + LB.pct(hold);
    return [r.note, r.value, period,
      // 「決議後已過 20 個交易日」時，從進場價（隔天收盤）算才 19 日：寫出起算點，免得兩行看起來互相矛盾
      r.pending20 ? name + '後 20 日：' + (r.signal === 'nsf' ? '進場價（隔天收盤）' : '退場決議隔天的收盤') + '之後還不滿 20 個交易日'
        : name + '後 20 日 ' + LB.pct(r[index === 'TAIEX' ? 'tw_ret20' : 'tp_ret20'])
        + '、後 60 日 ' + LB.pct(r[index === 'TAIEX' ? 'tw_ret60' : 'tp_ret60']),
      low == null ? '' : '之後 20 日內最低收盤比' + (r.signal === 'nsf' ? '進場價（隔天收盤）' : '退場決議隔天的收盤 ') + LB.pct(low),
      FUND_NOTE].filter(Boolean);
  };

  // 試算溫度（2015/1/5–2021/3/26 用 2026/12/1 以前的舊算法；資料與規則在 build_dashboard_data.py 的 ref_days）：只畫在走勢圖，不算進回測。
  // 亮燈都在 2020/3/19 以後，所以亮燈的說明只講分類出現後偏高
  // 畫面上不寫「舊算法」：讀者沒看過舊版，不知道指什麼（2026/12/3 站長）
  type LegacyEvent = Extract<EventRow, { signal: 'ref' }>;
  const LEGACY_NOTE = '〔創作〕分類 2020/3/19 才出現第一篇，到 2021/3/26 都還不滿 250 個交易日，算不出正式的溫度。試算溫度先把第一篇出現以前都當成 0 篇來比，剛開始只要 1 篇熱度就是 100，所以偏高。只當參考，不算進回測。';
  // 2020/3/19 的灰圈（試算的雙重確認）剛好是那段大跌加權的最低收盤日，看起來像抓到低點；其實是〔創作〕第一篇讓熱度算成 100（2026/12/5 檢查時補上）
  const FIRST_CREATIVE_NOTE = '這天是〔創作〕分類的第一篇，5 日只有 1 篇，熱度就算成 100，試算才會亮燈；剛好是那段大跌加權指數的最低收盤日，不代表當時抓得到低點。';
  const legacyDetail = (r: LegacyEvent) => [r.value, ...(r.date === CREATIVE_SINCE ? [FIRST_CREATIVE_NOTE] : []), LEGACY_NOTE, ...LB.evLines(r, false)];

  // 2019/3 以前的參考事件（資料與規則在 build_dashboard_data.py 的 early）：附後續報酬，但不算進回測。
  // 2026/12/5 站長決定回測延伸到 2015 年，資料不齊的部分畫灰色、只當參考（跟試算溫度一樣）
  type EarlyEvent = Extract<EventRow, { signal: 'early' }>;
  const EARLY_NOTE: Record<EarlySignal, string> = {
    combo4: '還沒有 PTT 文章，7 個落底燈只有美國 VIX、選擇權、外資、融資 4 個有資料，分數只反映市場，跟 2019/3 以後含 PTT 畢業文的分數不同。只當參考，不算進回測。',
    combo3: '還沒有 PTT 文章，7 個落底燈只有美國 VIX、選擇權、外資、融資 4 個有資料，分數只反映市場，跟 2019/3 以後含 PTT 畢業文的分數不同。只當參考，不算進回測。',
    combo5_3: '這 5 個燈只有外資、融資 2 個有資料。只當參考，不算進回測。',
    gcombo4: '還沒有 PTT 文章，8 個過熱燈只有 6 個有資料（PTT 過熱文與外資期貨都還沒有），分數只反映市場，跟 2019/3 以後含 PTT 過熱文的分數不同。只當參考，不算進回測。',
    gcombo3: '還沒有 PTT 文章，8 個過熱燈只有 6 個有資料（PTT 過熱文與外資期貨都還沒有），分數只反映市場，跟 2019/3 以後含 PTT 過熱文的分數不同。只當參考，不算進回測。',
    loss: 'PTT 股票版的原文多已刪除，這段的畢業文收錄不完整。只當參考，不算進回測。',
  };
  // 走勢圖上的事件：2019/3 以前的參考事件（early）不畫在圖上，只列在回測頁的事件明細
  type ChartEvent = Exclude<EventRow, EarlyEvent>;
  const chartEventName = (event: ChartEvent, index: Market) => event.signal === 'drop'
    ? '大跌段 ' + dropLabel(event, index) + (index === 'TPEx' && event.tp_depth != null ? '（櫃買同期）' : '')
    : event.signal === 'nsf' || event.signal === 'nsf_exit' || event.signal === 'ref' ? event.name : LB.SHORT[event.signal] || event.name;
  const chartEventKey = (event: ChartEvent) => event.date + ',' + event.signal;
  const chartEvents = (chart: HTMLElement, marks: readonly ChartEvent[], index: Market, hasDay: (date: string) => boolean,
    viewDay: (date: string) => void) => {
    const disclosure = chart.nextElementSibling;
    if (!(disclosure instanceof HTMLElement)) return;
    const body = disclosure.querySelector('.lb-chart-event');
    if (!body) return;
    const previousSelect = body.querySelector('select');
    const selected = previousSelect?.value;
    const restoreFocus = previousSelect != null && document.activeElement === previousSelect;
    disclosure.hidden = false;
    const heading = disclosure.querySelector('summary');
    if (heading) heading.textContent = marks.length ? '查看圖上事件（' + marks.length + ' 筆）' : '查看圖上事件';
    body.replaceChildren();
    if (!marks.length) { body.textContent = '這段期間沒有事件標記。'; return; }

    const events = [...marks].sort((a, b) => b.date.localeCompare(a.date));
    const select = document.createElement('select');
    select.setAttribute('aria-label', '選擇圖上的事件');
    events.forEach((event) => select.add(new Option(displayDate(event.date) + ' ' + chartEventName(event, index), chartEventKey(event))));
    if (selected && events.some((event) => chartEventKey(event) === selected)) select.value = selected;
    const info = document.createElement('div'); info.className = 'lb-chart-event'; info.setAttribute('aria-live', 'polite');
    const render = () => {
      const event = events[select.selectedIndex];
      const evidence = eventEvidence(event);
      const title = document.createElement('b'); title.textContent = chartEventName(event, index);
      const summary = event.signal === 'drop' ? dropDetail(event) : event.signal === 'nsf' || event.signal === 'nsf_exit' ? fundDetail(event, index)
        : event.signal === 'ref' ? legacyDetail(event) : [
        event.value,
        (index === 'TAIEX' ? '加權' : '櫃買') + '後 20 日 ' + (event.pending20 ? '尚未滿 20 日' : LB.pct(event[index === 'TAIEX' ? 'tw_ret20' : 'tp_ret20'])),
        ...LB.evLines(event, !evidence),
      ].filter(Boolean);
      info.replaceChildren(title, ...summary.map((line) => {
        const p = document.createElement('p'); p.className = 'lb-cap'; p.append(...keepLineEnd(line)); return p;
      }));
      if (evidence) info.append(evidence);
      const actions = document.createElement('div'); actions.className = 'lb-bar lb-chart-event-actions';
      if (hasDay(event.date)) {
        const day = document.createElement('button'); day.className = 'lb-btn'; day.type = 'button'; day.textContent = '查這天的數值與文章';
        day.addEventListener('click', () => viewDay(event.date));
        actions.append(day);
      }
      info.append(actions);
      if (event.signal === 'nsf' || event.signal === 'nsf_exit') {
        const table = document.createElement('a'); table.className = 'lb-row-link'; table.textContent = '看每次進場與退場後的報酬';
        table.href = sectionUrl('lb-nsf', {}).href;
        actions.append(table);
        return;
      }
      if (event.signal === 'drop' || event.signal === 'ref') return;   // 這兩種沒有回測的事件明細
      const signal = event.signal;
      const link = document.createElement('a'); link.className = 'lb-row-link'; link.textContent = '看這筆事件明細';
      link.href = sectionUrl('lb-events', { signal, event: event.date, index }).href;
      link.addEventListener('click', (evt) => {
        if (nativeClick(evt)) return;
        evt.preventDefault(); goEvents(signal, event.date, index);
      });
      actions.append(link);
    };
    select.addEventListener('change', render);
    body.append(select, info);
    render();
    if (restoreFocus) select.focus({ preventScroll: true });
    return (event: ChartEvent) => {
      select.value = chartEventKey(event);
      render();
      if (disclosure instanceof HTMLDetailsElement) disclosure.open = true;
      heading?.focus({ preventScroll: true });
      disclosure.scrollIntoView({ block: 'nearest' });
    };
  };

  // 主圖：手機用雙指縮放、單指左右拖動（chart-touch.ts），電腦用滑鼠框選（下方的 pointerdown／pointerup）
  let chartWindow: (ChartWindow & { sessions: readonly { t: Date }[] }) | null = null;
  // 國安基金的字上一次放在第幾個位置（drawChartLabels 回傳的 slot；key 是進場或退場加第幾次）。只在連續重畫時
  // （雙指縮放、單指拖動的每一格，以及圖的寬度改變）當成 hold 傳回去；換期間、換指數照固定順序重新放，同一個期間每次都長一樣
  const fundSlots = new Map<string, number>();
  let touchZooming = false;
  let cancelChartDrag: (() => void) | undefined;
  let resizeAfterChartDrag = false;
  const mainChart = document.getElementById('lb-main-chart');
  const chartRangeNav = document.getElementById('lb-chart-range');
  const chartRangeText = chartRangeNav?.querySelector('p');
  const chartRangeButtons = chartRangeNav?.querySelectorAll<HTMLButtonElement>('[data-page-step]');
  const priceStyleNote = document.getElementById('lb-price-style-note');
  const legacyLegend = document.getElementById('lb-chart-legacy');
  const earlyLegend = document.getElementById('lb-chart-early');
  const noDataLegend = document.getElementById('lb-chart-nodata');
  if (mainChart && indexRange) {
    // 只擋手勢結束時產生的點擊，新一次按下可以立即選日期或事件。
    mainChart.addEventListener('pointerdown', () => { lastZoom = 0; });
    registerChartTouch(mainChart, () => chartWindow, (start, end) => {
      const from = chartWindow?.sessions[Math.round(start)], to = chartWindow?.sessions[Math.round(end)];
      if (!from || !to || from === to) return;
      touchZooming = true;   // setZoom 會馬上重畫；只有這一次重畫算手勢中
      indexRange.setZoom([from.t, to.t]);
      touchZooming = false;
    }, () => { lastZoom = Date.now(); });
  }
  dash.draw('chart', (el, resized) => {
    // 尺寸變動時先留著原圖，等滑鼠放開再用新尺寸重畫。
    if (resized && cancelChartDrag) { resizeAfterChartDrag = true; return; }
    resizeAfterChartDrag = false;
    cancelChartDrag?.();
    chartWindow = null;
    if (priceStyleNote) priceStyleNote.hidden = true;
    if (legacyLegend) legacyLegend.hidden = true;
    if (earlyLegend) earlyLegend.hidden = true;
    if (noDataLegend) noDataLegend.hidden = true;
    const d3 = charts();
    const d = dash.data('daily'), e = dash.data('events');
    const picker = dayPickers.chart;
    if (!picker || !indexRange) return;
    const disclosure = el.nextElementSibling;
    const clearChartControls = () => {
      el.removeAttribute('tabindex');
      el.onkeydown = null;
      picker.details.hidden = true;
      if (disclosure instanceof HTMLElement) disclosure.hidden = true;
      if (chartRangeNav) chartRangeNav.hidden = true;
      showChartDay(null, LB.ix, null);
    };
    if (d.status === 'loading' || e.status === 'loading') { clearChartControls(); el.replaceChildren(); return; }
    LB.done(el); el.replaceChildren();
    if (d.status !== 'ok' || e.status !== 'ok') { clearChartControls(); return; }
    const key = LB.ix === 'TAIEX' ? 'taiex' : 'tpex', ckey = LB.ix === 'TAIEX' ? 'tw_close' : 'tp_close';
    let rows = d.data.flatMap((r) => {
      const price = r[key];
      return price == null ? [] : [{ ...r, t: LB.parse(r.date), price }];
    });
    const full = rows;
    const shared = restoreSharedRange('chart', rows, indexRange);
    const last = rows.at(-1)?.t;
    const back = last ? {
      all: null, '10y': d3.utcYear.offset(last, -10), '5y': d3.utcYear.offset(last, -5), '3y': d3.utcYear.offset(last, -3), '1y': d3.utcYear.offset(last, -1),
      '6m': d3.utcMonth.offset(last, -6), '3m': d3.utcMonth.offset(last, -3), '1m': d3.utcMonth.offset(last, -1),
    }[LB.range] : null;
    if (back && !LB.zMain) rows = rows.filter((r) => r.t >= back);
    const zoom = LB.zMain;
    if (zoom) rows = rows.filter((r) => r.t >= zoom[0] && r.t <= zoom[1]);
    if (rows.length < 2) {
      clearChartControls();
      const p = document.createElement('p'); p.className = 'lb-err'; p.textContent = '這段期間的交易資料不足。請選其他期間。'; el.append(p); return;
    }
    indexRange.sync(rows);
    const candles = rows.flatMap((row) => {
      const candle = row[`${key}_candle`];
      return candle ? [{ t: row.t, close: row.price, ...candle }] : [];
    });
    const showCandles = candles.length === rows.length;
    if (priceStyleNote) priceStyleNote.hidden = showCandles;
    // 上：指數；中：鄉民恐慌溫度；下：燈號列（選了才畫）
    const strip = stripsOn ? LB.STRIP : [], stripC = LB.FAMC.bottom;
    const W = Math.max(280, el.clientWidth), narrow = W < 560;
    const fearRows = rows.filter((r): r is typeof r & { fear: number } => r.fear != null);
    const legacyRows = rows.filter((r): r is typeof r & { fear_ref: number } => r.fear_ref != null);
    const hasTemperature = fearRows.length > 0 || legacyRows.length > 0;
    const priceH = narrow ? 200 : 270, gap = 22, fearTop = priceH + gap;
    const fearBottom = fearTop + (hasTemperature ? (narrow ? 116 : 130) : 40);
    const rowH = 14, stripTop = fearBottom + 16;
    const labels = stripsOn ? strip.map((s) => s[1]).concat(['雙重確認']) : [];
    const H = (labels.length ? stripTop + labels.length * rowH : fearBottom) + 24;
    const ixName = LB.ix === 'TAIEX' ? '加權指數' : '櫃買指數';
    const trackName = ixName + (showCandles ? '日 K' : '收盤');
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img')
      .attr('aria-label', trackName + '與鄉民恐慌溫度走勢，標出溫度達 90、95 與雙重確認的事件日、大跌段、國安基金決議進場日' + (stripsOn ? '，以及各訊號亮燈日' : ''));
    const lab = svg.append('g');
    labels.forEach((t, i) => lab.append('text').attr('y', stripTop + i * rowH + rowH - 3).style('font-size', '11px').text(t));
    const [lo, hi] = d3.extent(showCandles ? candles.flatMap(({ low, high }) => [low, high]) : rows.map((r) => r.price));
    if (lo == null || hi == null) return;
    const y = d3.scaleLog().domain([lo * 0.97, hi * 1.03]).range([priceH - 4, 22]);
    let ticks = y.ticks(6).filter((v) => v >= lo * 0.97 && v <= hi * 1.03);
    while (ticks.length > 6) ticks = ticks.filter((v, i) => i % 2 === 0);
    const probe = svg.append('g').selectAll<SVGTextElement, unknown>('text').data(ticks.map((v) => LB.num(v)).concat(['100'])).join('text').text((t) => t);
    const labW = Math.max(...lab.selectAll<SVGTextElement, unknown>('text').nodes().concat(probe.nodes()).map((n) => n.getComputedTextLength()));
    probe.remove();
    const m = { l: Math.ceil(labW) + 10, r: 24 };   // 右邊留給 95 線的標籤
    lab.selectAll<SVGTextElement, unknown>('text').attr('x', m.l - 6).attr('text-anchor', 'end');
    // 共用交易日座標。日期用來篩選與標刻度，週末及休市日不占空間。
    const lastRow = rows.length - 1, firstDate = rows[0].t, lastDate = rows[lastRow].t;
    const availableWidth = W - m.l - m.r;
    // 放大時先加寬每個交易日；超過上限就把空間留在兩側。
    const dayWidth = Math.min(48, availableWidth / rows.length);
    const sidePadding = (availableWidth - dayWidth * rows.length) / 2;
    const plotLeft = m.l + sidePadding, plotRight = W - m.r - sidePadding;
    const position = d3.scaleLinear().domain([-0.5, lastRow + 0.5]).range([plotLeft, plotRight]).clamp(true);
    const indexAt = (pixel: number) => Math.min(lastRow, Math.round(position.invert(pixel)));
    const dayIndex = d3.bisector((row: typeof rows[number]) => +row.t);
    const x = (date: Date) => position(dayIndex.center(rows, +date));
    const start = full.indexOf(rows[0]);
    const end = start + lastRow;
    if (chartRangeNav && chartRangeText && chartRangeButtons) {
      const text = LB.date(firstDate) + ' – ' + LB.date(lastDate);
      if (chartRangeText.textContent !== text) chartRangeText.textContent = text;
      chartRangeNav.hidden = false;
      chartRangeButtons.forEach((button) => {
        const step = Number(button.dataset.pageStep);
        const next = Math.max(0, Math.min(full.length - rows.length, start + step * lastRow));
        button.setAttribute('aria-disabled', String(next === start));
        button.onclick = () => {
          if (next !== start) indexRange.setZoom([full[next].t, full[next + lastRow].t]);
        };
      });
    }
    const left = position(0), right = position(lastRow);
    chartWindow = { start, end, min: 0, max: full.length - 1, minSpan: Math.min(lastRow, 20),
      left, width: right - left, viewWidth: W, sessions: full };
    const drops = dropsIn(e.data, firstDate, lastDate);
    const dropX = (date: Date) => date < firstDate ? plotLeft : date > lastDate ? plotRight : x(date);
    drawDrops(svg, drops, dropX, plotLeft, plotRight, 20, hasTemperature ? fearBottom : priceH);
    svg.append('g').attr('class', 'lb-grid').selectAll('line').data(ticks).join('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y).attr('y2', y);
    svg.append('g').selectAll<SVGTextElement, unknown>('text').data(ticks).join('text').attr('x', m.l - 6).attr('y', (v) => y(v) + 4).attr('text-anchor', 'end').text((v) => LB.num(v));
    const dateTicks = d3.scaleUtc().domain([firstDate, lastDate]).ticks(narrow ? 4 : 8);
    const tickLabels = new Map<number, string>(), formatTick = LB.axisFormat();
    for (const date of dateTicks) {
      // 月初、年初的刻度落在當期第一個交易日，較短期間則標出對應的實際日期。
      const boundary = date.getUTCDate() === 1;
      const index = boundary ? dayIndex.left(rows, +date) : dayIndex.center(rows, +date);
      if (boundary || !tickLabels.has(index)) tickLabels.set(index, formatTick(boundary ? date : rows[index].t));
    }
    svg.append('g').attr('class', 'lb-axis').attr('transform', `translate(0,${H - 20})`)
      .call(d3.axisBottom<number>(position).tickValues([...tickLabels.keys()]).tickSizeOuter(0).tickFormat((i) => tickLabels.get(i) ?? ''));
    // 指數的軌道標題。國安基金的字在菱形旁邊都放不下時也寫在這一行（見下方的 drawChartLabels），所以記下標題占的位置讓字避開
    const TRACK_Y = 13;
    const trackBox = svg.append('text').attr('class', 'lb-chart-track').attr('x', m.l).attr('y', TRACK_Y).text(trackName + '（點）').node()?.getBBox();
    svg.append('text').attr('class', 'lb-chart-track').attr('x', m.l).attr('y', priceH + 15).text('鄉民恐慌溫度（0–100）');
    if (showCandles) {
      const bodyWidth = dayWidth - Math.min(4, dayWidth * 0.28);
      const marks = svg.append('g').attr('class', 'lb-candles').attr('aria-hidden', 'true')
        .selectAll('g').data(candles).join('g')
        .attr('transform', (r) => `translate(${x(r.t)},0)`)
        .style('color', (r) => r.close > r.open ? 'var(--up)' : r.close < r.open ? 'var(--down)' : 'var(--ink-3)');
      marks.append('line').attr('y1', (r) => y(r.high)).attr('y2', (r) => y(r.low))
        .attr('stroke', 'currentColor').attr('stroke-width', Math.min(1, bodyWidth));
      marks.append('rect').attr('x', -bodyWidth / 2).attr('width', bodyWidth)
        .attr('y', (r) => y(Math.max(r.open, r.close)))
        .attr('height', (r) => Math.max(1, Math.abs(y(r.open) - y(r.close))))
        .attr('fill', 'currentColor');
    } else {
      svg.append('path').datum(rows).attr('fill', 'none').attr('stroke-width', 1.4).style('stroke', 'var(--ink-2)')
        .attr('d', d3.line<typeof rows[number]>().x((r) => x(r.t)).y((r) => y(r.price)));
    }
    const yT = d3.scaleLinear().domain([0, 100]).range([fearBottom, fearTop]);
    if (hasTemperature) {
      const fearLine = d3.line<typeof fearRows[number]>().x((r) => x(r.t)).y((r) => yT(r.fear));
      svg.append('path').datum(fearRows).style('fill', 'var(--wash-blue)')
        .attr('d', d3.area<typeof fearRows[number]>().x((r) => x(r.t)).y0(yT(0)).y1((r) => yT(r.fear)));
      svg.append('g').attr('class', 'lb-grid').selectAll('line').data([0, 50, 100]).join('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', yT).attr('y2', yT);
      svg.append('g').selectAll<SVGTextElement, unknown>('text').data([0, 50, 90]).join('text').attr('x', m.l - 6).attr('y', (v) => yT(v) + 4).attr('text-anchor', 'end').text((v) => v);
      svg.append('text').attr('class', 'lb-chart-95').attr('x', W - 2).attr('y', yT(95) + 4).attr('text-anchor', 'end').text('95');
      ([[90, 'var(--ink-3)'], [95, 'var(--lamp-blue)']] as const).forEach(([v, c]) => svg.append('line').attr('x1', m.l).attr('x2', W - m.r)
        .attr('y1', yT(v)).attr('y2', yT(v)).style('stroke', c).attr('stroke-dasharray', '4 3'));
      svg.append('path').datum(fearRows).attr('fill', 'none').attr('stroke-width', 1.3).style('stroke', 'var(--lamp-blue)').attr('d', fearLine);
    } else {
      svg.append('text').attr('x', m.l).attr('y', fearTop + 22).text('這段期間沒有溫度資料');
    }
    const idxOf = new Map(rows.map((r, i) => [r.date, i]));
    const ORD = { thermo90: 0, thermo95: 1, dual: 2 };   // 後畫的蓋在上面：雙重確認最上層
    const ev = e.data.flatMap((r) => {
      if (r.signal === 'drop' || r.signal === 'nsf' || r.signal === 'nsf_exit' || r.signal === 'ref' || r.signal === 'early') return [];
      const signal = r.signal, price = r[ckey], day = idxOf.get(r.date);
      return isOption(['thermo90', 'thermo95', 'dual'], signal) && day != null && price != null
        ? [{ ...r, signal, price, day }] : [];
    }).sort((a, b) => ORD[a.signal] - ORD[b.signal]);
    const signalMarkers = ev.map((event) => ({ event, x: x(LB.parse(event.date)), y: y(event.price), radius: event.signal === 'dual' ? 11 : 7 }));
    const lows = drops.flatMap((event) => {
      const day = idxOf.get(event.end), price = event[ckey];
      if (day == null || price == null) return [];
      const mid = rows[Math.round(((idxOf.get(event.start) ?? 0) + day) / 2)];   // 最低點旁放不下時，改標在這段的中間
      return [{ event, day, x: x(LB.parse(event.end)), y: y(price), radius: 4, alternates: [{ x: x(mid.t), y: y(mid.price) }] }];
    });
    // 國安基金決議進場與退場日：頂端一顆小菱形（ink 色；進場實心、退場空心），點線連到當天收盤。標在頂端是因為進場都出現在大跌、
    // 價格線偏低的時候，也不會蓋住同一天本站的燈號（例如同一天的雙重確認或溫度標記）。
    // 同一次的進場到退場（執行期間）在菱形的高度連一條細線，還沒退場的畫到最新交易日；進場或退場在範圍外時從圖的邊緣畫起
    const FUND_Y = 34;   // 菱形中心；旁邊的標籤方框上緣要在圖的上界（20）以下
    const funds = e.data.flatMap((r) => {
      if (r.signal !== 'nsf' && r.signal !== 'nsf_exit') return [];
      const day = idxOf.get(r.date), price = r[ckey];
      return day == null || price == null ? [] : [{ event: r, day, x: x(LB.parse(r.date)), y: y(price) }];
    });
    const latest = full[full.length - 1].date;
    const fundSpans = e.data.flatMap((r) => {
      if (r.signal !== 'nsf') return [];
      const end = r.exit ?? latest;
      return end < rows[0].date || r.date > rows[lastRow].date ? [] : [{ x1: x(LB.parse(r.date)), x2: x(LB.parse(end)) }];
    });
    const fundG = svg.append('g').attr('aria-hidden', 'true');
    const fundProbe = fundG.append('text').attr('class', 'lb-chart-label').attr('data-manual', '').text('國安基金');
    const fundW = fundProbe.node()?.getComputedTextLength() || 44;
    fundProbe.remove();
    fundSpans.forEach((span) => fundG.append('line').attr('class', 'lb-fund-span').attr('x1', span.x1).attr('x2', span.x2).attr('y1', FUND_Y).attr('y2', FUND_Y));
    funds.forEach((f) => {
      fundG.append('line').attr('class', 'lb-fund-line').attr('x1', f.x).attr('x2', f.x).attr('y1', FUND_Y + 5).attr('y2', f.y);
      fundG.append('path').attr('class', f.event.signal === 'nsf' ? 'lb-fund' : 'lb-fund lb-fund--exit')
        .attr('d', `M${f.x},${FUND_Y - 5.5}L${f.x + 5.5},${FUND_Y}L${f.x},${FUND_Y + 5.5}L${f.x - 5.5},${FUND_Y}Z`);
    });
    // 退場的標籤：同一次的進場也在圖上時只寫「退場」（細線連著「國安基金」），不在圖上時寫完整
    const fundLabel = (f: typeof funds[number]) => f.event.signal === 'nsf' ? '國安基金'
      : funds.some((other) => other.event.signal === 'nsf' && other.event.n === f.event.n) ? '退場' : '國安基金退場';
    // 只替圖上最近的一次寫字：期間一長，「國安基金」「退場」會在頂端重複好幾組，較早的只畫菱形，意思看圖例
    // （2026/12/5 站長覺得資訊太雜，拿掉較早幾次的字）
    const latestFund = Math.max(...funds.map((f) => f.event.n));
    const labeledFunds = funds.filter((f) => f.event.n === latestFund);
    const fundKey = (f: typeof funds[number]) => f.event.signal + f.event.n;
    // 試算溫度（2015/1/5–2021/3/26）：溫度區畫灰色實線，價格線上用灰色圈標出試算溫度會亮燈的日子（雙重確認多一圈）。
    // 2026/12/3 起從 2019/3 畫起（站長覺得線在 2020/3/19 突然出現很突兀）；2020/3/19 以前創作文都是 0 篇，線只反映畢業文、最高 50。
    // 12/5 起畫到回測起點（站長覺得 2015–2019/2 的溫度區整段空白、讀者沒東西看）：2019/3 以前的畢業文用備份網站的篇數，這段不會亮燈。
    // 不用虛線：這一區的虛線是 90 與 95 的門檻，資料線畫成虛線，期間一長就糊成一片斜紋（2026/12/3 站長覺得怪，改成實線）。
    // 溫度區不另標小圈：2020/3/19 貼著左上角的「鄉民恐慌溫度」標題，會蓋住字；灰色線本身已經衝到 100。
    // 只當參考、不算進回測，跟國安基金一樣不用燈號的顏色
    const legacy = e.data.flatMap((r) => {
      if (r.signal !== 'ref') return [];
      const day = idxOf.get(r.date), price = r[ckey];
      return day == null || price == null ? [] : [{ event: r, day, x: x(LB.parse(r.date)), y: y(price), radius: r.of.includes('dual') ? 11 : 7 }];
    });
    // 2019/3 以前的參考事件（events.json 的 early）不畫在價格線上：2019/3 以後計入回測的落底分數事件也不畫，
    // 只畫不計入的那些會讓人以為落底只在 2019 年以前亮過，而且會跟試算溫度的灰圈搞混（2026/12/5 評審後拿掉）。
    // 參考事件列在回測頁的事件明細；這裡只在燈號列的畢業文那一列畫備份網站的灰色短條
    const legacyG = svg.append('g').attr('aria-hidden', 'true');
    if (legacyRows.length || legacy.length) {
      if (legacyLegend) legacyLegend.hidden = false;
      const label = svg.attr('aria-label') ?? '';
      svg.attr('aria-label', label + (label.endsWith('。') ? '' : '。') + '2021 年 3 月 26 日以前另以灰色線畫出試算溫度、灰色圈標出試算溫度會亮燈的日子：2019 年 3 月以前的畢業文收錄不完整；2020 年 3 月 19 日以前還沒有創作文，只反映畢業文，最高 50；之後創作文還不滿 250 個交易日，數字偏高。只當參考，不算進回測。');
    }
    if (legacyRows.length) {
      legacyG.append('path').datum(legacyRows).attr('class', 'lb-legacy-line')
        .attr('d', d3.line<typeof legacyRows[number]>().x((r) => x(r.t)).y((r) => yT(r.fear_ref)));
    }
    legacy.forEach(({ event, x: cx, y: cy }) => {
      if (event.of.includes('dual')) legacyG.append('circle').attr('class', 'lb-legacy-mark').attr('cx', cx).attr('cy', cy).attr('r', 9.5).style('fill', 'none');
      legacyG.append('circle').attr('class', 'lb-legacy-mark').attr('cx', cx).attr('cy', cy).attr('r', 5.5);
    });
    const mk = svg.append('g');
    signalMarkers.forEach(({ event, x: cx, y: cy }) => {
      if (event.signal === 'dual') mk.append('circle').attr('cx', cx).attr('cy', cy).attr('r', 9.5).style('fill', 'none').style('stroke', 'var(--lamp-blue)').attr('stroke-width', 1.5);
      LB.lampSvg(mk, cx, cy, event.signal === 'thermo90' ? 5.5 : 6, 'var(--lamp-blue)', event.signal === 'thermo90' ? 'recent' : 'on');
    });
    mk.selectAll<SVGCircleElement, unknown>('circle.lb-drop-low').data(lows).join('circle').attr('class', 'lb-drop-low')
      .attr('cx', (marker) => marker.x).attr('cy', (marker) => marker.y).attr('r', 2.5);
    const temperatureMarkers = ev.flatMap((event) => {
      const fear = rows[event.day].fear;
      return event.signal === 'thermo95' && fear != null
        ? [{ event, x: position(event.day), y: yT(fear) }] : [];
    });
    temperatureMarkers.forEach((mark) => LB.lampSvg(mk, mark.x, mark.y, 5, 'var(--lamp-blue)', 'on'));
    const placedLabels = drawChartLabels(svg, [
      ...lows.map(({ event, day, x, y, alternates }) => ({ x, y, day, text: dropLabel(event, LB.ix), priority: 0, manual: false, offsets: DROP_OFFSETS, alternates })),
      // 「國安基金」也交給 drawChartLabels 避開價格線與其他標籤：依序試菱形右邊、左邊、下方（day 加 0.5，免得跟同一天的大跌段標籤被當成重複）
      // 菱形半徑 7 加標籤留白 3，所以左右的標籤要離中心 12 以上才不會被當成重疊；右邊可以用到圖右側的留白（最近一次常貼著右緣）
      // 退場的標籤寬度不同，左右位置照字數估（每個字約 11px，同 lb-chart-label 的字級）
      // 都放不下時（期間一長，最近一次貼著右緣、左邊又是前波高點，例如 2026/11 那次在近 3 年以上），改寫在菱形正上方、跟指數標題同一行：
      // 那一行在繪圖區上面、價格線碰不到，所以這個標籤不受繪圖區的上界限制（top）。hold 是上一次用的位置，
      // 縮放、拖動時整張圖一直重畫，字剛好卡在放得下與放不下之間也不會在旁邊與上方來回跳（2026/12/6 站長：放不下才補，切換不要怪）
      ...labeledFunds.map((f) => {
        const text = fundLabel(f), w = text === '國安基金' ? fundW : fundW / 4 * text.length;
        return { x: f.x + 12 + w / 2, y: FUND_Y + 4, day: f.day + 0.5, text, priority: f.event.signal === 'nsf' ? 1 : 2, manual: true, offsets: [0], right: W - 2,
          top: -Infinity, hold: touchZooming || resized ? fundSlots.get(fundKey(f)) : undefined,
          alternates: [{ x: f.x - 12 - w / 2, y: FUND_Y + 4 }, { x: f.x, y: FUND_Y + 20 }, { x: f.x, y: FUND_Y + 34 }, { x: f.x, y: TRACK_Y }] };
      }),
    ], [...signalMarkers, ...lows, ...funds.map((f) => ({ x: f.x, y: FUND_Y, radius: 7 })), ...legacy], { left: m.l, right: W - m.r, top: 20, bottom: priceH - 2 },
    rows.map((row) => ({ x: x(row.t), y: y(row.price) })),
    trackBox ? [{ left: trackBox.x - 4, top: trackBox.y - 2, right: trackBox.x + trackBox.width + 6, bottom: trackBox.y + trackBox.height + 2 }] : []);
    labeledFunds.forEach((f) => {
      const placed = placedLabels.find((label) => label.day === f.day + 0.5);
      if (placed) fundSlots.set(fundKey(f), placed.slot); else fundSlots.delete(fundKey(f));
    });
    // 燈號列：每列一個燈。這個燈第一次能亮燈以前（daily.json 的 since：PTT 的燈 2019/3、違約交割 2020/2、創作文 2020/3、雙重確認 2021/3）
    // 畫灰色虛線＝沒有資料，跟熄燈分開。2019/3 以前備份網站的畢業文達門檻的日子畫灰色（只當參考，不算進回測）
    const step = Math.max(1.5, dayWidth);
    const since = d.since ?? {};
    let noData = false, backupLit = false;
    const stripRow = (key: LampSignal | 'dual', top: number, lit: (row: typeof rows[number]) => boolean, color: string) => {
      const from = since[key];
      const begin = from == null || from <= rows[0].date ? plotLeft : from > rows[lastRow].date ? plotRight : x(LB.parse(from)) - step / 2;
      if (begin > plotLeft) {
        noData = true;
        svg.append('line').attr('class', 'lb-strip-none').attr('x1', plotLeft).attr('x2', begin).attr('y1', top + rowH / 2).attr('y2', top + rowH / 2);
      }
      if (begin < plotRight) svg.append('rect').attr('x', begin).attr('width', plotRight - begin).attr('y', top + 3).attr('height', rowH - 6).style('fill', 'var(--panel-2)');
      svg.append('g').selectAll('rect').data(rows.filter(lit)).join('rect')
        .attr('x', (r) => x(r.t) - step / 2).attr('width', step).attr('y', top + 2).attr('height', rowH - 4).style('fill', color);
    };
    strip.forEach(([k], i) => {
      stripRow(k, stripTop + i * rowH, (r) => r[`f_${k}`] === 1, stripC);
      if (k !== 'loss') return;
      const backup = rows.filter((r) => (r.l5_backup ?? 0) >= dualLoss);
      backupLit = backup.length > 0;
      svg.append('g').selectAll('rect').data(backup).join('rect').attr('class', 'lb-strip-ref')
        .attr('x', (r) => x(r.t) - step / 2).attr('width', step).attr('y', stripTop + i * rowH + 2).attr('height', rowH - 4);
    });
    if (stripsOn) stripRow('dual', stripTop + strip.length * rowH, (r) => r.f_dual === 1, 'var(--lamp-blue)');   // 最後一列是雙重確認
    if (noDataLegend) noDataLegend.hidden = !noData;
    if (earlyLegend) earlyLegend.hidden = !backupLit;
    if (backupLit) {
      const label = svg.attr('aria-label') ?? '';
      svg.attr('aria-label', label + (label.endsWith('。') ? '' : '。') + '燈號列的畢業文在 2019 年 3 月以前收錄不完整，達門檻的日子畫成灰色，只當參考，不算進回測。');
    }
    const tip = document.createElement('div'); tip.className = 'lb-tip'; tip.hidden = true; el.append(tip);
    tip.setAttribute('aria-hidden', 'true');   // 鍵盤與輔助科技使用圖下方的選取讀值
    const tipDate = document.createElement('div'); tipDate.className = 'lb-main-tip-date';
    const tipFear = document.createElement('b');
    const tipPosts = document.createElement('div'); tipPosts.className = 'lb-main-tip-posts';
    const tipClose = document.createElement('div');
    const tipEvent = document.createElement('div'); tipEvent.className = 'lb-main-tip-event';
    tip.append(tipDate, tipFear, tipPosts, tipClose, tipEvent);
    const rule = svg.append('line').attr('y1', 4).attr('y2', H - 20).style('stroke', 'var(--cds-chart-reference)').attr('opacity', 0);
    const selR = svg.append('rect').attr('y', 0).attr('height', H - 20).attr('width', 0).style('fill', 'var(--cds-chart-muted)').attr('opacity', 0.3);
    const pick = svg.append('line').attr('class', 'lb-pick').attr('y1', 4).attr('y2', H - 20);
    const selectedFear = svg.append('circle').attr('class', 'lb-chart-selected-fear').attr('r', 3.5);
    const showPick = (date: string | null) => {
      const slot = date ? idxOf.get(date) : undefined;
      const center = slot == null ? 0 : position(slot);
      pick.attr('opacity', slot == null ? 0 : 1).attr('x1', center).attr('x2', center);
      const fear = slot == null ? null : rows[slot].fear ?? rows[slot].fear_ref;
      selectedFear.attr('opacity', fear == null ? 0 : 1).attr('cx', center).attr('cy', fear == null ? 0 : yT(fear));
    };
    const dayPicker = connectDayPicker('chart', rows, LB.ix, showPick, shared);
    const showEvent = chartEvents(el, [...ev, ...drops, ...funds.map((f) => f.event), ...legacy.map((mark) => mark.event)],
      LB.ix, (date) => idxOf.has(date), (date) => {
      const slot = idxOf.get(date);
      if (slot == null) return;
      dayPicker.select(slot);
      dayPicker.openDetails();
    });
    const annotations = [
      ...signalMarkers.map((marker) => ({ ...marker, hitRadius: marker.radius + 4 })),
      ...legacy.map((marker) => ({ ...marker, hitRadius: marker.radius + 4 })),
      ...temperatureMarkers.map((marker) => ({ ...marker, hitRadius: 10 })),
      ...lows.map((marker) => ({ ...marker, hitRadius: 9 })),
      ...funds.map((marker) => ({ ...marker, y: FUND_Y, hitRadius: 11 })),
    ];
    const markerAt = (px: number, py: number, touch: boolean) => {
      let closest: ChartEvent | undefined;
      let distance = Infinity;
      for (const mark of annotations) {
        const delta = Math.hypot(px - mark.x, py - mark.y);
        if (delta <= distance && delta <= mark.hitRadius + (touch ? 5 : 0)) {
          closest = mark.event;
          distance = delta;
        }
      }
      return closest;
    };
    let hoverSlot = -1;
    let hoverEvent: ChartEvent | undefined;
    const hideHover = () => {
      tip.hidden = true;
      rule.attr('opacity', 0);
      hoverSlot = -1;
    };
    el.tabIndex = 0;
    if (shared?.showPlot) requestAnimationFrame(() => {
      if (location.hash !== '#' + el.id) return;
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: 'center' });
    });
    el.onkeydown = (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        dayPicker.select(dayPicker.selected());
        dayPicker.openDetails();
        return;
      }
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      hideHover();
      const next = dayPicker.selected() + (event.key === 'ArrowLeft' ? -1 : 1);
      dayPicker.select(Math.max(0, Math.min(lastRow, next)));
    };
    // 刻度旁與底部日期軸都能起拖；查日期與提示框仍由繪圖區接收。
    const interaction = svg.append('g').attr('fill', 'transparent').style('cursor', 'crosshair')
      .on('pointerdown', function (evt: PointerEvent) {
        if (evt.pointerType !== 'mouse' || evt.button !== 0) return;
        evt.preventDefault();
        cancelChartDrag?.();
        const plotX = (event: PointerEvent) => Math.max(plotLeft, Math.min(plotRight, d3.pointer(event, this)[0]));
        const startX = plotX(evt);
        const { pointerId } = evt;
        const drag = new AbortController();
        const finish = (zoom: Zoom = null) => {
          drag.abort();
          cancelChartDrag = undefined;
          selR.attr('width', 0);
          if (zoom) indexRange.setZoom(zoom);
          else if (resizeAfterChartDrag) requestAnimationFrame(() => {
            if (resizeAfterChartDrag && !cancelChartDrag) dash.draw('chart');
          });
        };
        const cancel = () => finish();
        cancelChartDrag = cancel;
        hideHover();
        let endX = startX;   // 灰框目前的另一端
        // 拖不到 8 像素當成點一下（交給 click 選交易日），否則放大到選的範圍，並擋掉接著來的 click
        const release = (px: number) => {
          if (Math.abs(px - startX) <= 8) { cancel(); return; }
          lastZoom = Date.now();
          const start = indexAt(Math.min(px, startX));
          const end = indexAt(Math.max(px, startX));
          finish(start < end ? [rows[start].t, rows[end].t] : null);
        };

        // 滑鼠移出繪圖區後，仍從頁面接收移動與放開事件。
        const options = { capture: true, signal: drag.signal };
        window.addEventListener('pointermove', (event) => {
          if (event.pointerId !== pointerId) return;
          // 已經沒按著，pointerup 卻還沒到：當成在灰框的位置放開。Mac 用觸控板按壓拖動時，Chrome 放開前有時會先送來這種移動；
          // 以前當成取消，接著的 click 就選了放開那天、沒有放大
          if (!(event.buttons & 1)) { release(endX); return; }
          endX = plotX(event);
          selR.attr('x', Math.min(endX, startX)).attr('width', Math.abs(endX - startX));
        }, options);
        window.addEventListener('pointerup', (event) => {
          if (event.pointerId === pointerId) release(plotX(event));
        }, options);
        window.addEventListener('pointercancel', (event) => { if (event.pointerId === pointerId) cancel(); }, options);
        window.addEventListener('blur', cancel, { signal: drag.signal });
      });
    interaction.append('rect').attr('width', W).attr('height', H);
    interaction.append('rect').attr('x', plotLeft).attr('width', plotRight - plotLeft).attr('height', H - 20)
      .on('click', (evt: PointerEvent) => {
        if (Date.now() - lastZoom < 400) return;
        const [px, py] = d3.pointer(evt);
        const event = markerAt(px, py, evt.pointerType === 'touch');
        dayPicker.select((event && idxOf.get(event.date)) ?? indexAt(px));
        if (event) { hideHover(); showEvent?.(event); }
      })
      .on('pointermove', function (evt: PointerEvent) {
        if (cancelChartDrag || evt.pointerType === 'touch') return;   // 手指在圖上是縮放與拖動；點一下看交易日
        const [px, py] = d3.pointer(evt);
        const event = markerAt(px, py, false);
        const ri = (event && idxOf.get(event.date)) ?? indexAt(px), r = rows[ri], center = position(ri);
        if (ri === hoverSlot && event === hoverEvent) return;
        hoverSlot = ri;
        hoverEvent = event;
        this.style.cursor = event ? 'pointer' : 'crosshair';
        rule.attr('x1', center).attr('x2', center).attr('opacity', 1);
        tipDate.textContent = LB.dateW(r.t);
        tipFear.textContent = chartFearReading(r);
        tipPosts.textContent = chartPostReading(r);
        tipPosts.hidden = !tipPosts.textContent;
        tipClose.textContent = ixName + '收盤 ' + LB.num(r.price, 2);
        const eventText = event && event.signal !== 'dual' ? chartEventName(event, LB.ix) : r.f_dual === 1 ? '雙重確認達標' : '';
        tipEvent.textContent = eventText;
        tipEvent.hidden = !eventText;
        tip.hidden = false;
        const k = el.clientWidth / W;
        placeTipBeside(tip, center * k, center * k, el.clientWidth); tip.style.top = '8px';
      })
      .on('pointerleave', hideHover);
  });

  // 回測表、超額長條、極值距離
  const orderOf = (side: string | undefined): readonly BacktestSignal[] => (side === 'top' ? LB.TORDER : side === 'warn' ? LB.WORDER : LB.BORDER);
  // 回測表與事件表：860px 以下先只顯示重點欄位，寬螢幕一律顯示全部（規則在 layout.html）。
  // 整頁共用一個選擇：按任一張表的「顯示全部欄位」，同頁的表一起切換；切分段或重新整理後照舊（存在這個分頁的 sessionStorage）
  const COLUMNS_KEY = 'ptt-indicator:all-columns';
  let allColumns = (() => { try { return sessionStorage.getItem(COLUMNS_KEY) === '1'; } catch { return false; } })();
  const columnTables: { table: HTMLTableElement; button: HTMLButtonElement; wrap: HTMLElement }[] = [];
  const applyColumns = () => columnTables.forEach(({ table, button, wrap }) => {
    table.classList.toggle('lb-compact', !allColumns);
    button.textContent = allColumns ? '只看重點欄位' : '顯示全部欄位';
    button.setAttribute('aria-expanded', String(allColumns));
    if (!allColumns) wrap.scrollLeft = 0;
  });
  document.querySelectorAll<HTMLTableElement>('table[data-compact]').forEach((table) => {
    const wrap = table.closest<HTMLElement>('.lb-tablewrap');
    if (!wrap) return;
    const overview = table.hasAttribute('data-backtest-summary') || table.id === 'lb-ev-table';
    const button = document.createElement('button'); button.type = 'button'; button.className = 'lb-btn lb-colbtn';
    wrap.id = (table.id || table.closest('section')?.id || 'lb-table') + '-columns';
    button.setAttribute('aria-controls', wrap.id);
    wrap.setAttribute('role', 'region');
    wrap.setAttribute('aria-label', table.getAttribute('aria-label') ?? '回測表');
    button.addEventListener('click', () => {
      allColumns = !allColumns;
      try { sessionStorage.setItem(COLUMNS_KEY, allColumns ? '1' : '0'); } catch { /* 無法儲存時只在這一頁有效 */ }
      applyColumns();
    });
    const controls = overview ? table.closest('section')?.querySelector('[data-backtest-controls]') : null;
    if (controls) controls.append(button);
    else wrap.before(button);

    const scrollHint = document.createElement('p');
    scrollHint.className = 'lb-cap';
    scrollHint.id = wrap.id + '-hint';
    scrollHint.textContent = '左右捲動可看更多欄位。';
    scrollHint.hidden = true;
    wrap.before(scrollHint);
    const syncOverflow = () => {
      const overflow = wrap.scrollWidth > wrap.clientWidth;
      scrollHint.hidden = !overflow;
      wrap.tabIndex = overflow ? 0 : -1;
      if (overflow) wrap.setAttribute('aria-describedby', scrollHint.id);
      else wrap.removeAttribute('aria-describedby');
    };
    if (typeof ResizeObserver === 'function') {
      // 欄位、資料或分段顯示狀態改變時，表格寬度也可能跟著變。
      const observer = new ResizeObserver(syncOverflow);
      observer.observe(wrap);
      observer.observe(table);
    } else syncOverflow();
    columnTables.push({ table, button, wrap });
  });
  applyColumns();
  // 不要拆開的片段：門檻「≥ 26.78」、名稱最後的括號「（對照）」
  const nobr = (text: string) => { const span = document.createElement('span'); span.className = 'lb-nobr'; span.textContent = text; return span; };
  // 空格留在外面，才能在「≥」前面換行；「≥3%」與「（對照）」各自不拆開，兩者之間可以換行
  const keepTail = (raw: string): (string | Node)[] => {
    const text = raw.replace(/(\d) 日/g, '$1\u00a0日');   // 「5 日」不拆開
    const m = /^(.+?\s*)((?:≥\s*[\d.]+%?)?(?:（[^）]+）)?)$/.exec(text);
    if (!m || !m[2]) return [text];
    return [m[1], ...(m[2].match(/≥\s*[\d.]+%?|（[^）]+）/g) ?? [m[2]]).map(nobr)];
  };
  const writeCells = (tr: HTMLTableRowElement, headers: ArrayLike<HTMLTableCellElement>, fields: Cell[]) => fields.forEach(([text, value, note], i) => {
    const cell = tr.insertCell();
    if (i === 0 && text) cell.append(...keepTail(text));
    else cell.textContent = text ?? '';
    if (value != null) cell.className = LB.cls(value);
    if (headers[i].classList.contains('lb-minor')) cell.classList.add('lb-minor');
    if (headers[i].classList.contains('lb-hl')) cell.classList.add('lb-hl');
    if (note) {
      const detail = document.createElement('small'); detail.className = 'lb-cell-note'; detail.textContent = note;
      cell.append(detail);
    }
  });
  const addSummaryDetails = (row: HTMLTableRowElement, headers: HTMLCollectionOf<HTMLTableCellElement>, fields: Cell[]) => {
    const first = row.cells[0], name = fields[0][0] ?? '';
    const label = document.createElement('span'); label.className = 'lb-summary-name';
    const note = first.querySelector('.lb-cell-note');
    label.append(...[...first.childNodes].filter((node) => node !== note));
    const topic = label.querySelector('a');
    const button = document.createElement('button'); button.type = 'button'; button.className = 'lb-summary-toggle';
    const buttonText = document.createElement('span'); buttonText.append(...keepTail(name));   // 包一層：按鈕是 flex，名稱整段一起換行
    button.append(buttonText);
    button.setAttribute('aria-label', '查看' + name + '的完整回測');
    button.setAttribute('aria-expanded', 'false');
    first.prepend(label, button);

    const detail = document.createElement('tr'); detail.className = 'lb-summary-row-detail'; detail.hidden = true;
    detail.id = row.closest('section')?.id + '-detail-' + row.dataset.key?.split(',')[0];
    const cell = detail.insertCell();
    const columns = [...headers];
    cell.colSpan = columns.filter((column) => !column.classList.contains('lb-minor')).length;
    row.after(detail);
    button.setAttribute('aria-controls', detail.id);
    button.onclick = () => {
      if (!detail.hidden) {
        detail.hidden = true;
        button.setAttribute('aria-expanded', 'false');
        return;
      }
      const previous = row.parentElement?.querySelector<HTMLTableRowElement>('.lb-summary-row-detail:not([hidden])');
      if (previous) {
        previous.hidden = true;
        previous.previousElementSibling?.querySelector('.lb-summary-toggle')?.setAttribute('aria-expanded', 'false');
      }
      if (!cell.hasChildNodes()) {
        const readings = document.createElement('dl');
        fields.slice(1).forEach(([text, value, detailNote], i) => {
          const header = columns[i + 1];
          const item = document.createElement('div'), term = document.createElement('dt'), data = document.createElement('dd');
          term.textContent = header.textContent?.trim() ?? '';
          data.textContent = text ?? '';
          if (value != null) data.className = LB.cls(value);
          const annotation = header.dataset.field === 'excess20' ? '比配對日多或少的百分點' : i > 0 ? detailNote : '';
          item.append(term, data);
          if (annotation) {
            const help = document.createElement('small'); help.textContent = annotation; data.append(help);
          }
          readings.append(item);
        });
        cell.append(readings);
        if (topic) {
          const link = topic.cloneNode(true) as HTMLAnchorElement;
          link.textContent = '查看雙重確認的達標條件';
          cell.append(link);
        }
      }
      detail.hidden = false;
      button.setAttribute('aria-expanded', 'true');
    };
  };
  const sampleNote = (n: MaybeNumber) => n == null ? '' : n + ' 筆';
  // 比例的分母不到 10 筆時寫成次數（4/4 次），不寫 100%：4 筆裡 4 筆的百分比看起來比實際可靠（2026/12/5 評審後）
  const share = (pct: MaybeNumber, n: MaybeNumber) => pct == null ? '—' : n != null && n > 0 && n < FEW ? Math.round(pct * n / 100) + '/' + n + ' 次' : LB.pct0(pct);
  // p 值由 4000 次隨機抽樣估計，資料存到小數 3 位：不到 0.0005 會存成 0，顯示「<0.001」，不寫成「0.000」
  const pValue = (p: MaybeNumber) => p == null ? '—' : p < 0.0005 ? '<0.001' : p.toFixed(3);
  // 樣本只算已滿 20 個交易日的事件；最近亮燈、還沒滿的也列在事件明細。筆數不同時連結寫「看全部 5 筆」，
  // 免得 4 筆旁邊出現 5 筆看不懂；相同時只寫「看事件」，不重複數字（手機上這欄也不會變寬、擠到訊號名稱）
  const moreEvents = (r: SummaryRow) => r.n20 != null && r.n > r.n20;
  const backtestSampleCell = (r: SummaryRow): Cell => [sampleNote(r.n20) || '—', null,
    r.n ? (moreEvents(r) ? '看全部 ' + r.n + ' 筆' : '看事件') : '無事件'];
  // 各訊號的資料起點不同（PTT 2019/3、違約 2020/2、溫度 2021/3…），寫在訊號名稱下，筆數才不會被拿來直接比
  const sinceNote = (r: SummaryRow) => { const d = LB.parse(r.since); return d.getUTCFullYear() + '/' + (d.getUTCMonth() + 1) + ' 起'; };
  const linkTotalEvents = (cell: HTMLTableCellElement, row: SummaryRow) => {
    cell.classList.add('lb-backtest-sample');
    const note = cell.querySelector('small');
    if (!note || !row.n) return;
    const link = document.createElement('a');
    const { signal, index, name } = row;
    link.textContent = note.textContent;
    link.setAttribute('aria-label', '看' + name + '的' + (moreEvents(row) ? '全部 ' : '') + row.n + ' 筆事件');
    link.href = sectionUrl('lb-events', { signal, event: null, index }).href;
    link.addEventListener('click', (event) => {
      if (nativeClick(event)) return;
      event.preventDefault();
      goEvents(signal, null, index);
    });
    note.replaceChildren(link);
  };
  dash.draw('sum-body', (element) => {
    const el = requireElement(element, HTMLTableSectionElement);
    const s = dash.data('summary'); el.replaceChildren();
    if (s.status !== 'ok') { if (s.status === 'error') { const td = el.insertRow().insertCell(); td.colSpan = 14; td.className = 'lb-err'; td.textContent = '回測結果載入失敗。'; } return; }
    const headers = requireElement(el.closest('table')?.tHead, HTMLTableSectionElement).rows[1].cells;
    orderOf(el.dataset.side).forEach((k) => {
      const r = s.data.find((x) => x.signal === k && x.index === LB.ix); if (!r) return;
      const tr = el.insertRow(); tr.dataset.key = k + ',' + LB.ix; if (k.includes('combo')) tr.className = 'lb-row--combo';
      const fields: Cell[] = [[r.name, null, sinceNote(r)], backtestSampleCell(r), [r.entry], [LB.pct(r.ret5), r.ret5, sampleNote(r.n5)], [LB.pct(r.ret20), r.ret20], [LB.pct(r.ret60), r.ret60, sampleNote(r.n60)],
        [excessPoints(r.excess5), r.excess5], [excessPoints(r.excess20), r.excess20], [share(r.beat20, r.beat20_n)], [pValue(r.p20)], [excessPoints(r.excess_dd20), r.excess_dd20, deepNote(r)],
        [excessPoints(r.excess60), r.excess60], [share(r.beat60, r.beat60_n)], [pValue(r.p60)]];
      writeCells(tr, headers, fields);
      linkTotalEvents(tr.cells[1], r);
      addSummaryDetails(tr, headers, fields);
    });
  });

  dash.draw('excess-bars', (el) => {
    const d3 = charts();
    const s = dash.data('summary');
    if (s.status === 'loading') { el.replaceChildren(); el.textContent = '—'; return; }
    LB.done(el); el.replaceChildren();
    if (s.status !== 'ok') { const p = document.createElement('p'); p.className = 'lb-err'; p.textContent = '回測結果載入失敗。'; el.append(p); return; }
    const rows = orderOf(el.dataset.side).map((k) => s.data.find((r) => r.signal === k && r.index === LB.ix)).filter(present);
    if (!rows.length) return;
    const W = Math.max(280, el.clientWidth), bandH = W < 560 ? 40 : 44, H = rows.length * bandH + 28;
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', '各訊號的 5 日、20 日與 60 日超額報酬，單位為百分點；名稱下是 20 日樣本筆數與資料起點，樣本不到 10 筆的只畫外框');
    const lab = svg.append('g').selectAll<SVGTextElement, unknown>('text').data(rows).join('text').text((r) => LB.SHORT[r.signal]);
    // 名稱下寫筆數與資料起點（同表格）：最長的幾條常是樣本最少、只涵蓋近幾年的訊號
    const sub = svg.append('g').selectAll<SVGTextElement, unknown>('text').data(rows).join('text').text((r) => (r.n20 ?? 0) + ' 筆・' + sinceNote(r))
      .style('font-size', '11px').style('fill', 'var(--ink-3)');
    const m = { l: Math.ceil(Math.max(...lab.nodes().concat(sub.nodes()).map((n) => n.getComputedTextLength()))) + 12, r: 56 };
    const lim = Math.max(1, d3.max(rows.flatMap((r) => [r.excess5, r.excess20, r.excess60]).filter(present), Math.abs) ?? 0);
    const x = d3.scaleLinear().domain([-lim, lim]).range([m.l + 44, W - m.r]).nice();
    const yb = d3.scaleBand().domain(rows.map((r) => r.signal)).range([6, H - 22]).padding(0.2);
    sub.attr('x', m.l - 8).attr('y', (r) => (yb(r.signal) ?? 0) + yb.bandwidth() / 2 + 12).attr('text-anchor', 'end');
    lab.attr('x', m.l - 8).attr('y', (r) => (yb(r.signal) ?? 0) + yb.bandwidth() / 2 - 2).attr('text-anchor', 'end')
      .style('fill', (r) => (r.signal.includes('combo') || r.signal === 'dual' ? 'var(--ink)' : 'var(--ink-3)')).style('font-weight', (r) => (r.signal.includes('combo') ? 700 : 400));
    svg.append('g').attr('class', 'lb-grid').selectAll('line').data(x.ticks(5)).join('line').attr('x1', x).attr('x2', x).attr('y1', 4).attr('y2', H - 22);
    svg.append('g').attr('class', 'lb-axis').attr('transform', `translate(0,${H - 22})`).call(d3.axisBottom(x).ticks(5).tickSizeOuter(0));
    svg.append('line').attr('x1', x(0)).attr('x2', x(0)).attr('y1', 4).attr('y2', H - 22).style('stroke', 'var(--ink-3)');
    const h2 = yb.bandwidth() / 3;
    ([['excess5', 0, 0.3], ['excess20', 1, 0.6], ['excess60', 2, 1]] as const).forEach(([f, j, op]) => {
      const g = svg.append('g'), rr = rows.flatMap((r) => { const value = r[f]; return value == null ? [] : [{ signal: r.signal, value, few: (r.n20 ?? 0) < FEW }]; });
      const tone = (r: { value: number }) => (r.value >= 0 ? 'var(--up)' : 'var(--down)');
      g.selectAll('rect').data(rr).join('rect').attr('x', (r) => Math.min(x(0), x(r.value))).attr('width', (r) => Math.abs(x(r.value) - x(0)))
        .attr('y', (r) => (yb(r.signal) ?? 0) + j * h2 + (r.few ? 0.5 : 0)).attr('height', (r) => h2 - (r.few ? 2 : 1))
        .style('fill', (r) => (r.few ? 'none' : tone(r))).style('stroke', (r) => (r.few ? tone(r) : 'none')).style('stroke-width', 1).attr('opacity', op);
      g.selectAll<SVGTextElement, unknown>('text').data(rr).join('text').attr('x', (r) => (r.value >= 0 ? x(r.value) + 4 : x(r.value) - 4)).attr('text-anchor', (r) => (r.value >= 0 ? 'start' : 'end'))
        .attr('y', (r) => (yb(r.signal) ?? 0) + j * h2 + h2 / 2 + 3.5).style('font-size', '11px').text((r) => (W < 560 && f !== 'excess20' ? '' : excessPoints(r.value)));
    });
  });

  dash.draw('timing', (el) => {
    const d3 = charts();
    const e = dash.data('events');
    if (e.status === 'loading') { el.replaceChildren(); el.textContent = '—'; return; }
    LB.done(el); el.replaceChildren();
    if (e.status !== 'ok') { const p = document.createElement('p'); p.className = 'lb-err'; p.textContent = '事件資料載入失敗。'; el.append(p); return; }
    const side = el.dataset.side, sigs = orderOf(side), f = LB.ix === 'TAIEX' ? 'tw_ext' : 'tp_ext';
    const pts = e.data.flatMap((r) => {
      if (r.signal === 'drop' || r.signal === 'nsf' || r.signal === 'nsf_exit' || r.signal === 'ref' || r.signal === 'early' || !sigs.includes(r.signal)) return [];   // 參考事件不算進回測
      const offset = r[f];
      return offset == null ? [] : [{ ...r, offset }];
    });
    const W = Math.max(280, el.clientWidth), H = sigs.length * 28 + 32;
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img')
      .attr('aria-label', side === 'top' ? '每次過熱訊號亮燈與前後 20 個交易日最高點的距離' : side === 'warn' ? '每次偏空警示亮燈與前後 20 個交易日最低點的距離' : '每次落底訊號亮燈與前後 20 個交易日最低點的距離');
    const lab = svg.append('g').selectAll<SVGTextElement, unknown>('text').data(sigs).join('text').text((k) => LB.SHORT[k]);
    const m = { l: Math.ceil(Math.max(...lab.nodes().map((n) => n.getComputedTextLength()))) + 12, r: 12 };
    const x = d3.scaleLinear().domain([-20, 20]).range([m.l, W - m.r]);
    const yb = d3.scaleBand().domain(sigs).range([6, H - 26]).padding(0.2);
    lab.attr('x', m.l - 8).attr('y', (k) => (yb(k) ?? 0) + yb.bandwidth() / 2 + 4).attr('text-anchor', 'end')
      .style('fill', (k) => (k.includes('combo') || k === 'dual' ? 'var(--ink)' : 'var(--ink-3)')).style('font-weight', (k) => (k.includes('combo') ? 700 : 400));
    svg.append('g').attr('class', 'lb-grid').selectAll('line').data([-20, -10, 10, 20]).join('line').attr('x1', x).attr('x2', x).attr('y1', 4).attr('y2', H - 26);
    svg.append('rect').attr('x', x(-5)).attr('width', x(5) - x(-5)).attr('y', 4).attr('height', H - 30).style('fill', 'var(--panel-2)');
    svg.append('line').attr('x1', x(0)).attr('x2', x(0)).attr('y1', 4).attr('y2', H - 26).style('stroke', 'var(--ink-3)');
    svg.append('g').attr('class', 'lb-axis').attr('transform', `translate(0,${H - 26})`)
      .call(d3.axisBottom(x).tickValues([-20, -10, -5, 0, 5, 10, 20]).tickFormat((v) => (+v > 0 ? '+' + v : String(v))).tickSizeOuter(0));
    const jit = (r: BacktestEvent) => { let h = 0; for (const c of r.date) h = (h * 31 + c.charCodeAt(0)) % 997; return (h / 997 - 0.5) * yb.bandwidth() * 0.7; };
    const c = LB.FAMC[isOption(families, side) ? side : 'bottom'];
    const tip = document.createElement('div'); tip.className = 'lb-tip'; tip.hidden = true; el.append(tip);
    svg.append('g').selectAll('circle').data(pts).join('circle')
      .attr('cx', (r) => x(r.offset)).attr('cy', (r) => (yb(r.signal) ?? 0) + yb.bandwidth() / 2 + jit(r)).attr('r', 4)
      .style('fill', c).attr('fill-opacity', (r) => (r.signal.includes('combo') || side === 'warn' ? 0.95 : 0.5)).style('stroke', 'var(--color-bg)')
      .on('pointerenter', (evt: PointerEvent, r) => {
        tip.replaceChildren();
        const b = document.createElement('b'); b.textContent = LB.date(LB.parse(r.date)) + '　' + r.name; tip.append(b);
        const off = r.offset, w = side === 'top' ? '高點' : '低點';
        [off === 0 ? '亮燈當天就是' + w : off < 0 ? w + '在亮燈前 ' + (-off) + ' 個交易日' : w + '在亮燈後 ' + off + ' 個交易日',
          '之後 20 日報酬 ' + LB.pct(r[LB.ix === 'TAIEX' ? 'tw_ret20' : 'tp_ret20'])].forEach((t) => { const dv = document.createElement('div'); dv.textContent = t; tip.append(dv); });
        tip.hidden = false;
        const [px, py] = d3.pointer(evt, el);
        placeTipBeside(tip, px, x(r.offset) / W * el.clientWidth, el.clientWidth); tip.style.top = Math.max(0, py - 50) + 'px';
      })
      .on('pointerleave', () => { tip.hidden = true; });
    const s = dash.data('summary');
    if (s.status === 'ok') {
      const med = sigs.map((k) => s.data.find((r) => r.signal === k && r.index === LB.ix)).flatMap((r) => r?.ext_median == null ? [] : [{ signal: r.signal, offset: r.ext_median }]);
      svg.append('g').selectAll('line').data(med).join('line').attr('x1', (r) => x(r.offset)).attr('x2', (r) => x(r.offset))
        .attr('y1', (r) => (yb(r.signal) ?? 0) + 2).attr('y2', (r) => (yb(r.signal) ?? 0) + yb.bandwidth() - 2).style('stroke', 'var(--ink)').attr('stroke-width', 2.5);
    }
  });

  dash.draw('timing-body', (element) => {
    const el = requireElement(element, HTMLTableSectionElement);
    const s = dash.data('summary'); el.replaceChildren();
    if (s.status !== 'ok') return;
    const headers = requireElement(el.closest('table')?.tHead, HTMLTableSectionElement).rows[0].cells;
    orderOf(el.dataset.side).forEach((k) => {
      const r = s.data.find((x) => x.signal === k && x.index === LB.ix); if (!r) return;
      const tr = el.insertRow(); tr.dataset.key = k + ',' + LB.ix; if (k.includes('combo')) tr.className = 'lb-row--combo';
      writeCells(tr, headers, [[r.name], [r.ext_median == null ? '—' : (r.ext_median > 0 ? '+' : '') + r.ext_median], [LB.within5(r)], [share(r.ext_after, r.ext_n)],
        [LB.pct(r.further_mean), r.further_mean, sampleNote(r.further_n)], [share(r.further_big, r.further_n)], [LB.pct(r.off_ext), r.off_ext]]);
    });
  });

  // 從首頁連到 #lb-nsf 時，上面的回測表與圖載入後會把這段往下推：表格畫好後把標題捲到畫面上方，
  // 版面再變動就再捲一次，直到使用者自己捲動或按鍵（同 revealLinkedSection），8 秒後停止
  let nsfArrival = location.hash === '#lb-nsf';
  const revealNsf = (heading: HTMLElement) => {
    if (!nsfArrival) return;
    nsfArrival = false;
    const arrival = new AbortController();
    for (const type of ['pointerdown', 'wheel', 'keydown']) {
      window.addEventListener(type, () => arrival.abort(), { once: true, passive: true, signal: arrival.signal });
    }
    const reveal = () => { if (!arrival.signal.aborted && location.hash === '#lb-nsf') heading.scrollIntoView(); };
    const observer = new ResizeObserver(reveal);
    observer.observe(heading.closest('section') ?? heading);
    const timeout = window.setTimeout(() => arrival.abort(), 8000);
    arrival.signal.addEventListener('abort', () => { observer.disconnect(); clearTimeout(timeout); }, { once: true });
    requestAnimationFrame(reveal);
  };
  // 回測頁落底訊號分段的「對照：國安基金進場與退場」（#lb-nsf）：每次一列，決議進場、退場之後的報酬，跟分段上方的指數選單走
  dash.draw('nsf-body', (element) => {
    const el = requireElement(element, HTMLTableSectionElement);
    const e = dash.data('events'); el.replaceChildren();
    const indexName = document.querySelector('[data-nsf-index]');
    if (indexName) indexName.textContent = LB.ix === 'TAIEX' ? '加權指數' : '櫃買指數';
    if (e.status !== 'ok') return;
    const headers = requireElement(el.closest('table')?.tHead, HTMLTableSectionElement).rows[0].cells;
    const tw = LB.ix === 'TAIEX';
    const ret = (r: FundEvent | undefined, h: 20 | 60) => {
      const value = r == null ? null : tw ? (h === 20 ? r.tw_ret20 : r.tw_ret60) : (h === 20 ? r.tp_ret20 : r.tp_ret60);
      return [LB.pct(value), value] as Cell;
    };
    const low = (r: FundEvent | undefined): Cell => {
      const value = r == null ? null : tw ? r.tw_further : r.tp_further;
      return [LB.pct(value), value];
    };
    const exits = new Map(e.data.flatMap((r) => r.signal === 'nsf_exit' ? [[r.n, r] as const] : []));
    for (const r of e.data) {
      if (r.signal !== 'nsf') continue;
      const out = exits.get(r.n), hold = tw ? r.tw_hold : r.tp_hold;
      const tr = el.insertRow(); tr.dataset.key = 'nsf,' + r.date;
      writeCells(tr, headers, [
        [displayDate(r.date), null, '第 ' + r.n + ' 次'], ret(r, 20), ret(r, 60), low(r),
        [out ? displayDate(out.date) : '還沒退場'], [String(r.held), null, out ? undefined : '至今'],
        [LB.pct(hold), hold, out ? undefined : '至今'], ret(out, 20), ret(out, 60), low(out),
      ]);
      // 手機只看重點欄位時收起「決議退場」欄（五欄在 375px 放不下），退場日改寫在執行期間漲跌底下
      if (out) {
        const exitNote = document.createElement('small'); exitNote.className = 'lb-cell-note lb-compact-only';
        exitNote.textContent = displayDate(out.date) + ' 退場';
        tr.cells[6].append(exitNote);
      }
    }
    const heading = document.getElementById('lb-nsf');
    if (heading) revealNsf(heading);
  });

  // 事件明細與 PTT 文章
  dash.draw('ev-body', (element) => {
    const el = requireElement(element, HTMLTableSectionElement);
    const e = dash.data('events'); el.replaceChildren();
    const head = requireElement(el.closest('table')?.tHead, HTMLTableSectionElement).rows[0];
    const locationNote = byId('lb-event-location', HTMLElement);
    locationNote.hidden = true;
    const countNote = byId('lb-event-count', HTMLElement);
    countNote.textContent = '';
    const empty = (message: string, className: string) => {
      const td = el.insertRow().insertCell();
      td.colSpan = head.cells.length; td.className = className; td.textContent = message;
    };
    if (e.status !== 'ok') {
      if (e.status === 'error') empty('事件資料載入失敗。', 'lb-err');
      return;
    }
    const rows = e.data.filter((r): r is BacktestEvent => r.signal === LB.evsig).reverse();
    // 2019/3 以前的參考事件（落底分數、過熱分數、備份網站的畢業文）：不算進回測，列在回測事件後面、底色畫成灰色，前面加一列說明
    const early = e.data.filter((r): r is EarlyEvent => r.signal === 'early' && r.of === LB.evsig).reverse();
    // 筆數對得上回測表的「看 n 筆事件」：參考事件另外算
    countNote.textContent = rows.length + ' 筆回測事件' + (early.length ? '，最後另列 ' + early.length + ' 筆 2019 年 3 月以前的參考事件（灰色字、標「未計入」，不算進回測）' : '') + '。';
    if (!rows.length && !early.length) { empty('這個訊號在回測期間沒有亮過燈。', 'lb-l'); return; }
    const selectedRow = rows.findIndex((r) => r.date === LB.eventDate);
    if (selectedRow > 0) rows.unshift(...rows.splice(selectedRow, 1));
    const market = LB.eventIndex === 'TPEx' ? 'tp' : 'tw';
    const marketName = market === 'tp' ? '櫃買指數' : '加權指數';
    const extreme = isOption(LB.TORDER, LB.evsig) ? '最高' : '最低';
    const columns = [...head.cells].map((th) => {
      const field = th.dataset.field;
      if (!isOption(eventColumnNames, field)) throw new Error('事件表格欄位無效：' + field);
      return { th, field };
    });
    const group = (field: EventField) => field.includes('_') ? Number(!field.startsWith(market + '_')) + 1 : 0;
    columns.sort((a, b) => group(a.field) - group(b.field));
    const prominent: EventField[] = ['date', `${market}_ret5`, `${market}_ret20`, `${market}_further`];
    columns.forEach(({ th, field }) => {
      th.classList.toggle('lb-minor', !prominent.includes(field));
      if (field.endsWith('_further')) th.replaceChildren((field.startsWith('tw') ? '加權' : '櫃買') + ' 20 日', document.createElement('wbr'), extreme + '收盤', document.createElement('wbr'), '報酬');
      if (field.endsWith('_ext')) th.replaceChildren('距' + (field.startsWith('tw') ? '加權' : '櫃買') + (extreme === '最低' ? '低點' : '高點'), document.createElement('wbr'), '（交易日）');
    });
    const headers = columns.map(({ th }) => th);
    head.append(...headers);
    let match: HTMLTableRowElement | null = null;
    const writeEvent = (r: BacktestEvent | EarlyEvent) => {
      const tr = el.insertRow(); tr.dataset.key = (r.signal === 'early' ? 'early-' + r.of : r.signal) + ',' + r.date;
      if (r.signal === 'early') tr.classList.add('lb-early');
      if (r.date === LB.eventDate) {
        tr.classList.add('lb-event-match'); tr.id = 'lb-event-match'; tr.tabIndex = -1;
        match = tr;
      }
      writeCells(tr, headers, columns.map(({ field }) => {
        if (field === 'date') return [displayDate(r.date)];
        if (field === 'value') return [r.value];
        const value = r[field];
        if (field.endsWith('_close')) return [value == null ? '—' : LB.num(value, 2)];
        if (field.endsWith('_ext')) return [value == null ? '—' : (value > 0 ? '+' : '') + value];
        return [LB.pct(value), value];
      }));
      const dateCell = tr.cells[0];
      // 參考事件不只靠顏色：日期旁寫「未計入」，螢幕閱讀器跳進表格也聽得到。不寫「參考」：首頁落底訊號旁的〔參考〕是另一個意思（有算進回測、效果不明顯）
      if (r.signal === 'early') {
        const tag = document.createElement('span'); tag.className = 'lb-ref'; tag.textContent = '未計入';
        dateCell.append(' ', tag);
      }
      const reading = document.createElement('small'); reading.className = 'lb-cell-note lb-event-value'; reading.textContent = r.value;
      dateCell.append(reading);
      if (r.signal !== 'early' && (r.pending20 || (r.trading_days_elapsed != null && r.trading_days_elapsed < 60))) {
        const timing = document.createElement('small'); timing.className = 'lb-cell-note lb-event-progress';
        if (!r.pending20) timing.classList.add('lb-minor');
        timing.textContent = r.trading_days_elapsed == null ? '尚未進場' : '進場後已過\u00a0' + r.trading_days_elapsed + '\u00a0日';
        dateCell.append(timing);
      }
      const evidence = eventEvidence(r);
      const sub = LB.evLines(r, !evidence).concat(r.lit ? ['亮燈：' + r.lit] : []);
      if (sub.length || evidence) {
        tr.classList.add('lb-has-sub');
        const sr = el.insertRow(); sr.className = 'lb-evsub' + (r.signal === 'early' ? ' lb-early' : ''); const sc = sr.insertCell(); sc.colSpan = columns.length;
        sub.forEach((t) => { const sp = document.createElement('span'); sp.textContent = t; sc.append(sp); });
        if (evidence) sc.append(evidence);
      }
      const links = document.createElement('div'); links.className = 'lb-event-links';
      const chartLink = document.createElement('a'); chartLink.className = 'lb-row-link'; chartLink.textContent = '回走勢看當天';
      chartLink.setAttribute('aria-label', '回走勢看 ' + displayDate(r.date));
      // 落底分數與各項落底訊號在價格線上不畫：打開燈號列，到了那天才看得到哪些燈亮著（參考事件的畢業文是灰色短條）
      const family = r.signal === 'early' ? r.of : r.signal;
      const stripped = isOption(LB.BORDER, family) && family !== 'dual' && family !== 'bigdrop' && !family.startsWith('thermo');
      chartLink.href = chartLinkUrl(sectionBase('lb-thermo'), { key: 'chart', day: r.date, market: LB.eventIndex,
        strip: stripped ? 'bottom' : null, range: null, articles: null, showPlot: true });
      links.append(chartLink);
      dateCell.append(links);
      if (r.signal === 'early') return;   // 參考事件的文章在備份網站（上面的原文連結），文章列表頁沒有
      const date = eventArticlePeriod(r.signal, r.date);
      if (date) {
        const postSignal = r.signal;
        const isPtt = isOption(postSignals, postSignal);
        const category = isPtt ? postSignal : 'creative';
        const params = { signal: r.signal, event: r.date, index: LB.eventIndex };
        const link = document.createElement('a'); link.className = 'lb-row-link'; link.textContent = isPtt ? '看文章' : '看 5 日文章';
        link.setAttribute('aria-label', link.textContent + '（' + displayDate(r.date) + '）');
        link.href = sectionUrl('lb-posts', { ...params, post: category, date }).href;
        links.append(link);
        const open = (evt: MouseEvent) => {
          const target = evt.target instanceof Element ? evt.target.closest('a') : null;
          if (nativeClick(evt) || (target && target !== link)) return;
          evt.preventDefault();
          goPosts(category, date, params);
        };
        if (isPtt) { tr.classList.add('lb-click'); tr.addEventListener('click', open); }
        else link.addEventListener('click', open);
      }
    };
    rows.forEach(writeEvent);
    if (early.length) {
      const note = el.insertRow(); note.className = 'lb-early-note';
      const cell = note.insertCell(); cell.colSpan = columns.length;
      cell.textContent = '以下 ' + early.length + ' 筆在 2019 年 3 月以前，' + EARLY_NOTE[early[0].of];
      early.forEach(writeEvent);
    }
    if (!LB.eventDate) return;
    locationNote.hidden = false;
    locationNote.textContent = match ? '已定位 ' + displayDate(LB.eventDate) + '・' + marketName : '這個訊號在 ' + displayDate(LB.eventDate) + ' 沒有回測事件。';
    if (match && pendingEventReveal && location.hash === '#lb-events') {
      const mode = pendingEventReveal, date = LB.eventDate;
      pendingEventReveal = null;
      requestAnimationFrame(() => {
        const row = document.getElementById('lb-event-match');
        if (!row || LB.eventDate !== date || location.hash !== '#lb-events') return;
        row.closest('section')?.scrollIntoView({ block: 'start' });
        if (mode === 'focus') row.focus({ preventScroll: true });
      });
    }
  });

  dash.draw('pevent', (element) => {
    const sel = requireElement(element, HTMLSelectElement);
    const p = dash.data('posts');
    const evs = p.status === 'ok' ? [...new Set(p.data.filter((r) => r.signal === LB.psig && validDate(r.event)).map((r) => r.event))].sort().reverse() : [];
    const opts = [new Option(LB.psig === 'creative' ? '最新交易日與待收盤' : '近 5 個交易日與待收盤', 'latest')];
    if (LB.psig !== 'hot_ptt' && ((p.status === 'ok' && p.windows?.['window-latest']) || LB.pevent === 'window-latest')) {
      opts.unshift(new Option('本次恐慌溫度的 5 日文章', 'window-latest'));
    }
    if (LB.pevent && LB.pevent !== 'latest' && LB.pevent !== 'window-latest' && !evs.includes(LB.pevent)) evs.unshift(LB.pevent);
    // 分兩組：目前的文章，以及過去每一次亮燈（26 筆以上時比較好找）
    const now = document.createElement('optgroup'); now.label = '目前'; now.append(...opts);
    const past = document.createElement('optgroup'); past.label = '過去的事件';
    past.append(...evs.map((d) => new Option(isPostWindow(d) ? displayDate(d.slice(7)) + ' 的 5 日文章' : displayDate(d) + ' 那次亮燈', d)));
    sel.replaceChildren(now, ...(evs.length ? [past] : []));
    if (!LB.pevent) LB.pevent = opts[0].value;
    sel.value = LB.pevent;
    sel.onchange = () => {
      LB.pevent = sel.value; dash.draw('post-body'); dash.draw('post-window'); dash.draw('post-origin');
      history.replaceState(null, '', sectionUrl('lb-posts', { post: LB.psig, date: LB.pevent }));
    };
  });

  dash.draw('post-origin', (el) => {
    el.hidden = true;
    el.replaceChildren();
    const query = new URLSearchParams(location.search);
    const signal = query.get('signal'), event = query.get('event'), index = query.get('index');
    if (!isOption(backtestSignals, signal) || !validDate(event) || !isOption(markets, index)) return;
    const period = eventArticlePeriod(signal, event);
    if (!period || LB.pevent !== period || (isOption(postSignals, signal) && LB.psig !== signal)) return;
    const link = document.createElement('a');
    link.href = sectionUrl('lb-events', { signal, event, index, post: null, date: null }).href;
    link.textContent = '回看 ' + displayDate(event) + ' 的回測事件';
    el.append(link, '（' + LB.SHORT[signal] + '・' + (index === 'TPEx' ? '櫃買指數' : '加權指數') + '）');
    el.hidden = false;
  });

  dash.draw('post-window', (el) => {
    const posts = dash.data('posts'), key = LB.pevent || 'latest';
    el.hidden = true;
    if (posts.status !== 'ok') return;
    const range = posts.windows?.[key];
    if (!range) return;
    el.hidden = false;
    const count = posts.data.filter((r) => r.signal === LB.psig && r.event === key).length;
    el.textContent = '已計入恐慌溫度 ' + count + ' 篇。台灣時間 ' + displayDate(range.start) +
      ' 09:00 至 ' + displayDate(range.end) + ' 09:00' + (range.end_estimated ? '（結束日暫以平日估計）' : '') + '。';
  });

  dash.draw('post-body', (el) => {
    const p = dash.data('posts'); el.replaceChildren();
    revealLinkedSection(el);
    if (p.status !== 'ok') return; // 載入錯誤與重試由區塊狀態顯示。
    const ev = LB.pevent || 'latest';
    const rows = p.data.filter((r) => r.signal === LB.psig && r.event === ev).sort((a, b) => b.posted.localeCompare(a.posted));
    if (!rows.length) {
      el.textContent = isPostWindow(ev) && !p.windows?.[ev] ? '這個回測區間沒有留存文章明細。' : '這段期間沒有符合的文章。';
      return;
    }
    if (ev !== 'latest') { el.append(articleList(rows, true)); return; }
    const pending = rows.filter((row) => row.pending);
    const counted = rows.filter((row) => !row.pending);
    const groups = pending.length ? [['等待收盤資料', pending], ['已計入', counted]] as const : [['已計入', counted]] as const;
    for (const [label, posts] of groups) {
      const heading = document.createElement('h3'); heading.textContent = label + '（' + posts.length + ' 篇）';
      el.append(heading);
      if (posts.length) el.append(articleList(posts, true));
    }
  });

  // 鄉民恐慌溫度
  const tRow = () => statusRow('thermo');

  dash.draw('thermo-val', (el) => { const r = tRow(); el.textContent = r ? r.value.toFixed(1) : '—'; });
  dash.draw('thermo-c5', (el) => { const r = tRow(); el.textContent = r ? String(r.c5) : '—'; });
  dash.draw('thermo-l5', (el) => { const r = tRow(); el.textContent = r ? String(r.l5) : '—'; });
  dash.draw('thermo-scale', (el) => {
    const r = tRow(); el.replaceChildren(); if (!r) return;
    const cur = [...T_LEVELS].reverse().find(([lv]) => r.value >= lv);
    T_LEVELS.forEach((lv) => {
      const li = document.createElement('li'), on = lv === cur; if (on) { li.className = 'is-now'; li.setAttribute('aria-current', 'true'); }
      // 目前等級用墨色的位置條標出，不用燈：燈號圖例的實心是「亮燈」，用燈會被讀成有訊號亮了
      const i = document.createElement('i'); i.className = 'lb-scale-bar'; i.setAttribute('aria-hidden', 'true');
      const b = document.createElement('b'); b.textContent = lv[1];
      const s = document.createElement('span'); s.textContent = lv[2];
      li.append(i, b, s); el.append(li);
    });
  });
  dash.draw('thermo-chip', (el) => {
    const r = tRow(); if (!r) { el.textContent = '—'; return; }
    const v = r.value;
    el.textContent = v >= 95 ? '極度恐慌（≥95）' : v >= 90 ? '恐慌（90–95）' : v >= 85 ? '偏恐慌（85–90）' : v >= 80 ? '留意（80–85）' : '平常（<80）';
    if (v >= 90) el.dataset.tone = 'bottom'; else delete el.dataset.tone;
  });
  dash.draw('thermo-asof', (el) => {
    const r = tRow(); if (!r) { el.textContent = '—'; return; }
    el.textContent = '上次 ≥95：' + LB.span(r.last_event, r.last_lit);   // 從衝上 95 那天（事件明細的日期）到最後一天
  });
  const LEVELS = [['dual', '雙重確認', null], ['thermo95', '≥95 極度恐慌', 95], ['thermo90', '≥90 恐慌', 90], ['thermo85', '≥85 偏恐慌', 85], ['thermo80', '≥80 留意', 80]] as const;
  const dRow = () => { const r = statusRow('dual'); return r?.signal === 'dual' ? r : null; };
  dash.draw('dual-pill', (el) => {
    const r = dRow();
    el.textContent = r ? dualStatus(r.value, r.asof) : '沒有資料';
    if (r?.value === 1) el.dataset.tone = 'bottom'; else delete el.dataset.tone;
  });
  dash.draw('dual-recent', (el) => { const r = dRow(); el.textContent = r?.value === 0 && r.lit5 === 1 ? '近 5 個交易日曾達標' : ''; });
  dash.draw('dual-lamp', (el) => { const r = dRow(); el.dataset.s = !r ? 'missing' : r.value === 1 ? 'on' : r.lit5 === 1 ? 'recent' : 'off'; });
  dash.draw('dual-l5', (el) => { const r = dRow(); el.textContent = r ? String(r.l5) : '—'; });
  dash.draw('dual-ch', (el) => { const r = dRow(); el.textContent = r?.creative_heat?.toFixed(1) ?? '—'; });
  dash.draw('dual-dd', (el) => { const r = dRow(); el.textContent = r && r.dd60 != null ? LB.pct(r.dd60) : '—'; });
  dash.draw('dual-last', (el) => { const r = dRow(); el.textContent = r ? '上次達標 ' + LB.span(r.last_event, r.last_lit) : '—'; });
  for (const condition of ['loss', 'creative', 'drawdown'] as const) {
    dash.draw('dual-check-' + condition, (el) => {
      const passed = dRow()?.checks?.[condition];
      el.textContent = passed == null ? '' : passed ? '達標' : '未達標';
    });
  }
  dash.draw('headline-backtest', (el) => {
    const signal = el.dataset.signal;
    const r = isOption(backtestSignals, signal) ? sumRow(signal, 'TAIEX') : null;
    if (!r) { el.textContent = '回測資料暫時無法顯示，可到回測頁查看。'; return; }
    const dual = r.signal === 'dual';
    const h = document.createElement('b'); h.textContent = dual ? '雙重確認' : '溫度達 95';
    // 溫度 ≥95 與雙重確認用同一種寫法：原始報酬後面一定接超額與跌深配對，2021 年以來多半是多頭，只看原始報酬會以為都很好
    el.replaceChildren(h, ' 2021 年 3 月以來共 ' + r.n + ' 次' + completeCount(r) + '加權指數 20 日平均報酬 ', colored(LB.pct(r.ret20), r.ret20), '，',
      ...versusPeers(r.excess20, beatShare(r.beat20, r.beat20_n)), ...versusDeep(r),
      // 「低點」是亮燈前後 20 個交易日內的最低收盤，不是整段跌勢的最低點：寫清楚範圍
      '。前後 20 個交易日的最低收盤，在亮燈前後 5 個交易日內的有 ', nobr(LB.within5(r) + '。'));
  });

  dash.draw('thermo-levels', (element) => {
    const el = requireElement(element, HTMLTableSectionElement);
    const s = dash.data('summary'); el.replaceChildren();
    if (s.status !== 'ok') { if (s.status === 'error') { const td = el.insertRow().insertCell(); td.colSpan = 11; td.className = 'lb-err'; td.textContent = '分級資料載入失敗。'; } return; }
    const t = tRow(), now = t ? t.value : null;
    const cur = now == null ? null : LEVELS.find(([, , lv]) => lv != null && now >= lv)?.[0];
    const dr = dRow(), headers = requireElement(el.closest('table')?.tHead, HTMLTableSectionElement).rows[0].cells;
    LEVELS.forEach(([k, label]) => {
      const r = s.data.find((x) => x.signal === k && x.index === LB.ix); if (!r) return;
      const now_ = k === 'dual' ? dr?.value === 1 : k === cur;
      const tr = el.insertRow(); tr.dataset.key = k + ',' + LB.ix; if (now_) tr.className = 'lb-now';
      const fields: Cell[] = [
        [label, null, k !== 'dual' && now_ ? '目前等級' : ''],
        backtestSampleCell(r), [LB.pct(r.ret20), r.ret20],
        [share(r.win20, r.n20)], [excessPoints(r.excess20), r.excess20],
        // 跌深配對的平均下面寫幾次贏過（同上一欄贏過配對的寫法），平均數才不會蓋掉輸的那幾次
        [share(r.beat20, r.beat20_n)], [excessPoints(r.excess_dd20), r.excess_dd20,
          [r.beat_dd20 == null ? '' : '贏過 ' + share(r.beat_dd20, r.beat_dd20_n), deepNote(r)].filter(Boolean).join('；')],
        [LB.within5(r)], [LB.pct(r.further_mean), r.further_mean, sampleNote(r.further_n)],
        [LB.pct(r.ret60), r.ret60, sampleNote(r.n60)], [excessPoints(r.excess60), r.excess60],   // 60 日的原始報酬旁邊一定要有超額，不然多頭期的數字看起來都很好
      ];
      writeCells(tr, headers, fields);
      linkTotalEvents(tr.cells[1], r);
      if (k === 'dual') {
        const link = document.createElement('a');
        link.href = sectionHref('lb-dual-conditions'); link.textContent = label;
        link.setAttribute('aria-label', label + '，查看達標條件');
        link.addEventListener('click', (event) => { if (!nativeClick(event) && dualDetails) dualDetails.open = true; });
        tr.cells[0].replaceChildren(link);
      }
      addSummaryDetails(tr, headers, fields);
    });
    // 每一列的上漲比例都跟贏過配對一樣時，讀者會以為是同一欄抄兩次：寫出兩者分開算、只是剛好相同（照當下的資料判斷，不寫死）
    const shown = LEVELS.map(([k]) => s.data.find((x) => x.signal === k && x.index === LB.ix)).filter((r): r is SummaryRow => !!r && r.win20 != null);
    const same = el.closest('section')?.querySelector<HTMLElement>('[data-levels-same]');
    if (same) same.hidden = !(shown.length > 1 && shown.every((r) => r.win20 === r.beat20));
  });

}
