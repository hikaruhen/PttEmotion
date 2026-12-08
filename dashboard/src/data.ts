import * as v from 'valibot';

export const dataNames = ['daily', 'events', 'summary', 'status', 'posts', 'post_days', 'history'] as const;
export type DataName = typeof dataNames[number];

export const markets = ['TAIEX', 'TPEx'] as const;
export type Market = typeof markets[number];

export const families = ['bottom', 'top', 'warn'] as const;
export type Family = typeof families[number];

export const lampSignals = [
  'creative', 'loss', 'margin', 'default', 'foreign', 'pc_high', 'vix_high', 'bigdrop',
  'hot_ptt', 'turnover', 'margin_up', 'foreign_buy', 'stretch', 'pc_low', 'fut_long', 'vix_low',
  'fut_short', 'fut_ratio_short', 'fut_chg_short',
] as const;
export type LampSignal = typeof lampSignals[number];
export type LampState = 'on' | 'recent' | 'off' | 'missing';

export const backtestSignals = [
  ...lampSignals, 'dual', 'thermo80', 'thermo85', 'thermo90', 'thermo95',
  'combo3', 'combo4', 'combo5_3', 'gcombo3', 'gcombo4',
] as const;
export type BacktestSignal = typeof backtestSignals[number];
// 2019/3 以前只當參考的訊號（events.json 的 signal = "early"）
export const earlySignals = ['combo4', 'combo3', 'combo5_3', 'gcombo4', 'gcombo3', 'loss'] as const satisfies readonly BacktestSignal[];
export type EarlySignal = typeof earlySignals[number];

const standardStatusSignals = [...lampSignals, 'score', 'gscore', 'wscore'] as const;
export const statusSignals = [...standardStatusSignals, 'dual', 'thermo'] as const;
export type StatusSignal = typeof statusSignals[number];

export const postSignals = ['creative', 'loss', 'hot_ptt'] as const;
export type PostSignal = typeof postSignals[number];

export function isOption<const T extends string>(options: readonly T[], value: unknown): value is T {
  return options.some((option) => option === value);
}

export function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

const date = v.pipe(v.string(), v.check((value) => validDate(value), '日期須為有效的 YYYY-MM-DD'));
const number = v.pipe(v.number(), v.finite());
const count = v.pipe(number, v.integer(), v.minValue(0));
const binary = v.picklist([0, 1]);
const maybeNumber = v.nullable(number);
const optionalNumber = v.nullish(number);
const side = v.picklist(families);
const lampFields = Object.fromEntries(lampSignals.map((signal) => [`f_${signal}`, binary])) as
  Record<`f_${LampSignal}`, typeof binary>;

const indexCandle = v.optional(v.object({ open: number, high: number, low: number }));
const dailyRow = v.object({
  date, taiex: number, tpex: maybeNumber, score: count, gscore: count, wscore: count,
  taiex_candle: indexCandle, tpex_candle: indexCandle,
  fear: maybeNumber, c5: count, l5: count, f_dual: binary, cheat: maybeNumber, ...lampFields,
  fear_ref: optionalNumber,   // 試算溫度（2026/12/1 以前的舊算法）：只有 2015/1/5–2021/3/26 有，只畫在走勢圖；2020/3/19 以前創作文都是 0 篇，只反映畢業文（2019/3 以前用備份網站的篇數）
  l5_backup: v.optional(count),   // 2019/3 以前備份網站 pttweb.cc 的畢業文 5 日篇數（有文章的日子才有）：只當參考，燈號列畫灰色，不算進溫度與回測（只算進試算溫度）
});
export type DailyRow = v.InferOutput<typeof dailyRow>;

const eventFields = {
  date,
  value: v.optional(v.string()),
  tw_close: maybeNumber, tw_ret5: maybeNumber, tw_ret20: maybeNumber, tw_ret60: maybeNumber,
  tw_further: maybeNumber, tw_ext: maybeNumber,
  tp_close: maybeNumber, tp_ret5: maybeNumber, tp_ret20: maybeNumber, tp_ret60: maybeNumber,
  tp_further: maybeNumber, tp_ext: maybeNumber,
};
export type EventField = keyof typeof eventFields;
export const eventColumnNames = Object.keys(eventFields) as EventField[];

const article = { title: v.string(), url: v.string() };
const eventBase = {
  name: v.string(), side, date, tw_close: maybeNumber, tp_close: maybeNumber,
  note: v.optional(v.string()), themes: v.optional(v.string()),
  loss_titles: v.nullish(v.union([v.string(), v.array(v.string())])),
  creative_n5: v.optional(count), loss_sources: v.optional(v.array(v.object(article))),
};
const backtestEvent = v.object({
  ...eventBase, ...eventFields, signal: v.picklist(backtestSignals),
  value: v.string(), pending20: v.boolean(), trading_days_elapsed: v.optional(count), lit: v.string(),
});
const eventRow = v.variant('signal', [
  backtestEvent,
  // 大跌段：加權比 60 日高點跌 10% 以上起算、收盤回到高點九成以上才結束，start 是高點、end（＝date）是這段的最低點；
  // ongoing 是最新收盤仍比高點低 10% 以上；note 是人工說明，可能是空字串；tp_depth 是櫃買在同一段的漲跌
  v.object({
    ...eventBase, signal: v.literal('drop'), note: v.string(), start: date, end: date, depth: v.number(), tp_depth: maybeNumber, ongoing: v.boolean(),
    days: count, worst_date: date, worst: number, foreign: maybeNumber, margin: maybeNumber, fear_max: maybeNumber, fear_date: v.nullable(date),
    lit: v.optional(v.never()),
  }),
  // 國安基金決議進場（nsf）與決議退場（nsf_exit）的日子（依財政部新聞稿與公開報導整理）：只當對照，不是訊號、不進回測；
  // 報酬欄位跟其他事件一樣從隔天收盤算。held 是進場與退場決議相隔幾個交易日（還沒退場的算到最新交易日），
  // tw_hold／tp_hold 是執行期間的漲跌：進場決議隔天收盤到退場決議隔天收盤（還沒退場的到最新收盤）
  v.object({
    ...eventBase, ...eventFields, signal: v.literal('nsf'), n: count, note: v.string(), value: v.string(), pending20: v.boolean(),
    exit: v.nullable(date), held: count, tw_hold: maybeNumber, tp_hold: maybeNumber, lit: v.optional(v.never()),
  }),
  v.object({
    ...eventBase, ...eventFields, signal: v.literal('nsf_exit'), n: count, note: v.string(), value: v.string(), pending20: v.boolean(),
    entry: date, held: count, tw_hold: maybeNumber, tp_hold: maybeNumber, lit: v.optional(v.never()),
  }),
  // 試算溫度的亮燈（2015/1/5–2021/3/26，實際都在 2020/3/19 以後）：用 2026/12/1 以前的創作文熱度算法時會亮的燈，of 是那天亮的燈；只畫在走勢圖，不進回測，所以沒有報酬欄位
  v.object({
    ...eventBase, signal: v.literal('ref'), of: v.pipe(v.array(v.picklist(['dual', 'thermo95', 'thermo90'])), v.nonEmpty()), value: v.string(),
    lit: v.optional(v.never()),
  }),
  // 2019/3 以前（PTT 正式資料開始前）的參考事件，of 是原本的訊號：落底分數、過熱分數當時只有部分燈號有資料，畢業文取自 PTT 備份網站。
  // 報酬欄位跟回測事件一樣，但不算進回測（summary.json）；走勢圖的價格線上不畫（畢業文只在燈號列畫灰色短條），事件明細列在後面、畫成灰色、標「未計入」
  v.object({
    ...eventBase, ...eventFields, signal: v.literal('early'), of: v.picklist(earlySignals), value: v.string(), lit: v.string(),
  }),
]);
export type BacktestEvent = v.InferOutput<typeof backtestEvent>;
export type EventRow = v.InferOutput<typeof eventRow>;

const horizons = [1, 5, 20, 60] as const;
const metrics = ['ret', 'win', 'rand', 'p', 'excess', 'beat'] as const;
const sampleFields = Object.fromEntries(horizons.map((horizon) => [`n${horizon}`, count])) as
  Record<`n${typeof horizons[number]}`, typeof count>;
const metricFields = Object.fromEntries(metrics.flatMap((metric) =>
  horizons.map((horizon) => [`${metric}${horizon}`, optionalNumber]))) as
  Record<`${typeof metrics[number]}${typeof horizons[number]}`, typeof optionalNumber>;
const summaryRow = v.object({
  signal: v.picklist(backtestSignals), name: v.string(), side, index: v.picklist(markets),
  since: date,   // 這個訊號的事件從哪天起算（回測總表寫在訊號名稱下）
  entry: v.picklist(['當天收盤', '隔天收盤']), n: count, ...sampleFields, ...metricFields,
  excess_dd20: maybeNumber, beat_dd20: maybeNumber, dd_gap20: maybeNumber,   // 跌深配對（20 日）
  beat20_n: v.optional(count), beat60_n: v.optional(count), beat_dd20_n: v.optional(count),   // 贏過配對（含跌深配對）的分母（樣本不到 10 筆時比例寫成次數）
  ext_median: maybeNumber, ext_n: count, ext_within5_n: count, ext_within5: maybeNumber,
  ext_after: maybeNumber, further_mean: maybeNumber, further_n: count, further_big: maybeNumber, off_ext: maybeNumber,
});
export type SummaryRow = v.InferOutput<typeof summaryRow>;

const statusFields = {
  name: v.string(), side, asof: date, value: number,
  source_asof: v.nullish(date), threshold: maybeNumber, unit: v.string(), rule: v.picklist(['≥', '≤', '=']),
  lit5: binary, last_lit: v.nullable(date),
  last_event: v.nullish(date),   // 最近一次事件（這一波第一天）的日期，跟事件明細一致；last_lit 是這一波最後亮燈的那天
  recent: v.optional(v.array(v.tuple([date, maybeNumber, maybeNumber]))),
  pending: v.optional(count), l5: v.optional(count), creative_heat: optionalNumber, dd60: optionalNumber,
  c5: v.optional(count), loss_heat: optionalNumber, ptt_asof: v.optional(v.string()), ptt_checked: v.optional(v.string()), ptt_lag_h: v.optional(number),
};
const statusRow = v.variant('signal', [
  v.object({ ...statusFields, signal: v.picklist(standardStatusSignals) }),
  v.object({ ...statusFields, signal: v.literal('dual'), value: binary, l5: count, creative_heat: number, dd60: number,
    checks: v.optional(v.object({ loss: v.boolean(), creative: v.boolean(), drawdown: v.boolean() })) }),
  v.object({ ...statusFields, signal: v.literal('thermo'), value: v.pipe(number, v.minValue(0), v.maxValue(100)), c5: count, l5: count }),
]);
export type StatusRow = v.InferOutput<typeof statusRow>;

const postWindow = v.object({ start: date, end: date, end_estimated: v.boolean() });
export type PostWindow = v.InferOutput<typeof postWindow>;
const postRow = v.object({
  ...article, signal: v.picklist(postSignals), event: v.string(), posted: v.string(), nrec: v.string(),
  pending: v.optional(v.boolean()), judge: v.optional(v.picklist(['ref', 'ai', 'title'])),
});
export type PostRow = v.InferOutput<typeof postRow>;

// 2015/1/5 到 PTT 正式資料開始（2019/3/4）前：加權收盤與畢業文 5 日篇數，只給 PTT 趨勢頁當參考，不算進溫度、訊號與回測。
// 那段的畢業文取自 PTT 備份網站 pttweb.cc（data/ptt_pre2019_loss.json）；posts 是計入的文章（day 是歸屬的交易日）。那段的大跌段在 events.json
const historyRow = v.object({ date, taiex: number, l5: count });
const historyPost = v.object({ ...article, day: date, posted: v.string(), nrec: v.string() });
export type HistoryRow = v.InferOutput<typeof historyRow>;
export type HistoryPost = v.InferOutput<typeof historyPost>;

const meta = v.object({ label: v.string(), value: v.string(), type: v.optional(v.string()), lang: v.optional(v.string()) });
type Meta = v.InferOutput<typeof meta>;
const statusRows = v.pipe(v.array(statusRow), v.check(
  (rows) => (['thermo', 'dual', 'wscore'] as const).every((signal) => rows.some((row) => row.signal === signal)),
  '缺少恐慌溫度、雙重確認或偏空警示資料',
));

const payloads = {
  // since：各燈號第一個能亮燈的交易日（只列回測起點以後才開始的），燈號列在這之前畫成沒有資料
  daily: v.object({ rows: v.pipe(v.array(dailyRow), v.nonEmpty()), meta: v.optional(v.array(meta)), since: v.optional(v.record(v.string(), date)) }),
  events: v.object({ rows: v.array(eventRow), meta: v.optional(v.array(meta)) }),
  summary: v.object({ rows: v.array(summaryRow), meta: v.optional(v.array(meta)) }),
  status: v.object({ rows: statusRows, meta: v.optional(v.array(meta)) }),
  posts: v.object({ rows: v.array(postRow), meta: v.optional(v.array(meta)), windows: v.optional(v.record(v.string(), postWindow)) }),
  post_days: v.object({ rows: v.array(postRow), meta: v.optional(v.array(meta)),
    trading_days: v.pipe(v.array(date), v.nonEmpty()), latest_window: postWindow }),
  history: v.object({ rows: v.pipe(v.array(historyRow), v.nonEmpty()), meta: v.optional(v.array(meta)),
    posts: v.array(historyPost) }),
};

type Rows = { [K in DataName]: v.InferOutput<typeof payloads[K]>['rows'] };
type LoadedByName = { [K in DataName]: {
  status: 'ok';
  data: Rows[K];
  meta?: Meta[];
} & (K extends 'daily' ? { since?: Record<string, string> } : K extends 'posts' ? { windows?: Record<string, PostWindow> } : K extends 'post_days' ? {
  trading_days: string[];
  latest_window: PostWindow;
} : K extends 'history' ? {
  posts: HistoryPost[];
} : unknown) };
export type DataStore = { [K in DataName]: LoadedByName[K] | { status: 'idle' | 'loading' | 'error' } };
export type LoadState<K extends DataName> = DataStore[K];

const version = v.pipe(v.string(), v.regex(/^[0-9a-f]{16}$/));
const todaySchema = v.object({
  status: statusRows,
  daily: dailyRow,
  previous_daily: v.nullish(dailyRow),
  generated_at: v.nullish(v.string()),
  data_versions: v.optional(v.record(v.picklist(dataNames), version)),
  asset_versions: v.optional(v.object({ charts: version, card: version })),
  summary: v.array(summaryRow),
});
export type Today = v.InferOutput<typeof todaySchema>;

function parse<S extends v.GenericSchema>(name: string, schema: S, value: unknown): v.InferOutput<S> {
  const result = v.safeParse(schema, value, { abortEarly: true });
  if (result.success) return result.output;
  const issue = result.issues[0];
  const path = issue.path?.map(({ key }) => String(key)).join('.');
  throw new Error(`${name}${path ? '.' + path : ''}: ${issue.message}`);
}

export function parsePayload<K extends DataName>(name: K, value: unknown): LoadedByName[K] {
  const { rows, ...metadata } = parse(name, payloads[name], value);
  // The same key selects both the row schema and the return type.
  return { status: 'ok', data: rows, ...metadata } as LoadedByName[K];
}

export function readToday(): Today {
  const json = document.getElementById('dashboard-today')?.textContent;
  if (!json) throw new Error('找不到頁面的今日資料');
  return parse('today', todaySchema, JSON.parse(json));
}
