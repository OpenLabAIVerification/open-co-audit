# Engine

Pure TypeScript, no dependencies beyond the evidence log. Runs in Node, the browser and a worker.

- All chance goes through `nextRandom(world)`. Never `Math.random`, never the clock. Display code uses `reading()`, which leaves the generator alone.
- Every change from outside goes through `act()`. Policies too: they get no private access. An action checks everything before it changes anything, and a refusal is a sentence for the player.
- A player's order, from a person or an agent, goes through `order()`, which calls `act()` and records the order with its hour. A new action needs a line in `isAction()` in `replay.ts`.
- A change to the rules or the numbers ends the exercises people have saved. Raise `MODEL` in `params.ts` with it, so that the app refuses them and says why. A test fails until you do.
- Fields that hold ground truth are marked in `types.ts`. They never reach the log, an alert or the app before the debrief. A test reads the log for leaks.
- Numbers live in `params.ts` with a unit and a basis. No bare constants in the rules that a reader would want to argue with.
- After touching `params.ts` or `policies.ts`, run `pnpm balance 40` and update the table in `docs/SPEC.md`.
- A new strategy needs an entry in `STRATEGIES`, its behaviour in `policies.ts`, a test, and a row in `docs/SPEC.md`.
- `facilities.ts` cites its dataset. A new site needs the same fields from the same source.
