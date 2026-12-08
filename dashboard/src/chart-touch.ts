// 走勢圖的觸控手勢（手機、平板，以及瀏覽器的手機模式）：雙指縮放時段，時段比全部資料短時單指左右拖動。
// 點一下照舊是選交易日；上下滑交給瀏覽器捲動頁面（CSS 的 touch-action: pan-y）。電腦的滑鼠框選在 view.ts。
// 每次縮放都會整張圖重畫，所以手勢的狀態放在圖外面，掛在不會被換掉的圖表容器上。

// 目前畫出來的範圍、全部資料的頭尾，以及繪圖區在 SVG 座標裡的位置。採交易日索引的圖要傳入自己的 minSpan。
export type ChartWindow = { start: number; end: number; min: number; max: number; minSpan?: number; left: number; width: number; viewWidth: number };

const DAY = 24 * 60 * 60 * 1000;
const MIN_SPAN = 30 * DAY;   // 最多放大到約 1 個月（約 20 個交易日）
const SLOP = 6;              // 手指移動超過這麼多像素才算拖動，不然當成點一下

export function registerChartTouch(el: HTMLElement, current: () => ChartWindow | null, apply: (start: number, end: number) => void, done: () => void) {
  const points = new Map<number, number>();   // pointerId → clientX
  // 這組手指開始時的時段與位置；手指數量改變時重新記一次，縮放才不會跳
  let base: { start: number; end: number; xs: number[]; plot: (clientX: number) => number; view: ChartWindow } | null = null;
  let active = false;
  let frame = 0;
  let pending: [number, number] | null = null;

  const begin = () => {
    const view = current();
    if (!view || !points.size) { base = null; return; }
    const rect = el.getBoundingClientRect();
    const unit = view.viewWidth / Math.max(1, rect.width);
    base = { start: view.start, end: view.end, xs: [...points.values()], view,
      plot: (clientX) => ((clientX - rect.left) * unit - view.left) / view.width };
  };
  const schedule = (start: number, span: number, view: ChartWindow) => {
    const full = view.max - view.min;
    const width = Math.min(Math.max(span, view.minSpan ?? MIN_SPAN), full);
    const from = Math.min(Math.max(start, view.min), view.max - width);
    pending = [from, from + width];
    if (!frame) frame = requestAnimationFrame(() => {
      frame = 0;
      if (pending) apply(...pending);
      pending = null;
    });
  };
  // 開始縮放或拖動才鎖定手指：點一下不鎖，「點一下選交易日」才收得到
  const capture = () => {
    active = true;
    for (const id of points.keys()) {
      try { el.setPointerCapture(id); } catch { /* 手指已經離開 */ }
    }
  };

  el.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'touch') return;
    points.set(event.pointerId, event.clientX);
    if (active) capture();
    begin();
  });
  el.addEventListener('pointermove', (event) => {
    if (!points.has(event.pointerId)) return;
    points.set(event.pointerId, event.clientX);
    if (!base) return;
    const { start, end, xs, plot, view } = base;
    const span = end - start;
    const now = [...points.values()];
    if (now.length >= 2 && xs.length >= 2) {
      const before = Math.abs(xs[0] - xs[1]), after = Math.abs(now[0] - now[1]);
      if (!active && Math.abs(after - before) < SLOP) return;
      if (!active) capture();
      // 兩指中間那一天固定在兩指中間；兩指張開＝時段變短（放大）
      const mid0 = (xs[0] + xs[1]) / 2, mid = (now[0] + now[1]) / 2;
      const anchor = start + plot(mid0) * span;
      const width = before < 12 ? span : span * before / Math.max(after, 12);
      schedule(anchor - plot(mid) * width, width, view);
    } else if (now.length === 1 && xs.length === 1) {
      if (span >= view.max - view.min) return;   // 已經是全部資料，沒有地方可以拖
      const dx = now[0] - xs[0];
      if (!active && Math.abs(dx) < SLOP) return;
      if (!active) capture();
      schedule(start - (plot(now[0]) - plot(xs[0])) * span, span, view);
    }
  });
  const release = (event: PointerEvent) => {
    if (!points.delete(event.pointerId)) return;
    if (points.size) { begin(); return; }
    if (active) done();   // 剛縮放或拖完，不要再觸發「點一下選交易日」
    active = false;
    base = null;
  };
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);
}
