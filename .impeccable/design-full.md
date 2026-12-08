---
name: 台股落底訊號回測
description: A public signal report where every score is a row of lamps, in the register of the 國發會 monthly 景氣對策信號 table.
colors:
  ground: "#e8eaee"
  panel: "#ffffff"
  panel-2: "#f3f4f7"
  ink: "#1c1f24"
  ink-2: "#464d58"
  ink-3: "#5f6671"
  rule: "#d2d5db"
  rule-2: "#e4e6eb"
  rule-ink: "#1c1f24"
  lamp-blue: "#2456ad"
  lamp-red: "#cc3328"
  lamp-amber: "#d99511"
  lamp-green: "#2c9152"
  lamp-yr: "#e0731f"
  lamp-off: "#8c929b"
  wash-blue: "#e4ebf7"
  wash-red: "#f9e5e2"
  wash-amber: "#f8eed6"
  col-today: "#eceff4"
  drop: "#e4e6eb"
  up: "#c22b24"
  down: "#15734a"
  warn: "#9a5600"
  focus: "#2456ad"
  chart-axis: "#8c929b"
  chart-muted: "#c9cdd3"
  ground-dark: "#0f1113"
  panel-dark: "#171a1e"
  panel-2-dark: "#1e2227"
  ink-dark: "#e8eaed"
  ink-2-dark: "#c1c6cd"
  ink-3-dark: "#a1a8b2"
  rule-dark: "#2d3239"
  rule-2-dark: "#252a30"
  lamp-blue-dark: "#5d8ff0"
  lamp-red-dark: "#ff6457"
  lamp-amber-dark: "#f0b43c"
  lamp-green-dark: "#4cc27c"
  lamp-yr-dark: "#ff9a4d"
  lamp-off-dark: "#6f7680"
  wash-blue-dark: "#1b2840"
  wash-red-dark: "#3a1f1d"
  wash-amber-dark: "#352a14"
  col-today-dark: "#272c34"
  drop-dark: "#323840"
  up-dark: "#ff6b63"
  down-dark: "#4cc38a"
  warn-dark: "#f0a43a"
  focus-dark: "#7da6f5"
  chart-axis-dark: "#7d848e"
  chart-muted-dark: "#3d434b"
typography:
  display:
    fontFamily: "Noto Sans TC, system-ui, -apple-system, PingFang TC, Microsoft JhengHei, sans-serif"
    fontSize: "5.5rem"
    fontWeight: 900
    lineHeight: 1
    letterSpacing: "-0.035em"
    fontFeature: "tnum"
  score:
    fontFamily: "Noto Sans TC, system-ui, sans-serif"
    fontSize: "2rem"
    fontWeight: 900
    letterSpacing: "-0.02em"
    fontFeature: "tnum"
  headline:
    fontFamily: "Noto Sans TC, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 900
    letterSpacing: "0.01em"
  brand:
    fontFamily: "Noto Sans TC, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 900
    letterSpacing: "0.02em"
  title:
    fontFamily: "Noto Sans TC, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 700
  body:
    fontFamily: "Noto Sans TC, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.6
  body-sm:
    fontFamily: "Noto Sans TC, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
  caption:
    fontFamily: "Noto Sans TC, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.6
  lamp-label:
    fontFamily: "Noto Sans TC, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.25
  display-sm:
    fontFamily: "Noto Sans TC, system-ui, sans-serif"
    fontSize: "3.75rem"
    fontWeight: 900
    lineHeight: 1
    letterSpacing: "-0.035em"
    fontFeature: "tnum"
  display-xs:
    fontFamily: "Noto Sans TC, system-ui, sans-serif"
    fontSize: "3.25rem"
    fontWeight: 900
    lineHeight: 1
    letterSpacing: "-0.035em"
    fontFeature: "tnum"
  score-sm:
    fontFamily: "Noto Sans TC, system-ui, sans-serif"
    fontSize: "1.625rem"
    fontWeight: 900
    letterSpacing: "-0.02em"
    fontFeature: "tnum"
  lamp-label-sm:
    fontFamily: "Noto Sans TC, system-ui, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 400
    lineHeight: 1.25
rounded:
  focus: "2px"
  panel: "3px"
  control: "4px"
  lamp: "50%"
spacing:
  gutter: "24px"
  gutter-sm: "16px"
  section-gap: "16px"
  section-pad: "24px"
  stack: "14px"
  row: "10px"
  container: "1240px"
components:
  report-panel:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
    padding: "24px 24px 22px"
  chip:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink-3}"
    rounded: "{rounded.panel}"
    padding: "0 8px"
    typography: "{typography.caption}"
  chip-bottom:
    backgroundColor: "{colors.wash-blue}"
    textColor: "{colors.lamp-blue}"
    rounded: "{rounded.panel}"
  chip-top:
    backgroundColor: "{colors.wash-red}"
    textColor: "{colors.lamp-red}"
    rounded: "{rounded.panel}"
  chip-warn:
    backgroundColor: "{colors.wash-amber}"
    textColor: "{colors.warn}"
    rounded: "{rounded.panel}"
  chip-level:
    rounded: "{rounded.panel}"
    padding: "1px 10px"
    typography: "{typography.body-sm}"
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.panel}"
    rounded: "{rounded.control}"
    padding: "5px 14px"
    typography: "{typography.body-sm}"
  nav-link:
    textColor: "{colors.ink-2}"
    rounded: "{rounded.control}"
    padding: "6px 12px"
    typography: "{typography.body-sm}"
  nav-link-hover:
    backgroundColor: "{colors.panel-2}"
    textColor: "{colors.ink}"
  nav-link-current:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.panel}"
  button:
    backgroundColor: "{colors.panel-2}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "4px 12px"
    height: "34px"
  select:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "4px 28px 4px 10px"
    height: "34px"
  tooltip:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "8px 10px"
    typography: "{typography.caption}"
  lamp:
    rounded: "{rounded.lamp}"
    size: "14px"
  lamp-row-lamp:
    rounded: "{rounded.lamp}"
    size: "26px"
  matrix-lamp:
    rounded: "{rounded.lamp}"
    size: "13px"
---

# Design System: 台股落底訊號回測

## Overview

**Creative North Star: "The Signal Report"**

The page is a government statistical bulletin that happens to be interactive. White ruled panels sit on a cool gray ground, every heading is set in heavy Noto Sans TC ink over a 2px ink rule, and the only saturated colour on the page belongs to lamps. A score is not a number in a card: it is a row of lamps, and the number beside it is a count of the lit ones. The register is the 國發會 景氣對策信號 table, which a Taiwanese reader already knows how to read.

Density is high and deliberate. Tables, the lamp matrix and charts carry the content; prose is short, plain and cautious, and captions sit next to every headline number. Nothing floats, glows or tilts. Depth comes from the step between the gray ground and the white panel, and from rules, not from shadows.

Colour carries two separate meanings that must never cross. Lamp colours name the signal family (blue 落底, red 過熱, amber-over-blue 偏空). Red and green on numbers name direction of return (red up, green down, the Taiwan convention). The page states this on itself.

**Key Characteristics:**
- Cool gray ground (#e8eaee), white ruled report panels, ink #1c1f24, one typeface.
- Lamps are the signature: solid = lit today, dot inside a ring = lit within 5 days, hollow gray ring = off.
- Heavy 900-weight numerals and headings over 2px ink rules; everything else light and gray.
- Tabular figures everywhere numbers appear.
- Flat: one soft shadow in the whole system, on floating layers only (tooltips and the share popover).

## Colors

A near-monochrome ink-and-paper report with four lamp hues that each mean exactly one thing.

### Primary
- **Signal Blue** (lamp-blue): the 落底 family lamp, the thermometer line and its ≥95 reference, the dual-confirmation lamp, the disclosure triangle, link hover. Also the focus ring colour (focus).
- **Signal Red** (lamp-red): the 過熱 family lamp, markers and dots only.
- **Signal Amber** (lamp-amber): the 偏空 family; on lamps always paired with blue as a diagonal split.

### Secondary
- **Brand-mark Green** (lamp-green) and **Brand-mark Yellow-Red** (lamp-yr): exist only to complete the five-lamp 景氣對策信號 sequence in the brand mark. No signal family uses them.
- **Washes** (wash-blue, wash-red, wash-amber): tinted chip grounds for family chips; wash-blue also marks the current row in tables, the thermometer area fill and text selection.

### Tertiary
- **Return Up** (up) and **Return Down** (down): text and return bars only, for signed returns. `up` doubles as the error-text colour.
- **Caution Ochre** (warn): text-safe amber for stale data stamps, pending-post notes and the 偏空 chip text.

### Neutral
- **Cool Gray Ground** (ground): page background and sticky top bar.
- **Report White** (panel) and **Panel Tint** (panel-2): panels; panel-2 for hover rows, today's matrix column, chart bands and buttons.
- **Ink** (ink), **Ink 2** (ink-2), **Ink 3** (ink-3): headings and numerals / body prose / captions, axis text, labels.
- **Rule** (rule), **Light Rule** (rule-2), **Ink Rule** (rule-ink): panel borders and row dividers / table body lines and chart grid / the 2px heading underline and table header line.
- **Lamp Off** (lamp-off): the hollow ring of an unlit lamp and the matrix's off dot; #8c929b keeps 3:1 against white so off lamps stay visible to low-vision readers.
- **Today Column** (col-today): the matrix's latest-day column, a step off the panel in both themes.
- **Drop** (drop): the 大跌段 shading on the main chart and its legend key; its own dark value (#323840) so the band stays visible on the dark panel.
- Dark mode swaps every token for its `-dark` value (ground #0f1113, panel #171a1e, ink #e8eaed); lamps brighten rather than darken. It follows `prefers-color-scheme` unless `data-theme="light"`, and `data-theme="dark"` forces it.

### Named Rules
**The Two Reds Rule.** Lamp colours mean signal family; red/green on figures means return direction. Never colour a lamp by return, never colour a return by family. Lamp red (#cc3328) and return red (#c22b24) are separate tokens for this reason.

**The Lamps Own the Colour Rule.** Saturated colour appears on lamps, family chips and data marks. Panels, headings, nav and controls stay ink and gray.

**The Split Lamp Rule.** 偏空 is never plain amber on a lamp: fill is a 135deg split, amber top-left and blue bottom-right, and the ring is amber on top/left, blue on right/bottom.

## Typography

**Display Font:** Noto Sans TC (with system-ui, -apple-system, PingFang TC, Microsoft JhengHei, sans-serif)
**Body Font:** Noto Sans TC, same stack
**Label/Mono Font:** none; numbers use `font-variant-numeric: tabular-nums` on `.lb-num` and all tables.

**Character:** One sans family carries the whole report through weight alone: 900 for numerals, section titles and the brand; 700 for subheads and emphasis; 500 for nav, current-state labels and table headers; 400 for prose.

**Loading:** Noto Sans TC comes from Google Fonts in four weights (400/500/700/900). The stylesheet is about 135KB, so pages load it in the background (`rel=preload` swapped to a stylesheet on load) and first paint in the system fallback (PingFang TC, Microsoft JhengHei); the faces are `display=swap`. The share card waits until the Noto faces are declared before drawing. `card.html` (the link-preview screenshot) still loads the stylesheet normally.

### Hierarchy
- **Display** (900, 5.5rem, lh 1, -0.035em): the 鄉民恐慌溫度 reading only. 3.75rem at ≤720px (display-sm) and 3.25rem at ≤360px (display-xs). Its "/ 100" suffix is 1.25rem 500 ink-3, followed by the level chip (`.lb-level`, 14px, padding 1px 10px, blue-toned at ≥90) centred on the numeral line.
- **Score** (900, 2rem, -0.02em): family scores beside each lamp row; 1.625rem at ≤720px, suffix "/ 7" at 1rem ink-3.
- **Headline** (900, 1.25rem, 0.01em): section titles, always over a 2px ink rule with 10px padding.
- **Brand** (900, 1.0625rem, 0.02em): top-bar title; 1rem at ≤720px.
- **Title** (700, 1rem): sub-headings inside panels and the today band.
- **Body** (400, 0.9375rem, lh 1.6): prose, capped at 46–52em.
- **Body small** (0.875rem): tables, nav, controls, disclosure summaries.
- **Caption** (0.8125rem, lh 1.6, ink-3): context lines, legends, table headers, tooltips, stamps, chips (chips at 700).
- **Lamp label** (0.75rem, lh 1.25): names under lamps, matrix date headers; 0.6875rem at ≤720px. Chart text 12px, chart event labels 11px with a 3px panel-coloured halo stroke.

### Named Rules
**The Weight Not Size Rule.** Hierarchy steps are small (13 / 14 / 15 / 16 / 20px); weight does the work. Only the reading and the scores break scale.

## Layout

Five pages share one top bar. Their source templates are `dashboard/pages/index.html` (今天), `dashboard/pages/backtest.html` (回測), `dashboard/pages/trend.html` (PTT 趨勢), `dashboard/pages/posts.html` (PTT 文章), and `dashboard/pages/method.html` (方法與來源). Each is a single column of stacked report panels inside a 1240px container with 24px gutters (16px at ≤720px). [今天](https://triekai.github.io/ptt-indicator/) · [回測](https://triekai.github.io/ptt-indicator/backtest/) · [PTT 趨勢](https://triekai.github.io/ptt-indicator/trend/) · [PTT 文章](https://triekai.github.io/ptt-indicator/posts/) · [方法與來源](https://triekai.github.io/ptt-indicator/method/)

- **Top bar:** sticky, on the ground colour, 1px rule beneath, min-height 60px (52px mobile). Three-column grid: brand, page nav, data stamp. `scroll-padding-top` is the bar's real height plus 12px: 76px above 1080px, 126px at ≤1080px (two rows), 88px at ≤720px. `view.ts` also writes the measured height to `--lb-top-h` for things that stick under it. A 「跳到主要內容」 skip link (ink pill) sits above the viewport until focused. On phones the bar's data stamp hides; every page carries it instead as the first line of its own band (today band or page head).
- **Page head (回測, PTT 趨勢, PTT 文章, 方法與來源, 404):** full-width white band with a bottom rule like the today band, 28px/24px padding (16px/14px mobile): the page title at 1.25rem 900, one lede line in ink-2 (max 46em) and, on 回測, the caveat caption. 回測's section tabs are a white bar of their own right below the band. On 方法與來源 a contents row of the five topic links (14px ink-2, wrapping, 18px gaps) sits under the lede.
- **404 (`404.html`):** the same page head, then one panel listing the four pages as ruled rows (page name 16px 700 link, one ink-2 line of what is there). It sets `<base>` to the site root because GitHub Pages serves it at any depth, and loads no script.
- **Today band:** full-width white band with a bottom rule, 32px/28px vertical padding, grid 5fr : 6fr with a 56px column gap and three areas. Left top (reading): title, numeral and level chip, the what-line, the 5-day post counts linking to PTT 文章 and their cutoff, the scale, then 雙重確認 with its plain subtitle. Left below (links): 比較近期變化, 溫度怎麼看與歷史回測, 資料時間與更新. Right (lamps): 燈號 header, lamp key, the 落底訊號 row, the reference caption, actions, then the backtest disclosure. The 偏空警示 row and the 過熱訊號 count line were removed on 2026-12-01 (their backtests showed no clear effect); the caption links to their 回測 tabs.
- **Main:** panels in a grid with a 16px gap (12px mobile), each padded 24 / 24 / 22 with a 14px internal stack.
- **Rhythm:** 4 / 6 / 8 / 10 / 14 / 16 / 18 / 24 / 32px; nothing larger than 56px.

**At ≤1080px:** the page nav drops to its own full-width second row in the top bar.

**At ≤860px:** backtest summary and event tables start with their key columns.

**At ≤960px:** the today band becomes one column in DOM order: reading, then the lamps, then the links. The lamp legend precedes the lamps, the reference caption follows them, and 「看恐慌溫度走勢」 sits next to 分享.

**At ≤720px:** panels bleed 8px into the gutter (margin 0 -8px, padding 18/14/16). The top-bar stamp hides in favour of the in-band stamp. Lamp rows shrink to 20px lamps with 2px gaps; four-character lamp labels split into two halves so they break cleanly (外資／大賣). Disclosure summaries are 40px tall; selects, buttons and date inputs are 44px. Lamp-row and scale labels are 12px. The matrix shows 5 days at a time with 較早／較新 paging, repeats its date row under each group, drops the threshold and last-lit columns, and swaps to short names (min 6.5em) with the threshold as a small line beneath that never splits the operator from the number. Table first columns wrap within 7.5–9.5em. 回測's tab bar stops sticking and occupies one row of five equal columns.

## Elevation & Depth

Flat. Depth is the step from gray ground to white panel plus 1px rules. The one shadow lives on floating layers: tooltips and the share popover. Horizontally scrolling tables use a scroll-shadow gradient (panel-coloured fades with a 12px radial edge shade) to signal overflow.

### Shadow Vocabulary
- **Tooltip lift** (`box-shadow: 0 6px 20px rgba(20, 24, 30, 0.16)`; dark `rgba(0,0,0,0.5)`): chart, matrix and lamp tooltips, and the desktop share popover. The phone share sheet has no shadow; it sits over a `rgba(15, 17, 19, 0.38)` scrim instead.

### Named Rules
**The Ruled Not Raised Rule.** Separate with rules (1px rule, 2px ink under headings), never with shadow, on any resting surface.

## Shapes

Barely softened rectangles and true circles. Panels and chips round 3px; controls, nav links and tooltips 4px. Lamps are perfect circles with a 2px ring (3px in lamp rows, 2.5px on mobile). Disclosure markers are CSS triangles in signal blue that rotate 90deg when open. Chart markers reuse the lamp geometry; event labels on the thermometer chart use a small ink diamond.

## Components

### Lamp (signature)
A circle with a ring and an optional inner dot, sized by `--ls` (14px default).
- **on (lit today):** ring and fill in the family colour.
- **recent (lit within 5 days, counts toward the score):** family-colour ring, inset 22% dot in the family colour, open gap between.
- **off:** hollow lamp-off ring.
- **偏空 split:** fill is a 135deg amber/blue split; ring amber top-left, blue bottom-right, in both on and recent.
- **In SVG charts:** the same three states drawn with circles: on = filled, recent = ring on panel fill plus a dot at 42% radius, stroke 2.
- **In the matrix:** off cells are not rings but a 6px lamp-off dot with no border, so lit lamps read at matrix density.
- Sizes: 26px lamp rows, 20px scale and dual, 13px matrix and key, 12px legends, 11px group headers.

### Lamp Row
The 今天 page has one row, 落底訊號: title, a 參考 tag, then the count right-aligned: how many of its signals lit in the last 5 trading days, with "/ 7". The weight follows the evidence: reference counts (參考, whose backtests show no clear edge) are 700 1.25rem in ink-2 (1.125rem on phones), so a large number never reads as a call. Below it a 7-column grid of lamps with 12px labels; lit and recent labels turn ink 500. Fixed signal order so a lamp's position never moves day to day. Each signal has one short name (signals.ts `FAM`, e.g. 外資大賣, 空單大增) used on lamp rows, the phone matrix, chart labels, the strip, backtest tables and the share card; the full name appears in explanations and the desktop matrix. A `|` in a short name marks where it breaks in a narrow column (5日|增空單); four-character names split in half. The row is padded 16px with a 1px rule beneath. Until 2026-12-01 a 偏空警示 row (count 900 2rem, a 「近 5 日有警示」 chip) and a 過熱訊號 count line sat below it; both were removed because their backtests showed no clear effect.

### Thermometer Scale
A five-step ordered list on a 2px ink top rule: 平常 <80, 留意, 偏恐慌, 恐慌, 極度恐慌 ≥95. Each step a 20px blue lamp; only the current step is lit, with its name at ink 900.

### Lamp Matrix
Signals × last 20 trading days. Sticky name column (min 11.5em) with names as underline-on-hover buttons that open the signal's event history; hovering or focusing a name shows its plain explanation in the shared tooltip, and on touch a tap opens the explanation with a 「看歷史上每一次亮燈」 link instead of leaving the page. 30px rows on rule-2 lines, ink-rule header. Group header rows carry an 11px lit family lamp, the group name and 「近 5 個交易日 N／total 項」 (落底; since 2026-12-01 the matrix has no 過熱 or 偏空 groups) inside a sticky-left span, so the label stays in view while days scroll. Today's column sits on col-today with a bold date; the value column's header carries that date (最新值 11/27). 加權單日跌 ≥3% is a comparison, not a scored signal, so it sits in its own last group 「對照（不計分）」 with a hollow group lamp, and the chart's hover lists it separately from 「當天亮燈」. Value column right-aligned, the 今日值 cell bold. Rows hover to panel-2.
- **Keyboard:** lamp cells are focusable with one tab stop per row (today's cell), roving with Left/Right, Home/End and Up/Down (skipping group and repeated date rows); inset 2px focus ring. Escape hides the tooltip.
- **Cell tooltip:** one shared fixed tooltip (`#lb-mtip`, role=status) that escapes the scroll container and re-places itself on window and table scroll, above the cell or below it when there is no room. Lines: the date (marked 最新一天 for today), the lit state, that day's value with its threshold (from the status `recent` array), then today's value with threshold and the last-lit date.

### Report Panels
White, 1px rule border, 3px radius, 24px padding. Heading 1.25rem 900 over a 2px ink rule. Lead paragraph in ink-2, max 48em. 方法與來源 is one panel per topic holding a bulleted list (15px ink-2, line-height 1.8, max 46em).

### Tables
Separate borders with no spacing (so the sticky first column keeps its rules), 14px, right-aligned tabular figures, sticky left label column on panel. Headers break only at marked word boundaries (`<wbr>` with `word-break: keep-all`: 20 日／平均／最低收盤／報酬). On phones the name column breaks only at spaces and before brackets, and keeps ≥95, ≥3% and （對照） whole and 「5 日」 together. Up to 860px wide, summary and event tables start with key columns and one page-wide 「顯示全部欄位」 toggle switches every table together and is remembered for the tab (sessionStorage); wider screens, 1024px laptops included, always show every column. A trailing parenthetical in a name (（對照）) never breaks. Headers 13px 500 ink-3, balanced wrap, ink rule below; body rows on rule-2. Clickable rows hover to panel-2; the current row sits on wash-blue at 700. Combination rows (combo) are bold. Event rows carry a caption sub-row joined with "｜" separators.

### Chips
Inline 13px 700 labels, 3px radius, line-height 1.7, padding 0 8px. A chip with `hidden` is removed, not left as an empty box. Neutral: 1px rule border, ink-3. The level chip beside the reading is the one larger variant (14px, padding 1px 10px). Toned: borderless on a wash with the family colour as text (bottom / top), warn uses ochre text on amber wash.

### Controls
Select, button and date inputs share 14px type, 1px rule border, 4px radius, 34px min-height. Buttons sit on panel-2 and press to rule-2; selects draw a two-gradient chevron in ink-3. Hover darkens the border to ink-3. Links styled as buttons drop the underline. 分享 is an outline button at every width: the page has no primary call to action.

### Share panel
分享 opens a floating panel (`<dialog>`) instead of expanding in place, because the button sits at the bottom edge of the first screen and an inline panel landed its actions below the fold. On desktop and tablet it is a 400px popover anchored to the button's left edge: it opens upward when it fits under the top bar, otherwise toward the side with more room, then scrolls into view; outside click, Escape and tabbing out close it. At ≤720px it is a bottom sheet (`showModal`, full width, 4px top corners, safe-area bottom padding) over the scrim. Contents in order: 「分享今天的圖卡」 at 16px 700 with a close icon, the card thumbnail (1200:630, 1px rule, a same-size 「正在產生圖卡…」 box while it renders), 分享到 with LINE, Facebook, Threads and X as equal-width buttons, then 分享圖卡 (solid ink, only where the browser can share files), 複製文字和連結 and 下載圖卡, the status line and the caption. The trigger shows its open state on panel-2 with an ink-3 border. The panel fades up 4px in 160ms (the sheet rises 32px in 200ms); reduced motion turns both off.

### Navigation
The top-bar data stamp keeps its date line on one line (`white-space: nowrap`, max 24rem); only the warning line under it may wrap.

Top-bar page links (今天, 回測, PTT 趨勢, PTT 文章, 方法與來源): 14px 500 ink-2, 6px 12px padding (36px tall on mobile), 4px radius. Hover to panel-2/ink; the current page (`aria-current="page"`, set at build time) inverts to ink background with panel text at 700. Transitions 150ms ease-out.

### Section tabs (回測)
A white bar of its own under the page head, with a bottom rule; on desktop it sticks under the top bar (`top: var(--lb-top-h)`), on phones it scrolls away. Links: 恐慌溫度, 落底訊號, 過熱訊號, 偏空警示, a 1px rule divider, then 事件明細. Each tab click adds a history entry, so 上一頁 returns to the previous section. Each tab is 44px tall, 15px 500 ink-2 (14px on mobile, with two-character labels), with an 11px lit family lamp before the label. The current tab is ink at 700 with a 2px ink underline that sits on the bar's bottom rule; hover shows a rule-colour underline. Only the current section is shown; the URL hash chooses it, and a 56px (52px mobile) `scroll-margin-top` on the sections keeps the tabs in view when a link scrolls to one.

### Tooltips
Panel background, 1px rule border, 4px radius, 8px 10px padding, 13px lh 1.55, max 280px, tooltip-lift shadow. Absolute inside charts; the matrix uses the `.lb-tip--fixed` variant (position fixed, z-index 20) so it is never clipped by the table's scroll container.

### Charts
- Price line ink-2 1.4px; event dots ink-3; event labels 11px with halo.
- The price panel shows 加權指數 and 櫃買指數 as daily candlesticks on a log scale. The main chart spaces trading days evenly across the price, temperature, and event tracks. As users zoom in, each trading-day slot grows up to 48px, and the chart centers the slots with equal padding on both sides. Candle bodies show open to close with red up, green down, and gray when equal. The wicks show the daily high and low. Hover and the date panel spell out all four prices. The range menu includes three months for closer inspection.
- 國安基金 decision days (a reference, not a signal): an 11px ink diamond with a 1px background-colour stroke near the top of the price panel (y 30), and a dotted (2 3) ink-3 line down to that day's close. Exit decisions use the same diamond hollow (background fill, 1.5px ink stroke), and a 1px solid ink-3 line at the diamond height joins each entry to its exit (the execution period; an open one runs to the latest day, and an end outside the range starts at the plot edge). The label 國安基金 (entry) and 退場 (exit; 國安基金退場 when its entry is off the chart) are in the manual-label style (ink, 500, halo) and placed by the chart's label solver, entries first. Only the most recent episode in view gets labels; earlier diamonds stay unlabelled and rely on the legend (since 2026-12-05: over long ranges the repeated 國安基金／退場 labels cluttered the top of the chart, user's request). Each tries right of the diamond, then left, then below it on the dotted line, and last directly above it on the baseline of the price track title (「加權指數日 K（點）」), centred on the diamond and kept inside the right edge. That last spot is a fallback only (since 2026-12-06, user's request: fill in only where the label would vanish, and the switch must not look odd); over 近 3 年 and longer the latest entry hugs the right edge and the pre-crash high fills the left, so the label sits there. It is dropped only when that spot is taken too (the track title, when the diamond is at the far left); the diamond stays. A range picked from the menu always lays out the same way; during pinch, drag and resize redraws, a label that moved to a later spot needs 8px of extra side room before it moves back, so it does not flicker at the boundary. It is pinned to the top so it never covers same-day lamps. The legend shows one item, 「國安基金決議進場／退場」, with both keys: an 8px ink square rotated 45deg and the same square hollow (1.5px ink border). Never in a lamp colour.
- 試算溫度 (2015/1/5–2021/3/26: the pre-2026-12-01 formula drawn as a reference, not a signal; before 2020/3/19 there were no 〔創作〕 posts, so it reflects only 畢業文 and stays at or below 50, and it is drawn from 2019/3 so the 2020/3/19 jump does not appear out of nowhere (user's request, 2026-12-03); since 2026-12-05 it starts at the backtest start, using the backup-site 畢業文 before 2019/3, because a blank temperature band left readers nothing to look at (user's request); never labelled 舊算法 on the page, since readers never saw the old version): the temperature panel gets a solid ink-3 1.2px line with no area fill. Not dashed: dashes in that panel mean the 90 and 95 thresholds, and a dashed data line breaks into hatching over long ranges (changed at the user's request, 2026-12-03). Days the old rule would have lit get solid ink-2 rings, 1.5px, filled with the panel colour, on the price line: one ring, plus an outer ring for 雙重確認. No ring in the temperature panel: 2020/3/19 sits under the panel's title, and the line already reaches 100. The legend key 「試算溫度（只當參考）」 is a 20px ink-3 line through a 12px ink-2 ring and shows only when the visible range includes that period. Never in a lamp colour.
- Signal markers drawn as lamps in family colour: ≥4 on, ≥3 recent.
- Strips under the main chart (off by default, 落底訊號 only): one lamp-blue row per 落底 signal plus 單日跌3%（對照）, then a 雙重確認 row.
- Return bars: up/down colours by sign, never family colours.
- Distance-to-low dots: family colour, 4px, combos at 0.95 opacity, singles at 0.5, panel-colour stroke.
- Thermometer: blue line over a wash-blue area, dashed (4 3) reference lines: 90 in ink-3, 95 in lamp-blue (only the signal threshold takes the family colour). Left labels 0, 50, 90; 95 is labelled at the right end in lamp-blue 700 (24px right margin), and there is no 100 label. The temperature panel is 130px tall, 120px on phones.
- Grid rule-2, axis #8c929b, hover rule and drag-select band in chart-muted at 0.3.
- Touch (main chart): two fingers zoom around their midpoint (down to about a month), one finger drags sideways when the window is shorter than all data, a tap picks the trading day, and vertical swipes scroll the page (`touch-action: pan-y`). Touch shows no hover tooltip.
- Hover tooltip (mouse): date, index level, temperature, the 5-day post counts and at most two 畢業文 titles, 雙重確認, 當天亮燈, the comparison signal on its own line, one line for a 大跌段, the 國安基金 marker, and a marker's name and value; event notes and themes stay in 「查看圖上事件」.
- Legend items are plain text, without links; definitions and sources live in 「圖表說明」 (since 2026-12-05). The strip keys read 「燈號列灰色：2019/3 以前（只當參考）」 and 「燈號列虛線：沒有資料」.
- The readout row under the chart (1px rules above and below) holds the gesture hint until a day is picked, then that day's index level, temperature and 5-day post counts (創作文 and 畢業文; before 2019/3 the separately collected 畢業文 count, with the temperature marked 參考). Reader-facing text never names the backup source; only 方法與來源 and the README cite pttweb.cc (since 2026-12-05, user's request: it read as unprofessional), with a 「看數值與文章」 button. One slot, so the hint and the reading never take two lines, and the chart never moves. The PTT 趨勢 chart uses the same row. The article panel shows both category counts and opens the category with available articles by default. An explicit choice or shared link takes priority. Zooming to a window without the picked day keeps the pick and restores it after 重設範圍. 重設範圍 only shows while zoomed; the strip choice lives in 「自訂日期與燈號列」.

## Do's and Don'ts

### Do:
- **Do** express any family score as a row of lamps with the count beside it.
- **Do** use the three lamp states exactly: solid today, dot-in-ring within 5 days, hollow off.
- **Do** keep red-up/green-down on return figures and return bars, using `up` and `down`.
- **Do** put every section title over a 2px ink rule at 1.25rem 900.
- **Do** use tabular figures for every number and right-align numeric columns.
- **Do** keep the matrix keyboard-reachable: one tabbable cell per row, arrow/Home/End roving, inset 2px focus ring, Escape to dismiss the tooltip.

### Don't:
- **Don't** colour a lamp, marker or family chip by return direction, or a return figure by family.
- **Don't** use lamp-green or lamp-yr outside the five-lamp brand mark.
- **Don't** draw 偏空 as a plain amber lamp; it is always the amber/blue split.
- **Don't** add shadows to resting panels, chips or controls; only floating layers (tooltips, the share popover) lift.
- **Don't** introduce a second typeface; weight carries hierarchy.
- **Don't** replace the lamp-row score with a gauge or a metric card.
