# Changelog

Release notes for the monorepo (CLI and plugin share one version), 0.16.0 onward.
Earlier history: `anthill-cli/CHANGELOG.md` (CLI through 0.8.0),
`anthill-claude/CHANGELOG.md` (plugin through 0.15.0), `anthill-fw/CHANGELOG.md`
(framework template).

## Unreleased

- `anthill skills install|remove|list` and `anthill init --skills`: project-copy mode with rendered
  skills and the manifest `.anthill/skills.json`. `anthill migrate` converts pre-0.16 installations.
  `anthill doctor` adds `skills-version`, `plugin` and `legacy-tools` checks and verifies copies
  against the manifest.

- Monorepo layout: one Go module at the repository root (`github.com/Dwight-D/anthill`);
  skills live in `anthill-claude/skills/`, the per-project template in
  `anthill-fw/template/` (dot- names); the CLI embeds both. The install payload is unchanged.
- Plugin renamed `anthill-claude` -> `anthill` (plugin id `anthill@anthill`): skills resolve as
  `anthill:<skill>`, agent types as `anthill:<type>`, the workflow as `anthill:task-loop`. The
  marketplace file moves to the repository root (`.claude-plugin/marketplace.json`). Each SKILL.md
  carries `metadata.anthill-install` (`project` or `plugin-only`).
- `anthill init` installs and updates the per-project template (the `.anthill/` tree, the
  `.gitignore` block, `CLAUDE.template.md` into a fresh project) and writes no skills. It is
  idempotent: pristine legacy framework-invariant files are updated, locally edited ones kept
  (`--force` overwrites), derived files never touched. Consumer action: run `anthill init`.
- `anthill scaffold` and `anthill sync` are hidden stubs that exit 2; `anthill version` prints no
  template ref; the `sync` skill is removed. `anthill doctor` Section A checks structure,
  derivation, invariant files and legacy skill copies. framework.md carries `installed-with` and
  `skills` bullets.
