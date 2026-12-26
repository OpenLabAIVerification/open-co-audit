# Technical specification

How the experiment is built. Requirements are in [PRD.md](PRD.md), the proof-of-concept stack in [STACK.md](STACK.md), the look in [DESIGN.md](DESIGN.md).

## Shape

```mermaid
flowchart LR
  paper[PAPER.md<br>the proposal] --> prd[docs/PRD.md]
  prd --> engine
  prd --> stack
  subgraph today [Built]
    evidence[packages/evidence<br>hash-chained log]
    engine[packages/engine<br>deterministic model]
    app[apps/simulator<br>web app]
    evidence --> engine --> app
  end
  subgraph next [Specified in STACK.md]
    stack[manifest, node image,<br>agent, controller, export gate]
  end
  evidence --> stack
  stack -. same log format .-> app
```

| Package | Knows about | Must not know about |
|---|---|---|
| `packages/evidence` | hashing, canonical JSON | the simulation |
| `packages/engine` | the treaty, sites, auditors, strategies | the browser, clocks, `Math.random` |
| `apps/simulator` | drawing and input | the rules: it calls `act` and reads the world |

Packages are TypeScript source. Node 24 runs them directly, Vite bundles them, and there is no build step between them.

## Engine

`createWorld(setup)` returns a plain object. `step(world)` advances one hour. `act(world, party, action)` is the only way to change it from outside. People, scripted auditors and the scripted operator all go through `act`, so nobody has a private rule.

Invariants, each covered by a test:

1. **Replay.** The same setup and actions give the same evidence head hash. All chance comes from one generator stored in the world. `order(world, action)` calls `act` for the player's seat and records the order with its hour, so a finished exercise can be replayed from its file.
2. **Looking is free.** `reading()` draws from a stateless hash of seed, rack and day. Rendering never changes a run.
3. **The log holds only what auditors could observe.** Ground truth lives in fields marked as such in `types.ts` and reaches the player only in the debrief.
4. **A refused action changes nothing** and says why in a sentence fit for the player.

### Saved exercises

`saveExercise(world)` returns what a replay needs, and `replay(exercise)` plays it again. A person's game and an agent's are the same file:

| Field | Holds |
|---|---|
| `deal` | Seed, seat, party, terms. The strategy only when the seed did not deal it, or when the player hides the run |
| `moves` | The player's orders, each with the hour it was given. Scripted sides are not listed: they replay by themselves |
| `model` | The rules and numbers it was played under: `MODEL` in `params.ts` |
| `reached` | Hour, outcome, evidence head, and a hash over the deal, the orders, the generator, covert progress and confidence |

A file from another model, or a replay that does not end where `reached` says, is refused. The hash is there because the evidence log does not show covert progress, and the file should not either. It is no secret: the seed deals the strategy, so anyone who runs the engine can work it out.

`writeLink(setup)` writes the deal alone, for the part of an address after `#`, which a browser does not send to the server.

### Model

| Thing | How it works |
|---|---|
| Time | One step is one hour. An exercise lasts 120 days. |
| Site | 2 to 4 halls of 32 racks by reported power. One simulated rack stands for a slice of the hall. |
| Covert run | Progress grows with each covert rack in service. A wipe removes the rack from the run, costs progress, and forces a hands-on reinstall. |
| Telemetry | One score per rack per day. Honest noise, rare honest bursts, plus a shift that depends on the strategy. |
| Alert | A score over the line, or an auditor who saw an unescorted change. |
| Check | A duration, a rest, a specialty, and a detection chance per strategy, reduced by fatigue. |
| Case | One finding holds 35% of the time, two 75%, three always. A dismissed case costs 25 points of confidence. |
| End | Breach proven, covert run finished, confidence at zero, or time up. |

Values live in `packages/engine/src/params.ts` with their unit and basis. **All are judgement, and several were tuned so that a game lasts.** The app shows the same table, so the page cannot drift from the code.

### Strategies

| Strategy | What it tests in the paper |
|---|---|
| Honest operator | Restraint: false alarms and the cost of a wrong accusation |
| Thin slice | Process allowlist, telemetry, rolling re-image |
| Hidden process | Offline inspection of random machines |
| Firmware foothold | The paper's own limitation: re-imaging does not reach firmware |
| Hidden checkpoints | The paper's other limitation: shared storage is wiped less often |
| Turned auditor | Open problem 1, auditor integrity |

### What the model says so far

`pnpm balance 40`, default terms, scripted players on both sides, 40 seeds each. **Simulated.** It shows how the rules interact, not what would happen in a facility.

| Strategy | Proven | Run finished | Collapsed | Open | Median day of proof |
|---|---|---|---|---|---|
| honest | 0 | 0 | 0 | 40 | none |
| slice | 40 | 0 | 0 | 0 | 11 |
| mask | 29 | 10 | 1 | 0 | 38 |
| firmware | 7 | 33 | 0 | 0 | 26 |
| storage | 40 | 0 | 0 | 0 | 13 |
| insider | 38 | 0 | 0 | 2 | 24 |

## Data

`packages/engine/src/facilities.ts` holds twelve sites. Names, owners, power, H100 equivalents, building counts and chips come from Epoch AI, [AI data centers](https://epoch.ai/data/data-centers), CC BY 4.0, retrieved 2026-12-22. Where Epoch marks an owner as speculative, the app says so. Positions are the nearest town, entered by hand. Of several sites in one town, one was kept.

Coastlines are [Natural Earth](https://www.naturalearthdata.com/) through `world-atlas`, public domain. Borders follow that dataset and state no position.

## Web app

| Concern | Choice | Why |
|---|---|---|
| UI | React 19, one external store, plain CSS | One screen with a live model does not need a framework on top |
| Globe | `d3-geo` on a 2D canvas | Crisp engraved lines at any zoom, no tiles, no keys, no third-party requests |
| Floor | `three`, loaded when a player enters a site | Real depth and shadow; the map does not pay for it |
| Saving | One exercise in `localStorage`, a file, a link | Closing the tab loses nothing, and nothing leaves the device unless the player sends it |
| Batches | Web Worker | 360 games without freezing the page |
| Hosting | Static build on GitHub Pages | Nothing to run, nothing to leak |

**Accessible twin.** Canvas and WebGL cannot be read by a screen reader or reached by a keyboard. Everything clickable there also exists as a button: sites in the Sites list, racks in the rack plan. Keep both when you add one.

**Loop.** One simulated hour takes 250 ms at 1×. React repaints about ten times a second; the canvas and the floor draw every frame. A finding pauses the game.

## Quality bar

| Gate | Where |
|---|---|
| Types, tests, build | CI on every pull request |
| Deploy | CI on `main`, to GitHub Pages |
| Balance | `pnpm balance` before and after a change to `params.ts` or `policies.ts`; put both tables in the pull request |
| Visual check | Desktop and 390 px wide, both seats, by a person or an agent that looks at the picture |

## Known limits

- The scripted sides are simple. A strong player on either side will beat them.
- The browser keeps one exercise. Starting another replaces it, after asking if it is unfinished. With two tabs open, the last one to change its game wins.
- A saved exercise replays only on the model that made it. After a change to the rules or numbers it is refused, and there is no migration.
- The evidence log is chained but not signed. Anyone who holds the whole file can rebuild the chain, so compare head hashes. Signatures are stack requirement T2.
