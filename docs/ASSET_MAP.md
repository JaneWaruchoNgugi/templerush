# Temple Rush asset map

Every image the game draws comes from the art supplied for Temple Rush. The originals are kept untouched in `art-source/`; the game loads the cut-up versions in `public/assets/game/`. The slicing is scripted (`tools/assets/`), so it can be re-run when the art changes.

## Supplied files

| Original (in `art-source/`) | Size | Format | What it is | Used for |
| --- | --- | --- | --- | --- |
| `reference_screenshot.png` | 830 × 901 | PNG | Target look of the game screen | Layout, colours and proportions of the UI (not drawn in the game) |
| `adventurer_sheet.png` | 1536 × 1024 | PNG, real alpha | Main character, 10 labelled animations | Character, sliced into 10 strips |
| `platform_tileset.png` | 1536 × 1024 | PNG, real alpha | 23 floating platforms and stone pieces | Platforms for the 15 steps |
| `waterfall_sheet.png` | 1536 × 1024 | PNG, real alpha | 3 × 3 grid, 9 frames of 512 × 341 | Animated waterfalls (looping) |
| `bird_sheet.png` | 1536 × 1024 | PNG, real alpha | 4 × 3 grid, 12 frames of 384 × 341 | Birds flying across the sky |
| `parallax_layers.png` | 1672 × 941 | PNG, checkerboard painted in (no alpha) | 5 background strips | Parallax background layers (checkerboard keyed out) |
| `mystic_jungle_scene.png` | 1672 × 941 | PNG, no alpha | Composed jungle scene | Blurred page backdrop around the game on wide screens |

## Character (`public/assets/game/character/`)

Sliced by `tools/assets/slice_character.py`: caption pills removed, each figure cut out by its outline, loose confetti specks dropped, every frame placed in an equal cell with the feet on a shared baseline.

| Animation | State | Frames | ms/frame | Loop | Played when |
| --- | --- | --- | --- | --- | --- |
| `explorer_idle.png` | IDLE | 7 | 130 | yes | standing on a platform |
| `explorer_breathing.png` | BREATHING | 5 | 170 | yes | mixed into long idles |
| `explorer_prepare_jump.png` | PREPARE_JUMP | 5 | 80 | no | LEAP pressed |
| `explorer_jump_takeoff.png` | JUMP | 6 | 65 | no | leaving the platform |
| `explorer_airborne.png` | AIRBORNE | 7 | 80 | yes | flying along the jump arc |
| `explorer_landing.png` | LANDING | 5 | 70 | no | touching down |
| `explorer_success.png` | SUCCESS | 6 | 100 | no | safe landing |
| `explorer_falling.png` | FALLING | 6 | 90 | yes | failed leap (falls out of view) |
| `explorer_cashout_celebration.png` | CASHOUT_CELEBRATION | 9 | 100 | no | CASH OUT |
| `explorer_victory_celebration.png` | VICTORY | 11 | 100 | yes | step 15 reached |

All cells are 136 × 178 px; anchor (feet) at (0.5, 0.9663). The sheet's captions promise more frames than it holds (e.g. IDLE says 8, shows 7); the game uses the frames that are actually drawn.

## Environment (`public/assets/game/environment/`)

| File | Size | From | Layer / role | Parallax |
| --- | --- | --- | --- | --- |
| `layer_mountains.png` | 1672 × 213 | parallax strip 1 | Sky mountains and clouds | 0.08 |
| `layer_floating_islands.png` | 1672 × 180 | parallax strip 2 | Floating islands with waterfalls | 0.18 |
| `layer_temple_ruins.png` | 1672 × 199 | parallax strip 3 | Golden temple and ruins | 0.32 |
| `layer_jungle_trees.png` | 1672 × 210 | parallax strip 4 | Jungle canopy behind the platforms and foreground foliage | 0.55 / 1.15 |
| `layer_ground_wall.png` | 1672 × 139 | parallax strip 5 | Not drawn: the game has floating platforms, not a wall | - |
| `waterfall.png` | 9 × (256 × 170) | waterfall sheet | Animated waterfalls between the temple and the platforms | 0.45 |
| `bird.png` | 12 × (192 × 170) | bird sheet | Birds crossing the sky | own motion |

Waterfall and bird frames are cut on the sheets' exact grid (sheet width ÷ columns, height ÷ rows), trimmed with one shared box so the frames stay registered, then halved in size (they are drawn small).

## Platforms (`public/assets/game/environment/platforms/`)

| Step | Tile | Note |
| --- | --- | --- |
| 0 | `gold_rune.png` | start platform |
| 1 | `plain_2.png` |  |
| 2 | `plain_1.png` |  |
| 3 | `leafy.png` |  |
| 4 | `rune_square.png` |  |
| 5 | `plain_3.png` |  |
| 6 | `crystal.png` |  |
| 7 | `treasure_chest.png` |  |
| 8 | `plain_4.png` |  |
| 9 | `torches.png` |  |
| 10 | `carved_face.png` |  |
| 11 | `gold_circle.png` |  |
| 12 | `star.png` |  |
| 13 | `plain_2.png` |  |
| 14 | `finish_flag.png` |  |
| 15 | `crown.png` | final platform (step 15) |

Unused tiles (kept for later levels): pillar_wall, slope, stairs, small_float, thin_pillar, rune_pillar, rune_block, small_block.

## Drawn in code, because no asset was supplied

- The Temple Rush logo lettering, panels, buttons and their wooden/stone frames: CSS, matched to the screenshot's colours and type.
- Multiplier plaques on the platforms and the gold coins burst on cash out: drawn on the canvas.
- Sound effects and music: synthesised with the Web Audio API.

If you have a logo file, UI frames, coin art or audio, drop them in and they replace these.

