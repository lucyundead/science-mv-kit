#!/usr/bin/env bash
# preview_join.sh <out name> <song file, absolute path> : join out/${PARTS:-parts}/p_*.mp4 in order, add the song, make a small _share copy, print size, frames and length of both
cd "$(dirname "$0")/.." || exit 1; R=$PWD; cd out/${PARTS:-parts} && ls p_*.mp4 | sort | sed "s/.*/file '&'/" > list.txt && cat list.txt && O=../$1
ffmpeg -y -v error -f concat -safe 0 -i list.txt -i "$2" -map 0:v -map 1:a -c:v copy -c:a aac -b:a 320k -shortest -movflags +faststart $O.mp4 && ffmpeg -y -v error -i $O.mp4 -c:v libx264 -preset medium -crf 27 -pix_fmt yuv420p -c:a aac -b:a 192k -movflags +faststart ${O}_share.mp4
for f in $O.mp4 ${O}_share.mp4; do ffprobe -v error -select_streams v:0 -count_packets -show_entries stream=nb_read_packets,width,height,r_frame_rate:format=duration,size -of csv=p=0 $f | tr '\n' ' '; echo $f; done
