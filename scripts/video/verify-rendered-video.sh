#!/bin/sh
set -eu
video=${1:?usage: verify-rendered-video.sh VIDEO.mp4}
ffmpeg_bin=${VYOMA_FFMPEG_BIN:-/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg}
[ -x "$ffmpeg_bin" ] || ffmpeg_bin=ffmpeg
ffprobe_bin=$(dirname "$ffmpeg_bin")/ffprobe
"$ffprobe_bin" -v error -select_streams v:0 -show_entries stream=codec_name,width,height,r_frame_rate -of default=nw=1 "$video"
"$ffprobe_bin" -v error -select_streams a:0 -show_entries stream=codec_name,sample_rate,channels -of default=nw=1 "$video"
"$ffmpeg_bin" -v error -i "$video" -f null -
