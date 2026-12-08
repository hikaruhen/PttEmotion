"""用 Groq 判斷〔創作〕原文是不是創作作品（creative-v2，2026/12/7 站長決定）：
歌詞、詩詞、故事、梗圖這類作品都算，看多、看空都算；發在股票版就當成跟股市有關，內容沒寫到股市的、照貼別人的作品也算。
自製程式、App、網站、廣告、教學、分析評論這類不是作品的不算。同一天稍早的 creative-v1 另外要求內容跟股市有關，站長決定拿掉；
market 欄位仍記錄內容有沒有直接寫到股市，只做參考，不影響算不算。
結果存在 data/creative_labels.json（提示詞改版時全部重判）；哪些算進創作文見 creative_rules.py。
歷史文章由參考標記（data/creative_labels_ref.json，2026/12/7 由 Claude 判讀）負責；Groq 只判斷參考標記裡沒有的文章（新文章），
以及 data/creative_overlap.json 列的對照樣本（用來量 Groq 跟參考標記的一致率，不影響網站）。
只看作者自己寫的內文、不看推文：是不是作品看內文就知道，也不會用到發文之後才有的資訊，所以文章一出現就判斷一次，不用像畢業文那樣等那一天收齊再重判。

用法: python3 -I scripts/analyze_creative_groq.py data [--max N] [--dry-run] [--ids id1,id2] [--overlap-only] [--out PATH] [--eval]
  --max N     這一輪最多判斷幾篇（預設 10）
  --dry-run   不呼叫 Groq，只印出要送的內容（測試用）
  --overlap-only  只判斷對照樣本（換模型試跑用，搭配 --out 另存）
  --out PATH  結果存到別的檔案（預設 data/creative_labels.json，網站算分用的就是這個檔）
  --eval      不判斷，只印出 Groq 結果跟參考標記的一致率（對照樣本）
金鑰與模型：見 groq_client.py（模型記在每筆結果裡）。新文章優先；遇到 429（額度用完）就停，下一輪再繼續。PTT 會擋雲端主機，要在一般網路的電腦上跑。
"""
import sys, os, json, time, argparse, collections, datetime as dt
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ptt_content import load_posts, fetch_full, hints
from creative_rules import is_creative, counts, SINCE
from groq_client import key, pick_model, chat_json, RateLimited, LIMITS

PROMPT_VERSION = "creative-v2"
MAX_CHARS = 1200   # 2019/3–2026/12 的〔創作〕原文，95% 在 1,200 字以內
KINDS = ("work", "tool", "ad", "other")
TZ = dt.timezone(dt.timedelta(hours=8))

SYSTEM = """你是資料標註員，判斷 PTT 股票版〔創作〕分類的文章是不是創作作品。只根據提供的內容判斷，不要猜測，不確定就降低 confidence。
kind 填文章的類型：
- work：創作作品，例如改編或自己寫的歌詞、詩詞、對聯、順口溜、故事、小說、寓言、劇本、對話、笑話、諷刺短文、梗圖、漫畫、插畫、影片、音樂（用 AI 生成的也算）。抒發心情、自嘲、嘲諷、搞笑都算，看多、看空都算，內容沒寫到股市的也算；只照貼別人的歌詞、詩或影片、沒有改編的也算。
- tool：介紹、分享或更新自己做的程式、App、網站、網頁、瀏覽器外掛、聊天機器人、試算表、看盤或回測工具，或教人怎麼做這些工具。
- ad：廣告或宣傳：推銷產品、服務、課程、社群、頻道或活動，抽獎、送點數、送權限、徵求試用；宣傳自己的書或小說、內文只有介紹和連結的也算。
- other：其他不是作品的文章：分析、評論、心得、教學、提問、討論、新聞、公告，或持股、排名這類資料變化的影片或圖表（資料整理）。
market 填內容有沒有直接寫到股市：主題是股市、個股、產業、大盤漲跌、投資或交易、賺賠、投資人的處境或心情，或關稅、利率這類經貿政策，填 true；沒有直接寫到的（例如感情、工作、日常生活、政治、戰爭）填 false。kind 不是 work 也照內容填。
判斷細則：
- 以作品為主、附上自己的影片、音樂或網頁連結（例如 MV、AI 生成的歌），kind 填 work。
- 用作品的形式包裝工具或產品宣傳（例如用一首歌介紹自己的 App），以宣傳為主的填 tool 或 ad。
- 評論或分析就算用了比喻、口語或幽默，主旨是表達看法、分析盤勢的，填 other；寫成故事、寓言、諷刺短文或對話的，填 work。內容同時有作品和分析的，看哪一部分是主體。
- 內文主要是圖片或影片連結、看不到內容的：從標題和內文的說明文字判斷；看得出是梗圖、漫畫、影片或歌曲作品的填 work，看不出來的照標題判斷並降低 confidence。
只輸出一個 JSON 物件，欄位如下：
{"kind": "work" 或 "tool" 或 "ad" 或 "other", "market": true 或 false, "confidence": 0 到 1 的數字, "reason": "30 字內的理由"}"""


def user_msg(post, own, h):
    t = own if len(own) <= MAX_CHARS else own[:MAX_CHARS] + "…（以下省略）"
    return (f"標題：{post['title']}\n"
            f"內文中的連結網域：{', '.join(h['hosts']) or '無'}；圖片連結 {h['img']} 個\n"
            f"作者自己寫的內文：\n\"\"\"\n{t}\n\"\"\"")


def judge(k, model, post, own, h):
    out, tokens = chat_json(k, model, SYSTEM, user_msg(post, own, h))
    kind = str(out.get("kind") or "").strip().lower()
    if kind not in KINDS: raise ValueError(f"kind 不是 {'/'.join(KINDS)}：{kind!r}")
    market = out.get("market") is True or (isinstance(out.get("market"), str) and out["market"].strip().lower() == "true")   # 模型偶爾回字串
    return {"kind": kind, "market": market, "confidence": round(float(out.get("confidence") or 0), 2),
            "reason": str(out.get("reason") or "")[:60], "tokens": tokens}


def load_json(path, default):
    return json.load(open(path, encoding="utf-8")) if os.path.exists(path) else default


def evaluate(labels, rows, ids):
    """對照樣本裡 Groq 跟參考標記的一致率：算不算（照現在的 counts() 重算）、類型、內容有沒有直接寫到股市"""
    both = [i for i in ids if i in rows and (labels.get(i) or {}).get("status") == "ok" and rows[i].get("status") == "ok"]
    if not both: print("對照樣本還沒有 Groq 結果"); return
    same = lambda f: sum(f(labels[i]) == f(rows[i]) for i in both)
    versions = collections.Counter(labels[i].get("prompt_version") for i in both)
    print(f"對照樣本 {len(ids)} 篇，Groq 判斷過 {len(both)} 篇（提示詞 {dict(versions)}）：算不算一致 {same(counts)}、"
          f"類型一致 {same(lambda r: r.get('kind'))}、有沒有寫到股市一致 {same(lambda r: r.get('market'))}")
    print("參考標記（列）× Groq（欄）：", dict(collections.Counter((rows[i].get("kind"), labels[i].get("kind")) for i in both)))
    for i in both:
        if counts(labels[i]) != counts(rows[i]):
            print(f"  不一致 {i} {rows[i]['title'][:28]}｜參考 {rows[i].get('kind')}/{rows[i].get('market')}｜Groq {labels[i].get('kind')}/{labels[i].get('market')}：{labels[i].get('reason', '')}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("data"); ap.add_argument("--max", type=int, default=10); ap.add_argument("--dry-run", action="store_true"); ap.add_argument("--ids", default="")
    ap.add_argument("--overlap-only", action="store_true"); ap.add_argument("--out", default=""); ap.add_argument("--eval", action="store_true")
    a = ap.parse_args()
    out_path = a.out or os.path.join(a.data, "creative_labels.json")
    labels = load_json(out_path, {})
    rows = load_json(os.path.join(a.data, "creative_labels_ref.json"), {}).get("rows", {})
    overlap = load_json(os.path.join(a.data, "creative_overlap.json"), [])
    if a.eval: evaluate(labels, rows, overlap); return
    ov = set(overlap)
    # 參考標記沒有的〔創作〕原文（新文章）＋對照樣本；新到舊
    cands = sorted((p for p in load_posts(a.data).values() if is_creative(p["title"]) and p["ts"] >= SINCE
                    and ((p["id"] not in rows and not a.overlap_only) or p["id"] in ov)), key=lambda p: -p["ts"])
    if a.ids: cands = [p for p in cands if p["id"] in set(a.ids.split(","))]
    todo = [p for p in cands if p["id"] not in labels or labels[p["id"]].get("prompt_version") != PROMPT_VERSION]
    print(f"創作文候選 {len(cands)} 篇，已判斷 {len(cands) - len(todo)} 篇，這一輪最多判斷 {min(a.max, len(todo))} 篇", flush=True)
    k = None if a.dry_run else key()
    model = "dry-run" if a.dry_run else (pick_model(k) if todo else "")
    done, shown = 0, False
    for p in todo[:a.max]:
        status, own, _ = fetch_full(p["id"]); time.sleep(1)
        lab = {"id": p["id"], "ts": p["ts"], "title": p["title"], "status": status, "model": model, "prompt_version": PROMPT_VERSION,
               "labeled_at": dt.datetime.now(TZ).strftime("%Y-%m-%d %H:%M")}
        if status == "ok":
            h = hints(own)
            lab["hints"] = {"img": h["img"], "hosts": h["hosts"], "own_len": h["own_len"]}
            if a.dry_run:
                print("—" * 20, "\n", user_msg(p, own, h)[:900]); continue
            res, stop = None, False
            for attempt in range(4):
                try:
                    res = judge(k, model, p, own, h); break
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
        elif status.startswith(("http", "error")):
            print("讀不到文章，下一輪再試：", p["id"], status, flush=True); continue
        if a.dry_run: continue   # 試跑不存任何結果（包括讀到刪文）
        lab["counts"] = counts(lab)
        labels[p["id"]] = lab; done += 1
        tmp = out_path + ".tmp"; json.dump(labels, open(tmp, "w", encoding="utf-8"), ensure_ascii=False, indent=0, sort_keys=True); os.replace(tmp, out_path)
        print(f"{done}. {p['title'][:30]} → {'算' if lab['counts'] else '不算'}（{lab.get('kind', status)}，{lab.get('reason', '')}）", flush=True)
    print(f"這一輪判斷 {done} 篇，還有 {len(todo) - done} 篇", flush=True)


if __name__ == "__main__":
    main()
