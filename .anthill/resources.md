# Exclusive resources — Anthill (framework + CLI)

The one home for the project's exclusive-resource inventory. Consumed by the
supervisor bindings (worker cap derivation, arbitration) and the dispatch tier
(parallelism posture). Keep each fact here and nowhere else.

An **exclusive resource** is any stateful thing two agents cannot use at once
without corrupting each other or the work. This project runs on a single dev
machine, in one git repository (`github.com/Dwight-D/anthill`) that holds the
plugin (`anthill-claude/`), the CLI (`anthill-cli/`), the framework
(`anthill-fw/`) and this Anthill installation. The exclusive resource is the
one repository checkout; the `.anthill/` state is written only through
`anthill backlog` verbs under the controllers-own-item-state rule and needs no
lease.

## Checkout: the repository root

One shared working tree, one live writer at a time. A linked worktree under
`.anthill/worktrees/<name>` is a second exclusive resource. Sharing discipline:

- **Branch model:** committing to `main` is allowed; bigger changes go on a
  work branch and merge when the mission that produced them is approved.
- **Staging scope:** path-scoped staging only (`git commit -- <paths>`) — never
  `git add -A`. Each worker stages only the paths in its territory.
- **Commits:** tag commits with the task/item id; commit at every working
  state; push after each task-closing commit.
- **Races:** on push rejection, `git fetch` + rebase/retry; **never
  force-push** (ask-first action per CLAUDE.md).
- **Loadability:** every commit on `main` leaves the plugin loadable
  (`claude plugin validate .` in `anthill-claude/` passes) and the Go module
  building (`go build . ./anthill-cli/...`).

Health states and remedies (agents diagnose before escalating):
- **Dirty tree from another worker's in-flight paths** → co-tenancy friction,
  not a blocker: stage only your own paths, report the overlap.
- **Push rejected (non-fast-forward)** → fetch + rebase your task-id commits,
  retry; escalate only if the rebase conflicts on your own territory.
- **Detached / wrong branch** → checkout the designated work branch first.

## Derived caps

Caps count **concurrent resource consumers, not agents** — a serial controller
plus its one live worker is one consumer.

- **Exclusive unit: one working tree.** Each main checkout and each linked
  git worktree (task-loop `worktree` placement, default under
  `.anthill/worktrees/<name>`) is its own exclusive resource: one live writer
  per tree. No gate or recipe in these repos is path-bound (Go build/test,
  `node --test`, `claude plugin validate/test` run in any tree), so worktrees
  carry no extra lease.
- **Team worker cap: 3 live writers** — one per working tree, at most 3 at a
  time. Derivation: worktrees remove the per-checkout bound, so the cap is the
  supervisor's review load, not the repos; two is the comfortable load, the
  third slot for a short, self-contained task. Spec and research task-loop
  runs touch only their work directory and do not count.
- **Dispatch parallelism: serial per working tree.** Build/test evidence for
  an item collides only with edits in the same tree. Two items run
  concurrently only when at least one runs in its own worktree; otherwise
  strictly one at a time (implement + verify to completion).
