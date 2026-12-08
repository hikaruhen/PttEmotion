"""一次性補抓：把 data/ 的市場資料往前補到指定月份。回測 2015/1 起，250 個交易日的門檻要 2014 年起的資料，
成交金額爆量（120 日平均）與乖離（120 日均線）要再早半年，所以補到 2013/1。

用法: python3 -I scripts/backfill_history.py data 2013-01

  檔案              來源（跟日常更新同一支抓取程式，或同樣的欄位）
  taiex.csv         證交所 MI_5MINS_HIST（scripts/fetch_taiex.py）
  turnover.csv      證交所 FMTQIK（scripts/fetch_turnover.py）
  tpex_early.csv    櫃買中心 indexInfo/inx（scripts/fetch_tpex.py）
  taifex_pc.csv     期交所 pcRatioDown（scripts/fetch_taifex.py pc）
  margin.csv        FinMind TaiwanStockTotalMarginPurchaseShortSale（欄位同 update_data.fm_margin）
  foreign_inst.csv  FinMind TaiwanStockTotalInstitutionalInvestors（同 update_data.fm_inst）
  usdtwd.csv        FinMind TaiwanExchangeRate（同 update_data.fm_usd）

- 每個檔案從指定月份抓到原始檔第一天所在的月份。重疊的那個月跟原始檔逐列核對，日期與每個欄位的文字都要一樣；
  有一個檔案不一致或抓失敗，全部都不寫。
- 只把原始檔第一天以前的列接到前面，原有的列一個字都不動。第一天已經在指定月份以前的檔案略過。
- update_data.py 併入新資料時只換掉新資料涵蓋的日期，補進來的歷史會保留，排程不用改。
- 抓不到更早資料的不在這裡：違約交割（證交所 2019/2/1 起才公告）、外資臺股期貨（FinMind 2018/6/5 以前是空的，期交所只給近 3 年）。
- 證交所、櫃買中心、期交所各自依序請求（抓取腳本本身已放慢），三個主機與 FinMind 同時進行，約 5 分鐘。
"""
import sys, os, csv, json, time, calendar, subprocess, threading, collections, tempfile, urllib.request

D, START = sys.argv[1], sys.argv[2]                                    # START：YYYY-MM
HERE = os.path.dirname(os.path.abspath(__file__))
SOURCES = {   # 檔名：（主機，抓法）；同一個主機的請求依序執行
    "taiex.csv": ("twse", ["fetch_taiex.py"]),
    "turnover.csv": ("twse", ["fetch_turnover.py"]),
    "tpex_early.csv": ("tpex", ["fetch_tpex.py"]),
    "taifex_pc.csv": ("taifex", ["fetch_taifex.py", "pc"]),
    "margin.csv": ("finmind", "margin"),
    "foreign_inst.csv": ("finmind", "inst"),
    "usdtwd.csv": ("finmind", "usd"),
}

def read(path):
    with open(path, newline="") as f:
        rows = list(csv.reader(f))
    return rows[0], [r for r in rows[1:] if r]

first = {n: min(r[0] for r in read(f"{D}/{n}")[1]) for n in SOURCES}
todo = [n for n in SOURCES if first[n][:7] > START]
for n in SOURCES:
    if n not in todo: print(f"{n:16s} 第一天 {first[n]}，已經補過，略過")
if not todo: sys.exit(0)
TMP = tempfile.mkdtemp(prefix="backfill-")

FM = "https://api.finmindtrade.com/api/v4/data"
def finmind(dataset, end, data_id=None):
    url = f"{FM}?dataset={dataset}&start_date={START}-01&end_date={end}" + (f"&data_id={data_id}" if data_id else "")
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=120) as r:
        j = json.load(r)
    rows = j.get("data") or []
    if j.get("status") != 200 or not rows: raise RuntimeError(f"FinMind {dataset}: {j.get('msg')}")
    time.sleep(1)
    return rows

def fetch_finmind(name, how):
    y, m = map(int, first[name][:7].split("-"))
    end = f"{y:04d}-{m:02d}-{calendar.monthrange(y, m)[1]:02d}"           # 抓到原始檔第一個月的月底
    if how == "margin":                                                      # 同 update_data.fm_margin
        by = collections.defaultdict(dict)
        for r in finmind("TaiwanStockTotalMarginPurchaseShortSale", end):
            if r["name"] == "MarginPurchaseMoney": by[r["date"]]["a"] = r["TodayBalance"]
            if r["name"] == "MarginPurchase": by[r["date"]]["u"] = r["TodayBalance"]
        header, rows = ["date", "margin_units", "margin_amount"], [[k, v.get("u"), v.get("a")] for k, v in by.items()]
    elif how == "inst":                                                      # 同 update_data.fm_inst：外資（不含自營）買賣超，元
        header, rows = ["date", "foreign_net"], [[r["date"], r["buy"] - r["sell"]]
                                                  for r in finmind("TaiwanStockTotalInstitutionalInvestors", end) if r["name"] == "Foreign_Investor"]
    else:                                                                    # 同 update_data.fm_usd
        header, rows = ["date", "usdtwd"], [[r["date"], round((r["spot_buy"] + r["spot_sell"]) / 2, 4)]
                                            for r in finmind("TaiwanExchangeRate", end, "USD") if r["spot_buy"] and r["spot_sell"] and r["spot_buy"] > 0]
    with open(f"{TMP}/{name}", "w", newline="") as f:
        w = csv.writer(f); w.writerow(header); w.writerows(sorted(rows))

errors = []
def worker(names):
    for n in names:
        host, how = SOURCES[n]
        try:
            if host == "finmind": fetch_finmind(n, how)
            else: subprocess.run([sys.executable, "-I", os.path.join(HERE, how[0]), *how[1:], START, first[n][:7], f"{TMP}/{n}"], check=True)
        except Exception as e: errors.append(f"{n}: {e}")

by_host = collections.defaultdict(list)
for n in todo: by_host[SOURCES[n][0]].append(n)
t0 = time.time()
threads = [threading.Thread(target=worker, args=(names,)) for names in by_host.values()]
for t in threads: t.start()
for t in threads: t.join()
print(f"抓完，{time.time() - t0:.0f} 秒")
if errors: sys.exit("抓取失敗，沒有寫入任何檔案：\n" + "\n".join(errors))

# 核對重疊的那個月：日期集合與每個欄位的文字都要跟原始檔一樣
problems, plans = [], {}
for n in todo:
    header, old = read(f"{D}/{n}")
    new_header, new = read(f"{TMP}/{n}")
    if new_header != header: problems.append(f"{n}: 欄位不同 {new_header} vs {header}"); continue
    last = max(r[0] for r in new)
    old_by = {r[0]: r for r in old if r[0] <= last}
    new_by = {r[0]: r for r in new if r[0] >= first[n]}
    if set(old_by) != set(new_by):
        problems.append(f"{n}: 重疊期間日期不同，只在原始檔 {sorted(set(old_by) - set(new_by))[:5]}，只在補抓 {sorted(set(new_by) - set(old_by))[:5]}")
    diff = [d for d in sorted(set(old_by) & set(new_by)) if old_by[d] != new_by[d]]
    if diff: problems.append(f"{n}: 重疊期間 {len(diff)} 天不一樣，例如 {[(d, old_by[d], new_by[d]) for d in diff[:2]]}")
    pre = sorted((r for r in new if r[0] < first[n]), key=lambda r: r[0])
    if not pre: problems.append(f"{n}: 沒有抓到 {first[n]} 以前的資料")
    plans[n] = (pre, len(old_by))
if problems: sys.exit("核對沒過，沒有寫入任何檔案：\n" + "\n".join(problems))

# 寫入：表頭、補的列、原有的列（原有的列照原檔的文字與換行字元，一個字都不動）
for n, (pre, overlap) in plans.items():
    raw = open(f"{D}/{n}", newline="").read()
    nl = "\r\n" if raw.split("\n", 1)[0].endswith("\r") else "\n"
    head, rest = raw.split(nl, 1)
    with open(f"{D}/{n}", "w", newline="") as f:
        f.write(head + nl)
        csv.writer(f, lineterminator=nl).writerows(pre)
        f.write(rest)
    print(f"{n:16s} 補 {len(pre):4d} 列（{pre[0][0]} … {pre[-1][0]}），重疊 {overlap} 天逐列一致；原始檔從 {first[n]}")

# 缺漏：以加權指數的交易日為準，補進來的那段每個檔案少了哪些交易日
cal = [r[0] for r in read(f"{D}/taiex.csv")[1]]
for n in todo:
    if n == "taiex.csv": continue
    have = {r[0] for r in read(f"{D}/{n}")[1]}
    span = [d for d in cal if f"{START}-01" <= d < first[n]]
    miss = [d for d in span if d not in have]
    print(f"  {n:16s} {span[0]} … {span[-1]} 共 {len(span)} 個交易日，缺 {len(miss)} 天{('：' + '、'.join(miss[:10])) if miss else ''}")
