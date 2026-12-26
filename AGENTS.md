# AGENTS.md

Instructions for coding agents and humans working in this repository. `CLAUDE.md` imports this file, so every agent reads the same rules.

## Project

Open Co-Audit: a verification design for workload classification under an international agreement to pace frontier AI, and an experiment that brings it to life. Andrew Dickson wrote the proposal. Abdel builds and maintains the experiment.

Read in this order, and stop when you have what the task needs:

1. `PAPER.md`: the proposal. The source of every requirement.
2. `docs/PRD.md`: what we build, for whom, and requirement IDs (S1 to S18, T1 to T9).
3. `docs/SPEC.md` for the simulator, `docs/STACK.md` for the stack, `docs/DESIGN.md` before you touch the interface.
4. The `AGENTS.md` of the package you change.

## Rules

1. **The paper is its author's.** Propose edits to `PAPER.md` as pull requests; never rewrite its argument, and log every change in its changelog.
2. **Say what an attack shows.** Label each scenario idea, argued, simulated or demonstrated. A simulation is never reported as a real-world result.
3. **Claims carry their strength.** Say "detected", "attested" or "deterred" for what a mechanism does; never "provably safe", "unhackable" or "trustless".
4. **Cite sources.** Every outside fact links its primary source.
5. **No secrets or personal data.** No keys, tokens, hostnames, IP addresses or private correspondence. Real sites stop at the town: no street addresses, no imagery, no real interiors.
6. **Never merge, publish or contact anyone** outside the organisation. Maintainers merge. A merge to `main` deploys the site.
7. **Nobody real misbehaves.** Strategies belong to the scripted or human operator of a game, dealt at random. Never write text that ties one to a company or a state as fact.

## Commands

| Command | Does |
|---|---|
| `pnpm install` | set up. Needs Node 24 or newer and pnpm |
| `pnpm dev` | run the simulator locally |
| `pnpm check` | type check everything |
| `pnpm test` | run all TypeScript tests, in seconds |
| `pnpm test:stack` | run the Rust tests. Needs Rust 1.85 or newer |
| `pnpm build` | production build into `apps/simulator/dist` |
| `pnpm balance 40` | scripted games per strategy, as a table |
| `pnpm verify-log <file>` | check an exported evidence log, and its signatures with `--auditor`, `--operator` and `--head` |
| `pnpm manifest sign\|check\|diff` | sign, check and compare [manifests](docs/STACK.md#manifest). Needs Rust 1.85 or newer |

Before a pull request: `pnpm check`, `pnpm test` and `pnpm build` pass, and `pnpm test:stack` if you changed `stack/` or `packages/evidence`. If you changed the interface, look at it, on a wide screen and at 390 px.

## Layout

| Path | What |
|---|---|
| `PAPER.md` | the proposal and its changelog |
| `docs/` | PRD, simulator spec, stack spec, design |
| `packages/evidence` | hash-chained evidence log and signed heads. First piece of the real stack |
| `packages/engine` | the deterministic model |
| `apps/simulator` | the web app |
| `stack/evidence` | the same checks in Rust, against the same `vectors.json` |
| `stack/manifest` | what both parties approved: format, `sign`, `check`, `diff` |
| `red-team/` | attack scenarios |
| `.github/workflows/ci.yml` | checks, and deploy from `main` |

`docs/STACK.md` lays out the rest of `stack/`.

## Working on an issue

Issues hang under two epics: [the simulator, #2](https://github.com/OpenLabAIVerification/open-co-audit/issues/2), and [the stack, #3](https://github.com/OpenLabAIVerification/open-co-audit/issues/3). Each names its requirement, its paper section, and what blocks it. Take one whose blockers are closed. One issue, one branch, one pull request that says `Closes #n`.

## Decisions

Stack and tool choices are recorded in `README.md` § Decisions. Do not change one in passing: open an issue.

## Knowledge base

Shared findings live in https://github.com/OpenLabAIVerification/knowledge-base. Read `index.md` and the relevant track before starting research.

## Writing style

Plain, dense, active voice, short sentences. No em or en dashes.
