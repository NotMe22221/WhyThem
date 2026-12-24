// Re-capture Product Hunt gallery image 01-home.png from the live homepage (GET only).
// The gallery and the README are permanent, but prices move with real sales (slot pricing), so the capture shows no
// price at all: it removes the early-buyer line ("…$49 for the next 10 buyers, then $79") and the "from $9" in the
// hero, then refuses to save if any "$<digits>" or "N left" is still on screen.
//
//   cd marketing/assets && NODE_PATH=$(npm root -g) node capture-home.cjs [url] [out.png]
//   or against a local dev server of the same code: node capture-home.cjs http://localhost:3305
//   defaults: https://www.whythem.dev  ->  01-home.png   (1270x760 CSS px at 2x = 2540x1520, like the other gallery images)
const { chromium } = require('playwright');
const url = process.argv[2] || 'https://www.whythem.dev';
const out = process.argv[3] || '01-home.png';
(async () => {
  const b = await chromium.launch();
  const page = await b.newPage({ viewport: { width: 1270, height: 760 }, deviceScaleFactor: 2 });
  // dev-only chrome (Next.js badge, "Demo data" strip) never belongs in the gallery
  await page.addInitScript(() => { const s = document.createElement('style'); s.textContent = 'nextjs-portal{display:none!important} .bg-amber-50,.bg-amber-100{display:none!important}'; document.addEventListener('DOMContentLoaded', () => document.head.appendChild(s)); });
  await page.goto(url, { waitUntil: 'networkidle' });
  // A bot checkpoint or error page must never be saved as the gallery image.
  if (!(await page.$('#check form')) || !/recommends/.test(await page.textContent('h1').catch(() => ''))) throw new Error('not the WhyThem homepage (bot checkpoint?), not saving');
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => {
    document.querySelectorAll('.badge-accent').forEach(b => { if (/Early-buyer pricing|Launch offer/.test(b.textContent)) b.parentElement.remove(); });
    document.querySelectorAll('p').forEach(p => {
      if (/full reports from\s*\$\d/.test(p.textContent)) p.textContent = p.textContent.replace(/full reports from\s*\$\d[\d,.]*,\s*paid once/, 'full reports paid once, no subscription');
    });
  });
  const left = await page.evaluate(() => {
    const out = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (!/\$\d|\b\d+ left\b/.test(n.textContent) || n.parentElement.closest('script,style')) continue;
      const r = document.createRange(); r.selectNodeContents(n); const b = r.getBoundingClientRect();
      if (b.width && b.height && b.top < innerHeight && b.bottom > 0) out.push(n.textContent.trim());
    }
    return out;
  });
  if (left.length) throw new Error('a price is still on screen, not saving: ' + JSON.stringify(left));
  // Same "Example data" pill as the other gallery images: the report card on the right is example data for a fictional
  // brand (the pill sits over that card; nothing else in the shot is a number from the site).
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
