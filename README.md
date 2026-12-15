<div align="center">

# Open Co-Audit

**A verification design for workload classification under an international agreement to pace frontier AI**

[![Status: paper](https://img.shields.io/badge/status-paper-lightgrey)](#status)
[![Licence: CC BY 4.0 + Apache-2.0](https://img.shields.io/badge/licence-CC%20BY%204.0%20%2B%20Apache--2.0-D22128)](#repository)
[![AI Verification Observatory](https://img.shields.io/badge/org-AI%20Verification%20Observatory-0a3d62)](https://github.com/OpenLabAIVerification)

</div>

Open Co-Audit trades model weight privacy and some end-user inference privacy for precise workload classification, no inference performance penalty and fast deployment. Treaty parties jointly develop one open source software stack for every permitted workload in their compute facilities. Each party forward-deploys IT auditors into the other's facilities with read-only access. Nodes are wiped and re-imaged on a rolling schedule, and training runs are declared in advance and run on the approved stack.

The full design is in [PAPER.md](PAPER.md). It was first published on [LessWrong](https://www.lesswrong.com/posts/yvLqD5BrxhwZ473gQ/open-co-audit) on 7 December 2026. It represents the views of its author only.

## Status

Paper. No code, simulation or red-team result is in yet. The design is open for critique: issues and pull requests against the paper are welcome.

## Contents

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

Planned, not started. The first idea is agentic simulations: agents play an evading operator against agents playing the auditors, inside the paper's constraints, to find where workload classification fails. Human red teaming of the protocol is welcome now. Scenarios and findings go in [red-team/](red-team/).

## How to contribute

1. Read [PAPER.md](PAPER.md) and the [open problems](#open-problems).
2. Open an issue for a flaw, an attack or a missing assumption. Say which section it hits and what an attacker gains.
3. Propose changes to the paper as pull requests. The maintainers merge.

## Decisions

| Date | Decision | Why |
|---|---|---|
| 2026-12-08 | Repository created in the Observatory, paper first | Put the design where the field can critique and red-team it in the open |

## Repository

Part of the [AI Verification Observatory](https://github.com/OpenLabAIVerification). Maintained by Andrew Dickson ([@vagabondmage](https://github.com/vagabondmage)) with Abdel ([@AbdelStark](https://github.com/AbdelStark)). Text is licensed under [CC BY 4.0](LICENSES/CC-BY-4.0.txt); code, when it comes, under [Apache-2.0](LICENSE). Coding agents read [AGENTS.md](AGENTS.md) first.
