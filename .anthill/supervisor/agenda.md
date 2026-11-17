# Agenda

Updated: 2026-11-17 (backlog-v2 phase 4b: plugin Now pane + item keys)

> The supervisor's survival file: user intent ONLY — goals, directives,
> priorities, constraints as stated by the user. No findings, no progress, no
> reasoning (recreate those from the task board, git log, and decision log).
> Update it whenever user intent changes, before acting on the change.

## Standing goals

- Develop **Anthill itself**, across its three repos: `anthill-fw/` (the
  portable framework — skills, templates, adoption docs), `anthill-cli/` (the
  Go companion CLI — schema owner and bootstrap surface, `go install`), and
  `anthill-claude/` (the per-user Claude Code plugin: mods and hooks).

## Immediate next steps

- Mission (approved 2026-11-17): item keys `ANT-74` + in-session Now pane,
  in order: (1) CLI keys + migration
  (`backlog-item-keys-prefix-n-ids-ant-74-with-file`, spec
  `anthill-cli/docs/ITEM_KEYS_SPEC.md`), (2) framework wording
  (`framework-item-keys-ant-74-in-skills-templates`), re-vendor + sync +
  migrate this installation, (3) plugin pane + chips
  (`anthill-claude-in-session-now-pane-showing-active`). Release the CLI
  and plugin at the end of the mission.
- Still pending from the last session: user manual checks for plugin 0.3.0
  (sanitization toast on "reasoning trail"; `claim` writes
  `.anthill/sessions/<session>.json`); the release-script push abort and the
  two doctor items await triage.

## Directives

- 2026-11-17 — Merges, pushes, releases, and template-ref bumps are normal
  work whenever the user's instruction covers them (approved mission,
  release request); only force-push, history rewrite, and branch deletion
  stay ask-first (CLAUDE.md).
- 2026-08-14 — Posture stays **propose-only**: triage proposes, the user
  approves via `approve` / `fast-track` (or `expedite` on their invocation).
- 2026-07-20 — (carried over) CLI tech stack: `spf13/cobra` (+`pflag`),
  `charmbracelet/bubbletea` `bubbles` `lipgloss` for TUI, `modernc.org/sqlite`
  if an index is needed, `google/uuid`; MCP SDK available. Backlog/escalation
  source of truth stays the markdown files in `.anthill/`.
- 2026-11-17 — Investigator briefs ask for findings + rationale + evidence,
  never a "reasoning trail" (trips model safeguards).

## Constraints

- Three shared checkouts, no worktree isolation → one live worker per
  checkout, two the comfortable load (`.anthill/resources.md`); dispatch
  serial per repo, parallel across repos.
- Backlog schema changes are a CLAUDE.md "stop and ask" invariant (v2
  approved 2026-11-17; contract `anthill-cli/docs/BACKLOG_V2_SPEC.md`).
