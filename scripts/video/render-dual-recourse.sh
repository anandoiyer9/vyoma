#!/bin/sh
set -eu

script_directory=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
repository_root=$(CDPATH= cd -- "$script_directory/../.." && pwd)
output_directory=${1:-"$repository_root/outputs/videos/vyoma-challenged-booking-2026-09-01"}
narration_file=${2:-"$output_directory/narration-deepgram-jupiter.mp3"}
output_file=${3:-"$output_directory/Vyoma-Challenged-Booking-Conventional-vs-Weilliptic-HD.mp4"}
ffmpeg_bin=${VYOMA_FFMPEG_BIN:-/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg}
[ -x "$ffmpeg_bin" ] || ffmpeg_bin=ffmpeg
ffprobe_bin=$(dirname "$ffmpeg_bin")/ffprobe

"$ffmpeg_bin" -hide_banner -filters 2>/dev/null | grep -q drawtext || { echo "A drawtext-enabled ffmpeg build is required" >&2; exit 1; }
"$ffmpeg_bin" -y -i "$output_directory/vyoma-conventional.webm" -i "$output_directory/vyoma-weilliptic.webm" -i "$narration_file" \
  -/filter_complex "$script_directory/vyoma-dual-recourse-filter.txt" -map "[vout]" -map 2:a:0 \
  -filter:a "loudnorm=I=-16:LRA=11:TP=-1.5" -c:v libx264 -profile:v high -preset medium -crf 18 -r 30 \
  -c:a aac -b:a 192k -ar 48000 -movflags +faststart -shortest "$output_file"
"$ffmpeg_bin" -y -ss 12 -i "$output_file" -frames:v 1 -update 1 -q:v 2 "$output_directory/Vyoma-Challenged-Booking-Poster.jpg"
"$ffmpeg_bin" -y -i "$output_file" -vf "fps=1/24,scale=480:-1,tile=3x3:padding=6:margin=6:color=0x071827" -frames:v 1 -update 1 "$output_directory/Vyoma-Challenged-Booking-Contact-Sheet.jpg"
"$ffprobe_bin" -v error -show_entries format=duration,size -show_entries stream=index,codec_name,codec_type,width,height,r_frame_rate,sample_rate,channels -of json "$output_file"
