#!/usr/bin/env python3
"""Build the launch film timeline from the real voiceover audio.

Reads audio/vo*.mp3 durations (ffprobe) and audio/words.json, applies a small tempo-up (TEMPO),
lays the lines out with short gaps, and writes:
  timings.json  (used by mix.sh and the SRT writer)
  timings.js    (window.TIMINGS for the film HTML)
  whythem-launch-film-evergreen.srt/.vtt, whythem-cut30-evergreen.srt/.vtt, whythem-cut15.srt/.vtt
      (sidecar captions for YouTube / LinkedIn / the homepage <video> <track>)
Each timeline gets its own entry:
  evergreen                   the full film; the price beat is vo8c ("Early buyers pay less. The price goes up every
                              ten sales… so start with a free check today."): it names no price, so it never goes stale
  cut30_evergreen             ~31 s cut-down: vo1, vo5, vo6, vo8c, vo9
  cut15                       ~16 s cut-down: vo1, vo5, vo8b ("Start with a free check. It takes about a minute."), end card
(The old "launch" timelines quoted a dated launch price (vo8a) and were retired with the slot pricing.)
Every timeline also carries "caps": short 2-6 word phrase chunks with word timings, for burned-in captions
(the film's ?captions=1 mode). Re-running is deterministic.
"""
import json, os, subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
TEMPO = 1.04          # 4% faster delivery: keeps the film near a minute without sounding rushed
START = 0.5           # music intro before the first word
GAP = 0.3             # pause between lines
END_HOLD = 1.9        # end card hold after the last word
HOLD_RUN = 0.5        # the running check after the free-check press (films with the sign-off)
HOLD_READ = 2.6       # the price-hold result, alone on screen before the sign-off starts
TEXT = {
    "vo1": "Your buyers have stopped Googling. They ask AI who to buy.",
    "vo2": "In fact, 51% of B2B software buyers now start their research in an AI chatbot more often than in Google. So when they ask… is your company on the list?",
    "vo3": "And one screenshot won't tell you. Ask again… and you get a different answer.",
    "vo4": "WhyThem asks the questions your buyers ask, many times, across ChatGPT, Gemini, Perplexity, Claude, and Google's AI Overviews.",
    "vo5": "You see who AI recommends instead of you, how often, and the exact pages it reads before it decides.",
    "vo6": "Then you get a ranked fix plan, drafted pages and pitches… and a re-run to see what changed.",
    "vo7": "Every number links to the raw answer behind it. One payment. No subscription.",
    "vo8c": "Early buyers pay less. The price goes up every ten sales… so start with a free check today.",
    "vo8b": "Start with a free check. It takes about a minute.",
    "vo9": "WhyThem. See who AI recommends instead of you… and what to fix.",
}
VARIANTS = {
    "evergreen": ["vo1", "vo2", "vo3", "vo4", "vo5", "vo6", "vo7", "vo8c", "vo9"],
    "cut30_evergreen": ["vo1", "vo5", "vo6", "vo8c", "vo9"],
    "cut15": ["vo1", "vo5", "vo8b"],
}
# The 15 s cut has no sign-off line: after the press the running check shows, then the end card comes up over
# "It takes about a minute" and holds a beat.
HOLD = {"cut15": 1.9}
# Sidecar caption files (next to the videos), per timeline.
SIDECAR = {"evergreen": "whythem-launch-film-evergreen", "cut30_evergreen": "whythem-cut30-evergreen", "cut15": "whythem-cut15"}


def duration(path):
    return float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path]).decode().strip())


words = json.load(open(os.path.join(HERE, "audio", "words.json")))
# vo8c came later, with its own word file ([{text, start, end}]); "sales..." is written with the ellipsis the rest use.
# vo6 and vo8b were re-recorded later ("…a re-run to see what changed.", "It takes about a minute.") in the same voice.
for _vid in ("vo8c", "vo6", "vo8b"):
    words[_vid] = [[w["text"].replace("...", "…"), w["start"], w["end"]] for w in json.load(open(os.path.join(HERE, "audio", f"{_vid}.words.json")))]


def build(ids, end_hold=END_HOLD):
    t, lines = START, []
    for i, vid in enumerate(ids):
        if i:
            t += GAP + (0.1 if vid == "vo9" else 0)  # a breath before the sign-off
        if vid == "vo9" and ids[i - 1] == "vo8c":
            # After the press on "today": a short look at the check running, then the result's 48-hour price hold has
            # to sit on screen long enough to read before the sign-off starts (HOLD_RUN + HOLD_READ).
            today = next(s for w, s, e in lines[-1]["words"] if w.lower().startswith("today"))
            t = max(t, today + 0.1 + HOLD_RUN + HOLD_READ)
        d = duration(os.path.join(HERE, "audio", f"{vid}.mp3")) / TEMPO
        ws = [[w, round(t + s / TEMPO, 3), round(t + e / TEMPO, 3)] for w, s, e in words[vid]]
        # The scene for a line is keyed by its role, so vo8b/vo8c both drive the "offer" scene.
        lines.append({"id": vid, "role": "vo8" if vid.startswith("vo8") else vid, "file": f"audio/{vid}.mp3", "start": round(t, 3), "end": round(t + d, 3), "words": ws, "text": TEXT[vid]})
        t += d
    return {"lines": lines, "duration": round(t + end_hold, 2)}


def word_start(line, prefix):
    for w, s, e in line["words"]:
        if w.lower().startswith(prefix.lower()):
            return s
    raise KeyError(prefix)


def word_end(line, prefix):
    for w, s, e in line["words"]:
        if w.lower().startswith(prefix.lower()):
            return e
    raise KeyError(prefix)


out = {"tempo": TEMPO}
for name, ids in VARIANTS.items():
    tl = build(ids, HOLD.get(name, END_HOLD))
    L = {l["role"]: l for l in tl["lines"]}
    # Moments shared by the picture and the sound (UI clicks), by name for the film and as a list for the mixer:
    # "Open in your plan" on "plan", two plan ticks on "drafted" and "pitches", the number in the report on "links",
    # and the free-check button press.
    m = {}
    if "vo6" in L:
        m["plan"] = round(word_start(L["vo6"], "plan"), 3)
        m["tick1"] = round(word_start(L["vo6"], "drafted") + 0.05, 3)
        m["tick2"] = round(word_start(L["vo6"], "pitches") + 0.05, 3)
    if "vo7" in L:
        m["num"] = round(word_start(L["vo7"], "links"), 3)
    if L["vo8"]["id"] == "vo8c":  # "…so start with a free check today.": the press lands on "today"
        m["press"] = round(word_start(L["vo8"], "today") + 0.1, 3)
        m["hold"] = round(m["press"] + HOLD_RUN, 3)  # the result with the price hold (not a click)
    else:  # vo8b, no sign-off: press right after "free check." so the end card can follow during "It takes about a minute."
        m["press"] = round(word_end(L["vo8"], "check") + 0.15, 3)
    tl["marks"] = m
    tl["clicks"] = sorted(v for k, v in m.items() if k != "hold")
    out[name] = tl

# Words a caption line should not end on: function words, and the adjectives of this script ("a free | check").
WEAK = {"a", "an", "the", "to", "of", "and", "in", "on", "with", "your", "their", "is", "who", "for", "than", "it", "so",
        "when", "they", "more", "free", "exact", "raw", "ranked", "fix", "different", "how"}
NOBREAK = {("ai", "chatbot"), ("ai", "overviews"), ("pro", "report"), ("fix", "plan,")}
SENT_END = (".", "?", "…", "!")


def _text(ws):
    return " ".join(w[0] for w in ws)


def _split(ws, max_words, max_chars):
    """Split one clause into groups that fit: no group ending on a weak word if avoidable, then the fewest groups,
    then the most even lengths."""
    n = len(ws)
    fits = lambda p: len(p) <= max_words and len(_text(p)) <= max_chars
    if fits(ws):
        return [ws]
    memo = {}

    def go(i):  # best split of ws[i:] -> (weak endings, groups, sum of squared lengths, groups list)
        if i == n:
            return (0, 0, 0, [])
        if i in memo:
            return memo[i]
        res = None
        for j in range(i + 1, n + 1):
            part = ws[i:j]
            if not fits(part):
                break
            rest = go(j)
            last = part[-1][0].lower().strip(",.…?")
            weak = (1 if j < n and (last in WEAK or (last, ws[j][0].lower()) in NOBREAK) else 0)
            cand = (rest[0] + weak, rest[1] + 1, rest[2] + len(_text(part)) ** 2, [part] + rest[3])
            if res is None or cand[:3] < res[:3]:
                res = cand
        memo[i] = res
        return res

    return go(0)[3]


def chunk_line(words, max_words, max_chars):
    clauses, cur = [], []
    for w in words:
        cur.append(w)
        if w[0].endswith(SENT_END + (",", ";", ":")):
            clauses.append(cur)
            cur = []
    if cur:
        clauses.append(cur)
    pieces = [p for c in clauses for p in _split(c, max_words, max_chars)]
    # Merge tiny pieces ("In fact," / "Gemini,") into a neighbour inside the same sentence when the result still fits.
    merged = True
    while merged:
        merged = False
        for i in range(len(pieces) - 1):
            a, b = pieces[i], pieces[i + 1]
            if a[-1][0].endswith(SENT_END) or len(a + b) > max_words or len(_text(a + b)) > max_chars:
                continue
            if len(a) <= 2 or len(b) <= 2:
                pieces[i:i + 2] = [a + b]
                merged = True
                break
    return pieces


def chunks(tl, max_words, max_chars):
    return [p for line in tl["lines"] for p in chunk_line(line["words"], max_words, max_chars)]


# Burned-in captions: short single-line phrases (2-6 words). Each shows from its first word until the next phrase
# starts (or a beat after its last word when a longer pause follows).
LEAD, TAIL, BRIDGE = 0.06, 0.35, 0.8
for name in VARIANTS:
    tl, caps = out[name], []
    ps = chunks(tl, 6, 28)
    for i, p in enumerate(ps):
        a, e = p[0][1] - LEAD, p[-1][2]
        nxt = ps[i + 1][0][1] - LEAD if i + 1 < len(ps) else None
        b = nxt if nxt is not None and nxt - e < BRIDGE else e + TAIL
        caps.append({"a": round(a, 3), "b": round(min(b, tl["duration"]), 3), "w": p})
    tl["caps"] = caps

json.dump(out, open(os.path.join(HERE, "timings.json"), "w"), indent=1)
open(os.path.join(HERE, "timings.js"), "w").write("window.TIMINGS = " + json.dumps(out) + ";\n")


def ts(x, sep):
    ms = int(round(x * 1000))
    h, ms = divmod(ms, 3600000)
    m, ms = divmod(ms, 60000)
    s, ms = divmod(ms, 1000)
    return f"{h:02}:{m:02}:{s:02}{sep}{ms:03}"


def captions(tl):
    """Sidecar cues: whole clauses up to ~42 characters (one comfortable line), timed from the word timestamps."""
    return [(p[0][1], p[-1][2], _text(p)) for p in chunks(tl, 9, 42)]


for name in VARIANTS:
    cues = captions(out[name])
    timed = []
    for i, (a, b, text) in enumerate(cues):
        nxt = cues[i + 1][0] - 0.02 if i + 1 < len(cues) else b + 0.6
        timed.append((a, min(b + 0.15, nxt), text))
    base = os.path.join(HERE, "..", SIDECAR[name])
    with open(base + ".srt", "w") as f:
        for i, (a, b, text) in enumerate(timed, 1):
            f.write(f"{i}\n{ts(a, ',')} --> {ts(b, ',')}\n{text}\n\n")
    with open(base + ".vtt", "w") as f:
        f.write("WEBVTT\n\n")
        for i, (a, b, text) in enumerate(timed, 1):
            f.write(f"{i}\n{ts(a, '.')} --> {ts(b, '.')}\n{text}\n\n")

for name in VARIANTS:
    print(name, "duration", out[name]["duration"], "lines", [(l["id"], l["start"], l["end"]) for l in out[name]["lines"]], "marks", out[name]["marks"])
