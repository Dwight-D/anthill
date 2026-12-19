# Anthill — framework provenance

This installation's provenance: which `anthill` CLI wrote the template files
and where the skills come from.

## This installation

- **Role:** this installation coordinates work ON Anthill itself. It lives in
  the Anthill monorepo and harnesses the three components beside it: the plugin
  `anthill-claude/`, the CLI `anthill-cli/` and the framework `anthill-fw/`.
  The canonical skill texts are `anthill-claude/skills/`. The installation runs
  the installed plugin (plugin mode), so a gap felt here is fixed at the source
  as a `framework` backlog item and reaches this installation through the next
  release and a plugin update.
- **Framework source:** this repository, `github.com/Dwight-D/anthill`.
  Releases are tagged `vX.Y.Z`, one version for the CLI and the plugin.
- **installed-with:** `anthill 0.8.0 (2026-12-07)`; `anthill init` updates it.
- **skills:** `plugin` (`anthill@anthill`, from the marketplace `anthill` in
  this repository). `.claude/skills/` holds only the project skill `release`.

## Two-tier discipline

- **General tier** = the Anthill skills in `anthill-claude/skills/`, invoked
  as `/anthill:<skill>`. Editing them is framework maintenance, done in
  `anthill-claude/skills/` and released as a plugin version.
- **Specific tier** = everything under `.anthill/`: bindings, workstreams,
  resources, autonomy config, runtime state. All project adaptation lives
  here. The framework-invariant files (the `.anthill/` reference READMEs and the
  supervisor brief template) are identical to `anthill-fw/template/` and are
  refreshed by `anthill init`.

## Flag upstream, don't fork

A gap or finding about the framework itself is a `framework` backlog item,
fixed in `anthill-claude/skills/` or `anthill-fw/`; a project skill copy is
never patched. A mitigation needed now goes into `.anthill/` config and is named
in the item so the maintainer can supersede it.

## Upgrading

Update the plugin (`/plugin marketplace update anthill`, `/plugin update
anthill@anthill`), install the matching CLI (`go install
github.com/Dwight-D/anthill/anthill-cli/cmd/anthill@latest`), then run `anthill
init` and `anthill doctor` at the root. Project-owned bindings are re-derived
by hand when a release calls for it.
