# Changelog

Upstream release notes for the Anthill framework template. Each entry states
the change and the **consumer action** a downstream install takes to adopt it
(usually: re-copy named general-tier skills verbatim, or re-derive a named
binding — `anthill sync` automates the skill re-copy). Newest first.

## Unreleased

- **Supervisor context cost.** A supervisor pays its whole context on every turn; a measured ten-hour session took 507 turns to 534k tokens with no compaction, a fifth of them woken by idle notifications that restated a report already sent.
  - `autonomous` gains a **Reporting** section: one delivery per report (SendMessage, then the turn ends with `reported`), transitions only, a 12-line format, detail in a report file, direct delivery to the agent that consumes a result; and a co-tenancy rule for editing a shared file under `tools/filelock.sh`.
  - `supervisor` gains a **Turn budget** section (no relaying, no hand-driving of repeated procedures, no waiting turns, no raw logs, briefs that point at files, duplicate idle notifications ignored), territory-is-files guidance under Exclusive resources (split a shared file first, lock what remains), a worker-recycle signal (`recycle: yes`), and Session recycling that describes compaction within the session.
  - `tools/supervise.*` start the session with `--autocompact 200k` and `ANTHILL_SUPERVISOR=1`, which switches on the `anthill-claude` plugin's compact hooks. `.anthill/supervisor/compact-include` (optional, one path per line) names extra state files those hooks put back after a compaction.
  - `tools/filelock.sh` (new): self-serve claim / release / list of an edit lock on a shared file, locks under `.anthill/locks/`, which the script creates on the first claim with a `.gitignore` that keeps them out of git.
  - `brief-template.md` REPORTING carries `Report file`, `Standing rules` and `Deliver to` lines and refers to the contract's Reporting section; the supervisor bindings template gains **Standing worker rules** and **Repeated procedures** sections.
  - **Consumer action:** upgrade the CLI to the release carrying this template and run `anthill sync` (re-copies `autonomous`, `supervisor`, `brief-template.md`, `tools/supervise.*`, creates `tools/filelock.sh`); update the `anthill-claude` plugin to the release with the compact hooks; add the two new sections to `.anthill/supervisor/bindings.md`; move any project-local copy of these rules out of project files.

- **Acceptance lines carry owner tags (ANT-54).** A top-level `## Acceptance` item starting `[controller]` or `[user]` is not the task loop's to check; the run records it `pending` with that owner (statuses `passed`, `failed`, `pending`). `triage`, `expedite`, `delegate` (planning) and the backlog `README.md` and `bindings.md` state the tags and one observable outcome per item. `delegate` reads the per-line record on `delivered`: it performs `[controller]` lines, hands `[user]` lines to the user, scrutinises `untagged pending lines: …` in the evidence tail `acceptance N passed, M pending (controller: a, user: b), untagged pending lines: x, y`, and closes only when every pending line is settled. Requires the `anthill-claude` plugin release carrying per-line acceptance records. Consumer action: re-copy `delegate`, `triage` and `expedite` (`anthill sync`); take the acceptance wording from the template's `.anthill/backlog/README.md` and `bindings.md`.
- **The item carries its plan.** An item's frontmatter holds the plan fields `research` (`none`, `needed` or a path), `spec` (`brief`, `full` or a path) and `test` (a list of test modes), with a `## Plan` body section; backlog schema 5. `delegate` sets the plan fields the session can decide (`anthill backlog plan`, `attach`), runs `anthill backlog work <KEY> --start --json`, passes its JSON as the `state` launch argument, and documents presets as shorthand for `until` and gates, `{ key }` alone as a complete launch, resuming without clearing slots, `plan.decidedByRun`, research review for lead-decided research, and re-planning (`plan --force` / `--clear`). `triage` sets the plan fields evident from the item's text alone. The backlog `README.md` describes the plan fields, the `## Plan` section, the `plan` verb and `anthill backlog list --review`; the task-loop bindings template states which headings and `Path-bound:` lines the CLI reads; the `workstreams.md` template stamps `schema: 5`.
  - **Consumer action:** upgrade the CLI to the release carrying schema 5, run `anthill backlog migrate`, run `anthill sync` (re-copies `delegate` and `triage`), and update the `anthill-claude` plugin to the release that takes the `state` launch argument.
- **The CLI records the reporter.** `submit`, the backlog `README.md` and both bindings templates no longer pass `--reporter` on `anthill backlog new`: a subagent's filing is `worker`, a session that ran `anthill session role supervisor` is `supervisor`, any other session is `user`. `supervisor` marks its session on invocation. `dispatch` and `delegate` pass `--reporter worker` when the controller files a follow-up a worker reported. The backlog bindings list `anthill backlog reporter` and `anthill session role`. Requires an `anthill` CLI with `ANTHILL_TIER` reporter resolution and, for the tier, the `anthill-claude` plugin with the reporter hook (without the plugin a filing from an agent session records `worker`). Consumer action: re-copy `submit`, `supervisor`, `dispatch` and `delegate` (`anthill sync`); drop `--reporter` from the intake command in the installed `.anthill/backlog/README.md`, `.anthill/backlog/bindings.md` and `.anthill/supervisor/bindings.md`, and take the `reporter` schema row and the two new command lines from the bindings template.
- **Submissions carry a description of what was observed.** The intake ask is a title, a value and a description — what the submitter was doing, what happened (exact command, error text or output), what they expected, and where — written for a reader who never saw the session. `submit` states the ask, the test an item must pass, and files the description on stdin (`--description-file -`); the backlog `README.md`, both bindings templates, `CLAUDE.template.md`, `INSTALLATION.md` and `README.md` state the same ask. `triage` keeps the submitter's observation intact and marks an item it cannot explain from citable sources `open` instead of guessing. `delegate` writes a description for each run follow-up from the run's files; `dispatch-receive` workers report follow-ups with what they observed; `expedite` passes a description on `new`. Requires an `anthill` CLI that refuses an agent's `backlog new` without a description and reads `--description-file -`. Consumer action: re-copy `submit`, `triage`, `delegate`, `dispatch-receive` and `expedite` (`anthill sync`); replace the "title + value is the whole ask" wording in the installed `CLAUDE.md`, `.anthill/backlog/README.md`, `.anthill/backlog/bindings.md` (the `new` command line and the body-sections paragraph) and `.anthill/supervisor/bindings.md` (Backlog intake) with the template's.
- **Task-loop guidance from the first trial.** `delegate` states the bindings precondition (pointing at the INSTALLATION derivation step), re-entry (`work --clear <slot>` + `instructions.md` + relaunch), filing `followups`, the escalate-gate authority split, spec/research presets running beside a build run, placement choice and preparation, and headings-first spec reading. The bindings template gains per-recipe `Arguments`, `Preflight` and `Output` and a branch section of commit conventions plus an optional default placement. `INSTALLATION.md` gains the bindings derivation detail and a smoke run of each recipe. The backlog README notes that item files keep their creation slug and that CLI moves are committed with `git add -A .anthill/backlog`. Consumer action: re-copy `delegate` (`anthill sync`); add `Preflight`/`Output` to each recipe in `.anthill/task-loop/bindings.md` and smoke-run each recipe.
- **Task-loop worktree placement.** `delegate` gains a Placement section (`current`, `branch`, `worktree` `{ name, path }`, how the controller prepares each, the worktree default `<ROOT>/.anthill/worktrees/<name>`), a per-placement wrap-up after `close --done` (merge, re-run gate and recipe on the merged result when `main` is not an ancestor, `git worktree remove` without `--force` unless inspected) and two Never rules. The bindings template gains an optional `Path-bound:` line on the build gate, test compile gate and each recipe; a marked gate or recipe blocks worktree placement at plan. The template `.gitignore` ignores `.anthill/worktrees/`. Consumer action: re-copy `delegate` (`anthill sync`); add `.anthill/worktrees/` inside the installed `.gitignore`'s anthill scaffold block by hand; mark path-bound gates and recipes with `Path-bound:` in `.anthill/task-loop/bindings.md`.
- **Task-loop delivery is a controller command.** `delegate` runs the deliver stage and `anthill backlog deliver` commands the run returns in `controllerCommands` before verifying evidence and closing; the run's agents write `evidence.md` and never deliver. Consumer action: re-copy `delegate` (`anthill sync`).
- **Supervisor picks lean agent types.** A new "Agent types" section maps
  each brief `ROLE` to an `anthill-claude` worker type (`coder`, `thinker`,
  `researcher`; discovery through `explore`), with `general-purpose` as the
  fallback for briefs that need a tool no lean type has. Lean workers do not
  spawn subagents or invoke skills, so the supervisor runs discovery before
  the brief.
  - **Consumer action:** re-copy `.claude/skills/supervisor/SKILL.md`
    verbatim (`anthill sync`); install `anthill-claude` 0.10.0 or newer for
    the worker types.

- **Delegate skill documents `models` and `efforts`.** A new "Choosing
  models" section lists each task-loop role's default model and shows how the
  `models` / `efforts` launch arguments override a role for one run, with three
  examples; the controller sets them only on the user's instruction or a
  standing agenda preference.
  - **Consumer action:** re-copy `.claude/skills/delegate/SKILL.md` verbatim
    (or run `anthill sync`).
- **Coordination through the harness; wake-up, dispatch-loop and escalate
  removed.** Agents coordinate through the Claude Code harness itself (task
  state, messages, a subagent's final report). The `wake-up` skill and its
  control flags (`.anthill/dispatch/control.md`, `.anthill/supervisor/control.md`),
  the `dispatch-loop` skill and its progress ledger
  (`.anthill/dispatch/ledger.md`), and the `escalate` skill are gone. A
  question beyond an agent's authority now travels in its report to its
  parent agent (a dispatch worker returns `outcome: escalate` with the
  question, options and recommendation inline); the parent decides within its
  authority or reports it upward; the top-level session asks the user; a
  waiting item is blocked with the question as reason. `.anthill/escalations/`
  stays as the home of the CLI's `anthill escalation` records, which no
  framework skill uses. The installation's escalation canary check is gone.
  Changed: `dispatch`, `dispatch-receive`, `delegate`, `rehydrate`, `submit`,
  `sync`, `supervisor` skills (the supervisor's first "Agenda" section is
  dropped; its recycling paragraph moves to "Session recycling"),
  `.anthill/README.md`, `.anthill/framework.md`, `.anthill/dispatch/README.md`,
  `.anthill/escalations/README.md`, `backlog/bindings.md`,
  `supervisor/brief-template.md`, the docs, the launchers.
  - **Consumer action:** run `anthill sync`, then delete
    `.claude/skills/wake-up/`, `.claude/skills/dispatch-loop/`,
    `.claude/skills/escalate/`, `.anthill/dispatch/control.md` and
    `.anthill/dispatch/ledger.md` (and `.anthill/supervisor/control.md` if
    present) when sync leaves them.

- **Supervisor task tracking, scratchpad, agenda.** The `supervisor` skill
  gains a "Task Tracking" section: substantial work (domain/logic changes,
  added or removed features, significant non-functional changes) is tracked
  in the anthill backlog; the harness task board orchestrates within a
  session only. "Investigations & scratchpad" preserves every investigation
  to `.anthill/supervisor/scratchpad/` and moves settled decisions into
  project documentation outside `.anthill/`. A second "Agenda" section
  scopes `agenda.md` to cross-task user intent. On invocation, missing
  bindings → instruct the user to onboard; the wake-up step is not part of
  invocation. Workers use the `explore` skill for code discovery; a
  straightforward bug found while steering is fixed.
  - **Consumer action:** run `anthill sync` (re-copies `supervisor`).

- **Task loop.** Backlog build work is carried by the task loop — the
  `anthill-claude:task-loop` workflow, launched through the new `delegate`
  skill — in which each step runs as a fresh single-role agent (explorer,
  implementer, test-writer, test-runner) over a per-item work directory
  `.anthill/backlog/work/<KEY>/`. Evidence is by role: the implementer's is
  the build gate and an API summary; test evidence comes only from the
  runner. Items gain an optional `stage` field; the CLI gains
  `backlog stage`, `backlog attach` and `backlog work`; the backlog schema is
  4. `anthill backlog claim` succeeds from any status and takes no `--force`.
  The `supervisor` skill's delegation gate requires a `ROLE` line on every
  Agent brief and rejects role-mixing briefs; spawning rules 4 and 5 route
  item build work to `delegate`. New files: `.claude/skills/delegate/`,
  `.anthill/task-loop/bindings.md`. Changed: `supervisor` and `dispatch`
  skills, `supervisor/brief-template.md` (ROLE section),
  `supervisor/bindings.md` (evidence by role), `backlog/bindings.md`
  (`stage`, `attach`, `work`, work directory), `backlog/workstreams.md`
  (`schema: 4`). Requires `anthill` CLI with backlog schema 4 and the
  `anthill-claude` plugin 0.8.0 or later.
  - **Consumer action:** upgrade the CLI, run `anthill backlog migrate`
    (stamps `schema: 4`; do not run an older CLI's `migrate` on a migrated
    tree — it would re-stamp `schema: 3`), run `anthill sync` (re-copies the
    skills, creates `.anthill/task-loop/bindings.md` if absent), install or
    update the `anthill-claude` plugin, derive
    `.anthill/task-loop/bindings.md` with the user, add a `ROLE` section to
    your brief template and re-derive the evidence block of
    `.anthill/supervisor/bindings.md`.

- **Item keys.** A backlog item is referred to by its **key** `PREFIX-N`
  (`ANT-74`): a 2–5-letter installation prefix (`key-prefix` in the
  `workstreams.md` frontmatter, seeded by `anthill init`) and a number the
  CLI allocates sequentially and never reuses. Item files are
  `NNNN-<slug>.md` (the slug is cosmetic); every verb accepts the key, the
  bare number, or the item's `former-id`. Previously the id was the kebab
  slug of the title and the filename `<slug>.md`. Every skill, template,
  and adoption doc now shows keys where it shows an item id; `submit`
  reports the created key; the brief template's ITEM section, the dispatch
  ledger column, and escalation `item:` fields carry keys; `bindings.md`
  carries the *Key scheme* and *Referring to items* sections; the
  `workstreams.md` template is `schema: 3` with a `key-prefix` line.
  Requires `anthill` CLI with backlog schema 3.
  - **Consumer action:** upgrade the CLI, then
    `anthill backlog migrate --key-prefix XXX` (your 2–5-letter prefix;
    it renames item files, writes each item's `former-id`, and rewrites
    item references in session and escalation records), then
    `anthill sync` to re-copy the general-tier skills.

- **Supervisor reporting and agenda hygiene.** User communication is brief
  executive summaries leading with actions needed, always pointing at the
  concrete artefact (investigation report, spec) and, for a decision, at
  where the full context lives. The agenda is kept clean: older directives
  go when a new goal arrives; it is a summary of current goals and next
  steps, not a log. Worker recycle threshold is 200k tokens.
  - **Consumer action:** re-copy `.claude/skills/supervisor/` verbatim
    (`anthill sync`).

- **Backlog v2: typed lifecycle, user dispatch gate, claim → deliver →
  close.** The skills and templates follow the `anthill` CLI's backlog v2
  contract (`anthill-cli` `docs/BACKLOG_V2_SPEC.md`; CLI 0.1.0 or later).
  What changes for a consumer:
  - **Status** is `new · triaged · in-progress · validation · done · blocked
    · parked · discarded`, moved only by CLI verbs (`triage`, `claim`,
    `deliver`, `close --done|--reject|--discard|--remove`, `block` /
    `unblock`, `release`, `park` / `unpark`). `status: idea` and
    `status: approved` are gone; `set status=…` is refused.
  - **Approval** is a separate field, `dispatch: proposed | approved |
    fast-tracked`, moved only by the user-gated `approve`, `fast-track`,
    `unapprove`. `expedite` fast-tracks instead of writing `approved` plus an
    `expedited` note token; `dispatch expedited` becomes
    `dispatch fast-tracked` (`list --dispatch fast-tracked --ready`).
  - **Disposition** is `auto | design | interactive | open` (how the item is
    expected to be implemented), replacing `AUTO | REVIEW | DISCARD`.
    **Ready** = triaged + approved/fast-tracked + `disposition: auto` + a real
    `verify`. `value-verdict` is dropped; triage's reasoning and value verdict
    live in the body's `## Triage` section. `note: needs-spec` becomes
    `disposition: design`.
  - **New fields:** `summary`, `reporter` (`user | supervisor | worker`;
    `submit` passes `--reporter` per tier), `priority: low`, and CLI stamps
    `created-at`, `triaged-at`, `claimed-at`, `claimed-by`, `session`,
    `delivered-at`, `closed-at`.
  - **Body sections:** `## Description` (the cold-worker brief),
    `## Acceptance`, `## Triage` written by triage; `## Evidence` and `## Log`
    appended by the CLI.
  - **Archive:** closed items are no longer deleted — finished items move to
    `done/` (kept permanently), discarded ones to `discarded/` (purged only by
    `anthill backlog prune`); `close --remove` still deletes.
  - **Item-state invariant:** previously the dispatch sender wrote all queue
    state and workers never touched it. Now controllers (`dispatch`,
    `dispatch-loop`, `supervisor`, the user) own `close`, `approve`, and
    `release`; a worker may only advance the item it holds — `claim` on
    pickup when its brief hands it an id, `deliver` (claimant-only, with
    `--by <claim handle>`), `block`. Dispatch workers report
    `outcome: delivered` instead of `outcome: done`; the sender verifies the
    delivered `## Evidence` against `## Acceptance` + `verify`, then
    `close --done` or `close --reject`.
  - **Supervisor:** the brief template gains an `ITEM` section (backlog id,
    or `none` + reason); workers claim on pickup and deliver on finish; the
    supervisor closes after verifying; board rows and `rehydrate` snapshots
    carry the item id; a cold successor rebuilds from `list --active`.
  - **`workstreams.md` frontmatter** gains `schema: 2`, `change-types`, and
    `never-auto-change-types` (the CLI refuses `disposition: auto` for the
    latter).
  - **Consumer action:** (1) upgrade the `anthill` CLI to the backlog v2
    release; (2) run `anthill backlog migrate` (try `--dry-run` first) — it
    rewrites every item in place and stamps `schema: 2` into `workstreams.md`;
    (3) run `anthill sync` to re-copy the skills; (4) re-derive
    `.anthill/backlog/bindings.md` and `.anthill/supervisor/brief-template.md`
    from the new templates (`sync` never touches `.anthill/`), and carry over
    the template changes to `backlog/workstreams.md` (frontmatter keys,
    never-auto wording), `backlog/README.md`, `backlog/CHANGELOG.md` header,
    `supervisor/bindings.md` (evidence + intake), `dispatch/ledger.md`,
    `dispatch/control.md`, and `escalations/README.md`; (5) restate the
    item-state invariant in your `CLAUDE.md` if it carries the sender-owns-
    queue-state rule (see `CLAUDE.template.md`); (6) `anthill backlog
    validate` clean.

- **Supervisor investigation briefs ask for findings and rationale, never a
  "reasoning trail".** That wording trips the model's safeguards
  (`reasoning_extraction`) and kills the investigator at launch on every
  model; the scratchpad section now words the ask as findings + rationale +
  evidence and says why.
  - **Consumer action:** re-copy `.claude/skills/supervisor/` verbatim
    (`anthill sync`).

- **Delegation gate judges relatedness by shared information.** Work
  belongs on one worker when it reads or changes largely the same
  artifacts, forms one judgment over a shared set of items, or chains
  output to input — whether or not it touches code. Tasks are counted by
  result, not by step, so a survey → classify → rank → report brief is one
  task. A missing `BATCH REASON` no longer rejects a brief whose parts
  visibly share information; the gate rejects only work drawing on
  unrelated information. The rejection message now carries a worked
  `BATCH REASON` example, and the `supervisor` skill and brief template
  state the required format (always present, `none` for one task, written
  on the first send).
  - **Consumer action:** re-copy `.claude/skills/supervisor/` and
    `.anthill/supervisor/brief-template.md` verbatim (`anthill sync` covers
    both).

- **Supervisor delegation rules; user-initiated rehydrate; 150k recycle
  threshold.** The `supervisor` skill's "Spawning" section gains two rules:
  split a change across workers by role (implementation, test authoring,
  test running, with the implementer reporting the API the tests need), and
  have a subagent write distilled context for a large task before briefing
  workers. Workers are recycled past 150k tokens (previously an unquantified
  "heavy window"). Recycling the supervisor session is the user's call: the
  user runs `rehydrate` when context fills up, and the `rehydrate` skill's
  description no longer offers context degradation as a trigger for the
  agent to load it.
  - **Consumer action:** re-copy `.claude/skills/supervisor/` and
    `.claude/skills/rehydrate/` verbatim (`anthill sync` covers both). An
    install whose `.anthill/supervisor/bindings.md` states its own delegation
    rules or recycle threshold removes the ones the skill now carries.

- **Add the supervisor delegation gate: one worker, one task, enforced by a
  hook.** The `supervisor` skill's frontmatter registers a `PreToolUse`
  prompt hook on `Agent` and `SendMessage` for the rest of the session. A
  small model reads each worker brief and each message to a worker and
  rejects one that hands a worker unrelated tasks, several tasks without a
  `BATCH REASON` that holds, or a new task sent to a running worker without
  one; the rejection returns to the supervisor as the tool error
  (`continueOnBlock`). Tasks count as related only when they change the same
  code or one cannot be verified without the other. The one-task rule moves
  from "Worker lifecycle" into "Spawning", and the brief template's `GOAL`
  names one task and gains a `BATCH REASON` section. Prose alone did not
  hold: supervisors batched unrelated tasks onto one worker.
  - **Consumer action:** re-copy `.claude/skills/supervisor/` and
    `.anthill/supervisor/brief-template.md` verbatim (`anthill sync` covers
    both). Requires a Claude Code version with skill-frontmatter hooks and
    prompt hooks; under the managed setting `strictPluginOnlyCustomization`
    the gate does not run.

- **Add the `rehydrate` skill (twelfth general-tier skill): supervisor
  sessions survive recycling.** The harness task board is session-scoped — it
  outlives workers but dies with the session, so "rehydrate from the task
  board" was impossible across a session boundary. `rehydrate` closes the
  gap: land workers, snapshot the board (position only) plus any in-flight
  plans to `.anthill/supervisor/board.md`, commit, end. The `supervisor`
  skill checks for that snapshot on invocation, re-creates the live board
  from it, and deletes the file — the board is the single source of truth
  during a session; the file exists only between sessions, so state never
  lives in two places. Recycling a supervisor is now as routine as recycling
  a worker: `/rehydrate`, new session, `/supervisor`. The supervisor skill's
  durable-state and agenda prose now states the board's session scope and
  the snapshot-based successor chain.
  - **Consumer action:** re-copy `.claude/skills/rehydrate/` (new directory)
    and `.claude/skills/supervisor/` verbatim (`anthill sync` covers both).
    No `.anthill/` config change; `board.md` is a runtime artifact seeded by
    the skill.

- **Rewrite the controller skills for concision; encode the yield-by-cause
  rule and worker-liveness safety.** `wake-up`, `supervisor`, and
  `dispatch-loop` are rewritten ~40% shorter in plain language, one home per
  concept (the progress ledger is now explained only in `dispatch-loop`).
  Substantive changes riding along: yield discipline is stated by cause —
  yield when out of work, never merely to report; acknowledgements and status
  land in durable files (#6). A missing or ambiguous completion signal is
  never evidence of worker death, and destructive recovery (resetting paths)
  from a suspected orphan is forbidden — escalate instead (#7, mitigation
  half). A missing control flag reads as `run` (#4, skill-side). The
  `autonomous` skill defers branch discipline to project config
  (`.anthill/resources.md` / `autonomy.md`) instead of mandating a feature
  branch. The brief template's REPORTING section now requires a
  spawner-injected resolved reply handle and durable-state-before-signal
  (#5, template half). Dropped as not worth their weight: message
  timestamp-prefixing, the push-notification rule, and the
  sequencing-dispute/reassignment micro-rules (folded into one steering
  bullet).
  - **Consumer action:** re-copy `wake-up`, `supervisor`, `dispatch-loop`,
    and `autonomous` verbatim, plus the framework-invariant
    `supervisor/brief-template.md` and `dispatch/README.md` (`anthill sync`
    covers all of these). Optionally state a branch discipline in
    `.anthill/resources.md` / `autonomy.md`.

- **Add the `sync` skill (eleventh general-tier skill).** A discoverable
  general-tier skill wrapping `anthill sync`: advance an install's `.claude/skills/`
  to the CLI's embedded template ref and reconcile any conflict. Because
  general-tier skills carry no adaptation regions (all per-project config lives in
  `.anthill/`), a sync conflict is an illegal local edit to a skill; the skill
  encodes reverting it to upstream, rescuing any trapped project config into its
  `.anthill/` home (e.g. a legacy proceed-list into `.anthill/autonomy.md`) before
  overwriting. General-tier skill count is now eleven.
  - **Consumer action:** re-copy `.claude/skills/sync/` verbatim (new directory;
    `anthill sync` copies it automatically). No `.anthill/` change required.

- **Extract autonomy config to `.anthill/autonomy.md`; the `autonomous` skill
  is now byte-identical across installs.** The proceed-list and decisions-log
  path — previously in-place adaptation regions inside the skill — move to a new
  specific-tier config file the skill loads at invocation. This removes the last
  general-tier skill that mandated local editing, eliminating the "two sanctioned
  adaptations" special case: `doctor` now checks every skill uniformly (no
  exempted regions) and `sync` is a plain verbatim re-copy (no per-skill merge,
  no adaptation-conflict class).
  - **Consumer action:** re-copy `.claude/skills/autonomous/` verbatim
    (`anthill sync`), then derive `.anthill/autonomy.md` — move your existing
    proceed-list out of the old skill copy into it (Step 3, question 7 in
    `INSTALLATION.md`). Your decisions-log path defaults to `.anthill/decisions.md`.

- **Add the `submit` skill (tenth general-tier skill).** Frictionless backlog
  intake as a discoverable, always-available skill (title + value; triage
  decides the rest). It points at the intake command in
  `.anthill/backlog/bindings.md` — no new config, no schema change. General-tier
  skill count is now ten (`supervisor`, `autonomous`, `triage`, `submit`,
  `dispatch`, `dispatch-loop`, `dispatch-receive`, `expedite`, `escalate`,
  `wake-up`).
  - **Consumer action:** re-copy `.claude/skills/submit/` verbatim (new
    directory; `anthill sync` copies it automatically). No `.anthill/` change
    required.
