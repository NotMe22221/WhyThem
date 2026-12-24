// In-page helpers shared by capture.cjs and recapture-eg.cjs (strings, run with page.evaluate).

// Hide the lines that quote a price which will change (home "Early-buyer pricing: the Pro Report is $49 for the next
// 10 buyers…" badge line, the "10 left at $49, then $79" slot notes on the cards; older "Launch offer" / "Launch price
// until …" lines too) for the evergreen captures.
const HIDE_LAUNCH = `(() => { let n = 0;
  document.querySelectorAll('.badge-accent').forEach(b => { if (/Launch offer|Early-buyer pricing/.test(b.textContent)) { b.parentElement.style.display = 'none'; n++; } });
  document.querySelectorAll('p').forEach(e => { if (/^(Launch price until|\\d+ left at \\$)/.test(e.textContent.trim())) { e.style.display = 'none'; n++; } });
  return n; })()`;

// Every "$<digits>" run (card prices, "full reports from $9") and slot count ("10 left"), in the page. These
// move with real sales, so the evergreen captures blur them rather than freeze today's number.
const PRICE_WALK = `(fn) => {
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const hits = [];
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const el = n.parentElement; if (!el || el.closest('script,style,noscript')) continue;
    for (const m of n.textContent.matchAll(/\\$\\d[\\d,]*(?:\\.\\d+)?|\\b\\d+ left\\b/g)) hits.push({ n, i: m.index, len: m[0].length, text: m[0] });
  }
  return hits.map(fn).filter(Boolean);
}`;
// Wrap each price in a blurred span (inline, so the layout does not move). Run after HIDE_LAUNCH, before the -eg shot.
const BLUR_PRICES = `(() => { const hits = (${PRICE_WALK})(h => h);
  for (const h of hits.reverse()) {
    const r = document.createRange(); r.setStart(h.n, h.i); r.setEnd(h.n, h.i + h.len);
    const s = document.createElement('span'); s.style.filter = 'blur(0.28em)'; s.dataset.blurredPrice = '1';
    r.surroundContents(s);
  }
  return hits.length; })()`;

module.exports = { HIDE_LAUNCH, BLUR_PRICES };
