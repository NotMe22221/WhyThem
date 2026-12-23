#!/usr/bin/env python3
"""Build the launch film timeline from the real voiceover audio.

Reads audio/vo*.mp3 durations (ffprobe) and audio/words.json, applies a small tempo-up (TEMPO),
lays the lines out with short gaps, and writes:
  timings.json  (used by mix.sh and the SRT writer)
  timings.js    (window.TIMINGS for the film HTML)
  whythem-launch-film[-evergreen].srt  (captions for YouTube / LinkedIn)
Each variant ("launch" with the $99 line, "evergreen" without) gets its own timeline.
"""
import json, os, subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
TEMPO = 1.04          # 4% faster delivery: keeps the film near a minute without sounding rushed
START = 0.5           # music intro before the first word
GAP = 0.3             # pause between lines
END_HOLD = 1.9        # end card hold after the last word
TEXT = {
    "vo1": "Your buyers have stopped Googling. They ask AI who to buy.",
    "vo2": "In fact, 51% of B2B software buyers now start their research in an AI chatbot more often than in Google. So when they ask… is your company on the list?",
    "vo3": "And one screenshot won't tell you. Ask again… and you get a different answer.",
    "vo4": "WhyThem asks the questions your buyers ask, many times, across ChatGPT, Gemini, Perplexity, Claude, and Google's AI Overviews.",
    "vo5": "You see who AI recommends instead of you, how often, and the exact pages it reads before it decides.",
    "vo6": "Then you get a ranked fix plan, drafted pages and pitches… and a re-run to prove it worked.",
    "vo7": "Every number links to the raw answer behind it. One payment. No subscription.",
    "vo8a": "Start with a free check in 60 seconds. The Pro Report is $99 until January 15.",
    "vo8b": "Start with a free check. It takes 60 seconds.",
    "vo9": "WhyThem. See who AI recommends instead of you… and what to fix.",
}
VARIANTS = {
    "launch": ["vo1", "vo2", "vo3", "vo4", "vo5", "vo6", "vo7", "vo8a", "vo9"],
    "evergreen": ["vo1", "vo2", "vo3", "vo4", "vo5", "vo6", "vo7", "vo8b", "vo9"],
}


def duration(path):
    return float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path]).decode().strip())


words = json.load(open(os.path.join(HERE, "audio", "words.json")))


def build(ids):
    t, lines = START, []
    for i, vid in enumerate(ids):
        if i:
            t += GAP + (0.1 if vid == "vo9" else 0)  # a breath before the sign-off
        d = duration(os.path.join(HERE, "audio", f"{vid}.mp3")) / TEMPO
        ws = [[w, round(t + s / TEMPO, 3), round(t + e / TEMPO, 3)] for w, s, e in words[vid]]
        # The scene for a line is keyed by its role, so vo8a/vo8b both drive the "offer" scene.
        lines.append({"id": vid, "role": "vo8" if vid.startswith("vo8") else vid, "file": f"audio/{vid}.mp3", "start": round(t, 3), "end": round(t + d, 3), "words": ws, "text": TEXT[vid]})
        t += d
    return {"lines": lines, "duration": round(t + END_HOLD, 2)}


def word_start(line, prefix):
    for w, s, e in line["words"]:
        if w.lower().startswith(prefix.lower()):
            return s
    raise KeyError(prefix)


out = {"tempo": TEMPO}
for name, ids in VARIANTS.items():
    tl = build(ids)
    L = {l["role"]: l for l in tl["lines"]}
    # Moments shared by the picture and the sound (UI clicks): plan ticks and the free-check button press.
    tl["clicks"] = [
        round(word_start(L["vo6"], "ranked"), 3),
        round(word_start(L["vo6"], "plan"), 3),
        round(word_start(L["vo6"], "drafted"), 3),
        round(word_start(L["vo8"], "seconds") + 0.25, 3),
    ]
    out[name] = tl

json.dump(out, open(os.path.join(HERE, "timings.json"), "w"), indent=1)
open(os.path.join(HERE, "timings.js"), "w").write("window.TIMINGS = " + json.dumps(out) + ";\n")


def srt_time(x):
    ms = int(round(x * 1000))
    h, ms = divmod(ms, 3600000)
    m, ms = divmod(ms, 60000)
    s, ms = divmod(ms, 1000)
    return f"{h:02}:{m:02}:{s:02},{ms:03}"


def captions(tl, max_chars=42):
    """Split each line into caption cues of at most ~2 short lines, timed from the word timestamps."""
    cues = []
    for line in tl["lines"]:
        chunk = []
        for w in line["words"]:
            chunk.append(w)
            text = " ".join(x[0] for x in chunk)
            if len(text) > max_chars or w[0].endswith((".", "?", "…")):
                cues.append((chunk[0][1], chunk[-1][2], text))
                chunk = []
        if chunk:
            cues.append((chunk[0][1], chunk[-1][2], " ".join(x[0] for x in chunk)))
    return cues


for name in VARIANTS:
    suffix = "" if name == "launch" else "-evergreen"
    cues = captions(out[name])
    with open(os.path.join(HERE, "..", f"whythem-launch-film{suffix}.srt"), "w") as f:
        for i, (a, b, text) in enumerate(cues, 1):
            nxt = cues[i][0] - 0.02 if i < len(cues) else b + 0.6
            f.write(f"{i}\n{srt_time(a)} --> {srt_time(min(b + 0.15, nxt))}\n{text}\n\n")

for name in VARIANTS:
    print(name, "duration", out[name]["duration"], "lines", [(l["id"], l["start"], l["end"]) for l in out[name]["lines"]])
