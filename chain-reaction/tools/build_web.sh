#!/bin/bash
# Build the real-time web player into one folder (default out/web): the page, the bundled script, the compressed
# physics bake (as base64 text), the soundtrack as MP3, the poster still and, once encoded, the finished film.   tools/build_web.sh [outDir]
set -e
cd "$(dirname "$0")/.."
OUT=${1:-out/web}
mkdir -p "$OUT"
npx esbuild src/play/player.js --bundle --format=esm --minify --target=es2020 --legal-comments=none --log-level=warning --outfile="$OUT/player.js"
python3 tools/pack_bake.py bake/bake "$OUT/bake.pack"
base64 -w0 "$OUT/bake.pack" > "$OUT/bake.txt" && rm "$OUT/bake.pack"   # as text: some hosts serve no binary types
ffmpeg -v error -y -i out/audio/soundtrack.wav -codec:a libmp3lame -b:a 192k "$OUT/soundtrack.mp3"
python3 - "$OUT" <<'PY'
import json, os, re, sys
from PIL import Image
out = sys.argv[1]
# poster: the film's frame at 5.0 s (frame 150), the moment the player shows before the first play
Image.open('out/final/f00150.png').convert('RGB').resize((1280, 536), Image.LANCZOS).save(f'{out}/poster.jpg', quality=84, optimize=True, progressive=True)
sizes = {k: os.path.getsize(f'{out}/{k}') for k in ('bake.txt', 'soundtrack.mp3')}
html = open('src/play/index.html', encoding='utf-8').read()
# the finished film (offline render with motion blur), when it has been encoded: tools/encode.sh with WEB=1
if os.path.exists('out/chain-reaction-web.mp4'):
    import shutil
    shutil.copyfile('out/chain-reaction-web.mp4', f'{out}/film.mp4')
    html = html.replace('<!--FILM-->', '''<section class="film band" aria-label="완성 영상"><div class="wrap">
  <div class="head"><h2>완성 영상도 볼 수 있어요</h2><p>같은 장면을 모션 블러까지 넣어 한 프레임씩 렌더링한 영상이에요. 빠르게 움직이는 장면은 한 프레임을 최대 7번 그려 합쳤고, 1,733프레임을 CPU 4코어로 약 40분 동안 그렸어요.</p></div>
  <video id="film" controls preload="none" playsinline poster="poster.jpg" src="film.mp4"></video>
</div></section>''')
html = re.sub(r'/\*SIZES\*/.*?/\*END\*/', '/*SIZES*/' + json.dumps(sizes, separators=(',', ':')) + '/*END*/', html)
open(f'{out}/index.html', 'w', encoding='utf-8').write(html)
PY
ls -la "$OUT"
