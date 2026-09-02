#!/bin/sh
set -eu

script_directory=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
repository_root=$(CDPATH= cd -- "$script_directory/../.." && pwd)
source_file=${1:-"$script_directory/vyoma-dual-recourse-narration.txt"}
output_file=${2:-"$repository_root/outputs/videos/vyoma-challenged-booking-2026-09-01/narration-local-reed.mp3"}
voice=${VIDEO_VOICE:-}
[ -n "$voice" ] || voice='Reed (English (US))'
rate=${VIDEO_VOICE_RATE:-190}
ffmpeg_bin=${VYOMA_FFMPEG_BIN:-/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg}
[ -x "$ffmpeg_bin" ] || ffmpeg_bin=ffmpeg
mkdir -p "$(dirname -- "$output_file")"
temporary_aiff="$output_file.aiff"
say -v "$voice" -r "$rate" -f "$source_file" -o "$temporary_aiff"
"$ffmpeg_bin" -y -v error -i "$temporary_aiff" -c:a libmp3lame -b:a 160k "$output_file"
rm -f "$temporary_aiff"
printf '%s\n' "$output_file"
