# Agenda

Updated: 2026-11-17 (backlog-v2 mission — build phases complete, release chain pending)

> The supervisor's survival file: user intent ONLY — goals, directives,
> priorities, constraints as stated by the user. No findings, no progress, no
> reasoning (recreate those from the task board, git log, and decision log).
> Update it whenever user intent changes, before acting on the change.

## Standing goals

- Develop **Anthill itself**, across its two repos: `anthill-fw/` (the
  portable framework — skills, templates, adoption docs; the artifacts other
  projects install) and `anthill-cli/` (the Go companion CLI — schema owner
  and bootstrap surface, distributed via `go install`, never bundled with the
  framework files). Plus `anthill-claude/`, the per-user Claude Code plugin
  (mods + hooks) that complements them.

## Current mission (2026-11-17) — backlog as the task model

Contract: `anthill-cli/docs/BACKLOG_V2_SPEC.md` (ACCEPTED, decisions in its
§10). The user wants work to flow through backlog items with accurate state,
a queryable schema (status · dispatch · disposition · reporter · priority),
all transitions through the CLI, and a dashboard correlating items with the
Claude Code sessions working them.

Remaining steps, all user-gated, in order:
1. Merge `anthill-cli` `backlog-v2` then `backlog-v2-sessions` into main
   (or merge the stacked branch once).
2. Merge `anthill-fw` `backlog-v2` into main.
3. Apply the two CLAUDE.md edits (fw: "Controllers own item state" bullet;
   cli: contracts bullet pointing at BACKLOG_V2_SPEC.md).
4. Release CLI 0.1.0, install it, `anthill backlog migrate` here.
5. Re-vendor the framework into the CLI (template ref bump), `anthill sync`
   here, re-derive `.anthill/backlog/bindings.md` and
   `.anthill/supervisor/brief-template.md` from the new templates, triage the
   two TUI items that `validate` flags.
6. Refresh the `anthill-claude` plugin (0.3.0) and run its two manual checks
   (sanitization toast; session record after a claim).

Backlog follow-up filed: `anthill-claude-in-session-now-pane-showing-active`
(the in-session pane, phase 4b).

## Directives

- 2026-08-14 — Posture stays **propose-only** — triage recommends, the user
  approves (v2: `approve` / `fast-track` are the user's verbs; `expedite`
  only on the user's invocation).
- 2026-07-20 — (carried over) CLI tech stack: `spf13/cobra` (+`pflag`),
  `charmbracelet/bubbletea` `bubbles` `lipgloss` for TUI, `modernc.org/sqlite`
  if an index is needed, `google/uuid`; MCP SDK available. Backlog/escalation
  source of truth stays the markdown files in `.anthill/`.
- 2026-08-14 — Committing to `main` is allowed in both repos; prefer
  branch-and-merge for bigger changes; merging allowed but ask first unless
  already instructed.
- 2026-11-17 — Investigator briefs ask for findings + rationale + evidence,
  never a "reasoning trail" (trips model safeguards).

## Constraints

- Two shared checkouts, no worktree isolation → team worker cap 2 (one live
  worker per repo), dispatch serial per repo / parallel across repos (see
  `.anthill/resources.md`). `anthill-claude/` is a third exclusive checkout
  not yet listed there.
- Tagging a release and bumping the CLI's embedded template ref are
  user-gated release acts.
- Backlog schema changes are a CLAUDE.md "stop and ask" invariant; v2 was
  approved by the user on 2026-11-17.
