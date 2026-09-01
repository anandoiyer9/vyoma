#!/bin/sh
set -eu

script_directory=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
repository_root=$(CDPATH= cd -- "$script_directory/../.." && pwd)
output_directory=${1:-"$repository_root/outputs/videos/vyoma-dual-recourse-2026-08-31"}
narration_file=${2:-"$output_directory/vyoma-narration.mp3"}
output_file=${3:-"$output_directory/Vyoma-Mainstream-vs-Weilliptic-Receipts-HD.mp4"}
ffmpeg_bin=${VYOMA_FFMPEG_BIN:-/opt/homebrew/opt/ffmpeg-full/bin/ffmpeg}
[ -x "$ffmpeg_bin" ] || ffmpeg_bin=ffmpeg
ffprobe_bin=$(dirname "$ffmpeg_bin")/ffprobe

"$ffmpeg_bin" -hide_banner -filters 2>/dev/null | grep -q drawtext || { echo "A drawtext-enabled ffmpeg build is required" >&2; exit 1; }
"$ffmpeg_bin" -y -i "$output_directory/vyoma-conventional.webm" -i "$output_directory/vyoma-weilliptic.webm" -i "$narration_file" \
  -/filter_complex "$script_directory/vyoma-dual-recourse-filter.txt" -map "[vout]" -map 2:a:0 \
  -filter:a "loudnorm=I=-16:LRA=11:TP=-1.5" -c:v libx264 -profile:v high -preset medium -crf 18 -r 30 \
  -c:a aac -b:a 192k -ar 48000 -movflags +faststart -shortest "$output_file"
"$ffmpeg_bin" -y -ss 12 -i "$output_file" -frames:v 1 -q:v 2 "$output_directory/Vyoma-Video-Poster.jpg"
"$ffmpeg_bin" -y -i "$output_file" -vf "fps=1/24,scale=480:-1,tile=3x2" -frames:v 1 "$output_directory/Vyoma-Video-Contact-Sheet.jpg"
"$ffprobe_bin" -v error -show_entries format=duration,size -show_entries stream=index,codec_name,codec_type,width,height,r_frame_rate,sample_rate,channels -of json "$output_file"
