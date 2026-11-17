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

- Implement the in-session Now pane
  (`anthill-claude-in-session-now-pane-showing-active`), backlog v2 phase 4b.
- Decide an item key scheme before building the pane: a short, typeable,
  recognizable key (not a UUID) that the plugin and other tools can spot in
  chat text and act on (click → item detail); the CLI now owns item creation,
  so keys may be generated. Proposal + plugin UI mockup requested first.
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
