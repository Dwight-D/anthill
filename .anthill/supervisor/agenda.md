# Agenda

Updated: 2026-11-17 (backlog lifecycle / task-model mission)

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

## Current mission (2026-11-17) — backlog as the task model

Rework the backlog item concept so that work flows through it with accurate
state, and tie it into `dispatch` and `supervisor`. Design first (spec), then
implement. User intent, verbatim in spirit:

- **Lifecycle:** roughly `new → triaged → in-progress → validation → done`.
  Supervisor briefs instruct workers to move an item to in-progress on pickup
  and must reference the item. Not every supervisor delegation needs an item,
  but briefs should nudge toward one.
- **Richer schema / better items.** Each item carries at least: title,
  summary, full description, workstream, priority, disposition, status,
  dispatch (proposed | approved | fast-tracked — orthogonal to status; a
  fast-track sits at the top of the pile), and who filed it (user vs.
  supervisor vs. worker agent).
- **Disposition re-meaning:** how we expect to implement it —
  one-shot agentic from a proper description (simple, straightforward) ·
  needs a design session before hand-off · interactive/iterative
  back-and-forth session · open-ended reminder of a problem with no clear
  approach yet.
- **Queryability:** with ~50 items they all look the same. Must be able to
  query e.g. "agent-implementable, ordered by priority/value", "filed by me
  and fast-tracked", "what's in progress right now at a glance".
- **Route actions through the CLI** for strict typing and metadata updates.
- **Dashboard** (anthill TUI and/or a Claude plugin): items being worked on,
  the agent sessions working on them, ideally the session history for an
  item. A post-tool-use hook detecting `anthill` CLI commands in the
  dispatch flow can add plugin metadata to correlate sessions with items.
- Ultimate goal: more control and visibility over the backlog and how work
  moves through it.

## Directives

- 2026-08-14 — Installed the harness at this parent directory so framework
  and CLI can be worked on together (the two are often coupled). Two product
  workstreams: `framework` and `cli` (+ standard `bugs`/`dev`/`process`).
  Posture stays **propose-only** — triage recommends, the user approves.
- 2026-07-20 — (carried over) Tech stack for the CLI: `spf13/cobra`
  (+`pflag`), `charmbracelet/bubbletea` `bubbles` `lipgloss` for TUI,
  `modernc.org/sqlite` (pure-Go) if an index/cache is needed, `google/uuid`.
  MCP SDK (`modelcontextprotocol/go-sdk`) available if a server surface is
  wanted. Backlog/escalation source of truth stays the markdown files in
  `.anthill/`.
- 2026-07-20 — (carried over) `docs/CLI_INTERFACE_SPEC.md` in `anthill-cli/`
  is the accepted v1 backlog/escalation contract; approval is a separate
  gated `approve` verb; the CLI owns both backlog AND escalation records.
- 2026-08-14 — Committing to `main` is allowed in both repos; prefer
  branch-and-merge for bigger changes; merging allowed but ask first unless
  already instructed.

## Constraints

- Two shared checkouts, no worktree isolation → team worker cap 2 (one live
  worker per repo), dispatch serial per repo / parallel across repos (see
  `.anthill/resources.md`).
- Tagging a release and bumping the CLI's embedded template ref are
  user-gated release acts.
- Changing the backlog frontmatter schema or id scheme once items exist is a
  CLAUDE.md "stop and ask" invariant — the design must be approved by the
  user before any schema change lands.
