// Capture script for the launch film (run against a local dev server with demo engines).
//   MODE=desktop|mobile BASE=http://localhost:3343 REPORT=/r/<id>?t=<token> RERUN=/r/<child id>?t=<token> node capture.cjs
// REPORT is a delivered Pro report (owner link); RERUN is its re-run (its top shows "What changed"). For a local re-run,
// start the dev server with RERUN_FROM_DAYS_OVERRIDE=0 and POST /api/rerun/<id> {"t": token}.
// Two fresh free checks are made through /api/teaser (a random x-forwarded-for is sent): one caught while it runs
// (the status poll is held so the progress view stays put), one for zenlead.io with an email (owner view with the
// 48-hour price hold).
// Writes launch/<m->*.png and meta.js / meta-m.js (element boxes in page CSS px). Every capture is evergreen: the lines
// that quote a moving price or slot count are hidden and every remaining price, slot count and hold deadline is
// blurred (price-dom.cjs), so a film never freezes today's price. The dev-only "Demo data" strip is hidden; the film
// labels every product shot "Example data".
const { chromium } = require('playwright');
const fs = require('fs');
const OUT = __dirname + '/';
const BASE = process.env.BASE || 'http://localhost:3343';
const REPORT = process.env.REPORT, RERUN = process.env.RERUN, PLAN = REPORT.replace('/r/', '/p/');
const MOBILE = process.env.MODE === 'mobile', PW = MOBILE ? 390 : 1440, PFX = MOBILE ? 'm-' : '', CH = MOBILE ? 3000 : 4000;
const meta = { pw: PW };
const boxOf = (p, fn) => p.evaluate(`(() => { const e = (${fn})(); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height }; })()`);
const box = (p, sel, i = 0) => boxOf(p, `() => document.querySelectorAll(${JSON.stringify(sel)})[${i}]`);
const must = (v, what) => { if (!v || (Array.isArray(v) && !v.length)) throw new Error('capture: not found: ' + what); return v; };
async function shot(p, name, y0, y1) {
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(300); const ph = await p.evaluate(() => document.documentElement.scrollHeight); y0 = Math.max(0, Math.floor(y0)); y1 = Math.min(Math.ceil(y1), ph);
  const parts = [];
  for (let y = y0, k = 0; y < y1; y += CH, k++) { const h = Math.min(CH, y1 - y), src = PFX + name + (k ? '-' + k : '') + '.png'; await p.screenshot({ path: OUT + src, fullPage: true, clip: { x: 0, y, width: PW, height: h } }); parts.push({ src, y, h }); }
  return { y0, h: y1 - y0, parts };
}
const { HIDE_LAUNCH, BLUR_PRICES } = require('./price-dom.cjs');
const evergreen = async (p) => { await p.evaluate(HIDE_LAUNCH); return p.evaluate(BLUR_PRICES); };
const ip = () => '10.' + (20 + Math.floor(Math.random() * 200)) + '.' + Math.floor(Math.random() * 250) + '.' + Math.floor(1 + Math.random() * 250);

(async () => {
  const b = await chromium.launch();
  const newCtx = () => b.newContext({ ...(MOBILE ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }), extraHTTPHeaders: { 'x-forwarded-for': ip() } });
  const ctx = await newCtx();
  const init = () => { const s = document.createElement('style'); s.textContent = '*{transition:none!important;animation:none!important;caret-color:transparent!important} nextjs-portal{display:none!important} .bg-amber-50,.bg-amber-100{display:none!important}'; document.addEventListener('DOMContentLoaded', () => document.head.appendChild(s)); };
  await ctx.addInitScript(init);
  const p = await ctx.newPage();

  // ---- home (hero form)
  await p.goto(BASE + '/', { waitUntil: 'networkidle' });
  const HOME_H = MOBILE ? 1500 : 1000;
  const dm0 = must(await box(p, '#check input[placeholder="yourcompany.com"]'), 'home domain');
  console.log('home blurred', await evergreen(p));
  meta.home = {
    domain: must(await box(p, '#check input[placeholder="yourcompany.com"]'), 'home domain'), email: await box(p, '#check input[type=email]'),
    button: must(await box(p, '#check form button'), 'home button'), form: await box(p, '#check form'), h1: await box(p, 'h1'),
    illus: await boxOf(p, `() => [...document.querySelectorAll('main *')].find(e => e.children.length && /Example data/.test(e.textContent) && e.getBoundingClientRect().height > 200 && e.getBoundingClientRect().height < 700)`),
    font: await p.evaluate(() => { const s = getComputedStyle(document.querySelector('#check input[placeholder="yourcompany.com"]')); return { size: s.fontSize, pl: s.paddingLeft, color: s.color, family: s.fontFamily }; }),
  };
  if (Math.abs(dm0.y - meta.home.domain.y) > 0.5) throw new Error('hiding the price lines moved the home form');
  meta.home.shot = await shot(p, 'home', 0, HOME_H);

  // ---- free check, caught while it runs: hold the status poll so the progress view stays where the server left it
  {
    const c2 = await newCtx(); await c2.addInitScript(init);
    await c2.route('**/api/report/**', () => { /* never answered: the progress view keeps its first state */ });
    const q = await c2.newPage();
    let ok = false;
    for (const d of ['zenleadhq.com', 'getzenlead.com', 'zenlead.app', 'zenlead.co', 'tryzenlead.com', 'zenlead.dev', 'zenleadapp.com']) {
      const res = await (await c2.request.post(BASE + '/api/teaser', { data: { domain: d }, headers: { 'x-forwarded-for': ip() } })).json();
      if (!res.id) { console.log('teaser refused', d, JSON.stringify(res)); continue; }
      await q.goto(BASE + `/t/${res.id}?t=${res.token}`, { waitUntil: 'domcontentloaded' });
      await q.waitForTimeout(1200);
      if (!(await q.$('text=How often AI mentioned each brand'))) { ok = true; console.log('running check', d); break; }
    }
    must(ok, 'a free check caught while running');
    meta.run = { h1: await box(q, 'h1'), main: await boxOf(q, `() => document.querySelector('main')`) };
    meta.run.shot = await shot(q, 'check-run', 0, MOBILE ? 1100 : 900);
    await c2.close();
  }

  // ---- free check result, owner with an email: the 48-hour price hold shows under the Pro Report button
  const res = await (await ctx.request.post(BASE + '/api/teaser', { data: { domain: 'zenlead.io', email: (MOBILE ? 'sales' : 'hello') + '@zenlead.io' } })).json();
  const teaser = `/t/${res.id}?t=${res.token}`;
  await p.goto(BASE + teaser, { waitUntil: 'networkidle' });
  await p.waitForSelector('text=How often AI mentioned each brand', { timeout: 90000 }); await p.waitForTimeout(500);
  const card = `() => [...document.querySelectorAll('.card')].find(c => c.textContent.includes('How often AI mentioned each brand'))`;
  const cta = `() => document.getElementById('t-cta-h').closest('section')`;
  console.log('check blurred', await evergreen(p));
  meta.check = { h1: await box(p, 'h1'), card: must(await boxOf(p, card), 'check card'), cta: must(await boxOf(p, cta), 'check cta'),
    ctaBtn: await boxOf(p, `() => [...(${cta})().querySelectorAll('a')].find(a => /Get my Pro Report/.test(a.textContent))`),
    hold: must(await boxOf(p, `() => [...document.querySelectorAll('[role=status]')].find(e => /Your price is held/.test(e.textContent))`), 'price hold'),
    dial: must(await boxOf(p, `() => document.querySelector('svg[role=img][aria-label*="Visibility Score"]')`), 'check dial'), rows: [] };
  const n = await p.evaluate(`(${card})().querySelectorAll('li').length`);
  for (let i = 0; i < n; i++) meta.check.rows.push({
    row: await boxOf(p, `() => (${card})().querySelectorAll('li')[${i}]`),
    track: await boxOf(p, `() => (${card})().querySelectorAll('li')[${i}].children[1]`),
    you: await p.evaluate(`(${card})().querySelectorAll('li')[${i}].textContent.includes('(you)')`),
  });
  must(meta.check.rows.find(r => r.you), 'check (you) row');
  const CHH = Math.ceil(meta.check.hold.y + meta.check.hold.h + (MOBILE ? 500 : 200));
  meta.check.shot = await shot(p, 'check-full', 0, CHH);
  await p.evaluate(`(() => { (${card})().querySelectorAll('li').forEach(li => { li.children[1].firstElementChild.style.width = '0%'; li.children[2].style.visibility = 'hidden'; }); })()`);
  meta.check.empty = await shot(p, 'check-empty', 0, CHH);

  // ---- report: scorecard + Start here this week, who wins (numbers link to the answers), sources
  await p.goto(BASE + REPORT, { waitUntil: 'networkidle' });
  console.log('report blurred', await evergreen(p));
  const sum = must(await box(p, '#summary'), '#summary'), start = must(await box(p, '#start-here'), '#start-here');
  meta.rtop = {
    summary: sum, start,
    lead: must(await boxOf(p, `() => [...document.querySelectorAll('#summary p, #summary h3')].find(e => /buyer questions that don/.test(e.textContent))`), 'scorecard lead'),
    dial: await boxOf(p, `() => document.querySelector('#summary svg[role=img]')`),
    kpis: await boxOf(p, `() => { const e = [...document.querySelectorAll('#summary p')].find(e => e.textContent.trim() === 'Mentioned in'); return e && e.parentElement.parentElement; }`),
    engines: await boxOf(p, `() => { const e = [...document.querySelectorAll('#summary p, #summary h3, #summary span')].find(e => e.textContent.trim() === 'ChatGPT'); return e && e.closest('.card') && e.closest('.card').parentElement; }`),
    cards: [], open: must(await boxOf(p, `() => [...document.querySelectorAll('#start-here a')].find(a => /Open in your plan/.test(a.textContent))`), 'Open in your plan'),
  };
  for (let i = 0; i < 3; i++) meta.rtop.cards.push(must(await box(p, '#start-here ol > li', i), 'start card ' + i));
  meta.rtop.shot = await shot(p, 'report-top', sum.y - (MOBILE ? 120 : 140), start.y + start.h + 40);

  const ins = must(await box(p, '#instead'), '#instead');
  meta.instead = { box: ins, table: await box(p, '#instead table'), rows: [],
    link: null };
  // the number to click: Northwind's ChatGPT rate. On phones the table scrolls sideways: bring that column into view.
  const numLink = `() => [...document.querySelectorAll('#instead tbody a')].find(a => /engine=chatgpt_app/.test(a.href) && /brand=northwind/.test(a.href))`;
  await p.evaluate(`(() => { const a = (${numLink})(); let s = a.parentElement; while (s && s.scrollWidth <= s.clientWidth + 1) s = s.parentElement; if (s && s !== document.documentElement && s !== document.body) s.scrollLeft = Math.max(0, a.getBoundingClientRect().left - s.getBoundingClientRect().left + s.scrollLeft - 150); })()`);
  meta.instead.link = must(await boxOf(p, numLink), 'northwind ChatGPT number');
  if (meta.instead.link.x < 0 || meta.instead.link.x + meta.instead.link.w > PW) throw new Error('capture: the number to click is off screen');
  const rc = await p.evaluate(() => document.querySelectorAll('#instead tbody tr').length);
  for (let i = 0; i < rc; i++) meta.instead.rows.push({ b: await box(p, '#instead tbody tr', i), you: await p.evaluate(i => document.querySelectorAll('#instead tbody tr')[i].textContent.includes('(you)'), i) });
  meta.instead.shot = await shot(p, 'report-instead', ins.y - 120, ins.y + ins.h + 60);

  // the outreach list: a table on desktop, a list of cards on phones
  const srcRow = i => MOBILE ? `() => [...document.querySelectorAll('#sources ul')].find(u => u.getBoundingClientRect().height > 0 && u.querySelector('li.card')).children[${i}]`
    : `() => [...document.querySelectorAll('#sources table')].pop().querySelectorAll('tbody tr')[${i}]`;
  meta.sources = { box: must(await box(p, '#sources'), '#sources'), rows: [] };
  for (let i = 0; i < 4; i++) meta.sources.rows.push(must(await boxOf(p, srcRow(i)), 'source row ' + i));
  if (meta.sources.rows.some(r => r.h < 10)) throw new Error('capture: a source row is hidden');
  const s3 = meta.sources.rows[3];
  meta.sources.shot = await shot(p, 'report-sources', meta.sources.rows[0].y - (MOBILE ? 900 : 700), s3.y + s3.h + (MOBILE ? 700 : 500));

  // ---- the raw answers behind that number: ChatGPT's answers that name Northwind
  await p.goto(BASE + REPORT.replace('?', '/answers?') + '&engine=chatgpt_app&brand=northwind', { waitUntil: 'networkidle' });
  console.log('answers blurred', await evergreen(p));
  meta.answers = { h1: await box(p, 'h1'),
    showing: must(await boxOf(p, `() => [...document.querySelectorAll('main p, main div')].find(e => /^Showing/.test(e.textContent.trim()) && e.getBoundingClientRect().height < 80)`), 'answers filter line'),
    first: await boxOf(p, `() => document.querySelector('main ol > li, main article, main section')`) };
  meta.answers.shot = await shot(p, 'answers', 0, MOBILE ? 2000 : 1300);

  // ---- action plan: the natural state, then two tasks ticked (progress is shared state: restored at the end)
  await p.goto(BASE + PLAN, { waitUntil: 'networkidle' });
  const boxes = () => p.$$('input[type=checkbox]');
  const was = await Promise.all((await boxes()).map(c => c.isChecked()));
  for (const k of [1, 2]) if (was[k]) { await (await boxes())[k].click(); await p.waitForTimeout(600); }
  await p.waitForTimeout(800);
  meta.plan = { h1: await box(p, 'h1'), checks: [], items: [] };
  for (let i = 0; i < 5; i++) { meta.plan.checks.push(must(await box(p, 'input[type=checkbox]', i), 'plan check ' + i)); meta.plan.items.push(await boxOf(p, `() => document.querySelectorAll('input[type=checkbox]')[${i}].closest('li') || document.querySelectorAll('input[type=checkbox]')[${i}].parentElement.parentElement`)); }
  const it4 = meta.plan.items[4];
  const PY0 = meta.plan.items[1].y - (MOBILE ? 700 : 500), PY1 = it4.y + it4.h + (MOBILE ? 600 : 400);
  meta.plan.states = [await shot(p, 'plan-0', PY0, PY1)];
  for (const k of [1, 2]) { await (await boxes())[k].click(); await p.waitForTimeout(900); meta.plan.states.push(await shot(p, 'plan-' + meta.plan.states.length, PY0, PY1)); }
  meta.plan.shot = meta.plan.states[0];
  const now = await Promise.all((await boxes()).map(c => c.isChecked()));
  for (let k = 0; k < was.length; k++) if (now[k] !== was[k]) { await (await boxes())[k].click(); await p.waitForTimeout(500); }

  // ---- the re-run: what changed (before -> after)
  await p.goto(BASE + RERUN, { waitUntil: 'networkidle' });
  console.log('rerun blurred', await evergreen(p));
  const ch = must(await box(p, '#changes'), '#changes');
  meta.changes = { box: ch, h2: await box(p, '#changes h2'),
    kpis: must(await boxOf(p, `() => { const e = [...document.querySelectorAll('#changes p')].find(e => e.textContent.trim() === 'Answers that mention you'); return e && e.parentElement.parentElement; }`), 'changes kpis'),
    // the per-engine table (a list on phones)
    table: must(await boxOf(p, `() => document.querySelector(${JSON.stringify(MOBILE ? '#changes ul[aria-label="Answers that mention you, by engine"]' : '#changes [aria-label="Mentions by engine"]')})`), 'changes engine table') };
  meta.changes.shot = await shot(p, 'changes', ch.y - 60, meta.changes.table.y + meta.changes.table.h + (MOBILE ? 500 : 300));

  // ---- pricing: the early-buyer ladder and the three cards
  await p.goto(BASE + '/pricing', { waitUntil: 'networkidle' });
  const cards = `() => [...document.querySelectorAll('h3')].filter(h => /^(Snapshot|Pro Report|Done-for-you)$/.test(h.textContent.trim()) && h.closest('div.flex-col')).map(h => h.closest('div.flex-col'))`;
  console.log('pricing blurred', await evergreen(p));
  meta.pricing = { h1: await box(p, 'h1'),
    ladder: must(await boxOf(p, `() => document.querySelector('section[aria-labelledby=ladder-h]')`), 'ladder'),
    tracks: await p.evaluate(() => [...document.querySelectorAll('section[aria-labelledby=ladder-h] ol')].map(o => { const r = o.parentElement.getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height }; })),
    cards: must(await p.evaluate(`(${cards})().map(c => { const r = c.getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height, t: c.querySelector('h3').textContent.trim() }; })`), 'pricing cards') };
  const pro = must(meta.pricing.cards.find(c => c.t === 'Pro Report'), 'pro card');
  meta.pricing.shot = await shot(p, 'pricing', Math.max(0, meta.pricing.ladder.y - (MOBILE ? 700 : 600)), pro.y + pro.h + (MOBILE ? 300 : 120));

  fs.writeFileSync(OUT + (MOBILE ? 'meta-m.js' : 'meta.js'), (MOBILE ? 'window.META_M = ' : 'window.META = ') + JSON.stringify(meta, null, 1) + ';\n');
  console.log(JSON.stringify({ teaser, checkRows: meta.check.rows.length, hold: !!meta.check.hold, instead: meta.instead.rows.length, plan: meta.plan.checks.length, pricing: meta.pricing.cards.map(c => c.t), tracks: meta.pricing.tracks.length }, null, 1));
  await b.close();
})().catch(e => { console.error('FAIL', e.stack); process.exit(1); });
