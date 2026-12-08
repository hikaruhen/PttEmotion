# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Anyone on the public web, often arriving from a link posted on PTT or social media, reading Traditional Chinese. Many are first-time visitors who know the Taiwan stock market but have never seen this research. Their job is to check today's state in seconds: how fearful PTT 股票版 is right now (the 0–100 恐慌溫度), whether 雙重確認 is lit, and which bottom signals are lit (reference only). They then leave. A smaller share go on to the backtest detail. Phone and desktop are used about equally: phones for the quick check, desktops for dragging charts and reading wide tables.

## Product Purpose

A public, non-commercial dashboard titled 「台股落底訊號回測」 (repo: ptt-indicator). It turns PTT 股票版 post titles into a fear thermometer, combines it with market signals into 落底分數 (/7), 過熱分數 (/8), and 偏空警示 (/3), and shows how each signal performed historically on 加權指數 and 櫃買指數 since 2015 (extended from 2019 on 2026-12-05; PTT signals only since 2019-03, and 鄉民恐慌溫度 and 雙重確認 only since 2021-03-29, because the 〔創作〕 posts need 250 trading days of history). Before 2019-03 the 落底／過熱分數 have only some of their lamps, so those score events, like the 畢業文 taken from the backup site pttweb.cc, are drawn gray as reference only and are not counted in the backtest. Since 2026-12-01 the 今天 page shows only the thermometer, 雙重確認 and the 落底 reference lamps: the 過熱 and 偏空 backtests showed no clear effect, so they live on the 回測 page only. Success: a first-time visitor understands today's reading and its historical context within seconds, and leaves with honest expectations: small samples, no prediction, not investment advice.

## Positioning

The crowd itself is the instrument. The thermometer counts capitulation in PTT 股票版 posts: 創作文 (song parodies and other creative works posted on the board, which pile up when the market falls; since 2026-12-07 AI reads each post and drops tools, ads and commentary) and 畢業／虧損文 (posts announcing realized losses). Each count is compared with the past 250 trading days. The backtest is reported honestly: excess return against same-year days with similar prior 5-day moves, 「贏過配對」 rates, p-values, and how close each signal came to the true low.

## Operating Context

- PTT posts are fetched at :00 and :30 every hour by a Mac on an ordinary home network. PTT blocks cloud hosts.
- GitHub Actions updates the closing TAIEX and TPEx indices from 13:50 on weekdays. Full market updates start at 15:40 on weekdays and run again at 22:10 daily, Taiwan time.
- The site is static, on GitHub Pages: https://triekai.github.io/ptt-indicator/
- A PTT day runs from 09:00 on a trading day to 09:00 on the next trading day, so posts after the close, overnight and over weekends or holidays count toward the earlier trading day. Posts after 09:00 of a day that has no closing data yet are shown as pending.

## Capabilities and Constraints

- Static pages: `scripts/build_site.py` combines `dashboard/layout.html` and `dashboard/pages/*.html` with the TypeScript build in `dashboard/src/`. The site validates its JSON data and loads D3 when a chart comes into view.
- Data comes from `dashboard/data/{daily,events,summary,status,posts,post_days}.json`, built from the raw files in `data/`. There is no server.
- Interactive charts:
  - main price chart with signal markers and event labels
  - thermometer chart
  - drag-to-zoom with a mouse, pinch-to-zoom and sideways drag on touch screens, and date-range inputs
  - index switch (加權／櫃買)
  - signal-row selection that drives the event table
- Sections that must keep their function:
  - thermometer and 雙重確認
  - today's lamps: the 落底訊號 row with how many lit in the last 5 trading days, marked 參考 (the 偏空警示 row and the 過熱訊號 count line were removed on 2026-12-01 at the owner's decision, because their backtests showed no clear effect)
  - index trend with signal timeline
  - return tables and charts for each family
  - distance-to-low/high plots
  - event detail
  - PTT post list
  - definitions and sources
- Terminology is fixed: 鄉民恐慌溫度, 落底分數, 過熱分數, 偏空警示, 雙重確認, 創作文, 畢業／虧損文, 超額, 贏過配對, 跌深配對.
- The project is non-commercial. FinMind's free tier forbids commercial use.

## Brand Commitments

- Traditional Chinese (Taiwan) throughout.
- Taiwan market colour convention: red means up, green means down. This is stated on the page.
- Voice is plain and cautious. Terms are explained in everyday words, and the page repeatedly says 「次數很少，請保守看待」.
- Every page carries the disclaimer that historical statistics do not predict the future and are not investment advice. Calculations are automated and may contain errors.

## Evidence on Hand

- Real computed data in `dashboard/data/*.json`, rebuilt automatically from the raw files in `data/`.
- Human-annotated event notes: for example 「Fed 激進升息＋外資撤離」 for 2022/10.
- Live PTT post titles with push counts.
- No testimonials, user counts, or performance claims exist, and none may be invented.

## Product Principles

1. Today first: the current reading and what is lit come before any history.
2. Honest about uncertainty: sample sizes and caveats stay next to every headline number; nothing reads as a prediction.
3. Plain words for first-time visitors: every number is explained once, where it appears.
4. Traceable: each figure links back to its definition, threshold, and data date.
5. Equal on phone and desktop: the quick check works one-handed; the deep tables work on a wide screen.
## PttEmotion 副本：推文多空情緒研究

PTT 趨勢頁連到獨立的推文情緒研究頁。固定類別權重及等權結果並列；資料覆蓋、未知分類與人工複核先於績效。歷史回補與模型門檻未完成時顯示進度，不顯示研究績效；不改既有落底分數或鄉民恐慌溫度。

首批為30篇、3035個分類單位的單日樣本。分類完成與獨立驗證分開；助理自我查核不得充當人工真值或獨立準確率。可公開描述統計、六類數量與12個短摘錄，不公開帳號或全份標記。總分含台股與海外市場，只代表已收錄文章的股票版整體市場情緒。全無有效分類的類別仍顯示；缺類別不補零；創作與公告不納總分。單日不畫歷史趨勢，未獨立驗證不得展示勝率、報酬或買賣訊號。
