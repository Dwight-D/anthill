# Anthill

**An agentic harness framework — a template you adopt in your own project.**

[Anthill](https://github.com/Dwight-D/anthill) is the framework for harnessing agents around a long-lived project:
how work is raised, cataloged, triaged, and dispatched; how agents
orchestrate other agents; and how autonomy is granted and bounded. It is
transported as **structured human language** — skills a capable agent reads
and follows, plus a configuration directory you derive for your environment —
not as a program you run.

## Installation

This repository is a **template**. Clone it (or copy its two tiers into an
existing repo), then derive the project-specific layer with the user. See
[`INSTALLATION.md`](anthill-fw/INSTALLATION.md).

### Upgrades

You can use `anthill sync` to fetch the latest files in order to upgrade. There
may sometimes be some friction when breaking config changes are released.

## Core Features

* Multi-agent supervision and orchestration with autonomous capabilities
* Human steering, decision gates and interactive control
* Durable context outside of conversations
* File-based in-repository backlog with automatic improvement suggestions
* Streamlined task triage & dispatching guided by human input
* Companion CLI (See [Anthill Cli](https://github.com/Dwight-D/anthill-cli))

## Who is this for?

Mainly for me, but you can try it too. This works best on personal projects of a manageable size,
but in theory you can run it on anything.

## On Safety

Some efforts have been made to make this transparent and human-steered while avoiding the most obvious
risks, but there is still a lot of Ai autonomy and automagic going on here. 
There is still no completely safe way to run AI agents, and this framework is no exception.

Use at your own risk, and for gods sake don't give this thing access to your production systems.

Note: You can run this without autonomy too, which makes it a lot safer,
but you need to deal with the permission approvals somehow. 

Either way, you should set up a defensive blocklist in your personal
Claude settings. That's out of the scope of this framework, use your own judgement for this.

## Requirements

* Claude Code (TODO: Check skill compatibility with other agents)
* Go (Required for Anthill CLI)

## The two-tier principle

Every part of Anthill is split into two informational tiers, and the split is
**physical**:

1. **General tier — portable verbatim.** The orchestration skills in
   [`.claude/skills/`](anthill-fw/.claude/skills). Roles, flows, invariants, and the
   reasoning behind them — they apply almost anywhere and are copied into a
   new project unchanged. Local edits to these are how installations
   diverge; don't make them.
2. **Specific tier — derived per project.** The configuration under
   [`.anthill/`](anthill-fw/.anthill). Your work-type taxonomy, your exclusive-resource
   constraints, your tooling bindings. A skill loads its config from
   `.anthill/` on invocation, so composition is runtime, not rewrite.

Adopting Anthill ≈ *copy the skills, derive the config*. Upgrading it ≈
*replace the skill files*.

## The mechanisms

| Mechanism | Skill(s) | What it does |
|---|---|---|
| **Supervisor** | `supervisor` | User → supervisor → workers orchestration. The supervisor holds the narrative thread; workers are disposable executors over durable external state (task board, repo, `.anthill/`). |
| **Autonomy contract** | `autonomous` | The opt-in contract a worker brief invokes on line one: what to proceed on freely, what to log-and-continue, what to stop and ask. |
| **Backlog** | `submit`, `triage`, `dispatch`, `expedite` | Work intake (a title, a value and a description of what was observed), typed **workstreams**, one-file-per-item, and a CLI-guarded lifecycle: new → triaged → in-progress → validation → done. Submission carries facts; all judgment lives in triage; the user approves; workers claim and deliver; controllers verify evidence and close. |
| **Dispatch** | `dispatch`, `dispatch-receive` | Sends one ready item to a fresh worker under the worker contract: claim → brief → spawn → verify evidence → close. A worker reports a question beyond its authority to its sender in its final report. |
| **Task loop** | `delegate` | Hands one backlog item to the `anthill-claude:task-loop` workflow — fresh single-role agents (explore, spec, implement, write-tests, run-tests) over a per-item work directory — and handles the outcome. Requires the `anthill-claude` plugin. |

## Core ideas that recur

- **Mode gating via skills.** Interactive behavior is the baseline; autonomy,
  supervision, and dispatching are opt-in contracts entered explicitly by
  invoking a skill — never ambient. A skill cannot self-escalate permissions;
  elevated modes are a launcher concern (see `tools/supervise.*`).
- **Evidence-based done.** Every definition of done names the evidence to
  attach. Controllers verify evidence, not assertions.
- **Coordination through the harness.** Agents coordinate through the
  Claude Code harness itself — task state, messages, and a subagent's final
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
.claude/skills/     GENERAL TIER — copy verbatim into an adopting project
.anthill/           SPECIFIC TIER — placeholder config templates to derive
tools/              launcher scripts (supervise.sh / .ps1)
BOOTSTRAP.md        agent entrypoint — the single link to start an install
INSTALLATION.md     the adoption guide
CLI_SPEC.md         interface contract for the anthill companion CLI
CLAUDE.template.md  starter for the project's always-on instruction file
```

To start an install, point an agent at [`BOOTSTRAP.md`](BOOTSTRAP.md) (or run
`anthill bootstrap`, which redirects there).

The `.anthill/` files in this template are **placeholders** — each marks what
to swap for your own domain concepts. The `.claude/skills/` files are the real
thing, ready to use.

## Anthill CLI

This framework has a companion CLI. Many of the skills invoke the CLI in order to guarantee
adherence to the data schema. However, the schema is simple and can generally be
respected by agents reading the skill frontmatter. It is possible to run
the framework standalone without the CLI, although it requires rewording the
skills to instruct manual file edits instead of CLI invocations. CLI
usage is strongly recommended since it greatly simplifies upgrading the framework
to new versions, and observing the state of the repository (open work items, message
to the user etc).

## Provenance

Anthill was extracted from a working agent harness (the Nodachi Unity repo);
the worked examples throughout the config templates are that project's
bindings — they teach the *shape* of an adaptation, never content to copy.

This repository is the framework's upstream source of truth. A consuming
project records which upstream release it tracks in
[`.anthill/framework.md`](anthill-fw/.anthill/framework.md) and upgrades by re-copying the
general-tier skills from here (or running `anthill sync`).
