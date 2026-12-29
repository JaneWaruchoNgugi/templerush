# Temple Rush – Leap Into Fortune

A crash-style leap game built with Vite, React and TypeScript, deployed on Vercel from `main`.

The explorer stands on a floating temple platform. Pick a bet and press **LEAP**: each safe landing moves her one platform up the 15-step temple path and raises the multiplier. **CASH OUT** at any time to collect `stake × current multiplier`. A failed leap loses the stake. Reaching platform 15 pays out automatically.

> **Demo only.** The balance is play money kept in the browser, and outcomes are drawn in the browser. A real-money version must get outcomes and wallet changes from a secure server and must never trust the client's balance or results. See *Going to production* below.

A second game, [Flamingo Flight](flamingo-flight/README.md), is in `flamingo-flight/` and is served at `/flamingo-flight/`.

## Run it

```bash
npm install
npm run dev      # local dev server
npm test         # engine and animator tests (Vitest)
npm run build    # type-check and build to dist/
```

## Layout

| Path | Contents |
| --- | --- |
| `src/game/engine/` | Game logic with no UI: `GameEngine` (rounds, leaps, cash out, history), `config` (multipliers, odds, bet limits), `outcome` and `wallet` (swappable providers), `settings`, a tiny `store` |
| `src/game/scene/SceneRenderer.ts` | Canvas renderer: parallax layers, animated waterfalls, birds, platforms with multiplier plaques, the explorer and coin bursts. It implements the engine's `Presenter` interface |
| `src/game/ExplorerAnimator.ts` | Sprite animation controller and the explorer's state machine |
| `src/game/audio/AudioManager.ts` | Sound effects and the music loop (Web Audio, synthesized) |
| `src/components/` | React HUD: header, info panels, bet/cash-out/leap bar, bottom nav, History/Rules/Settings panels |
| `src/hooks/useGame.ts` | Selector hooks, so each HUD part re-renders only when its own values change |
| `public/assets/game/` | Game-ready art sliced from the supplied sheets (character strips, environment layers, waterfall, birds, platform tiles) |
| `art-source/` | The original supplied sheets and the reference screenshot (not deployed) |
| `tools/assets/` | Python slicers that turn `art-source/` into `public/assets/game/` |
| `docs/ASSET_MAP.md` | What every supplied asset is, its size, and where the game uses it |

## Odds and multipliers

| Platform | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Multiplier | 1.05 | 1.25 | 1.5 | 1.85 | 2.3 | 2.9 | 3.7 | 4.8 | 6.3 | 8.3 | 11 | 15 | 20.5 | 28 | 40 |

The chance of reaching platform *k* is `0.96 / multiplier(k)`, so cashing out at any platform returns 96% of the stake on average.

## Controls

* **Space**: leap. **C**: cash out.
* Bet with − / +, or the 1 / 10 / 50 / 100 presets. A bet can't go above the balance and is locked during a round.

## Going to production

`GameEngine` takes an `OutcomeProvider` and a `Wallet`. The demo uses `DemoOutcomeProvider` (browser crypto RNG) and `DemoWallet` (localStorage). For real money, replace both with server-backed versions: the server starts the round and debits the stake, decides each leap, and settles cash-outs. The client should only show what the server returns.
