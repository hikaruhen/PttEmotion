# AGENTS.md

## PttEmotion 副本目前的部署規範

使用者於2026/12/08明確允許公開部署至 `hikaruhen/PttEmotion`，網址為 `https://hikaruhen.github.io/PttEmotion/`。以下原作工作說明的來源與算法規則仍保留；原站、原作者origin與原抓取排程不是本副本的發布目標。

- 本機remote `pttemotion` 是本副本推送目標；禁止向原作者origin推送。
- `.github/workflows/deploy-pages.yml` 只從 `snapshots/2026-12-07/` 還原JSON並建置發布；沒有schedule、金融/PTT抓取、模型分類或自動寫回資料。
- 原作的兩個workflow已改存 `.yml.disabled` 供參考，不得自行重新啟用。
- `research/push-sentiment/` 的SQLite、原始JSONL、人工複核檔不得加入Git；沒有更新原私人Site或 `dist/` 的授權。
- 新部署保留原作出處與資料來源，不新增不存在的原作授權條款。

給寫程式的 AI agent 看的工作說明。網站介紹在 `README.md`（給讀者看），本機執行、部署與抓 PTT 的 Mac 設定在 `docs/maintenance.md`（給維護者看）。

## 專案

公開、非商業的儀表板「台股落底訊號回測」：PTT 股票版的畢業文與創作文 → 鄉民恐慌溫度（0–100），加上市場數據的燈號與 2015 年以來的回測（PTT 的訊號 2019/3 起）。網址 <https://triekai.github.io/ptt-indicator/>，從 `main` 部署到 GitHub Pages。

動手前先讀：

- `PRODUCT.md`：使用者、產品原則、固定用語。
- `DESIGN.md`：視覺規則（燈號配色、紅漲綠跌、不加陰影、表格數字等寬）。
- `.impeccable/surfaces/dashboard-index-html.md`：首頁的版面約定。

## 檔案地圖

| 路徑 | 內容 |
|---|---|
| `scripts/build_dashboard_data.py` | 所有訊號、門檻、回測與輸出 JSON 的定義（檔頭有完整說明） |
| `scripts/update_data.py` | 增量抓資料並重算；`--only ptt` 只抓 PTT |
| `scripts/creative_rules.py`、`scripts/analyze_creative_groq.py` | 創作文看內文判斷（2026/12/7 起）：哪些算（〔創作〕分類裡的創作作品，工具、廣告、評論不算）、Groq 判斷新文章；歷史的參考標記在 `data/creative_labels_ref.json`。畢業文的對應檔是 `loss_rules.py`、`analyze_loss_groq.py` |
| `scripts/build_site.py` | 驗證 JSON → `npm run build` → 組出各頁輸出到 `site/`，並產生各頁的 meta 與 og 文字、canonical、首頁的結構化資料（WebSite、Dataset）、`sitemap.xml`、GA4 瀏覽統計（只在正式網址送出）、舊連結轉址 |
| `scripts/collect_ptt.sh`、`scripts/setup_mac_collector.sh` | 抓 PTT 的 Mac 排程（launchd，每小時 00 分與 30 分） |
| `.github/workflows/update.yml` | 市場資料排程、推到 main 後重算並部署 |
| `dashboard/layout.html` | 全部 CSS 與頁首（各頁共用的導覽與資料時間） |
| `dashboard/pages/*.html` | 五頁的內容：`index`（今天）、`backtest`（回測）、`trend`（PTT 趨勢）、`posts`（PTT 文章）、`method`（方法與來源），以及 `404`（找不到網址時） |
| `dashboard/src/view.ts` | 所有區塊的繪製（`dash.draw('名稱', …)` 對應 HTML 的 `data-draw`）；區段不在這一頁就略過 |
| `dashboard/src/pages.ts` | 區段在哪一頁、跨頁連結的網址（從頁首導覽的連結算） |
| `dashboard/src/trend.ts` | PTT 趨勢頁（`trend/`）：畢業文與創作文的現在、篇數走勢、跟過去幾次比。創作文的平常範圍取過去 250 個交易日的中間八成（第 10 到第 90 百分位，最近排名法），高出平常範圍就是創作文熱度 ≥90。2015/1–2019/2 的畢業文取自備份網站（`history.json`），畫成灰色線、只當參考 |
| `dashboard/src/backtest-tabs.ts` | 回測頁的分段：網址的 `#` 決定顯示哪一段 |
| `dashboard/src/table-head.ts` | 回測表格的固定表頭：原本的表頭捲出畫面時，在頁首（桌機還有分段列）下方放一份複製的表頭，欄寬照原本的量、左右捲動跟著表格。表格外層可以左右捲，CSS 的 sticky 黏不到畫面，所以用複製的 |
| `dashboard/src/chart-touch.ts` | 走勢圖的觸控手勢：雙指縮放、單指左右拖動（滑鼠框選在 `view.ts`） |
| `dashboard/src/charts.ts` | 圖表用到的 d3 函式，打包成 `assets/charts.js`，圖表出現在畫面上時才載入；用到新的 d3 函式要加在這裡 |
| `dashboard/src/runtime.ts` | 依區段延遲載入資料；元素的 `data-source` 決定它所在區段要抓哪些 JSON |
| `dashboard/src/data.ts` | valibot 資料格式；建置與瀏覽器都用它驗證 |
| `dashboard/src/signals.ts` | 共用標籤（雙重確認的名稱、說明與門檻 `dualLoss`／`dualDrop`、`shortDay` 日期、燈號短名 `FAM`、溫度等級）。燈號短名只在這裡定義一次；雙重確認門檻要跟 `build_dashboard_data.py` 的 `DUAL_LOSS`、`DUAL_DD` 一致；畢業文燈號也用同一個篇數（`LOSS_N`，2026/12/4 起） |
| `dashboard/src/card.ts` | 分享圖卡；連結預覽圖（og:image）也是它畫的 |
| `README.md`、`docs/maintenance.md` | 給讀者的介紹；給維護者的執行、部署、排程與重現研究指令 |
| `docs/readme/` | README 用的五燈標記與燈號小圖（SVG，顏色照 `DESIGN.md`，深色模式換亮色）；README 頂端的圖卡直接引用網站的 `og/today.png` |

## 指令

```bash
npm ci                                                        # Node.js 22.18+
npm run typecheck
python3 -I scripts/build_dashboard_data.py data dashboard/data   # 重算全部 JSON（約 40 秒）
python3 -I scripts/build_site.py dashboard site                  # 驗證、型別檢查、建置
python3 -m http.server 8765 --bind 127.0.0.1 --directory site    # 預覽
```

- Python 一律加 `-I`。
- `dashboard/data/`、`dashboard/.build/`、`site/`、`logs/` 是產出，不進 repo。
- `data/` 是原始資料，由排程更新並 commit；不要手動改。

## 規則

- **介面文字用台灣繁體中文**，用語照 `PRODUCT.md` 固定：鄉民恐慌溫度、落底分數、過熱分數、偏空警示、雙重確認、創作文、畢業／虧損文、超額、贏過配對、跌深配對。不要用「恐慌文」，要寫出「畢業文、創作文」。
- **README 只寫給讀者**：網站內容、方法、資料來源、限制。怎麼跑、怎麼部署、排程與金鑰設定寫在 `docs/maintenance.md`。
- **改一個用語要全部一起改**：`dashboard/layout.html`、`dashboard/pages/*.html`、`dashboard/src/view.ts`、`dashboard/src/signals.ts`／`card.ts`（圖卡）、`scripts/build_site.py`（meta 與 og 文字），以及 `README.md`（燈號短名與用語說明）。
- **頁面原始檔的連結以網站根目錄為準**：寫 `backtest/`、`posts/?post=…#lb-posts`、`./#lb-report-times`；`build_site.py` 會替子資料夾的頁面補上 `../`。同一頁的區段直接寫 `#id`。搬動區段到別頁時，`dashboard/src/pages.ts` 的 `sectionPages` 與 `build_site.py` 的 `LEGACY_SECTIONS` 要一起改。
- **不加沒有資料根據的說法**：數字都來自計算結果，不要自己寫績效或預測。免責聲明保留。
- **訊號只用當時已知的資料**：PTT 以 09:00 分界、隔天收盤進場；門檻用過去 250 個交易日的百分位。改訊號定義就要重跑回測並更新說明。
- **日期**：`YYYY-MM-DD` 一律當成 UTC 零點解析（`LB.parse`），取星期、日期用 `getUTC*`，不然在其他時區會差一天。
- **顏色**：燈號顏色只代表訊號類別；報酬數字紅漲綠跌。偏空燈一定是黃藍對切，不是純黃色。

## 容易踩到的地方

- PTT 會擋 GitHub 的主機（HTTP 403），雲端抓不到 PTT；PTT 只能由那台 Mac 抓。
- `main` 會一直收到機器人的 commit（「PTT 文章更新」每 30 分鐘一次，還有 Actions 的資料更新）。推之前先 `git pull --rebase`。
- 推到 `main` 而且改到 `dashboard/**` 或 `update.yml` 裡列出的腳本，就會觸發重算並部署正式網站。
- `events.json` 除了訊號事件，還有五種特殊列：`drop`（大跌段）、`nsf`／`nsf_exit`（國安基金決議進場日與退場日，依財政部新聞稿與公開報導整理，只當對照：走勢圖畫實心、空心菱形，回測頁落底訊號分段最後的 `#lb-nsf` 列出每次之後的報酬；`held`、`tw_hold`／`tp_hold` 是執行期間的交易日數與漲跌）、`ref`（試算溫度的亮燈：2015/1/5–2021/3/26 用 12/1 以前的創作文熱度算法試算時會亮的燈，實際都在 2020/3/19 以後，只畫在走勢圖，沒有報酬欄位；試算溫度在 `daily.json` 的 `fear_ref`，2019/3 以前的畢業文用備份網站的篇數、最高 50。畫面上不寫「舊算法」，讀者沒看過舊版）與 `early`（2019/3 以前的參考事件，`of` 是原本的訊號：落底、過熱分數當時只有部分燈號有資料，畢業文取自備份網站；有報酬欄位，但不算進回測與 `summary.json`，事件明細列在回測事件後面（灰色字、標「未計入」），走勢圖的價格線上不畫（畢業文只在燈號列畫灰色短條）。逐列處理事件的程式（例如距波段低點的分布圖）要先排除這五種，型別檢查也會提醒。國安基金再進場時，在 `build_dashboard_data.py` 的 `NSF` 加一列；決議退場時在 `NSF_EXIT` 加一筆（key 是第幾次）。出處都寫在註解。
- `history.json` 給 PTT 趨勢頁：2015/1/5 到 2019/2 的加權收盤、畢業文 5 日篇數與計入的文章（那段的大跌段在 `events.json`）。畢業文是正式資料裡 2019/3 以前的（只有 2017/10/2 那 1 篇），加上 PTT 備份網站 pttweb.cc 的整理結果 `data/ptt_pre2019_loss.json`（靜態檔，排程不會更新；`counts` 是 true 的才計入，判斷規則同 loss-v5）。同一組篇數也寫進 `daily.json` 的 `l5_backup`（走勢圖燈號列的灰色畢業文，驗證時會跟這裡核對）與 `early` 的畢業文參考事件，2019/3 以前的試算溫度也用同一組文章；這些都不算進溫度、訊號、回測與 `summary.json`。備份網站的文章連到 pttweb.cc，正式資料那 1 篇連到 ptt.cc（`trend.ts` 的 `backupList` 兩種都接受）。
- 回測期間 2015/1/5 起（`build_dashboard_data.py` 的 `SINCE`，2026/12/5 起），市場資料從 2013/1 起：門檻要過去 250 個交易日，成交金額爆量與乖離另要 120 日。回測起點以後才開始能亮的燈（PTT、違約交割、外資期貨、雙重確認），第一次能亮的日子在 `daily.json` 的 `since`，走勢圖燈號列在那之前畫虛線。
- `posts.json` 的 `event` 欄位有幾種格式：回測事件日期 `YYYY-MM-DD`、`latest`、`window-latest`、`window-YYYY-MM-DD`（恐慌溫度的 5 日文章），以及 `day-YYYY-MM-DD`（那天計入的畢業文，圖表點某一天時用）。`post_days.json` 的 `day-` 列在 2019/3 以前是備份網站的畢業文（試算溫度用的那批，連到 pttweb.cc），不放進 `posts.json`。
- 走勢圖（`#lb-main-chart`，在 `#lb-thermo`）用 `nextElementSibling` 找「查看圖上事件」的 `<details>`：圖表後面一定要緊接著它。2026/11/29 起恐慌溫度與指數走勢合併成這一張，舊連結的 `#lb-chart-sec` 也導到這裡。
- 2026/11/29 起網站分成四頁。舊的單頁連結（`/#lb-events?…`、`/#lb-posts`、`/#lb-notes` 等）由首頁 `<head>` 裡的小段程式轉到新頁面，參數照帶。
- 創作文 2026/12/7 起只算讀過內文、確定是創作作品的（發在股票版就當成跟股市有關；`creative_rules.select()`，建置與研究腳本共用）。〔創作〕分類第一次出現的日子（`CREATIVE_SINCE`，2020/3/19）看的是全部〔創作〕原文；改成看算進的文章，溫度與雙重確認的起點會跟著動。
- 回測頁沒顯示的分段是 `hidden`，裡面的圖量不到寬度：`runtime.ts` 會略過看不到的圖，切到那一段時再畫。
- 改了 `card.ts` 的文字，記得字型預載的字集（`glyphs`）也要涵蓋新的字。
- 網頁的 Google 字型設定檔是背景載入的（不擋第一個畫面）；`card.html` 截預覽圖要等字型，所以照舊直接載入。
- `404.html` 用 `<base>` 指到網站根目錄（從 `SITE_URL` 算），本機預覽要看它，建置時設 `SITE_URL=http://localhost:8000/`。

## 檢查

- `python3 -I scripts/build_site.py dashboard site` 要通過。
- 在瀏覽器看五頁（`/`、`backtest/`、`trend/`、`posts/`、`method/`）的 375px 手機寬度與桌機寬度、淺色與深色：沒有橫向捲動、圖表提示框與點選正常、文字沒有孤字斷行。
- 改到資料算法時，比對 `dashboard/data/summary.json` 改前改後的差異，並在回報中說明。

## Commit

- 訊息用中文，一行標題描述改了什麼，必要時加幾行條列說明，比照 `git log` 的寫法。
- 只 commit 跟這次修改有關的檔案；`.claude/` 等本機設定不要 commit。
