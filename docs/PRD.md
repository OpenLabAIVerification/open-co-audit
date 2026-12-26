# Product requirements

Open Co-Audit experiment: the simulator and the proof-of-concept stack.

- **Proposal**: [PAPER.md](../PAPER.md), by Andrew Dickson. It is the source for every requirement here. Where this document and the paper disagree, the paper wins and this document has a bug.
- **Experiment**: built and maintained by Abdel ([@AbdelStark](https://github.com/AbdelStark)).
- **Status**: the simulator plays end to end. The stack is specified in [STACK.md](STACK.md); only its evidence log is built.

## Problem

The paper argues that a shared open stack plus auditors on site can classify close to all AI workloads, soon and without slowing inference. It is prose. A reader cannot see what an auditor's day looks like, where the design bends, or which assumption carries the weight. A policymaker cannot picture it, and a red teamer has nothing to attack.

## What we are building

| Half | Question it answers | Form |
|---|---|---|
| **Simulator** | What would Open Co-Audit look like in practice, and which strategies strain it? | A web app anyone can open and play |
| **Stack** | Can the pieces the paper names be put together so that a deviation leaves evidence? | Open source software on a small testbed |

They share one evidence format. The simulator writes the same hash-chained log the stack will write, so the auditor console built for one can read the other.

## Who it is for

| Reader | Comes to | Leaves with |
|---|---|---|
| Policy staff and negotiators | picture inspectors inside data centers | a feel for the people, time and disruption it takes |
| Verification researchers | find what the design depends on | the assumptions, each with its value and basis, and a way to vary the terms |
| Red teamers | beat the auditors | a seat on the other side and a place to file the attack |
| Engineers | build the stack | a spec, an epic and issues they can pick up |

Primary reader for the first release, inferred from the maintainer's brief and not yet confirmed: a policy or verification professional at a desk, with ten minutes.

## The experience

1. **Take a seat.** Inspect, evade or observe. Pick a party, the treaty terms, and whether you know the operator's strategy.
2. **Read the map.** Real sites on a globe. Auditors of both parties cross it, because the audit runs both ways.
3. **Walk the floor.** Enter a site. See racks, telemetry, staff, the auditors' room, shared storage, and the key enclave nobody may open.
4. **Give orders.** Check processes, pull a rack, order a wipe, scan storage, review footage, or spend one of a few destructive teardowns.
5. **Decide.** Bring a case with the findings you have. A thin case can fail and cost the treaty.
6. **Learn what was true.** The debrief opens the operator's side: what was hidden, where, and how far it got.

## Requirements

Status: **built**, or the issue that will build it. Paper sections are quoted by heading.

| ID | Requirement | Paper section | Status |
|---|---|---|---|
| S1 | World map with declared facilities, public facts and their source | Protocol design | built |
| S2 | Auditors of each party deploy, travel, work, tire and rest | Forward-deploy auditors | built |
| S3 | Enter a facility and inspect any rack except the exempted share | Auditor constraints 1 | built |
| S4 | Random inspection, and destructive analysis up to a quota | Auditor tools 2 | built |
| S5 | Rolling, random and on-demand re-imaging | Wiped and frequently re-imaged | built |
| S6 | Live readings stay on site; only alerts and records leave | Auditor constraints 3 | built |
| S7 | Footage review can expose an auditor as well as an operator | Auditor constraints 5 | built |
| S8 | Tamper-evident evidence log, exportable and checkable offline | Security and compliance | built |
| S9 | Scripted operator with six strategies, one of them honest | Red teaming | built |
| S10 | Play the operator against scripted auditors | Red teaming | built |
| S11 | Batch runs that compare strategies under chosen terms | Red teaming | built |
| S12 | Every model number visible in the app with its basis | Repository rule 2 | built |
| S13 | Declared training runs: propose, approve, schedule, monitor | Approved training runs | [#5](https://github.com/OpenLabAIVerification/open-co-audit/issues/5) |
| S14 | Abuse of the exempted compute share | Privacy of end user data | [#6](https://github.com/OpenLabAIVerification/open-co-audit/issues/6) |
| S15 | Plaintext exposure caused by auditors | Privacy of end user data | [#7](https://github.com/OpenLabAIVerification/open-co-audit/issues/7) |
| S16 | Initial wipe and signed baseline inventory | Wiped at initial deployment | [#4](https://github.com/OpenLabAIVerification/open-co-audit/issues/4) |
| S17 | More than two parties | Overview | [#12](https://github.com/OpenLabAIVerification/open-co-audit/issues/12) |
| S18 | Agents, not scripts, in either seat | Red teaming | [#9](https://github.com/OpenLabAIVerification/open-co-audit/issues/9) |
| S19 | Save, share and replay an exercise | Red teaming | built |
| T1 to T9 | The stack | Software stack and compliance tooling | [STACK.md](STACK.md) |

## Not goals

- Predicting whether a real treaty would hold. The model runs on judgement, not measurement.
- Accusing anyone. Sites are real; strategies are dealt at random to either side.
- Satellite imagery, street addresses or interior layouts of real sites. Positions stop at the town.
- Accounts, servers or tracking. The simulator is a static page.

## How we will know it worked

| Measure | Target |
|---|---|
| A first-time player sends an auditor and opens a floor without help | within 2 minutes, 4 of 5 testers |
| A tester can say what the paper proposes after one game | 4 of 5 testers |
| Attacks filed in `red-team/` by people outside the project | 5 in the first two months |
| An assumption is challenged and changed with a source | at least 3 |

None of these has been measured yet.

## Risks

| Risk | What we do |
|---|---|
| Simulated results quoted as findings | The app and the log say "simulated"; the Method page lists every assumption |
| A named company reads the game as an accusation | The start screen says strategies are invented; the operator's side is dealt at random |
| Scripted sides are weak players, so results flatter one of them | S18, and human play in both seats |
| The paper changes | Requirements cite sections; the maintainers update both in one pull request |
