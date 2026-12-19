# Anthill

**An agentic harness framework for Claude Code.**

[Anthill](https://github.com/Dwight-D/anthill) harnesses agents around a long-lived project:
how work is raised, cataloged, triaged, and dispatched; how agents
orchestrate other agents; and how autonomy is granted and bounded. It is
transported as **structured human language** (skills a capable agent reads and
follows, plus a configuration directory you derive for your environment) and a
small Go CLI that owns the durable state.

## The three components

This repository holds three components and the Anthill installation that
coordinates work on them. One version number covers the CLI and the plugin; a
release is one tag `vX.Y.Z`.

| Path | Component | What it is |
|---|---|---|
| [`anthill-claude/`](anthill-claude/) | **Plugin** `anthill` | The Claude Code plugin: every Anthill skill (canonical source), agent types, the `task-loop` workflow, hooks. |
| [`anthill-cli/`](anthill-cli/) | **CLI** `anthill` | The Go program: schema owner for backlog and escalations, the per-project installer (`anthill init`), project-copy skills (`anthill skills`), the edit lock (`anthill lock`), the supervisor launcher (`anthill supervise`), `anthill doctor`, `anthill migrate`. |
| [`anthill-fw/`](anthill-fw/) | **Framework** | The adoption guide ([`INSTALLATION.md`](anthill-fw/INSTALLATION.md)), the CLI contract ([`CLI_SPEC.md`](anthill-fw/CLI_SPEC.md)), the framework history, and the per-project template (`template/`) that `anthill init` writes. |

## Install

Requires Claude Code and Go 1.26+.

```sh
# 1. The CLI
go install github.com/Dwight-D/anthill/anthill-cli/cmd/anthill@latest
anthill version
```

```
# 2. The plugin, inside Claude Code
/plugin marketplace add Dwight-D/anthill
/plugin install anthill@anthill
```

```sh
# 3. In your project (a git repository)
anthill init
```

`anthill init` writes the `.anthill/` configuration tree, the `.gitignore`
block and a `CLAUDE.template.md` starter. Skills come from the plugin and are
invoked as `/anthill:<skill>` (for example `/anthill:supervisor`).

Then derive the project-specific layer with the user: point an agent at
[`BOOTSTRAP.md`](BOOTSTRAP.md) (or run `anthill bootstrap`, which prints the
link). The procedure is [`anthill-fw/INSTALLATION.md`](anthill-fw/INSTALLATION.md).

### Project-copy fallback

A project that must pin its own skill versions can run `anthill skills
install` (or `anthill init --skills`). It writes rendered copies of the
`project`-mode skills into `.claude/skills/`, invoked by bare name
(`/supervisor`), and records `.anthill/skills.json`. `anthill skills remove`
deletes pristine copies; `anthill skills list` shows each skill's state.

### Upgrading

```
/plugin marketplace update anthill
/plugin update anthill@anthill
```

```sh
go install github.com/Dwight-D/anthill/anthill-cli/cmd/anthill@latest
anthill init       # in each project: takes template updates, idempotent
anthill doctor     # checks install integrity and plugin/CLI versions
```

Installations made by anthill 0.8 or earlier convert with `anthill migrate`;
see the [CHANGELOG](CHANGELOG.md).

## Core features

* Multi-agent supervision and orchestration with autonomous capabilities
* Human steering, decision gates and interactive control
* Durable context outside of conversations
* File-based in-repository backlog with automatic improvement suggestions
* Streamlined task triage and dispatching guided by human input
* Companion CLI ([Anthill CLI](anthill-cli/))

## Who is this for?

Mainly for me, but you can try it too. This works best on personal projects of a manageable size,
but in theory you can run it on anything.

## On safety

Some efforts have been made to make this transparent and human-steered while avoiding the most obvious
risks, but there is still a lot of AI autonomy and automagic going on here.
There is no completely safe way to run AI agents, and this framework is no exception.

Use at your own risk, and do not give this access to your production systems.

You can run this without autonomy too, which makes it a lot safer,
but you need to deal with the permission approvals somehow.

Either way, set up a defensive blocklist in your personal
Claude settings. That is out of the scope of this framework; use your own judgement.

## The two-tier principle

Every part of Anthill is split into two informational tiers, and the split is
physical:

1. **General tier: the plugin.** The orchestration skills in
   [`anthill-claude/skills/`](anthill-claude/skills). Roles, flows, invariants,
   and the reasoning behind them; they apply almost anywhere and are consumed
   as shipped. Local edits are how installations diverge; adaptations belong in
   the specific tier.
2. **Specific tier: derived per project.** The configuration under
   [`.anthill/`](anthill-fw/template/dot-anthill) in the adopting project: its
   work-type taxonomy, exclusive-resource constraints and tooling bindings. A
   skill loads its config from `.anthill/` on invocation, so composition is
   runtime, not rewrite.

Adopting Anthill is *install the plugin, derive the config*. Upgrading is
*update the plugin, run `anthill init`*.

## The mechanisms

| Mechanism | Skill(s) | What it does |
|---|---|---|
| **Supervisor** | `supervisor` | User → supervisor → workers orchestration. The supervisor holds the narrative thread; workers are disposable executors over durable external state (task board, repo, `.anthill/`). |
| **Autonomy contract** | `autonomous` | The opt-in contract a worker brief invokes on line one: what to proceed on freely, what to log-and-continue, what to stop and ask. |
| **Backlog** | `submit`, `triage`, `dispatch`, `expedite` | Work intake (a title, a value and a description of what was observed), typed **workstreams**, one file per item, and a CLI-guarded lifecycle: new → triaged → in-progress → validation → done. Submission carries facts; all judgment lives in triage; the user approves; workers claim and deliver; controllers verify evidence and close. |
| **Dispatch** | `dispatch`, `dispatch-receive` | Sends one ready item to a fresh worker under the worker contract: claim → brief → spawn → verify evidence → close. |
| **Task loop** | `delegate` | Hands one backlog item to the `anthill:task-loop` workflow (fresh single-role agents over a per-item work directory) and handles the outcome. |

## Core ideas that recur

- **Mode gating via skills.** Interactive behavior is the baseline; autonomy,
  supervision, and dispatching are opt-in contracts entered explicitly by
  invoking a skill, never ambient. A skill cannot self-escalate permissions;
  elevated modes are a launcher concern (`anthill supervise`).
- **Evidence-based done.** Every definition of done names the evidence to
  attach. Controllers verify evidence, not assertions.
- **Coordination through the harness.** Agents coordinate through the
  Claude Code harness itself: task state, messages, and a subagent's final
  report. Durable artifacts (backlog items, agenda, the repo) carry what must
  outlast a session.
- **Questions travel up.** An agent that hits something beyond its authority
  states the question, the options and its recommendation in its report to
  its parent agent, which decides within its authority or reports it further
  up; the top-level session asks the user.
- **Disposable workers, durable state.** Teardown-and-respawn is the designed
  lifecycle. Any tier can be killed and rehydrated from external state.

## Repository layout

```
go.mod, assets.go          Go module github.com/Dwight-D/anthill; embeds skills, template, manifest
README.md                  this file
BOOTSTRAP.md               agent entry point (fetched by `anthill bootstrap`)
CHANGELOG.md               release history, 0.16.0 onward
CLAUDE.md                  agent instructions for this repository
.claude-plugin/            marketplace `anthill` (one plugin, ./anthill-claude)
.claude/skills/release/    project skill: one release of CLI + plugin
.anthill/                  this repository's own Anthill installation
tools/release.ps1          the release script
docs/specs/                monorepo-level specs
anthill-claude/            the plugin: skills/, agents/, hooks/, workflows/
anthill-cli/               the CLI: cmd/, internal/, docs/
anthill-fw/                INSTALLATION.md, CLI_SPEC.md, CHANGELOG.md, template/
```

The `.anthill/` files in `anthill-fw/template/` are **placeholders**: each
marks what to swap for your own domain concepts. The plugin's skills are the
real thing, ready to use.

## Development

Evidence commands, at the repository root (Go targets are always named, never
`./...`):

```sh
go build . ./anthill-cli/... && go vet . ./anthill-cli/...
go test -count=1 . ./anthill-cli/...
```

In `anthill-claude/`: `node --test tests/`, `claude plugin validate .`,
`claude plugin test .`. At the root, `claude plugin validate .` checks the
marketplace. Run CLI code under change with `go run ./anthill-cli/cmd/anthill
--root <scratch dir>`.

A release is the project skill `release` (`.claude/skills/release/SKILL.md`),
which drives `tools/release.ps1 -Version X.Y.Z`: gates, version bump, one tag
`vX.Y.Z`, push, and an install check of the tagged CLI.

## Provenance

Anthill was extracted from a working agent harness (the Nodachi Unity repo);
the worked examples throughout the config templates are that project's
bindings. They teach the *shape* of an adaptation, never content to copy.

This repository is the framework's upstream source of truth. A consuming
project records its install in
[`.anthill/framework.md`](anthill-fw/template/dot-anthill/framework.md)
(`installed-with`, `skills`) and upgrades by updating the plugin and running
`anthill init`.
