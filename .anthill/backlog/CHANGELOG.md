# Improvement Changelog

One line per completed or discarded proposal. When an item in
`.anthill/backlog/` reaches `done` (or is discarded), delete the file and add
a line here. Full detail lives in git history and in the durable homes the
work landed in. Newest first.

## Done
- 2026-11-29 ANT-22 — done: Role contracts ban shell writes and require the work branch; return carries branch; 223 node + 29 plugin tests pass; merged to anthill-claude main
- 2026-11-29 ANT-13 — done: Four loop agent types at 8.7-12.7k start cost (baseline 37.6k); two opt-in types unverified; user applies settings
- 2026-11-29 ANT-11 — done: Task loop built, released and dogfooded on five items; follow-ups filed separately
- 2026-11-29 ANT-21 — done: delegate skill 'Choosing models' section; UTF-8 verified by supervisor (file + additive-only diff); anthill-fw main
- 2026-11-29 ANT-19 — done: models/efforts launch args per role, bad-arg block, models reported in the return; runner evidence 214/214 + 29/29, supervisor re-run identical; anthill-claude main
- 2026-11-29 ANT-20 — done: delivery required in IMPLEMENT and RUN_TESTS returns; runner evidence 205/205 + 29/29, supervisor re-run identical; anthill-claude main f525e6f
- 2026-11-29 ANT-18 — done: Acceptance checks run and recorded by the delivering agent, script-side guards, 11 new tests; runner evidence 201/201 + 29/29, supervisor re-run identical; merged anthill-claude main. Run reported a false 'blocked' (see ANT-20).
- 2026-11-29 ANT-14 — done: Atomic-write rename retries with bounded backoff; TestIdParallelAllocation 30/30 and full suite green (runner evidence + supervisor re-run); merged anthill-cli main, unreleased
- 2026-11-29 ANT-15 — done: vendor.ps1 uses System32 tar by full path; merged anthill-cli main (30b8ed9); parse check 0 errors (supervisor)
- 2026-11-29 ANT-12 — done: Status verbs succeed from any status; claim needs no --force and takes over; merged to anthill-cli main e7dbd5e, unreleased until CLI 0.3.0
- 2026-11-17 ANT-5 — done: Verified on 294745d: plugin validate passed, node --test 37/37, claude plugin test 9/9; merged to main as 0.4.0
- 2026-11-17 backlog-item-keys-prefix-n-ids-ant-74-with-file — done: Verified on c8a2c1d: go build + go test ./... green; fresh-tree, migrate dry-run idempotency, validate duplicate/stray evidence in item; merged to main
- 2026-11-17 framework-item-keys-ant-74-in-skills-templates — done: Verified: grep clean on item-keys, workstreams schema 3 + key-prefix placeholder, bindings Key scheme self-contained, CHANGELOG consumer action; branch f96774b pushed, merge after CLI phase
- 2026-11-17 anthill-claude-language-sanitization-mod-to — done: shipped in anthill-claude 993f380 + follow-up; 5/5 node tests; manual check pending (new session, type 'reasoning trail')
- 2026-11-17 supervisor-scratchpad-wording-write-the-full — done: reworded in anthill-fw supervisor skill (findings + rationale), CHANGELOG entry added
- 2026-08-29 anthill-with-no-args-opens-the-tui — done: Shipped in v0.0.7: bare anthill launches the TUI on a TTY inside an installation, help otherwise
- 2026-08-29 interactive-tui — done: Shipped in v0.0.7: anthill tui with Backlog + Escalations modes, mode registry seam, keypress actions
- 2026-08-29 allow-closing-unanswered-escalation-add-remove-cmd — done: Allow closing unanswered escalation, add remove cmd
- 2026-08-29 fix-backlog-close — done: Fix backlog close

- 2026-07-20 — **stand-up-go-build-test-harness** (dev) — go.mod (module github.com/Dwight-D/anthill-cli), minimal cobra root command + real unit tests, CI workflow. `go build ./...` / `go test ./...` exit 0 verified. Bootstraps evidence-based done. (Migrated from the superseded `anthill-cli/` installation.)

## Discarded (triaged out, not done)
