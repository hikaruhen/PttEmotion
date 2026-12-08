"""抓臺灣證交所「市場成交資訊」FMTQIK 的每日成交金額（每月一次請求），存成 CSV: date,turnover
用法: python3 -I fetch_turnover.py 2026-10 2026-11 out.csv
金額單位：元（含零股、盤後定價、鉅額交易，不含拍賣、標購）。成交金額是 0 或負數就報錯，不寫進檔案。
收盤後到約 18:00 之間，當月頁面最新一天是暫定值（註記寫「不含鉅額…」，2026/11/30 比定稿少 2.4%），
這時不寫入那一天，等定稿後下一次更新再補（close_data_missing.sh 會因為缺當天而繼續觸發更新）。"""
import sys, json, time, csv, datetime as dt, urllib.request

start, end, out = sys.argv[1], sys.argv[2], sys.argv[3]          # YYYY-MM YYYY-MM path
y, m = map(int, start.split("-")); ey, em = map(int, end.split("-"))
rows = []
while (y, m) <= (ey, em):
    url = f"https://www.twse.com.tw/rwd/zh/afterTrading/FMTQIK?date={y}{m:02d}01&response=json"
    for attempt in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=30) as r:
                d = json.load(r)
            break
        except Exception as e:
            print(f"{y}-{m:02d} retry {attempt+1}: {e}", flush=True); time.sleep(10)
    else:
        sys.exit(f"failed at {y}-{m:02d}")
    stat = d.get("stat") or ""
    if stat != "OK" and "沒有符合條件的資料" not in stat:     # 「沒有符合條件的資料」是當月還沒有收盤資料；其他訊息都是查詢錯誤
        sys.exit(f"{y}-{m:02d} 證交所回傳：{stat}")
    col = (d.get("fields") or []).index("成交金額") if d.get("data") else None
    data = d.get("data", [])
    if data and any("不含鉅額" in n for n in d.get("notes") or []):   # 最新一天還沒定稿：不寫入
        print(f"{data[-1][0]} 是暫定值（不含鉅額交易），先不寫入", flush=True); data = data[:-1]
    for r in data:
        ry, rm, rd = map(int, r[0].split("/"))
        v = int(r[col].replace(",", ""))
        if v <= 0: sys.exit(f"{r[0]} 成交金額是 {v}")
        rows.append([dt.date(ry + 1911, rm, rd).isoformat(), v])
    print(f"{y}-{m:02d}: {len(data)} days", flush=True)
    m += 1
    if m == 13: y, m = y + 1, 1
    time.sleep(2.5)                       # 證交所有頻率限制，放慢
with open(out, "w", newline="") as f:
    w = csv.writer(f); w.writerow(["date", "turnover"]); w.writerows(rows)
print("saved", len(rows), "rows")
