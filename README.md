<div align="center">

# Open Co-Audit

**A verification design for workload classification under an international agreement to pace frontier AI**

[![CI](https://github.com/OpenLabAIVerification/open-co-audit/actions/workflows/ci.yml/badge.svg)](https://github.com/OpenLabAIVerification/open-co-audit/actions/workflows/ci.yml)
[![Licence: CC BY 4.0 + Apache-2.0](https://img.shields.io/badge/licence-CC%20BY%204.0%20%2B%20Apache--2.0-D22128)](#repository)
[![AI Verification Observatory](https://img.shields.io/badge/org-AI%20Verification%20Observatory-0a3d62)](https://github.com/OpenLabAIVerification)

**[Play the simulator](https://openlabaiverification.github.io/open-co-audit/)** · [Read the proposal](PAPER.md) · [Stack spec](docs/STACK.md)

<a href="https://openlabaiverification.github.io/open-co-audit/"><img src="apps/simulator/public/og.png" alt="Two parties. One stack. Inspectors in both. An engraved globe shows declared data centers in the United States and China." width="820"></a>

</div>

Open Co-Audit trades model weight privacy and some end-user inference privacy for precise workload classification, no inference performance penalty and fast deployment. Treaty parties jointly develop one open source software stack for every permitted workload in their compute facilities. Each party forward-deploys IT auditors into the other's facilities with read-only access. Nodes are wiped and re-imaged on a rolling schedule, and training runs are declared in advance and run on the approved stack.

**Andrew Dickson** ([@vagabondmage](https://github.com/vagabondmage)) wrote the proposal, [PAPER.md](PAPER.md), first published on [LessWrong](https://www.lesswrong.com/posts/yvLqD5BrxhwZ473gQ/open-co-audit) on 7 December 2026. It represents the views of its author only. **Abdel** ([@AbdelStark](https://github.com/AbdelStark)) builds and maintains the experiment in this repository: a simulator and a proof-of-concept stack.

## Status

| Part | State |
|---|---|
| Proposal | Published, open for critique |
| Simulator | Playable. Inspect, evade or observe across twelve real sites. Outcomes are **simulated** and rest on [stated assumptions](packages/engine/src/params.ts), none of them measured |
| Stack | [Specified](docs/STACK.md). Only the [evidence log](packages/evidence) is built |
| Red team | No human or agent result yet |

Work is tracked in two epics: [the simulator](https://github.com/OpenLabAIVerification/open-co-audit/issues/2) and [the open stack](https://github.com/OpenLabAIVerification/open-co-audit/issues/3).

## Run it

Needs Node 24 and pnpm.

```sh
pnpm install
pnpm dev            # the simulator
pnpm test           # engine and evidence log
pnpm test:interface # plays the page in your Chrome
pnpm balance 40     # scripted games per strategy, as a table
```

The simulator exports its evidence log. Check one with `pnpm verify-log <file>`.

## Contents

- [Run it](#run-it)
- [The design in one table](#the-design-in-one-table)
- [Open problems](#open-problems)
- [Red teaming](#red-teaming)
- [How to contribute](#how-to-contribute)
- [Decisions](#decisions)
- [Repository](#repository)

## The design in one table

| Piece | What it is |
|---|---|
| **Shared open stack** | Resource management, frontier inference and training stacks, security and compliance tooling, jointly developed by the treaty parties. Open to the world or only to the parties |
| **Compliance evidence** | Tamper-evident, hash-chained logs; reproducible builds; process and binary allowlisting |
| **Forward-deployed auditors** | Counterparty IT auditors on site with read-only access, approved software only and a bandwidth-limited reporting channel; encryption keys stay outside their reach |
| **Inspections** | Random machine inspections, destructive analysis up to a quota, hardware supply chain checks |
| **Wipe and re-image** | Full wipe at deployment, then rolling re-imaging every one to two weeks, on demand and at an auditor's request |
| **Declared training** | Training runs are declared in advance and carried out on the approved stack |
| **Privacy carve-out** | A small exempted share of compute for privacy-sensitive users; a TEE-based option that needs research |

## Open problems

Named in the paper. Each one is a place to push.

| # | Problem | State |
|---|---|---|
| 1 | Auditor integrity: the design depends on many human auditors | open |
| 2 | How much plaintext end-user data auditors could exfiltrate | open |
| 3 | Privacy-sensitive users (military, intelligence, trade secrets) are not served | open |
| 4 | The TEE route needs research, and its attestations fail if the operator controls the TEE vendor | open |
| 5 | Firmware persistence survives re-imaging; shared storage is wiped less often | open |
| 6 | Deterrence rests on capability-gap mitigations, none of them risk-free | open |
| 7 | A detailed deployment plan and timeline | open |

## Red teaming

The simulator lets a person play the evading operator against scripted auditors. Agents in both seats come next ([#9](https://github.com/OpenLabAIVerification/open-co-audit/issues/9)). Human red teaming of the protocol is welcome now. Scenarios and findings go in [red-team/](red-team/).

## How to contribute

1. Read [PAPER.md](PAPER.md) and the [open problems](#open-problems).
2. Open an issue for a flaw, an attack or a missing assumption. Say which section it hits and what an attacker gains.
3. Propose changes to the paper as pull requests. The maintainers merge.
4. To build, take an issue whose blockers are closed from the [simulator](https://github.com/OpenLabAIVerification/open-co-audit/issues/2) or [stack](https://github.com/OpenLabAIVerification/open-co-audit/issues/3) epic.

## Decisions

| Date | Decision | Why |
|---|---|---|
| 2026-12-08 | Repository created in the Observatory, paper first | Put the design where the field can critique and red-team it in the open |
| 2026-12-22 | Build the experiment here: a simulator and a proof-of-concept stack, in one repository | One evidence format serves both, and the spec sits next to the proposal it comes from |
| 2026-12-22 | Simulator: TypeScript, React, `d3-geo`, `three`, static on GitHub Pages | Anyone can open it, there is nothing to host, and the engine runs in Node, the browser and a worker unchanged |
| 2026-12-22 | Stack: NixOS images on dm-verity, kernel-enforced policy, Rust agents, vLLM ([reasons](docs/STACK.md#components)) | Starts from what the paper names, and adds as little new code as both parties must review |
| 2026-12-22 | Site data from Epoch AI, positions at town level | One citable source, and no addresses or interiors |
| 2026-12-26 | Interface checks: [Playwright](https://playwright.dev/) and [axe](https://github.com/dequelabs/axe-core), in the Chrome already on the CI runner | One tool holds the clock, plays the game, reads the console and takes the pictures; no browser to download |

## Repository

Part of the [AI Verification Observatory](https://github.com/OpenLabAIVerification). Proposal by Andrew Dickson; experiment, stack and simulator built and maintained by Abdel. Text is licensed under [CC BY 4.0](LICENSES/CC-BY-4.0.txt); code under [Apache-2.0](LICENSE). Site data: Epoch AI, [AI data centers](https://epoch.ai/data/data-centers), CC BY 4.0. Coding agents read [AGENTS.md](AGENTS.md) first.
