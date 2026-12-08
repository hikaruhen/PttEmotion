"""補抓 2013/1 起的市場資料，給「回測起點延伸到 2015 年」的研究用。不改 data/ 的原始檔。

用法: python3 -I research/backtest-2015/fetch_extension.py research/backtest-2015/data

門檻用過去 250 個交易日的百分位，成交金額爆量另要 120 日平均、乖離另要 120 日均線，
所以 2015/1 起要有完整門檻，資料要從 2013 年中開始；這裡從 2013/1 抓起。
每個來源都多抓 data/ 原始檔的第一個月，merge_data.py 用這段重疊核對格式與數值是否一致。

  檔名              內容          來源                                            範圍
  taiex.csv         加權指數      證交所 MI_5MINS_HIST（scripts/fetch_taiex.py）  2013-01 … 2015-01
  tpex_pre.csv      櫃買指數      櫃買中心 indexInfo/inx（scripts/fetch_tpex.py）  2013-01 … 2017-06
  turnover.csv      成交金額      證交所 FMTQIK（scripts/fetch_turnover.py）      2013-01 … 2017-06
  taifex_pc.csv     P/C 比        期交所 pcRatioDown（scripts/fetch_taifex.py）   2013-01 … 2017-06
  margin.csv        融資          FinMind TaiwanStockTotalMarginPurchaseShortSale 2013-01-01 … 2017-06-30
  foreign_inst.csv  外資買賣超    FinMind TaiwanStockTotalInstitutionalInvestors  2013-01-01 … 2017-06-30
  usdtwd.csv        美元兌台幣    FinMind TaiwanExchangeRate（只用在不進摘要的台幣急貶／急升）

抓不到的（2026/12/4 實測）：
  違約交割      證交所違約公告專區 BFIGTU 回「查詢日期小於108年02月01日，請重新查詢!」，2019/2/1 以前沒有
  外資臺股期貨  期交所 futContractsDate(Down) 回「無法查詢2023/12/04日以前資料」（只給近 3 年）；
                FinMind TaiwanFuturesInstitutionalInvestors 2018/6/5 以前是空的
  臺指期全市場未平倉（tx_total_oi）FinMind 有，但只用在外資期貨佔比，外資期貨沒有就用不到，不抓
FinMind 的寫法照 scripts/update_data.py（欄位、名稱一樣），只是日期範圍不同；不留原始 JSON。
證交所、櫃買中心、期交所各自依序請求（腳本本身已放慢），三個主機同時進行，約 5 分鐘。
"""
import sys, os, csv, json, time, subprocess, threading, collections, urllib.request

OUT = sys.argv[1]
HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPTS = os.path.join(HERE, "..", "..", "scripts")
os.makedirs(OUT, exist_ok=True)

def run(script, *args):
    subprocess.run([sys.executable, "-I", os.path.join(SCRIPTS, script), *args], check=True)

JOBS = {   # 同一個主機的請求放在同一串，依序執行
    "twse": [("fetch_taiex.py", "2013-01", "2015-01", f"{OUT}/taiex.csv"),
             ("fetch_turnover.py", "2013-01", "2017-06", f"{OUT}/turnover.csv")],
    "tpex": [("fetch_tpex.py", "2013-01", "2017-06", f"{OUT}/tpex_pre.csv")],
    "taifex": [("fetch_taifex.py", "pc", "2013-01", "2017-06", f"{OUT}/taifex_pc.csv")],
}
errors = []
def worker(name, jobs):
    for job in jobs:
        try: run(*job)
        except Exception as e: errors.append(f"{name} {job[0]}: {e}")

FM = "https://api.finmindtrade.com/api/v4/data"
def finmind(dataset, data_id=None, start="2013-01-01", end="2017-06-30"):
    url = f"{FM}?dataset={dataset}&start_date={start}&end_date={end}" + (f"&data_id={data_id}" if data_id else "")
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=120) as r:
        j = json.load(r)
    rows = j.get("data") or []
    if j.get("status") != 200 or not rows: raise RuntimeError(f"FinMind {dataset}: {j.get('msg')}")
    time.sleep(1)
    return rows

def write(path, header, rows):
    with open(path, "w", newline="") as f:
        w = csv.writer(f); w.writerow(header); w.writerows(sorted(rows))
    print(f"{os.path.basename(path)}: {len(rows)} 列，{rows and min(r[0] for r in rows)} … {rows and max(r[0] for r in rows)}", flush=True)

def finmind_all():
    try:
        by = collections.defaultdict(dict)                                    # 同 update_data.fm_margin
        for r in finmind("TaiwanStockTotalMarginPurchaseShortSale"):
            if r["name"] == "MarginPurchaseMoney": by[r["date"]]["a"] = r["TodayBalance"]
            if r["name"] == "MarginPurchase": by[r["date"]]["u"] = r["TodayBalance"]
        write(f"{OUT}/margin.csv", ["date", "margin_units", "margin_amount"], [[k, v.get("u"), v.get("a")] for k, v in by.items()])
        write(f"{OUT}/foreign_inst.csv", ["date", "foreign_net"],             # 同 update_data.fm_inst：外資（不含自營）買賣超，元
              [[r["date"], r["buy"] - r["sell"]] for r in finmind("TaiwanStockTotalInstitutionalInvestors") if r["name"] == "Foreign_Investor"])
        write(f"{OUT}/usdtwd.csv", ["date", "usdtwd"], [[r["date"], round((r["spot_buy"] + r["spot_sell"]) / 2, 4)]   # 同 update_data.fm_usd
              for r in finmind("TaiwanExchangeRate", "USD") if r["spot_buy"] and r["spot_sell"] and r["spot_buy"] > 0])
    except Exception as e:
        errors.append(f"finmind: {e}")

threads = [threading.Thread(target=worker, args=(n, j)) for n, j in JOBS.items()] + [threading.Thread(target=finmind_all)]
t0 = time.time()
for t in threads: t.start()
for t in threads: t.join()
print(f"完成，{time.time() - t0:.0f} 秒")
if errors: sys.exit("失敗：\n" + "\n".join(errors))
