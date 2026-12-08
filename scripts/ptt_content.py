"""PTT 畢業文候選與內文讀取（Groq 分析與實驗共用）。

候選 = [心得] 分類、標題只排除空軍與債券的畢業類原文（loss_rules.candidate，2026/12/1 起）＋ 回覆 [心得] 文、標題含畢業類關鍵字的 Re:／Fw: 回文。
「作者自己寫的部分」= 拿掉作者／時間等標頭、引用原文的行（": " 開頭、※ 引述）、推文與簽名檔之後的內文。
PTT 會擋雲端主機，讀內文要在一般網路的電腦上跑；呼叫端自己控制速度（每秒 1 篇）。
"""
import os, re, json, glob, html, time, bisect, collections, datetime as dt, urllib.request, urllib.error
from loss_rules import candidate, CAT

KEYS = ["畢業", "賠光", "歸零", "爆倉", "違約交割", "斷頭", "追繳"]
REPLY = re.compile(r"(Re|RE|Fw|FW)\s*:")
IMG = re.compile(r"https?://(?:i\.)?imgur\.com/\S+|https?://\S+\.(?:jpe?g|png|gif|webp)\b|https?://(?:i\.ibb\.co|ibb\.co|postimg\.cc|i\.postimg\.cc|"
                 r"pbs\.twimg\.com|lh\d\.googleusercontent\.com|photos\.app\.goo\.gl|flic\.kr|www\.flickr\.com|meee\.com\.tw|i\.meee\.com\.tw)/\S+", re.I)
SHORT_LINK = re.compile(r"https?://(?:lurl\.cc|ppt\.cc|reurl\.cc|bit\.ly|tinyurl\.com|pse\.is)/\S+", re.I)
LINK = re.compile(r"https?://\S+")
NUM = [
    re.compile(r"[-−－]\s?\d[\d,\.]*\s?(?:萬|w|W|k|K|元|%|％|億)"),
    re.compile(r"(?:賠|虧|損失|輸|燒|蒸發|噴)[^\d\n]{0,8}?\d[\d,\.]*\s?(?:萬|w|W|k|K|元|%|％|億)"),
    re.compile(r"(?:損益|未實現|已實現|報酬率|虧損|淨值)[^\d\n]{0,6}[-−－]?\s?\d[\d,\.]*\s?(?:萬|w|W|元|%|％)"),
    re.compile(r"\d[\d,\.]*\s?(?:萬|w|W)\s?(?:本金|全部|歸零|賠光|沒了|剩)"),
    re.compile(r"(?:斷頭|追繳)通知|維持率\s?\d"),
    re.compile(r"(?:賠|虧|損失|輸|燒|蒸發)[^\n]{0,8}?[一二兩三四五六七八九十百千]+\s?(?:萬|億|成)"),
    re.compile(r"(?:虧損|損失|賠|輸)[了掉]?\s?\d[\d,]{4,}"),
    re.compile(r"[一二兩三四五六七八九十百千]+\s?萬\s?(?:本金|全部|歸零|賠光|沒了|剩)"),
]
FIRST = re.compile(r"我|小弟|小妹|本人|自己|偶|俺")


def load_posts(D):
    """跟 build_dashboard_data.py 讀同一批 PTT 標題資料。"""
    seen = {}
    for f in [f"{D}/graduation_search.json", f"{D}/creative_search.json"] + glob.glob(f"{D}/kw_*.json") + glob.glob(f"{D}/greed_*.json") + glob.glob(f"{D}/ptt_latest.json"):
        if os.path.exists(f):
            for p in json.load(open(f, encoding="utf-8")): seen[p["id"]] = p
    return seen


CATS = {"心得"}   # 畢業文一定要是 [心得] 分類（2026/11/27 決定）


def candidates(seen):
    """回傳 [(post, 'orig'|'reply')]，新到舊排序。"""
    out = []
    for p in seen.values():
        t = p["title"]
        if REPLY.match(t):
            # 回文：回覆 [心得] 文、標題有畢業類關鍵字
            if any(k in t for k in KEYS) and CAT(REPLY.sub("", t, count=1).strip()) in CATS: out.append((p, "reply"))
        elif candidate(t)[0] and CAT(t) in CATS:
            out.append((p, "orig"))
    out.sort(key=lambda x: -x[0]["ts"])
    return out


def own_text(page):
    m = re.search(r'<div id="main-content"[^>]*>(.*?)<div id="article-polling"', page, re.S) or re.search(r'<div id="main-content"[^>]*>(.*)', page, re.S)
    if not m: return None
    body = m.group(1)
    body = re.sub(r'<div class="article-metaline(?:-right)?">.*?</div>', "", body, flags=re.S)
    body = re.sub(r'<div class="push">.*?</div>', "", body, flags=re.S)
    body = re.sub(r"<a [^>]*>(.*?)</a>", r"\1", body, flags=re.S)
    body = re.sub(r'<div class="richcontent">.*?</div>', "", body, flags=re.S)
    text = html.unescape(re.sub(r"<[^>]+>", "", body))
    text = re.split(r"\n--\n※ 發信站|\n※ 發信站", text)[0]
    own = []
    for ln in text.split("\n"):
        s = ln.strip()
        if s.startswith((":", "：")) or s.startswith(("※ 引述", "※ 文章網址", "※ 編輯")): continue
        own.append(ln)
    return "\n".join(own).strip()


def hints(own, title=""):
    """規則找到的線索：圖片連結、短網址、金額片段、第一人稱。給模型參考，也用來跟模型比對。
    title 只在原文時傳入；回文的標題是原文的，裡面的金額不是回文者的。"""
    imgs = IMG.findall(own)
    shorts = SHORT_LINK.findall(own)
    hosts = sorted({re.sub(r"https?://([^/]+)/.*", r"\1", u) for u in LINK.findall(own)})
    nums = []
    for rx in NUM:
        for m in rx.finditer(own + "\n" + title): nums.append(m.group(0))
    return {"img": len(imgs), "short_links": len(shorts), "hosts": hosts[:6], "nums": list(dict.fromkeys(nums))[:5], "first": bool(FIRST.search(own)), "own_len": len(own)}


def fetch_full(post_id):
    """讀一篇文章；回傳 (status, own_text, pushes)。status: ok / deleted / http NNN / error X。Cloudflare 偶爾回 5xx，等一下再試。
    只有 404 或「已被刪除」頁才算 deleted；讀到的不是文章頁（例如公共 Wi-Fi 的登入頁）回 error parse，下一輪再試，免得被當成刪文。"""
    url = f"https://www.ptt.cc/bbs/Stock/{post_id}.html"
    for i in range(3):
        try:
            page = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=20).read().decode("utf-8", "replace")
            own = own_text(page)
            if own is not None: return "ok", own, pushes(page)
            if "本網頁已被刪除" in page: return "deleted", None, []   # 先試著讀內文：推文裡出現這幾個字的正常文章不會被當成刪文
            if i == 2: return "error parse", None, []
        except urllib.error.HTTPError as e:
            if e.code == 404: return "deleted", None, []
            if e.code < 500 or i == 2: return f"http {e.code}", None, []
        except Exception as e:
            if i == 2: return "error " + type(e).__name__, None, []
        time.sleep(5 * (i + 1))


def fetch(post_id):
    """讀一篇文章；回傳 (status, own_text)。"""
    status, own, _ = fetch_full(post_id)
    return status, own


PUSH = re.compile(r'<div class="push">\s*<span class="[^"]*push-tag">([^<]*)</span>\s*<span class="[^"]*push-userid">([^<]*)</span>'
                  r'\s*<span class="[^"]*push-content">([^<]*)</span>\s*<span class="push-ipdatetime">([^<]*)</span>', re.S)
PUSH_TIME = re.compile(r"(\d{1,2})/(\d{1,2})\s+(\d{1,2}):(\d{2})")


def pushes(page):
    """推文：[(推／噓／→, 內容, 'MM/DD HH:MM')]，推文時間沒有年份。"""
    out = []
    for tag, _uid, content, when in PUSH.findall(page):
        m = PUSH_TIME.search(when)
        out.append((tag.strip(), html.unescape(content).lstrip(":： ").strip(), f"{int(m[1]):02d}/{int(m[2]):02d} {int(m[3]):02d}:{m[4]}" if m else ""))
    return out


def bucket_close(ts, trading_days, tz):
    """文章所屬那一天收齊的時間：下一個交易日 09:00（跟 build_dashboard_data.py 的 09:00 分界一樣）。
    交易日表還沒有的日子，用下一個平日估計（遇到連假會早一點，只會讓推文少看一點）。"""
    cuts = [dt.datetime.combine(d, dt.time(9, 0), tz).timestamp() for d in trading_days]
    k = bisect.bisect_right(cuts, ts)   # 09:00:00 整發的文算當天（跟 build_dashboard_data.py 的 bucket_idx 一樣）
    if 0 < k < len(cuts): return cuts[k]
    t = dt.datetime.fromtimestamp(ts, tz)
    d = t.date() if t.time() < dt.time(9, 0) else t.date() + dt.timedelta(days=1)   # 09:00 前發的文屬於前一個交易日，當天 09:00 就收齊
    while d.weekday() >= 5: d += dt.timedelta(days=1)
    return dt.datetime.combine(d, dt.time(9, 0), tz).timestamp()


def pushes_before(push_list, post_ts, cutoff_ts, tz):
    """只留 cutoff 之前的推文，避免用到當時還看不到的資訊。推文時間沒有年份：用發文年份，算出來早於發文就是隔年。"""
    post = dt.datetime.fromtimestamp(post_ts, tz)
    keep = []
    for tag, text, when in push_list:
        if not when: continue
        mo, d, hh, mm = int(when[:2]), int(when[3:5]), int(when[6:8]), int(when[9:11])
        try:
            t = dt.datetime(post.year, mo, d, hh, mm, tzinfo=tz).timestamp()
            if t < post_ts - 86400: t = dt.datetime(post.year + 1, mo, d, hh, mm, tzinfo=tz).timestamp()
        except ValueError:
            continue
        if t < cutoff_ts: keep.append((tag, text, when))
    return keep


def comment_block(kept, limit=40, max_chars=1500):
    """給模型看的推文摘要：推／噓／→ 各幾則，加上前幾則內容。"""
    n = collections.Counter(tag for tag, _, _ in kept)
    head = f"推 {n.get('推', 0)}、噓 {n.get('噓', 0)}、→ {n.get('→', 0)}（共 {len(kept)} 則）"
    text = "\n".join(f"{tag} {t}" for tag, t, _ in kept[:limit])
    return head, text[:max_chars]
