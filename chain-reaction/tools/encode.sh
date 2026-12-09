#!/bin/bash
# Encode the rendered frames and the soundtrack into the final film (1920×1080, 2.39:1 letterboxed).
#   tools/encode.sh [frames=out/final] [audio=out/audio/soundtrack.wav] [out=out/chain-reaction.mp4]
#   WEB=1 tools/encode.sh ...   → a light 1280×720 version (~25 MB) for embedding
#   SHARE=1 tools/encode.sh ... → 1920×1080 at ~11 Mbit/s (~80 MB) for sending and uploading
#   SHARE=1 BITRATE=6400k tools/encode.sh ... → the same at another average bit rate (film 2: ~100 MB)
set -e
cd "$(dirname "$0")/.."
FPS=${FPS:-30}
FR=${1:-out/final}; AUDIO=${2:-out/audio/soundtrack.wav}; OUT=${3:-out/chain-reaction.mp4}
COLOR="-colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv"
if [ -n "$WEB" ]; then
  VF="scale=1280:536:flags=lanczos,pad=1280:720:0:92:black,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p"
  ffmpeg -y -loglevel error -framerate $FPS -i "$FR/f%05d.png" -i "$AUDIO" -vf "$VF" $COLOR \
    -c:v libx264 -preset slow -b:v 3300k -maxrate 4500k -bufsize 9000k -pass 1 -an -f mp4 /dev/null
  ffmpeg -y -loglevel error -framerate $FPS -i "$FR/f%05d.png" -i "$AUDIO" -vf "$VF" $COLOR \
    -c:v libx264 -preset slow -b:v 3300k -maxrate 4500k -bufsize 9000k -pass 2 -profile:v high \
    -c:a aac -b:a 160k -movflags +faststart -shortest "$OUT"
  rm -f ffmpeg2pass-0.log ffmpeg2pass-0.log.mbtree
elif [ -n "$SHARE" ]; then
  B=${BITRATE:-11000k}; BK=${B%k}; RATE="-b:v ${BK}k -maxrate $((BK * 3 / 2))k -bufsize $((BK * 3))k"
  VF="pad=1920:1080:0:138:black,scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p"
  ffmpeg -y -loglevel error -framerate $FPS -i "$FR/f%05d.png" -i "$AUDIO" -vf "$VF" $COLOR \
    -c:v libx264 -preset slow -tune film $RATE -pass 1 -an -f mp4 /dev/null
  ffmpeg -y -loglevel error -framerate $FPS -i "$FR/f%05d.png" -i "$AUDIO" -vf "$VF" $COLOR \
    -c:v libx264 -preset slow -tune film $RATE -pass 2 -profile:v high -level 4.1 \
    -c:a aac -b:a 256k -movflags +faststart -shortest "$OUT"
  rm -f ffmpeg2pass-0.log ffmpeg2pass-0.log.mbtree
else
  VF="pad=1920:1080:0:138:black,scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p"
  ffmpeg -y -loglevel error -framerate $FPS -i "$FR/f%05d.png" -i "$AUDIO" -vf "$VF" $COLOR \
    -c:v libx264 -preset slow -crf 17 -tune film -profile:v high -level 4.1 \
    -c:a aac -b:a 256k -movflags +faststart -shortest "$OUT"
fi
ls -la "$OUT"
