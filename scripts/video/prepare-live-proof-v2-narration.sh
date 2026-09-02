#!/bin/sh
set -eu

script_directory=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
repository_root=$(CDPATH= cd -- "$script_directory/../.." && pwd)
source_audio=${1:-"$repository_root/outputs/videos/vyoma-live-proof-2026-09-02/narration-deepgram-jupiter.mp3"}
output_directory=${2:-"$repository_root/outputs/videos/vyoma-live-proof-v2-2026-09-02"}
output_audio=${3:-"$output_directory/narration-deepgram-jupiter-v2.mp3"}
ffmpeg_bin=${VYOMA_FFMPEG_BIN:-/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg}
[ -x "$ffmpeg_bin" ] || ffmpeg_bin=ffmpeg

mkdir -p "$output_directory"

# Preserve the approved Jupiter performance, remove the explanatory opening,
# and give the live application a four-second visual cold open.
"$ffmpeg_bin" -y -v error \
  -f lavfi -t 4 -i "anullsrc=r=48000:cl=mono" \
  -ss 14.50 -i "$source_audio" \
  -filter_complex "[0:a][1:a]concat=n=2:v=0:a=1[out]" -map "[out]" \
  -c:a libmp3lame -b:a 96k "$output_audio"

printf '%s\n' "$output_audio"
