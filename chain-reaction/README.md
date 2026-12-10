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

---

# CHAIN REACTION II

A two-minute sequel, also made entirely in code. At 7:00 a.m. an alarm clock walks into a domino on the kitchen
table. Every domino after it is 1.5 times as tall as the one before. Books fall onto a spoon, the spoon catapults a
sugar cube out of the window, and the cube rides the line on. It crosses a garden, a valley, a level crossing (the
"train" is a 197 m domino) and a sea of cloud, then leaves the atmosphere. The last domino is 5,000 km tall, and it
flings the cube to the Moon. Back on the windowsill, a moth bumps the little Moon of a desk orrery. On the real Moon
the ground jolts, and the cube is kicked home: a fireball over the valley, a *tink* on the rim of the cup, and a
*plop* into the tea. Then the snooze is over.

> 부엌 식탁 위 도미노 하나에서 시작해 한 장 넘어질 때마다 1.5배씩 커지는 도미노가 정원, 계곡, 구름 바다, 우주를 지나
> 5,000 km 높이까지 자라고, 그 꼭대기에 탄 각설탕이 달까지 날아갔다가 찻잔으로 돌아오는 2분짜리 속편입니다.
> 장면, 물리, 카메라, 렌더링, 소리 모두 코드로 생성했습니다.

## How it is made

| Stage | Where | What |
|---|---|---|
| Timeline | `src/film2/timeline.js`, `topple.js`, `layout.js` | Every designed motion is a function of screen time. Each slab pivots on its front edge and falls freely until it leans on the next slab. The free fall is a rigid-body ODE, normalised so one table serves every size. From then on, the slab's angle follows the next slab's through the contact geometry. The sugar cube rides each top. On each hop it climbs straight up past the face of the taller slab ahead, and arcs over only once it is clear. Ambient motion (steam, wind, water, clouds) runs on a separate world clock that slows down in the slow-motion passages. |
| Scale | `main.js`, `sets/` | A single frame can hold a sugar cube 2 cm from the lens and mountains 60 km away. Depth is a reversed-Z float buffer. Each world ("set") keeps its own units: centimetres for the kitchen, metres for the surface, kilometres for space. A floating origin keeps the camera near zero. |
| Surface | `src/film2/surface/` | A procedural terrain and patchwork valley, instanced grass and trees, the garden (gnome, hedge, flowers), a dandelion and its seeds, the railway crossing and a car, and a meteor. The sea of cumulus is a heightfield of sphere-cap cells that is ray-marched per pixel through its fuzzy top. It is lit by single and multiple scattering from the sun, with sky and ground bounce, and the slabs' shadows fall across it. |
| Space | `src/film2/space/` | The Earth is shaded per pixel: continents, biomes, relief, ocean glint, and clouds with their shadows. Detail is filtered by pixel footprint, so it holds from 50 km up to the Moon. The atmosphere uses Rayleigh and Mie scattering with ozone and the planet's shadow. The scene also has a cratered Moon with its landing site and a star field. |
| Post | `src/film2/post.js`, `pcss.js` | PCSS soft shadows; SSAO scaled to depth, from millimetres to kilometres; sun shafts; aerial perspective; bloom; AgX tone mapping, grade and grain; adaptive multi-sample motion blur. Depth of field is scatter-as-gather bokeh with real lens math. It works in two layers, so a defocused foreground blurs into a see-through veil over what lies behind it. See-through things such as the dandelion's pappus are drawn after the depth of field, over the blurred scene, with their own defocus. |
| Direction | `src/film2/director.js` | 33 shots in five acts, with slow-motion ramps, focus pulls, time-lapses and one match cut (the Moon to a painted toy Moon). |
| Sound | `tools/audio2_cues.mjs`, `tools/sound2.py` | Every strike is placed from the camera's path and the slow-motion map. Each slab sounds one fifth below the last, so the line walks the circle of fifths. A Shepard-tone pad follows the current note, and the walk home climbs back up the circle to C. The garden dominoes knock; the valley's giants boom and echo off the mountains; in space there is no air, so each strike is only its note. A music box plays on the orrery. The mix is loudness-normalized (BS.1770, −15 LUFS) and mono-safe. |

## Reproduce

```bash
PAGE=film2.html node tools/render.mjs out/final2 1920 804 4 0 &   # one worker per CPU core: index 0…3 of 4
PAGE=film2.html node tools/render.mjs out/final2 1920 804 4 1 &   # (resumable: existing frames are skipped)
PAGE=film2.html node tools/render.mjs out/final2 1920 804 4 2 &
PAGE=film2.html node tools/render.mjs out/final2 1920 804 4 3 &
wait                                                               # 2,880 frames at 24 fps
node tools/audio2_cues.mjs out/audio2/cues.json
python3 tools/sound2.py out/audio2/cues.json out/audio2/soundtrack.wav
FPS=24 tools/encode.sh out/final2 out/audio2/soundtrack.wav out/chain-reaction-2.mp4
SHARE=1 BITRATE=6300k FPS=24 tools/encode.sh out/final2 out/audio2/soundtrack.wav out/chain-reaction-2-share.mp4   # ~100 MB copy
```

Previews: `PAGE=film2.html node tools/frames.mjs <dir> 960 402 shots`.

---

# CHAIN REACTION II — ONE SMALL PUSH

The sequel, made again: two minutes, again entirely in code, and this time the chain stays small and goes places.
At 7:00 a.m. the alarm clock walks into a domino. Two books, *CAUSE* and *EFFECT*, fall on a spoon, and the spoon
catapults a red rubber ball out of the kitchen window. The ball bonks the garden gnome and drops into the putting
cup. A red bowling ball rolls out of a ball return in a bowling alley and makes a strike, in slow motion; the 4-pin
teeters and goes over. From the STRIKE! screen we go to a diner's gumball machine. A gumball runs down the counter and
topples the salt, the pepper, the sugar and the ketchup. The ketchup lands on a turner, and a pancake flies the length
of the counter and flips the gumball into a pneumatic tube. The tube delivers it to the launch console in mission
control. It clacks a Newton's cradle, and the cradle nudges a doughnut. The doughnut rolls down the desk and spins down
like a coin onto the big red button nobody covered: DO NOT PRESS. The countdown runs. The rocket TEASPOON-1 lifts off
(at home, 1.2 km away, the tea shivers in its cup) and lands on the Moon. There a golf ball starts a low-gravity
chain: moon slates that grow as they fall, a plank that flings a hammer and a feather (they land together), and a
sprung golf club that drives a ball towards the Earth. The ball comes home as a meteor. It bonks the gnome again,
sails in through the window and lands on the teaspoon, and the sugar cube flips into the tea. At 7:02 the alarm rings
again, and the Moon hangs pale over the valley.

> 알람시계가 도미노를 넘어뜨리는 아침의 작은 연쇄 반응이 정원, 볼링장, 다이너, 발사 관제실을 거쳐 로켓 발사
> 버튼을 누르고, 달에 착륙한 로켓에서 저중력 연쇄 반응이 이어져 골프공이 지구로 날아와 각설탕을 찻잔에
> 빠뜨리는 2분짜리 영화입니다. 장소가 바뀔 때마다 음악에 악기가 하나씩 더해집니다. 모든 장면, 물리, 카메라,
> 렌더링, 효과음, 음악을 코드로 생성했습니다.

## How it is made

| Stage | Where | What |
|---|---|---|
| Timeline | `src/film3/timeline.js`, each place's `layout.js` | Every motion is a closed-form function of screen time, or of its place's own clock, which slows down in the slow-motion passages. This covers the dominoes, the spoon catapult, the red ball's bounces, the gumball's run down the counter and the pancake's flight. It also covers the doughnut that rolls, leans and spins down like Euler's disk, the rocket's climb, and the flights on the Moon under 1.62 m/s². |
| Physics | `src/film3/sim/bowl.mjs` | The strike is simulated with Rapier and baked at 240 Hz: a 7 kg ball and ten 1.53 kg pins, each a convex hull of the regulation profile. The pins fly into the gutters, the kickbacks, the pit and the back cushion. |
| Places | `src/film3/surface/`, `bowling/`, `diner/`, `lcc/`, `launch/`, `moon/` | The kitchen and garden come from the second film. The bowling alley has five lanes of oiled maple with planar-mirror reflections and a space mural. The diner has an aqua Formica counter, and the morning sun comes through the venetian blinds in stripes. The firing room has three tiers of consoles, with screens drawn in code (AUTO SEQUENCE START, the GO/NO-GO board). The launch pad has its service tower and flame deflector. TEASPOON-1 is a 73 m stainless-steel rocket: welded rings, frost over the tanks, nine engines. On the Moon, the second film's regolith gets dust that flies on clean parabolas, with nothing billowing in the vacuum. |
| Launch | `src/film3/launch/plume.js` | The flame and the cloud of steam and exhaust are a field of puffs, each a closed-form function of its age. Each frame they are splatted into a density grid, which the post pass ray-marches against the depth buffer. The billow noise rolls out with each puff, and the cloud is lit by the sun, the sky, the ground and the flame's glow. |
| Engine | `src/film3/main.js`, `src/film2/` | The second film's engine: a reversed-Z float depth buffer, a floating origin and one scene per set in its own units, plus PCSS, SSAO, two-layer depth of field, adaptive motion blur and AgX. |
| Direction | `src/film3/director.js`, `shots/` | 52 shots in seven places, with slow-motion ramps, focus pulls, match cuts (the putting cup to the ball return, the STRIKE! screen to the gumball machine) and a 34→75 mm zoom to the Moon at the end. |
| Sound | `tools/audio3_cues.mjs`, `sfx3.py`, `score3.py`, `sound3.py` | The cue exporter lists every sounding event: about 300, with the bowling contacts read off the bake. Each event is synthesized: modal maple, porcelain, steel, rubber, ceramic and glass, rolling noise, air. It is placed from the camera's distance and side, slowed with the slow motion, and put in its room. The rooms are a kitchen, a garden, a bowling hall, a diner, mission control and a valley. The rocket's roar reaches each shot at the speed of sound. In orbit and on the Moon there is no air, so every impact there is a muffled thump. The score is one tune, and each place adds an instrument: celesta, pizzicato bass, brushes, synthesizer, brass and timpani, strings, theremin. It stops dead over the gnome, swells to C major at the *plop*, and the second alarm cuts it off. The mix is at −15 LUFS. |

## Reproduce

```bash
node src/film3/sim/bowl.mjs                                         # the strike → src/film3/bake/bowl.json
PAGE=film3.html tools/render_all.sh out/final3 4                    # 2,880 frames at 24 fps (resumable)
node tools/audio3_cues.mjs                                          # → out/audio3/cues.json
python3 tools/sound3.py                                             # → out/audio3/soundtrack.wav
FPS=24 tools/encode.sh out/final3 out/audio3/soundtrack.wav out/chain-reaction-3.mp4
SHARE=1 BITRATE=6300k FPS=24 tools/encode.sh out/final3 out/audio3/soundtrack.wav out/chain-reaction-3-share.mp4
```
