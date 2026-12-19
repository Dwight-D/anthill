# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this directory is

`anthill-fw/` is the **framework** component of the Anthill monorepo
(`github.com/Dwight-D/anthill`). It holds the adoption docs
(`INSTALLATION.md`, `CLI_SPEC.md`), the framework history (`CHANGELOG.md`) and
the per-project template (`template/`, with `dot-` names) that `anthill init`
writes. There is no program to build and no test suite here: the artifacts
are **structured human language**. The skills live in the plugin
(`../anthill-claude/skills/`, canonical source); the Go CLI that embeds the
template lives in `../anthill-cli/`.

## Two-tier architecture (the load-bearing idea)

Every part of Anthill is physically split into two tiers:

1. **General tier: the plugin `anthill`.** The orchestration skills
   (`supervisor`, `autonomous`, `triage`, `submit`, `dispatch`,
   `dispatch-receive`, `expedite`, `rehydrate`, `delegate`, plus the
   session-profile and explore helpers). Portable roles, flows, invariants.
   Consumers get them from the plugin (`/anthill:<skill>`) or as rendered
   project copies (`anthill skills install`) and never edit them; upgrading is
   a plugin update.
2. **Specific tier: `.anthill/`.** Per-project config: workstream taxonomy,
   exclusive-resource inventory, tooling bindings. A skill loads its config
   from `.anthill/` at invocation, so composition is runtime, not rewrite.

A consumer adopts Anthill by *installing the plugin and deriving the config*.

## Editing rules in THIS directory

- **`template/dot-anthill/*` files are placeholder templates**, not live
  config. They carry `> **PROJECT-SPECIFIC TIER — TEMPLATE.**` quote blocks and
  `<angle-bracket>` fill-ins that a consumer replaces during their derivation
  session. Preserve that template character: do not fill them with concrete
  values as if configuring a real project. The Nodachi worked examples in
  comments teach the *shape* of an adaptation and stay marked as examples.
- **Skills are edited in `../anthill-claude/skills/`**, as framework
  maintenance; a change propagates to consumers through a plugin release.
- **The general tier is identical across installations.** Per-project autonomy
  inputs (the proceed-list and decisions-log path) live in
  `.anthill/autonomy.md`, which the `autonomous` skill loads at invocation:
  config, not a skill edit.
- Framework-invariant template files (the `.anthill/` reference READMEs, the
  supervisor brief template) are overwritten in consumers by `anthill init`;
  keep them free of per-project content.

## The mechanisms (what the skills orchestrate)

- **Supervisor** (`supervisor`) — user → supervisor → workers. Supervisor holds
  the narrative thread; workers are disposable executors over durable external
  state.
- **Autonomy contract** (`autonomous`) — the opt-in contract a worker brief invokes
  on line one: proceed-freely / log-and-continue / stop-and-ask.
- **Backlog** (`submit`, `triage`, `dispatch`, `expedite`) — intake of a title,
  a value and a description of what was observed; typed workstreams, one file
  per item, triage → dispatch pipeline. Submission carries facts; all judgment
  lives in triage.
- **Dispatch** (`dispatch`, `dispatch-receive`) — sender and worker sides of
  handing one item to a fresh worker: claim → brief → spawn → verify evidence →
  close.
- **Task loop** (`delegate`) — hands one item to the `anthill:task-loop`
  workflow and handles its outcome.
- **Questions travel up** — an agent that hits something beyond its authority
  states the question, the options and its recommendation in its report to its
  parent agent, which decides within its authority or reports it further up;
  the top-level session asks the user.
- **Rehydrate** (`rehydrate`) — supervisor session handoff: snapshot the harness
  task board and in-flight plans to durable files so a fresh session resumes the
  mission by invoking `supervisor`.

## Recurring invariants (respect these when editing any contract)

- **Mode gating via skills.** Interactive one-request-at-a-time behavior is the
  baseline. Autonomy/supervision/dispatching are opt-in, entered only by invoking a
  skill — never ambient. A skill cannot self-escalate permissions; elevated modes
  are a launcher concern (`anthill supervise`).
- **Evidence-based done.** Every definition of done names the evidence to attach;
  controllers verify evidence, not assertions.
- **Coordination through the harness.** Agents coordinate through the Claude
  Code harness — task state, messages, and a subagent's final report. Durable
  artifacts (backlog items, agenda, the repo) carry what must outlast a session.
- **Controllers own item state.** Backlog state moves only through `anthill
  backlog` verbs. Controllers (`dispatch`, `delegate`, `supervisor`, the
  user) own `close`, `approve`, and `release`; a worker may only advance the
  item it holds — `claim` on pickup when its brief hands it an id, `deliver`,
  `block`.
- **Disposable workers, durable state.** Any tier can be killed and rehydrated from
  external state; teardown-and-respawn is the designed lifecycle.

## Writing conventions for this repo

- **Self-contained knowledge artifacts.** Every skill/config/doc must read with
  zero prior context — state what a thing *is*, never define by contrast with a
  previous design ("unchanged from X", "no longer Y"). Contrast belongs only in
  dedicated migration/changelog sections (`CHANGELOG.md`, `LOG.md`).
- **Flag upstream, don't fork.** A gap in the framework itself is filed as
  feedback upstream (an issue or PR on this repository), never patched by
  locally editing a skill in a consumer. This repository *is* the upstream
  source, so fixes land directly; keep the general/specific split intact.
- **Keep the always-on file small.** `CLAUDE.template.md` (the consumer's future
  always-on instructions) stays minimal: safety invariants, the modes-via-skills
  rule, always-on improvement flagging, backlog scope pointer. Reference material
  goes to scoped homes, not the always-on file.

## Key files to orient from

- `../README.md` — the model, the two-tier principle, install and layout.
- `../BOOTSTRAP.md` — the agent entrypoint; the single link that starts an
  install and routes into `INSTALLATION.md`.
- `INSTALLATION.md` — the consumer adoption procedure (also the spec for what
  the template must support).
- `CLI_SPEC.md` — the install-related `anthill` commands (`init`, `skills`,
  `migrate`, `doctor`, `version`, `bootstrap`, `lock`, `supervise`). The
  runtime schema-owner surface (backlog/escalation) is specified in
  `../anthill-cli/docs/`.
- `template/dot-anthill/framework.md` — the provenance file `anthill init`
  stamps into a project.
- `template/dot-anthill/backlog/workstreams.md` + `bindings.md` — the backlog
  contract and per-item frontmatter schema.
- `template/dot-anthill/escalations/README.md` — the home of the CLI's
  `anthill escalation` records, which no framework skill reads or writes.
- `../docs/specs/` — monorepo-level specs.
