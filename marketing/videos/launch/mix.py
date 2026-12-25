#!/usr/bin/env python3
"""Mix the launch film soundtrack and mux it onto a rendered (silent) video.

  python3 mix.py <timeline> <silent.mp4> <out.mp4>
  timeline: evergreen | cut30_evergreen | cut15   (keys of timings.json, from timings.py)

- Voiceover lines placed at their timeline starts (same TEMPO as timings.py), so picture and words line up.
- Music bed trimmed to the film, faded in/out, sitting ~19 dB under the voice and ducked further while she speaks.
- Soft UI clicks on the on-screen clicks: "Open in your plan", the plan ticks, the number, the free-check button (timeline "clicks").
- Measured, then one static gain to -14 LUFS integrated with a -1.5 dBFS peak limiter (YouTube/Instagram/TikTok/LinkedIn normalise near there).
"""
import json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
variant, video_in, video_out = sys.argv[1], sys.argv[2], sys.argv[3]
T = json.load(open(os.path.join(HERE, "timings.json")))
if variant not in T or variant == "tempo":
    sys.exit(f"unknown timeline {variant!r}; one of: {', '.join(k for k in T if k != 'tempo')}")
tl, tempo = T[variant], T["tempo"]
D = tl["duration"]
MUSIC_DB = -16.5          # bed level relative to the raw files (VO ~ -24 LUFS, music ~ -14.4 LUFS)

inputs = ["-i", os.path.join(HERE, "audio", "music.mp3")]
for line in tl["lines"]:
    inputs += ["-i", os.path.join(HERE, line["file"])]
# One generated track holding every click: a short, soft 1.5 kHz tick with a fast decay.
# max(t-c,0) keeps exp() finite before each click (inf*0 would be NaN and silence the whole mix).
clk = "+".join(f"0.22*sin(2*PI*1500*(t-{c}))*exp(-70*max(t-{c},0))*between(t,{c},{c}+0.09)" for c in tl["clicks"])
inputs += ["-f", "lavfi", "-t", str(D), "-i", f"aevalsrc='{clk}':s=48000:c=mono"]

n = len(tl["lines"])
f = []
for i, line in enumerate(tl["lines"]):
    ms = int(round(line["start"] * 1000))
    # asetpts=N/SR/TB rebuilds timestamps from sample counts: without it the mixed stream starts at a negative time and a
    # later trim drops the first ~0.5s, pulling every line ahead of the picture.
    f.append(f"[{i + 1}:a]aresample=48000,aformat=channel_layouts=mono,atempo={tempo},asetpts=N/SR/TB,adelay={ms}:all=1,apad=whole_dur={D},asetpts=N/SR/TB[v{i}]")
f.append("".join(f"[v{i}]" for i in range(n)) + f"amix=inputs={n}:normalize=0:dropout_transition=0,asetpts=N/SR/TB[vo]")
f.append("[vo]asplit=2[voa][vokey]")
f.append(f"[0:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:{D},asetpts=PTS-STARTPTS,volume={MUSIC_DB}dB,"
         f"afade=t=in:st=0:d=0.5,afade=t=out:st={D - 2.4:.2f}:d=2.4,asetpts=N/SR/TB[mus]")
f.append("[mus][vokey]sidechaincompress=threshold=0.015:ratio=5:attack=25:release=420:makeup=1[duck]")
f.append(f"[{n + 1}:a]aresample=48000,aformat=channel_layouts=mono,volume=-6dB,asetpts=N/SR/TB[clk]")
f.append("[voa]aformat=channel_layouts=stereo[vos]")
f.append("[clk]aformat=channel_layouts=stereo[clks]")
f.append(f"[vos][duck][clks]amix=inputs=3:normalize=0:dropout_transition=0,asetpts=N/SR/TB,apad=whole_dur={D}[pre]")
graph = ";".join(f)

tmp = video_out + ".pre.wav"
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *inputs, "-filter_complex", graph, "-map", "[pre]", "-ar", "48000", "-t", str(D), tmp], check=True)

# Two-pass loudness normalisation.
meas = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", tmp, "-af", "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"], capture_output=True, text=True).stderr
j = json.loads(meas[meas.rindex("{"):meas.rindex("}") + 1])
# One static gain to -14 LUFS plus a peak limiter. (loudnorm falls back to its dynamic AGC when linear mode would clip,
# which lifts music-only gaps up to voice level; a fixed gain keeps the music sitting under the voice.)
gain = -14.0 - float(j["input_i"])
ln = f"volume={gain:.2f}dB,alimiter=limit=0.84:attack=5:release=60:level=false"
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", video_in, "-i", tmp, "-filter_complex", f"[1:a]{ln},aresample=48000[a]",
                "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-t", str(D), video_out], check=True)
os.remove(tmp)
print("wrote", video_out, "duration", D)
