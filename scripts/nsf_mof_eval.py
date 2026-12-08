"""財政部國安基金新聞稿判斷的回測：把 data/nsf_mof_sample.json 的樣本照正式版的方式（scripts/nsf_watch.py 的 judge_mof：
同一份 MOF_SYSTEM，發布日期＋標題＋內文前 1200 字）交給 Groq 判斷，對照正確答案。改了 MOF_SYSTEM 或換模型後重跑。

樣本（2026/12/1 從財政部「國家金融安定基金訊息 > 新聞稿」列表抓的）：
- items：列表上全部 33 篇。正確答案是 2020 年以來 4 次進場、3 次退場，其他都不是決議
  （列表日期 2014-12-18 的 4 篇是 2012–2013 年的舊稿：澄清、例會、決定繼續執行）。
- reworded：7 篇決議和 4 篇容易誤判的新聞稿，標題換成別的寫法、內文不動，測標題不是固定寫法時抓不抓得到。
2026/12/1 的結果：qwen3.8-27b 44 篇全對；gpt-oss-120b 7 次決議都抓到，但 33 篇裡有 4 篇說明或澄清被判成決議，換標題的錯 1 篇。

用法: python3 -I scripts/nsf_mof_eval.py data [--model 模型] [--pause 秒]
  沒指定模型就用正式版會挑的（groq_client.PREFER 裡帳號有的第一個）。約 3 分鐘、3～4 萬 token；每分鐘額度到了會自動等。
"""
import sys, os, json, time, argparse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import nsf_watch as w
from groq_client import key, pick_model, RateLimited, AuthError

NAME = {"entry": "進場", "exit": "退場", "other": "其他", "error": "出錯"}


def judge(k, model, r, text, pause):
    for attempt in range(4):
        try:
            res = w.judge_mof(k, model, r, text)
            time.sleep(pause)
            return res
        except RateLimited as e:
            if e.wait > 300: sys.exit(f"Groq 額度用完（要等 {e.wait:.0f} 秒），之後再跑")
            print(f"  每分鐘額度到了，等 {e.wait:.0f} 秒", flush=True); time.sleep(e.wait + 2)
        except AuthError as e:
            sys.exit(f"Groq 拒絕金鑰：{e}")
        except Exception as e:
            print("  判斷失敗，再試一次：", type(e).__name__, str(e)[:100], flush=True); time.sleep(5)
    return {"label": "error", "confidence": 0, "reason": "試了 4 次都失敗", "tokens": 0}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("data"); ap.add_argument("--model"); ap.add_argument("--pause", type=float, default=2.5)
    a = ap.parse_args()
    sample = json.load(open(os.path.join(a.data, "nsf_mof_sample.json"), encoding="utf-8"))
    k = key()
    try:
        model = a.model or pick_model(k)
    except AuthError as e:
        sys.exit(f"Groq 拒絕金鑰：{e}")
    items = sorted(sample["items"], key=lambda x: x["date"])
    byid = {x["id"]: x for x in items}
    print(f"模型 {model}：判斷 {len(items)} 篇新聞稿，再判斷 {len(sample['reworded'])} 篇換過標題的", flush=True)
    tokens, wrong = 0, []

    # 1. 列表上的新聞稿：AI 每篇都判斷；再依日期照正式版流程（固定寫法直接算，其他看 AI）算會開幾個 issue
    n_dec = sum(x["truth"] != "other" for x in items)
    ai_hit = ai_false = 0
    active, hit, false, same = False, {"entry": 0, "exit": 0}, [], 0
    for x in items:
        res = judge(k, model, x, x["text"], a.pause); tokens += res.get("tokens") or 0
        if res["label"] != x["truth"]: wrong.append((x["date"], x["title"], x["truth"], res))
        ai_hit += x["truth"] != "other" and res["label"] == x["truth"]
        ai_false += x["truth"] == "other" and res["label"] != "other"
        fixed = w.fixed_kind(x["title"])
        label = fixed or res["label"]
        if label not in ("entry", "exit"): continue
        same += not fixed and (label == "entry") == active      # issue 會註明跟目前狀態不符
        if label == x["truth"]: hit[label] += 1
        else: false.append(x["date"])
        active = label == "entry"

    # 2. 換過標題的
    rw = sample["reworded"]
    rw_hit = rw_false = 0
    for v in rw:
        x = byid[v["id"]]
        res = judge(k, model, dict(x, title=v["title"]), x["text"], a.pause); tokens += res.get("tokens") or 0
        if res["label"] != v["truth"]: wrong.append((x["date"], v["title"] + "（換過標題）", v["truth"], res))
        rw_hit += v["truth"] != "other" and res["label"] == v["truth"]
        rw_false += v["truth"] == "other" and res["label"] != "other"

    print("\nAI 判斷錯的：" + ("沒有" if not wrong else ""))
    for date, title, truth, res in wrong:
        print(f"  {date} 正確 {NAME[truth]}／AI {NAME[res['label']]}（信心 {res['confidence']}）{title}：{res['reason']}")
    tot = {t: sum(x["truth"] == t for x in items) for t in ("entry", "exit")}
    print(f"\n{len(items)} 篇新聞稿，AI 單獨判斷：決議抓到 {ai_hit}/{n_dec}，非決議誤判 {ai_false}/{len(items) - n_dec}")
    print(f"照正式版流程：進場 {hit['entry']}/{tot['entry']}、退場 {hit['exit']}/{tot['exit']}，誤報 {len(false)} 篇"
          + (f"（{'、'.join(false)}）" if false else "") + (f"；有 {same} 個 issue 會註明跟目前狀態不符" if same else ""))
    n_rw = sum(v["truth"] != "other" for v in rw)
    print(f"{len(rw)} 篇換過標題的：決議抓到 {rw_hit}/{n_rw}，非決議誤判 {rw_false}/{len(rw) - n_rw}")
    print(f"共用 token：{tokens:,}")


if __name__ == "__main__":
    main()
