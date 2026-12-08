import { dataNames, isOption, parsePayload } from './data.ts';
import type { DataName, DataStore, LoadState, Today } from './data.ts';
import { reloadReport } from './report-status.ts';

type Charts = typeof import('./charts.ts');
export type Card = typeof import('./card.ts');
declare global {
  interface Window {
    LBCharts?: Charts;
    LBCard?: Card;
  }
}
type Renderer = (element: HTMLElement, resized: boolean) => void;
type Binding = { el: HTMLElement; group: Group; sources: DataName[]; chart: boolean; name: string };
type Group = { active: boolean; charts: boolean; sources: Set<DataName>; bindings: Binding[]; status?: HTMLElement };

export interface Dashboard {
  today?: Today;
  data<K extends DataName>(name: K): LoadState<K>;
  draw(name: string, render?: Renderer): void;
  openSection?(id: string): void;
  reload?(name: DataName): Promise<void>;
  dataUrl?(file: string): string;
  loadCard?(): Promise<Card>;
}

function loadScript<T>(file: string, version: string | undefined, getValue: () => T | undefined): Promise<T> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      script.remove();
      reject(new Error('程式載入失敗：' + file));
    };
    script.onload = () => {
      const value = getValue();
      if (value) resolve(value);
      else fail();
    };
    script.onerror = fail;
    const url = new URL(file, import.meta.url);
    if (version) url.searchParams.set('v', version);
    script.src = url.href;
    document.head.append(script);
  });
}

// 網站分成幾頁，首頁以外都放在子資料夾：資料與首頁的網址都從這支程式的位置（assets/）算
const siteUrl = (path: string) => new URL('../' + path, import.meta.url).href;

export function createDashboard(today: Today) {
  const store: DataStore = {
    daily: { status: 'idle' },
    events: { status: 'idle' },
    summary: { status: 'idle' },
    status: { status: 'ok', data: today.status },
    posts: { status: 'idle' },
    post_days: { status: 'idle' },
    history: { status: 'idle' },
  };
  const renderers = new Map<string, Renderer>();
  const bindings: Binding[] = [];
  const groups = new Map<Element | null, Group>();
  const requests = new Map<DataName, Promise<void>>();
  const unavailableForPage = new Set<DataName>();
  let chartState: 'idle' | 'loading' | 'error' | 'ok' = 'idle';
  let d3: Charts | undefined;
  let cardRequest: Promise<Card> | undefined;

  const waiting = (n: DataName) => store[n].status === 'idle' || store[n].status === 'loading';
  const render = (binding: Binding, resized = false) => {
    if (!binding.group.active || (binding.chart && chartState !== 'ok')) return;
    if (binding.chart && !binding.el.getClientRects().length) return;   // 藏起來的回測分段量不到寬度，切過去時再畫
    if (binding.name !== 'reading-status' && binding.sources.some(waiting)) return;
    try { renderers.get(binding.name)?.(binding.el, resized); }
    catch (error) { console.error('draw ' + binding.name, error); }
  };
  const showGroupStatus = (group: Group) => {
    if (!group.status || !group.active) return;
    const loading = [...group.sources].some(waiting) || (group.charts && chartState === 'loading');
    const failed = [...group.sources].filter((n) => store[n].status === 'error');
    const chartFailed = group.charts && chartState === 'error';
    const needsReload = failed.some((name) => unavailableForPage.has(name));
    group.status.hidden = !loading && !failed.length && !chartFailed;
    group.status.classList.toggle('lb-err', !!failed.length || chartFailed);
    if (needsReload && group.status.querySelector('[data-reload-report]')) return;
    group.status.replaceChildren();
    if (loading && !needsReload) { group.status.textContent = '正在載入這個區段…'; return; }
    if (!failed.length && !chartFailed) return;
    const action = document.createElement('button');
    action.type = 'button';
    action.className = 'lb-btn';
    if (needsReload) {
      action.dataset.reloadReport = '';
      action.textContent = '重新載入本頁';
      action.addEventListener('click', () => reloadReport());
      group.status.append('這頁需要的資料可能已換版。', action);
      return;
    }
    group.status.textContent = chartFailed ? '圖表程式暫時無法載入。' : '這個區段有資料暫時無法載入。';
    action.textContent = '重試載入';
    action.addEventListener('click', () => {
      failed.forEach(load);
      if (chartFailed) loadCharts();
    });
    group.status.append(action);
  };
  const notify = (source: DataName | 'charts') => {
    bindings.filter((binding) => source === 'charts' ? binding.chart : binding.sources.includes(source)).forEach((binding) => render(binding));
    groups.forEach((group) => {
      if (source === 'charts' ? group.charts : group.sources.has(source)) showGroupStatus(group);
    });
  };
  const load = <K extends DataName>(name: K) => {
    const pending = requests.get(name);
    if (pending) return pending;
    const version = today.data_versions?.[name];
    const file = version ? `${name}.${version}.json` : `${name}.json`;
    const retry = store[name].status === 'error';
    unavailableForPage.delete(name);
    store[name] = { status: 'loading' };
    notify(name);
    const request = fetch(siteUrl('data/' + file), { cache: version && !retry ? 'default' : 'no-cache' })
      .then((response) => {
        if (version && response.status === 404) unavailableForPage.add(name);
        if (!response.ok) throw new Error(name + ' ' + response.status);
        return response.json() as Promise<unknown>;
      })
      .then((json) => { store[name] = parsePayload(name, json); })
      .catch((error) => { console.error(error); store[name] = { status: 'error' }; })
      .finally(() => { requests.delete(name); notify(name); });
    requests.set(name, request);
    return request;
  };
  const loadCharts = () => {
    if (chartState === 'loading' || chartState === 'ok') return;
    chartState = 'loading';
    notify('charts');
    void loadScript('charts.js', today.asset_versions?.charts, () => window.LBCharts)
      .then((module) => { d3 = module; chartState = 'ok'; })
      .catch((error) => { console.error(error); chartState = 'error'; })
      .finally(() => notify('charts'));
  };
  const activate = (root: Element | null) => {
    const group = groups.get(root);
    if (!group || group.active) return;
    group.active = true;
    group.sources.forEach((n) => { if (store[n].status === 'idle') void load(n); });
    if (group.charts && chartState === 'idle') loadCharts();
    group.bindings.forEach((binding) => render(binding));
    showGroupStatus(group);
  };
  const openSection = (id: string) => {
    const target = document.getElementById(id);
    if (target) activate(target.closest('section') || target);
  };
  const openAnchor = () => openSection(location.hash.slice(1));
  const dash: Dashboard = {
    today,
    data: (name) => store[name],
    draw(name, renderer) {
      if (renderer) renderers.set(name, renderer);
      bindings.filter((binding) => binding.name === name).forEach((binding) => render(binding));
    },
    openSection, reload: load,
    dataUrl: (file) => siteUrl('data/' + file),
    loadCard() {
      return cardRequest ??= loadScript('card-view.js', today.asset_versions?.card, () => window.LBCard).catch((error) => {
        cardRequest = undefined;
        throw error;
      });
    },
  };
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll<HTMLElement>('[data-draw]').forEach((el) => {
      const name = el.dataset.draw;
      if (!name) return;
      const section = el.closest('section');
      const root = el.closest('details') || (section?.id !== 'lb-today' ? section : null);
      let group = groups.get(root);
      if (!group) {
        group = { active: false, charts: false, sources: new Set(), bindings: [] };
        groups.set(root, group);
      }
      const sources = (el.dataset.source ?? '').split(' ').filter((key) => isOption(dataNames, key));
      const chart = el.classList.contains('lb-chart');
      const binding = { el, group, sources, chart, name };
      for (const source of sources) group.sources.add(source);
      group.charts ||= chart;
      group.bindings.push(binding);
      bindings.push(binding);
    });
    activate(null);
    const observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver((entries, io) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        io.unobserve(entry.target);
        activate(entry.target.closest('section') ?? entry.target);
      });
    }, { rootMargin: '96px 0px' }) : null;
    groups.forEach((group, root) => {
      if (!root) return;
      group.status = document.createElement('p');
      group.status.className = 'lb-cap lb-load-state';
      group.status.setAttribute('role', 'status');
      group.status.hidden = true;
      root.firstElementChild?.after(group.status);
      if (root instanceof HTMLDetailsElement) {
        root.addEventListener('toggle', () => { if (root.open) activate(root); });
        if (root.open) activate(root);
      } else if (observer) {
        const loadNear = group.bindings.find(({ el }) => el.hasAttribute('data-load-near'))?.el;
        observer.observe(loadNear ?? root);
        if (loadNear) {
          // 讀者可能先選指數或日期，此時不用等捲到圖表。
          const loadForControl = (event: Event) => {
            if (event.target instanceof Element && event.target.closest('select, input, button, summary')) {
              observer.unobserve(loadNear);
              activate(root);
            }
          };
          root.addEventListener('focusin', loadForControl);
          root.addEventListener('change', loadForControl);
        }
      } else activate(root);
    });
    openAnchor();
  }, { once: true });
  window.addEventListener('hashchange', openAnchor);
  let resizeTimer: number | undefined;
  let width = window.innerWidth;
  window.addEventListener('resize', () => {
    if (window.innerWidth === width) return;
    width = window.innerWidth;
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => bindings.filter((binding) => binding.chart).forEach((binding) => render(binding, true)), 200);
  });
  const charts = () => {
    if (!d3) throw new Error('圖表程式尚未載入');
    return d3;
  };
  return { dash, charts };
}
