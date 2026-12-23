// Capture script for the launch film (run against a local dev server). MODE=desktop|mobile REPORT=/r/<id>?t=<token> node capture.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const OUT = '/home/user/whythem-repo/marketing/videos/launch/';
const BASE = 'http://localhost:3200';
const REPORT = process.env.REPORT, PLAN = REPORT.replace('/r/', '/p/');
const MOBILE = process.env.MODE === 'mobile', PW = MOBILE ? 390 : 1440, PFX = MOBILE ? 'm-' : '', CH = MOBILE ? 3000 : 4000;
const meta = { pw: PW };
const box = (p, sel, i = 0) => p.evaluate(([s, i]) => { const e = typeof s === 'string' ? document.querySelectorAll(s)[i] : null; if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height }; }, [sel, i]);
const boxOf = (p, fn) => p.evaluate(`(() => { const e = (${fn})(); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height }; })()`);
async function shot(p, name, y0, y1) {
  await p.waitForTimeout(300); const ph = await p.evaluate(() => document.documentElement.scrollHeight); y1 = Math.min(y1, ph);
  const parts = [];
  for (let y = y0, k = 0; y < y1; y += CH, k++) { const h = Math.min(CH, y1 - y), src = PFX + name + (k ? '-' + k : '') + '.png'; await p.screenshot({ path: OUT + src, fullPage: true, clip: { x: 0, y, width: PW, height: h } }); parts.push({ src, y, h }); }
  return { y0, h: y1 - y0, parts };
}
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...(MOBILE ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }), extraHTTPHeaders: { 'x-forwarded-for': '10.88.' + Math.floor(Math.random() * 250) + '.4' } });
  const p = await ctx.newPage();
  await p.addInitScript(() => { const s = document.createElement('style'); s.textContent = '*{transition:none!important;animation:none!important} nextjs-portal{display:none!important} .bg-amber-100{display:none!important}'; document.addEventListener('DOMContentLoaded', () => document.head.appendChild(s)); });

  // ---- home
  await p.goto(BASE + '/', { waitUntil: 'networkidle' });
  meta.home = {
    shot: await shot(p, 'home', 0, MOBILE ? 1500 : 1000),
    domain: await box(p, '#check input[placeholder="yourcompany.com"]'), email: await box(p, '#check input[type=email]'),
    button: await box(p, '#check form button'), form: await box(p, '#check form'), h1: await box(p, 'h1'),
    font: await p.evaluate(() => { const s = getComputedStyle(document.querySelector('#check input[placeholder="yourcompany.com"]')); return { size: s.fontSize, pl: s.paddingLeft, color: s.color, family: s.fontFamily }; }),
  };

  // ---- free check for zenlead.com
  const res = await (await ctx.request.post(BASE + '/api/teaser', { data: { domain: 'zenlead.com' } })).json();
  await p.goto(`${BASE}/t/${res.id}?t=${res.token}`, { waitUntil: 'networkidle' });
  await p.waitForSelector('text=How often AI mentions each brand', { timeout: 90000 }); await p.waitForTimeout(500);
  const card = `() => [...document.querySelectorAll('.card')].find(c => c.textContent.includes('How often AI mentions'))`;
  const cta = `() => [...document.querySelectorAll('div')].find(d => d.className.includes('border-foreground') && d.textContent.includes('Pro Report'))`;
  meta.check = { h1: await box(p, 'h1'), card: await boxOf(p, card), cta: await boxOf(p, cta), ctaBtn: await boxOf(p, `() => (${cta})().querySelector('a,button')`), dial: await boxOf(p, `() => document.querySelector('.card svg')`), rows: [] };
  const n = await p.evaluate(`(${card})().querySelectorAll('li').length`);
  for (let i = 0; i < n; i++) meta.check.rows.push({
    row: await boxOf(p, `() => (${card})().querySelectorAll('li')[${i}]`),
    track: await boxOf(p, `() => (${card})().querySelectorAll('li')[${i}].children[1]`),
    you: await p.evaluate(`(${card})().querySelectorAll('li')[${i}].textContent.includes('(you)')`),
  });
  const CHH = MOBILE ? Math.ceil(meta.check.cta.y + meta.check.cta.h + 400) : 1000;
  meta.check.shot = await shot(p, 'check-full', 0, CHH);
  await p.evaluate(`(() => { (${card})().querySelectorAll('li').forEach(li => { li.children[1].firstElementChild.style.width = '0%'; li.children[2].style.visibility = 'hidden'; }); })()`);
  meta.check.empty = await shot(p, 'check-empty', 0, CHH);

  // ---- report (who wins + sources)
  await p.goto(BASE + REPORT, { waitUntil: 'networkidle' });
  const ins = await box(p, '#instead'), src = await box(p, '#sources');
  meta.report = { instead: ins, sources: src, insteadTable: await box(p, '#instead table'), sourcesTable: await boxOf(p, `() => [...document.querySelectorAll('#sources table')].pop()`), rows: [], heads: [], srcRows: [] };
  const rc = await p.evaluate(() => document.querySelectorAll('#instead tbody tr').length);
  for (let i = 0; i < rc; i++) meta.report.rows.push({ b: await box(p, '#instead tbody tr', i), you: await p.evaluate(i => document.querySelectorAll('#instead tbody tr')[i].textContent.includes('(you)'), i) });
  const hc = await p.evaluate(() => document.querySelectorAll('#instead thead th').length);
  for (let i = 0; i < hc; i++) meta.report.heads.push({ b: await box(p, '#instead thead th', i), text: await p.evaluate(i => document.querySelectorAll('#instead thead th')[i].textContent.trim(), i) });
  for (let i = 0; i < 4; i++) meta.report.srcRows.push(await boxOf(p, `() => [...document.querySelectorAll('#sources table')].pop().querySelectorAll('tbody tr')[${i}]`));
  meta.report.shot = await shot(p, 'report', Math.floor(ins.y - 120), Math.ceil(meta.report.srcRows[3].y + meta.report.srcRows[3].h + (MOBILE ? 700 : 600)));

  // ---- plan: states 0..3 ticked
  await p.goto(BASE + PLAN, { waitUntil: 'networkidle' });
  const boxes = () => p.$$('input[type=checkbox]');
  for (const c of await boxes()) if (await c.isChecked()) { await c.click(); await p.waitForTimeout(500); }
  await p.waitForTimeout(800);
  meta.plan = { h1: await box(p, 'h1'), progress: await boxOf(p, `() => document.querySelector('[role=progressbar]').parentElement`), checks: [], items: [] };
  for (let i = 0; i < 4; i++) { meta.plan.checks.push(await box(p, 'input[type=checkbox]', i)); meta.plan.items.push(await boxOf(p, `() => document.querySelectorAll('input[type=checkbox]')[${i}].closest('li')`)); }
  const PH = MOBILE ? Math.ceil(meta.plan.items[3].y + meta.plan.items[3].h + 500) : 1500;
  meta.plan.shot = await shot(p, 'plan-0', 0, PH);
  meta.plan.states = [meta.plan.shot];
  for (let k = 1; k <= 3; k++) { await (await boxes())[k - 1].click(); await p.waitForTimeout(900); meta.plan.states.push(await shot(p, 'plan-' + k, 0, PH)); }
  for (let k = 0; k < 3; k++) { await (await boxes())[k].click(); await p.waitForTimeout(500); }

  // ---- pricing
  await p.goto(BASE + '/pricing', { waitUntil: 'networkidle' });
  const cards = `() => [...document.querySelectorAll('.card, [class*=rounded-2xl]')].filter(c => /Snapshot|Pro Report|Agencies/.test(c.querySelector('p,h2,h3')?.textContent || ''))`;
  meta.pricing = { h1: await box(p, 'h1'), cards: await p.evaluate(`(${cards})().map(c => { const r = c.getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height, t: c.querySelector('p,h2,h3').textContent }; })`),
    proBtn: await boxOf(p, `() => [...document.querySelectorAll('a,button')].find(a => a.textContent.trim() === 'Get the Pro Report')`) };
  meta.pricing.shot = await shot(p, 'pricing', 0, MOBILE ? Math.ceil(meta.pricing.cards[1].y + meta.pricing.cards[1].h + 300) : 1000);

  // ---- raw answers page (proof: every number links to the raw answer)
  await p.goto(BASE + REPORT.replace('?', '/answers?'), { waitUntil: 'networkidle' });
  meta.answers = { h1: await box(p, 'h1') };
  meta.answers.shot = await shot(p, 'answers', 0, MOBILE ? 1900 : 1150);

  fs.writeFileSync(OUT + (MOBILE ? 'meta-m.js' : 'meta.js'), (MOBILE ? 'window.META_M = ' : 'window.META = ') + JSON.stringify(meta, null, 1) + ';\n');
  console.log(JSON.stringify({ home: meta.home.font, checkRows: meta.check.rows.length, cta: !!meta.check.cta, reportRows: meta.report.rows.length, heads: meta.report.heads.map(h => h.text), src: meta.report.srcRows.filter(Boolean).length, plan: meta.plan.checks.filter(Boolean).length, pricing: meta.pricing.cards.map(c => c.t), proBtn: !!meta.pricing.proBtn }, null, 1));
  await b.close();
})().catch(e => { console.error('FAIL', e.stack); process.exit(1); });
