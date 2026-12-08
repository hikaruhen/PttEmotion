// 今日圖卡：網頁上的「分享今天」與連結預覽圖（og:image）共用這一份畫法。
// 圖卡一律用淺色，1200 × 630（連結預覽的標準比例）；scale 2 給分享用的高解析度版本。
import { dualDetail, dualDrop, dualLoss, dualName, dualStatus, FAM, plainLabel, temperatureLevels as LEVELS } from './signals.ts';
import type { DailyRow, Family, LampSignal, LampState, StatusRow, SummaryRow } from './data.ts';

// 右欄：雙重確認與三項條件，下面是落底訊號的參考燈號（分數回測不顯著，跟網頁一樣標「參考」並畫出近 5 日亮過幾項）。
// 過熱訊號（2026/11/27 起）、偏空警示（2026/12/1 起）回測效果不明顯，跟網頁首頁一樣不畫
const C = {
  ground: '#e8eaee', panel: '#ffffff', ink: '#1c1f24', ink2: '#464d58', ink3: '#5f6671', rule: '#d2d5db', rule2: '#e4e6eb',
  blue: '#2456ad', red: '#cc3328', amber: '#d99511', green: '#2c9152', yr: '#e0731f', off: '#8c929b',
  washBlue: '#e4ebf7', washRed: '#f9e5e2', washAmber: '#f8eed6', warn: '#9a5600',
};
const FAMC = { bottom: C.blue, top: C.red, warn: C.amber };
const FONT = '"Noto Sans TC", system-ui, -apple-system, "PingFang TC", "Microsoft JhengHei", sans-serif';
const ymd = (s: string | null | undefined) => (s ? s.replaceAll('-', '/') : '—');
const pct = (x: number | null | undefined) => (x == null ? '—' : (x > 0 ? '+' : '') + x.toFixed(2) + '%');

// 由 status（全部列）、最新一天的 daily 列、summary（全部列）整理出圖卡要畫的內容
export const model = (status: StatusRow[], dailyLast: DailyRow | null, summary: SummaryRow[]) => {
  const st = (k: StatusRow['signal']) => status.find((r) => r.signal === k) || null;
  const sm = (k: SummaryRow['signal']) => (summary || []).find((r) => r.signal === k && r.index === 'TAIEX') || null;
  const t = st('thermo'); if (!t) return null;
  const level = [...LEVELS].reverse().find(([lv]) => t.value >= lv) ?? LEVELS[0];
  // 同 view.ts 的 lampState：最新一天的數值還沒到（融資、違約晚上才更新，VIX 隔天早上）時，近 5 個交易日亮過的仍算進分數，畫成圈中有點
  const lamp = (sig: LampSignal): LampState => {
    const r = st(sig);
    if (!r || !dailyLast || r.threshold == null || r.asof > dailyLast.date) return 'missing';
    if (r.asof < dailyLast.date) return r.lit5 === 1 ? 'recent' : 'missing';
    if (dailyLast[`f_${sig}`] === 1) return 'on';
    return r.lit5 === 1 ? 'recent' : 'off';
  };
  const sc = st('score');
  const bottom = { name: '落底訊號', score: sc ? sc.value : 0, of: 7,
    lamps: FAM.bottom.map(([sig, label]) => ({ sig, label: plainLabel(label), s: lamp(sig) })) };
  const dualLamp = (d: StatusRow): LampState => d.value === 1 ? 'on' : d.lit5 === 1 ? 'recent' : 'off';
  const d = status.find((r) => r.signal === 'dual'), s95 = sm('thermo95');
  // 雙重確認的三項條件，門檻跟網頁「查看達標條件」一樣；沒有 checks 的舊資料不標達標與否
  const conditions = d ? [
    { label: '畢業／虧損文', value: '近 5 日 ' + d.l5 + ' 篇', need: '門檻 ' + dualLoss + ' 篇', ok: d.checks?.loss },
    { label: '創作文熱度', value: d.creative_heat.toFixed(1), need: '門檻 90', ok: d.checks?.creative },
    { label: '加權指數距高點', value: d.dd60.toFixed(2) + '%', need: '門檻 至少跌 ' + dualDrop + '%', ok: d.checks?.drawdown },
  ] : [];
  return {
    asof: ymd(t.asof), ptt: t.ptt_asof ? t.ptt_asof.slice(5).replace('-', '/') : null,
    thermo: t.value, level: level[1], levelRange: level[2], levelIdx: LEVELS.indexOf(level),
    t95: s95 ? {
      n: s95.n, n20: s95.n20,
      low: s95.ext_n ? s95.ext_within5_n + '/' + s95.ext_n + ' 次' : s95.ext_within5 == null ? '—' : Math.round(s95.ext_within5) + '%',
      ret: pct(s95.ret20), excess: s95.excess20 == null ? '—' : (s95.excess20 > 0 ? '+' : '') + s95.excess20.toFixed(2),
    } : null,
    dual: d ? {
      s: dualLamp(d),
      text: dualStatus(d.value, d.asof),
      recent: d.value === 0 && d.lit5 === 1,
      conditions,
    } : null,
    bottom,
  };
};

// 分享時附的文字
type CardModel = NonNullable<ReturnType<typeof model>>;

export const text = (m: CardModel) => '鄉民恐慌溫度 ' + m.thermo.toFixed(1) + '（' + m.level + '）'
  + (m.dual ? '・' + dualName + '（' + dualDetail + '）' + m.dual.text + (m.dual.recent ? '，近 5 個交易日曾達標' : '') : '') + '（收盤資料日 ' + m.asof + '）';

// 圖卡上出現的字（先載入字型的對應字集）
const glyphs = (m: CardModel) => ['台股落底訊號回測資料日鄉民恐慌溫度/100（）≥平常留意偏恐慌極度0123456789.+-–%<>',
  '2021 年 3 月起達 95 共次，其中已滿低點在亮燈前後 5 個交易日內。20 日平均報酬超額個百分點樣本少請保守看待最收盤的有',
  dualName + dualDetail + '日一二三四五六已未同時達標近5個交易日曾亮燈畢業文創作文達門檻加權距高點跌至少藍黃＝落底偏空虛線待沒有資料收盤還公布',
  'hikaruhen.github.io/PttEmotion歷史統計不代表未來，也不是投資建議', m ? m.bottom.name + m.bottom.lamps.map((l) => l.label).join('') : '',
  m?.dual ? m.dual.conditions.map((c) => c.label + c.value + c.need).join('') : '',
  '三項同時達標才亮燈。／虧損熱度篇未達標參考VIXP/C高低外資賣融資減違約'].join('');
// 網頁的字型設定檔是背景載入的（不擋第一個畫面）：按分享時可能還沒到，先等 Noto Sans TC 的字型宣告出現
const notoDeclared = () => {
  let found = false;
  document.fonts.forEach((face) => { if (face.family.replace(/["']/g, '') === 'Noto Sans TC') found = true; });
  return found;
};

export const fontsReady = async (m: CardModel) => {
  if (!document.fonts || !document.fonts.load) return;
  const deadline = Date.now() + 5000;
  while (!notoDeclared() && Date.now() < deadline) await new Promise((r) => setTimeout(r, 100));
  const t = glyphs(m);
  const load = Promise.all(['400', '500', '700', '900'].map((w) => document.fonts.load(w + ' 24px "Noto Sans TC"', t)));
  await Promise.race([load, new Promise((r) => setTimeout(r, Math.max(0, deadline - Date.now())))]);
};

const lampAt = (g: CanvasRenderingContext2D, x: number, y: number, r: number, fam: Family | null, s: LampState) => {
  const col = fam ? FAMC[fam] : C.off, lw = Math.max(1.5, r * 0.2);
  if (s === 'missing') {
    g.save(); g.setLineDash([3, 3]); g.lineWidth = lw; g.strokeStyle = C.ink3;
    g.beginPath(); g.arc(x, y, r - lw / 2, 0, Math.PI * 2); g.stroke(); g.restore();
    return;
  }
  const split = fam === 'warn' && s !== 'off';
  const fillSplit = (rr: number) => {
    g.save(); g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.clip();
    g.fillStyle = C.amber; g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
    g.fillStyle = C.blue; g.beginPath(); g.moveTo(x + rr, y - rr); g.lineTo(x + rr, y + rr); g.lineTo(x - rr, y + rr); g.closePath(); g.fill();
    g.restore();
  };
  const ring = () => {
    g.lineWidth = lw;
    if (split) {
      g.strokeStyle = C.amber; g.beginPath(); g.arc(x, y, r - lw / 2, Math.PI * 0.75, Math.PI * 1.75); g.stroke();
      g.strokeStyle = C.blue; g.beginPath(); g.arc(x, y, r - lw / 2, Math.PI * 1.75, Math.PI * 2.75); g.stroke();
    } else { g.strokeStyle = s === 'off' ? C.off : col; g.beginPath(); g.arc(x, y, r - lw / 2, 0, Math.PI * 2); g.stroke(); }
  };
  if (s === 'on') { if (split) fillSplit(r); else { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); } }
  else if (s === 'recent') { ring(); if (split) fillSplit(r * 0.45); else { g.fillStyle = col; g.beginPath(); g.arc(x, y, r * 0.45, 0, Math.PI * 2); g.fill(); } }
  else ring();
};
const chip = (g: CanvasRenderingContext2D, x: number, y: number, label: string, tone: Family | null, size: number) => {
  g.font = '700 ' + size + 'px ' + FONT;
  const w = g.measureText(label).width + size * 0.9, h = size * 1.6;
  const bg = tone && { bottom: C.washBlue, top: C.washRed, warn: C.washAmber }[tone], fg = tone && { bottom: C.blue, top: C.red, warn: C.warn }[tone];
  if (bg) { g.fillStyle = bg; rr(g, x, y - h / 2, w, h, 4); g.fill(); }
  else { g.strokeStyle = C.rule; g.lineWidth = 1.5; rr(g, x + 0.75, y - h / 2 + 0.75, w - 1.5, h - 1.5, 4); g.stroke(); }
  g.fillStyle = fg || C.ink3; g.textBaseline = 'middle'; g.fillText(label, x + size * 0.45, y + 1); g.textBaseline = 'alphabetic';
  return w;
};
const rr = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
const wrap = (g: CanvasRenderingContext2D, s: string, maxW: number) => {
  const out = []; let line = '';
  const hang = '，。、）」％：；！？%';   // 標點不放在行首
  for (const ch of s) {
    if (g.measureText(line + ch).width > maxW && line && !hang.includes(ch)) { out.push(line); line = ch.trim() ? ch : ''; } else line += ch;
  }
  if (line) out.push(line); return out;
};

const W = 1200, H = 630;
export const draw = (canvas: HTMLCanvasElement, m: CardModel, scale: number) => {
  const s = scale || 1; canvas.width = W * s; canvas.height = H * s;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('瀏覽器無法建立圖卡畫布');
  g.setTransform(s, 0, 0, s, 0, 0);
  g.fillStyle = C.panel; g.fillRect(0, 0, W, H);
  // 頁首
  g.fillStyle = C.ground; g.fillRect(0, 0, W, 72);
  g.fillStyle = C.rule; g.fillRect(0, 72, W, 1);
  [C.blue, null, C.green, C.yr, C.red].forEach((c, i) => {
    const x = 56 + i * 17, y = 36;
    if (c) { g.fillStyle = c; g.beginPath(); g.arc(x, y, 6.5, 0, Math.PI * 2); g.fill(); } else lampAt(g, x, y, 6.5, 'warn', 'on');
  });
  g.fillStyle = C.ink; g.font = '900 27px ' + FONT; g.fillText('台股落底訊號回測', 148, 46);
  g.textAlign = 'right'; g.fillStyle = C.ink3; g.font = '500 19px ' + FONT;
  g.fillText('收盤資料日 ' + m.asof + (m.ptt ? '・PTT 文章至 ' + m.ptt : ''), W - 48, 44); g.textAlign = 'left';

  // 左：鄉民恐慌溫度
  const L = 48, LW = 520;
  g.fillStyle = C.ink; g.font = '700 24px ' + FONT; g.fillText('鄉民恐慌溫度', L, 122);
  g.font = '900 150px ' + FONT; const num = m.thermo.toFixed(1); g.fillText(num, L - 4, 262);
  const nw = g.measureText(num).width;
  g.fillStyle = C.ink3; g.font = '500 28px ' + FONT; g.fillText('/ 100', L + nw + 8, 262);
  chip(g, L, 306, m.level + '（' + m.levelRange + '）', m.thermo >= 90 ? 'bottom' : null, 21);
  g.fillStyle = C.ink; g.fillRect(L, 346, LW, 2.5);
  const sw = LW / 5;
  LEVELS.forEach((lv, i) => {
    const x = L + i * sw, on = i === m.levelIdx;
    g.fillStyle = on ? C.ink : C.rule2; g.fillRect(x, 372, sw - 14, 6);   // 目前等級的位置條，同網頁（不用燈：實心燈是「亮燈」）
    g.fillStyle = on ? C.ink : C.ink2; g.font = (on ? '900 ' : '500 ') + '18px ' + FONT; g.fillText(lv[1], x, 412);
    g.fillStyle = C.ink3; g.font = '400 15px ' + FONT; g.fillText(lv[2], x, 434);
  });
  if (m.t95) {
    // 共幾次跟已滿 20 個交易日的次數不同時寫出來（同網頁的說法），後面的報酬就不用再各自標筆數
    const t95 = m.t95, done = t95.n20 != null && t95.n20 < t95.n ? '，其中 ' + t95.n20 + ' 次已滿 20 個交易日' : '';
    g.font = '400 18px ' + FONT; g.fillStyle = C.ink2;
    const cav = [
      '2021 年 3 月起達 95 共 ' + t95.n + ' 次' + done + '。',          // 分兩行：接在同一行會超過 LW，「次。」被擠成孤字
      '前後 20 日的最低收盤，在亮燈前後 5 日內的有 ' + t95.low + '。',   // 「低點」是前後 20 日內的最低收盤，不是整段跌勢的最低點（圖卡單獨流傳，要寫清楚）
      '20 日平均報酬 ' + t95.ret + '，超額 ' + t95.excess + ' 個百分點。',   // 同網頁：原始報酬旁邊一定附超額
      '樣本少，請保守看待。',
    ];
    cav.flatMap((line) => wrap(g, line, LW)).forEach((ln, i) => g.fillText(ln, L, 464 + i * 20));
  }

  // 右上：雙重確認與三項條件（同網頁的「查看達標條件」）
  const R = 628, RW = W - 48 - R;
  if (m.dual) {
    const top = 92;
    lampAt(g, R + 13, top + 24, 13, m.dual.s === 'off' ? null : 'bottom', m.dual.s);
    g.fillStyle = C.ink; g.font = '700 23px ' + FONT; g.fillText(dualName, R + 36, top + 32);
    const cx = R + 36 + g.measureText(dualName).width + 12;
    const cw = chip(g, cx, top + 24, m.dual.text, m.dual.s === 'on' ? 'bottom' : null, 17);
    g.font = '400 16px ' + FONT; g.fillStyle = C.ink2;
    if (m.dual.recent) g.fillText('近 5 個交易日曾達標', cx + cw + 12, top + 30);
    g.font = '400 17px ' + FONT; g.fillText(dualDetail + '三項同時達標才亮燈。', R, top + 68);
    m.dual.conditions.forEach((c, i) => {
      const y = top + 118 + i * 46;
      g.fillStyle = C.rule2; g.fillRect(R, y - 31, RW, 1.5);
      g.fillStyle = C.ink; g.font = '500 18px ' + FONT; g.fillText(c.label, R, y);
      g.font = '700 19px ' + FONT; g.fillText(c.value, R + 158, y);
      g.fillStyle = C.ink3; g.font = '400 16px ' + FONT; g.fillText(c.need, R + 300, y);
      if (c.ok == null) return;
      const label = c.ok ? '達標' : '未達標';
      g.font = '700 16px ' + FONT;
      chip(g, W - 48 - (g.measureText(label).width + 16 * 0.9), y - 6, label, c.ok ? 'bottom' : null, 16);
    });
  }

  // 右下：落底訊號（參考）
  const b = m.bottom, bt = 330;
  g.fillStyle = C.rule; g.fillRect(R, bt, RW, 1.5);
  g.fillStyle = C.ink; g.font = '700 23px ' + FONT; g.fillText(b.name, R, bt + 40);
  chip(g, R + g.measureText(b.name).width + 12, bt + 32, '參考', null, 17);
  g.textAlign = 'right';
  g.fillStyle = C.ink3; g.font = '500 21px ' + FONT; g.fillText('/ ' + b.of, W - 48, bt + 44);
  const ow = g.measureText('/ ' + b.of).width;
  g.fillStyle = C.ink2; g.font = '700 30px ' + FONT; g.fillText(String(b.score), W - 48 - ow - 6, bt + 46);
  g.textAlign = 'left';
  const slot = RW / b.lamps.length;
  b.lamps.forEach((l, i) => {
    const lx = R + slot * i + slot / 2;
    lampAt(g, lx, bt + 84, 15, l.s === 'off' ? null : 'bottom', l.s);
    g.textAlign = 'center'; g.fillStyle = l.s === 'off' ? C.ink3 : C.ink; g.font = (l.s === 'off' ? '400 ' : '700 ') + '15px ' + FONT;
    g.fillText(l.label, lx, bt + 122); g.textAlign = 'left';
  });

  // 頁尾：網址、燈號說明、免責
  g.fillStyle = C.rule; g.fillRect(48, 556, W - 96, 1);
  g.fillStyle = C.ink; g.font = '700 18px ' + FONT; g.fillText('hikaruhen.github.io/PttEmotion', 48, 594);
  let x = 400; g.font = '400 15px ' + FONT;
  ([['bottom', 'on', '藍＝落底'], ['bottom', 'recent', '近 5 日亮過'], [null, 'missing', '還沒公布']] as const).forEach(([fam, st, t]) => {
    lampAt(g, x + 7, 588, 7, fam, st); g.fillStyle = C.ink3; g.fillText(t, x + 19, 594); x += 19 + g.measureText(t).width + 16;
  });
  g.textAlign = 'right'; g.fillStyle = C.ink3; g.font = '400 15px ' + FONT;
  g.fillText('歷史統計不代表未來，也不是投資建議', W - 48, 594); g.textAlign = 'left';
};
