import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const outdir = 'dashboard/.build';
const shared = {
  bundle: true,
  target: 'es2022',
  minify: true,
  legalComments: 'inline',
};

if (process.argv.includes('--fragment')) {
  const result = await build({ ...shared, entryPoints: ['dashboard/src/fragment.ts'], format: 'iife', write: false });
  // claude.ai 私人版只有一頁：各頁的內容依序排在一起，頁首導覽與跨頁連結改成頁內連結
  const pages = ['index', 'backtest', 'trend', 'posts', 'method'];
  const anchors = { './': '#lb-today', 'backtest/': '#lb-page-backtest', 'trend/': '#lb-page-trend', 'posts/': '#lb-page-posts', 'method/': '#lb-page-method' };
  const [layout, ...bodies] = await Promise.all(['dashboard/layout.html', ...pages.map((page) => `dashboard/pages/${page}.html`)]
    .map((file) => readFile(file, 'utf8')));
  const html = (layout + '\n<main class="lb" id="lb-root" tabindex="-1">\n' + bodies.join('\n') + '</main>\n')
    .replace(/href="(\.\/|backtest\/|trend\/|posts\/|method\/)([^"]*)"/g, (_, page, rest) => `href="${rest || anchors[page]}"`);
  await mkdir(outdir, { recursive: true });
  await writeFile(`${outdir}/fragment.html`, html + '<script>\n' + result.outputFiles[0].text + '</script>\n');
} else {
  await build({
    ...shared,
    entryPoints: ['dashboard/src/dashboard.ts'],
    outfile: `${outdir}/assets/dashboard.js`,
    format: 'esm',
  });
  await Promise.all([
    build({ ...shared, entryPoints: ['dashboard/src/sentiment.ts'], outfile: `${outdir}/assets/sentiment.js`, format: 'esm' }),
    build({ ...shared, entryPoints: ['dashboard/src/card-view.ts'], outfile: `${outdir}/assets/card-view.js`, format: 'iife' }),
    // 圖表用到的 d3 函式（charts.ts），圖表出現在畫面上時才載入
    build({ ...shared, entryPoints: ['dashboard/src/charts.ts'], outfile: `${outdir}/assets/charts.js`, format: 'iife', globalName: 'LBCharts' }),
    build({ ...shared, entryPoints: ['dashboard/src/card-preview.ts'], outfile: `${outdir}/card.js`, format: 'iife' }),
    copyFile('node_modules/d3/LICENSE', `${outdir}/assets/d3-LICENSE.txt`),
    copyFile('node_modules/valibot/LICENSE.md', `${outdir}/assets/valibot-LICENSE.md`),
  ]);
}
