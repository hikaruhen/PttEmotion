// 圖表只用到 d3 的這些函式，網站只打包這些（壓縮後約 26KB，d3 整包約 93KB），圖表出現在畫面上時才載入。
// 要用新的 d3 函式就加在這裡：view.ts 的型別取自這個檔案，漏加會在型別檢查時被擋下。
export { pointer, select } from 'd3-selection';
export { scaleBand, scaleLinear, scaleLog, scaleUtc } from 'd3-scale';
export { axisBottom } from 'd3-axis';
export { area, curveStepAfter, line } from 'd3-shape';
export { bisector, extent, max, min } from 'd3-array';
export { utcMonth, utcYear } from 'd3-time';
export { utcFormat } from 'd3-time-format';
