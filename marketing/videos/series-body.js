// ---------- WhyThem short series: ?ep=hook|plan|rerun|launch ----------
const EP = qs.get('ep') || 'hook';
const CX = W / 2, CW = 940;
const Y = f => H * f;
const big = (txt, size, w = 980) => { const e = el(txt, 'abs'); e.style.cssText += `font:700 ${size}px var(--font);letter-spacing:-.045em;text-align:center;width:${w}px;line-height:1.03`; return e; };
const S = TALL ? 1 : 0.86; // 4:5 is shorter: scale type down a little
const fsz = n => Math.round(n * S);
const fine = el('Independent tool. Not affiliated with any AI provider. Example data.', 'abs'); fine.style.cssText += `font:500 20px var(--mono);color:var(--muted);text-align:center;width:${W - 80}px`;
const logo = el(`<div class="row" style="gap:16px"><div style="width:64px;height:64px;border-radius:16px;background:var(--ink);color:#fff;display:grid;place-items:center;font:700 28px var(--font)">W?</div><div style="font:700 ${fsz(56)}px var(--font);letter-spacing:-.03em">WhyThem</div></div>`);
const url = el('whythem.dev', 'abs'); url.style.cssText += `font:700 ${fsz(60)}px var(--mono)`;
function endCard(t, a, line) {
  // shared CTA: logo + line + url (all episodes end the same way)
  reveal(line, t, a, 99, CX, Y(TALL ? 0.4 : 0.36));
  put(logo, { x: CX, y: Y(TALL ? 0.28 : 0.2), o: E.outCubic(range(t, a, a + 0.5)) });
  put(url, { x: CX, y: Y(TALL ? 0.56 : 0.62), o: E.outCubic(range(t, a + 0.4, a + 0.9)), s: lerp(0.9, 1, spring(range(t, a + 0.4, a + 1.0))) });
  put(fine, { x: CX, y: H - 50, o: 0.9 * range(t, a + 0.5, a + 1.0) });
}

let render;

if (EP === 'hook') {
  FILM.duration = 14;
  const h1 = big('Ask AI for the best<br>tool in your category.', fsz(TALL ? 92 : 84));
  const list = el('', 'abs card'); list.style.cssText += `width:${CW}px;padding:48px 56px`;
  const names = ['Northwind', 'Globex', 'Initech'];
  const rows = names.map((n, i) => { const r = el(`<span style="font:600 ${fsz(34)}px var(--mono);color:var(--muted);width:60px">${i + 1}.</span><span style="font:600 ${fsz(64)}px var(--font);letter-spacing:-.02em">${n}</span>`, 'row', list); r.style.marginTop = i ? '28px' : '0'; return r; });
  const you = el(`<span style="font:600 ${fsz(34)}px var(--mono);color:var(--miss);width:60px">?</span><span id="yt" style="font:600 ${fsz(64)}px var(--font);letter-spacing:-.02em;color:var(--miss)"></span>`, 'row', list); you.style.marginTop = '28px';
  const yt = you.querySelector('#yt');
  const h2 = big('Not on the list?<br><span style="color:var(--miss)">AI buyers can’t find you.</span>', fsz(TALL ? 84 : 76));
  const cta = big('See who AI recommends<br>instead of you. <span style="color:var(--accent)">Free.</span>', fsz(TALL ? 76 : 68));
  render = t => {
    t = clamp(t, 0, FILM.duration);
    const o1 = range(t, 6.0, 6.4);
    put(h1, { x: CX, y: lerp(Y(0.42), Y(TALL ? 0.2 : 0.16), E.inOutCubic(range(t, 0.9, 1.4))), s: lerp(1.04, 0.82, E.inOutCubic(range(t, 0.9, 1.4))), o: 1 - o1, blur: o1 * 10 });
    const li = spring(range(t, 1.2, 2.0));
    put(list, { x: CX, y: Y(TALL ? 0.52 : 0.58) + (1 - li) * 70, o: clamp(li * 1.4) * (1 - o1), blur: o1 * 10, s: TALL ? 1.12 : 1 });
    rows.forEach((r, i) => { const p = range(t, 1.8 + i * 0.4, 2.2 + i * 0.4); r.style.opacity = E.outCubic(p); r.style.transform = `translateY(${(1 - E.outQuint(p)) * 24}px)`; });
    you.style.opacity = E.outCubic(range(t, 3.4, 3.8));
    yt.textContent = type('Your company', t, 3.6, 14) + (t > 3.6 && t < 6 && Math.floor(t * 3) % 2 ? '|' : '');
    if (t > 4.9) yt.style.textDecoration = 'line-through';
    reveal(h2, t, 6.2, 9.6, CX, Y(0.45));
    reveal(cta, t, 9.8, 99, CX, Y(TALL ? 0.42 : 0.4));
    put(logo, { x: CX, y: Y(TALL ? 0.26 : 0.18), o: E.outCubic(range(t, 10.0, 10.5)) });
    put(url, { x: CX, y: Y(TALL ? 0.58 : 0.66), o: E.outCubic(range(t, 10.4, 10.9)), s: lerp(0.9, 1, spring(range(t, 10.4, 11.0))) });
    put(fine, { x: CX, y: H - 50, o: 0.9 * Math.max(range(t, 1.8, 2.2) * (1 - o1), range(t, 10.4, 10.9)) });
  };
}

if (EP === 'plan') {
  FILM.duration = 15;
  const h1 = big('Your AI fix plan,<br>run as a team.', fsz(TALL ? 96 : 86));
  const plan = el('', 'abs card'); plan.style.cssText += `width:${CW}px;padding:44px 52px`;
  const prog = el(`<div class="row" style="justify-content:space-between;font:600 ${fsz(32)}px var(--font)"><span id="pd">0 of 5 done</span><span id="pp" style="color:var(--muted)">0%</span></div><div class="bar" style="margin-top:14px;height:16px"><i id="pb" style="width:0;background:var(--accent)"></i></div>`, '', plan);
  const pd = prog.querySelector('#pd'), pp = prog.querySelector('#pp'), pb = prog.querySelector('#pb');
  const tasks = ['Get onto the 4 “best of” lists AI reads', 'Get reviewed on YouTube', 'Unblock AI search crawlers', 'Publish a fair comparison page', 'Make sure Bing indexes key pages'].map((tx, i) => {
    const r = el(`<div class="chk"></div><span style="font:600 ${fsz(38)}px var(--font);letter-spacing:-.01em">${tx}</span>`, 'row', plan); r.style.marginTop = i ? '26px' : '34px';
    return { box: r.querySelector('.chk'), txt: r.querySelector('span') };
  });
  const h2 = big('Share it. Schedule it.', fsz(TALL ? 92 : 82));
  const chips = el(['WhatsApp', 'LinkedIn', 'Google Calendar', 'Notion', 'Trello', 'Asana'].map(c => `<span style="padding:24px 34px;border:2px solid var(--line);border-radius:20px;font:600 ${fsz(TALL ? 46 : 38)}px var(--font);background:#fff">${c}</span>`).join(''), 'abs');
  chips.style.cssText += `display:flex;flex-wrap:wrap;justify-content:center;gap:18px;width:${CW}px`;
  const cta = big('Every WhyThem report<br>comes with one.', fsz(TALL ? 80 : 70));
  render = t => {
    t = clamp(t, 0, FILM.duration);
    const o1 = range(t, 7.3, 7.7);
    put(h1, { x: CX, y: lerp(Y(0.42), Y(TALL ? 0.18 : 0.13), E.inOutCubic(range(t, 0.9, 1.4))), s: lerp(1.04, 0.78, E.inOutCubic(range(t, 0.9, 1.4))), o: 1 - o1, blur: o1 * 10 });
    const pi = spring(range(t, 1.2, 2.0));
    put(plan, { x: CX, y: Y(TALL ? 0.52 : 0.57) + (1 - pi) * 70, o: clamp(pi * 1.4) * (1 - o1), blur: o1 * 10, s: TALL ? 1.12 : 1 });
    let done = 0;
    tasks.forEach((k, i) => { const d = t > 2.6 + i * 0.75; if (d) done++; k.box.style.background = d ? 'var(--accent)' : '#fff'; k.box.style.borderColor = d ? 'var(--accent)' : 'var(--line)'; k.box.textContent = d ? '✓' : ''; k.txt.style.color = d ? 'var(--muted)' : 'var(--ink)'; k.txt.style.textDecoration = d ? 'line-through' : 'none'; });
    pd.textContent = `${done} of 5 done`; pp.textContent = `${done * 20}%`; pb.style.width = `${done * 20}%`;
    reveal(h2, t, 7.6, 11.4, CX, Y(TALL ? 0.33 : 0.26));
    const ci = range(t, 8.0, 8.6), co = range(t, 11.3, 11.6);
    put(chips, { x: CX, y: Y(TALL ? 0.48 : 0.56), o: E.outCubic(ci) * (1 - co), blur: co * 8, s: lerp(0.94, 1, spring(ci)) });
    endCard(t, 11.6, cta);
  };
}

if (EP === 'rerun') {
  FILM.duration = 15;
  const h1 = big('Did your fixes<br>actually work?', fsz(TALL ? 100 : 90));
  const card = el('', 'abs card'); card.style.cssText += `width:${CW}px;padding:48px 56px`;
  card.innerHTML = `<div style="font:500 ${fsz(24)}px var(--mono);letter-spacing:.18em;color:var(--muted)">WHAT CHANGED SINCE DEC 22</div>
  <div class="row" style="margin-top:26px;justify-content:space-between"><span style="font:600 ${fsz(40)}px var(--font)">AI Visibility Score</span><span style="font:700 ${fsz(64)}px var(--font);letter-spacing:-.03em"><span id="s0">18</span> → <span id="s1" style="color:var(--accent)">18</span></span></div>
  <div class="row" style="margin-top:22px;justify-content:space-between"><span style="font:600 ${fsz(40)}px var(--font)">Mentioned in</span><span style="font:700 ${fsz(56)}px var(--font)">12% → <span id="m1" style="color:var(--accent)">12%</span></span></div>
  <div id="eng" style="margin-top:30px"></div>`;
  const s1 = card.querySelector('#s1'), m1 = card.querySelector('#m1'), eng = card.querySelector('#eng');
  const engs = [['ChatGPT', 8, 31], ['Gemini', 14, 38], ['Perplexity', 20, 44], ['Google AI Overviews', 6, 22]].map(([n, a, b]) => {
    const r = el(`<span style="width:${TALL ? 330 : 300}px;font:500 ${fsz(32)}px var(--font)">${n}</span><div class="bar"><i style="width:${a}%;background:var(--accent)"></i></div><span style="width:110px;text-align:right;font:600 ${fsz(30)}px var(--mono);color:var(--accent)">+0</span>`, 'row', eng);
    r.style.marginTop = '18px'; return { a, b, bar: r.querySelector('i'), lab: r.querySelectorAll('span')[1] };
  });
  const won = el('', 'abs card'); won.style.cssText += `width:${CW}px;padding:40px 52px`;
  won.innerHTML = `<div style="font:600 ${fsz(34)}px var(--font);color:#065f46">Questions you now win</div>` + ['“Best CRM for a small sales team?”', '“Affordable CRM with email sequences?”', '“CRM that syncs with Gmail?”'].map(q => `<div style="margin-top:18px;font:500 ${fsz(36)}px var(--font)">✓ ${q}</div>`).join('');
  const h2 = big('Same questions.<br>Same engines.<br><span style="color:var(--accent)">Before and after.</span>', fsz(TALL ? 84 : 72));
  const cta = big('Free re-run included<br>with every Pro Report.', fsz(TALL ? 76 : 68));
  render = t => {
    t = clamp(t, 0, FILM.duration);
    const o1 = range(t, 7.4, 7.8);
    put(h1, { x: CX, y: lerp(Y(0.42), Y(TALL ? 0.17 : 0.12), E.inOutCubic(range(t, 0.9, 1.4))), s: lerp(1.04, 0.74, E.inOutCubic(range(t, 0.9, 1.4))), o: 1 - o1, blur: o1 * 10 });
    const ci = spring(range(t, 1.2, 2.0));
    put(card, { x: CX, y: Y(TALL ? 0.47 : 0.57) + (1 - ci) * 70, o: clamp(ci * 1.4) * (1 - o1), blur: o1 * 10, s: TALL ? 1.1 : 1 });
    const g = E.outCubic(range(t, 2.4, 4.4));
    s1.textContent = Math.round(lerp(18, 41, g)); m1.textContent = Math.round(lerp(12, 34, g)) + '%';
    engs.forEach((e, i) => { const p = E.outExpo(range(t, 2.8 + i * 0.2, 4.6 + i * 0.2)); e.bar.style.width = lerp(e.a, e.b, p) + '%'; e.lab.textContent = '+' + Math.round((e.b - e.a) * p); });
    const wi = range(t, 4.9, 5.5);
    won.style.display = TALL && t > 4.8 && t < 7.8 ? '' : 'none'; // no room in 4:5
    put(won, { x: CX, y: Y(TALL ? 0.8 : 0.86), o: E.outCubic(wi) * (1 - o1), s: TALL ? 1.06 : 0.9 });
    reveal(h2, t, 7.8, 11.3, CX, Y(0.45));
    endCard(t, 11.5, cta);
  };
}

if (EP === 'launch') {
  FILM.duration = 14;
  const tag = el('LAUNCH OFFER', 'abs'); tag.style.cssText += `background:var(--accent);color:#fff;border-radius:999px;padding:16px 34px;font:600 ${fsz(30)}px var(--mono);letter-spacing:.18em`;
  const price = big('Pro Report<br><span style="color:var(--accent)">$99</span>', fsz(TALL ? 150 : 130));
  const was = el('until Jan 15 · then $149', 'abs'); was.style.cssText += `font:600 ${fsz(44)}px var(--font);color:var(--muted)`;
  const feats = ['50 buyer questions · 5 AI engines + live web', 'Who AI recommends instead of you', 'The pages AI reads, to get onto', 'Fix kit + 4-week content plan', 'Action plan for your team', 'Free re-run: before / after'].map((f) => { const e = el(`<span style="color:var(--accent);margin-right:18px">✓</span>${f}`, 'abs'); e.style.cssText += `font:600 ${fsz(TALL ? 52 : 44)}px var(--font);letter-spacing:-.01em;width:${CW}px`; return e; });
  const once = big('One-time. No subscription.<br><span style="color:var(--muted);font-weight:600">7-day money-back guarantee.</span>', fsz(TALL ? 64 : 56));
  const cta = big('Start with a free check.', fsz(TALL ? 80 : 72));
  render = t => {
    t = clamp(t, 0, FILM.duration);
    const o1 = range(t, 3.6, 4.0);
    put(tag, { x: CX, y: Y(TALL ? 0.3 : 0.24), o: 1 - o1 });
    const pi = spring(range(t, 0.0, 0.8));
    put(price, { x: CX, y: Y(TALL ? 0.45 : 0.46), s: lerp(0.9, 1, pi), o: (1 - o1) * clamp(pi * 2 + 0.6), blur: o1 * 10 });
    put(was, { x: CX, y: Y(TALL ? 0.6 : 0.68), o: E.outCubic(range(t, 0.8, 1.3)) * (1 - o1) });
    feats.forEach((f, i) => { const a = 4.0 + i * 0.45; const p = range(t, a, a + 0.5), o = range(t, 8.4, 8.8); put(f, { x: CX + (1 - E.outQuint(p)) * 80, y: Y(TALL ? 0.3 : 0.22) + i * (TALL ? 130 : 100), o: E.outCubic(p) * (1 - o), blur: o * 8 }); });
    reveal(once, t, 8.8, 10.8, CX, Y(0.45));
    endCard(t, 11.0, cta);
  };
}
