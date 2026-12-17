// Renders text in the freshly built fonts to a PNG, for looking at while drawing.
//   node specimen.cjs out.png "TEXT|TEXT2" [weights] [size] [bg] [fg]
const { chromium } = require('playwright');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const [out, text, weights = 'Medium', size = '120', bg = '#e9e4da', fg = '#17191c', track = '0.02em'] = process.argv.slice(2);
const faces = weights.split(',').map((w) => {
  const b64 = readFileSync(join(__dirname, 'dist', `TemirBengu-${w}.woff2`)).toString('base64');
  return `@font-face{font-family:'B${w}';src:url(data:font/woff2;base64,${b64}) format('woff2');}`;
});
const lines = text.split('|');
const html = `<!doctype html><meta charset=utf8><style>${faces.join('')}
body{margin:0;background:${bg};color:${fg};padding:40px 48px;width:max-content}
p{margin:0 0 ${Math.round(size * 0.28)}px;font-size:${size}px;line-height:1.05;letter-spacing:${track};white-space:nowrap;font-kerning:normal}
small{display:block;font:12px monospace;opacity:.5;margin:0 0 6px;letter-spacing:0}
</style>${weights
  .split(',')
  .map((w) => lines.map((l) => `<small>${w}</small><p style="font-family:'B${w}'">${l}</p>`).join(''))
  .join('')}`;
(async () => {
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
const box = await page.evaluate(() => ({ w: document.body.scrollWidth, h: document.body.scrollHeight }));
await page.setViewportSize({ width: Math.min(box.w, 2400), height: Math.min(box.h, 2400) });
await page.screenshot({ path: out, fullPage: true });
await browser.close();
})();
