# Flamingo Flight

A crash game set at Lake Nakuru. Place one or two bets, watch the flamingo take off, and cash out before it flies away.

It lives beside Temple Rush in this repository and shares its build. Temple Rush is at `/`, this game is at `/flamingo-flight/`.

> **Demo only.** Play money, kept in the browser. Results are drawn in the browser and the other players are simulated.

```bash
npm install
npm run dev     # then open http://localhost:5173/flamingo-flight/
npm test
npm run build
```

## How a round works

| Phase | Length | What happens |
| --- | --- | --- |
| Boarding | 7 s | Bets are placed or cancelled. Nothing is charged yet |
| Flying | until the crash point | Stakes are charged at take-off. The multiplier is `e^(0.1 × seconds)`: 2x after 7 s, 10x after 23 s |
| Away | 3.6 s | Uncashed bets are lost and the seed goes into History |

- The chance of reaching a multiplier `x` is `0.97 / x`, so every target returns 97% on average. A flight can end at 1.00x.
- Auto cash-out pays at exactly its target, even if the tab was slow or in the background.
- Each round's SHA-256 hash is published before take-off and its seed afterwards. History checks one against the other.
- Limits, speed and return are in `src/engine/config.ts`.

## Layout

| Path | Contents |
| --- | --- |
| `src/engine/` | The game with no UI: `FlightEngine` (phases, two bets, wallet, history), `rounds` (crash points), `flock` (simulated players) |
| `src/scene/FlightScene.ts` | Canvas renderer. It reads the engine and never changes a result |
| `src/components/` | Stage readout, bet panels, player list, History, Rules and Settings |
| `src/audio.ts` | Synthesised sounds and music, no audio files |
| `src/assets/` | Sprite atlases and scenery. `sprites.json` has frame sizes, speeds and anchors |
| `tools/art/` | The Blender scripts that draw all the art |

## Art

All art is original and rendered from code, so any pose, colour or camera can be changed and rendered again.

| Atlas | Frames | Used for |
| --- | --- | --- |
| `idle` | 16 | Standing on one leg, breathing and blinking |
| `ready` | 12 | Stretching its wings before take-off |
| `run` | 12 | Running across the water |
| `lift` | 10 | Leaving the water |
| `fly` | 16 | Wingbeat |
| `glide` | 8 | Rest between wingbeats, and coming back to the lake |
| `land` | 12 | Touching down |
| `away` | 16 | Flying off, seen from behind |
| `flock` | 8 | Small birds flying alongside |
| `wader` | 8 | Birds feeding in the lake |

Scenery: `lake` (shore, fever trees, escarpment, flock), `peak` (Mount Kenya), `cloud1` to `cloud4`, `moon`. Effects: `feather` (3), `coin` (10).

```bash
pip install bpy pillow     # Python 3.13
python tools/art/flamingo.py /tmp/sprites
python tools/art/scenery.py /tmp/scenery --only lake,peak,moon,props
python tools/art/scenery.py /tmp/scenery --only cloud --samples 14 --pct 70
python tools/art/pack.py /tmp/sprites /tmp/scenery src/assets
```

## Before real money

Real-money betting in Kenya needs a BCLB licence. It also needs a server that keeps the crash point secret until the flight ends, runs the clock, settles every bet and holds the balances. `RoundSource` and the wallet calls in `FlightEngine` mark what moves to that server; the browser would only show what it is told.
