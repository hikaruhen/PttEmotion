"""國安基金 AI 判斷（nsf_watch.py）的驗證。
data/nsf_overlap.json 是 2026/11/30 從 PTT 標題含「國安」的原文（[新聞] 461 篇、[情報] 12 篇）挑出的 161 篇歷史對照樣本
（進場／退場決議前後、護盤期間外標題談進場的、[情報] 全部，加上抽樣）；負責抓 PTT 的電腦在沒有新文章時每輪判斷 3 篇，
結果存在 data/nsf_labels.json。這支程式比較：
  1. 跟參考標記一致的比例（ref：2026/11/30 用 Claude Haiku 讀同樣內文的判斷，不是標準答案，不一致的要人工看）
  2. 官方護盤期間以外判為進場的文章（誤報）
  3. 每次進場、退場決議當天或隔天，有沒有至少一篇判斷出來
官方期間依財政部／國庫署新聞稿：決議日 13:30 起（會議都在收盤後）到停止日。
用法: python3 -I scripts/nsf_eval.py data
"""
import sys, os, json, collections, datetime as dt

TZ = dt.timezone(dt.timedelta(hours=8))
PERIODS = [("第 7 次", "2020-03-19", "2020-10-12"), ("第 8 次", "2022-07-12", "2023-04-13"),
           ("第 9 次", "2025-04-08", "2026-01-12"), ("第 10 次", "2026-11-06", None)]


def main():
    D = sys.argv[1]
    ov = json.load(open(os.path.join(D, "nsf_overlap.json"), encoding="utf-8"))
    labels = json.load(open(os.path.join(D, "nsf_labels.json"), encoding="utf-8")) if os.path.exists(os.path.join(D, "nsf_labels.json")) else {}
    at = lambda ts: dt.datetime.fromtimestamp(ts, TZ).replace(tzinfo=None)
    start = lambda d: dt.datetime.fromisoformat(d + " 13:30")
    def period(t):
        for n, a, b in PERIODS:
            if start(a) <= t <= (dt.datetime.fromisoformat(b + " 23:59") if b else dt.datetime.max): return n
    done = [(p, labels[p["id"]]) for p in ov if p["id"] in labels and labels[p["id"]].get("status") == "ok"]
    print(f"對照樣本 {len(ov)} 篇，已判斷 {len(done)} 篇（文章被刪的不算）；模型：{dict(collections.Counter(l.get('model') for _, l in done))}")
    if not done: return
    same = sum(1 for p, l in done if l.get("label") == p["ref"])
    print(f"\n1. 跟參考標記一致：{same}/{len(done)}（{same / len(done):.0%}）")
    conf = collections.Counter((p["ref"], l.get("label")) for p, l in done)
    print("   參考 → AI：" + "、".join(f"{a}→{b} {n}" for (a, b), n in sorted(conf.items())))
    for why in sorted({p["why"] for p, _ in done}):
        g = [(p, l) for p, l in done if p["why"] == why]
        print(f"   {why}：{sum(1 for p, l in g if l.get('label') == p['ref'])}/{len(g)}")
    out = [(p, l) for p, l in done if l.get("label") == "entry" and not period(at(p["ts"]))]
    print(f"\n2. 官方護盤期間外判為進場（誤報）：{len(out)} 篇")
    for p, l in out: print(f"   {at(p['ts']):%Y-%m-%d %H:%M} {p['title'][:40]}｜{l.get('reason', '')}")
    print("\n3. 決議當天或隔天判斷出來的第一篇：")
    for n, a, b in PERIODS:
        for kind, d in (("進場", a), ("退場", b)):
            if not d: continue
            s = start(d)
            hit = sorted((at(p["ts"]), p) for p, l in done if l.get("label") == ("entry" if kind == "進場" else "exit") and s <= at(p["ts"]) <= s + dt.timedelta(days=1, hours=10, minutes=29))
            tried = [p for p, l in done if s <= at(p["ts"]) <= s + dt.timedelta(days=1, hours=10, minutes=29)]
            print(f"   {n}{kind}（{d}）：" + (f"{hit[0][0]:%m-%d %H:%M} {hit[0][1]['title'][:36]}" if hit else f"沒有（這段已判斷 {len(tried)} 篇）"))
    diff = [(p, l) for p, l in done if l.get("label") != p["ref"]]
    print(f"\n跟參考標記不一致的 {len(diff)} 篇（要人工看是誰對）：")
    for p, l in diff: print(f"   參考 {p['ref']:5} AI {l.get('label'):5} {at(p['ts']):%Y-%m-%d %H:%M} {p['title'][:36]}｜{l.get('reason', '')}")


if __name__ == "__main__":
    main()
