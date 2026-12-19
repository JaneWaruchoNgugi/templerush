# Temple Rush

A Vite + React + TypeScript app. Character art, sprites and the animation controller for the Temple Rush explorer: the game's playable female treasure hunter.

## What's here

| Path | Contents |
| --- | --- |
| `public/assets/sprites/explorer/` | Ten transparent sprite sheets (`explorer_<animation>.png`), one metadata file per sheet and `explorer_sprites.json` with all of them |
| `public/assets/characters/explorer/references/` | Eight 1024 px references: front, three-quarter, side, back, jumping, landing, falling, victory |
| `src/game/ExplorerAnimator.ts` | Sprite animation controller and game-flow state machine (framework-free TypeScript) |
| `src/game/useExplorer.ts` | React hook that loads the sheets and tracks the explorer's state |
| `src/components/` | React UI: the playable stage, the sprite sheet gallery and the references |
| `src/game/ExplorerAnimator.test.ts` | Animator tests (`npm test`) |
| `tools/character/` | The Blender (bpy) scripts that build the 3D model and render every image |

## Sprite sheets

Every sheet is a single row of 512 × 512 frames, left to right, rendered from one 3D model with one camera and one light rig, so scale, lighting and the character's look match across all states. The anchor is the ground point between her feet: `(0.5, 0.9208)` of the frame, or pixel `(256, 471)`.

| Animation | State | Frames | ms per frame | Loop |
| --- | --- | --- | --- | --- |
| idle | IDLE | 8 | 125 | yes |
| breathing | BREATHING | 6 | 160 | yes |
| prepare_jump | PREPARE_JUMP | 6 | 70 | no |
| jump_takeoff | JUMP | 6 | 55 | no |
| airborne | AIRBORNE | 8 | 75 | yes |
| landing | LANDING | 6 | 60 | no |
| success | SUCCESS | 6 | 100 | no |
| falling | FALLING | 8 | 85 | yes |
| cashout_celebration | CASHOUT_CELEBRATION | 10 | 100 | no |
| victory_celebration | VICTORY | 12 | 100 | yes |

The sprites keep the character roughly in place: the game moves her along the leap arc and the fall.

## ExplorerAnimator

```ts
import { ExplorerAnimator } from './game/ExplorerAnimator';

const explorer = await ExplorerAnimator.load('/assets/sprites/explorer/');

// game loop (deltaTime in milliseconds)
explorer.update(dt);
explorer.draw(ctx, x, groundY, 0.6);   // (x, groundY) is where her feet stand

// direct control
explorer.play('AIRBORNE');            // or by name: 'airborne'
explorer.pause(); explorer.resume(); explorer.stop();

// game flow
explorer.leap();                      // IDLE -> PREPARE_JUMP -> JUMP -> AIRBORNE
explorer.resolveLeap('success');      // -> LANDING -> SUCCESS -> IDLE
explorer.resolveLeap('land');         // -> LANDING -> IDLE
explorer.resolveLeap('fail');         // -> FALLING (loops until reset())
explorer.cashout();                   // IDLE -> CASHOUT_CELEBRATION -> IDLE
explorer.completeStage(15);           // IDLE -> VICTORY
explorer.reset();                     // back to IDLE for a new round
```

- `resolveLeap` can be called as soon as the result is known; if she is still taking off, the outcome waits until she is airborne.
- `completeStage(15)` during a landing or success celebration plays VICTORY once she is back at IDLE.
- Long idles mix in the breathing loop (option `idleVariation`).
- `flipX` mirrors her for leaps to the left.
- `onStateChange` and `onAnimationEnd` callbacks let the game sync sound and UI.

## Run it

```sh
npm install
npm run dev       # local dev server
npm test          # animator tests
npm run build     # type-check and build to dist/
```

Vercel picks up `vercel.json` (Vite preset, output `dist`), so a push to `main` deploys without extra settings.

## Re-rendering the character

`tools/character/` rebuilds everything from code with Blender's Python module (`pip install bpy pillow numpy`, Python 3.13):

```sh
python tools/character/anims.py --out /tmp/explorer --samples 40         # sprite frames
python tools/character/pack.py /tmp/explorer public/assets/sprites/explorer     # sheets + metadata
python tools/character/anims.py --out /tmp/explorer --refs --samples 64  # references
```

Colours live in `PAL` in `build_explorer.py`; poses and timings live in `anims.py`.
