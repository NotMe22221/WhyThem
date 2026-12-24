// Re-capture Product Hunt gallery image 01-home.png from the live homepage (GET only), so its prices match the site.
// Prices move with real sales (slot pricing), so run this again right before uploading the gallery.
//
//   cd marketing/assets && NODE_PATH=$(npm root -g) node capture-home.cjs [url] [out.png]
//   defaults: https://www.whythem.dev  ->  01-home.png   (1270x760 CSS px at 2x = 2540x1520, like the other gallery images)
const { chromium } = require('playwright');
const url = process.argv[2] || 'https://www.whythem.dev';
const out = process.argv[3] || '01-home.png';
(async () => {
  const b = await chromium.launch();
  const page = await b.newPage({ viewport: { width: 1270, height: 760 }, deviceScaleFactor: 2 });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  // Same "Example data" pill as the other gallery images: the report card on the right is example data for a fictional brand.
  await page.evaluate(() => {
    const pill = document.createElement('div');
    pill.textContent = 'Example data';
    pill.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:9999;background:#14161a;color:#fff;font:600 13px/1 system-ui,sans-serif;padding:10px 14px;border-radius:999px';
    document.body.appendChild(pill);
  });
  await page.screenshot({ path: out });
  await b.close();
  console.log(`${url} -> ${out}`);
})().catch(e => { console.error(e); process.exit(1); });
