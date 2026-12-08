"""
編譯 TypeScript、驗證資料並建立 GitHub Pages 靜態頁。

用法: python3 -I scripts/build_site.py dashboard site
輸入: dashboard/layout.html（全部 CSS 與頁首）＋ dashboard/pages/*.html（各頁內容）
輸出: site/index.html（今天）、site/backtest/、site/posts/、site/method/ 各一個 index.html、site/404.html、
      site/data/{daily,events,summary,status,posts,post_days,history,report}.json、版本化資料檔、
      site/assets/、site/card.js、site/card.html、site/og/.target、site/sitemap.xml
"""
import sys, os, shutil, json, hashlib, html, re, subprocess
from pathlib import Path
from urllib.parse import urlparse

SRC, OUT = sys.argv[1], sys.argv[2]
ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / "dashboard" / ".build"
subprocess.run(["node", "scripts/validate-dashboard-data.mjs", str(Path(SRC, "data").resolve())], cwd=ROOT, check=True)
subprocess.run([shutil.which("npm") or "npm", "run", "build"], cwd=ROOT, check=True)

NAMES = ["daily", "events", "summary", "status", "posts", "post_days", "history"]
LAYOUT = Path(SRC, "layout.html").read_text(encoding="utf-8")
# 網站分成五頁（2026/11/29 起分頁，2026/12/3 加了 PTT 趨勢）。id 要跟頁首導覽的 data-page 與 dashboard/src/pages.ts 一致
PAGES = [
    ("index", "", None,
     None),
    ("backtest", "backtest/", "回測",
     "鄉民恐慌溫度、落底訊號、過熱訊號與偏空警示亮燈後，加權指數與櫃買指數 5、20、60 個交易日的報酬，以及每一次事件的明細。回測期間 2015 年起（PTT 訊號與分數 2019 年 3 月起，恐慌溫度與雙重確認 2021 年 3 月起），樣本少，請保守看待。"),
    ("trend", "trend/", "畢業文與創作文趨勢",
     "PTT 股票版畢業／虧損文與創作文近 5 個交易日的篇數走勢，跟平常和過去幾次大跌時比較。"),
    ("sentiment", "sentiment/", "推文多空情緒研究",
     "依文章類型加權的推文多空情緒、資料覆蓋與分類複核。歷史回溯研究，非投資訊號。"),
    ("posts", "posts/", "PTT 文章",
     "PTT 股票版計入鄉民恐慌溫度的創作文、畢業／虧損文，以及過熱文，附發文時間與推文數。"),
    ("method", "method/", "方法與來源",
     "台股落底訊號回測的訊號定義、門檻、資料來源與限制。"),
]
# 舊的單頁連結（例如 /#lb-events?signal=…）在首頁就轉到新頁面；對照同 dashboard/src/pages.ts 的 sectionPages
LEGACY_SECTIONS = {"lb-levels-sec": "backtest/", "lb-bottom": "backtest/", "lb-top": "backtest/", "lb-warn": "backtest/",
                   "lb-events": "backtest/", "lb-posts": "posts/", "lb-notes": "method/"}
SITE_URL = os.environ.get("SITE_URL", "https://hikaruhen.github.io/PttEmotion/")
# 瀏覽人數統計（GoatCounter，不用 cookie）：填上站台代號（<code>.goatcounter.com 的 code）才會啟用；空字串＝不統計
GOATCOUNTER = os.environ.get("GOATCOUNTER", "")
# Google Search Console 驗證（網址前置字元資源，用「HTML 標記」）：填標記 content 的值；空字串＝不加。
# 排程從 repo 的 Actions 變數 GOOGLE_SITE_VERIFICATION 帶進來，見 docs/maintenance.md
GSC_VERIFY = os.environ.get("GOOGLE_SITE_VERIFICATION", "")
# 瀏覽統計（Google Analytics 4，會用 cookie）：評估 ID 本來就會出現在網頁原始碼，直接寫在這裡；設成空字串＝不統計。
# 只在網址的主機是 SITE_URL 的主機時才送出：本機預覽、別人自己架的那份都不會算進來
GA_ID = os.environ.get("GA_MEASUREMENT_ID", "")
assert not GA_ID or re.fullmatch(r"G-[A-Z0-9]+", GA_ID), f"GA_MEASUREMENT_ID 格式不對：{GA_ID!r}"

# ---------- 今日圖卡：連結預覽（og:image）----------
def load(name):
    with open(os.path.join(SRC, "data", f"{name}.json"), encoding="utf-8") as f:
        return json.load(f)

def content_version(contents):
    return hashlib.sha256(contents).hexdigest()[:16]

payloads = {n: load(n) for n in NAMES}
data_files = {n: Path(SRC, "data", f"{n}.json") for n in NAMES}
# 互動區段只用資料內容，同一份內容可跨次部署沿用快取。建置時間另外隨首頁提供。
versioned_data = {n: json.dumps({k: v for k, v in payload.items() if k != "meta"},
                                ensure_ascii=False, separators=(",", ":")).encode()
                  for n, payload in payloads.items()}
data_versions = {n: content_version(contents) for n, contents in versioned_data.items()}
asset_versions = {name: content_version((BUILD / "assets" / filename).read_bytes())
                  for name, filename in {"charts": "charts.js", "card": "card-view.js"}.items()}
dashboard_version = content_version((BUILD / "assets" / "dashboard.js").read_bytes())
status_data = payloads["status"]
status, summary, daily = status_data["rows"], payloads["summary"]["rows"], payloads["daily"]["rows"]
generated = next((item["value"] for item in status_data.get("meta", []) if item["label"] == "產生時間"), None)
CARD = {"status": status, "daily": daily[-1], "summary": [r for r in summary if r["signal"] == "thermo95" and r["index"] == "TAIEX"]}
card_json = json.dumps(CARD, ensure_ascii=False, separators=(",", ":"))
today_json = json.dumps({**CARD, "previous_daily": daily[-2] if len(daily) > 1 else None, "generated_at": generated,
                         "data_versions": data_versions, "asset_versions": asset_versions},
                        ensure_ascii=False, separators=(",", ":"))
# 圖檔固定叫 og/today.png，網址後面加 ?v=（跟著「資料＋畫法」變）：社群網站的預覽快取會換新圖，
# 以前分享出去的連結指向的檔案也一直存在，不會變成破圖
OG_NAME = "og/today.png"
OG_VER = hashlib.sha1(card_json.encode() + (BUILD / "card.js").read_bytes()).hexdigest()[:10]
st = {r["signal"]: r for r in status}
t = st["thermo"]["value"]
levels = [(0, "平常", "<80"), (80, "留意", "80–85"), (85, "偏恐慌", "85–90"), (90, "恐慌", "90–95"), (95, "極度恐慌", "≥95")]
limit, level, level_range = next(row for row in reversed(levels) if t >= row[0])
og_title = f"鄉民恐慌溫度 {t:.1f}（{level}）｜台股落底訊號回測"
dual = st["dual"]
def short_day(iso):   # 同 dashboard/src/signals.ts 的 shortDay：寫明是哪一天
    d = __import__("datetime").date.fromisoformat(iso)
    return f"{d.month}/{d.day}（{'一二三四五六日'[d.weekday()]}）"
dual_today = short_day(dual["asof"]) + (" 同時達標" if dual["value"] == 1 else " 未同時達標")
dual_recent = "近 5 個交易日曾達標" if dual["value"] == 0 and dual["lit5"] == 1 else ""
og_desc = (f"雙重確認（PTT 畢業文、創作文與大盤跌幅）{dual_today}"
           + (f"（{dual_recent}）" if dual_recent else "")
           + f"。收盤資料日 {st['thermo']['asof'].replace('-', '/')}。歷史統計不代表未來，也不是投資建議。")
e = lambda x: html.escape(x, quote=True)

def seed_today(page):
    thermo = st["thermo"]
    date = lambda value: value.replace("-", "/") if value else "無"
    def span(start, end):   # 一波亮燈的期間（同 view.ts 的 LB.span）：開頭是事件明細記的那天，結尾是最後亮燈的那天
        if not end: return "無"
        b, z = date(start), date(end)
        return z if not start or start >= end else b + "–" + (z[5:] if b[:4] == z[:4] else z)
    stamp = "收盤資料日 " + date(thermo["asof"])
    if thermo.get("ptt_asof"):
        stamp += "・PTT 最新發文 " + date(thermo["ptt_asof"][5:])
    stamp = e(stamp)
    posts_end = payloads["post_days"]["latest_window"]["end"]
    ptt_checked = thermo.get("ptt_checked") or generated or ""
    cutoff_pending = ptt_checked < posts_end + " 09:00"
    cutoff = f'<time class="lb-nobr" datetime="{e(posts_end)}T09:00:00+08:00">{e(short_day(posts_end))} 09:00</time>'
    scale = "".join(
        ("<li class=\"is-now\" aria-current=\"true\">" if threshold == limit else "<li>")
        + f'<i class="lamp lamp--bottom" data-s="{"on" if threshold == limit else "off"}" aria-hidden="true"></i>'
        + f"<b>{e(label)}</b><span>{e(bounds)}</span></li>"
        for threshold, label, bounds in levels
    )
    # PTT 趨勢頁「現在」：篇數計入到哪個時間點；之後已收錄、還在等收盤資料的文章（狀態列的 pending）也寫出來
    waiting = [(k, name, (st.get(k) or {}).get("pending") or 0) for k, name in (("creative", "創作文"), ("loss", "畢業／虧損文"))]
    waiting_text = "、".join(f"{name} {n} 篇" + ("（內文待確認）" if k == "loss" else "") for k, name, n in waiting if n)
    ptt_cutoff = ("近 5 個交易日的篇數，" + (f"預計計入至 {cutoff}，篇數仍可能變動。" if cutoff_pending else f"計入至 {cutoff}。")
                  + (f"之後已收錄{waiting_text}，等收盤資料出來才計入（"
                     f'<a href="posts/?post={next(k for k, _, n in waiting if n)}#lb-posts">看待計入的文章</a>）。' if waiting_text else ""))
    values = {
        "stamp": stamp,
        "report-close": e(date(thermo["asof"])),
        "report-ptt": e(date(thermo.get("ptt_asof"))),
        "report-ptt-checked": e(date(thermo.get("ptt_checked")) if thermo.get("ptt_checked") else "尚無記錄"),
        "report-generated": e(date(generated)),
        "thermo-val": f"{t:.1f}",
        "thermo-chip": e(f"{level}（{level_range}）"),
        "thermo-scale": scale,
        "thermo-c5": str(thermo["c5"]),
        "thermo-l5": str(thermo["l5"]),
        "thermo-asof": e("上次 ≥95：" + span(thermo.get("last_event"), thermo["last_lit"])),
        "dual-pill": dual_today,
        "dual-recent": dual_recent,
        "dual-l5": str(dual["l5"]),
        "dual-ch": f'{dual["creative_heat"]:.1f}',
        "dual-dd": f'{dual["dd60"]:.2f}%',
        "dual-last": e("上次達標 " + span(dual.get("last_event"), dual["last_lit"])),
        **{f"dual-check-{key}": "達標" if passed else "未達標" for key, passed in dual.get("checks", {}).items()},
        "sc-score": str(st["score"]["value"]),
        "asof-day": e(short_day(thermo["asof"])),
        "thermo-cutoff": f"本次溫度預計計入至 {cutoff}，溫度仍可能變動。" if cutoff_pending else f"本次溫度計入至 {cutoff}。",
        "ptt-cutoff": ptt_cutoff,
    }
    for key, value in values.items():
        tag = rf'(<(?P<tag>[a-z]+)\b[^>]*\bdata-(?:draw|seed)="{key}"[^>]*>)[^<]*(</(?P=tag)>)'
        page = re.sub(tag, lambda m: m[1] + value + m[3], page)
    page = page.replace(' data-draw="reading-status"', ' hidden data-draw="reading-status"', 1)
    if t >= 90:
        page = page.replace(' data-draw="thermo-chip"', ' data-tone="bottom" data-draw="thermo-chip"', 1)
    if dual["value"] == 1:
        page = page.replace(' data-draw="dual-pill"', ' data-tone="bottom" data-draw="dual-pill"', 1)
    dual_lamp = "on" if dual["value"] else "recent" if dual["lit5"] else "off"
    page = page.replace('data-draw="dual-lamp" data-source="status" data-s="missing"', f'data-draw="dual-lamp" data-source="status" data-s="{dual_lamp}"')
    return page

# 每頁的連結預覽：首頁用今天的溫度當標題；其他頁用頁名與說明，預覽圖都是今天的圖卡
def og_tags(url, title, desc):
    return f"""<meta property="og:type" content="website">
<meta property="og:site_name" content="台股落底訊號回測">
<meta property="og:locale" content="zh_TW">
<meta property="og:url" content="{e(url)}">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:image" content="{e(SITE_URL + OG_NAME + "?v=" + OG_VER)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="{e(og_title)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{e(title)}">
<meta name="twitter:description" content="{e(desc)}">
<meta name="twitter:image" content="{e(SITE_URL + OG_NAME + "?v=" + OG_VER)}">
"""
FONT_CSS = "https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;500;700;900&display=swap"
FONTS = f"""<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="{FONT_CSS}">"""
# 網頁：Noto Sans TC 的設定檔約 135KB（4 種粗細、432 組字型），以前要等它下載完才畫出第一個字。
# 改成背景載入：先用系統字顯示，設定檔到了再換上（字型本身原本就是 display=swap，一樣會先顯示系統字）
FONTS_ASYNC = f"""<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="preload" as="style" href="{FONT_CSS}" id="lb-fonts" onload="this.onload=null;this.rel='stylesheet'">
<noscript><link rel="stylesheet" href="{FONT_CSS}"></noscript>"""
card_js = card_json.replace("</", "<\\/")   # 避免資料裡的 </ 提前結束 <script>
CARD_HTML = f"""<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex">
<title>今日圖卡</title>
{FONTS}
<style>html, body {{ margin: 0; background: #fff; }} canvas {{ display: block; width: 1200px; height: 630px; }}</style>
</head>
<body>
<canvas id="c" width="1200" height="630"></canvas>
<script type="application/json" id="dashboard-today">{card_js}</script>
<script src="card.js"></script>
</body>
</html>
"""

HEAD = """<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
%REDIRECT%<title>%TITLE%</title>
<meta name="description" content="%DESC%">
%SEO%%OG%<meta name="theme-color" content="#e8eaee" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0f1113" media="(prefers-color-scheme: dark)">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Ccircle cx='16' cy='16' r='13' fill='%232456ad'/%3E%3Ccircle cx='16' cy='16' r='5.5' fill='%23fff'/%3E%3C/svg%3E">
%FONTS%
<style>
  /* 版面與配色都在 dashboard/layout.html 裡；這裡只放載入前的底色，避免閃白 */
  html, body { margin: 0; background: #e8eaee; color: #1c1f24; }
  @media (prefers-color-scheme: dark) { html, body { background: #0f1113; color: #e8eaed; } }
  .dash-skeleton { min-height: 120px; }
</style>
<script type="application/json" id="dashboard-today">%TODAY%</script>
<script type="module" src="assets/dashboard.js?v=%DASHBOARD%"></script>
</head>
<body>
"""

FOOT = """
<footer class="site-foot">
  資料產生時間：<span id="site-updated">—</span>（台灣時間）。此為靜態資料副本，沒有啟用原站更新排程。PTT 最新發文時間見頁首。<br>
  <small class="lb-stamp-note" data-report-notice hidden></small>
  資料來源：證交所、櫃買中心、期交所、FinMind、CBOE、PTT 股票版。畢業／虧損文另由 AI 讀內文和推文確認，創作文另由 AI 讀內文確認。程式自動計算，可能有誤；歷史統計不代表未來，<span class="lb-nobr">也不是投資建議。</span>
</footer>
</body>
</html>
"""

HOME_DESC = "查看 PTT 股票版鄉民恐慌溫度，畢業文、創作文與大盤跌幅是否同時達標，以及歷史回測。"

# ---------- 搜尋引擎：canonical、結構化資料、sitemap ----------
# 網站在 triekai.github.io 的子資料夾，主機根目錄不歸這個 repo 管，放不了 robots.txt；sitemap.xml 要到 Search Console 提交
DAY = (generated or "")[:10]
JSON_LD = json.dumps({"@context": "https://schema.org", "@graph": [
    {"@type": "WebSite", "@id": SITE_URL + "#website", "name": "台股落底訊號回測", "alternateName": "PTT 鄉民恐慌溫度",
     "url": SITE_URL, "inLanguage": "zh-Hant", "description": HOME_DESC},
    # Google 資料集搜尋：只寫算得出來的事實，沒有授權條款與作者就不寫
    {"@type": "Dataset", "name": "PTT 鄉民恐慌溫度與台股落底訊號回測資料", "url": SITE_URL, "inLanguage": "zh-Hant",
     "description": "PTT 股票版畢業／虧損文與創作文的篇數換算成鄉民恐慌溫度（0–100），加上市場數據的落底分數、過熱分數與偏空警示，"
                    "以及亮燈後加權指數與櫃買指數 5、20、60 個交易日的報酬回測。平日收盤後自動更新。",
     "keywords": ["PTT", "股票版", "鄉民恐慌溫度", "畢業文", "創作文", "台股", "加權指數", "櫃買指數", "回測"],
     "isAccessibleForFree": True, "temporalCoverage": f"{daily[0]['date']}/{daily[-1]['date']}",
     "spatialCoverage": {"@type": "Place", "name": "台灣"}, **({"dateModified": DAY} if DAY else {}),
     "distribution": [{"@type": "DataDownload", "encodingFormat": "application/json", "contentUrl": SITE_URL + f"data/{n}.json"}
                      for n in ("daily", "events", "summary")]},
]}, ensure_ascii=False, separators=(",", ":"))

def seo_tags(path):
    """每頁都有 canonical（?post= 等參數都算同一頁）；首頁另有 Search Console 驗證與結構化資料"""
    tags = f'<link rel="canonical" href="{e(SITE_URL + path)}">\n'
    if path == "":
        if GSC_VERIFY:
            tags += f'<meta name="google-site-verification" content="{e(GSC_VERIFY)}">\n'
        tags += '<script type="application/ld+json">' + JSON_LD.replace("</", "<\\/") + "</script>\n"
    return tags
REDIRECT = ("<script>(function(){var p=" + json.dumps(LEGACY_SECTIONS, separators=(",", ":"))
            + "[location.hash.slice(1)];if(typeof p==='string')location.replace(p+location.search+location.hash)})()</script>\n")

def relink(page, sub):
    """頁面原始檔的連結都以網站根目錄為準；子資料夾的頁面補上 ../，首頁的 ./#區段 改成頁內連結"""
    def fix(m):
        attr, url = m[1], m[2]
        if not sub:
            return f'{attr}="{url[2:]}"' if url.startswith("./#") else m[0]
        if re.match(r"(#|\?|/|[a-z][a-z0-9+.-]*:)", url):
            return m[0]
        return f'{attr}="../{url[2:] if url.startswith("./") else url}"'
    return re.sub(r'\b(href|src)="([^"]*)"', fix, page)

def assemble(page_id, body):
    layout = LAYOUT.replace(f'data-page="{page_id}"', f'data-page="{page_id}" aria-current="page"', 1)
    if page_id != "index":   # 首頁的 h1 是站名；其他頁的 h1 是頁名
        layout = layout.replace('<h1 class="lb-brand">', '<p class="lb-brand">', 1).replace("</h1>", "</p>", 1)
    return layout + f'\n<main class="lb" id="lb-root" data-page="{page_id}" tabindex="-1">\n' + body + "</main>\n"

stats_head = (f'<script data-goatcounter="https://{GOATCOUNTER}.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>\n'
              if GOATCOUNTER else "")
# GA4：程式在背景載入（async），不擋第一個畫面
ga_host = json.dumps(urlparse(SITE_URL).hostname)
ga_head = (f"<script>(function(){{if(location.hostname!=={ga_host})return;window.dataLayer=window.dataLayer||[];"
           f"window.gtag=function(){{dataLayer.push(arguments)}};gtag('js',new Date());gtag('config','{GA_ID}');"
           f"var s=document.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtag/js?id={GA_ID}';"
           f"document.head.appendChild(s)}})()</script>\n" if GA_ID else "")
stats_head += ga_head
stats_note = ('PttEmotion 研究副本｜原作：<a href="https://github.com/triekai/ptt-indicator">TrieKai / ptt-indicator</a>。'
              '本副本未設定自動更新，資料日期以頁面標示為準。<br>\n  ')
if GA_ID:
    stats_note += ('本站用 Google Analytics 統計瀏覽，會使用 cookie'
                   '（<a href="https://policies.google.com/technologies/partner-sites?hl=zh-TW">Google 如何使用這些資料</a>）。<br>\n  ')
foot = (FOOT.replace("  資料來源：", "  " + stats_note + "資料來源：", 1)
        .replace('<span id="site-updated">—</span>', f'<span id="site-updated">{e((generated or "—").replace("-", "/"))}</span>'))   # 頁尾日期跟全站一樣用斜線
os.makedirs(os.path.join(OUT, "data"), exist_ok=True)
for page_id, path, name, desc in PAGES:
    body = Path(SRC, "pages", f"{page_id}.html").read_text(encoding="utf-8")
    sub = page_id != "index"
    title = f"{name}｜台股落底訊號回測" if sub else "PTT 鄉民恐慌溫度｜台股落底訊號回測"   # 首頁：分頁與搜尋結果也看得到 PTT 的溫度
    head = (HEAD.replace("%REDIRECT%", "" if sub else REDIRECT)
            .replace("%TITLE%", e(title)).replace("%DESC%", e(desc if sub else HOME_DESC)).replace("%SEO%", seo_tags(path))
            .replace("%OG%", og_tags(SITE_URL + path, title if sub else og_title, desc if sub else og_desc))
            .replace("%FONTS%", FONTS_ASYNC).replace("%DASHBOARD%", dashboard_version)
            .replace("%TODAY%", today_json.replace("</", "<\\/")).replace("</head>", stats_head + "</head>"))
    out = Path(OUT, path, "index.html")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(relink(head + seed_today(assemble(page_id, body)) + foot, sub), encoding="utf-8")

# 獨立研究輸出；沒有資料時明確呈現尚未完成，不影響既有訊號的驗證與計算。
sentiment_file = Path(SRC, 'data', 'push_sentiment.json')
if sentiment_file.exists():
    research = json.loads(sentiment_file.read_text(encoding='utf-8'))
    if research.get('version') != 'push-direction-v1' or not isinstance(research.get('daily'), list):
        raise ValueError('推文情緒研究資料格式錯誤')
    shutil.copyfile(sentiment_file, Path(OUT, 'data', 'push_sentiment.json'))
else:
    Path(OUT, 'data', 'push_sentiment.json').write_text(json.dumps({
        'version': 'push-direction-v1', 'daily': [], 'coverage': {}, 'weights': {},
        'models': [], 'examples': [], 'annotation': {},
        'validation': {'classification_complete': False, 'independently_validated': False,
                       'research_ready': False, 'annotation_source': 'none'},
        'research': {'rows': [], 'split_date': None}
    }), encoding='utf-8')

# 找不到的網址：GitHub Pages 對這個網站底下任何找不到的路徑都回這一頁（可能在任何一層），所以用 <base> 讓連結都從網站根目錄算。
# 這頁不載入程式；頁首的資料時間是建置時寫進去的
BASE_PATH = urlparse(SITE_URL).path or "/"
head404 = (HEAD.replace("%REDIRECT%", f'<base href="{e(BASE_PATH)}">\n<meta name="robots" content="noindex">\n')
           .replace("%TITLE%", e("找不到這個頁面｜台股落底訊號回測"))
           .replace("%DESC%", e("找不到這個網址。網站分成今天、回測、PTT 趨勢、PTT 文章、方法與來源五頁。"))
           .replace("%SEO%", "").replace("%OG%", "").replace("%FONTS%", FONTS_ASYNC).replace("</head>", stats_head + "</head>"))
for script in ('<script type="application/json" id="dashboard-today">%TODAY%</script>\n',
               '<script type="module" src="assets/dashboard.js?v=%DASHBOARD%"></script>\n'):
    assert head404.count(script) == 1, script
    head404 = head404.replace(script, "")
body404 = Path(SRC, "pages", "404.html").read_text(encoding="utf-8")
page404 = seed_today(assemble("404", body404)).replace('<a class="lb-skip" href="#lb-root">跳到主要內容</a>\n', "", 1)   # 有 <base>，# 連結會跳回首頁
Path(OUT, "404.html").write_text(relink(head404 + page404 + foot, False), encoding="utf-8")
with open(os.path.join(OUT, "data", "report.json"), "w", encoding="utf-8") as f:
    json.dump({"generated_at": generated}, f, separators=(",", ":"))
shutil.copytree(BUILD / "assets", Path(OUT, "assets"), dirs_exist_ok=True)
shutil.copyfile(BUILD / "card.js", os.path.join(OUT, "card.js"))
open(os.path.join(OUT, "card.html"), "w", encoding="utf-8").write(CARD_HTML)
os.makedirs(os.path.join(OUT, "og"), exist_ok=True)
open(os.path.join(OUT, "og", ".target"), "w").write(OG_NAME)
for n, path in data_files.items():
    shutil.copyfile(path, Path(OUT, "data", f"{n}.json"))
    Path(OUT, "data", f"{n}.{data_versions[n]}.json").write_bytes(versioned_data[n])
# 方法頁的內容不跟著每天的資料變，不寫 lastmod
urls = "".join(f"  <url><loc>{e(SITE_URL + path)}</loc>" + (f"<lastmod>{DAY}</lastmod>" if DAY and page_id != "method" else "") + "</url>\n"
               for page_id, path, *_ in PAGES)
Path(OUT, "sitemap.xml").write_text('<?xml version="1.0" encoding="UTF-8"?>\n'
                                    f'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{urls}</urlset>\n', encoding="utf-8")
open(os.path.join(OUT, ".nojekyll"), "w").close()
print("site written:", OUT, sum(os.path.getsize(os.path.join(OUT, "data", f"{n}.json")) for n in NAMES) // 1024, "KB data")
