# Exclusive resources — Anthill (framework + CLI)

The one home for the project's exclusive-resource inventory. Consumed by the
supervisor bindings (worker cap derivation, arbitration) and the dispatch tier
(parallelism posture). Keep each fact here and nowhere else.

An **exclusive resource** is any stateful thing two agents cannot use at once
without corrupting each other or the work. This project runs on a single dev
machine and coordinates two sibling git repositories from a parent harness
repo. The exclusive resources are the two project checkouts; the parent repo's
`.anthill/` state is written only by controller tiers under the
sender-owns-queue-state rule and needs no lease.

## Checkout: `anthill-cli/` (Go CLI repo)

One shared working tree, no worktree isolation. Sharing discipline:

- **Branch model:** feature/work branches; `main` is release-only — never
  commit directly to `main`.
- **Staging scope:** path-scoped staging only — never `git add -A`. Each
  worker stages only the paths in its territory.
- **Commits:** tag commits with the task/item id; commit at every working
  state; push after each task-closing commit.
- **Races:** on push rejection, `git fetch` + rebase/retry; **never
  force-push** (ask-first action per CLAUDE.md).

Health states and remedies (agents diagnose before escalating):
- **Dirty tree from another worker's in-flight paths** → co-tenancy friction,
  not a blocker: stage only your own paths, report the overlap.
- **Push rejected (non-fast-forward)** → fetch + rebase your task-id commits,
  retry; escalate only if the rebase conflicts on your own territory.
- **Detached / wrong branch** → checkout the designated work branch first.

## Checkout: `anthill-fw/` (framework template repo)

Same discipline as `anthill-cli/`. Extra sensitivity: this repo is the
upstream source every consumer syncs from — `main` moving is a release event,
and the CLI's embedded template pins a ref from here. Work lands on a branch;
merging to `main` and re-embedding into the CLI are user-gated release acts.

## Derived caps

Caps count **concurrent resource consumers, not agents** — a serial controller
plus its one live worker is one consumer.

- **Team worker cap: 2** — at most **one live worker per checkout**.
  Derivation: two independent exclusive resources allow one consumer each; a
  shared working tree with no worktree isolation degrades beyond one writer,
  and the supervisor's attention degrades beyond two live workers total.
  Re-derive upward if git worktree isolation is adopted (each worker gets its
  own tree → a checkout stops being exclusive).
- **Dispatch parallelism: serial per repo, parallel across repos.**
  Derivation: build/test evidence for an item collides only with edits in the
  same working tree. Two items in the same repo dispatch strictly one at a
  time (implement + verify to completion); a `cli`-repo item and an
  `fw`-repo item may run concurrently. An item touching both repos was split
  at triage (see `workstreams.md`) and its halves are ordered
  framework-then-CLI, so the halves never run concurrently with each other.
