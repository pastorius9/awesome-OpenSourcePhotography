#!/bin/bash
# Build the real-time web player into one folder (default out/web): the page, the bundled script, the compressed
# physics bake, the soundtrack as MP3 and the poster still.   tools/build_web.sh [outDir]
set -e
cd "$(dirname "$0")/.."
OUT=${1:-out/web}
mkdir -p "$OUT"
npx esbuild src/play/player.js --bundle --format=esm --minify --target=es2020 --legal-comments=none --log-level=warning --outfile="$OUT/player.js"
python3 tools/pack_bake.py bake/bake "$OUT/bake.pack"
ffmpeg -v error -y -i out/audio/soundtrack.wav -codec:a libmp3lame -b:a 192k "$OUT/soundtrack.mp3"
python3 - "$OUT" <<'PY'
import json, os, re, sys
from PIL import Image
out = sys.argv[1]
# poster: the film's frame at 5.0 s (frame 150), the moment the player shows before the first play
Image.open('out/final/f00150.png').convert('RGB').resize((1280, 536), Image.LANCZOS).save(f'{out}/poster.jpg', quality=84, optimize=True, progressive=True)
sizes = {k: os.path.getsize(f'{out}/{k}') for k in ('bake.pack', 'soundtrack.mp3')}
html = open('src/play/index.html', encoding='utf-8').read()
html = re.sub(r'/\*SIZES\*/.*?/\*END\*/', '/*SIZES*/' + json.dumps(sizes, separators=(',', ':')) + '/*END*/', html)
open(f'{out}/index.html', 'w', encoding='utf-8').write(html)
PY
ls -la "$OUT"
