# Founder video kit (Product Hunt maker comment, LinkedIn, X)

A 35–45 second talking-head video you record on your phone, plus a 15-second vertical cut, and how to join it to the
15-second product cut that's already rendered (`videos/whythem-cut15-9x16-captioned.mp4`).

**Honesty rules (same as the site):** every number you say comes from your own screen on the day. Your own free-check
result, the price on whythem.dev/pricing that morning, the launch deal as the site shows it. Don't round up, don't say
"selling fast", and **never ask for upvotes** (Product Hunt removes launches for it). "I'd love your feedback" is fine.

## The facts you'll quote (check them the morning you record)

| What | Truth | Where to check |
|---|---|---|
| Free check | About a minute, no sign-up, 5 buyer questions on 2 AI engines | Homepage form |
| Paid reports | One-time payment, no subscription, 7-day money-back guarantee | /pricing |
| Early-buyer pricing | **Per product:** each product's price goes up **$30 after every 10 of its own real paid sales** (up to $500). Guard rails: the Snapshot always stays at least $30 below the Pro Report (so it can stay put while Pro sales climb), and done-for-you stays at least $100 above it. Snapshot started at $9, Pro Report at $49 | /pricing, "Early-buyer pricing" box: say **today's** Pro price, not the starting one |
| Price hold | Needs **the free check plus an email**: run the check, add your email, and today's Snapshot and Pro prices are held for 48 hours, even if the price steps up meanwhile | The free-check result |
| Launch deal | Code **HUNTED**: 25% off, first 100 uses, from launch (Tue Dec 29, 12:01 AM PT) until **Fri Jan 1, 12:00 AM PT** (the end of Thursday Dec 31, Pacific). Stripe stops accepting it then | The Product Hunt bar on the site on launch day |

The deal only exists from Tue Dec 29 to the end of Thu Dec 31 (PT). Record **two takes of the deal line**: one with it
(post only Dec 29–31) and one without (for anything you post after, or that stays up).

## Script: 35–45 seconds (about 105 words)

Read it out loud twice before recording and change any word you wouldn't say. Bracketed bits are your real numbers.

| Time | Shot | You say |
|---|---|---|
| 0–3 s | **A** face, close | "I ran a free AI check on my own company. AI mentioned us in [2] of 10 answers. [Competitor]? [8]." |
| 3–11 s | **A** | "Buyers ask ChatGPT, Gemini and Perplexity who to buy now. And one screenshot tells you nothing: ask again and you get a different list." |
| 11–21 s | **B** screen recording of your check | "So I built WhyThem. Paste your website, and in about a minute it shows who AI recommends instead of you, and how often." |
| 21–31 s | **A** | "The full report is one payment, no subscription. Early buyers pay less: the price goes up thirty dollars every ten sales." |
| 31–36 s | **A** (launch week only) | "And this week, code HUNTED takes twenty-five percent off, until Thursday night, Pacific." |
| 36–43 s | **A**, end on a smile; end card text *whythem.dev* | "Run the free check on your own site and tell me what it got wrong. whythem.dev." |

Without the deal line it runs about 37 seconds. The hook (0–3 s) must be **your real result** from the free check you
screen-record; if your own numbers aren't striking, use: "Ask ChatGPT who to buy in your category. Are you on the list?"

On Product Hunt itself, the maker comment ends with a question, not a link: "…and tell me what it got wrong in the comments."

## 15-second vertical variant (about 38 words)

| Time | Shot | You say |
|---|---|---|
| 0–3 s | **A** | "AI mentioned my company in [2] of 10 answers. [Competitor]: [8]." |
| 3–9 s | **B** | "WhyThem shows who AI recommends instead of you. Free check, about a minute." |
| 9–15 s | **A** | "Early buyers pay less: plus thirty dollars every ten sales. whythem.dev." |

Launch week: swap the last line for "Launch week: code HUNTED, twenty-five percent off, until Thursday night. whythem.dev."

## Shot list

1. **A-roll, face (9:16 vertical).** 3 full takes of the whole script, then each line on its own as a pickup.
2. **B-roll, your real free check.** Screen-record (iPhone: Control Centre → Screen Recording; Android: Quick settings →
   Screen record; desktop: Cmd+Shift+5 / Win+Alt+R) going to whythem.dev, typing **your** domain, pressing
   *Check my AI visibility*, the progress list, then the result with the bars. Hold the result 3 seconds. Use the phone
   in portrait so it fills a vertical frame. Turn on Do Not Disturb first, so no notification shows.
3. **Optional insert, launch day:** your Product Hunt page on screen for 2 seconds (no vote count in frame, no "upvote" words).
4. **Room tone:** 5 seconds of silence where you recorded (helps when cutting).

## Framing, light, sound

- **Framing:** phone vertical, on a stack of books or a tripod at eye level, 50–70 cm away. Eyes on the upper third
  line, a little headroom, shoulders in frame. Look at the lens, not the screen. Use the back camera
  (1080p or 4K at 30 fps); front camera is fine if it's the only way to frame yourself. Tap-and-hold on your face to
  lock focus and exposure (AE/AF lock).
- **Light:** face a window (daylight on your face, never behind you). Turn off the ceiling light if it's a different
  colour. In the evening: one lamp behind the phone, slightly to one side, bounced off a wall.
- **Sound:** this matters more than the picture. A small room with soft things (curtains, sofa, rug), doors closed,
  fridge/AC off. Best: a wired lavalier clipped 20 cm below your chin. Next best: wired earbuds' mic. Otherwise keep the
  phone within 50 cm. Do one 10-second test and listen on headphones before the real takes.
- **Delivery:** stand if you can, speak slightly faster than feels natural, smile on the first and last line, one
  breath per line. Cut every "um" in the edit.
- **Captions:** most people watch muted. Add burned-in captions in your editor (CapCut, Instagram/LinkedIn's
  auto-captions: correct "WhyThem" by hand). Keep them in the middle third so the app buttons don't cover them.

## Edit and splice with the 15-second product cut

Cut your A-roll and B-roll together in any phone editor (CapCut, iMovie, InShot) and export **1080×1920** (vertical),
30 fps, as `founder.mp4`. Then add the product cut after it. Run from the repo root (`ffmpeg` needed). Each command
brings your clip to the product cut's frame, frame rate and sound format, brings your voice to the same loudness
(-14 LUFS) and joins the two. None of them crops your face: the vertical one fills the frame (same shape), the square
and wide ones show your whole vertical clip in the middle over a blurred, darkened copy of itself (pillarbox).

**Vertical 9:16 (Instagram/TikTok/Shorts, X):**

```bash
ffmpeg -i founder.mp4 -i marketing/videos/whythem-cut15-9x16-captioned.mp4 -filter_complex "[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,setsar=1,format=yuv420p[v0];[0:a]aresample=48000,aformat=channel_layouts=stereo,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a0];[1:v]fps=30,setsar=1,format=yuv420p[v1];[1:a]aresample=48000,aformat=channel_layouts=stereo[a1];[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]" -map "[v]" -map "[a]" -c:v libx264 -crf 20 -preset medium -c:a aac -b:a 192k -movflags +faststart founder-plus-cut15-9x16.mp4
```

**Square 1:1 (LinkedIn feed, X):** your whole clip, not cropped, over a blurred copy:

```bash
ffmpeg -i founder.mp4 -i marketing/videos/whythem-cut15-1x1-captioned.mp4 -filter_complex "[0:v]fps=30,split=2[bg][fg];[bg]scale=1080:1080:force_original_aspect_ratio=increase,crop=1080:1080,boxblur=40:2,eq=brightness=-0.08[bgb];[fg]scale=1080:1080:force_original_aspect_ratio=decrease[fgs];[bgb][fgs]overlay=(W-w)/2:(H-h)/2,setsar=1,format=yuv420p[v0];[0:a]aresample=48000,aformat=channel_layouts=stereo,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a0];[1:v]fps=30,setsar=1,format=yuv420p[v1];[1:a]aresample=48000,aformat=channel_layouts=stereo[a1];[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]" -map "[v]" -map "[a]" -c:v libx264 -crf 20 -preset medium -c:a aac -b:a 192k -movflags +faststart founder-plus-cut15-1x1.mp4
```

**Wide 16:9 (YouTube, the Product Hunt maker video link):** your whole vertical clip pillarboxed over a blurred copy:

```bash
ffmpeg -i founder.mp4 -i marketing/videos/whythem-cut15-16x9.mp4 -filter_complex "[0:v]fps=30,split=2[bg][fg];[bg]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,boxblur=40:2,eq=brightness=-0.08[bgb];[fg]scale=1920:1080:force_original_aspect_ratio=decrease[fgs];[bgb][fgs]overlay=(W-w)/2:(H-h)/2,setsar=1,format=yuv420p[v0];[0:a]aresample=48000,aformat=channel_layouts=stereo,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a0];[1:v]fps=30,setsar=1,format=yuv420p[v1];[1:a]aresample=48000,aformat=channel_layouts=stereo[a1];[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]" -map "[v]" -map "[a]" -c:v libx264 -crf 20 -preset medium -c:a aac -b:a 192k -movflags +faststart founder-plus-cut15-16x9.mp4
```

(All three were tested on Dec 29 with a generated 1080×1920 test clip with sound: each runs and gives the right frame
size, 30 fps and 48 kHz stereo.)

- **Trim your clip first** without re-editing: add `-ss 0.4 -to 38.5` before `-i founder.mp4`.
- **Your clip has no sound track** (rare: some screen recordings): record the voice again, ffmpeg needs audio on both.
- **Your clip is already square or wide:** the same commands work; it simply fills more of the frame.
- The 15-second product cut says "Start with a free check. It takes about a minute." and ends on the whythem.dev card,
  so your own clip should end on the ask, not on the URL a second time.

Result: about 30 seconds for the 15-second variant + cut, about 55 seconds for the full script + cut (fine for LinkedIn
and X; for Product Hunt's maker comment, post the full-script version on YouTube or Loom and link it).

## Where it goes

| Where | File | Caption (edit into your voice) |
|---|---|---|
| Product Hunt, maker comment | YouTube/Loom link to `founder-plus-cut15-16x9.mp4` (or your raw 40 s clip) | First comment from `PRODUCT_HUNT.md` |
| LinkedIn, launch day 6–8 AM PT | `founder-plus-cut15-1x1.mp4` | "We're live on Product Hunt today. I'd love your feedback: run the free check on your own site and tell me what it got wrong." Product Hunt link in the first comment |
| X | `founder-plus-cut15-9x16.mp4` or the 1:1 | Same, shorter. Link in a reply |
| Jan 4 second wave | The no-deal take + cut | Real numbers from the week only |
