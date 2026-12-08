---
version: 1
slug: "dashboard-index-html"
primary_target: "dashboard/pages/index.html"
related_targets: ["dashboard/layout.html", "dashboard/pages/backtest.html", "dashboard/pages/posts.html", "dashboard/pages/method.html", "scripts/build_site.py"]
---

# Surface: public dashboard (dashboard/layout.html + dashboard/pages/*.html → site/)

Mode: Operate. Public visitors (often from a PTT/social link) check today's state in seconds on phone or desktop, then leave; a smaller share dig into backtests. Every existing section and interaction stays (see PRODUCT.md).

Pages (split at the user's request, 2026-11-29, one URL each): 今天 `/` (today band, 恐慌溫度與指數走勢, 燈號明細), 回測 `backtest/` (tabs 恐慌溫度・落底訊號・過熱訊號・偏空警示・事件明細, one section shown at a time), PTT 趨勢 `trend/` (added 2026-12-03: 現在 three cells, 畢業文／創作文 5-day counts with the creative normal band, past peaks as bars; 2026-12-04: 畢業文 for 2015/1–2019/2 from the backup site pttweb.cc drawn as a gray reference line, its 5-day posts listed inline when such a day is picked), PTT 文章 `posts/`, 方法與來源 `method/` (definitions grouped under headings, expanded). Old single-page `#` links redirect to the page that now holds the section. Memorable moment: the score is visibly "how many lamps are lit".

## Direction contract

THESIS: 落底分數 is literally the number of lit lamps. Every signal is a lamp in a 景氣對策信號-style signal table, and each family score is a row of lamps. Refuses the category default: semicircle fear gauge plus same-size metric cards.

OWN-WORLD: The register of the 國發會 monthly signal report. White ruled report panels sit on a cool gray ground, in ink #1c1f24, set in Noto Sans TC only. Lamps:
- 藍燈 = 落底 lit
- 紅燈 = 過熱 lit
- 黃藍燈 (split amber/blue) = 偏空 lit
- gray ring = off

Lamp state:
- solid = lit today
- solid inside a ring = lit within 5 days, so it counts toward the score
- hollow = not lit

Returns keep red-up/green-down as text only, never on lamps.

STORY: Within one glance, the visitor sees today's fear reading and how many lamps are lit per family. The plain-language context and sample sizes sit beside it. Scrolling reaches the lamp matrix: which signals lit, and when. From there the visitor drills into backtests and events. Every lamp traces back to its value, threshold, last-lit date and definition.

FIRST VIEWPORT:
- Sticky top bar: title, the four-page nav, 資料日 and PTT time; a skip link before it.
- Today band, left: 鄉民恐慌溫度 numeral 98.0 at about 88px, a level chip, a context line with the 5-day 創作文／畢業文 counts linking to PTT 文章, a horizontal 0–100 scale with stops at 80/85/90/95, and the 雙重確認 block: a 24px lamp, 「雙重確認」 at 16px 900 on the same line as its dated status (「11/27（五） 未同時達標」), then a plain subtitle. Dates replace 「本交易日」 everywhere (second critique, 2026-11-30). Below it the explainers: 比較近期變化, 溫度怎麼看與歷史回測, 資料時間與更新, then the PTT staleness notice (orange, hidden when fresh). The notice left the top bar at the user's request after the third critique (2026-12-02); every page also carries one in the footer beside 資料產生時間, which is where the 「載入新版資料」 button appears.
- Today band, right (titled 「燈號」): the 落底訊號 lamp row (count / 7 at a quieter 1.25rem 700 ink-2, tagged 參考), then 分享 as an outline button. Counts are how many signals lit in the last 5 trading days (user decision after the 2026-11-30 critique: show the count and mark it 參考). The 偏空警示 row and the 過熱訊號 count line were removed at the user's decision on 2026-12-01 because their backtests showed no clear effect; the caption links to their 回測 tabs, and the lamp matrix, chart strips, comparison panel and share card dropped them too.
- Below the today band (order changed at the user's request, 2026-11-26): 恐慌溫度與指數走勢 starts at the fold (the two charts merged into one at the user's request, 2026-11-29: index on top, fear temperature below, lamp rows optional and off by default), then the lamp matrix (signals × last 20 trading days), then a link to the 回測 page. The backtests live on their own page since 2026-11-29 (溫度分級 is the first tab).
- Reference data are gray and never counted in the backtest (user decision 2026-12-05, when the backtest was extended to 2015; same treatment as the 試算溫度 line). The 試算溫度 gray line runs from 2015-01-05 to 2021-03-26; before 2019-03 it uses the backup-site 畢業文 and stays at or below 50 (user request 2026-12-05: a blank temperature band before 2019-03 left readers nothing to look at). Reference events from before 2019-03 (落底分數 and backup-site 畢業文) are not drawn on the price line; they are listed in 事件明細. In the lamp rows, a dashed gray line marks the stretch before each lamp's first possible day (`daily.json` `since`), and gray blocks mark backup-site 畢業文 days. In 事件明細 the reference rows follow the counted rows on a `--panel-2` background, after a one-line note. 過熱分數 reference events appear only in 事件明細, because the 今天 page shows no 過熱 signals.
- The lamp block reads in document order: 「燈號」, the lamp legend (above the row, at the user's request), 落底訊號, the reference caption, then the actions and 「看落底訊號回測」. At ≤720px the legend keeps the four lamp states. At ≤960px 「看恐慌溫度走勢」 sits next to 分享.
- Phones (≤960px single column): reading, then the lamps (never collapsed), then the explainers, so what is lit shows on the first screen.
- On phones the five backtest categories share one row. The short sample note stays above each summary table and the comparison definitions sit in the disclosure below it.
- No primary CTA: the action is reading. The nav is the action.

FORM: IMPECCABLE'S PICK, #1 of 7 grounded candidates; seed:593087ef747e7778. Signature interaction: in the lamp matrix, hovering or focusing a lamp shows its date and value, and choosing a signal row opens that signal's event history.

The trend chart shows the exact visible dates beside its range controls. Hover gives a day summary, clicking the plot selects a day, and clicking a chart marker opens its entry under 「查看圖上事件」. The persistent day summary leads to readings and the PTT article list. The chart also supports arrow keys and Enter, with the date form and event list available as separate controls.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Open decisions
- None beyond the build.
