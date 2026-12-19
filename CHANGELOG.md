# Changelog

Release notes for the monorepo (CLI and plugin share one version), 0.16.0 onward.
Earlier history: `anthill-cli/CHANGELOG.md` (CLI through 0.8.0),
`anthill-claude/CHANGELOG.md` (plugin through 0.15.0), `anthill-fw/CHANGELOG.md`
(framework template).

## Unreleased

- Monorepo layout: one Go module at the repository root (`github.com/Dwight-D/anthill`);
  skills live in `anthill-claude/skills/`, the per-project template in
  `anthill-fw/template/` (dot- names); the CLI embeds both. The install payload is unchanged.
