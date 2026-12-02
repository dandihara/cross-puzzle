/** Deterministic OG layout using the existing approved logo, unchanged.
 * Run from the repository root: node scripts/build_share_card.cjs
 * Uses the existing Playwright development dependency; no generation/API call.
 */
const { chromium } = require('../frontend/node_modules/@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  const root = path.resolve(__dirname, '..');
  const logo = fs.readFileSync(path.join(root, 'frontend/public/assets/playpop-logo-v1.png')).toString('base64');
  const browser = await chromium.launch({ channel: process.env.CI ? undefined : 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
      *{box-sizing:border-box}html,body{margin:0;width:1200px;height:630px;overflow:hidden}
      body{display:grid;place-items:center;background:linear-gradient(145deg,#b9efff,#e5faff 70%,#dcf7e8);position:relative}
      .bubble{position:absolute;border:3px solid #ffffffa8;border-radius:50%;background:#ffffff38;box-shadow:inset -8px -8px 18px #6ec7ec18}
      .one{width:210px;height:210px;left:75px;top:90px}.two{width:104px;height:104px;right:130px;bottom:90px}.three{width:56px;height:56px;right:85px;bottom:215px}
      img{position:relative;display:block;width:560px;height:auto}
    </style></head><body><span class="bubble one"></span><span class="bubble two"></span><span class="bubble three"></span><img src="data:image/png;base64,${logo}" alt="플레이팝 PLAYPOP"></body></html>`);
    await page.locator('img').evaluate(image => image.decode());
    await page.screenshot({ path: path.join(root, 'frontend/public/assets/playpop-share-v1.png') });
    console.log('Created 1200x630 social card; logo inside the central square crop-safe area.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
