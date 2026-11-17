# Exclusive resources — Anthill (framework + CLI)

The one home for the project's exclusive-resource inventory. Consumed by the
supervisor bindings (worker cap derivation, arbitration) and the dispatch tier
(parallelism posture). Keep each fact here and nowhere else.

An **exclusive resource** is any stateful thing two agents cannot use at once
without corrupting each other or the work. This project runs on a single dev
machine and coordinates two sibling git repositories from a parent harness
repo. The exclusive resources are the three project checkouts (`anthill-cli/`,
`anthill-fw/`, `anthill-claude/`); the parent repo's `.anthill/` state is
written only through `anthill backlog` verbs under the controllers-own-item-
state rule and needs no lease.

## Checkout: `anthill-cli/` (Go CLI repo)

One shared working tree, no worktree isolation. Sharing discipline:

- **Branch model:** committing to `main` is allowed; bigger changes go on a
  work branch and merge when the mission that produced them is approved.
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
upstream source consumers sync from — the CLI's embedded template pins a ref
from here. Tagging a release and re-embedding into the CLI happen whenever
the user's instruction covers them (see CLAUDE.md), via the `release` skill.

## Checkout: `anthill-claude/` (Claude Code plugin repo)

Same discipline as `anthill-cli/`. Extra sensitivity: the plugin is installed
per-user from this directory, so every commit on `main` must leave it
loadable (`claude plugin validate .` passes).

## Derived caps

Caps count **concurrent resource consumers, not agents** — a serial controller
plus its one live worker is one consumer.

- **Team worker cap: 3** — at most **one live worker per checkout**.
  Derivation: three independent exclusive resources allow one consumer each;
  a shared working tree with no worktree isolation degrades beyond one
  writer. In practice two live workers is the comfortable supervisor load;
  use the third slot only for a short, self-contained plugin task.
  Re-derive upward if git worktree isolation is adopted (each worker gets its
  own tree → a checkout stops being exclusive).
- **Dispatch parallelism: serial per repo, parallel across repos.**
  Derivation: build/test evidence for an item collides only with edits in the
  same working tree. Two items in the same repo dispatch strictly one at a
  time (implement + verify to completion); a `cli`-repo item and an
  `fw`-repo item may run concurrently. An item touching both repos was split
  at triage (see `workstreams.md`) and its halves are ordered
  framework-then-CLI, so the halves never run concurrently with each other.
