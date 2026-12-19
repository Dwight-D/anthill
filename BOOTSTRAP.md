# Bootstrap Anthill — start here (agent entrypoint)

**You are an agent installing the Anthill agent-harness framework into a
project.** This file is the single entrypoint: from here you install the CLI
and plugin, write the per-project template, and then drive an interactive
derivation session with the user. Read it top to bottom and act.

Anthill harnesses agents around a long-lived project: work intake and routing
(backlog + workstreams), triage, autonomous dispatching, multi-agent
orchestration (supervisor → workers), and decisions reported upward through
the agent tree to the user. It has two tiers: the skills ship in the Claude
Code plugin `anthill`, and a `.anthill/` configuration directory is derived per
project.

Installing has two halves:

- **Mechanical.** Install the CLI and the plugin; run `anthill init` to write
  the config skeleton. Deterministic.
- **Judgment.** Derive the project's workstreams, resources, and bindings with
  the user, author their always-on instruction file, and run a verification
  round-trip. Roughly an hour of decisions only the user can make. You drive it.

## Prerequisites

- A **git repository** for the target project (Anthill checks its config in
  alongside the code). If the working directory is not a git repo, stop and ask
  the user before proceeding.
- Claude Code, and Go 1.26+ for the CLI.
- The **user present** for the derivation session.

## Step 1 — Install the CLI and the plugin, run `anthill init`

1. **CLI** (check: `anthill version`; skip if it prints a version):
   ```
   go install github.com/Dwight-D/anthill/anthill-cli/cmd/anthill@latest
   ```
   If `anthill` is not on `PATH` afterwards, it is under Go's bin directory
   (`go env GOBIN`, else `$(go env GOPATH)/bin`).
2. **Plugin** (inside Claude Code; the user runs these):
   ```
   /plugin marketplace add Dwight-D/anthill
   /plugin install anthill@anthill
   ```
   Skills are then invoked as `/anthill:<skill>`. A project that must pin its
   own skill versions uses `anthill skills install` instead (project copies,
   invoked by bare name).
3. **Project template**, from the target repository root:
   ```
   anthill init
   ```
   It writes the `.anthill/` placeholder tree, the `.gitignore` block and
   `CLAUDE.template.md`, stamps `.anthill/framework.md`, and prints a manifest
   of what it wrote. `anthill init --dry-run` previews.

Without Go, copy the template by hand: `anthill-fw/template/` in the Anthill
repository holds the files with `dot-` names (`dot-anthill` becomes
`.anthill`); see [`INSTALLATION.md`](anthill-fw/INSTALLATION.md) **Step 2**.

## Step 2 — Drive the derivation session

Open [`INSTALLATION.md`](anthill-fw/INSTALLATION.md) and execute **Steps 3
through 6** with the user:

- **Step 3** — author `.anthill/` from the target environment (workstream
  taxonomy, exclusive-resource inventory, never-auto change types, worker-cap
  derivation, sweep order). These are decisions, not copies — put the questions
  to the user in order.
- **Step 4** — help the user author their always-on instruction file from
  `CLAUDE.template.md`; keep it minimal.
- **Step 5** — optional hardening (launcher, schema-owner CLI).
- **Step 6** — verify: config loads, an intake → triage → approve → dispatch
  → deliver → close round-trip lands the item in `done/`.

`INSTALLATION.md` is the authoritative procedure.

## The CLI, in one line

`anthill bootstrap` prints a pointer back to this file, so a user can say
"run `anthill bootstrap` and follow the instructions" and you land here. The
install-related command surface is specified in
[`CLI_SPEC.md`](anthill-fw/CLI_SPEC.md).
