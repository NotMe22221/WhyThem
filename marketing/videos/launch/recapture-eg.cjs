// Re-take only the captures that show a price (home-eg, pricing-eg, check-full, check-empty and the m- mobile versions)
// with every price blurred, so the films never show one. Prices move with real sales (slot pricing), so a "$19 Snapshot" frozen in a video goes stale.
//
//   BASE=http://localhost:3305 TEASER=/t/<id>?t=<token> NODE_PATH=$(npm root -g) node recapture-eg.cjs   (then ./render-all.sh)
//   TEASER is the same free check capture.cjs used (zenlead.io); without it the check captures are left alone.
//
// Same pages, viewport and evergreen hiding as capture.cjs (which now blurs prices itself, BLUR_PRICES). Before each
// shot it checks that every element box the film animates (meta.js / meta-m.js) is still where it was, so the new
// PNG lines up with the existing timeline; if the layout moved, run the full capture.cjs instead.
const { chromium } = require('playwright');
const { HIDE_LAUNCH, BLUR_PRICES } = require('./price-dom.cjs');
const BASE = process.env.BASE || 'http://localhost:3305', TEASER = process.env.TEASER;
const OUT = __dirname + '/';
const load = (file, name) => { global.window = {}; delete require.cache[OUT + file]; require(OUT + file); return global.window[name]; };
const boxOf = (p, fn) => p.evaluate(`(() => { const e = (${fn})(); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height }; })()`);
function same(what, a, b) {
  if (!b) return; // not recorded in meta
  if (!a || ['x', 'y', 'w', 'h'].some(k => b[k] != null && Math.abs(a[k] - b[k]) > 1.5)) throw new Error(`layout moved since the capture (${what}): now ${JSON.stringify(a)}, film expects ${JSON.stringify(b)}`);
}

(async () => {
  const b = await chromium.launch();
  for (const mobile of [false, true]) {
    const M = mobile ? load('meta-m.js', 'META_M') : load('meta.js', 'META');
    const PW = mobile ? 390 : 1440, tag = mobile ? 'mobile ' : '';
    const ctx = await b.newContext(mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    const p = await ctx.newPage();
    await p.addInitScript(() => { const s = document.createElement('style'); s.textContent = '*{transition:none!important;animation:none!important} nextjs-portal{display:none!important} .bg-amber-50,.bg-amber-100{display:none!important}'; document.addEventListener('DOMContentLoaded', () => document.head.appendChild(s)); });

    await p.goto(BASE + '/', { waitUntil: 'networkidle' });
    if (!(await p.evaluate(HIDE_LAUNCH))) throw new Error('home: early-buyer line not found');
    const q = s => `() => document.querySelector('${s}')`;
    same(tag + 'home h1', await boxOf(p, q('h1')), M.home.h1);
    same(tag + 'home domain', await boxOf(p, q('#check input[placeholder="yourcompany.com"]')), M.home.domain);
    same(tag + 'home email', await boxOf(p, q('#check input[type=email]')), M.home.email);
    same(tag + 'home button', await boxOf(p, q('#check form button')), M.home.button);
    same(tag + 'home form', await boxOf(p, q('#check form')), M.home.form);
    console.log(`${tag}home: blurred ${await p.evaluate(BLUR_PRICES)} price(s)`);
    await shoot(p, M.home.shotEg, PW);

    await p.goto(BASE + '/pricing', { waitUntil: 'networkidle' });
    // proBtn was measured before the slot notes were hidden (capture.cjs), so compare it first.
    same(tag + 'pricing Pro button', await boxOf(p, `() => [...document.querySelectorAll('a,button')].find(a => a.textContent.trim() === 'Get the Pro Report')`), M.pricing.proBtn);
    if (!(await p.evaluate(HIDE_LAUNCH))) throw new Error('pricing: slot notes not found');
    same(tag + 'pricing h1', await boxOf(p, q('h1')), M.pricing.h1);
    const cards = await p.evaluate(() => [...document.querySelectorAll('h3')].filter(h => /^(Snapshot|Pro Report|Done-for-you)$/.test(h.textContent.trim())).map(h => { const r = h.closest('div.flex-col').getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height, t: h.textContent.trim() }; }));
    for (const c of M.pricing.cardsEg) same(`${tag}pricing card ${c.t}`, cards.find(x => x.t === c.t), c);
    const n = await p.evaluate(BLUR_PRICES);
    if (n < 3) throw new Error('pricing: expected at least 3 prices to blur, found ' + n);
    console.log(`${tag}pricing: blurred ${n} price(s)`);
    await shoot(p, M.pricing.shotEg, PW);
    if (TEASER) {
      await p.goto(BASE + TEASER, { waitUntil: 'networkidle' });
      await p.waitForSelector('text=How often AI mentioned each brand', { timeout: 90000 }); await p.waitForTimeout(500);
      const card = `() => [...document.querySelectorAll('.card')].find(c => c.textContent.includes('How often AI mentioned each brand'))`;
      const cta = `() => document.getElementById('t-cta-h').closest('section')`;
      same(tag + 'check h1', await boxOf(p, q('h1')), M.check.h1);
      same(tag + 'check card', await boxOf(p, card), M.check.card);
      same(tag + 'check CTA', await boxOf(p, cta), M.check.cta);
      same(tag + 'check CTA button', await boxOf(p, `() => [...(${cta})().querySelectorAll('a')].find(a => /Get my Pro Report/.test(a.textContent))`), M.check.ctaBtn);
      same(tag + 'check dial', await boxOf(p, `() => document.querySelector('svg[role=img][aria-label*="Visibility Score"]')`), M.check.dial);
      for (let i = 0; i < M.check.rows.length; i++) same(`${tag}check row ${i}`, await boxOf(p, `() => (${card})().querySelectorAll('li')[${i}]`), M.check.rows[i].row);
      console.log(`${tag}check: blurred ${await p.evaluate(BLUR_PRICES)} price(s)`);
      await shoot(p, M.check.shot, PW);
      await p.evaluate(`(() => { (${card})().querySelectorAll('li').forEach(li => { li.children[1].firstElementChild.style.width = '0%'; li.children[2].style.visibility = 'hidden'; }); })()`);
      await shoot(p, M.check.empty, PW);
    }
    await ctx.close();
  }
  await b.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });

async function shoot(p, shot, PW) {
  await p.waitForTimeout(300);
  for (const part of shot.parts) {
    await p.screenshot({ path: OUT + part.src, fullPage: true, clip: { x: 0, y: part.y, width: PW, height: part.h } });
    console.log('  ->', part.src);
  }
}
