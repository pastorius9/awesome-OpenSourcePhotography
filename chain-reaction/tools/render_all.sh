#!/bin/bash
# Render the whole film with N parallel workers (resumable): tools/render_all.sh <outDir> [N=4] [extra query]
cd "$(dirname "$0")/.."
OUT=${1:-out/final}; N=${2:-4}; EXTRA=${3:-}
mkdir -p "$OUT"
for k in $(seq 0 $((N-1))); do node tools/render.mjs "$OUT" 1920 804 "$N" "$k" 0 "" "$EXTRA" > "$OUT/w$k.txt" 2>&1 & done
wait
echo "all workers done: $(ls "$OUT"/f*.png | wc -l) frames"
