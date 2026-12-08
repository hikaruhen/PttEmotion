import { isOption, markets, validDate } from './data.ts';
import type { Market } from './data.ts';

// 恐慌溫度與指數走勢合併成一張圖（2026/11/29 起），放在 #lb-thermo；舊連結的 #lb-chart-sec 也導到這張圖
export const chartSections = { chart: 'lb-thermo' } as const;
const chartPlot = 'lb-main-chart';
const chartAnchors = [chartSections.chart, 'lb-chart-sec', chartPlot];
export type ChartKey = keyof typeof chartSections;
export const articleKinds = ['loss', 'creative'] as const;
export type ArticleKind = typeof articleKinds[number];

type ChartLink = {
  key: ChartKey;
  day: string;
  market: Market;
  strip: 'bottom' | null;   // null：不顯示下方燈號列。2026/12/1 起只有落底訊號；舊連結的 top、warn 當成不顯示
  range: readonly [string, string] | null;
  articles: ArticleKind | null;
  showPlot?: boolean;
};

export function readChartLink(url: URL): ChartLink | null {
  const key = chartAnchors.includes(url.hash.slice(1)) ? 'chart' : null;
  const query = url.searchParams;
  const day = query.get('day');
  if (!key || !validDate(day)) return null;
  const index = query.get('index'), strip = query.get('strip'), articles = query.get('articles');
  const from = query.get('from'), to = query.get('to');
  return {
    key, day,
    market: isOption(markets, index) ? index : 'TAIEX',
    strip: strip === 'bottom' ? 'bottom' : null,
    articles: isOption(articleKinds, articles) ? articles : null,
    showPlot: url.hash === '#' + chartPlot,
    range: validDate(from) && validDate(to) && from < to && from <= day && day <= to ? [from, to] : null,
  };
}

export function chartLinkUrl(base: URL, link: ChartLink): string {
  const url = new URL(base.pathname, base.origin);
  url.hash = link.showPlot ? chartPlot : chartSections[link.key];
  url.searchParams.set('day', link.day);
  url.searchParams.set('index', link.market);
  if (link.strip) url.searchParams.set('strip', link.strip);
  if (link.range) {
    url.searchParams.set('from', link.range[0]);
    url.searchParams.set('to', link.range[1]);
  }
  if (link.articles) url.searchParams.set('articles', link.articles);
  return url.href;
}
