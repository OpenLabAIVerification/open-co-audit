# AGENTS.md

Instructions for coding agents and humans working in this repository. `CLAUDE.md` imports this file, so every agent reads the same rules.

## Project

Open Co-Audit: a verification design for workload classification under an international agreement to pace frontier AI. `PAPER.md` holds the design; `README.md` holds the summary, the open problems and the decisions; `red-team/` holds attacks.

## Rules

1. **The paper is its author's.** Propose edits to `PAPER.md` as pull requests; never rewrite its argument, and log every change in its changelog.
2. **Say what an attack shows.** Label each scenario idea, argued, simulated or demonstrated. A simulation is never reported as a real-world result.
3. **Claims carry their strength.** Say "detected", "attested" or "deterred" for what a mechanism does; never "provably safe", "unhackable" or "trustless".
4. **Cite sources.** Every outside fact links its primary source.
5. **No secrets or personal data.** No keys, tokens, hostnames, IP addresses or private correspondence.
6. **Never merge, publish or contact anyone** outside the organisation. Maintainers merge.

## No stack yet

The simulation language and framework are not chosen. Do not pick them yourself. Once a maintainer decides, record it in `README.md` § Decisions and add a Commands section here.

## Knowledge base

Shared findings live in https://github.com/OpenLabAIVerification/knowledge-base. Read `index.md` and the relevant track before starting.

## Layout

| Path | What |
|---|---|
| `README.md` | summary, open problems, decisions |
| `PAPER.md` | the paper and its changelog |
| `red-team/` | attack scenarios |
| `AGENTS.md` | this file |
| `CLAUDE.md` | imports this file |

## Writing style

Plain, dense, active voice, short sentences. No em or en dashes.
