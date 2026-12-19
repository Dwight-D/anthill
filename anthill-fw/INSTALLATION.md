# Installing Anthill in a project

How to adopt the Anthill agent-harness framework in a new project. Written for
a **capable agent performing the installation with the user present** —
several steps derive project-specific configuration that only the user can
decide (budget ~15 minutes of decisions and some time to get familiar with the ideas).

## What you are installing

Anthill harnesses agents around a long-lived project: work intake and routing
(backlog + workstreams), triage, autonomous dispatching, multi-agent
orchestration (supervisor → workers), and decisions reported upward through
the agent tree to the user. It is transported as **structured human language**:
general-tier skills shipped in the Claude Code plugin `anthill`, plus a
`.anthill/` configuration directory you *derive* from the target environment.
**Never port another project's bindings — derive your own;** the worked
examples in the template's config files teach the shape of an adaptation, not
its content.

> **Agent entrypoint.** If you arrived here from a link or from
> `anthill bootstrap`, [`BOOTSTRAP.md`](../BOOTSTRAP.md) is the one-page start:
> it installs the CLI and plugin, runs `anthill init`, and routes you into the
> derivation steps below.

> **Mechanical vs. judgment.** Steps 1–2 and the *empty skeleton* of Step 3 are
> **mechanical**: `anthill init` writes the skeleton deterministically (see
> [`CLI_SPEC.md`](CLI_SPEC.md)). Steps 3–6 are **judgment** — decisions only
> the user can make. If `anthill init` already ran, skip to Step 3 and derive.

## Prerequisites

- Claude Code (it loads skills on invocation, spawns subagents that inherit the
  parent session's permission mode, and supports background/named agents with
  messaging, which the supervisor tier needs).
- Go 1.26+, to install the `anthill` CLI.
- A git repository for the project.
- The user, for the derivation session.

## Source of truth

The Anthill repository (`github.com/Dwight-D/anthill`) is the framework's
upstream source of truth:

1. **The skills in `anthill-claude/skills/`** — the live, canonical texts and
   the reasoning behind them, shipped in the plugin `anthill`.
2. **The template in `anthill-fw/template/`** — the shape of every artifact you
   derive (`dot-anthill` becomes `.anthill/`), with worked examples marked as
   illustrative.
3. **This guide and the root [`README.md`](../README.md)** — the model and the
   procedure.

Where a template's embedded sample and a live skill disagree, the live skill
wins (samples are illustrative snapshots).

## Step 1 — Read the framework

Read the root [`README.md`](../README.md) for the model, then skim each skill in
`anthill-claude/skills/`. You need the whole model before deriving config,
because the pieces share concepts (evidence-based done, exclusive resources,
never-auto types, the controllers-own-item-state rule, questions reported
upward to the parent agent).

## Step 2 — Install the CLI, the plugin and the project template

> **Mechanical.** Verify with `anthill doctor` afterwards and move to Step 3.

1. **CLI:** `go install github.com/Dwight-D/anthill/anthill-cli/cmd/anthill@latest`;
   `anthill version` prints the version. The CLI is the schema owner for the
   backlog lifecycle.
2. **Plugin**, inside Claude Code:
   ```
   /plugin marketplace add Dwight-D/anthill
   /plugin install anthill@anthill
   ```
   The plugin is required: it carries the skills (invoked `/anthill:<skill>`),
   the agent types, the `task-loop` workflow and the session hooks. To share it
   with every collaborator, declare it in the project's `.claude/settings.json`
   (`extraKnownMarketplaces` + `enabledPlugins`) — a user-owned config file,
   edited by the user.
3. **Template:** from the project root, `anthill init` (`--dry-run` previews;
   `--key-prefix XXX` and `--workstream W` seed the item-key prefix and
   workstream directories). It writes the `.anthill/` placeholder tree, the
   `.gitignore` block and `CLAUDE.template.md`, and stamps
   `.anthill/framework.md`. Running it again on an existing installation takes
   template updates and never touches derived files. By hand: copy
   `anthill-fw/template/` into the project, mapping `dot-` names to dotfiles.

The plugin ships these skills:

| Skill | Role |
|---|---|
| `supervisor` | Orchestration tier contract (opt-in, never ambient) |
| `autonomous` | The autonomy contract worker briefs invoke on line one |
| `triage` | Dedup → route to workstream → classify per profile; proposes, never implements |
| `submit` | Backlog intake (title, value, and a description of what was observed); any mode, never triages or approves |
| `dispatch` | Sender/handoff: claim → brief → spawn worker → verify delivered evidence → close |
| `dispatch-receive` | Worker contract (agent-only; first line of dispatch worker briefs) |
| `expedite` | User-invoked triage + fast-track lane |
| `rehydrate` | Supervisor session handoff: snapshot the task board to a durable file; a fresh session resumes via `supervisor` |
| `delegate` | Hand one backlog item to the task loop (`anthill:task-loop` workflow) and handle its outcome |
| `session-profile`, `explore`, `worker-explore` | Session profiling and exploration helpers |

**Project-copy mode.** A project that must pin its own skill versions runs
`anthill skills install` (or `anthill init --skills`): rendered copies land in
`.claude/skills/`, invoked by bare name (`/supervisor`), with the manifest
`.anthill/skills.json`. `anthill skills list` shows each skill's state and
`anthill skills remove` returns the project to plugin mode.

There is nothing to edit in a skill during install. The one thing the
`autonomous` skill needs per project — its proceed-list and decisions-log
path — lives in `.anthill/autonomy.md`, which the skill loads at invocation;
you derive that file in Step 3 like any other `.anthill/` config.
**Adaptations belong in `.anthill/`.**

Not part of Anthill: any project-specific skills (compile checks, domain
tooling). The adopting project references its own equivalents as *dispatch
routes* and *evidence commands* inside its config.

## Step 3 — Derivation session (with the user): author `.anthill/`

This template ships `.anthill/` as placeholder config. Derive each file in
conversation with the user. Put these questions to them, in order:

1. **What is the *product* workstream called, and what belongs in it?**
   Rename `product` everywhere: the `workstreams.md` frontmatter + heading,
   and the directory `.anthill/backlog/product/`.
2. **What exclusive resources exist?** (a shared checkout, a build server, an
   editor/IDE, a device, a database…) and what are each one's health states +
   remedies + lease rules? → `resources.md`.
3. **What headless verification exists?** It becomes the evidence
   requirements. If none exists, flag building some as the first `dev`
   workstream item. → `supervisor/bindings.md`, `workstreams.md`.
4. **What task-loop bindings does the project need?** The `delegate` skill
   and the task loop run the plugin's `anthill:task-loop` workflow. Derive `.anthill/task-loop/bindings.md`: the build
   gate, the test compile gate, one recipe per test mode the project uses,
   exclusive-resource leases, the branch and commit policy. For each test
   recipe fill `Arguments` (the exact name granularity the runner accepts),
   `Preflight` (refresh, `test list` check) and `Output` (summary and failures
   only). Finish with a one-time smoke run of each recipe against one existing
   test, at the granularity the test-writer will use; fix the recipe until it
   runs that single test.
5. **What change types does this domain have, and which are "permanent,
   cross-cutting, or taste-laden"?** The vocabulary becomes `change-types`;
   the taste-laden ones become the workstreams' **never-auto** types and the
   `never-auto-change-types` list (both in `workstreams.md` frontmatter) —
   they never take `disposition: auto`.
6. **What is the worker-cap derivation, and the dispatch parallelism posture?**
   Both fall out of the resource inventory. → `resources.md`.
7. **What is the sweep order?** → `workstreams.md` frontmatter.
8. **What is the item-key prefix?** 2–5 uppercase letters; every backlog
   item is referred to as `<prefix>-<number>` (`ANT-74`). `anthill init`
   seeds it (`--key-prefix`, default from the root directory's name) →
   `workstreams.md` frontmatter `key-prefix`.
9. **What may an autonomous worker do without asking?** The concrete
   proceed-list, in the project's real skills and commands — every entry a
   routine action the safety invariants do not gate. → `autonomy.md`.

Runtime artifacts (`agenda.md`, `intake/`, the workstream dirs, `done/` /
`discarded/` (created on first close), both
`CHANGELOG.md`/`LOG.md`, `decisions.md`) start empty; each seeds on first
use — the agenda from the user's first briefing.

## Step 4 — Always-on instruction file (user-owned)

The project's always-on agent instructions (CLAUDE.md or equivalent) are the
user's territory. [`CLAUDE.template.md`](template/CLAUDE.template.md) is a starting
point — help the user author the minimal Anthill-relevant set: **safety
invariants** (destructive-action ask-firsts, config-file ownership, anything
irreversible in this domain), the rule that **elevated modes are entered only
via skills, never ambient**, the **always-on improvement-flagging directive**
(submit friction to the backlog — a title, a value and a description of what was observed), and a scope
pointer to `.anthill/backlog/`. Keep it small.

## Step 5 — Optional hardening

- **Launcher** (unattended supervisor): `anthill supervise <mission>` ships
  with the CLI; opt into it here. It starts a session
  with elevated permissions + remote steering + `/anthill:supervisor <mission>`
  (`/supervisor` when the project carries its own skill copy) —
  required because skills cannot self-escalate (harness design) and child agents
  inherit the launched mode. Name the launcher
  in `supervisor/bindings.md`.
- **Edit lock**: `anthill lock claim <file> <worker>` / `anthill lock release
  <file> <worker>` serialize edits to a shared file (exit 5 = held by another).
- **`anthill` CLI as schema owner**: the backlog lifecycle — triage, claim,
  deliver, close — runs through `anthill backlog` verbs (listed in
  `backlog/bindings.md`), which guard, stamp, and log every transition.
  Install the CLI before the first dispatch. Without it only intake works,
  convention-first: item files written into `intake/` per the schema.

## Step 6 — Verify the installation

1. **Config loads.** Invoke `/anthill:supervisor` interactively — it must read bindings
   + agenda and, on a fresh install, correctly identify anything missing
   rather than proceeding.
2. **Intake → triage → dispatch round trip.** Submit a trivial real
   improvement (`submit`: title, value, description) — it lands in `intake/` as
   `status: new`. Triage it: body sections written, routed, classified per
   profile, `disposition: auto` with a real `verify` → `status: triaged`.
   The CLI prints the item's key (`created ANT-1`). The user approves it
   (`anthill backlog approve ANT-1`); it now shows in
   `anthill backlog list --ready`. `dispatch` it. Pass criteria: the claim
   stamps `claimed-by` and `session`; the worker delivers
   (`status: validation`, `## Evidence` filled); the sender verifies that evidence
   against `## Acceptance` and runs `close --done`; the item sits in `done/`
   and the CHANGELOG has its line. `anthill backlog validate` is clean.

## Ongoing discipline

- **Two-tier.** The skills stay as the plugin ships them; every adaptation
  lives in `.anthill/`. Upgrading the framework = updating the plugin and
  re-running `anthill init`.
- **Flag upstream, don't fork.** Gaps or findings about the framework itself
  are filed upstream to the Anthill repository (an issue or PR) — never fixed
  via local skill edits. An urgently needed local mitigation goes into
  `.anthill/` config and is named in the upstream report so the maintainer can
  supersede it.
- **Upgrade.** `/plugin marketplace update anthill`, `/plugin update
  anthill@anthill`, restart; `go install
  github.com/Dwight-D/anthill/anthill-cli/cmd/anthill@latest`; then `anthill
  init` and `anthill doctor` in the project. The plugin and CLI share one
  version; `anthill doctor` reports skew. When a root `CHANGELOG.md` entry
  names a backlog migration, run it (`anthill backlog migrate`, with the flags
  the entry gives). Installations made by anthill 0.8 or earlier run `anthill
  migrate` (see the root `CHANGELOG.md`).
- **Posture.** Start propose-only: triage proposes (`dispatch: proposed`)
  with a disposition; the user approves (`approve`) or fast-tracks
  (`fast-track`, or the `expedite` skill); no agent approves. Loosen per
  workstream as the gates earn trust.
