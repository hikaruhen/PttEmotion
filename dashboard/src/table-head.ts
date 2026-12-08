// 長表格捲到表頭看不見時，在頁首（桌機還有回測分段列）下方放一份表頭，往下捲也看得到每一欄是什麼。
// 表格外層 .lb-tablewrap 可以左右捲，CSS 的 sticky 只會黏在外層裡面、黏不到畫面上，所以複製一份表頭：
// 固定在畫面上，上下捲動時不用跟著重畫，不會晃；左右捲動跟著表格，第一欄一樣固定在左邊。
// 複製的表頭只給眼睛看，螢幕閱讀器與鍵盤都略過（aria-hidden、inert）。
export function registerTableHeads(): void {
  const tables = [...document.querySelectorAll<HTMLTableElement>('.lb-tablewrap > table.lb-table')].filter((table) => table.tHead);
  if (!tables.length) return;
  const bar = document.createElement('div');
  bar.className = 'lb-headbar';
  bar.setAttribute('aria-hidden', 'true');
  bar.inert = true;
  bar.hidden = true;
  document.body.append(bar);
  const chrome = [...document.querySelectorAll<HTMLElement>('.lb-top, .lb-tabbar')];
  let source: HTMLTableElement | null = null;
  let shape = '';
  let frame = 0;

  // 欄寬照原本的表格量（最後一列表頭是各欄的名稱，第一列可能是跨欄的分組）。
  // 哪些欄、哪些字要顯示，照原本表頭算好的樣式抄過去，不必另外對每個表格寫 CSS
  const copy = (table: HTMLTableElement, head: HTMLTableSectionElement) => {
    const clone = head.cloneNode(true) as HTMLTableSectionElement;
    const from = [...head.querySelectorAll<HTMLElement>('*')];
    clone.querySelectorAll<HTMLElement>('*').forEach((el, i) => { el.style.display = getComputedStyle(from[i]).display; });
    const cells = [...head.rows[head.rows.length - 1].cells];
    [...clone.rows[clone.rows.length - 1].cells].forEach((cell, i) => {
      const width = cells[i].getBoundingClientRect().width + 'px';
      Object.assign(cell.style, { boxSizing: 'border-box', width, minWidth: width, maxWidth: width });
    });
    const copyTable = document.createElement('table');
    copyTable.className = table.className;
    if (table.hasAttribute('data-backtest-summary')) copyTable.setAttribute('data-backtest-summary', '');
    copyTable.style.width = table.getBoundingClientRect().width + 'px';
    copyTable.append(clone);
    bar.replaceChildren(copyTable);
  };

  const place = () => {
    frame = 0;
    let top = 0;
    for (const el of chrome) if (getComputedStyle(el).position === 'sticky') top = Math.max(top, el.getBoundingClientRect().bottom);
    for (const table of tables) {
      const head = table.tHead;
      if (!head || !table.offsetParent) continue;   // 回測頁沒顯示的分段
      const rect = table.getBoundingClientRect();
      const height = head.getBoundingClientRect().height;
      // 原本的表頭已經捲到頁首底下，表格還有一列以上留在畫面上
      if (rect.top >= top || rect.bottom <= top + height) continue;
      const wrap = table.parentElement as HTMLElement;
      const next = table.className + '|' + table.offsetWidth + '|' + head.textContent + '|' +
        [...head.rows[head.rows.length - 1].cells].map((cell) => cell.offsetWidth).join(',');
      if (table !== source || next !== shape) { copy(table, head); source = table; shape = next; }
      const box = wrap.getBoundingClientRect();
      bar.style.top = top + 'px';
      bar.style.left = box.left + 'px';
      bar.style.width = wrap.clientWidth + 'px';
      // 表格快捲完時，表頭跟著最後一列一起往上推，跟一般固定表頭一樣
      const push = Math.min(0, rect.bottom - top - height * 2);
      bar.style.transform = push ? 'translateY(' + push + 'px)' : '';
      bar.hidden = false;
      bar.scrollLeft = wrap.scrollLeft;
      return;
    }
    bar.hidden = true;
    source = null;
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(place); };
  // 用鍵盤移到表格裡的連結或按鈕時，瀏覽器只會讓它躲開頁首，可能剛好被這份表頭蓋住：往回捲到表頭下方
  document.addEventListener('focusin', (event) => {
    if (!(event.target instanceof Element) || !event.target.closest('.lb-tablewrap > table.lb-table tbody')) return;
    if (frame) { cancelAnimationFrame(frame); frame = 0; }
    place();
    if (bar.hidden) return;
    const covered = bar.getBoundingClientRect().bottom + 8 - event.target.getBoundingClientRect().top;
    if (covered > 0) window.scrollBy(0, -covered);
  });
  // capture 才收得到表格外層自己的左右捲動（scroll 事件不會往上傳）
  document.addEventListener('scroll', schedule, { capture: true, passive: true });
  window.addEventListener('resize', schedule);
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(schedule);
    tables.forEach((table) => observer.observe(table));
  }
  schedule();
}
