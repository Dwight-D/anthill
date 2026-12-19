# Anthill — framework provenance

> **PROJECT-SPECIFIC — fill in on install.** This installation's provenance:
> which `anthill` CLI wrote the template files and where the skills come from.

## This installation

- **Role:** consumer (installed the framework; does not maintain it).
- **Framework source:** the upstream Anthill repository
  (`github.com/Dwight-D/anthill`). Its `anthill-claude/skills/` are the
  canonical skill texts; releases are tagged `vX.Y.Z`, one version for the CLI
  and the plugin.
- **installed-with:** <`anthill <version> (<date>)`, stamped by `anthill init` — the CLI that last wrote the template files; `manual` if installed by hand.>
- **skills:** <`plugin` when the skills come from the `anthill` plugin; `project copy, anthill <version> (<date>)` when `anthill skills install` wrote project copies of the skills.>

## Two-tier discipline (how this installation stays upgradeable)

- **General tier** = the Anthill skills (`supervisor`, `autonomous`, `triage`,
  `submit`, `dispatch`, `dispatch-receive`, `expedite`, `rehydrate`,
  `delegate`). They come from the `anthill` plugin (`/plugin marketplace add
  Dwight-D/anthill`, `/plugin install anthill@anthill`) or, as project
  copies, from `anthill skills install`. **Never locally edit a general-tier
  skill** — divergence across installations is the failure mode the two-tier
  split exists to prevent. Upgrading = updating the plugin, or re-running
  `anthill skills install`. (The `autonomous` skill's per-project inputs live
  in `.anthill/autonomy.md`, specific-tier config the skill loads at
  invocation — not a skill edit.)
- **Specific tier** = everything under `.anthill/` — bindings, workstreams,
  resources, the launcher. All adaptation lives here.

## Flag upstream, don't fork

A gap or finding about the framework *itself* is filed upstream to the Anthill
repository (an issue or PR) — never fixed by editing a skill. If you need a
mitigation NOW, put it in `.anthill/` config and name it in the upstream
report so the maintainer can supersede it.

## Upgrading

Update the plugin (`/plugin marketplace update anthill`, `/plugin update
anthill@anthill`), install the matching CLI, then run `anthill init` in the
project: it brings the framework-invariant `.anthill/` files up to the
template and restamps `installed-with`; derived files are never touched. A
project that carries skill copies re-runs `anthill skills install`.

## Change log (framework changes applied here)

- <date> — installed with `anthill <version>`.
