// In-page helpers shared by capture.cjs and ../../assets/ph/make-gallery.cjs (strings, run with page.evaluate).
// The films and gallery images are evergreen: prices and slot counts move with real sales, so no capture may freeze one.

// Hide the lines that quote a price or slot count which will change: the home / free-check "Early-buyer pricing" line
// ("Pro Report: 10 of 10 left at $49, then $79…"), the "10 left at $49, then $79" notes on the pricing cards, the
// "10 of 10 left at $9, then $19." line under each ladder track (older "Launch offer" / "Launch price until …" too),
// the live activity line and the Product Hunt bar.
const HIDE_LAUNCH = `(() => { let n = 0;
  document.querySelectorAll('.badge-accent').forEach(b => { if (/Launch offer|Early-buyer pricing/.test(b.textContent)) { b.parentElement.style.display = 'none'; n++; } });
  document.querySelectorAll('p').forEach(e => { if (/^(Launch price until|\\d+ left at \\$|\\d+ of \\d+ left at \\$)/.test(e.textContent.trim())) { e.style.display = 'none'; n++; } });
  document.querySelectorAll('[aria-label="Recent activity"], .ph-bar').forEach(e => { e.style.display = 'none'; });
  return n; })()`;

// Every "$<digits>" run (card prices, "from $9"), slot count ("10 of 10 left", "10 left") and hold deadline
// ("Sun Dec 27, 6:14am (your time)") in the page.
const PRICE_WALK = `(fn) => {
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const hits = [];
  const re = /\\$\\d[\\d,]*(?:\\.\\d+)?|\\b\\d+ of \\d+ left\\b|\\b\\d+ left\\b|\\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun) [A-Z][a-z]{2} \\d{1,2}, \\d{1,2}:\\d{2}\\s?(?:am|pm)(?: \\(your time\\))?/g;
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const el = n.parentElement; if (!el || el.closest('script,style,noscript')) continue;
    for (const m of n.textContent.matchAll(re)) hits.push({ n, i: m.index, len: m[0].length, text: m[0] });
  }
  return hits.map(fn).filter(Boolean);
}`;
// Wrap each hit in a blurred span (inline, so the layout does not move). Run after HIDE_LAUNCH, before the shot.
const BLUR_PRICES = `(() => { const hits = (${PRICE_WALK})(h => h);
  for (const h of hits.reverse()) {
    const r = document.createRange(); r.setStart(h.n, h.i); r.setEnd(h.n, h.i + h.len);
    const s = document.createElement('span'); s.style.filter = 'blur(0.28em)'; s.dataset.blurredPrice = '1';
    r.surroundContents(s);
  }
  return hits.length; })()`;

module.exports = { HIDE_LAUNCH, BLUR_PRICES };
