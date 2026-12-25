#!/usr/bin/env bash
# Render + mix the full WhyThem launch-film set from whythem-launch-film.html.
#
#   cd marketing/videos && ./render-all.sh            # everything (long: every frame is a browser screenshot)
#   JOBS=3 ./render-all.sh                            # renders in parallel (default 2)
#   ONLY="cut15 explainer" ./render-all.sh            # just some groups: full | cut30 | cut15 | explainer
#
# Needs: node + playwright (global), ffmpeg/ffprobe, python3. Audio is reused from launch/audio (no new generations).
# Captures come from launch/capture.cjs (run it against a local dev server first when the UI changes).
#
# Outputs (marketing/videos/). Every film is evergreen: no price amount on screen (prices move with real sales); the
# price beat is the early-buyer ladder shape ("+$30 every 10 sales", vo8c). The old launch-offer versions (a dated
# launch price, vo8a) are retired.
#   whythem-launch-film-evergreen-16x9.mp4                full film, clean (Product Hunt / YouTube)
#   whythem-launch-film-evergreen-{9x16,1x1}-captioned.mp4   full film, burned-in captions
#   whythem-cut30-evergreen-16x9.mp4 / -{9x16,1x1}-captioned.mp4   ~32 s cut
#   whythem-cut15-16x9.mp4 / whythem-cut15-{9x16,1x1}-captioned.mp4  ~16 s cut (free-check line, no price)
#   whythem-explainer.mp4 (+ -poster.jpg, .vtt)           homepage explainer: evergreen 16:9, no burned captions,
#                                                         1280x720 H.264 crf 24 faststart; also copied to public/video/
#   *.srt / *.vtt                                         sidecar captions per timeline (written by launch/timings.py)
set -euo pipefail
cd "$(dirname "$0")"
export NODE_PATH="${NODE_PATH:-$(npm root -g)}"
JOBS="${JOBS:-2}"
ONLY="${ONLY:-full cut30 cut15 explainer}"
FILM=whythem-launch-film.html
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
want() { [[ " $ONLY " == *" $1 "* ]]; }

# Timelines, word timings, burned-caption chunks, SRT/VTT sidecars (deterministic; cheap).
python3 launch/timings.py >/dev/null

# One job per line: <timeline key> <out.mp4> <render.cjs options...>
JOBLIST="$TMP/jobs.txt"; : > "$JOBLIST"
job() { echo "$*" >> "$JOBLIST"; }
if want full; then
  job "evergreen whythem-launch-film-evergreen-16x9.mp4 --ar 16x9"
  job "evergreen whythem-launch-film-evergreen-9x16-captioned.mp4 --ar 9x16 --captions"
  job "evergreen whythem-launch-film-evergreen-1x1-captioned.mp4 --ar 1x1 --captions"
fi
if want cut30; then
  job "cut30_evergreen whythem-cut30-evergreen-16x9.mp4 --ar 16x9 --cut 30"
  job "cut30_evergreen whythem-cut30-evergreen-9x16-captioned.mp4 --ar 9x16 --cut 30 --captions"
  job "cut30_evergreen whythem-cut30-evergreen-1x1-captioned.mp4 --ar 1x1 --cut 30 --captions"
fi
if want cut15; then
  job "cut15 whythem-cut15-16x9.mp4 --ar 16x9 --cut 15"
  job "cut15 whythem-cut15-9x16-captioned.mp4 --ar 9x16 --cut 15 --captions"
  job "cut15 whythem-cut15-1x1-captioned.mp4 --ar 1x1 --cut 15 --captions"
fi
# The explainer is the evergreen 16:9 film: reuse that render when this run makes it, else render it on its own.
EXPLAINER_MASTER="$TMP/explainer-master.mp4"
if want explainer; then
  if want full; then EXPLAINER_MASTER=whythem-launch-film-evergreen-16x9.mp4
  else job "evergreen $EXPLAINER_MASTER --ar 16x9"; fi
fi

run_one() {
  local key="$1" out="$2"; shift 2
  local silent="$TMP/$(basename "$out" .mp4).silent.mp4"
  echo "▶ $out"
  node render.cjs "$FILM" "$silent" "$@" > "$silent.log" 2>&1 || { cat "$silent.log"; return 1; }
  python3 launch/mix.py "$key" "$silent" "$out" > /dev/null
  rm -f "$silent" "$silent.log"
  echo "✓ $out"
}
export -f run_one; export FILM TMP
xargs -P "$JOBS" -L 1 bash -c 'run_one "$@"' _ < "$JOBLIST"

if want explainer; then
  # Web encode: 1280x720 H.264, crf 24 (crf 26 measured ~4.1 MB, 24 ~4.9 MB on this mostly-flat film; the cap keeps
  # busy captures under ~8 MB), moov atom up front.
  ffmpeg -y -loglevel error -i "$EXPLAINER_MASTER" \
    -vf "scale=1280:720:flags=lanczos,format=yuv420p" -c:v libx264 -preset slow -crf 24 -profile:v high -level 4.0 \
    -maxrate 1200k -bufsize 2400k -g 60 -c:a aac -b:a 128k -ac 2 -movflags +faststart whythem-explainer.mp4
  # Poster: the check result with "you" outlined (window.__film.poster), straight from the film, at 1280x720.
  node render.cjs "$FILM" "$TMP/poster.jpg" --ar 16x9 --poster
  ffmpeg -y -loglevel error -i "$TMP/poster.jpg" -vf scale=1280:720:flags=lanczos -q:v 3 whythem-explainer-poster.jpg
  cp whythem-launch-film-evergreen.vtt whythem-explainer.vtt
  mkdir -p ../../public/video
  cp whythem-explainer.mp4 whythem-explainer-poster.jpg whythem-explainer.vtt ../../public/video/
  echo "explainer: $(du -h whythem-explainer.mp4 | cut -f1) -> public/video/whythem-explainer.mp4 (+ poster, vtt)"
fi
echo "done."
