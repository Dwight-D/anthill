# Anthill (plugin + CLI + framework) — agent instructions

This repository (`github.com/Dwight-D/anthill`, one git repo) is the working
root for developing **Anthill itself**. It holds three components and the
Anthill installation that coordinates work on them:

- `anthill-claude/` — the **plugin** `anthill`: every skill (canonical
  source), agent types, the `task-loop` workflow, hooks.
- `anthill-cli/` — the **CLI** `anthill` (Go, the schema owner and per-project
  installer).
- `anthill-fw/` — the **framework**: adoption docs, the CLI contract
  (`CLI_SPEC.md`), the per-project template (`template/`).
- the **harness**: `.anthill/`, `.claude/skills/release/`, `tools/`, this file.
  It runs the installed plugin (`/anthill:<skill>`), so `.claude/skills/`
  holds only the project skill `release`.

One version covers the CLI and the plugin. The Go module sits at the root
(`go.mod`); Go commands always name their targets (`. ./anthill-cli/...`),
never `./...`. Each component has its own CLAUDE.md with component rules.

## Safety invariants (ask first / never)

The small always-on set that binds in EVERY mode, including autonomous and
supervised work. Ask rules interrupt even under bypass permissions.

- **Destructive git actions** — force-push, history rewrite,
  deleting a branch: stop and ask, with a recommendation. Merging, pushing,
  publishing a release / pushing a tag (one tag `vX.Y.Z` publishes CLI and
  plugin, via the `release` skill) are normal work whenever the user's
  instruction covers them (a mission that ends in a release, "approved to upgrade", a merge
  request) — no per-step confirmation. Committing to `main` is allowed;
  prefer branch-and-merge for bigger changes to keep the repos organized.
- **Harness durable state** — do not delete or overwrite `.anthill/` runtime
  state (backlog items, escalation records, `agenda.md`, the changelogs/LOG)
  except through the normal close/apply flows. Bulk removal → ask.
- **Config-file ownership (user edits only)** — the CLAUDE.md files,
  `.claude/settings*.json` and any permission surface, CI config. Skills:
  the canonical texts are `anthill-claude/skills/`; editing them is framework
  maintenance and normal work. This repository runs the installed plugin and
  keeps no skill copies of its own; a project copy of a plugin skill is
  immutable and refreshed only by `anthill skills install`.
  `.anthill/autonomy.md` is specific-tier config — editing it is fine.
- **Schema irreversibles** — changing the backlog/escalation frontmatter
  schema or the id scheme once items exist: stop and ask.

## Modes are entered via skills, never ambient

Interactive, one-request-at-a-time behavior is the baseline. Elevated modes —
autonomy (`autonomous`), supervision (`supervisor`), dispatching
(`dispatch` / `dispatch-loop`) — are opt-in contracts entered ONLY by invoking
the skill. Never assume autonomy or spawn a team uninvited. A skill cannot
self-escalate permissions; elevation is a launcher concern
(`tools/supervise.*`).

## Improvement flagging is always-on

Whenever you hit friction — a missing tool, a rough process, a recurring
papercut — file it to the backlog immediately (`anthill backlog new`). The
ask is a **title**, a **value**, and a **description** of what you observed —
what you were doing, what happened (exact command and output), what you
expected, where — that a reader who never saw your session can act on;
triage decides the rest. Flagging is always-on in every mode; *implementing* is opt-in via `triage`/`dispatch`.
Friction with the framework's own mechanisms is a `framework` item — fixed at
the source in `anthill-claude/skills/` or `anthill-fw/`, never by patching a
project skill copy.

## Backlog scope

Work intake lives in `.anthill/backlog/`. Framework artifacts (skills in
`anthill-claude/skills/`, plugin agents/hooks/workflow, templates and adoption
docs in `anthill-fw/`) route to `framework`; CLI features/commands/schema
(`anthill-cli/`, `assets.go`) to `cli`; dev tooling (build, test, CI, lint,
release script) to `dev`; defects to `bugs`; docs and this installation's own
harness config to `process`. Items spanning components are split at triage. If
it fits nowhere, triage rejects it with a reason.
