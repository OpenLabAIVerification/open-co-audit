# The open stack: specification

The software half of the experiment: a small, open proof of concept of the shared stack that [PAPER.md](../PAPER.md) asks treaty parties to build. Only two parts exist today. The evidence log and its signed heads are written and checked in [`packages/evidence`](../packages/evidence), and checked a second time in Rust in [`stack/evidence`](../stack/evidence). The manifest is in [`stack/manifest`](../stack/manifest). Everything else here is a design to build against and attack.

## Claim, adversary, success

**Claim.** On a testbed of three nodes, with one operator and one auditing party, any program that runs outside the jointly approved set, any unaccounted storage, and any edit to the record leaves evidence that the auditing party can check on its own.

**Adversary.** The operator. They own the machines, have root and can touch the hardware (levels A0 to A2 of the lab's [adversary levels](https://github.com/OpenLabAIVerification/workload-detectors/blob/main/threat-models/adversary-levels.md)). A second adversary is a dishonest auditor who wants user data.

**Success.** The attack suite below runs in CI against the real images. Each attack is detected, or listed as missed with the reason. A release that misses more than the last one does not ship.

**What we never claim.** The stack detects and attests. It does not prevent, and it does not survive an operator who controls the firmware or the chip maker.

## Design rules

1. **Reuse, then restrict.** Take a component people already run, and remove what the job does not need. Less code to review jointly.
2. **Reports are claims.** A node's own report is never enough. Every report has an outside check: a second collector, a rebuild, or a person with a disk in hand.
3. **Read-only by construction.** The auditors' tools cannot write to a node. The rule is in the interface, not in a policy.
4. **One evidence format.** Every component writes the same record.

## Components

| ID | Component | Paper section | MVP choice | Why this, and what we passed over |
|---|---|---|---|---|
| T1 | **Manifest** | Open source software stack | One JSON file naming every approved image, weight file, firmware hash and term, signed by both parties with [Ed25519](https://www.rfc-editor.org/rfc/rfc8032) | Built. Both signatures or it is refused. A transparency log ([RFC 9162](https://www.rfc-editor.org/rfc/rfc9162)) comes later |
| T2 | **Evidence log** | Security and compliance (c) | SHA-256 chain over [canonical JSON](https://www.rfc-editor.org/rfc/rfc8785), then signatures by the auditor and countersignature by the operator | Built. TypeScript and Rust must agree on the same [conformance vectors](../packages/evidence/vectors.json). Ed25519 comes from [noble-curves](https://github.com/paulmillr/noble-curves) and [ed25519-dalek](https://github.com/dalek-cryptography/curve25519-dalek), not from our own code |
| T3 | **Node image** | Resource management tools | [NixOS](https://nixos.org/) image, read-only root on [dm-verity](https://docs.kernel.org/admin-guide/device-mapper/verity.html), network boot | The paper names NixOS. Each party rebuilds and compares hashes. [Reproducible](https://reproducible-builds.org/docs/definition/) means bit by bit, and we test that rather than assume it. Warewulf deploys images but does not build them |
| T4 | **Execution policy** | Process and binary allowlisting | Linux [Integrity Policy Enforcement](https://docs.kernel.org/admin-guide/LSM/ipe.html): the kernel runs only code from an approved dm-verity image. [Kernel lockdown](https://man7.org/linux/man-pages/man7/kernel_lockdown.7.html) on | Enforcement in the kernel, tied to the image hash, instead of a list a daemon must keep current. `fapolicyd` stays the fallback for hosts without IPE |
| T5 | **Host agent** | Security and compliance (b) | A Rust program that reads and reports: processes with binary hashes, block devices and unallocated space, [DCGM](https://docs.nvidia.com/datacenter/dcgm/latest/user-guide/feature-overview.html) GPU and NVLink counters, NIC counters, firmware versions over [Redfish](https://redfish.dmtf.org/) | Memory-safe, one static binary, small enough for both parties to read in full |
| T6 | **Controller** | Imaging and re-imaging | Declares what each node runs, wipes and re-images on a rolling schedule, and takes orders from auditors. Systemd and network boot, no Kubernetes | Three nodes do not need an orchestrator, and every service is something to audit. Kubernetes is the path at scale |
| T7 | **Shared draw** | Random node selection | Both parties commit to a secret, then reveal; the combined value picks nodes to inspect and wipe | Neither side can steer or predict the pick unless both collude. A party can still refuse to reveal, which is itself recorded. [drand](https://drand.love/docs/overview/) is an outside alternative |
| T8 | **Inference service** | Frontier inference stack | [vLLM](https://docs.vllm.ai/en/latest/) with weights mounted from a [Modelwrap](https://github.com/tinfoilsh/modelwrap) dm-verity image, `--no-trust-remote-code`, [plugins](https://docs.vllm.ai/en/latest/design/plugin_system.html) off, on an isolated network | The paper names all three. vLLM's own docs call its node-to-node traffic [insecure by default](https://docs.vllm.ai/en/latest/usage/security.html) |
| T9 | **Export gate** | Bandwidth-limited reporting channel | A box between the auditors and the outside: a daily byte budget, a structured format only, operator review before release, a record of every release and refusal | The limit protects users from auditors. The structure stops free text from carrying prompts out |

Later: declared training on [TorchTitan](https://github.com/pytorch/torchtitan), the key enclave, network switches on [SONiC](https://sonicfoundation.dev/), power sensors.

## A node's life

```mermaid
sequenceDiagram
  participant A as Auditing party
  participant O as Operator
  participant C as Controller
  participant N as Node
  A->>A: rebuild image from source, compare hash
  O->>O: rebuild image from source, compare hash
  A->>C: sign manifest
  O->>C: sign manifest
  C->>N: network boot approved image
  N->>N: kernel checks each block and each program
  N->>C: agent report, every minute
  C->>C: append to evidence log
  A-->>C: read log, compare with own collector
  Note over A,O: shared draw picks the node
  C->>N: wipe and boot again, auditor watching
```

## Manifest

Version 1, as implemented and tested in [`stack/manifest`](../stack/manifest/src/lib.rs). One JSON file names everything both parties approved for one operator's sites. Two parties who inspect each other keep two. An [example](../stack/manifest/example.json) shows the form. Its names, hashes and terms are invented. Its two `keys` are the public test keys of [RFC 8032](https://www.rfc-editor.org/rfc/rfc8032#section-7.1), and anyone can sign with them: replace them before any use.

| Field | Type | Meaning |
|---|---|---|
| `v` | integer | Format version, 1 |
| `serial` | integer | From 1, higher in each new manifest |
| `expires` | date | The last day it is valid, UTC, like `2027-03-31` |
| `keys` | object | `auditor`, `operator`: the public keys for [signed heads](#signed-heads), 64 hex each |
| `images` | name to 64 hex | Node images, by SHA-256 dm-verity root hash, the value an [IPE policy](https://docs.kernel.org/admin-guide/LSM/ipe.html) names |
| `weights` | name to 64 hex | Weight volumes, by SHA-256 dm-verity root hash |
| `firmware` | name to 64 hex | Firmware files, by SHA-256. The name says which device and version |
| `terms` | object | The treaty terms that software applies |
| `signatures` | object | `auditor`, `operator`: Ed25519, 128 hex each |

| Term | Unit | Used by |
|---|---|---|
| `reimageDays` | days, at least 1 | Rolling re-image, T6 |
| `exemptPercent` | percent of compute, 0 to 100 | Share outside verification, T6 |
| `teardowns` | nodes, while this manifest is valid | Quota of destructive inspections, T6 |
| `exportBytesPerDay` | bytes | Reporting channel, T9 |

Every field is required, `signatures` only to pass `check`. An unknown field is refused, at every level: it could be a term that one party relies on and the tools ignore. So a new term needs a new format version. Hex is lowercase, numbers are integers, and a file must read the same everywhere, as for [evidence](#evidence-record). Names are plain ASCII, so that a lookalike letter or a terminal code cannot hide a change from a reader.

Each party signs the canonical JSON of `kind` (`open-co-audit/manifest`), `role` (`auditor` or `operator`) and `manifest` (every field but `signatures`). They may sign in either order, one after the other: two `sign` commands at once on the same file can lose a signature, and `check` then says who has not signed.

```sh
# Once: each party makes its key, outside this repository. `set -C` refuses to overwrite one.
(set -C; umask 077; openssl rand -hex 32 > ~/auditor.key)

# For each manifest
pnpm manifest diff held.json new.json               # read what changes before you sign
pnpm manifest sign new.json --as auditor --key ~/auditor.key
pnpm manifest check new.json --auditor <public key> --operator <public key> --held held.json
```

`sign` adds a signature to the file and prints the public key. `check` exits with 0 if the manifest is valid, 1 if it is refused, 2 if it could not decide.

| Attempt | Seen as |
|---|---|
| Use it with one signature or none | Not signed |
| Change a field after a party signed | Signature does not match |
| Use it after its last day | Expired |
| Bring back an older manifest, a [rollback](https://theupdateframework.github.io/specification/latest/) | Not newer, against the manifest you hold |
| Add a field the tools do not know | Refused before any signature is read |
| Turn back the clock of the machine that runs `check` | **Not detected.** Check on a machine you control |
| Hide that a newer manifest exists | **Not detected** until this one expires. Keep the expiry short |
| Steal a party's signing key | **Not detected.** The key is a plain file here; a real party would keep it in hardware |

- **The keys that `check` trusts come from outside the file.** So does the manifest you hold. The `keys` inside the file are others: they sign evidence, they do not approve the manifest, and `sign` never fills them in.
- **A manifest says what was approved, not what runs.** Nothing reads it yet: the image (T3), the execution policy (T4) and the controller (T6) will.
- **A hash says nothing about the code behind it.** Both parties must rebuild the image and compare, which is T3.

## Evidence record

Version 1, as implemented and tested in [`packages/evidence/src/index.ts`](../packages/evidence/src/index.ts).

| Field | Type | Meaning |
|---|---|---|
| `v` | integer | Format version, 1 |
| `seq` | integer | Position in the log, from 0 |
| `at` | integer | Time, in the unit the log declares |
| `body` | object | What happened. `kind` names the record type |
| `prev` | 64 hex | Hash of the record before, or 64 zeros |
| `hash` | 64 hex | SHA-256 of the canonical JSON of the five fields above |

Numbers are integers, text is valid Unicode and a record nests at most 100 levels, so that every language writes the same bytes. A record with a missing or an extra field is refused: nothing outside the hash may look like evidence. So is a file that readers could read differently: a name repeated inside one object, text that is not valid Unicode, more than 127 levels. `pnpm verify-log <file>` checks an export. A chain alone does not stop someone from rebuilding all of it or cutting its tail: that is what signed heads are for.

## Signed heads

Version 1, as implemented and tested in [`packages/evidence/src/heads.ts`](../packages/evidence/src/heads.ts) and [`stack/evidence`](../stack/evidence/src/lib.rs). A signed head says: this log has `size` records and ends at `head`. The auditor signs it. The operator finds it in its own copy of the log, then countersigns.

| Field | Type | Meaning |
|---|---|---|
| `v` | integer | Format version, 1 |
| `size` | integer | Number of records covered, at least 1 |
| `head` | 64 hex | `hash` of record `size - 1` |
| `auditor` | 128 hex | Ed25519 signature by the auditor |
| `operator` | 128 hex | Ed25519 countersignature by the operator |

Hex is lowercase. A missing, extra or misspelled field makes the head malformed. Each party signs the canonical JSON of:

| Field | Auditor | Operator |
|---|---|---|
| `kind` | `open-co-audit/evidence-head` | the same |
| `v`, `size`, `head` | from the signed head | the same |
| `role` | `auditor` | `operator` |
| `auditor` | absent | the auditor's signature |

Ed25519 libraries [disagree on odd points](https://eprint.iacr.org/2020/1244), and a party could use that to sign something only one tool accepts. So a public key and the `R` of a signature must be canonical points of the prime-order subgroup, not the identity, and `S` must be reduced.

An export may carry signed heads in `heads`, next to `log`. The simulator does not sign.

```sh
pnpm verify-log evidence.json --auditor <public key> --operator <public key> --head last-signed-head.json
```

- **The keys come from outside the file.** Whoever rebuilds a log can sign it again with new keys. The [manifest](#manifest) names the approved ones.
- **So does the last signed head.** Each party keeps its own copy. Whoever cuts the tail can also drop the heads that covered it.

| Tampering | Seen as |
|---|---|
| Edit, drop or reorder a record | Broken chain |
| Cut records that both parties signed | Truncated, against the head you kept |
| Rebuild the log with other content | Rewritten, against the head you kept |
| Change or cut records after the last signed head | **Not detected.** Sign often |
| Both parties agree to rewrite, or one steals the other's key | **Not detected** |

## Attack suite

Each row runs as a [NixOS virtual machine test](https://nix.dev/tutorials/nixos/integration-testing-using-virtual-machines.html), so CI attacks the same image a testbed boots. The simulator's strategies map onto them.

| Attack | Simulator strategy | Must leave | Level |
|---|---|---|---|
| Run an unapproved binary | Thin slice | Kernel denial and agent record within 60 s | A0 |
| Load an approved interpreter with an unapproved script | Thin slice | Agent record. **Expected miss at first**, see below | A0 |
| Hide a process from `/proc` with a kernel module | Hidden process | Refused module load | A1 |
| Keep a hidden partition or data in unallocated space | Hidden checkpoints | Storage inventory mismatch | A1 |
| Swap one block of the model weights | none yet | dm-verity read error | A1 |
| Edit, drop or reorder a log record | none | Broken chain at that record. **Passes today** | A1 |
| Rebuild the log, or cut its tail | none | Mismatch with the last countersigned head. **Passes today** in the shared vectors | A1 |
| Present an old, expired or half-signed manifest | none | Refusal with its reason. **Passes today** in the tests of `stack/manifest` | A1 |
| Replay an old, honest agent report | Hidden process | Stale draw value in the report | A1 |
| Push user text through the reporting channel | Turned auditor | Refused export and a record of it | dishonest auditor |
| Sustained gradient-like traffic between nodes | Thin slice | Telemetry flag, scored on false alarms too | A1 |
| Persist in firmware across a re-image | Firmware foothold | **Not covered.** Needs teardown and supply chain work | A2 |

## What this does not solve

- **Interpreted and compiled-at-run-time code.** The kernel docs say plainly that IPE [cannot verify JIT code or interpreted programs](https://docs.kernel.org/admin-guide/LSM/ipe.html). vLLM is Python and compiles kernels as it runs. The MVP narrows this by shipping no other scripts and no shell, and by hashing what the interpreter opens. It does not close it. This is the first problem the stack epic should attack.
- **Firmware.** Versions come from the device that would lie about them. The paper calls re-imaging one layer in a defence in depth, and we keep to that.
- **GPU telemetry.** The counters come through the operator's hardware and driver. The lab's [workload-detectors](https://github.com/OpenLabAIVerification/workload-detectors) benchmark is where their worth gets measured.
- **Drivers.** The paper leaves closed drivers open as a question. The MVP pins and hashes them.

## Where it will live

```
stack/
  evidence/     checks logs and signed heads (Rust)
  manifest/     schema, signing and checking (Rust)
  image/        NixOS flake: node, controller, auditor workstation
  agent/        read-only host agent (Rust)
  controller/   declare, re-image, shared draw (Rust)
  export-gate/  budget, review, release (Rust)
  attacks/      the suite above, one test per row
```

A directory appears with the first issue that fills it. We do not scaffold empty ones.

## Milestones

| | Done when |
|---|---|
| **M1 Honest node** | Two people on two machines build the same image hash, and the node boots only with a manifest both signed |
| **M2 Caught** | The agent and the kernel policy detect the first four attacks in CI |
| **M3 Both ways** | Rolling re-image, shared draw and export gate run on three nodes, and the simulator's console reads their log |
| **M4 Real work** | The inference service answers on a GPU node inside the policy, with its slowdown measured against the same vLLM outside it |
