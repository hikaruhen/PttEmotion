"""比對 summary.json 改前（現行，2019/1 起）與改後（延伸，2015/1 起），輸出報告用的表格。

用法: python3 -I research/backtest-2015/compare_summary.py research/backtest-2015/out/base research/backtest-2015/out/ext research/backtest-2015/compare.md

每個訊號列四列（研究版才有的訊號沒有「現行」那列）：
  現行      scripts/build_dashboard_data.py 用 data/ 跑出的 summary.json（2019/1/2 起）
  延伸      研究複本用補抓資料跑出的 summary.json（2015/1/5 起）
  2015–18  延伸版裡只算 2015–2018 的事件（summary_split.json；對照組仍是整個 2015 起的期間）
  2019–    延伸版裡只算 2019 起的事件：跟「現行」只差在跌深配對（候選日多了 2015–2018），其他欄位一樣
另外輸出 compare.csv（兩個指數、全部欄位）。
"""
import sys, json, csv, os

BASE, EXT, OUT = sys.argv[1:4]
load = lambda p: json.load(open(p, encoding="utf-8"))["rows"]
base, ext = load(f"{BASE}/summary.json"), load(f"{EXT}/summary.json")
split = load(f"{EXT}/summary_split.json")
research = load(f"{EXT}/summary_research.json")
key = lambda r: (r["signal"], r["index"])
B, E = {key(r): r for r in base}, {key(r): r for r in ext + research}
S = {(r["period"],) + key(r): r for r in split}

COLS = [("n", "事件"), ("n20", "滿20日"), ("ret5", "5 日"), ("ret20", "20 日"), ("ret60", "60 日"), ("excess20", "20 日超額"), ("beat20", "贏過配對"),
        ("excess_dd20", "跌深配對"), ("p20", "p20"), ("p60", "p60"), ("excess60", "60 日超額")]
def fmt(c, v):
    if v is None: return "—"
    if c in ("n", "n20"): return str(v)
    if c in ("p20", "p60"): return "<0.001" if v == 0 else f"{v:.3f}"
    if c == "beat20": return f"{v:.0f}%"
    return f"{v:+.2f}%"

GROUPS = [
    ("落底訊號（市場）", ["vix_high", "pc_high", "foreign", "margin", "default"]),
    ("落底分數與對照", ["combo3", "combo4", "combo5_3", "mkt4_2", "mkt4_3", "bigdrop"]),
    ("PTT 訊號（2019/3 以前沒有資料，延伸不會多事件）", ["dual", "thermo95", "thermo90", "thermo85", "thermo80", "loss", "creative"]),
    ("過熱訊號", ["gcombo4", "gcombo3", "vix_low", "pc_low", "fut_long", "foreign_buy", "margin_up", "turnover", "hot_ptt", "stretch"]),
    ("偏空警示", ["fut_short", "fut_ratio_short", "fut_chg_short"]),
]
lines = []
for ix in ["TAIEX", "TPEx"]:
    lines.append(f"\n### {'加權指數' if ix == 'TAIEX' else '櫃買指數'}（{ix}）\n")
    for title, keys in GROUPS:
        lines.append(f"\n**{title}**\n")
        neg = title in ("過熱訊號", "偏空警示")          # 過熱與偏空：beat 是「跑輸配對」，p 值看「不高於」
        lines.append("| 訊號 | 期間 | " + " | ".join(("跑輸配對" if neg and c == "beat20" else h) for c, h in COLS) + " |")
        lines.append("| :-- | :-- | " + " | ".join("--:" for _ in COLS) + " |")
        for k in keys:
            rows = [("現行 2019–", B.get((k, ix))), ("延伸 2015–", E.get((k, ix))),
                    ("　其中 2015–18", S.get(("2015–2018", k, ix))), ("　其中 2019–", S.get(("2019–", k, ix)))]
            name = (E.get((k, ix)) or B.get((k, ix)) or {}).get("name", k)
            for j, (label, r) in enumerate(rows):
                if r is None: continue
                lines.append(f"| {name if j == 0 or (j == 1 and rows[0][1] is None) else ''} | {label} | " + " | ".join(fmt(c, r.get(c)) for c, _ in COLS) + " |")
open(OUT, "w", encoding="utf-8").write("\n".join(lines).lstrip() + "\n")

fields = ["signal", "name", "index", "version"] + [c for c in base[0] if c not in ("signal", "name", "index", "side", "entry")]
with open(os.path.join(os.path.dirname(OUT), "compare.csv"), "w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore"); w.writeheader()
    for version, rows in [("現行 2019–", base), ("延伸 2015–", ext + research)] + [(f"延伸 {p}", [r for r in split if r["period"] == p]) for p in ("2015–2018", "2019–")]:
        for r in rows: w.writerow({**r, "version": version})
print("wrote", OUT)
