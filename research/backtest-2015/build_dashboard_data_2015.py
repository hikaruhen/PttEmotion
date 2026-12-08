"""
【研究用複本，不是正式網站的建置程式】scripts/build_dashboard_data.py（2026/12/4，369d251）複製來的，只改了這幾處：
  1. SINCE 從 2019/1/2 改成 2015/1/5（2015 年第一個交易日）
  2. 交易日從 2013/1 起（原本 2017/6/1 起），讓 2015/1 起每個市場訊號都有 250 個交易日的門檻
  3. 成交金額缺值的警告從 SINCE 往前檢查（原本寫死 2019/1/2）
  4. loss_rules 從 scripts/ 匯入
  5. 檔尾加了研究用的輸出（summary_split.json、summary_research.json、各訊號開始有門檻的日子），
     放在正式輸出之後，不影響 summary.json 等正式檔案的計算順序與隨機抽樣
  6. 環境變數 DD_POOL=signal 時，跌深配對的候選日改從各訊號開始可能亮燈的那天起（POOL_FROM）；沒設定時跟正式網站一樣
用法: python3 -I research/backtest-2015/build_dashboard_data_2015.py research/backtest-2015/work/data research/backtest-2015/out/ext
（work/data 由 merge_data.py 組成：data/ 原始檔前面接上補抓的 2013–2017 資料）

產生「台股落底訊號回測」儀表板的 JSON 資料，各為 {rows, meta}
  daily.json    每日：加權、櫃買、各訊號是否亮燈與數值、落底分數、過熱分數；2019/3/4–2021/3/26 另有試算溫度（舊算法，fear_ref，只畫在走勢圖）
  events.json   每個訊號事件：日期、當時數值、兩個指數的後續報酬、再跌／再漲幅度、距波段低點／高點天數；另有大跌段（signal = "drop"：加權比 60 日高點跌 10% 以上，從高點到最低點）、
                國安基金決議進場日（signal = "nsf"：走勢圖的對照標記，不是訊號），以及試算溫度的亮燈（signal = "ref"：同一段用舊算法試算時會亮的燈，只畫在走勢圖，不算進回測）
  summary.json  每個訊號 × 指數：後 1/5/20/60 日報酬、同年度隨機對照、價格配對超額、跌深配對（20 日）、精準度
  status.json   最新一天每個訊號的數值、門檻、最近亮燈日
  posts.json    PTT 訊號（創作文、畢業文、過熱文）每次事件與最近 5 日的文章標題與連結；另有每個交易日計入的畢業文（event = "day-日期"）
  post_days.json 圖表查詢所需的逐日畢業文與創作文，含組成 5 日區間的交易日

用法: python3 -I build_dashboard_data.py data out_dir

落底訊號（亮燈條件只用當時已知的資料；百分位都用「過去 250 個交易日」）：
  creative  PTT [創作] 原文（全形［創作］也算）當天 >= 5 篇且 >= 4 倍前 60 交易日平均（09:00 分界，隔天收盤進場）
  loss      PTT 多方畢業／虧損文：〔心得〕原文，標題只排除空軍、債券（loss_rules.candidate），再由 AI 看內文與推文
            （loss-v5：作者做多後真的賠錢賣出、一個月內的虧損、有依據），5 日內 >= 3 篇（09:00 分界，隔天收盤進場）
  margin    融資金額 5 日變化 <= 第 5 百分位（晚上公布 → 隔天收盤進場）
            （2026/12/1 前用張數：2024/12 元大台灣50反1 七合一反分割、2026/11 主動式 ETF 短線融資都讓張數失真，改成跟 margin_up 一樣用金額）
  default   違約金額（買賣相抵後）÷ 成交日成交金額 >= 第 95 百分位（隔天收盤進場）
            農曆年前「只交割、不交易」的營業日申報的違約，併到之前最後一個交易日（隔天收盤進場時已經公告），同一天有好幾筆時取比率最高的
  foreign   外資 5 日累計買賣超 ÷ 5 日成交金額 <= 第 5 百分位（隔天收盤進場）
過熱訊號：
  hot_ptt   PTT 財富自由／人生畢業／歐印／噴／翻倍／創新高／賺爛／上車 原文，5 日內 >= 5 篇且 >= 3 倍前 60 日的 5 日平均（09:00 分界，隔天收盤進場）
  turnover  5 日平均成交金額 ÷ 前 120 日平均 >= 第 95 百分位（隔天收盤進場）
  margin_up 融資金額 20 日變化 >= 第 95 百分位（隔天收盤進場）
  foreign_buy 外資 5 日累計買賣超 ÷ 5 日成交金額 >= 第 95 百分位（隔天收盤進場）
  stretch   加權收盤 ÷ 120 日均線 − 1 >= 第 95 百分位（當天收盤進場）
選擇權、期貨與國外恐慌指數（落底／過熱各一邊，隔天收盤進場）：
  pc_high / pc_low     臺指選擇權 P/C 成交量比 >= 第 95 ／ <= 第 5 百分位（期交所）
  fut_long             外資臺股期貨淨未平倉口數 >= 第 95 百分位（FinMind，與期交所比對一致；淨空單那一邊是偏空警示，見下方）
  vix_high / vix_low   美國 CBOE VIX >= 第 95 ／ <= 第 5 百分位（美股收盤在台灣隔天開盤前）
對照：bigdrop 加權單日跌 >= 3%
合成：combo3/4 = 過去 5 個交易日內 7 個落底訊號有 >= 3／>= 4 個亮燈；gcombo3/4 = 8 個過熱訊號同理（隔天收盤進場）
偏空警示（不算進分數）：fut_short（淨部位 − 自己前 60 日平均）、fut_ratio_short（淨部位 ÷ 全市場未平倉，再減前 60 日平均）、fut_chg_short（5 日淨部位變化）<= 第 5 百分位
  （2026/11/29 起前兩項改成跟自己前 60 日平均比：外資淨空單隨現貨避險逐年變大，直接比水位會一直亮，2019 年淨多 2.5 萬口也算極端）
事件去重：燈一直亮著不重記。溫度各級與雙重確認每次熄燈後再亮（衝上門檻）就算一次，不管離上一次多久；
  其餘訊號熄燈後再亮、而且距上一個事件滿 10 個交易日，才算新事件
  （2026/12/2 起；之前只看是否滿 10 個交易日，燈沒熄也會再記一筆）。回測期間 2019/1 起（之前的資料只用來算門檻）。
另印出外資、違約「未正規化」版本的結果，方便比較。
"""
import sys, os, json, csv, glob, random, bisect, re, statistics as st, datetime as dt, collections, math

D, OUT = sys.argv[1], sys.argv[2]
SRC = open(os.path.abspath(__file__), encoding="utf-8").read()
TZ = dt.timezone(dt.timedelta(hours=8))
SINCE, GAP, H = dt.date(2015, 1, 5), 10, [1, 5, 20, 60]   # 研究：原本 dt.date(2019, 1, 2)
DATA_SINCE = dt.date(2013, 1, 1)                              # 研究：原本交易日從 2017/6/1 起
random.seed(42)

# ---------- 指數與成交金額 ----------
def load_px(paths):
    out = {}
    for p in paths:
        if os.path.exists(p):
            with open(p, newline="") as file:
                for row in csv.DictReader(file):
                    opened, close = float(row["open"]), float(row["close"])
                    candle = None
                    try:
                        high, low = float(row.get("high", "")), float(row.get("low", ""))
                    except (TypeError, ValueError):
                        pass
                    else:
                        if 0 < low <= opened <= high and low <= close <= high and math.isfinite(high):
                            candle = {"open": opened, "high": high, "low": low}
                    out[dt.date.fromisoformat(row["date"])] = (opened, close, candle)
    return out
tw = load_px([f"{D}/taiex.csv"]); tp = load_px([f"{D}/tpex_early.csv", f"{D}/tpex.csv"])
turn = {dt.date.fromisoformat(r["date"]): int(r["turnover"]) for r in csv.DictReader(open(f"{D}/turnover.csv"))}
days = sorted(d for d in tw if d >= DATA_SINCE)
N = len(days)
PX = {"TAIEX": ([tw[d][0] for d in days], [tw[d][1] for d in days]),
      "TPEx": ([tp.get(d, (None, None))[0] for d in days], [tp.get(d, (None, None))[1] for d in days])}
TV = [turn.get(d) or None for d in days]          # 成交金額是 0 當成缺值（FinMind 曾有整月是 0；2026/12 起改抓證交所 FMTQIK）
if any(TV[i] is None for i in range(bisect.bisect_left(days, SINCE) - 130, N - 1)):
    print("警告：成交金額有缺值或 0：", [days[i].isoformat() for i in range(N - 1) if TV[i] is None][:5], file=sys.stderr)
start = bisect.bisect_left(days, SINCE)
cut = [dt.datetime.combine(d, dt.time(13, 30), TZ).timestamp() for d in days]
def pctile(xs, q): xs = sorted(xs); return xs[min(len(xs) - 1, int(q * len(xs)))]
ctw = PX["TAIEX"][1]

# ---------- PTT ----------
open_cut = [dt.datetime.combine(d, dt.time(9, 0), TZ).timestamp() for d in days]
# PTT 文章歸屬：當天 09:00 到下一個交易日 09:00 前發的文都算當天（盤中、收盤後、隔天開盤前、週末都算進前一個交易日）
# 當天的篇數要到下一個交易日 09:00 才完整，所以 PTT 訊號一律用隔天收盤進場
_nd = days[-1] + dt.timedelta(days=1)
while _nd.weekday() >= 5: _nd += dt.timedelta(days=1)
next_open = dt.datetime.combine(_nd, dt.time(9, 0), TZ).timestamp()   # 下一個交易日（以平日估計）09:00；之後的文章屬於還沒收盤的那一天
def bucket_idx(ts): return N if ts >= next_open else bisect.bisect_right(open_cut, ts) - 1   # 09:00:00 整發的文算當天
def bucket(posts):
    c = [0] * N
    for p in posts:
        i = bucket_idx(p["ts"])
        if 0 <= i < N: c[i] += 1
    return c
seen = {}
for f in [f"{D}/graduation_search.json", f"{D}/creative_search.json"] + glob.glob(f"{D}/kw_*.json") + glob.glob(f"{D}/greed_*.json") + glob.glob(f"{D}/ptt_latest.json"):
    for p in json.load(open(f)): seen[p["id"]] = p
orig = [p for p in seen.values() if not re.match(r"(Re|RE|Fw|FW):", p["title"])]
LOSS = ["畢業", "斷頭", "歸零", "賠光", "追繳", "爆倉", "違約交割"]
META = ["太少", "這麼少", "很少", "沒有畢業", "人生", "財富自由", "退休", "畢業生", "畢業典禮", "大學", "研究所", "想畢業"]
GREED = ["財富自由", "人生畢業", "歐印", "噴", "翻倍", "創新高", "賺爛", "上車"]
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "scripts"))   # 研究：從 scripts/ 匯入
from loss_rules import classify as loss_classify              # 只留下鄉民自己做多賠錢的文章（規則與排除原因見 loss_rules.py）
from loss_rules import CAT as loss_cat                        # 標題分類，半形 [ ] 與全形［］都認得
from loss_rules import candidate as loss_candidate            # 送內文判斷的候選：標題只排除空軍、債券等確定不相干的
creative_posts = [p for p in orig if loss_cat(p["title"]) == "創作"]
loss_posts = [p for p in orig if loss_classify(p["title"])[0]]
# 畢業文看內文判斷：只算〔心得〕原文，作者本人做多後真的賠錢賣出、一個月內的虧損、有依據才算（2026/12/1 站長訂的 loss-v5，見 analyze_loss_groq.py 的 SYSTEM）。
# 歷史（cutoff 之前）用參考標記 loss_labels_ref.json（2026/12/1 由 Claude 依 loss-v5 全部重判）；cutoff 之後的新文章用 loss_labels.json（Groq 判斷）；
# 還沒判斷到的新文章暫時照舊的標題規則（classify）算。JUDGE 記下每篇的判斷來源，文章列表會標出來。
# 2026/12/1 起，標題只排除空軍、債券等確定不相干的（candidate），問句、校名梗、沒寫「我」的〔心得〕原文都交給內文判斷。
JUDGE = {}
if os.path.exists(f"{D}/loss_labels_ref.json"):
    _ref = json.load(open(f"{D}/loss_labels_ref.json", encoding="utf-8"))
    _rows, _cut = _ref["rows"], _ref.get("cutoff") or 0
    _ai = json.load(open(f"{D}/loss_labels.json", encoding="utf-8")) if os.path.exists(f"{D}/loss_labels.json") else {}
    _keep = []
    for p in [p for p in orig if loss_candidate(p["title"])[0]]:
        if loss_cat(p["title"]) != "心得": continue
        a = _ai.get(p["id"]) or {}
        if p["id"] in _rows:
            if _rows[p["id"]]["counts"]: _keep.append(p); JUDGE[p["id"]] = "ref"
        elif a.get("status") == "ok" and "counts" in a:
            if a["counts"]: _keep.append(p); JUDGE[p["id"]] = "ai"
        elif a.get("status") == "deleted":
            continue
        elif p["ts"] >= _cut and loss_classify(p["title"])[0]:
            _keep.append(p); JUDGE[p["id"]] = "title"
    loss_posts = _keep
if os.environ.get("LOSS_IDS"):   # 實驗用：指定要算進畢業文的文章 id（例如只算內文有依據的），正式建置不會設定
    _ids = set(json.load(open(os.environ["LOSS_IDS"], encoding="utf-8")))
    loss_posts = [seen[i] for i in _ids if i in seen]
hot_posts = [p for p in orig if loss_cat(p["title"]) not in ("新聞", "情報", "公告")
             and any(k in p["title"] for k in GREED) and not any(k in p["title"] for k in ["斷頭", "賠光", "歸零", "追繳", "爆倉"])]
cc, lc, hc = bucket(creative_posts), bucket(loss_posts), bucket(hot_posts)

# ---------- 鄉民恐慌溫度（0–100）：創作文、畢業／虧損文 5 日篇數，各自跟過去 250 個交易日比「比今天少的天數比例」，兩者平均 ----------
roll5 = lambda c: [sum(c[max(0, i - 4):i + 1]) for i in range(len(c))]
c5c, l5c = roll5(cc), roll5(lc)
def heat(series, i):
    past = series[max(0, i - 250):i]
    return sum(x < series[i] for x in past) / len(past) if len(past) >= 250 else None
# 〔創作〕分類在資料期間內第一次出現的交易日（2020/3/19）。之前的 0 篇是分類還沒有人用，不是「不恐慌」，
# 拿來當基期的話，分類剛出現時只要 1 篇熱度就是 100。所以創作文熱度要等過去 250 個交易日都在這天之後才算（2021/3 起），
# 在那之前沒有創作文熱度，也就沒有恐慌溫度與雙重確認。
CREATIVE_SINCE = next(i for i in range(N) if cc[i])
def cheat(i): return heat(c5c, i) if i - 250 >= CREATIVE_SINCE else None
fear = [None if cheat(i) is None else (cheat(i) + heat(l5c, i)) / 2 * 100 for i in range(N)]

# ---------- 融資、違約、外資 ----------
mga = {}                                                           # 融資金額（元）；張數會被低價股、ETF 短線融資與反分割扭曲，不用
for r in csv.DictReader(open(f"{D}/margin.csv")):
    if r["margin_amount"]: mga[dt.date.fromisoformat(r["date"])] = int(r["margin_amount"])
ddn = {dt.date.fromisoformat(r["date"]): int(r["net_amount"]) for r in csv.DictReader(open(f"{D}/default_daily.csv"))}
# 農曆年前「只交割、不交易」的營業日也有違約申報（例如 2024/2/6、2/7），併到之前最後一個交易日；
# 成交日 = 申報日往前第 2 個營業日（營業日 = 交易日加上違約資料裡的只交割日），分母用那天的成交金額。
# 違約資料第一天之前的只交割日不知道，所以成交日早於違約資料第一天的申報不併（只有 2019/2/1，還在門檻暖機期）
_tv_of, _trading = dict(zip(days, TV)), set(days)
_biz = sorted(_trading | {d for d in ddn if d >= days[0]})
dd_extra = collections.defaultdict(list)                         # 交易日 i → [(違約淨額, 成交日的成交金額)]
for d in sorted(ddn):
    if d in _trading or d < days[0]: continue
    if d > days[-1] and (d in tp or d in turn): continue          # 櫃買或成交金額有這天：是加權還沒進檔的交易日，不是只交割日
    b = _biz.index(d)
    if b < 2 or _biz[b - 2] < min(ddn): continue
    dd_extra[bisect.bisect_left(days, d) - 1].append((ddn[d], _tv_of.get(_biz[b - 2])))
fi = {}
for r in csv.DictReader(open(f"{D}/foreign_inst.csv")):            # 外資（不含自營）買賣超，元；FinMind TaiwanStockTotalInstitutionalInvestors 的 Foreign_Investor
    fi[dt.date.fromisoformat(r["date"])] = int(r["foreign_net"])

pcv = {dt.date.fromisoformat(r["date"]): (float(r["pc_vol"]), float(r["pc_oi"])) for r in csv.DictReader(open(f"{D}/taifex_pc.csv")) if r["pc_vol"] and r["pc_oi"]}
futn = {dt.date.fromisoformat(r["date"]): float(r["foreign_net_oi"]) for r in csv.DictReader(open(f"{D}/futures_foreign.csv"))}
usvix = [None] * N                                   # 美股日 t 的 VIX 收盤 → 對到 <= t 的最後一個台股交易日
usvix_dates = [None] * N
for r in csv.DictReader(open(f"{D}/cboe_vix.csv")):
    t = dt.datetime.strptime(r["DATE"], "%m/%d/%Y").date()
    i = bisect.bisect_right(days, t) - 1
    if 0 <= i < N:
        usvix[i] = float(r["CLOSE"])
        usvix_dates[i] = t.isoformat()

BOT = ["creative", "loss", "margin", "default", "foreign", "pc_high", "vix_high"]
WARN = ["fut_short", "fut_ratio_short", "fut_chg_short"]   # 偏空警示：外資期貨空單突然變多之後，平均報酬比同年其他日子差；不算進落底分數
TOP = ["hot_ptt", "turnover", "margin_up", "foreign_buy", "stretch", "pc_low", "fut_long", "vix_low"]
txoi = {dt.date.fromisoformat(r["date"]): int(r["total_oi"]) for r in csv.DictReader(open(f"{D}/tx_total_oi.csv"))}
fx = {dt.date.fromisoformat(r["date"]): float(r["usdtwd"]) for r in csv.DictReader(open(f"{D}/usdtwd.csv"))}
EXTRA = ["foreign_raw", "default_raw", "pc_oi_high", "pc_oi_low", "fut_ratio_long", "fut_chg_long", "twd_dep", "twd_app"]
ALL = BOT + TOP + WARN + EXTRA
flag = {k: [False] * N for k in ALL + ["bigdrop"]}
val = {k: [None] * N for k in ALL}
thr = {k: [None] * N for k in ALL}
hist = collections.defaultdict(list)
fnv, rov = [None] * N, [None] * N          # 外資淨未平倉（口）、佔全市場未平倉比例，偏空警示要跟自己前 60 日平均比
def dev60(arr, i):
    if arr[i] is None or i < 60 or None in arr[i - 60:i]: return None
    return arr[i] - sum(arr[i - 60:i]) / 60
def pct_rule(k, i, x, low):
    if isinstance(x, list):                     # 同一個交易日有好幾筆（違約的只交割日）：取最極端的一筆，歷史仍是每個交易日一筆
        x = [v for v in x if v is not None]
        x = (min(x) if low else max(x)) if x else None
    if x is None: return
    if len(hist[k]) >= 250:
        thr[k][i] = pctile(hist[k][-250:], 0.05 if low else 0.95)
        flag[k][i] = (x <= thr[k][i]) if low else (x >= thr[k][i])
    val[k][i] = x; hist[k].append(x)
for i in range(N):
    d = days[i]
    if i >= 60:
        base = sum(cc[i - 60:i]) / 60
        val["creative"][i], thr["creative"][i] = cc[i], max(5, 4 * max(base, 0.1))
        flag["creative"][i] = cc[i] >= thr["creative"][i]
    if i >= 4:
        val["loss"][i], thr["loss"][i] = sum(lc[i - 4:i + 1]), 3
        flag["loss"][i] = val["loss"][i] >= 3
    if i >= 64:
        h5 = sum(hc[i - 4:i + 1]); base5 = sum(hc[i - 64:i - 4]) / 60 * 5
        val["hot_ptt"][i], thr["hot_ptt"][i] = h5, max(5, 3 * max(base5, 0.1))
        flag["hot_ptt"][i] = h5 >= thr["hot_ptt"][i]
    ma, ma5 = mga.get(d), (mga.get(days[i - 5]) if i >= 5 else None)
    pct_rule("margin", i, (ma / ma5 - 1) if ma and ma5 else None, True)
    a, a20 = mga.get(d), (mga.get(days[i - 20]) if i >= 20 else None)
    pct_rule("margin_up", i, (a / a20 - 1) if a and a20 else None, False)
    # 違約申報日 = 成交日後第 2 個營業日 → 用成交日（i-2）的成交金額
    obs = [(ddn.get(d), TV[i - 2] if i >= 2 else None)] + dd_extra.get(i, [])
    pct_rule("default_raw", i, [x for x, _ in obs], False)
    pct_rule("default", i, [x / tv if x is not None and tv else None for x, tv in obs], False)
    w = [fi.get(days[j]) for j in range(i - 4, i + 1)] if i >= 4 else [None]
    t5 = [TV[j] for j in range(i - 4, i + 1)] if i >= 4 else [None]
    f5 = sum(w) if None not in w else None
    tv5 = sum(t5) if None not in t5 else None
    pct_rule("foreign_raw", i, f5, True)
    ratio = f5 / tv5 if f5 is not None and tv5 else None
    pct_rule("foreign", i, ratio, True)          # 同一個比率：低於第 5 百分位 = 大賣超
    pct_rule("foreign_buy", i, ratio, False)     #            高於第 95 百分位 = 大買超
    if i >= 124 and None not in TV[i - 124:i + 1]:
        pct_rule("turnover", i, (sum(TV[i - 4:i + 1]) / 5) / (sum(TV[i - 124:i - 4]) / 120) - 1, False)
    if i >= 119:
        pct_rule("stretch", i, ctw[i] / (sum(ctw[i - 119:i + 1]) / 120) - 1, False)
    pc = pcv.get(d)
    pct_rule("pc_high", i, pc[0] if pc else None, False); pct_rule("pc_low", i, pc[0] if pc else None, True)
    pct_rule("pc_oi_high", i, pc[1] if pc else None, False); pct_rule("pc_oi_low", i, pc[1] if pc else None, True)
    fn = futn.get(d); fnv[i] = fn
    pct_rule("fut_short", i, dev60(fnv, i), True); pct_rule("fut_long", i, fn, False)   # 偏空看「比前 60 日平均空多少」；過熱的多單極端仍看水位
    pct_rule("vix_high", i, usvix[i], False); pct_rule("vix_low", i, usvix[i], True)
    ratio_oi = fn / txoi[d] if fn is not None and txoi.get(d) else None          # 外資淨未平倉 ÷ 全市場未平倉
    rov[i] = ratio_oi
    pct_rule("fut_ratio_short", i, dev60(rov, i), True); pct_rule("fut_ratio_long", i, ratio_oi, False)
    f5 = futn.get(days[i - 5]) if i >= 5 else None                               # 5 日內淨未平倉變化（口）
    chg = fn - f5 if fn is not None and f5 is not None else None
    pct_rule("fut_chg_short", i, chg, True); pct_rule("fut_chg_long", i, chg, False)
    x0, x5 = fx.get(d), (fx.get(days[i - 5]) if i >= 5 else None)                # 美元兌台幣 5 日變化（正 = 台幣貶值）
    fxc = x0 / x5 - 1 if x0 and x5 else None
    pct_rule("twd_dep", i, fxc, False); pct_rule("twd_app", i, fxc, True)
    if i >= 1: flag["bigdrop"][i] = ctw[i] / ctw[i - 1] - 1 <= -0.03
def score_of(keys):
    return [sum(any(flag[k][j] for j in range(max(0, i - 4), i + 1)) for k in keys) for i in range(N)]
score, gscore, wscore = score_of(BOT), score_of(TOP), score_of(WARN)
flag["combo3"] = [s >= 3 for s in score]; flag["combo4"] = [s >= 4 for s in score]
for t in (95, 90, 85, 80): flag[f"thermo{t}"] = [f is not None and f >= t for f in fear]      # 溫度分級
# 雙重確認：畢業文 5 日 >= 2 篇（有人認賠出場），同時創作文 5 日熱度 >= 0.90（大家正在恐慌），
#           而且加權指數距 60 日高點至少跌 10%（大盤真的進入大跌段，跟下面大跌段的 DROP 同一個跌幅）。
# 2026/12/3 站長決定從「畢業文 >= 3 篇、跌 >= 5%」改成現在的門檻，是看過回測結果才調的（方法頁有寫）：
# 同樣 5 波、每波提早 0–1 個交易日亮。舊的 5% 是為了排除 2020/7/20 合一重挫這種單一個股事件而加，3 篇時沒有擋掉任何一天；
# 2 篇時 10% 會擋掉 2021/5/11–12、5/18–19 與 2026/7/31–8/5（都在同一波裡）。各門檻的比較：scripts/dual_drawdown.py
DUAL_LOSS, DUAL_DD = 2, -0.10
ch5 = [cheat(i) for i in range(N)]
dd60 = [ctw[i] / max(ctw[max(0, i - 60):i + 1]) - 1 for i in range(N)]
_ctp = PX["TPEx"][1]
DD = {"TAIEX": dd60, "TPEx": [_ctp[i] / max(x for x in _ctp[max(0, i - 60):i + 1] if x) - 1 if _ctp[i] else None for i in range(N)]}   # 跌深配對用：各自距 60 日高點的跌幅
dual_checks = [{"loss": l5c[i] >= DUAL_LOSS, "creative": ch5[i] is not None and ch5[i] >= 0.90,
                "drawdown": dd60[i] <= DUAL_DD} for i in range(N)]
flag["dual"] = [all(checks.values()) for checks in dual_checks]
score5 = score_of(BOT[:5]); flag["combo5_3"] = [s >= 3 for s in score5]   # 對照：加入選擇權／期貨／VIX 前的 5 訊號版本
flag["gcombo3"] = [s >= 3 for s in gscore]; flag["gcombo4"] = [s >= 4 for s in gscore]

ENTRY = {k: "close1" for k in ALL + ["combo3", "combo4", "combo5_3", "gcombo3", "gcombo4"]}
ENTRY.update({f"thermo{t}": "close1" for t in (95, 90, 85, 80)}); ENTRY["dual"] = "close1"
ENTRY.update({"stretch": "close0", "bigdrop": "close0"})
# 其餘訊號都用隔天收盤進場（2026/12/1 起，之前是隔天開盤）：指數的「開盤」是 09:00:05 第一筆揭示值，
# 很多股票還沒成交、先用前一天收盤計算，跳空日只反映一部分缺口，實際買不到這個價格
ENTRY_NAME = {"close0": "當天收盤", "close1": "隔天收盤", "open1": "隔天開盤"}
LAG = {"close0": 0, "open1": 0, "close1": 1}     # 進場比亮燈日晚幾個收盤：h 日報酬一律是進場後持有 h 個交易日
NAMES = {"creative": "PTT 創作文爆量", "loss": "PTT 畢業／虧損文", "margin": "融資金額 5 日大減", "default": "違約金額爆量（佔成交額）",
         "foreign": "外資 5 日大賣超（佔成交額）", "bigdrop": "加權單日跌 ≥3%（對照）", "dual": "雙重確認", "thermo95": "鄉民恐慌溫度 ≥95", "thermo90": "鄉民恐慌溫度 ≥90", "thermo85": "鄉民恐慌溫度 ≥85", "thermo80": "鄉民恐慌溫度 ≥80", "combo3": "落底分數 ≥3", "combo4": "落底分數 ≥4", "combo5_3": "原 5 訊號落底分數 ≥3（對照）",
         "hot_ptt": "PTT 過熱文爆量", "turnover": "成交金額爆量", "margin_up": "融資金額 20 日大增", "foreign_buy": "外資 5 日大買超（佔成交額）",
         "stretch": "加權乖離 120 日線", "gcombo3": "過熱分數 ≥3", "gcombo4": "過熱分數 ≥4",
         "pc_high": "選擇權 P/C 成交量比偏高", "pc_low": "選擇權 P/C 成交量比偏低", "fut_short": "外資淨空單比 60 日平均大增", "fut_long": "外資期貨淨多單極端",
         "vix_high": "美國 VIX 恐慌", "vix_low": "美國 VIX 過度安逸", "fut_ratio_short": "外資淨空單佔比較 60 日平均升高", "fut_ratio_long": "外資淨多單佔全市場未平倉（極端）",
         "fut_chg_short": "外資 5 日大增空單", "fut_chg_long": "外資 5 日大增多單", "twd_dep": "台幣 5 日急貶", "twd_app": "台幣 5 日急升", "pc_oi_high": "P/C 未平倉比偏高（參考）", "pc_oi_low": "P/C 未平倉比偏低（參考）",
         "foreign_raw": "外資 5 日大賣超（金額，舊版）", "default_raw": "違約金額爆量（金額，舊版）"}
BORDER = ["dual", "thermo95", "thermo90", "thermo85", "thermo80", "combo4", "combo3", "combo5_3", "vix_high", "pc_high", "foreign", "margin", "default", "loss", "creative", "bigdrop"]
TORDER = ["gcombo4", "gcombo3", "vix_low", "pc_low", "fut_long", "foreign_buy", "margin_up", "turnover", "hot_ptt", "stretch"]
WORDER = ["fut_short", "fut_ratio_short", "fut_chg_short"]
SIDE = {k: "bottom" for k in BORDER + ["foreign_raw", "default_raw", "pc_oi_high", "twd_dep"]}
SIDE.update({k: "warn" for k in WORDER})
SIDE.update({k: "top" for k in TORDER + ["pc_oi_low", "fut_ratio_long", "fut_chg_long", "twd_app"]})

# ---------- 報酬與精準度 ----------
def entry_px(ix, i, e):
    o, c = PX[ix]
    if e == "close0": return c[i]
    if e == "close1": return c[i + 1] if i + 1 < N else None
    return o[i + 1] if i + 1 < N else None
def fwd(ix, i, h, e):
    c = PX[ix][1]; p0 = entry_px(ix, i, e); x = i + h + LAG[e]
    if x >= N or p0 is None or c[x] is None: return None
    return c[x] / p0 - 1
def ret5(ix, i):
    c = PX[ix][1]
    return c[i] / c[i - 5] - 1 if i >= 5 and c[i] and c[i - 5] else None
def ext20(ix, i, e, fn):
    c = PX[ix][1]; p0 = entry_px(ix, i, e); s = i + 1 + LAG[e]     # 進場之後的 20 個收盤
    if p0 is None or s + 19 >= N or None in c[s:s + 20]: return None
    return fn(c[s:s + 20]) / p0 - 1
def turn_off(ix, i, fn):
    c = PX[ix][1]
    if i + 20 >= N: return None
    js = [j for j in range(i - 20, i + 21) if c[j] is not None]
    return fn(js, key=lambda j: c[j]) - i
def off_ext(ix, i, top):
    c = PX[ix][1]; w = [x for x in c[max(0, i - 60):i + 1] if x]
    return c[i] / (min(w) if top else max(w)) - 1

# 事件：上一個事件之後燈要熄過（armed）才能再記；燈一直亮著不重記。
# - 溫度各級與雙重確認（WAVE）：每次熄燈後再亮（衝上門檻）就記一筆，不管離上一筆多久，標記一定落在衝上門檻那天。
#   燈閃一下也會再記（例如溫度 2021/10/14 掉到 89.4、10/15 回到 91.4），
#   相隔不到 20 個交易日時，兩筆的持有期會重疊。
# - 其餘訊號：還要距上一個事件滿 GAP 個交易日（這些燈常常每天忽亮忽暗，每次再亮都算事件會多很多）。
# 缺資料的日子不算熄燈（例如美股休市那天沒有 VIX，2025/4/18），不然同一波會被拆成兩筆。
# 2026/12/2 前所有訊號只看「距上一個事件滿 10 個交易日」，燈一直亮著也會每 10 個交易日再記一筆（例如溫度 2026/11/17–12/1 連續 ≥90）；
# 同一天先改成「熄燈後再亮、而且滿 10 個交易日」，但 10 個交易日內再衝上門檻時標記會延到第 10 天（例如 2025/4/17 回到 91，記在 4/22），
# 所以溫度與雙重確認再改成每次衝上門檻都算
WAVE = {"thermo95", "thermo90", "thermo85", "thermo80", "dual"}
events = {}
for k in BORDER + TORDER + WORDER + EXTRA:
    gap = 0 if k in WAVE else GAP
    ev, last, armed = [], -10**9, True
    for i in range(start, N):
        if flag[k][i]:
            if armed and i - last >= gap: ev.append(i); last = i; armed = False
        elif k not in val or val[k][i] is not None: armed = True
    events[k] = ev

# ---------- 試算溫度（舊算法）：只畫在走勢圖，不是訊號，不進 events 的回測、summary 與分數 ----------
# 看板留下文章的第一個交易日（PTT_SINCE，2019/3/4）到正式溫度開始的前一天（2021/3/26），改用 2026/12/1 以前的舊算法：
# 分類出現前的 0 篇也當比較基準。〔創作〕分類出現（CREATIVE_SINCE，2020/3/19）以前創作文熱度都是 0，溫度只反映畢業文、最高 50；
# 分類剛出現時只要 1 篇創作文熱度就是 100，之後這段的溫度偏高（說明見上面的 cheat）。
# 2026/12/2 站長決定在走勢圖上標出來當參考（灰色線與灰色圈）；12/3 從 2020/3/19 往前畫到 2019/3（站長覺得線在 2020/3/19 突然出現很突兀）。
# 畫面上叫「試算溫度」，不寫「舊算法」（讀者沒看過舊版，2026/12/3 站長）。亮燈照正式的溫度 ≥90、≥95 與雙重確認條件，事件規則同上（溫度與雙重確認每次熄燈後再亮都算）。
# PTT 股票版有文章數上限，2019/2 以前的一般文章已被自動刪除（資料裡 2018/9–2019/2 一篇都沒有），那段的 0 篇是沒有資料，不畫（同 trend.ts 的 PTT_SINCE）。
PTT_SINCE = bisect.bisect_left(days, dt.date(2019, 3, 1))
FEAR_SINCE = next(i for i in range(N) if fear[i] is not None)
REF_SPAN = range(PTT_SINCE, FEAR_SINCE)
fear_ref, cheat_ref = [None] * N, [None] * N
for i in REF_SPAN:
    hc_, hl_ = heat(c5c, i), heat(l5c, i)
    if hc_ is not None and hl_ is not None: cheat_ref[i], fear_ref[i] = hc_, (hc_ + hl_) / 2 * 100
ref_lit = {"dual": lambda i: l5c[i] >= DUAL_LOSS and cheat_ref[i] >= 0.90 and dd60[i] <= DUAL_DD,
           "thermo95": lambda i: fear_ref[i] >= 95, "thermo90": lambda i: fear_ref[i] >= 90}
ref_days = collections.defaultdict(list)            # 交易日 → 那天舊算法會記新事件的燈（雙重確認、≥95、≥90 的順序）
for k, lit in ref_lit.items():
    gap = 0 if k in WAVE else GAP
    last, armed = -10**9, True
    for i in REF_SPAN:
        if fear_ref[i] is not None and lit(i):
            if armed and i - last >= gap: ref_days[i].append(k); last = i; armed = False
        else: armed = True

# 研究：環境變數 DD_POOL=signal 時，跌深配對的候選日只從「這個訊號開始可能亮燈」的那天起（沒設定時跟正式網站一樣，從 SINCE 起）：
#   有百分位門檻的訊號從第一天有門檻起（違約 2020/2/21、外資期貨 2019/6–9）；畢業文、過熱文從看板留下文章的 PTT_SINCE 起；
#   創作文從〔創作〕分類第一篇 CREATIVE_SINCE 起；溫度與雙重確認從 FEAR_SINCE 起；其餘（分數、單日大跌、乖離、市場 4 訊號）從 SINCE 起
POOL_FROM = {}
if os.environ.get("DD_POOL") == "signal":
    for k in ALL: POOL_FROM[k] = next((i for i in range(N) if thr[k][i] is not None), start)
    POOL_FROM.update({"loss": PTT_SINCE, "hot_ptt": PTT_SINCE, "creative": CREATIVE_SINCE, "dual": FEAR_SINCE,
                      **{f"thermo{t}": FEAR_SINCE for t in (95, 90, 85, 80)}})

by_year = collections.defaultdict(list)
for i in range(start, N): by_year[days[i].year].append(i)
r2 = lambda x, n=2: None if x is None else round(x * 100, n)

def summarize(k, ix):
    e, top = ENTRY[k], SIDE[k] == "top"
    neg = SIDE[k] in ("top", "warn")      # 過熱與偏空警示：亮燈後偏弱才算「準」
    row = {"signal": k, "name": NAMES[k], "side": SIDE[k], "index": ix, "entry": ENTRY_NAME[e], "n": len(events[k]),
           "excess_dd20": None, "beat_dd20": None, "dd_gap20": None}
    for h in H:
        ev = [i for i in events[k] if fwd(ix, i, h, e) is not None]
        row[f"n{h}"] = len(ev)
        if len(ev) < 3: continue
        r = [fwd(ix, i, h, e) for i in ev]; m = st.mean(r)
        pools = [[j for j in by_year[days[i].year] if fwd(ix, j, h, e) is not None] for i in ev]
        sims = [st.mean(fwd(ix, random.choice(p), h, e) for p in pools) for _ in range(4000)]
        ctrl = []
        for i, p in zip(ev, pools):
            near = sorted((j for j in p if abs(j - i) > 5 and ret5(ix, j) is not None), key=lambda j: abs(ret5(ix, j) - ret5(ix, i)))[:10]
            ctrl.append(st.mean(fwd(ix, j, h, e) for j in near) if near else None)   # 年初前幾天的事件，同年度可能還沒有相隔 5 天以上的配對日
        exc = [a - b for a, b in zip(r, ctrl) if b is not None]
        row.update({f"ret{h}": r2(m), f"win{h}": r2(sum(x > 0 for x in r) / len(r), 0), f"rand{h}": r2(st.mean(sims)),
                    f"p{h}": round(sum((s <= m) if neg else (s >= m) for s in sims) / len(sims), 3),
                    f"excess{h}": r2(st.mean(exc)) if exc else None, f"beat{h}": r2(sum((x < 0) if neg else (x > 0) for x in exc) / len(exc), 0) if exc else None})
        if h == 20:   # 跌深配對：2019 年以來距 60 日高點跌幅最接近的 10 個交易日（排除前後 20 個交易日與同一訊號亮燈的日子），看大跌之後訊號還有沒有多帶來什麼
            D, lit = DD[ix], flag.get(k)
            pool = [j for j in range(max(start, POOL_FROM.get(k, start)), N) if D[j] is not None and fwd(ix, j, h, e) is not None and not (lit and lit[j])]   # 研究：POOL_FROM 見下
            dexc, gaps = [], []
            for i, a in zip(ev, r):
                if D[i] is None: continue
                near = sorted((j for j in pool if abs(j - i) > h), key=lambda j: (abs(D[j] - D[i]), abs(j - i)))[:10]   # 跌幅一樣（例如都在高點）時取時間最近的
                if near: dexc.append(a - st.mean(fwd(ix, j, h, e) for j in near)); gaps.append(st.mean(abs(D[j] - D[i]) for j in near))
            row.update({"excess_dd20": r2(st.mean(dexc)) if dexc else None,
                        "beat_dd20": r2(sum((x < 0) if neg else (x > 0) for x in dexc) / len(dexc), 0) if dexc else None,
                        "dd_gap20": r2(st.mean(gaps)) if gaps else None})
    offs = [turn_off(ix, i, max if top else min) for i in events[k]]; offs = [x for x in offs if x is not None]
    further = [ext20(ix, i, e, max if top else min) for i in events[k]]; further = [x for x in further if x is not None]
    within5 = sum(abs(x) <= 5 for x in offs)
    row.update({"ext_median": st.median(offs) if offs else None, "ext_n": len(offs), "ext_within5_n": within5,
                "ext_within5": r2(within5 / len(offs), 0) if offs else None,
                "ext_after": r2(sum(x > 5 for x in offs) / len(offs), 0) if offs else None,
                "further_mean": r2(st.mean(further)) if further else None, "further_n": len(further),
                "further_big": r2(sum((x >= 0.05) if top else (x <= -0.05) for x in further) / len(further), 0) if further else None,
                "off_ext": r2(st.mean(off_ext(ix, i, top) for i in events[k])) if events[k] else None})
    return row

summary = [summarize(k, ix) for k in BORDER + TORDER + WORDER for ix in ["TAIEX", "TPEx"]]

def vtext(k, i):
    v = val.get(k, [None] * N)[i]
    return {"creative": lambda: f"{cc[i]} 篇", "loss": lambda: f"5 日 {v} 篇", "hot_ptt": lambda: f"5 日 {v} 篇",
            "margin": lambda: f"{v*100:+.2f}%", "margin_up": lambda: f"{v*100:+.2f}%",
            "default": lambda: f"萬分之 {v*1e4:.3f}", "foreign": lambda: f"{v*100:+.2f}%", "foreign_buy": lambda: f"{v*100:+.2f}%",
            "turnover": lambda: f"{v*100:+.1f}%", "stretch": lambda: f"{v*100:+.2f}%",
            "bigdrop": lambda: f"{(ctw[i]/ctw[i-1]-1)*100:+.2f}%",
            "pc_high": lambda: f"{v:.2f}%", "pc_low": lambda: f"{v:.2f}%", "fut_short": lambda: f"比 60 日平均 {v:+,.0f} 口", "fut_long": lambda: f"{v:+,.0f} 口", "fut_ratio_short": lambda: f"比 60 日平均 {v*100:+.1f} 個百分點", "fut_chg_short": lambda: f"{v:+,.0f} 口",
            "vix_high": lambda: f"{v:.2f}", "vix_low": lambda: f"{v:.2f}",
            "dual": lambda: f"畢業文 5 日 {l5c[i]} 篇、創作文熱度 {ch5[i]*100:.0f}、加權距高點 {dd60[i]*100:.1f}%", "thermo95": lambda: f"溫度 {fear[i]:.1f}", "thermo90": lambda: f"溫度 {fear[i]:.1f}", "thermo85": lambda: f"溫度 {fear[i]:.1f}", "thermo80": lambda: f"溫度 {fear[i]:.1f}",
            "combo3": lambda: f"{score[i]} 個訊號", "combo4": lambda: f"{score[i]} 個訊號", "combo5_3": lambda: f"{score5[i]} 個訊號",
            "gcombo3": lambda: f"{gscore[i]} 個訊號", "gcombo4": lambda: f"{gscore[i]} 個訊號"}[k]()
# ---------- 事件說明：從當時的畢業文、創作文標題抓主題；人工註記（NOTES）另外當大跌段的說明 ----------
THEMES = {"合一": ["合一"], "台積電": ["台積", "GG", "2330", "積積"], "聯發科": ["聯發科", "發哥", "2454"], "航運": ["航運", "海運", "長榮", "陽明", "萬海", "貨櫃", "水手", "船"],
          "面板": ["面板", "友達", "群創"], "被動元件": ["被動元件", "國巨", "華新科"], "記憶體": ["記憶體", "南亞科", "華邦"], "輝達／AI": ["輝達", "NVDA", "仁勳", "黃仁勳", "AI"],
          "關稅／川普": ["關稅", "川普", "Trump"], "疫情": ["疫情", "肺炎", "武漢", "封城", "確診"], "融資斷頭": ["融資", "斷頭", "追繳"], "外資": ["外資"],
          "槓桿 ETF": ["正2", "正二", "00631L", "00675L", "槓桿"], "期貨選擇權": ["期貨", "台指", "選擇權", "微台"], "VIX": ["VIX", "vix"], "原油": ["原油", "石油"], "美債": ["美債", "債券", "TLT"]}
NOTES = [("2020-03-09", "2020-03-31", "新冠疫情全球股災"), ("2021-05-10", "2021-05-20", "美國通膨疑慮＋台灣本土疫情升溫"),
         ("2024-07-17", "2024-07-31", "AI 半導體股回檔"), ("2024-08-01", "2024-08-09", "日圓套利平倉全球股災"), ("2025-04-02", "2025-04-15", "美國對等關稅股災"),
         ("2022-09-26", "2022-10-31", "Fed 激進升息＋外資撤離"),   # 2022/10/25 收 12,666 為 2022 年低點；當時報導主因：Fed 強勢升息、新台幣重貶、外資賣超
         # 2026 年三段依公開報導整理（2026/11/29 查詢），請自行查證：
         # 3 月：永豐金 3/4 盤後（美以對伊朗大規模軍事行動後重挫）、群益期貨 3/10（3/9 油價盤中暴漲近 3 成、外資賣超逾千億）
         # 7 月：科技新報 7/17（AI 概念股重挫、外資調節與融資斷頭放大跌幅，單日跌 2,953 點）、中時 8/4 引述聯博（AI 資本支出、中國半導體、Fed 政策疑慮）
         # 10–11 月：中央社 11/6（AI 現金流與泡沫疑慮、美國期中選舉後 AI 資料中心政策變數、外資撤出亞股）、聯合報 11/22 評論（估值過高、融資去槓桿、權值過度集中）
         # 7 月的韓國槓桿 ETF 危機、10–11 月的輝達執行長異動，報導說法不一，經網站維護者確認（2026/11/29）
         ("2026-03-02", "2026-03-31", "美伊開戰、油價暴漲"),
         ("2026-07-01", "2026-07-30", "韓國槓桿 ETF 危機＋AI 股估值疑慮、去槓桿"),
         ("2026-10-06", "2026-11-27", "AI 泡沫疑慮＋輝達執行長異動、外資撤出")]
# 成因比說明的日期範圍晚出現時，之前的訊號事件改用不含它的說明（大跌段仍用完整說明）：
# 黃仁勳 2026/11/12 晚上（台灣時間）辭去輝達執行長，11/12 以前的事件不能寫成因為它
NOTE_BEFORE = {"AI 泡沫疑慮＋輝達執行長異動、外資撤出": ("2026-11-12", "AI 泡沫疑慮、外資撤出")}
loss_idx, crea_idx = collections.defaultdict(list), collections.defaultdict(list)
for p in loss_posts: loss_idx[bucket_idx(p["ts"])].append(p)
for p in creative_posts: crea_idx[bucket_idx(p["ts"])].append(p)
def post_url(post):
    return "https://www.ptt.cc/bbs/Stock/" + post["id"] + ".html"

def context(i):
    lp = sorted((p for j in range(i - 4, i + 1) for p in loss_idx.get(j, [])), key=lambda p: p["ts"])
    cp = [p for j in range(i - 4, i + 1) for p in crea_idx.get(j, [])]
    cnt = collections.Counter()
    for p in lp + cp:
        for name, kws in THEMES.items():
            if any(k in p["title"] for k in kws): cnt[name] += 1
    note = next((n for a, b, n in NOTES if a <= days[i].isoformat() <= b), "")
    if note in NOTE_BEFORE and days[i].isoformat() < NOTE_BEFORE[note][0]: note = NOTE_BEFORE[note][1]
    strip = lambda t: re.sub(r"^[\[［][^\]］}]+[\]］}]\s*", "", t).strip()
    return {"note": note, "themes": "、".join(f"{n}×{c}" for n, c in cnt.most_common(3) if c >= 2),
            "loss_titles": "｜".join(strip(p["title"])[:30] for p in lp[:4]), "creative_n5": len(cp),
            "loss_sources": [{"title": p["title"], "url": post_url(p)} for p in lp[:4]]}
CTX = {"dual", "thermo95", "thermo90", "thermo85", "thermo80", "loss", "creative", "combo3", "combo4", "combo5_3"}

ev_rows = []
for k in BORDER + TORDER + WORDER:
    e, top = ENTRY[k], SIDE[k] == "top"
    keys = TOP if k.startswith("g") and k[1:5] == "comb" else (BOT[:5] if k == "combo5_3" else BOT)
    for i in events[k]:
        row = {"signal": k, "name": NAMES[k], "side": SIDE[k], "date": days[i].isoformat(), "value": vtext(k, i),
               "pending20": i + 20 + LAG[e] >= N, "trading_days_elapsed": N - 1 - i - LAG[e],   # 從進場算
               "lit": "、".join(NAMES[s] for s in keys if any(flag[s][j] for j in range(i - 4, i + 1))) if "combo" in k else ""}
        if row["trading_days_elapsed"] < 0: del row["trading_days_elapsed"]   # 今天才亮燈、隔天收盤才進場：還沒進場
        if k in CTX: row.update(context(i))
        for ix, tag in [("TAIEX", "tw"), ("TPEx", "tp")]:
            row[f"{tag}_close"] = PX[ix][1][i]
            for h in [5, 20, 60]: row[f"{tag}_ret{h}"] = r2(fwd(ix, i, h, e))
            row[f"{tag}_further"] = r2(ext20(ix, i, e, max if top else min))
            row[f"{tag}_ext"] = turn_off(ix, i, max if top else min)
        ev_rows.append(row)

# ---------- 大跌段：照規則自動標出每一次加權指數比 60 日高點跌 10% 以上，不挑事件 ----------
# 跌破 -10% 的每一天，記下它是從哪一個 60 日高點跌下來的；同一個高點的天數算同一段，
# 前後兩段重疊（上一段還沒結束又從同一波高點跌下來）也併成一段。每段從高點畫到最低收盤。
# 人工註記（NOTES）只當這一段的說明，對不到任何一段的註記不會顯示。
DROP = -0.10
peak_days = collections.defaultdict(list)
for i in range(start, N):
    if dd60[i] <= DROP:
        p = max(range(max(0, i - 60), i + 1), key=lambda j: ctw[j])
        peak_days[p].append(i)
drops = []
for p in sorted(peak_days):
    g = peak_days[p]; t = min(g, key=lambda j: ctw[j])
    if drops and p <= drops[-1][2]:
        m = drops[-1]; m[1] = min(m[1], t, key=lambda j: ctw[j]); m[2] = max(m[2], g[-1])
        if ctw[p] > ctw[m[0]] and p < m[1]: m[0] = p
    else:
        drops.append([p, t, g[-1]])
used = set()
for p, t, last in drops:
    s, e = days[p].isoformat(), days[last].isoformat()
    notes = [n for a, b, n in NOTES if a <= e and b >= s]; used.update(notes)
    # 這一段的數字（都來自本站資料）：最大單日跌幅、外資累計買賣超、融資金額變化、恐慌溫度最高（含最低點後 5 個交易日）
    span = range(p + 1, t + 1)
    worst = min(span, key=lambda k: ctw[k] / ctw[k - 1])
    fsum = [fi[days[k]] for k in span if days[k] in fi]
    m0, m1 = mga.get(days[p]), mga.get(days[t])
    fk = max((k for k in range(p, min(t + 5, N - 1) + 1) if fear[k] is not None), key=lambda k: fear[k], default=None)
    tp0, tp1 = PX["TPEx"][1][p], PX["TPEx"][1][t]                 # 櫃買在同一段（加權的高點到最低點）的漲跌，櫃買走勢圖標這個
    ev_rows.append({"signal": "drop", "name": "大跌段", "side": "bottom", "date": days[t].isoformat(), "start": s, "end": days[t].isoformat(),
                    "depth": r2(ctw[t] / ctw[p] - 1), "tp_depth": r2(tp1 / tp0 - 1) if tp0 and tp1 else None,
                    "ongoing": last == N - 1, "note": "、".join(notes),
                    "days": t - p, "worst_date": days[worst].isoformat(), "worst": r2(ctw[worst] / ctw[worst - 1] - 1),
                    "foreign": round(sum(fsum) / 1e8) if fsum else None, "margin": r2(m1 / m0 - 1, 1) if m0 and m1 else None,
                    "fear_max": round(fear[fk], 1) if fk is not None else None, "fear_date": days[fk].isoformat() if fk is not None else None,
                    "tw_close": PX["TAIEX"][1][t], "tp_close": PX["TPEx"][1][t]})
print("== 大跌段（加權比 60 日高點跌 10% 以上）")
for r in [r for r in ev_rows if r["signal"] == "drop"]:
    print(f"  {r['start']} → {r['end']} {r['depth']:+.1f}%{'（進行中）' if r['ongoing'] else ''} {r['days']} 天｜最大單日 {r['worst_date']} {r['worst']:+.2f}%｜外資 {r['foreign']} 億｜融資 {r['margin']}%｜溫度最高 {r['fear_max']}（{r['fear_date']}）｜{r['note']}")
for a, b, n in NOTES:
    if n not in used: print("  人工註記沒有對到大跌段，不會顯示：", a, b, n)

# ---------- 國安基金進場：管理委員會決議授權進場的日子，只當走勢圖的對照標記（signal = "nsf"），不是訊號、不算進分數與回測 ----------
# 依公開報導整理（2026/11/30 查詢），請自行查證。實際買進的日期與金額由國安基金事後公布，這裡只標決議日：
#   第 7 次 2020/3/19 盤後臨時會議，授權 3/20 起可進場（新頭殼 2020/3/19）
#   第 8 次 2022/7/12 傍晚臨時會議，7/13 進場（科技新報 2022/10/6、中央社 2022/10/13）
#   第 9 次 2025/4/8 第 124 次委員會議，4/9 起執行（Yahoo 股市 2025/4/8）
#   第 10 次 2026/11/6 下午第 131 次臨時委員會議，授權執行秘書視情況動用資金（聯合新聞網 2026/11/6）
# 決議都在盤後或傍晚，後續報酬跟其他事件一樣從隔天收盤算；決議日不是交易日時標在下一個交易日。
NSF = [("2020-03-19", 7, "盤後臨時會議決議，3/20 起可進場"), ("2022-07-12", 8, "傍晚臨時會議決議，7/13 進場"),
       ("2025-04-08", 9, "第 124 次委員會議決議，4/9 起執行"), ("2026-11-06", 10, "第 131 次臨時委員會議決議授權，實際買進金額未公布")]
for ds, n, note in NSF:
    i = bisect.bisect_left(days, dt.date.fromisoformat(ds))
    if not start <= i < N: continue
    row = {"signal": "nsf", "name": f"國安基金第 {n} 次進場", "side": "bottom", "date": days[i].isoformat(), "n": n, "note": note,
           "value": f"決議當天加權距 60 日高點 {dd60[i] * 100:.1f}%", "pending20": i + 20 + LAG["close1"] >= N}
    for ix, tag in [("TAIEX", "tw"), ("TPEx", "tp")]:
        row[f"{tag}_close"] = PX[ix][1][i]
        for h in [5, 20, 60]: row[f"{tag}_ret{h}"] = r2(fwd(ix, i, h, "close1"))
        row[f"{tag}_further"] = r2(ext20(ix, i, "close1", min))
        row[f"{tag}_ext"] = turn_off(ix, i, min)
    ev_rows.append(row)
print("== 國安基金進場（決議日，走勢圖的對照標記）")
for r in [r for r in ev_rows if r["signal"] == "nsf"]:
    print(f"  {r['date']} 第 {r['n']} 次｜{r['value']}｜後 20 日 {r['tw_ret20']}%｜20 日內最多再跌 {r['tw_further']}%｜距波段低點 {r['tw_ext']} 日｜{r['note']}")

# 試算溫度的亮燈（規則在上面的 ref_days）：每天一列，of 是那天會亮的燈；不附後續報酬，因為不算進回測
REF_NAME = {"dual": "雙重確認", "thermo95": "溫度 ≥95", "thermo90": "溫度 ≥90"}
for i in sorted(ref_days):
    ks = ref_days[i]
    value = f"試算溫度 {fear_ref[i]:.1f}：創作文 5 日 {c5c[i]} 篇（熱度 {cheat_ref[i] * 100:.0f}）、畢業文 5 日 {l5c[i]} 篇"
    if "dual" in ks: value += f"、加權距 60 日高點 {dd60[i] * 100:.1f}%"
    row = {"signal": "ref", "name": "試算亮燈：" + "、".join(REF_NAME[k] for k in ks if not (k == "thermo90" and "thermo95" in ks)),
           "side": "bottom", "date": days[i].isoformat(), "of": ks, "value": value, "tw_close": PX["TAIEX"][1][i], "tp_close": PX["TPEx"][1][i]}
    row.update(context(i))
    ev_rows.append(row)
print(f"== 試算溫度的亮燈（{days[PTT_SINCE]}–{days[FEAR_SINCE - 1]} 用舊算法，只畫在走勢圖，不算進回測；"
      f"{days[CREATIVE_SINCE]} 以前最高 {max(fear_ref[i] for i in range(PTT_SINCE, CREATIVE_SINCE)):.1f}）")
for r in [r for r in ev_rows if r["signal"] == "ref"]: print(f"  {r['date']} {r['name']}｜{r['value']}")

daily = []
for i in range(start, N):
    row = {"date": days[i].isoformat(), "taiex": PX["TAIEX"][1][i], "tpex": PX["TPEx"][1][i], "score": score[i], "gscore": gscore[i], "wscore": wscore[i],
           "fear": None if fear[i] is None else round(fear[i], 1), "c5": c5c[i], "l5": l5c[i], "f_dual": int(flag["dual"][i]),
           "cheat": None if ch5[i] is None else round(ch5[i] * 100, 1)}
    for index, prices in (("taiex", tw), ("tpex", tp)):
        price = prices.get(days[i])
        if price is not None and price[2] is not None:
            row[f"{index}_candle"] = price[2]
    row.update({f"f_{k}": int(flag[k][i]) for k in BOT + TOP + WARN + ["bigdrop"]})
    if fear_ref[i] is not None: row["fear_ref"] = round(fear_ref[i], 1)   # 只有試算溫度那一段才有
    daily.append(row)

UNIT = {"creative": "篇", "loss": "篇（5 日）", "hot_ptt": "篇（5 日）", "margin": "%", "margin_up": "%", "default": "萬分之",
        "foreign": "%", "foreign_buy": "%", "turnover": "%", "stretch": "%", "bigdrop": "%",
        "pc_high": "%", "pc_low": "%", "fut_short": "口", "fut_long": "口", "vix_high": "", "vix_low": "", "fut_ratio_short": "個百分點", "fut_chg_short": "口"}
def disp(k, x):
    if x is None: return None
    if k in ("margin", "margin_up", "foreign", "foreign_buy", "stretch"): return round(x * 100, 2)
    if k == "turnover": return round(x * 100, 1)
    if k == "default": return round(x * 1e4, 3)
    if k in ("creative", "hot_ptt", "pc_high", "pc_low", "vix_high", "vix_low"): return round(x, 2)
    if k in ("fut_short", "fut_long", "fut_chg_short"): return round(x)
    if k == "fut_ratio_short": return round(x * 100, 1)
    return x
status = []
for k in BOT + TOP + WARN + ["bigdrop"]:
    last_i = max((i for i in range(N) if flag[k][i]), default=None)
    if k == "bigdrop":
        li, v, t = N - 1, r2(ctw[-1] / ctw[-2] - 1), -3.0
    else:
        li = max(i for i in range(N) if val[k][i] is not None)
        v, t = disp(k, val[k][li]), disp(k, thr[k][li])
    rule = "≤" if k in ("margin", "foreign", "bigdrop", "pc_low", "fut_short", "fut_ratio_short", "fut_chg_short", "vix_low") else "≥"
    # 最近 20 個交易日每天的數值與門檻（燈號明細的提示用）：[日期, 數值, 門檻]
    if k == "bigdrop":
        recent = [[days[i].isoformat(), r2(ctw[i] / ctw[i - 1] - 1), -3.0] for i in range(N - 20, N)]
    else:
        recent = [[days[i].isoformat(), disp(k, val[k][i]), disp(k, thr[k][i])] for i in range(N - 20, N)]
    status.append({"signal": k, "name": NAMES[k], "side": "top" if k in TOP else ("warn" if k in WARN else "bottom"), "asof": days[li].isoformat(), "value": v,
                   **({"source_asof": usvix_dates[li]} if k in ("vix_high", "vix_low") else {}),
                   "threshold": t, "unit": UNIT[k], "rule": rule, "lit5": int(any(flag[k][j] for j in range(N - 5, N))),
                   "last_lit": days[last_i].isoformat() if last_i is not None else None, "recent": recent})
for k, s, name, side, th, unit in [("score", score, "落底分數", "bottom", 3, "/7"), ("gscore", gscore, "過熱分數", "top", 3, "/8"),
                                   ("wscore", wscore, "偏空警示", "warn", 1, "/3")]:
    status.append({"signal": k, "name": name, "side": side, "asof": days[-1].isoformat(), "value": s[-1], "threshold": th, "unit": unit,
                   "rule": "≥", "lit5": int(s[-1] >= th), "last_lit": max((days[i].isoformat() for i in range(N) if s[i] >= th), default=None)})

d_last = max((i for i in range(N) if flag["dual"][i]), default=None)
status.append({"signal": "dual", "name": NAMES["dual"], "side": "bottom", "asof": days[-1].isoformat(), "value": int(flag["dual"][-1]),
               "threshold": 1, "unit": "", "rule": "=", "lit5": int(any(flag["dual"][j] for j in range(N - 5, N))),
               "last_lit": days[d_last].isoformat() if d_last is not None else None, "l5": l5c[-1], "creative_heat": round(ch5[-1] * 100, 1),
               "dd60": round(dd60[-1] * 100, 1), "checks": dual_checks[-1]})
t_last = max((i for i in range(N) if flag["thermo95"][i]), default=None)
status.append({"signal": "thermo", "name": "鄉民恐慌溫度", "side": "bottom", "asof": days[-1].isoformat(), "value": round(fear[-1], 1),
               "threshold": 95, "unit": "/100", "rule": "≥", "lit5": int(any(flag["thermo95"][j] for j in range(N - 5, N))),
               "last_lit": days[t_last].isoformat() if t_last is not None else None, "c5": c5c[-1], "l5": l5c[-1],
               "creative_heat": None if cheat(N - 1) is None else round(cheat(N - 1) * 100, 1),
               "loss_heat": None if heat(l5c, N - 1) is None else round(heat(l5c, N - 1) * 100, 1),
               "ptt_asof": dt.datetime.fromtimestamp(max(p["ts"] for p in seen.values()), TZ).strftime("%Y-%m-%d %H:%M"),
               **({"ptt_checked": open(f"{D}/ptt_checked_at.txt").read().strip()} if os.path.exists(f"{D}/ptt_checked_at.txt") else {}),
               "ptt_lag_h": round((dt.datetime.now(TZ).timestamp() - max(p["ts"] for p in seen.values())) / 3600, 1)})

# ---------- 收盤後（下一個交易日）新增的 PTT 文章 ----------
after_cut = lambda plist: [p for p in plist if p["ts"] >= next_open]   # 下一個交易日 09:00 之後的文章：那天還沒有收盤資料，先列出、不算分數
PENDING = {"creative": after_cut(creative_posts), "loss": after_cut(loss_posts), "hot_ptt": after_cut(hot_posts)}
for r in status:
    if r["signal"] in PENDING: r["pending"] = len(PENDING[r["signal"]])

# ---------- PTT 文章連結 ----------
def post_row(k, ev, p):
    return {"signal": k, "event": ev, "posted": dt.datetime.fromtimestamp(p["ts"], TZ).strftime("%Y-%m-%d %H:%M"),
            "title": p["title"], "url": post_url(p), "nrec": p.get("nrec", ""),
            **({"judge": JUDGE.get(p["id"], "title")} if k == "loss" and JUDGE else {})}
posts = []
post_windows = {}
def add_temperature_window(key, i):
    first = max(0, i - 4)
    end = days[i + 1] if i + 1 < N else _nd
    post_windows[key] = {"start": days[first].isoformat(), "end": end.isoformat(), "end_estimated": i == N - 1}
    for k, idx in [("creative", crea_idx), ("loss", loss_idx)]:
        for j in range(first, i + 1):
            for p in sorted(idx.get(j, []), key=lambda p: p["ts"]):
                posts.append(post_row(k, key, p))

for k, plist, win in [("creative", creative_posts, 1), ("loss", loss_posts, 5), ("hot_ptt", hot_posts, 5)]:
    idx = collections.defaultdict(list)
    for p in plist: idx[bucket_idx(p["ts"])].append(p)
    for i in events[k]:
        for j in range(i - win + 1, i + 1):
            for p in sorted(idx.get(j, []), key=lambda p: p["ts"]): posts.append(post_row(k, days[i].isoformat(), p))
    for j in range(N - win, N):                  # 最近一天往回 win 個交易日
        for p in sorted(idx.get(j, []), key=lambda p: p["ts"]): posts.append(post_row(k, "latest", p))
    for p in PENDING[k]: posts.append({**post_row(k, "latest", p), "pending": True})
# 圖表按日期組合對應的 5 個交易日，不為每個交易日重複產生一整份 5 日清單。
day_posts = []
for k, idx in [("loss", loss_idx), ("creative", crea_idx)]:
    for i in range(max(0, start - 4), N):
        for p in sorted(idx.get(i, []), key=lambda p: p["ts"]):
            day_posts.append(post_row(k, "day-" + days[i].isoformat(), p))
posts.extend(row for row in day_posts if row["signal"] == "loss")  # 舊版圖表仍會從 posts.json 讀取逐日畢業文
add_temperature_window("window-latest", N - 1)
for i in sorted(set().union(*(events[k] for k in ("thermo80", "thermo85", "thermo90", "thermo95", "dual")))):
    add_temperature_window("window-" + days[i].isoformat(), i)

# ---------- 比較：外資、違約 正規化前後 ----------
print("== 正規化前後比較（後 20 日超額 / 贏過配對）")
for k in ["fut_short", "fut_ratio_short", "fut_chg_short", "fut_long", "fut_ratio_long", "fut_chg_long", "twd_dep", "twd_app"]:
    for ix in ["TAIEX", "TPEx"]:
        s = summarize(k, ix)
        print(f"  {NAMES[k]:<22}{ix:<6} n={s['n']:>3}  ret5={s.get('ret5')} ret20={s.get('ret20')} ret60={s.get('ret60')} | exc20={s.get('excess20')} beat20={s.get('beat20')} p20={s.get('p20')} | exc60={s.get('excess60')} beat60={s.get('beat60')} p60={s.get('p60')}")
print("== 2020/3 前後亮燈")
for i in range(N):
    if dt.date(2020, 2, 20) <= days[i] <= dt.date(2020, 4, 10):
        lit = [k for k in BOT + ["bigdrop"] if flag[k][i]]
        if lit or score[i]: print(f"  {days[i]} 加權 {ctw[i]:>9.2f} 落底分數 {score[i]} 亮燈 {lit}")

meta = [{"label": "build_dashboard_data.py", "value": SRC, "type": "code", "lang": "python"},
        {"label": "輸入", "value": "taifex_pc.csv（期交所 Put/Call Ratio）、futures_foreign.csv（FinMind，與期交所三大法人期貨比對一致）、cboe_vix.csv（CBOE VIX History）、ptt_latest.json（PTT 列表頁最新文章）、taiex.csv（證交所 MI_5MINS_HIST）、tpex.csv（櫃買中心 indexInfo/inx）、turnover.csv（證交所 FMTQIK；2026/11 以前取自 FinMind，抽樣與 FMTQIK 一致，FinMind 是 0 的 52 天改用 FMTQIK）、PTT 股票版站內搜尋（只比對標題）、margin.csv（FinMind，整理自證交所 MI_MARGN）、default_daily.csv（證交所違約公告專區 BFIGTU）、foreign_inst.csv（FinMind，整理自證交所 BFI82U）"},
        {"label": "產生時間", "value": dt.datetime.now(TZ).strftime("%Y-%m-%d %H:%M")}]
os.makedirs(OUT, exist_ok=True)
for name, rows in [("daily", daily), ("events", ev_rows), ("summary", summary), ("status", status), ("posts", posts), ("post_days", day_posts)]:
    payload = {"rows": rows, "meta": meta}
    if name == "posts":
        payload["windows"] = post_windows
    if name == "post_days":
        payload["trading_days"] = [day.isoformat() for day in days[max(0, start - 4):]]
        payload["latest_window"] = post_windows["window-latest"]
    with open(f"{OUT}/{name}.json", "w") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    print(name, len(rows), "rows", os.path.getsize(f"{OUT}/{name}.json") // 1024, "KB")

# ---------- 研究用輸出（正式網站沒有）：放在正式輸出之後，不影響上面 summary.json 等檔案的計算 ----------
SPLIT = dt.date(2019, 1, 2)                       # 原本的回測起點：分成 2015–2018（新增的一段）與 2019 起（原本就有的一段）
print("== 研究：各訊號開始有門檻的第一天、回測期間第一次亮燈（回測從", days[start], "起）")
for k in BOT + TOP + WARN:
    first_thr = next((days[i] for i in range(N) if thr[k][i] is not None), None)
    first_lit = next((days[i] for i in range(start, N) if flag[k][i]), None)
    print(f"  {k:16s} 門檻從 {first_thr}｜回測期間第一次亮燈 {first_lit}")
print(f"  （creative 的門檻每天都有，實際要等〔創作〕分類第一篇 {days[CREATIVE_SINCE]}；loss 的資料從看板留下文章的 {days[PTT_SINCE]} 起）")
avail = [sum(any(thr[k][j] is not None for j in range(max(0, i - 4), i + 1)) for k in BOT[2:]) + (i >= CREATIVE_SINCE) + (i >= PTT_SINCE) for i in range(N)]
print("== 研究：落底分數最多能有幾個訊號（有門檻或有資料的）")
seg = start
for i in range(start + 1, N + 1):
    if i == N or avail[i] != avail[seg]:
        print(f"  {days[seg]} … {days[i - 1]}：{avail[seg]} 個；分數 ≥3 的天數 {sum(score[j] >= 3 for j in range(seg, i))}、≥4 的天數 {sum(score[j] >= 4 for j in range(seg, i))}、最高 {max(score[seg:i])}")
        seg = i

# 市場 4 訊號落底分數：融資大減、外資大賣超、P/C 偏高、VIX 恐慌（2015 起每天都有門檻），前後兩段用同一組訊號，方便比較
MKT = ["margin", "foreign", "pc_high", "vix_high"]
mscore = score_of(MKT)
R_NAMES = {"mkt4_2": "市場 4 訊號落底分數 ≥2（研究）", "mkt4_3": "市場 4 訊號落底分數 ≥3（研究）"}
flag["mkt4_2"] = [s >= 2 for s in mscore]; flag["mkt4_3"] = [s >= 3 for s in mscore]
for k in R_NAMES:
    NAMES[k], SIDE[k], ENTRY[k] = R_NAMES[k], "bottom", "close1"
    ev, last, armed = [], -10**9, True
    for i in range(start, N):                    # 跟上面的事件規則一樣：熄燈後再亮、距上一個事件滿 GAP 個交易日
        if flag[k][i]:
            if armed and i - last >= GAP: ev.append(i); last = i; armed = False
        else: armed = True
    events[k] = ev

def summarize_in(k, ix, lo, hi):                 # 只算日期在 [lo, hi) 的事件；對照組（同年度隨機、價格配對、跌深配對）仍用整個回測期間
    saved = events[k]
    events[k] = [i for i in saved if lo <= days[i] < hi]
    try: return summarize(k, ix)
    finally: events[k] = saved
R_KEYS = BORDER + TORDER + WORDER + list(R_NAMES)
split_rows = []
for label, lo, hi in [("2015–2018", SINCE, SPLIT), ("2019–", SPLIT, days[-1] + dt.timedelta(days=1))]:
    random.seed(42)
    split_rows += [{"period": label, **summarize_in(k, ix, lo, hi)} for k in R_KEYS for ix in ["TAIEX", "TPEx"]]
random.seed(42)
research_rows = [summarize(k, ix) for k in R_NAMES for ix in ["TAIEX", "TPEx"]]
# 2015–2018 去掉 2015/8/21 那一筆（隔天收盤進場剛好是 8/24 的最低收盤）：看新增那段的結果是不是只靠這一次
OUT_DAY = dt.date(2015, 8, 21)
def summarize_drop(k, ix):
    saved = events[k]
    events[k] = [i for i in saved if SINCE <= days[i] < SPLIT and days[i] != OUT_DAY]
    try: return summarize(k, ix)
    finally: events[k] = saved
random.seed(42)
print("== 研究：2015–2018 去掉 2015-08-21 那一筆")
for k in ["vix_high", "combo3", "mkt4_3", "mkt4_2", "margin", "bigdrop"]:
    for ix in ["TAIEX", "TPEx"]:
        r = summarize_drop(k, ix)
        research_rows.append({**r, "signal": k + "_no0821", "name": NAMES[k] + "（2015–2018，不含 2015/8/21）"})
        print(f"  {k:9s} {ix:5s} n={r['n']:2d} ret20={r.get('ret20')} excess20={r.get('excess20')} beat20={r.get('beat20')} dd20={r.get('excess_dd20')} p20={r.get('p20')} ret60={r.get('ret60')} p60={r.get('p60')}")

# 新增的大跌段（2015–2018）：段內（高點到最低點後 10 個交易日）每個落底訊號第一次亮燈的日子、落底分數事件
print("== 研究：2019 年以前的大跌段，各落底訊號在段內第一次亮燈（高點 → 最低點後 10 個交易日）")
for p, t, last in drops:
    if days[p] >= SPLIT: continue
    w = range(p, min(N, t + 11))
    lit = {k: next((days[j] for j in w if flag[k][j]), None) for k in BOT + ["mkt4_2", "mkt4_3", "combo3", "combo4", "bigdrop"]}
    print(f"  {days[p]} → {days[t]} {ctw[t] / ctw[p] * 100 - 100:+.1f}%：" + "；".join(f"{k} {v}" for k, v in lit.items() if v))
    for k in ["combo3", "combo4", "mkt4_2", "mkt4_3"]:
        for i in events[k]:
            if p <= i <= t + 10:
                print(f"    {k} 事件 {days[i]}（分數 {score[i]}、市場 4 訊號 {mscore[i]}）後 20 日 {r2(fwd('TAIEX', i, 20, 'close1'))}% 後 60 日 {r2(fwd('TAIEX', i, 60, 'close1'))}%，距最低點 {t - i:+d} 個交易日")
for name, rows in [("summary_split", split_rows), ("summary_research", research_rows)]:
    with open(f"{OUT}/{name}.json", "w") as f:
        json.dump({"rows": rows}, f, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    print(name, len(rows), "rows")
