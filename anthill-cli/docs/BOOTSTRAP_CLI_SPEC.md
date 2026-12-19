# Anthill CLI — Install & Integrity Surface

This document orients the install-time role of the `anthill` binary. The
contract for each command is [`../../anthill-fw/CLI_SPEC.md`](../../anthill-fw/CLI_SPEC.md);
the runtime schema-owner role (`backlog`, `escalation`) is specified in
[`CLI_INTERFACE_SPEC.md`](CLI_INTERFACE_SPEC.md) and
[`BACKLOG_V2_SPEC.md`](BACKLOG_V2_SPEC.md). The two roles share one binary.

## 1. Two roles of one binary

1. **Install and integrity**: `bootstrap`, `init`, `skills`, `migrate`,
   `version`, `doctor`, plus `lock` and `supervise`. Getting a project from
   zero to an Anthill installation and keeping it healthy.
2. **Schema ownership**: `backlog`, `escalation`. The sole writer of
   backlog/escalation record frontmatter at runtime.

The install surface automates only the **mechanical** half of adoption. The
**judgment** half (workstream taxonomy, resource inventory, never-auto types,
caps, sweep order, the always-on file, the verification round-trip) stays with
the agent and the user, driven from `anthill-fw/INSTALLATION.md`.

## 2. Binary name and install path

The binary is `anthill`, built from `anthill-cli/cmd/anthill` in the module
`github.com/Dwight-D/anthill` (the repository root):

```
go install github.com/Dwight-D/anthill/anthill-cli/cmd/anthill@vX.Y.Z
```

The CLI and the Claude Code plugin `anthill` share one version
(`/plugin marketplace add Dwight-D/anthill`, `/plugin install anthill@anthill`).

## 3. Embedded payload

The root package `github.com/Dwight-D/anthill` (`assets.go`) embeds, with
`go:embed`, the plugin's skills (`anthill-claude/skills/`), the per-project
template (`anthill-fw/template/`, `dot-` names mapped to dotfiles) and the
plugin manifest. Nothing is vendored into `anthill-cli/`. `init`, `skills` and
`doctor` read this payload, so they work offline and always match the CLI's
version.

## 4. Commands

Global conventions are shared with the runtime surface
(`CLI_INTERFACE_SPEC.md` §2): `--json` for machine output, the exit-code table
(0 ok, 1 internal, 2 usage, 3 validation, 4 not-found, 5 conflict,
6 precondition) and the stdout/stderr split. The install commands are
idempotent and non-destructive: re-running converges, and nothing overwrites
derived config or user edits without an explicit `--force`.

- **`anthill bootstrap [--open]`** prints (or opens) the canonical
  `BOOTSTRAP.md` URL with an agent-directed preamble. No side effects.
- **`anthill init [--key-prefix XXX] [--workstream W]… [--force] [--dry-run]
  [--skills]`** writes the per-project template: framework-invariant files are
  written or updated, derived `.anthill/` files are written once and never
  touched, the `.gitignore` block is replaced or appended,
  `CLAUDE.template.md` is written into a fresh project, and `framework.md`
  records `installed-with`. `--skills` also installs project-copy skills.
- **`anthill skills install | remove | list`** manages project copies of the
  plugin's `project`-mode skills in `.claude/skills/`, tracked by
  `.anthill/skills.json`.
- **`anthill migrate [--keep-skills] [--dry-run]`** converts an installation
  made by anthill 0.8 or earlier (see the root `CHANGELOG.md`).
- **`anthill doctor [--strict]`** reports two sections: install integrity
  (structure, derivation status, framework-invariant files, skills,
  skills-version, plugin, legacy-tools) and runtime data integrity (`.anthill/`
  discoverable, required config present, sweep-order directories exist,
  `backlog validate --strict` clean, escalation records well-formed).
- **`anthill version`** prints the CLI version.
- **`anthill lock claim|release|list`** and **`anthill supervise`** are the
  edit lock and the unattended-supervisor launcher.
- **`esc`** is a hidden alias of `anthill escalation`.

## 5. Out of scope

- The derivation session, always-on-file authoring and the verification
  round-trip (agent and user judgment).
- Permission elevation: mode gating is a launcher concern (`anthill
  supervise`); the CLI never escalates a session.
- Authoring or patching skills: framework changes originate in
  `anthill-claude/skills/` and reach projects through a plugin release.
