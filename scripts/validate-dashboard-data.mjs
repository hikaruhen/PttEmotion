import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { dataNames, parsePayload } from '../dashboard/src/data.ts';

try {
  let daily;
  let archive;
  let history;
  for (const name of dataNames) {
    const raw = await readFile(join(process.argv[2], name + '.json'), 'utf8');
    const parsed = parsePayload(name, JSON.parse(raw));
    if (name === 'daily') daily = parsed.data;
    if (name === 'post_days') archive = parsed;
    if (name === 'history') history = parsed;
  }

  const { trading_days: days, latest_window: latest, data: posts } = archive;
  const offset = days.indexOf(daily[0].date);
  if (offset < 4 || days.length !== offset + daily.length || daily.some((row, i) => row.date !== days[offset + i]) ||
      days.some((day, i) => i > 0 && day <= days[i - 1]) || latest.start !== days.at(-5) || latest.end <= days.at(-1)) {
    throw new Error('post_days: 交易日和文章區間與每日資料不符');
  }
  const calendar = new Set(days);
  const counts = new Map();
  const seen = new Set();
  for (const post of posts) {
    const day = post.event.slice(4);
    const unique = post.event + ',' + post.signal + ',' + post.url;
    if (!post.event.startsWith('day-') || !calendar.has(day) || !['creative', 'loss'].includes(post.signal) || post.pending || seen.has(unique)) {
      throw new Error('post_days: 逐日文章有重複或無法計入 ' + post.event);
    }
    seen.add(unique);
    const key = day + ',' + post.signal;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  // 2019/3 以前的日子：逐日畢業文是備份網站的（試算溫度用的那批），篇數要等於 l5_backup；之後只算正式資料。
  // 5 日跨過 2019/3/4 時兩邊不混在一起（同 view.ts 的 articleWindow）
  for (const [i, row] of daily.entries()) {
    const backup = row.date < '2019-03-01';
    const dates = days.slice(offset + i - 4, offset + i + 1).filter((day) => (day < '2019-03-01') === backup);
    for (const [signal, expected] of [['creative', row.c5], ['loss', backup ? row.l5_backup ?? 0 : row.l5]]) {
      const total = dates.reduce((n, day) => n + (counts.get(day + ',' + signal) ?? 0), 0);
      if (total !== expected) throw new Error(`post_days: ${row.date} 的 ${signal} 文章有 ${total} 篇，每日資料是 ${expected} 篇`);
    }
  }
  // history（PTT 趨勢頁的 2019/3 以前參考）：每天的畢業文 5 日篇數要等於那 5 個交易日計入的文章數，而且要在每日資料的 PTT 起點以前
  const historyDays = history.data.map((row) => row.date);
  const historyCalendar = new Set(historyDays);
  const historyCounts = new Map();
  for (const post of history.posts) {
    if (!historyCalendar.has(post.day)) throw new Error('history: 文章歸屬的交易日不在資料裡 ' + post.day);
    historyCounts.set(post.day, (historyCounts.get(post.day) ?? 0) + 1);
  }
  for (const [i, row] of history.data.entries()) {
    const total = historyDays.slice(Math.max(0, i - 4), i + 1).reduce((n, day) => n + (historyCounts.get(day) ?? 0), 0);
    if ((i > 0 && row.date <= historyDays[i - 1]) || total !== row.l5) {
      throw new Error(`history: ${row.date} 的畢業文有 ${total} 篇，資料是 ${row.l5} 篇（或日期沒有排好）`);
    }
  }
  if (historyDays.at(-1) >= '2019-03-01' || historyDays.at(-1) < daily[0].date) {
    throw new Error('history: 要接到每日資料，而且停在 2019/3 PTT 正式資料以前');
  }
  // 每日資料的 l5_backup（走勢圖燈號列的灰色畢業文）要跟 history 同一天的篇數一樣
  const historyL5 = new Map(history.data.map((row) => [row.date, row.l5]));
  for (const row of daily) {
    if ((row.l5_backup ?? 0) !== (historyL5.get(row.date) ?? 0)) {
      throw new Error(`daily: ${row.date} 的備份網站畢業文 ${row.l5_backup ?? 0} 篇，history 是 ${historyL5.get(row.date) ?? 0} 篇`);
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
