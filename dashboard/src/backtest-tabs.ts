// 回測頁：恐慌溫度、落底、過熱、偏空警示與事件明細一次只顯示一段。
// 網址的 # 決定顯示哪一段，所以舊連結（#lb-bottom、#lb-events、#lb-top-timing 等）照樣打開對的那一段。
// 連結或跳轉捲到某一段時，CSS 的 scroll-margin-top 讓分段列留在頁首下方，看得到目前是哪一段
export type BacktestTabs = { show(id: string): void };

export function registerBacktestTabs(onShow: () => void): BacktestTabs | null {
  const nav = document.querySelector<HTMLElement>('[data-backtest-tabs]');
  if (!nav) return null;
  const links = [...nav.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')];
  const panels = links.map((link) => document.getElementById(link.hash.slice(1))).filter((panel): panel is HTMLElement => panel != null);
  if (!panels.length) return null;
  let current: HTMLElement | null = null;
  const panelOf = (id: string) => {
    const target = id ? document.getElementById(id) : null;
    return target ? panels.find((panel) => panel.contains(target)) ?? null : null;
  };
  const show = (id: string) => {
    const panel = panelOf(id) ?? current ?? panels[0];
    if (panel === current) return;
    current = panel;
    for (const other of panels) other.hidden = other !== panel;
    for (const link of links) {
      if (link.hash === '#' + panel.id) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
    onShow();
  };
  nav.addEventListener('click', (event) => {
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href^="#"]') : null;
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (link.hash === location.hash) return;
    const url = new URL(location.href);
    url.hash = link.hash;
    history.pushState(null, '', url);   // 留下歷史紀錄：上一頁回到前一段
    show(link.hash.slice(1));
  });
  const follow = () => show(location.hash.slice(1));
  window.addEventListener('hashchange', follow);
  window.addEventListener('popstate', follow);
  follow();
  return { show };
}
