# Anthill CLI

`anthill` is the command-line tool for the **Anthill** agent-harness framework.
It owns the backlog and escalation schemas, writes the per-project Anthill
template into a repository (`anthill init`), installs project-copy skills, and
provides the edit lock and the supervisor launcher. It is the mechanical half
of Anthill: the durable state and verbs that the harness's orchestration skills
bind to.

## What Anthill is

Anthill is a framework for running autonomous and supervised agent workstreams
against a codebase. It has two tiers:

- **General tier** — the orchestration skills (`supervisor`, `autonomous`,
  `triage`, `submit`, `dispatch`, `dispatch-receive`, `expedite`, `rehydrate`,
  `delegate`, and helpers), shipped in the Claude Code plugin `anthill` and
  invoked as `/anthill:<skill>`.
- **Specific tier** — everything under `.anthill/` in a project: the backlog,
  escalation records, workstream and resource bindings, autonomy config. All
  project adaptation lives here.

This CLI is the schema owner and installer for the project side. It lives in
the Anthill monorepo ([Dwight-D/anthill](https://github.com/Dwight-D/anthill))
next to the plugin (`../anthill-claude/`) and the framework docs and template
(`../anthill-fw/`). The CLI and the plugin share one version.

## Installation

Requires Go 1.26+.

```sh
# Install the binary onto your PATH
go install github.com/Dwight-D/anthill/anthill-cli/cmd/anthill@latest

# …or build from a checkout of the monorepo
git clone https://github.com/Dwight-D/anthill
cd anthill
go build -o anthill ./anthill-cli/cmd/anthill
```

Verify:

```sh
anthill version
```

Install the plugin from inside Claude Code:

```
/plugin marketplace add Dwight-D/anthill
/plugin install anthill@anthill
```

The plugin warns at session start when the CLI is older than the plugin.

## Installing the framework into a repository

From inside the target git repository:

```sh
# 1. Print the authoritative install guide (fetched fresh, never embedded)
anthill bootstrap

# 2. Write the per-project template into the repo
anthill init

# 3. Derive the .anthill/ tree with the guide, then check health
anthill doctor
```

`init` writes the `.anthill/` placeholder tree, `CLAUDE.template.md` (into a
fresh project) and the `.gitignore` block, and stamps `.anthill/framework.md`.
It is idempotent: re-running takes template updates, keeps locally edited
files and never touches derived config (`--force` overwrites framework-invariant
files). After `init` you derive the specific-tier placeholders (workstreams,
resources, bindings, `.anthill/autonomy.md`); `anthill doctor` lists which
files still hold template placeholders.

Skills come from the plugin. A project that pins its own skills uses
`anthill init --skills` or `anthill skills install`, which writes rendered
copies into `.claude/skills/`.

## Everyday commands

| Command | Purpose |
| --- | --- |
| `anthill init [--key-prefix XXX] [--workstream W] [--skills]` | Write or update the per-project template. |
| `anthill skills install \| remove \| list` | Manage project-copy skills. |
| `anthill migrate [--keep-skills]` | Convert an installation made by anthill 0.8 or earlier. |
| `anthill doctor [--strict]` | Read-only health check: install integrity, plugin/CLI versions, and runtime data integrity. |
| `anthill backlog …` | Create, list, triage, claim, and close backlog items. |
| `anthill escalation …` | Raise, list, answer, and apply escalation records. |
| `anthill lock claim \| release \| list` | Edit lock for shared files. |
| `anthill supervise <mission>` | Launch an unattended supervisor session. |
| `anthill validate` | Validate the whole tree (backlog + escalations). |
| `anthill harness serve [--runs D] [--port N] [--harness-dir D]` | Start the harness inspector server (localhost, foreground). |
| `anthill harness watch [run]` | Full-screen live view of a harness run (needs `anthill-harness serve`). |
| `anthill harness summary [run]` | Print a harness run's text summary (needs `anthill-harness serve`). |
| `anthill version` | Print the CLI version. |

Global flags: `--json` (machine-readable output), `--root <dir>` (locate the
`.anthill/` tree), `--quiet`, `--no-color`. The install-related commands are
specified in [`../anthill-fw/CLI_SPEC.md`](../anthill-fw/CLI_SPEC.md).

## Keeping an install current

```
/plugin marketplace update anthill
/plugin update anthill@anthill
```

```sh
go install github.com/Dwight-D/anthill/anthill-cli/cmd/anthill@latest
anthill init      # takes template updates
anthill doctor    # reports skew between CLI, plugin and project copies
```

## Development

At the repository root:

```sh
go build . ./anthill-cli/... && go vet . ./anthill-cli/...
go test -count=1 . ./anthill-cli/...
```

Both must exit 0. See `CLAUDE.md` for the component's agent-work conventions
and safety invariants.
