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

<!-- impeccable:design-map -->
Name: 台股落底訊號回測
Colors: primary: lamp-blue #2456ad; secondary: lamp-green #2c9152; tertiary: up #c22b24; neutral: ground #e8eaee; primary: lamp-blue-dark #5d8ff0; primary: lamp-red #cc3328 (+45 more in the sidecar)
Fonts: Noto Sans TC (display, score, headline, brand, title, body, body-sm, caption, lamp-label, display-sm, display-xs, score-sm, lamp-label-sm)
Spacing: gutter 24px, gutter-sm 16px, section-gap 16px, section-pad 24px, stack 14px, row 10px, container 1240px
Radius: focus 2px, panel 3px, control 4px, lamp 50%
North Star: "The Signal Report"
Rules:
- The Two Reds Rule. Lamp colours mean signal family; red/green on figures means return direction.
- The Lamps Own the Colour Rule. Saturated colour appears on lamps, family chips and data marks.
- The Split Lamp Rule. 偏空 is never plain amber on a lamp: fill is a 135deg split, amber top-left and blue bottom-right, and the ring is amber on top/left, blue on right/bottom.
- The Weight Not Size Rule. Hierarchy steps are small (13 / 14 / 15 / 16 / 20px); weight does the work.
- The Ruled Not Raised Rule. Separate with rules (1px rule, 2px ink under headings), never with shadow, on any resting surface.
Elevation:
- Tooltip lift: 0 6px 20px rgba(20, 24, 30, 0.16)
Don't:
- Don't colour a lamp, marker or family chip by return direction, or a return figure by family.
- Don't use lamp-green or lamp-yr outside the five-lamp brand mark.
- Don't draw 偏空 as a plain amber lamp; it is always the amber/blue split.
- Don't add shadows to resting panels, chips or controls; only floating layers (tooltips, the share popover) lift.
- Don't introduce a second typeface; weight carries hierarchy.
- Don't replace the lamp-row score with a gauge or a metric card.
Do:
- Do express any family score as a row of lamps with the count beside it.
- Do use the three lamp states exactly: solid today, dot-in-ring within 5 days, hollow off.
- Do keep red-up/green-down on return figures and return bars, using `up` and `down`.
- Do put every section title over a 2px ink rule at 1.25rem 900.
- Do use tabular figures for every number and right-align numeric columns.
- (+1 more)
Map: dashboard/pages/index.html
Map: dashboard/pages/backtest.html
Map: dashboard/pages/posts.html
Map: dashboard/pages/method.html
Full: .impeccable/design-full.md (read a section when you need its detail)
## 推文研究頁

沿用共用頁框、繁體中文、分隔線及等寬數字。多空淨值使用中性色線圖，不借用訊號燈色表示投資績效。缺資料保持空白並說明；資料品質與回溯研究限制放在結果附近。寬表限表格容器捲動，複核表單在手機換行。入口置於 PTT 趨勢頁，保留既有五項主導覽。

首批單日樣本以文字摘要呈現加權／等權、分歧與類別貢獻，不畫趨勢線。頁首列分類與獨立驗證兩個狀態；結果附近顯示納入比例、缺類別及單篇類別權重集中。六類數量與討論市場分布分表呈現，12個案例用短摘錄、文章連結與理由，不顯示帳號。
