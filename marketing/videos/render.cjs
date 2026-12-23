// Render a time-based HTML film to MP4 or stills.
// node render.cjs film.html out.mp4 [--ar 9x16|16x9|1x1|4x5] [--ep name] [--offer launch|evergreen] [--cut 30|15] [--captions] [--fps 30]
// node render.cjs film.html stills/ --stills 0,3,6 [same options]      (PNG per time)
// node render.cjs film.html poster.jpg --poster [t] [same options]      (one JPEG at t, default the film's poster time)
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const flag = k => args.includes(k);
const [html, out] = args;
const ar = opt('--ar', '9x16'), stills = opt('--stills'), ep = opt('--ep'), offer = opt('--offer'), cut = opt('--cut'), caps = flag('--captions');
const poster = flag('--poster') ? (opt('--poster') && !opt('--poster').startsWith('--') ? Number(opt('--poster')) : 'auto') : null;
(async () => {
  const b = await chromium.launch();
  const url = 'file://' + path.resolve(html) + `?render=1&ar=${ar}${ep ? `&ep=${ep}` : ''}${offer ? `&offer=${offer}` : ''}${cut ? `&cut=${cut}` : ''}${caps ? '&captions=1' : ''}`;
  const probe = await b.newPage(); await probe.goto(url);
  await probe.waitForFunction('window.__film && window.__film.ready', null, { timeout: 30000 });
  const film = await probe.evaluate('({W: window.__film.W, H: window.__film.H, d: window.__film.duration, f: window.__film.fps, poster: window.__film.poster})');
  await probe.close();
  const page = await b.newPage({ viewport: { width: film.W, height: film.H }, deviceScaleFactor: 1 });
  await page.goto(url); await page.waitForFunction('window.__film && window.__film.ready', null, { timeout: 30000 });
  if (stills) {
    fs.mkdirSync(out, { recursive: true });
    const tag = `${ep ? ep + '-' : ''}${cut ? 'cut' + cut + '-' : ''}${ar}${caps ? '-cc' : ''}`;
    for (const s of stills.split(',')) { await page.evaluate(`window.__film.seek(${s})`); await page.screenshot({ path: path.join(out, `${tag}-t${Number(s).toFixed(2).padStart(5, '0')}.png`) }); }
    console.log('stills ->', out); await b.close(); return;
  }
  if (poster !== null) {
    const t = poster === 'auto' ? film.poster : poster;
    await page.evaluate(`window.__film.seek(${t})`); await page.screenshot({ path: out, type: 'jpeg', quality: 92 });
    console.log(`poster t=${t} -> ${out}`); await b.close(); return;
  }
  const fps = Number(opt('--fps', film.f)), n = Math.round(film.d * fps);
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-preset', 'medium', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let i = 0; i < n; i++) {
    await page.evaluate(`window.__film.seek(${i / fps})`);
    const buf = await page.screenshot({ type: 'jpeg', quality: 95 });
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
    if (i % fps === 0) process.stdout.write(`\r${i}/${n}`);
  }
  ff.stdin.end(); await new Promise(r => ff.on('close', r)); await b.close();
  console.log(`\nwrote ${out} (${n} frames @ ${fps}fps, ${film.W}x${film.H})`);
})().catch(e => { console.error(e); process.exit(1); });
