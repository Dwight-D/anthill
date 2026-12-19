# Agenda

Updated: 2026-12-03 (battlehounds loop feedback shipped: CLI 0.7.0, plugin 0.14.0)

> The supervisor's survival file: user intent ONLY â€” goals, directives,
> priorities, constraints as stated by the user. No findings, no progress, no
> reasoning (recreate those from the task board, git log, and decision log).
> Update it whenever user intent changes, before acting on the change.

## Standing goals

- Develop **Anthill itself**, across its three repos: `anthill-fw/` (the
  portable framework â€” skills, templates, adoption docs), `anthill-cli/` (the
  Go companion CLI â€” schema owner and bootstrap surface, `go install`), and
  `anthill-claude/` (the per-user Claude Code plugin: mods and hooks).

## Current theme (2026-12-19): one monorepo, plugin-installed skills

- Move all Anthill sub-components into one monorepo rooted at this
  directory (`E:\Dev\frameworks\anthill`).
- Install every skill through the Claude Code plugin; the CLI no longer
  pulls skills into a project. A per-project installation step remains:
  it creates the project's `.anthill/` init, binding files and the like.
- Decided 2026-12-19: the monorepo holds `anthill-fw`, `anthill-cli`,
  `anthill-claude` (factory stays its own repo); each repo's history is
  preserved; the remote is `Dwight-D/anthill` (fast-forward of its history
  if feasible; the cli and claude repos are archived with a pointer); this
  directory's harness state (`.anthill/` backlog, agenda; scratchpad
  ignored) is committed to the monorepo.
- Fallback (2026-12-19): skills must still be installable into a specific
  repo. Plugin project-scope install is unreliable when the plugin is
  already installed at user level, so the CLI keeps a fallback that
  installs the skills project-wide.
- Decided 2026-12-19: the plugin is renamed `anthill` (`/anthill:<skill>`);
  CLI and plugin share one version and one release; filelock and the
  supervisor launcher become CLI subcommands; workers may edit the
  CLAUDE.md files, `.claude/settings*.json`, CI config and the parent's
  skill copy within this mission (the user's `~/.claude/settings.json`
  stays theirs).
- Findings: `.anthill/supervisor/scratchpad/2026-12-19-monorepo-plugin-install.md`.
- Contract: `docs/specs/monorepo-plugin-install.md`; backlog items
  `ANT-61`..`ANT-70` are waves 0..9 in order.
- Now (2026-12-19): v0.16.0 released, old cli/claude repos archived. Left:
  wave 9 (`ANT-70`, consumer migration) after the user's checklist steps
  U3–U5 (spec B7: install CLI in WSL, swap the plugin in
  `~/.claude/settings.json`, then `anthill migrate` here) and U7 (spark /
  battlehounds locations, mode, push rights).

## Paused theme (2026-12-15): anthill-factory

- Build an automated software factory in `anthill-factory/` (Node.js +
  TypeScript). Slack is the primary interface: the bot acts only when
  pinged, reads that thread, and identifies tasks in it.
- A harness with a predetermined, feed-forward sequence of steps â€” never a
  free-running agent: classify by a simple taxonomy and file a task â†’ judge
  whether it is implementable autonomously as written â†’ implement and open
  a PR â†’ post the PR link in the originating thread. Every step has an
  abort escape hatch: the agent reports the problem, the harness runs its
  exit routine and posts the reason to Slack.
- Four endings: nothing to act on; task filed but not autonomously
  implementable; PR opened and linked; aborted by the agent.
- Start very simple, with simple self-contained changes to an existing
  system; ambition grows with sophistication.
- The factory has its own slim task model in markdown files (id, title,
  type, status, auto, project, source; Description / Acceptance / Evidence /
  Log). Slimming the Anthill backlog model toward the same core is deferred
  until the factory has run for a while; it is a schema change and needs
  the user's approval.
- Verification is the centre of interest: criteria before code, harness-run
  gates, red/green proof, an independent reviewer, a human on the PR.
- Contract and design: `anthill-factory/FACTORY_SPEC.md` (its own git repo,
  ignored by this one). Setup and commands: `anthill-factory/README.md`.
- Dogfooding target is spark (`Dwight-D/spark`), run from WSL
  (`~/code/anthill-factory`) because spark's tests only pass on Linux. The
  main target later is a project called "portal" (Slack channel reserved in
  `factory.yml`, project config not written yet).
- Planned steps, in the user's order of interest: alternatives (options or
  HTML mockups, UX is make-or-break), plan sign-off for non-routine work
  only, a change-summary companion document for reviewers (spec Â§10).

- Now (2026-12-16): the factory modifies itself. Onboard `anthill-factory`
  as a factory project (Slack channel `C0CSXFQ7BPG`), and run the factory
  under a start/stop script (no service installers, cron or OS setup â€” the
  user spins an instance up temporarily on whatever machine they are on)
  that detects a new version on the remote, lets running work finish,
  updates, and restarts. Contract: `anthill-factory/WATCH_SPEC.md`.
- Now (2026-12-16, active): per-task route decided by `judge` (plan
  fields), `sketch` step (agent picks the format; HTML/SVG rendered to
  pictures posted in the thread, pinging the requester), general-purpose
  `sign-off` step (anyone in the thread; go / option N / feedback →
  another round / no-go), results carried forward as task work-directory
  slots and attachments shaped like Anthill's, so the two models converge.
  Plus an opus `plan` step before implement (solution design carried to
  a sonnet implementer) and a reusable sign-off gate: plan sign-off for
  significant/non-obvious changes, separate sketch sign-off for UI.
  Contract: `anthill-factory/FACTORY_SPEC.md` §4.5. Built and tested
  locally; awaiting the user's go to push (a push updates running factory
  instances via watch), the Slack `files:write` scope + reinstall, WSL
  `sudo npx playwright install-deps chromium`, and a first live run.
- Still open from before, in the user's order: review the spark PR; first
  live Slack run; finish the blocked flaky-test task (`retry FAC-3`);
  onboard portal (`projects/portal.yml`); then the planned steps of spec
  Â§10. The repo remote is set up (`myrstack-ab/anthill-factory`).

## Earlier theme (2026-11-29): task loop in daily use

- Build work goes through the task loop: one backlog item per launch via
  the `delegate` skill, the item as the worker contract, stage files in
  the item's work directory. Contract:
  `anthill-claude/docs/specs/spec-task-loop.md`. The supervisor launches,
  verifies evidence and steers; it does not nudge stages.
- Sequencing several items through the loop is a later phase, out of scope
  for now.
- Agents stay lean and capable: tool-scoped agent types, cheap high-utility
  tools kept. The user's work is software engineering, fullstack and game
  development; docs are markdown, mermaid, artifacts, rarely from
  subagents. Keep it simple; optimise later.
- Agent coordination relies on the Claude Code harness: agents report to
  their parent, which propagates upward. Purpose-built CLI tooling comes
  later only if that proves insufficient. The CLI keeps its escalation
  commands, unused by the framework.
- Backlog items reflect actual status and never enforce an order of steps.
- Prefer PowerShell on Windows where possible; WSL is the user's unix
  environment.

## Directives on the task loop (2026-11-30)

- Feedback reports are taken at face value for problems, never for
  solutions: the fix is reasoned out independently.
- Where a run commits (current branch, work branch in the main checkout,
  or a worktree) is a placement the controller decides and prepares before
  launch; the checkout never changes branch unexpectedly.

## Immediate next steps

- User action: update the plugin to 0.14.0 (`/plugin marketplace update
  anthill-claude`, `/plugin update anthill-claude@anthill-claude`, restart).
- Battlehounds backlog fails `anthill backlog validate` (109 legacy
  violations: old items without a description or triaged fields) â€” cleanup
  awaits the user's call.
- Awaiting triage: `ANT-55` (plugin tests pin changelog entries to
  Unreleased).
- Next candidate: `ANT-40` (acceptance-line coverage) â€” user interested.
- Awaiting triage: `ANT-41` (which loop script version a session runs),
  `ANT-26` (release.ps1 CRLF), `ANT-6` (release-script push abort â€” hit
  again on CLI 0.4.0; the push succeeded, install finished by hand).

- User manual checks after this session: (a) plugin 0.4.0 â€” in a session
  here at â‰¥144 columns, mention `ANT-5` in a prompt â†’ chip; `/ant` â†’ pane;
  `/ant 5` â†’ detail; status line `anthill ANT Â· â€¦`; (b) plugin 0.3.0 checks
  still pending â€” sanitization toast on "reasoning trail", `claim` writes
  `.anthill/sessions/<session>.json`.
- User action: migrate the battlehounds installation
  (`anthill backlog migrate --key-prefix BH`, then `anthill sync`) or ask
  for it to be done.
- Deferred by decision (K3â€“K5): escalations on the key sequence, pane
  controller verbs, prompt-side context injection (`Â¤74` shorthand).
- Task-loop follow-ups wait for more dogfooding before refinement:
  `ANT-23` (spec sync), `ANT-24` (`verify=none` readiness, Acceptance
  verb), `ANT-25` (verify frontend-tester and sheets types),
  `ANT-16`/`ANT-17` (sync conflict detection, retired skills).
- User action: apply the session-default settings
  (`disableClaudeAiConnectors`, `skillOverrides`) and switch off the
  office/browser skills on the claude.ai side.
- Awaiting triage: `ANT-6` (release-script push abort), `ANT-1`/`ANT-2`
  (doctor), `ANT-8` (validation instructions).

## Directives

- 2026-11-17 â€” Merges, pushes, releases, and template-ref bumps are normal
  work whenever the user's instruction covers them (approved mission,
  release request); only force-push, history rewrite, and branch deletion
  stay ask-first (CLAUDE.md).
- 2026-08-14 â€” Posture stays **propose-only**: triage proposes, the user
  approves via `approve` / `fast-track` (or `expedite` on their invocation).
- 2026-07-20 â€” (carried over) CLI tech stack: `spf13/cobra` (+`pflag`),
  `charmbracelet/bubbletea` `bubbles` `lipgloss` for TUI, `modernc.org/sqlite`
  if an index is needed, `google/uuid`; MCP SDK available. Backlog/escalation
  source of truth stays the markdown files in `.anthill/`.
- 2026-11-17 â€” Investigator briefs ask for findings + rationale + evidence,
  never a "reasoning trail" (trips model safeguards).

## Constraints

- Three shared checkouts, no worktree isolation â†’ one live worker per
  checkout, two the comfortable load (`.anthill/resources.md`); dispatch
  serial per repo, parallel across repos.
- Backlog schema changes are a CLAUDE.md "stop and ask" invariant (v2
  approved 2026-11-17; contract `anthill-cli/docs/BACKLOG_V2_SPEC.md`).
