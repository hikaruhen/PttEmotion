"""國安基金進場／退場偵測。負責抓 PTT 的電腦每輪執行（scripts/collect_ptt.sh），結果存進 repo；
GitHub 看到新事件就開 issue 通知維護者（.github/workflows/nsf-notify.yml、scripts/nsf_notify.py）。

1. 財政部：每 6 小時讀一次「國家金融安定基金訊息 > 新聞稿」列表（約 80 KB，只有國安基金的新聞稿；讀不到就下一輪再試）。
   列表上沒看過的新聞稿，判斷是不是國安基金委員會新的進場／退場決議：
   - 標題是固定寫法：含「啟動安定市場任務」算進場、「停止執行安定市場任務」算退場（2020 年以來 4 次進場、3 次退場一字不差）。
   - 其他標題：連同內文交給 Groq 判斷，判斷是進場或退場就記一筆。跟目前狀態不符的（護盤中又判斷為進場、沒在護盤時
     判斷為退場）也記，但註明 same_state：可能是護盤期間的後續說明，也可能是之前漏抓了一次決議，交給人看原文。
     Groq 不能用時先看標題關鍵字（進場類：啟動、進場、護盤；退場類：停止、退場、結束、出場；含暫不、澄清、將召開、
     繼續、持續等字的不算）：符合狀態轉換的直接記；判斷不出來或跟狀態不符的，等 Groq 恢復再判斷。
     判斷標準的回測：scripts/nsf_mof_eval.py（33 篇歷史新聞稿＋11 篇換過標題的）。
2. PTT：data/ptt_latest.json 裡標題含「國安」的 [新聞]、[情報] 原文（不含 Re:／Fw:），用 Groq 讀內文，判斷是否把
   「國安基金已決議進場或正在護盤」（entry）或「已決議退場」（exit）當成事實報導。每篇只判斷一次，存在 data/nsf_labels.json。
   data/nsf_overlap.json 是驗證用的歷史對照樣本：沒有新文章要判斷時才判斷，用 scripts/nsf_eval.py 看準確度。
3. 事件（data/nsf_watch.json 的 events）：
   - 財政部新聞稿判斷為進場／退場 → 記一筆（註明是固定寫法、AI 還是關鍵字判斷的，跟目前狀態不符也註明），附上同時段 AI 判斷相同的 PTT 文章
   - PTT 文章 24 小時內有 2 篇以上判斷為進場（護盤期間則看退場），6 小時後財政部仍沒有對應的新聞稿 → 記一筆「未經財政部確認」
     （記之前會先重讀一次財政部列表，免得只是還沒輪到讀）
   - 財政部列表超過 12 小時讀不到或解析不出任何一筆，或 Groq 拒絕金鑰 → 記一筆「檢查失效」（恢復後只更新狀態，不另外通知）
   通知只是提醒：確認後再到 build_dashboard_data.py 的 NSF 加一列，網站不會自動加。
第一次執行時：財政部列表上已有的新聞稿只記下、不通知；PTT 只看第一次執行之後發的文章。
財政部新聞稿每一篇的判斷都記在 mof_judged，方便事後檢查。

用法: python3 -I scripts/nsf_watch.py data [--max N] [--no-ai]
  --max N      這一輪最多判斷幾篇 PTT 文章（預設 6；對照樣本一輪最多 3 篇）
  --no-ai      不呼叫 Groq（沒有金鑰時）：財政部新聞稿只看固定寫法與關鍵字
  --now "YYYY-MM-DD HH:MM"、--mof-file PATH   測試用：指定現在時間、改讀存好的財政部列表
"""
import sys, os, re, json, time, html, argparse, datetime as dt, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ptt_content import fetch
from groq_client import key, pick_model, chat_json, RateLimited, AuthError

TZ = dt.timezone(dt.timedelta(hours=8))
MOF_LIST = "https://www.mof.gov.tw/multiplehtml/383"
MOF_EVERY_H, MOF_ALERT_H = 6, 12               # 財政部列表每 6 小時讀一次；超過 12 小時沒讀成功就通知
ENTRY_T = re.compile(r"啟動安定市場任務|決定進場|決議進場")       # 固定寫法
EXIT_T = re.compile(r"停止執行安定市場任務|決定退場|決議退場")
NOT_T = re.compile(r"暫不|不進場|不退場|澄清|將召開|不排除|必要時|是否|繼續|持續")   # 有這些字就不是新的決議
ENTRY_W = re.compile(r"啟動|進場|護盤")                         # Groq 不能用時的關鍵字
EXIT_W = re.compile(r"停止|退場|結束|出場")
CAT = re.compile(r"\s*\[(新聞|情報)\]")        # 只看這兩類原文；Re:／Fw: 的標題開頭不是 [，自然排除
PROMPT_VERSION, MOF_PROMPT_VERSION = "nsf-v1", "nsf-mof-v1"
MAX_CHARS = 1200
GROUP_N, GROUP_H, WAIT_H = 2, 24, 6            # PTT 24 小時內 ≥2 篇、等財政部 6 小時
OVERLAP_PER_ROUND = 3

SYSTEM = """你是資料標註員，判斷 PTT 股票版轉貼的新聞或情報，是否在報導「國安基金（國家金融安定基金）已經決議進場或已經在護盤」。只根據提供的標題與內文判斷，不要依你記得的歷史日期推斷。
標籤三選一：
- "entry"：文章把下列其中一件當成已經發生的事實報導：國安基金管理委員會已決議／授權進場護盤；或國安基金已經進場、正在執行護盤（安定市場）任務。決議當天的快訊、進場期間「國安基金持續護盤／已進場買了什麼」的後續消息都算。
- "exit"：報導國安基金已決議停止護盤、退場，或已出清持股。
- "other"：其他全部，例如預測或猜測（將、可能、最快、待命、備戰、不排除開會、明天開會討論）、有人呼籲國安基金進場、決議暫不進場或否認護盤、只談過去歷次進場的績效或選股而沒有說現在已進場、進場條件說明、「國安」指國家安全、其他無關內容。
以發文當下為準。內文寫「今天開臨時會決議授權進場」就是 entry，即使標題是問句。PTT 標題可能被截斷，以內文的完整標題與內容為準。
只輸出一個 JSON 物件：{"label": "entry" 或 "exit" 或 "other", "confidence": 0 到 1 的數字, "reason": "30 字內的理由"}"""

MOF_SYSTEM = """你是資料標註員，判斷財政部發布的國家金融安定基金（國安基金）新聞稿，是不是在公布國安基金管理委員會「這次新做的進場或退場決定」。只根據提供的標題與內文判斷。
標籤三選一：
- "entry"：委員會這次決議或決定啟動安定市場任務、進場護盤。
- "exit"：委員會這次決議或決定停止執行安定市場任務、退場。
- "other"：其他全部，例如決定繼續執行任務或暫不退場、決定暫不進場、將召開或不排除召開委員會、澄清媒體報導、任務執行情形或績效、進場期間的後續說明、提醒民眾防範詐騙。
只輸出一個 JSON 物件：{"label": "entry" 或 "exit" 或 "other", "confidence": 0 到 1 的數字, "reason": "30 字內的理由"}"""

fmt = lambda t: t.strftime("%Y-%m-%d %H:%M")
parse_t = lambda s: dt.datetime.strptime(s, "%Y-%m-%d %H:%M").replace(tzinfo=TZ)
at = lambda ts: dt.datetime.fromtimestamp(ts, TZ)
ptt_url = lambda pid: f"https://www.ptt.cc/bbs/Stock/{pid}.html"


def load(path, default):
    return json.load(open(path, encoding="utf-8")) if os.path.exists(path) else default


def save(path, obj, **kw):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, **kw); f.write("\n")
    os.replace(tmp, path)   # 寫到一半中斷也不會弄壞舊檔


# ---------- Groq ----------
AI = {}   # 這一輪的 Groq 金鑰與模型：第一次用到時才取得，取不到這一輪就不再試


def groq(a, health, now):
    """回傳 (金鑰, 模型)；這一輪不能用就回傳 None。"""
    if a.no_ai: return None
    if not AI:
        try:
            k = key(); AI.update(k=k, model=pick_model(k))
        except AuthError as e:
            set_health(health, "ai", False, str(e)[:160], now); AI.update(k=None)
        except (Exception, SystemExit) as e:
            print("Groq 這一輪無法使用：", str(e)[:160], flush=True); AI.update(k=None)
    return (AI["k"], AI["model"]) if AI.get("k") else None


def norm(out, tokens):
    try: conf = round(float(out.get("confidence") or 0), 2)
    except (TypeError, ValueError): conf = 0.0
    return {"label": out.get("label") if out.get("label") in ("entry", "exit", "other") else "other",
            "confidence": conf, "reason": str(out.get("reason") or "")[:60], "tokens": tokens}


# ---------- 財政部 ----------
def fixed_kind(t):
    """固定寫法的標題 → "entry"／"exit"；其他 → None"""
    if NOT_T.search(t): return None
    return "entry" if ENTRY_T.search(t) else "exit" if EXIT_T.search(t) else None


def keyword_kind(t):
    """Groq 不能用時看標題關鍵字 → "entry"／"exit"；判斷不出來 → None"""
    if NOT_T.search(t): return None
    return "exit" if EXIT_W.search(t) else "entry" if ENTRY_W.search(t) else None


def mof_releases(page):
    """國安基金新聞稿列表 → [{id, date, title, url, kind}]；kind 是固定寫法的 entry、exit，其他新聞稿是 None"""
    out = []
    for row in page.split("<tr")[1:]:
        a = re.search(r'href="(/singlehtml/383\?cntId=(\w+))"[^>]*?title=([\'"])(.*?)\3', row, re.S)
        d = re.search(r"\b(\d{4}-\d{2}-\d{2})\b", row)   # 發布日期
        if not (a and d): continue
        t = html.unescape(a.group(4)).strip()
        out.append({"id": a.group(2), "date": d.group(1), "title": t, "url": "https://www.mof.gov.tw" + a.group(1), "kind": fixed_kind(t)})
    return out


def read_url(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    return urllib.request.urlopen(req, timeout=30).read().decode("utf-8", "replace")


def read_mof(a):
    return open(a.mof_file, encoding="utf-8").read() if a.mof_file else read_url(MOF_LIST)


def release_text(url):
    """新聞稿內文（純文字）。讀不到就回傳空字串，只用標題判斷。"""
    try:
        page = read_url(url)
    except Exception as e:
        print("讀不到新聞稿內文，只用標題判斷：", type(e).__name__, str(e)[:80], flush=True); return ""
    i = page.find("span-page-title")   # 內文是標題後面的第一個 <article>
    m = re.search(r"<article[^>]*>(.*?)</article>", page[max(i, 0):], re.S)
    if not m: return ""
    t = html.unescape(re.sub(r"<[^>]+>", "", re.sub(r"(?i)<br\s*/?>|</p>", "\n", m.group(1))))
    lines = (re.sub(r"\s+", " ", ln).strip() for ln in t.split("\n"))
    return "\n".join(s for s in lines if s and not re.match(r"(新聞稿)?聯絡(人|電話)", s))   # 文末的聯絡窗口不用給 AI


def judge_mof(k, model, r, text):
    t = text if len(text) <= MAX_CHARS else text[:MAX_CHARS] + "…（以下省略）"
    msg = f"發布日期：{r['date']}\n標題：{r['title']}\n內文：\n\"\"\"\n{t or '（讀不到內文）'}\n\"\"\""
    return norm(*chat_json(k, model, MOF_SYSTEM, msg))


def log_mof(state, r, label, counted, now, **extra):
    """財政部新聞稿每一篇的判斷都記在 mof_judged，方便事後檢查 AI 判斷得對不對。"""
    rec = {k: r[k] for k in ("id", "date", "title", "url")}
    rec.update(label=label, counted=counted, judged_at=fmt(now), **extra)
    state.setdefault("mof_judged", []).append(rec)


def classify(a, state, health, now, r):
    """不是固定寫法的新聞稿：Groq 讀標題與內文判斷，Groq 不能用時看標題關鍵字。判斷是進場或退場就記一筆；
    跟目前狀態不符的（護盤中判進場、沒在護盤判退場）也記，但註明 same_state，不會因為之前漏抓一次就把之後的決議擋掉。
    只看關鍵字時，判斷不出來或跟狀態不符的先不記，等 Groq 判斷（--no-ai 沒有 Groq 可等，照樣記）。
    回傳 (判斷完了沒, 要通知的紀錄或 None)。"""
    ai, res = groq(a, health, now), None
    if ai:
        try:
            res = judge_mof(ai[0], ai[1], r, release_text(r["url"]))
            set_health(health, "ai", True, "", now)
        except AuthError as e:
            set_health(health, "ai", False, str(e)[:160], now); AI["k"] = None
        except Exception as e:   # 包含額度用完（RateLimited）
            print("Groq 判斷財政部新聞稿失敗：", type(e).__name__, str(e)[:120], flush=True)
    if res:
        label = res["label"]
        extra = {"how": "ai", "model": ai[1], "prompt_version": MOF_PROMPT_VERSION, "confidence": res["confidence"], "reason": res["reason"]}
    else:
        label, extra = keyword_kind(r["title"]) or "other", {"how": "keyword"}
        if not a.no_ai and (label == "other" or (label == "entry") == state["active"]):
            print(f"  關鍵字{'判斷不出來' if label == 'other' else '判斷跟目前狀態不符'}，等 Groq 恢復再判斷", flush=True); return False, None
    same = label != "other" and (label == "entry") == state["active"]   # 護盤中又判進場、沒在護盤時判退場
    if same: extra["same_state"] = True
    log_mof(state, r, label, label != "other", now, **extra)
    print(f"  → {label}（{extra.get('reason') or '標題關鍵字'}）"
          + ("" if label == "other" else "，跟目前狀態不符，照樣通知" if same else "，算成新的決議"), flush=True)
    if label == "other": return True, None
    rec = dict(r, kind=label, **extra)
    state["mof"].append(rec); state["active"] = label == "entry"
    return True, rec


def retry_pending(a, state, health, now):
    """先前 Groq 不能用、關鍵字也判斷不出來的財政部新聞稿：這一輪再判斷。回傳算成決議的紀錄。"""
    if not state.get("mof_pending"): return []
    decided, left = [], []
    for r in state.pop("mof_pending"):
        print("再判斷一次財政部新聞稿：", r["date"], r["title"], flush=True)
        done, rec = classify(a, state, health, now, r)
        if rec: decided.append(rec)
        if not done: left.append(r)
    if left: state["mof_pending"] = left
    return decided


def check_mof(a, state, health, now, force=False):
    """每 6 小時（或 force）讀一次財政部列表，判斷沒看過的新聞稿。回傳 (這一輪讀了沒, 算成決議的紀錄)。"""
    ok_at = state.get("mof_ok")
    if not force and ok_at and now - parse_t(ok_at) < dt.timedelta(hours=MOF_EVERY_H, minutes=-10):
        print(f"財政部列表：{ok_at} 讀過，每 {MOF_EVERY_H} 小時讀一次", flush=True); return False, []
    try:
        rels = mof_releases(read_mof(a))
        err = "" if rels else "列表讀得到，但解析不出任何新聞稿（網頁格式可能改了）"
    except Exception as e:
        rels, err = [], f"讀不到列表：{type(e).__name__} {str(e)[:120]}"
    if err:
        print("財政部：", err, "（下一輪再試）", flush=True)
        if now - parse_t(ok_at or state["since"]) >= dt.timedelta(hours=MOF_ALERT_H):
            set_health(health, "mof", False, err, now)
        return True, []
    state["mof_ok"] = fmt(now); set_health(health, "mof", True, "", now)
    print(f"財政部國安基金新聞稿：列表 {len(rels)} 筆", flush=True)
    if not state["baseline"]:   # 第一次：列表上已有的只記下、不通知
        state["mof"] = [dict(r, how="fixed") for r in sorted(rels, key=lambda r: r["date"]) if r["kind"]]
        state["mof_seen"] = sorted(r["id"] for r in rels); state["baseline"] = True
        if state["mof"]: state["active"] = state["mof"][-1]["kind"] == "entry"
        print(f"第一次讀到財政部列表：記下 {len(rels)} 筆（進場／退場 {len(state['mof'])} 筆），"
              f"{'目前護盤中' if state['active'] else '目前沒有護盤'}；之後的才判斷、通知", flush=True)
        return True, []
    if "mof_seen" not in state:   # 舊版狀態檔只記進場／退場：開始偵測那天以前發布的都當成看過
        state["mof_seen"] = sorted({r["id"] for r in rels if r["date"] < state["since"][:10]} | {r["id"] for r in state["mof"]})
    seen = set(state["mof_seen"])
    fresh = sorted((r for r in rels if r["id"] not in seen), key=lambda r: r["date"])
    if not fresh: return True, []
    state["mof_seen"] = sorted(seen | {r["id"] for r in fresh})
    decided = []
    for r in fresh:
        print("財政部新的國安基金新聞稿：", r["date"], r["title"], flush=True)
        if r["kind"]:
            log_mof(state, r, r["kind"], True, now, how="fixed")
            rec = dict(r, how="fixed"); state["mof"].append(rec); state["active"] = r["kind"] == "entry"
            decided.append(rec); continue
        done, rec = classify(a, state, health, now, r)
        if rec: decided.append(rec)
        if not done: state.setdefault("mof_pending", []).append(r)
    return True, decided


# ---------- PTT ＋ Groq ----------
def user_msg(p, text):
    t = text if len(text) <= MAX_CHARS else text[:MAX_CHARS] + "…（以下省略）"
    return (f"發文時間：{fmt(at(p['ts']))}\n"
            f"PTT 標題（可能被截斷，以內文的完整標題為準）：{p['title']}\n"
            f"內文：\n\"\"\"\n{t}\n\"\"\"")


def judge(k, model, p, text):
    return norm(*chat_json(k, model, SYSTEM, user_msg(p, text)))


def run_ai(a, labels, new, overlap, health, now):
    """判斷還沒判斷過的文章：新文章優先，沒有新文章時才判斷對照樣本。回傳這一輪判斷的篇數。"""
    todo = [p for p in new if p["id"] not in labels]
    left_ov = [p for p in overlap if p["id"] not in labels]
    batch = (todo or left_ov[:OVERLAP_PER_ROUND])[:a.max]
    print(f"PTT 國安文章：新文章待判斷 {len(todo)} 篇，對照樣本還有 {len(left_ov)} 篇，"
          + ("沒有 Groq 金鑰，這一輪不判斷" if a.no_ai else f"這一輪判斷 {len(batch)} 篇"), flush=True)
    if not batch or a.no_ai: return 0
    ai = groq(a, health, now)
    if not ai: return 0
    k, model = ai
    done = 0
    for p in batch:
        status, text = fetch(p["id"]); time.sleep(1)
        lab = {"id": p["id"], "ts": p["ts"], "title": p["title"], "status": status, "model": model, "prompt_version": PROMPT_VERSION,
               "labeled_at": fmt(now)}
        if status == "ok":
            res = None
            for attempt in range(4):
                try:
                    res = judge(k, model, p, text); break
                except RateLimited as e:
                    if e.wait > 90 or attempt == 3:   # 每日額度用完：下一輪再補
                        print(f"Groq 額度用完（要等 {e.wait:.0f} 秒以上），下一輪再繼續", flush=True); return done
                    print(f"每分鐘額度到了，等 {e.wait:.0f} 秒", flush=True); time.sleep(e.wait + 1)
                except AuthError as e:
                    set_health(health, "ai", False, str(e)[:160], now); AI["k"] = None; return done
                except Exception as e:
                    print("判斷失敗，下一輪再試：", p["id"], type(e).__name__, str(e)[:160], flush=True); break
            if res is None: continue
            lab.update(res)
            set_health(health, "ai", True, "", now)
        elif status.startswith(("http", "error")):
            print("讀不到文章，下一輪再試：", p["id"], status, flush=True); continue
        labels[p["id"]] = lab; done += 1
        save(a.labels_path, labels, indent=0, sort_keys=True)
        print(f"  {p['title'][:34]} → {lab.get('label', lab['status'])}（{lab.get('reason', '')}）", flush=True)
    return done


# ---------- 狀態與事件 ----------
WENT_BAD = []   # 這一輪從正常變成失效的檢查，存檔前各記一筆事件


def set_health(health, part, ok, msg, now):
    """只在狀態改變時更新（避免每輪都改檔）。"""
    if health.get(part, {"ok": True}).get("ok") == ok: return
    health[part] = {"ok": ok, "since": fmt(now), "message": msg}
    print(f"{'恢復' if ok else '失效'}：{part} {msg}", flush=True)
    if not ok: WENT_BAD.append(part)


def add_event(state, ev):
    if any(e["key"] == ev["key"] for e in state["events"]): return False
    state["events"].append(ev)
    print("新事件：", ev["key"], ev.get("title", ""), flush=True)
    return True


def brief(lab):
    return {"id": lab["id"], "time": fmt(at(lab["ts"])), "title": lab["title"], "reason": lab.get("reason", ""), "url": ptt_url(lab["id"])}


def mof_events(state, decided, judged, now):
    """財政部新聞稿算成的決議 → 事件，附上同時段 AI 判斷相同的 PTT 文章。"""
    for r in decided:
        d = dt.date.fromisoformat(r["date"])
        sup = [brief(l) for l in sorted(judged, key=lambda l: l["ts"]) if l.get("label") == r["kind"] and at(l["ts"]).date() >= d - dt.timedelta(days=1)]
        ev = {"key": f"mof-{r['id']}", "kind": r["kind"], "source": "mof", "how": r["how"], "date": r["date"], "title": r["title"], "url": r["url"],
              "ptt": sup, "found_at": fmt(now)}
        ev.update({k: r[k] for k in ("confidence", "reason", "same_state") if k in r})
        add_event(state, ev)


def ptt_candidate(state, judged, now):
    """只有 PTT：24 小時內 ≥2 篇、第一篇 6 小時後財政部仍沒有對應的新聞稿 → (kind, 日期, 文章)；沒有就回傳 None。"""
    kind = "exit" if state["active"] else "entry"
    flagged = sorted((l for l in judged if l.get("label") == kind), key=lambda l: l["ts"])
    for p in flagged:
        group = [q for q in flagged if p["ts"] <= q["ts"] <= p["ts"] + GROUP_H * 3600]
        if len(group) < GROUP_N: continue
        if now < at(p["ts"]) + dt.timedelta(hours=WAIT_H): return None
        d0 = at(p["ts"]).date()
        near = lambda s, days: abs((dt.date.fromisoformat(s) - d0).days) <= days
        if any(r["kind"] == kind and near(r["date"], 1) for r in state["mof"]): continue
        if any(e["kind"] == kind and near(e["date"], 3) for e in state["events"]): continue
        return kind, d0, group
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("data"); ap.add_argument("--max", type=int, default=6); ap.add_argument("--no-ai", action="store_true")
    ap.add_argument("--now", default=""); ap.add_argument("--mof-file", default="")
    a = ap.parse_args()
    D = a.data
    now = parse_t(a.now) if a.now else dt.datetime.now(TZ)
    a.labels_path, state_path = os.path.join(D, "nsf_labels.json"), os.path.join(D, "nsf_watch.json")
    labels = load(a.labels_path, {})
    state = load(state_path, None)
    before = json.dumps(state, ensure_ascii=False, sort_keys=True)
    if state is None:   # 第一次：從現在開始看；財政部列表第一次讀到時，上面已有的新聞稿只記下、不通知
        state = {"since": fmt(now), "active": False, "baseline": False, "mof": [], "events": [], "health": {}}
    health = state["health"]

    # 1. 財政部：先前沒判斷完的再判斷；列表每 6 小時讀一次
    decided = retry_pending(a, state, health, now)
    tried, more = check_mof(a, state, health, now)
    decided += more

    # 2. PTT ＋ AI
    latest = load(os.path.join(D, "ptt_latest.json"), [])
    new = sorted((p for p in latest if CAT.match(p["title"]) and "國安" in p["title"]), key=lambda p: -p["ts"])
    ids = {p["id"] for p in new}
    overlap = [p for p in load(os.path.join(D, "nsf_overlap.json"), []) if p["id"] not in ids]
    run_ai(a, labels, new, overlap, health, now)

    since = parse_t(state["since"])
    ov_ids = {p["id"] for p in overlap}
    judged = [l for l in labels.values() if l.get("status") == "ok" and l["id"] not in ov_ids and at(l["ts"]) >= since]

    # 3a. 財政部的進場／退場決議
    mof_events(state, decided, judged, now)

    # 3b. 只有 PTT：記事件前，這一輪還沒讀過財政部列表就先重讀一次
    cand = ptt_candidate(state, judged, now)
    if cand and not tried:
        mof_events(state, check_mof(a, state, health, now, force=True)[1], judged, now)
        cand = ptt_candidate(state, judged, now)
    if cand:
        kind, d0, group = cand
        add_event(state, {"key": f"ptt-{d0.isoformat()}-{kind}", "kind": kind, "source": "ptt", "date": d0.isoformat(),
                          "title": f"PTT 文章判斷國安基金{'已決議進場' if kind == 'entry' else '已決議退場'}，財政部尚未公告",
                          "ptt": [brief(q) for q in group], "found_at": fmt(now)})

    for part in WENT_BAD:   # 檢查從正常變成失效的那一輪記一筆
        h = health[part]
        add_event(state, {"key": f"health-{part}-{h['since'].replace(' ', '-').replace(':', '')}", "kind": "health", "source": part, "date": h["since"][:10],
                          "title": {"mof": f"財政部國安基金新聞稿列表超過 {MOF_ALERT_H} 小時讀不到", "ai": "Groq 拒絕金鑰，國安基金相關文章無法用 AI 判斷"}[part],
                          "message": h.get("message", ""), "found_at": fmt(now)})

    if json.dumps(state, ensure_ascii=False, sort_keys=True) != before:
        save(state_path, state, indent=1)
    print(f"國安基金：{'護盤中' if state['active'] else '沒有護盤'}；事件共 {len(state['events'])} 筆", flush=True)


if __name__ == "__main__":
    main()
