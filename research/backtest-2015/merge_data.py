"""把補抓的 2013–2017 資料接到 data/ 原始檔前面，組成研究用的資料夾。不改 data/ 的原始檔。

用法: python3 -I research/backtest-2015/merge_data.py data research/backtest-2015/data research/backtest-2015/work/data

- 補抓的檔案（fetch_extension.py 的輸出）跟原始檔重疊的那個月逐列核對：日期集合與每個欄位都要一樣（數字容許 1e-9 的相對誤差），
  不一樣就停下來，不組資料夾。
- 只把「原始檔第一天之前」的補抓資料接到前面；原始檔第一天以後一律用原始檔。
- 其他檔案（PTT、違約交割、外資期貨、VIX…）在工作資料夾裡是指向 data/ 的符號連結，內容完全相同。
- 最後列出每個檔案的起訖日，以及跟加權指數交易日相比缺了哪些日子。
"""
import sys, os, csv, shutil

SRC, EXT, WORK = sys.argv[1:4]
PAIRS = [   # 工作資料夾裡的檔名、補抓的檔名、原始檔名
    ("taiex.csv", "taiex.csv", "taiex.csv"),
    ("tpex_early.csv", "tpex_pre.csv", "tpex_early.csv"),     # 建置時 tpex_early.csv 與 tpex.csv 一起讀
    ("turnover.csv", "turnover.csv", "turnover.csv"),
    ("taifex_pc.csv", "taifex_pc.csv", "taifex_pc.csv"),
    ("margin.csv", "margin.csv", "margin.csv"),
    ("foreign_inst.csv", "foreign_inst.csv", "foreign_inst.csv"),
    ("usdtwd.csv", "usdtwd.csv", "usdtwd.csv"),
]

def same(a, b):
    if a == b: return True
    try: x, y = float(a), float(b)
    except ValueError: return False
    return abs(x - y) <= 1e-9 * max(1.0, abs(x), abs(y))

if os.path.exists(WORK): shutil.rmtree(WORK)
os.makedirs(WORK)
problems = []
merged = {}
for out_name, ext_name, src_name in PAIRS:
    old = list(csv.DictReader(open(f"{SRC}/{src_name}")))
    new = list(csv.DictReader(open(f"{EXT}/{ext_name}")))
    if list(old[0].keys()) != list(new[0].keys()):
        problems.append(f"{src_name}: 欄位不同 {list(new[0].keys())} vs {list(old[0].keys())}"); continue
    first = min(r["date"] for r in old)
    ext_last = max(r["date"] for r in new)
    old_by = {r["date"]: r for r in old if r["date"] <= ext_last}
    new_by = {r["date"]: r for r in new if r["date"] >= first}
    if set(old_by) != set(new_by):
        problems.append(f"{src_name}: 重疊期間日期不同，只在原始檔 {sorted(set(old_by) - set(new_by))[:5]}，只在補抓 {sorted(set(new_by) - set(old_by))[:5]}")
    diff = [(d, c, old_by[d][c], new_by[d][c]) for d in sorted(set(old_by) & set(new_by)) for c in old[0] if not same(old_by[d][c], new_by[d][c])]
    if diff: problems.append(f"{src_name}: 重疊期間 {len(diff)} 個值不同，例如 {diff[:3]}")
    pre = sorted((r for r in new if r["date"] < first), key=lambda r: r["date"])
    with open(f"{WORK}/{out_name}", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(old[0].keys())); w.writeheader(); w.writerows(pre + old)
    merged[out_name] = pre + old
    print(f"{out_name:18s} 補 {len(pre):4d} 列（{pre[0]['date'] if pre else '-'} … {pre[-1]['date'] if pre else '-'}），"
          f"重疊 {len(set(old_by) & set(new_by)):3d} 天逐欄核對{'一致' if not diff and set(old_by) == set(new_by) else '有差異'}；原始檔從 {first}")
if problems: sys.exit("核對沒過，不組資料夾：\n" + "\n".join(problems))

for name in sorted(os.listdir(SRC)):                  # 其他檔案用符號連結，內容跟 data/ 完全一樣
    if not os.path.exists(f"{WORK}/{name}"):
        os.symlink(os.path.abspath(f"{SRC}/{name}"), f"{WORK}/{name}")

# 缺漏：以加權指數的交易日為準，檢查 2013 起到原始檔第一天之前（補抓的那段）每個檔案少了哪些交易日
cal = [r["date"] for r in merged["taiex.csv"]]
print("\n補抓那段（加權指數交易日為準）的缺漏：")
for out_name, _, src_name in PAIRS[1:]:
    first = min(r["date"] for r in csv.DictReader(open(f"{SRC}/{src_name}")))
    have = {r["date"] for r in merged[out_name]}
    span = [d for d in cal if "2013-01-01" <= d < first]
    miss = [d for d in span if d not in have]
    extra = sorted(d for d in have if d < first and d not in set(cal))
    print(f"  {out_name:18s} {span[0]} … {span[-1]} 共 {len(span)} 個交易日，缺 {len(miss)} 天{('：' + '、'.join(miss[:12]) + ('…' if len(miss) > 12 else '')) if miss else ''}"
          f"{f'；不是加權交易日的 {len(extra)} 天：' + '、'.join(extra[:6]) if extra else ''}")
