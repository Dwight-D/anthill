# Decisions log

Routine choices taken during autonomous work. When a non-blocking question
comes up mid-task, an autonomous worker makes the reasonable call, logs it
here as one line, and continues — surfacing the log at the end of the task.
This is the rehydration source for "why did it do X?" that isn't in the
agenda (which holds user intent only). Newest first.

`- {date} — {task/item id}: {the choice} — {one-line why}`
- 2026-11-17 item-keys (CLI phase, worker choices — recorded by supervisor): `new` exits 6 on an unmigrated tree with items and stamps schema 3 + prefix on any item-less tree; the template's `<PREFIX>` placeholder counts as a missing prefix and `init`/`init --force` fills it; `close --remove` and `prune` bump `sequence`; all-digit strings are never former ids; `session list --item` falls back to a literal match; `former-id` is exposed in `show --json` and `--fields`; `ParseKey` (canonical/bare number) and `ParseRef` (adds former ids) are split.
- 2026-11-17 item-keys (plugin phase, worker choices — recorded by supervisor): Escape only returns the keys (`closeOnEscape` unset); the person's close while the detail view is up goes back to the list, a second close closes the pane; `REFRESH_VERBS` adds `set`; `turn.complete` refreshes main-session turns only; the hover card is an unkeyed Box inside the keyed chip Box (validator rule); the pre-existing loop matchers in timestamps/session-correlation became one-of matchers so `tsc` passes, behaviour unchanged.
- 2026-11-17 item-keys: CLI released as 0.2.0 with the template re-vendored at bd91df4; plugin 0.4.0 is a version commit on main (the plugin repo carries no tags).
- 2026-11-17 item-keys (user, on the supervisor proposal .anthill/supervisor/scratchpad/2026-11-17-item-keys-and-plugin-surface.md): K1 notation `PREFIX-N` (`ANT-74`), prefix per installation in the workstreams frontmatter — self-describing, typeable everywhere, no collision with Spark/GitHub `#N`.
- 2026-11-17 item-keys: K2 the key IS the id; files `0074-<slug>.md`, lookup by glob, `former-id` accepted for one minor version — one identity, chronological `ls`.
- 2026-11-17 item-keys: K3 escalations join the same sequence in a later step; K4 pane v1 read-only with detail view; K5 prompt-side context injection deferred — smallest first cut.
- 2026-11-17 item-keys: allocation stays file-based (scan + `sequence` high-water mark + exclusive create); no sqlite — files remain the only truth.
- 2026-08-29 interactive-tui: TUI loads/actions run synchronously in Update (tiny local file store) instead of tea.Cmd round trips; deviation from the spark async pattern, noted in code.
- 2026-08-29 interactive-tui: factored approve/close/sweep-sort out of internal/cli into the backlog domain (transitions.go, sort.go) so CLI and TUI share one transition path; CLI behavior/exit codes unchanged (suite green).
- 2026-08-29 interactive-tui: action keys a=approve d=done x=discard X=remove; destructive ones y/n-confirm in the status line.
- 2026-11-17 backlog-v2 (CLI phase 1, worker choices on spec gaps — recorded by supervisor): unstamped tree with items → validate exits 6 pointing at migrate; empty tree counts as schema 2 and the first `new` stamps it — a fresh scaffold must not fail doctor.
- 2026-11-17 backlog-v2: validate and doctor always run one rule set; `--strict` only promotes the change-type-vocab warning — the two could never disagree again.
- 2026-11-17 backlog-v2: `deliver --by` resolves the caller like `claim` (flag → ANTHILL_ACTOR → role:session → OS user); claimant mismatch exits 6 unless --force.
- 2026-11-17 backlog-v2: `claim --force` only from triaged (not ready) or in-progress (orphan reclaim); `unpark` returns to new (intake) or triaged, no prior-status field.
- 2026-11-17 backlog-v2: `approve`/`fast-track`/`unapprove` are all-or-nothing over several ids; a hidden `--yes` is accepted and ignored so v1 skills keep working until phase 2 lands.
- 2026-11-17 backlog-v2: migrate skips files with no frontmatter or foreign keys (reported, exit 0) and never invents summary/triage fields — validate lists the gaps per item afterwards.
- 2026-11-17 backlog-v2: `close --block` exits 2 pointing at `block`; `prune --older-than` takes Go durations or Nd, age from closed-at else mtime.
- 2026-11-17 backlog-v2 (framework phase 2, worker choices — recorded by supervisor): dispatch sender claims `--by dispatcher:<worker-name>` and the brief carries that handle so the worker's `deliver --by` passes the claimant check; supervisor/autonomous workers claim and deliver `--by <agent-name>`.
- 2026-11-17 backlog-v2: supervisor briefs add `--force` to claim only when the item is not ready and the user's mission is its greenlight.
- 2026-11-17 backlog-v2: worker report outcome is `delivered | blocked | escalate`; after `close --reject` the worker gets one retry, a second failure ends in `block`.
- 2026-11-17 backlog-v2: expedite = fast-track only (no priority bump; fast-track already pins to the top); `workstreams.md` frontmatter carries `change-types` / `never-auto-change-types` as the CLI reads them; `dispatch/control.md` stop rule = close validation items, release or block in-progress ones.
- 2026-11-17 backlog-v2 (CLI phase 3, worker choices — recorded by supervisor): session record gains a `verb` field (last backlog verb); `claim` writes the ledger when it knows a session, `deliver`/`close`/`block`/`release` update it; ledger failures warn, never fail the backlog verb.
- 2026-11-17 backlog-v2: `session prune` defaults to 7d; session/agent ids restricted to [A-Za-z0-9_-] (they form filenames); Now mode keys `r`/`j` = release/reject — mode action keys now take priority over the TUI's built-in refresh/move keys (quit, tab, enter, esc, m, digits stay reserved).
- 2026-11-17 backlog-v2: commit 45987ac on backlog-v2-sessions carries a CRLF flip of internal/cli/backlog.go, restored in c0d91a0; left unsquashed (history rewrite is ask-first).
- 2026-11-17 backlog-v2 (plugin phase 4a, worker choices — recorded by supervisor): one PostToolUse hook entry per verb × shell (Bash, PowerShell) so non-tracked anthill commands never start Node; role = worker when CLAUDE_CODE_CHILD_SESSION or the payload's agent_id is present; the hook script passes --agent and --handle (from --by) itself; the mod tool.call handler writes the same record via $.process.run; hook failures log to ~/.claude/anthill-session-hook.log and always exit 0.
- 2026-11-17 release 0.1.0: release.ps1 aborted after the push (PS 5.1 git-stderr quirk); push and tag were verified on origin, install + version check finished by hand — filed as a dev item.
- 2026-11-29 spec-task-loop: ANT-11 claim refused (status new; claim requires triaged even with --force). Proceeded without claim; did not triage (controller's call). Will set note at end.
