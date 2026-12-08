"""用 Groq 判斷畢業文候選的內文與推文：是不是作者本人做多後真的賠錢賣出、有沒有依據（虧損金額、截圖，或只附圖時推文對圖上的虧損有反應）。
結果存在 data/loss_labels.json（提示詞改版時全部重判）。
2026/12/1 起（loss-v5）：真的賣出而且賠錢才算（沒賣不算、之前賺過不管；12/2 補：沒寫方向的照其他條件判斷、玩笑文不算），推文當輔助證據。
新文章一出現就先用當時的推文暫時判斷（final=false），所屬那一天收齊（下一個交易日 09:00）後，
再只用收齊前的推文重判一次（final=true，以這次為準），跟歷史參考標記用同一套資訊。
歷史文章由參考標記（data/loss_labels_ref.json，2026/12/1 由 Claude 依 loss-v5 把〔心得〕原文全部重判，裡面記著 cutoff）負責；有這個檔時，
Groq 只判斷 cutoff 之後的新文章，以及 data/loss_overlap.json 列的對照樣本裡的原文（用來量 Groq 跟參考標記的一致率；回文的參考標記沒有照 loss-v5 重判，不拿來比）。

用法: python3 -I scripts/analyze_loss_groq.py data [--max N] [--dry-run] [--ids id1,id2]
  --max N     這一輪最多判斷幾篇（預設 20；免費額度有每日 token 上限，舊文章會分好幾天補完）
  --dry-run   不呼叫 Groq，只印出要送的內容（測試用）
  --overlap-only  只判斷對照樣本（換模型試跑用，搭配 --out 另存，見 scripts/try_model.sh）
  --out PATH  結果存到別的檔案（預設 data/loss_labels.json，網站算分用的就是這個檔）
金鑰與模型：見 groq_client.py（模型記在每筆結果裡）。
新文章優先；遇到 429（額度用完）就停，下一輪再繼續。PTT 會擋雲端主機，要在一般網路的電腦上跑。
"""
import sys, os, json, time, argparse, datetime as dt
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import csv
from ptt_content import load_posts, candidates, fetch_full, hints, bucket_close, pushes_before, comment_block
from groq_client import key, pick_model, chat_json, RateLimited, LIMITS

PROMPT_VERSION = "loss-v5"   # v2：邊界規則；v3：回文不把原文標題的金額當線索；v4：推測或暗示的虧損不算；v5：真的賣出才算、之前賺過不管、推文當輔助、一個月內的虧損
MAX_CHARS = 1800
TZ = dt.timezone(dt.timedelta(hours=8))

SYSTEM = """你是資料標註員，幫忙判斷 PTT 股票版的文章是不是「畢業文」。只根據提供的內容判斷，不要猜測，不確定就降低 confidence。
「畢業文」：作者本人做多（買進股票、ETF、期貨多單、認購權證、買進買權（call）等）之後，真的賣出而且賠錢：認賠、停損、砍倉，或被斷頭、追繳後被迫賣出都算。之前賺過多少不管，只要這次是賠錢賣出就算。
判斷細則：
- 還沒賣：只是套牢、帳面虧損、還在抱、問要不要賣，不管帳面虧多少都不算（exited 填 no）
- 放空賠錢、買進賣權（put）或認售權證、買 VIX 或反向 ETF 等任何看空的部位賠錢：side 填 short
- 多空都做的：寫明做多的那部分賠錢賣出，side 填 long；沒寫明是哪一邊賠錢的，side 填 short
- 沒寫做多還是做空的（例如當沖、期貨或選擇權沒說方向）：side 填 unknown，照其他條件判斷
- 賠錢賣出（或被斷頭）發生在發文前一個月以上（例如隔年才回顧去年的虧損、多年前的舊事）：loss_recent 填 false；抱很久、最近一個月內才賠錢賣出的，loss_recent 填 true；沒寫賣出時間、內容看起來就是最近這次交易的，loss_recent 填 true
- 討論或提問、新聞或轉述別人的虧損、假設語氣、差點出事但沒發生：own_loss 填 false；但作者自稱「不是畢業文」或用提問的方式寫，內文卻明確寫了自己賠錢賣出的，以內文為準
- 推測或暗示的虧損：只說「大勢已去」「很痛」之類、沒寫出賠錢賣出的，own_loss 填 false
- 推文明確戳破只是開玩笑，而且虧損極小（例如推文指出截圖只賣一股、只賠幾十元）：own_loss 填 false；鄉民只是懷疑真假，或虧損並不小的，不算玩笑
- 債券或債券 ETF 的虧損不算（own_loss 填 false）
- 很多筆交易的累計虧損回顧（整年、多年，或當沖好幾個月的總虧損），沒寫出最近一個月內有賠錢賣出：loss_recent 填 false
- 回文只看回文者自己寫的內容；原文標題或引用裡的金額不能當作回文者的依據
依據（evidence）：內文寫出具體的虧損金額或比例填 amount；文字明確寫了自己認賠、停損或被斷頭賣出，並附對帳單或庫存截圖填 screenshot；兩者都有填 both。你看不到圖片內容：只附圖、文字沒明說賠錢賣出的，如果推文明確針對圖上的虧損有反應（例如說賠很多、安慰、說對帳單很慘），own_loss 可以填 true（不算上面說的推測或暗示）、evidence 填 comments；這種文章有沒有賣出看標題（回文不看標題）、內文和推文（例如標題寫停損、推文說認賠得好），看得出來已經賣出 exited 填 yes，看不出來填 unknown。以上都沒有，evidence 填 none。
推文：只提供發文到所屬那一天收齊（下一個交易日早上 9 點）前的推文，當輔助證據，以作者自己寫的內容為主。推文戳破的（例如指出他根本沒賣、這筆其實有賺、圖是假的、損益被遮住）要參考；只看噓文多寡不準，鄉民噓的原因很多。
只輸出一個 JSON 物件，欄位如下：
{"own_loss": true 或 false, "side": "long" 或 "short" 或 "unknown", "exited": "yes" 或 "no" 或 "unknown", "loss_recent": true 或 false, "evidence": "screenshot" 或 "amount" 或 "both" 或 "comments" 或 "none", "amount": "虧損金額或比例的原文，沒有就空字串", "confidence": 0 到 1 的數字, "reason": "30 字內的理由"}"""

def user_msg(post, kind, own, h, cm=("推 0、噓 0、→ 0（共 0 則）", ""), cm_label="下一個交易日 9 點前的推文"):
    t = own if len(own) <= MAX_CHARS else own[:MAX_CHARS] + "…（以下省略）"
    head = (f"標題：{post['title']}\n類型：原文\n" if kind == "orig" else
            f"原文標題（回文者沒有寫這個標題，標題裡的金額或敘述不是回文者的）：{post['title']}\n類型：回文（只看回文者自己寫的部分，引用原文已去掉）\n")
    return (head +
            f"內文中的連結網域：{', '.join(h['hosts']) or '無'}\n"
            f"程式找到的金額片段（僅供參考，可能有誤）：{'、'.join(h['nums']) or '無'}\n"
            f"作者自己寫的內文：\n\"\"\"\n{t}\n\"\"\""
            f"\n{cm_label}：{cm[0]}\n\"\"\"\n{cm[1] or '（沒有）'}\n\"\"\"")

def judge(k, model, post, kind, own, h, cm, cm_label):
    out, tokens = chat_json(k, model, SYSTEM, user_msg(post, kind, own, h, cm, cm_label))
    tf = lambda x: x is True or (isinstance(x, str) and x.strip().lower() == "true")   # 模型偶爾回字串 "false"
    ev = out.get("evidence") if out.get("evidence") in ("screenshot", "amount", "both", "comments", "none") else "none"
    side = out.get("side") if out.get("side") in ("long", "short", "unknown") else "unknown"
    exited = out.get("exited") if out.get("exited") in ("yes", "no", "unknown") else "unknown"
    return {"own_loss": tf(out.get("own_loss")), "side": side, "exited": exited, "loss_recent": tf(out.get("loss_recent")),
            "evidence": ev, "amount": str(out.get("amount") or "")[:40],
            "confidence": round(float(out.get("confidence") or 0), 2), "reason": str(out.get("reason") or "")[:60],
            "tokens": tokens}

def counts(lab):
    """算進畢業文的條件：作者本人賠錢賣出、不是看空的部位（沒寫方向的照算，2026/12/2 站長決定）、一個月內、有依據（金額、截圖，或推文對圖上的虧損有反應）。
    截圖或推文當依據時，內文要真的有圖片或短網址，免得模型把沒附圖的文章說成有截圖。"""
    h = lab.get("hints") or {}
    pic = (h.get("img") or 0) + (h.get("short_links") or 0) > 0
    ev = lab.get("evidence")
    return (lab.get("status") == "ok" and lab.get("own_loss") and lab.get("side") != "short" and lab.get("exited") == "yes"
            and lab.get("loss_recent") and (ev in ("amount", "both") or (ev in ("screenshot", "comments") and pic)))

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("data"); ap.add_argument("--max", type=int, default=20); ap.add_argument("--dry-run", action="store_true"); ap.add_argument("--ids", default="")
    ap.add_argument("--overlap-only", action="store_true"); ap.add_argument("--out", default="")
    a = ap.parse_args()
    out_path = a.out or os.path.join(a.data, "loss_labels.json")
    labels = json.load(open(out_path, encoding="utf-8")) if os.path.exists(out_path) else {}
    cands = candidates(load_posts(a.data))
    ref_path, ov_path = os.path.join(a.data, "loss_labels_ref.json"), os.path.join(a.data, "loss_overlap.json")
    if os.path.exists(ref_path):   # 歷史交給參考標記：只判斷新文章與對照樣本
        cutoff = json.load(open(ref_path, encoding="utf-8")).get("cutoff") or 0
        overlap = set(json.load(open(ov_path, encoding="utf-8"))) if os.path.exists(ov_path) else set()
        cands = [c for c in cands if (c[0]["ts"] >= cutoff and not a.overlap_only) or (c[0]["id"] in overlap and c[1] == "orig")]
    if a.ids: cands = [c for c in cands if c[0]["id"] in set(a.ids.split(","))]
    tdays = [dt.date.fromisoformat(r["date"]) for r in csv.DictReader(open(os.path.join(a.data, "taiex.csv")))]
    now = time.time()
    close = {p["id"]: bucket_close(p["ts"], tdays, TZ) for p, _ in cands}
    closed = {i: c <= now for i, c in close.items()}
    # 沒判斷過或提示詞改版的先判斷（還沒收齊就用當時的推文暫時判斷）；已經暫時判斷過的，等所屬那一天收齊再用收齊前的推文重判
    todo = [(p, kind) for p, kind in cands if p["id"] not in labels or labels[p["id"]].get("prompt_version") != PROMPT_VERSION
            or (closed[p["id"]] and labels[p["id"]].get("final") is False)]
    print(f"候選 {len(cands)} 篇，已判斷 {len(cands) - len(todo)} 篇，這一輪最多判斷 {min(a.max, len(todo))} 篇", flush=True)
    k = None if a.dry_run else key()
    model = "dry-run" if a.dry_run else pick_model(k)
    done = 0
    shown = False
    for p, kind in todo[:a.max]:
        status, own, pl = fetch_full(p["id"]); time.sleep(1)
        lab = {"id": p["id"], "ts": p["ts"], "title": p["title"], "kind": kind, "status": status, "model": model, "prompt_version": PROMPT_VERSION,
               "labeled_at": dt.datetime.now(TZ).strftime("%Y-%m-%d %H:%M")}
        if status == "ok":
            h = hints(own, p["title"] if kind == "orig" else ""); lab["hints"] = h   # 回文不掃標題的金額
            fin = closed[p["id"]]
            kept = pushes_before(pl, p["ts"], close[p["id"]] if fin else now + 60, TZ); cm = comment_block(kept)
            cm_label = "下一個交易日 9 點前的推文" if fin else "到目前為止的推文（還沒收齊，之後會再判斷一次）"
            lab["final"] = fin
            lab["comments"] = {"n": len(kept), "push": sum(t == "推" for t, _, _ in kept), "boo": sum(t == "噓" for t, _, _ in kept)}
            if a.dry_run:
                print("—" * 20, "\n", user_msg(p, kind, own, h, cm, cm_label)[:900]); continue
            res, stop = None, False
            for attempt in range(4):
                try:
                    res = judge(k, model, p, kind, own, h, cm, cm_label); break
                except RateLimited as e:
                    if e.wait > 90 or attempt == 3:   # 每日額度用完（要等很久）：這一輪先停，下一輪再補
                        print(f"Groq 額度用完（要等 {e.wait:.0f} 秒以上），下一輪再繼續", flush=True); stop = True; break
                    print(f"每分鐘額度到了，等 {e.wait:.0f} 秒", flush=True); time.sleep(e.wait + 1)
                except Exception as e:
                    print("判斷失敗，下一輪再試：", p["id"], type(e).__name__, str(e)[:160], flush=True); break
            if stop: break
            if res is None: continue
            lab.update(res)
            if not shown and LIMITS:
                shown = True
                print(f"Groq 額度（{model}）：每天 {LIMITS.get('x-ratelimit-limit-requests', '?')} 次請求（今天還剩 {LIMITS.get('x-ratelimit-remaining-requests', '?')}）、"
                      f"每分鐘 {LIMITS.get('x-ratelimit-limit-tokens', '?')} tokens", flush=True)
            lab["counts"] = bool(counts(lab))
        elif status.startswith(("http", "error")):
            print("讀不到文章，下一輪再試：", p["id"], status, flush=True); continue
        if a.dry_run: continue   # 試跑不存任何結果（包括讀到刪文）
        labels[p["id"]] = lab; done += 1
        tmp = out_path + ".tmp"; json.dump(labels, open(tmp, "w", encoding="utf-8"), ensure_ascii=False, indent=0, sort_keys=True); os.replace(tmp, out_path)
        print(f"{done}. {p['title'][:30]} → {'算' if lab.get('counts') else '不算'}（{lab.get('evidence', lab['status'])}，{lab.get('reason', '')}）", flush=True)
    left = len(todo) - done
    print(f"這一輪判斷 {done} 篇，還有 {left} 篇", flush=True)

if __name__ == "__main__":
    main()
