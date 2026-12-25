// Product Hunt gallery (6 images, 1270x760 and 2540x1520) and thumbnail (240x240 PNG + animated GIF) from the
// current UI. Evergreen like the films: no price amount anywhere (prices move with real sales).
//
//   cd marketing/assets/ph
//   BASE=http://localhost:3343 NODE_PATH=$(npm root -g) node make-gallery.cjs capture   # src/ladder.png, src/agency.png
//   NODE_PATH=$(npm root -g) node make-gallery.cjs                                      # compose the images
//
// Images 1-4 reuse the launch film's desktop captures (marketing/videos/launch/*.png, made by capture.cjs against a
// local dev server with demo engines: every price, slot count and hold deadline blurred). Image 5 is /pricing's
// early-buyer ladder with the amounts blurred and the done-for-you track left out (Product Hunt features tools, not
// services); image 6 is the white-label sample (/sample?view=agency). Every window is labelled "Example data".
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const HERE = __dirname, LAUNCH = path.join(HERE, '../../videos/launch');
const { HIDE_LAUNCH, BLUR_PRICES } = require(path.join(LAUNCH, 'price-dom.cjs'));
const css = 'nextjs-portal{display:none!important} .bg-amber-50,.bg-amber-100{display:none!important} *{transition:none!important;animation:none!important}';

async function capture() {
  const BASE = process.env.BASE || 'http://localhost:3343';
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await p.addInitScript(c => { const s = document.createElement('style'); s.textContent = c; document.addEventListener('DOMContentLoaded', () => document.head.appendChild(s)); }, css);
  // 5: the ladder card, Snapshot and Pro Report tracks, amounts and slot counts blurred
  await p.goto(BASE + '/pricing', { waitUntil: 'networkidle' });
  await p.evaluate(HIDE_LAUNCH);
  const n = await p.evaluate(BLUR_PRICES);
  const ladder = await p.evaluate(() => {
    const s = document.querySelector('section[aria-labelledby=ladder-h]');
    const dfy = s.querySelector('ol[aria-label="Done-for-you price steps"]').parentElement; dfy.style.display = 'none';
    dfy.parentElement.style.gridTemplateColumns = 'repeat(2, minmax(0, 1fr))';
    const r = s.getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height };
  });
  if (n < 3) throw new Error('pricing: expected prices to blur');
  await p.screenshot({ path: path.join(HERE, 'src/ladder.png'), fullPage: true, clip: { x: ladder.x - 24, y: ladder.y - 24, width: ladder.w + 48, height: ladder.h + 48 } });
  // 6: the white-label sample report (fictional agency, demo data)
  await p.goto(BASE + '/sample?view=agency', { waitUntil: 'networkidle' });
  if (!/Prepared by/.test(await p.textContent('body'))) throw new Error('not the white-label sample');
  await p.evaluate(HIDE_LAUNCH); await p.evaluate(BLUR_PRICES);
  await p.screenshot({ path: path.join(HERE, 'src/agency.png'), fullPage: true, clip: { x: 0, y: 0, width: 1440, height: 900 } });
  console.log('captured src/ladder.png, src/agency.png');
  await b.close();
}

function meta() { global.window = {}; require(path.join(LAUNCH, 'meta.js')); return global.window.META; }
const pad = (r, p) => ({ x: r.x - p, y: r.y - p, w: r.w + 2 * p, h: r.h + 2 * p });
const U = (...rs) => { const x = Math.min(...rs.map(r => r.x)), y = Math.min(...rs.map(r => r.y)); return { x, y, w: Math.max(...rs.map(r => r.x + r.w)) - x, h: Math.max(...rs.map(r => r.y + r.h)) - y }; };
const uri = f => 'file://' + f;

// A browser window showing region r (page CSS px) of a capture whose image starts at page y = y0 and is pw CSS px wide.
function win({ src, y0 = 0, pw = 1440, r, x, y, w, h, url, marks = [], z = 1 }) {
  const bar = 38, s = w / r.w, ih = h - bar;
  const marksHtml = marks.map(m => `<div style="position:absolute;left:${(m.r.x - r.x) * s}px;top:${(m.r.y - r.y) * s}px;width:${m.r.w * s}px;height:${m.r.h * s}px;border:3px solid ${m.c};border-radius:${(m.rx || 8)}px"></div>`).join('');
  return `<div class="win" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;z-index:${z}">
    <div class="bar"><i></i><i></i><i></i><span class="url">${url}</span><span class="eg">Example data</span></div>
    <div class="view" style="height:${ih}px"><img src="${uri(src)}" style="width:${pw * s}px;left:${-r.x * s}px;top:${(y0 - r.y) * s}px">${marksHtml}</div></div>`;
}

function page({ n, title, sub, body }) {
  return `<!doctype html><html><head><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@500&display=swap" rel="stylesheet"><style>
  *{box-sizing:border-box} html,body{margin:0;width:1270px;height:760px;overflow:hidden;font-family:Geist,"Helvetica Neue",Arial,sans-serif;color:#14161A}
  body{background:radial-gradient(120% 100% at 30% 0%,#F7F5EF 0%,#EFECE4 70%);position:relative}
  .top{position:absolute;left:64px;top:44px;right:64px}
  .brand{display:flex;align-items:center;gap:10px;font:600 17px Geist;letter-spacing:-.02em}
  .mark{width:30px;height:30px;border-radius:8px;background:#14161A;color:#fff;display:grid;place-items:center;font:700 14px Geist;letter-spacing:-.04em}
  .n{margin-left:auto;font:500 13px "Geist Mono",monospace;color:#8A877F;letter-spacing:.12em}
  h1{margin:22px 0 0;font-size:44px;line-height:1.08;font-weight:600;letter-spacing:-.035em;max-width:1000px}
  h1 em{font-style:normal;color:#0F766E}
  p.sub{margin:12px 0 0;font-size:19px;line-height:1.4;color:#55534D;max-width:900px}
  .win{position:absolute;background:#fff;border:1px solid #E2DED4;border-radius:14px;overflow:hidden;box-shadow:0 2px 0 rgba(20,22,26,.04),0 30px 70px -20px rgba(20,22,26,.3)}
  .bar{height:38px;border-bottom:1px solid #ECE9E2;display:flex;align-items:center;gap:7px;padding-left:16px;position:relative;background:#fff}
  .bar i{width:10px;height:10px;border-radius:50%;background:#DDD8CE;display:block}
  .url{position:absolute;left:50%;transform:translateX(-50%);background:#F3F1EC;border-radius:8px;padding:5px 18px;font:500 13px Geist;color:#55534D;white-space:nowrap}
  .eg{position:absolute;right:12px;background:#14161A;color:#fff;border-radius:999px;padding:4px 10px;font:600 11px Geist}
  .view{position:relative;overflow:hidden;background:#FBFAF8}
  .view img{position:absolute;display:block}
  .foot{position:absolute;left:64px;bottom:18px;font:500 12px "Geist Mono",monospace;color:#8A877F;letter-spacing:.02em}
  </style></head><body><div class="top"><div class="brand"><div class="mark">W?</div>WhyThem<span class="n">${n} / 6</span></div><h1>${title}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</div>${body}</body></html>`;
}

async function compose() {
  const M = meta(), L = f => path.join(LAUNCH, f);
  const you = M.check.rows.find(r => r.you).row;
  const lad = path.join(HERE, 'src/ladder.png'), ag = path.join(HERE, 'src/agency.png');
  if (!fs.existsSync(lad) || !fs.existsSync(ag)) throw new Error('run "node make-gallery.cjs capture" first');
  const W1 = { x: 64, y: 262, w: 1142, h: 560 };   // one big window, bleeding off the bottom edge
  // widen region r (keeping its centre) until its full height shows in W1's visible part (760 - top - bar)
  const fitH = r => { const vis = 760 - W1.y - 38 - 14, w = Math.max(r.w, r.h * W1.w / vis); return { x: r.x - (w - r.w) / 2, y: r.y, w, h: r.h }; };
  const imgs = [
    { slug: '01-see-who-ai-recommends', title: 'See who AI recommends <em>instead of you.</em>',
      sub: 'A free 60-second check: real answers from AI engines, and how often each brand comes up.',
      body: win({ src: L('check-full.png'), r: fitH({ x: 200, y: 142, w: 1040, h: you.y + you.h + 40 - 142 }), ...W1, url: 'whythem.dev/t/3f9c2a', marks: [{ r: pad(you, 8), c: '#C62828' }] }) },
    { slug: '02-every-number-links', title: 'Every number links to <em>the raw answer.</em>',
      sub: 'Click a number in the report and read the exact AI answers behind it, with the sources they cited.',
      body: win({ src: L('report-instead.png'), y0: M.instead.shot.y0, r: pad(M.instead.table, 16), x: 64, y: 262, w: 820, h: 38 + Math.round((M.instead.table.h + 32) * 820 / (M.instead.table.w + 32)), url: 'whythem.dev/r/a539a0#instead', marks: [{ r: pad(M.instead.link, 6), c: '#0F766E' }] })
        + win({ src: L('answers.png'), r: { x: M.answers.h1.x - 30, y: M.answers.h1.y - 30, w: 900, h: 640 }, x: 600, y: 330, w: 606, h: 470, url: 'whythem.dev/r/a539a0/answers', marks: [{ r: pad(M.answers.showing, 6), c: '#0F766E' }], z: 2 }) },
    { slug: '03-start-here-this-week', title: 'Start here <em>this week.</em>',
      sub: 'A ranked fix plan. The first three things to do, picked from your report\'s own numbers.',
      body: win({ src: L('report-top.png'), y0: M.rtop.shot.y0, r: fitH((r => ({ x: r.x - 24, y: r.y - 110, w: r.w + 48, h: r.h + 130 }))(U(...M.rtop.cards))), ...W1, url: 'whythem.dev/r/a539a0#start-here', marks: [{ r: pad(M.rtop.cards[0], 3), c: '#0F766E', rx: 14 }] }) },
    { slug: '04-before-after-rerun', title: 'Re-run it: <em>before → after.</em>',
      sub: 'Same questions, same engines. A change only counts as clear when it beats normal run-to-run variation.',
      body: win({ src: L('changes.png'), y0: M.changes.shot.y0, r: pad(U(M.changes.h2, M.changes.kpis, M.changes.table), 24), ...W1, url: 'whythem.dev/r/47c80a' }) },
    { slug: '05-early-buyer-price-ladder', title: 'Early buyers <em>pay less.</em>',
      sub: 'Each report starts low and goes up $30 after every 10 real paid sales. Today\'s price: whythem.dev/pricing.',
      body: await (async () => { const sz = execFileSync('python3', ['-c', `from PIL import Image;im=Image.open(${JSON.stringify(lad)});print(im.size[0],im.size[1])`]).toString().trim().split(' ').map(Number); const pw = sz[0] / 2, ph = sz[1] / 2;
        return win({ src: lad, pw, r: { x: 0, y: 0, w: pw, h: ph }, x: 64, y: 262, w: 1142, h: 38 + Math.round(ph * 1142 / pw), url: 'whythem.dev/pricing' }); })() },
    { slug: '06-white-label-for-agencies', title: 'White-label reports <em>for agencies.</em>',
      sub: 'Your logo, colours and booking link on every report and PDF. Example Agency is fictional.',
      body: win({ src: ag, r: { x: 120, y: 0, w: 1200, h: 560 }, ...W1, url: 'reports.youragency.com' }) },
  ];
  const b = await chromium.launch();
  for (const scale of [1, 2]) {
    const p = await b.newPage({ viewport: { width: 1270, height: 760 }, deviceScaleFactor: scale });
    for (const [i, g] of imgs.entries()) {
      fs.writeFileSync(path.join(HERE, 'src/_page.html'), page({ n: i + 1, ...g }));
      await p.goto(uri(path.join(HERE, 'src/_page.html')), { waitUntil: 'networkidle' }); await p.evaluate(() => document.fonts.ready);
      await p.screenshot({ path: path.join(HERE, `${g.slug}${scale === 2 ? '@2x' : ''}.png`) });
    }
    await p.close();
  }
  fs.unlinkSync(path.join(HERE, 'src/_page.html'));
  await thumbnail(b);
  await b.close();
  console.log('gallery:', imgs.map(g => g.slug).join(', '));
}

// 240x240 thumbnail: the W? mark. PNG, plus a short loop where the "?" lands (GIF, well under 3 MB).
async function thumbnail(b) {
  const p = await b.newPage({ viewport: { width: 240, height: 240 }, deviceScaleFactor: 1 });
  const html = q => `<!doctype html><html><head><link href="https://fonts.googleapis.com/css2?family=Geist:wght@700&display=swap" rel="stylesheet"><style>html,body{margin:0;width:240px;height:240px;background:#fff;overflow:hidden}
    .m{position:absolute;left:20px;top:20px;width:200px;height:200px;border-radius:46px;background:#14161A;display:grid;place-items:center}
    .t{font:700 104px Geist;letter-spacing:-.06em;color:#fff;display:flex;align-items:baseline}
    .q{display:inline-block;color:${q.c};transform:translateY(${q.y}px) rotate(${q.r}deg) scale(${q.s});transform-origin:50% 80%}</style></head>
    <body><div class="m"><div class="t">W<span class="q">?</span></div></div></body></html>`;
  await p.setContent(html({ y: 0, r: 0, s: 1, c: '#fff' })); await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(HERE, 'thumbnail-240.png') });
  const dir = path.join(HERE, 'src/_frames'); fs.mkdirSync(dir, { recursive: true });
  const N = 36;   // 1.5 s at 24 fps: the "?" drops in, turns teal for a beat, settles back to white
  for (let i = 0; i < N; i++) {
    const t = i / N, drop = Math.max(0, 1 - t / 0.35), e = 1 - Math.pow(1 - Math.min(1, t / 0.35), 3);
    const bounce = t < 0.35 ? -60 * drop : Math.sin((t - 0.35) * 18) * Math.exp(-(t - 0.35) * 9) * -10;
    const teal = t > 0.3 && t < 0.8;
    await p.setContent(html({ y: bounce, r: (1 - e) * -14, s: 0.9 + 0.1 * e, c: teal ? '#5EEAD4' : '#fff' })); await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: path.join(dir, `f${String(i).padStart(3, '0')}.png`) });
  }
  const out = path.join(HERE, 'thumbnail-240.gif');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '24', '-i', path.join(dir, 'f%03d.png'), '-vf', 'split[a][b];[a]palettegen=max_colors=64[p];[b][p]paletteuse=dither=none', '-loop', '0', out]);
  fs.rmSync(dir, { recursive: true });
  await p.close();
}

(process.argv[2] === 'capture' ? capture() : compose()).catch(e => { console.error('FAIL', e.stack); process.exit(1); });
