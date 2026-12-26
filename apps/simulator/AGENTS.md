# Simulator

React 19, Vite, plain CSS, `d3-geo` for the globe, `three` for the floor. Read `docs/DESIGN.md` first.

- The app holds no rules. It calls `sim.do(action)` and shows the reason when the engine refuses. Never call `act` from the app: an order that skips `sim.do` is not recorded, and the exercise no longer replays.
- `store.ts` owns the world and the clock. The world is mutable: components re-render on `useSim()`, never on copies.
- Anything clickable on the globe or the floor also exists as a button in a panel. Add both or neither.
- `three` stays inside `Hall.tsx`, which loads on demand. Do not import it anywhere else.
- `canRead()` in `rules.ts` decides who sees telemetry. Use it wherever a reading appears.
- Colours for canvas and WebGL are in `theme.ts`, for CSS in `style.css`. Change both together.
- No network requests, no analytics. The page is static and must stay that way.
- The page stores one thing, in the player's own browser: the current exercise, through `kept.ts`. Store nothing else. Nothing leaves the device unless the player saves a file or copies a link.
