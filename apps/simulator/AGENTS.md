# Simulator

React 19, Vite, plain CSS, `d3-geo` for the globe, `three` for the floor. Read `docs/DESIGN.md` first.

- The app holds no rules. It calls `sim.do(action)` and shows the reason when the engine refuses.
- `store.ts` owns the world and the clock. The world is mutable: components re-render on `useSim()`, never on copies.
- Anything clickable on the globe or the floor also exists as a button in a panel. Add both or neither.
- `three` stays inside `Hall.tsx`, which loads on demand. Do not import it anywhere else.
- `canRead()` in `rules.ts` decides who sees telemetry. Use it wherever a reading appears.
- Colours for canvas and WebGL are in `theme.ts`, for CSS in `style.css`. Change both together.
- `e2e/` plays the page on a held clock. A new screen gets a `game.look()` there: a picture and an axe scan.
- No network requests, no storage, no analytics. The page is static and must stay that way.
