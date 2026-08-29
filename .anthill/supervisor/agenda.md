# Agenda

Updated: 2026-08-29 (TUI mission session)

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

- 2026-08-29 — The TUI mission (backlog + escalations modes, escalation
  close/remove verbs, bare `anthill` → TUI, `backlog close` flag fix) shipped
  as CLI v0.0.7 with the user's approval; no TUI work outstanding. Known
  deliberate gap: free-text escalation answering/raising is scriptable-verbs
  only (needs a text-input overlay) — future item if wanted. An "Agents"
  inspection mode was mentioned as a possible future mode, never scoped.
- 2026-08-14 — Committing to `main` is allowed in both repos; prefer
  branch-and-merge for bigger changes to keep the two repos organized and in
  sync. Merging is allowed too, but ask first unless already instructed.

## Constraints

- Two shared checkouts, no worktree isolation → team worker cap 2 (one live
  worker per repo), dispatch serial per repo / parallel across repos (see
  `.anthill/resources.md`).
- Tagging a release and bumping the CLI's embedded template ref are
  user-gated release acts.
