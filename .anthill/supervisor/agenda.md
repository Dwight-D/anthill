# Agenda

Updated: 2026-08-14 (parent-install derivation session)

> The supervisor's survival file: user intent ONLY — goals, directives,
> priorities, constraints as stated by the user. No findings, no progress, no
> reasoning (recreate those from the task board, git log, and decision log).
> Update it whenever user intent changes, before acting on the change.

## Standing goals

- Develop **Anthill itself**, across its two repos: `anthill-fw/` (the
  portable framework — skills, templates, adoption docs; the artifacts other
  projects install) and `anthill-cli/` (the Go companion CLI — schema owner
  and bootstrap surface, distributed via `go install`, never bundled with the
  framework files).

## Directives

- 2026-08-14 — Installed the harness at this parent directory so framework
  and CLI can be worked on together (the two are often coupled). Two product
  workstreams: `framework` and `cli` (+ standard `bugs`/`dev`/`process`).
  This supersedes the installation that lived inside `anthill-cli/`.
  Posture stays **propose-only** — triage recommends, the user approves.
- 2026-07-20 — (carried over) Tech stack for the CLI: `spf13/cobra`
  (+`pflag`) for command structure, `charmbracelet/bubbletea` `bubbles`
  `lipgloss` for any interactive TUI, `modernc.org/sqlite` (pure-Go, no cgo)
  if an index/cache is needed, `google/uuid`. MCP SDK
  (`modelcontextprotocol/go-sdk`) available if a server surface is wanted.
  Backlog/escalation source of truth stays the markdown files in `.anthill/`.
- 2026-07-20 — (carried over) `docs/CLI_INTERFACE_SPEC.md` in `anthill-cli/`
  is the accepted v1 backlog/escalation contract; approval is a separate
  gated `approve` verb; the CLI owns both backlog AND escalation records.
  TUI deferred (planned, not v1).

## Constraints

- Two shared checkouts, no worktree isolation → team worker cap 2 (one live
  worker per repo), dispatch serial per repo / parallel across repos (see
  `.anthill/resources.md`).
- `anthill-fw/main` moving is a release event; bumping the CLI's embedded
  template ref is a release act — both user-gated.
