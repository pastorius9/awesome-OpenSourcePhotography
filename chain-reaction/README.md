# CHAIN REACTION

A one-minute Rube Goldberg film made entirely in code: no 3D software, no recorded sound, no stock assets.
The machine is described as numbers, simulated with rigid-body physics, filmed by a scripted camera, rendered
in a headless browser, and scored with sounds synthesized from the simulation's own collisions.

> 코드만으로 만든 1분짜리 연쇄 반응(루브 골드버그) 단편 영화입니다. 기계 설계, 물리 시뮬레이션, 카메라 연출,
> 렌더링, 효과음과 음악까지 모두 코드로 생성했습니다.

## The machine

A pendulum taps the first of eight dominoes that grow 1.42× each. The last one knocks a marble through a pin
board and down three zig-zag ramps into a copper coin funnel. The marble drops into a tin bucket, whose weight turns
a pulley and its gear train and lifts a gate. The released steel ball strikes a Newton's cradle. The far ball rolls
over a xylophone, which plays the opening of *Für Elise*, then spirals down a wire helix, loops, and jumps into a row
of books. The books topple into a rainbow line of 101 dominoes, which feeds a field of 650 dominoes that spell
**THE END** as they fall. The last domino flips a switch, and a bulb lights the room as the sun goes down.

## How it is made

| Stage | Where | What |
|---|---|---|
| Layout | `src/layout.js` | Every part of the machine, as dimensions and positions (cm). |
| Physics | `src/sim/simulate.mjs` | Rapier rigid bodies at 480 Hz for dominoes, marble, books and switch; hand-written dynamics for the funnel vortex, bucket/pulley, rails, Newton's cradle and xylophone. Output is baked to 240 Hz tracks, with collision events and impulses. |
| Rendering | `src/render/*` | Three.js in headless Chromium (SwiftShader). Soft PCSS shadows, a prefiltered environment, SSAO, scatter-as-gather bokeh depth of field with real lens math (focal length, f-number, focus distance), energy-conserving bloom, AgX tone mapping, grade, vignette and grain. |
| Motion blur | `src/render/post.js`, `main.js` | The shutter interval is sampled 1–7 times per frame, with the count planned per frame from the on-screen motion. A motion-vector pass then filters the gaps between samples, so blur reads as a continuous streak rather than stepped copies. |
| Direction | `src/render/director.js` | 23 shots, slow-motion ramps keyed to physics events (down to 0.11×), orbit framing, automatic f-stops for the wanted depth of field, handheld drift, and lighting cues from sunset to the bulb. |
| Sound | `tools/audio_cues.mjs`, `tools/sound.py` | Each of the ~2,300 collisions becomes a synthesized sound: modal models of wood, glass, steel, tin, copper and paper, with rolling noise driven by speed. Sounds are pitched and stretched by the slow motion, panned and attenuated from the camera, and passed through a synthetic room and hall reverb. Ambience is birds and then crickets. The score takes the first two notes of *Für Elise* under the title, and the closing cadence answers the machine's phrase. |

## Play it live

The same world also runs in real time in any browser with WebGL 2: `src/play/` is a player that draws the film
live at the screen's frame rate, follows the director's cut in sync with the soundtrack, and lets you drag to look
around, zoom, and jump between chapters. It shares the scene, lighting and post-processing with the offline renderer
(`src/render/world.js`); only the motion blur is left out, since that needs up to seven renders per frame. The 32 MB
physics bake is packed into 1.8 MB for the web (`tools/pack_bake.py`: quantized, predicted, varint-coded, gzipped),
and the page shows its download as real progress.

> 같은 장면을 브라우저에서 실시간으로 재생할 수도 있습니다. 화면을 드래그하면 감독이 고르지 않은 각도에서도 볼 수 있어요.

```bash
tools/build_web.sh            # → out/web: index.html, player.js, bake.txt, soundtrack.mp3, poster.jpg (+ film.mp4)
node tools/serve.mjs 8123     # then open http://localhost:8123/out/web/
```

## Reproduce

Requires Node 20+, Python 3 with numpy, scipy and Pillow, ffmpeg, and Playwright with Chromium.

```bash
npm install
node src/sim/simulate.mjs                      # physics → bake/bake.*
tools/render_all.sh out/final 4                # 1,733 frames at 1920×804 (~1 h on 4 CPU cores)
node tools/audio_cues.mjs                      # camera, speed map, events → out/audio/cues.json
python3 tools/sound.py                         # → out/audio/soundtrack.wav
tools/encode.sh                                # → out/chain-reaction.mp4 (1920×1080, letterboxed 2.39:1)
```

Previews: `node tools/frames.mjs <dir> 960 402 shots` renders three frames per shot.
