#!/usr/bin/env bash
# Assembles the submission video from the 1080p capture, the rendered cards
# and the generated score.  Output: proof/demo/mirage-heat-submission.mp4
#
#   bash tools/make-video.sh
#
# Prerequisites: proof/demo/mirage-heat-1080.webm (tools/record-demo-hd.mjs),
#                proof/video-build/slides/*.png (tools/make-video-slides.mjs),
#                proof/video-build/score.mp3 (music command)
set -euo pipefail
cd "$(dirname "$0")/.."
B=proof/video-build
S=$B/slides
F=/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf
FB=/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf
mkdir -p $B/seg

cap() { # cap <text>  (escape filter-syntax characters for drawtext)
  local t
  t=$(TEXT="$1" python3 -c "import os;print(os.environ['TEXT'].replace(':','\\\\:').replace(',','\\\\,'))")
  echo "drawtext=fontfile=$F:text='$t':fontsize=34:fontcolor=white:box=1:boxcolor=black@0.55:boxborderw=20:x=(w-text_w)/2:y=110"
}

still() { # still <png> <seconds> <out> [fadein] [fadeout]
  local img=$1 dur=$2 out=$3 fi=${4:-0.6} fo=${5:-0.5}
  ffmpeg -v error -y -loop 1 -framerate 30 -t "$dur" -i "$img" \
    -vf "scale=1920:1080,setsar=1,fade=t=in:st=0:d=$fi,fade=t=out:st=$(python3 -c "print(max(0,$dur-$fo))"):d=$fo,format=yuv420p" \
    -r 30 -c:v libx264 -preset medium -crf 20 -pix_fmt yuv420p "$out"
}

clip() { # clip <start> <seconds> <out> <caption>
  local ss=$1 dur=$2 out=$3 text=$4
  ffmpeg -v error -y -ss "$ss" -t "$dur" -i proof/demo/mirage-heat-1080.webm \
    -vf "scale=1920:1080:flags=lanczos,fps=30,$(cap "$text"),format=yuv420p" \
    -an -r 30 -c:v libx264 -preset medium -crf 22 -pix_fmt yuv420p "$out"
}

still $S/title.png 8 $B/seg/00-title.mp4 1.0 0.6
clip 0.5 43.5 $B/seg/01-play.mp4 "Four jobs in one night — a pick-up, a courier run, a chase you survive, a three-drop finale."
clip 44 40 $B/seg/02-heat.mp4 "Heat 0 to 5 stars: interceptors, roadblocks and a chopper. Break line of sight to escape."
still $S/director.png 11 $B/seg/03-director.mp4
clip 84 42 $B/seg/04-survive.mp4 "SURVIVE THE HEAT: the police hunt by line of sight. Lose them, and the night cools down."
still $S/arch.png 12 $B/seg/05-arch.mp4
still $S/tests.png 12 $B/seg/06-tests.mp4
still $S/ai.png 12 $B/seg/07-ai.mp4
still $S/outro.png 9 $B/seg/08-outro.mp4 0.6 1.2

: > $B/seg/list.txt
for f in $B/seg/0*.mp4; do echo "file '$(basename "$f")'" >> $B/seg/list.txt; done
ffmpeg -v error -y -f concat -safe 0 -i $B/seg/list.txt -c copy $B/combined.mp4

DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 $B/combined.mp4)
FADE=$(python3 -c "print(round($DUR-6,2))")
ffmpeg -v error -y -i $B/combined.mp4 -stream_loop -1 -i $B/score.mp3 \
  -filter_complex "[1:a]afade=t=in:st=0:d=2.5,afade=t=out:st=$FADE:d=6,volume=0.8[a]" \
  -map 0:v -map "[a]" -shortest -c:v copy -c:a aac -b:a 192k -movflags +faststart \
  proof/demo/mirage-heat-submission.mp4

ffprobe -v error -show_entries format=duration,size -of default=nw=1 proof/demo/mirage-heat-submission.mp4
