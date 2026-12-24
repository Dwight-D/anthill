# Changelog

Release notes for the monorepo (CLI and plugin share one version), 0.16.0 onward.
Earlier history: `anthill-cli/CHANGELOG.md` (CLI through 0.8.0),
`anthill-claude/CHANGELOG.md` (plugin through 0.15.0), `anthill-fw/CHANGELOG.md`
(framework template).

## Unreleased

## 0.17.0 — 2026-12-24

- `anthill harness watch [run] [--url U]` opens a full-screen live view of a harness run read from the inspector server: run strip, open frames with rows and rivals, time strip, what came back, who is needed, alerts; the frame detail shows state versions and what was expected beside what came back (ANT-126).
- `anthill harness summary [run] [--url U]` prints the inspector server's text summary of a run (`--json`: the server's JSON); both commands fail with one line and a start hint when the server is unreachable (ANT-126).
- `anthill backlog search <keywords...>` lists the live items containing every keyword, ranked title, value, description, then by id; `--json` prints the same results.
- TUI text overlay (escalation answer, Now reject): `enter` submits (`ctrl+s` still does) and `ctrl+j` or `alt+enter` inserts a newline. `a` in Escalations mode opens the overlay only on an open record.
- TUI detail pane: lines with hyphens no longer overrun the pane width when wrapped.

## 0.16.1 — 2026-12-21

- The CLI strips a leading UTF-8 BOM from every user-input file it reads (`--plan-file`, `--acceptance-file`, `--description-file`, `--evidence-file`), so BOM-prefixed acceptance files keep all lines (ANT-71).
- task-loop: a tested run blocks with `write-tests: the test-writer wrote no test for this item` when the first test-writer's `files` names only the implementer's `brokenTests` (or nothing), so no item reaches the runner without its own tests. When the implementer reported broken test files, the first test-writer's prompt states that their compile repair is in addition to writing the item's tests; a repair after a fix round stays repair-only (ANT-84).

## 0.16.0 — 2026-12-19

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

- Docs: the root README, `BOOTSTRAP.md`, `anthill-fw/INSTALLATION.md`, the CLAUDE.md files and the
  CLI docs describe the install as CLI (`go install`) + plugin (`anthill@anthill`) + `anthill init`.
  There is no `anthill-fw/README.md`; the root README carries the framework concepts.
- Install, 0.16.0: `go install github.com/Dwight-D/anthill/anthill-cli/cmd/anthill@v0.16.0`;
  `/plugin marketplace add Dwight-D/anthill`; `/plugin install anthill@anthill`; in a project,
  `anthill init`. Skills are invoked `/anthill:<skill>`.

### Migrating from anthill 0.8 / plugin anthill-claude 0.15

1. Install the CLI: `go install github.com/Dwight-D/anthill/anthill-cli/cmd/anthill@v0.16.0` (same
   binary name; it overwrites the old one in `GOBIN`).
2. Replace the plugin: `/plugin uninstall anthill-claude@anthill-claude`, `/plugin marketplace
   remove anthill-claude`, `/plugin marketplace add Dwight-D/anthill`, `/plugin install
   anthill@anthill`, restart.
3. In each project run `anthill migrate` (or `anthill migrate --keep-skills` to stay in
   project-copy mode), review its output, run `anthill doctor`, commit. `migrate` removes pristine
   skill copies and legacy `tools/` scripts, rewrites the `synced-through` provenance bullet to
   `installed-with` and `skills`, runs `anthill init`, and lists lines to review.
4. Replace `bash tools/filelock.sh ...` with `anthill lock ...` and `tools/supervise.*` with
   `anthill supervise ...` wherever the project's own docs mention them. `anthill sync` and
   `anthill scaffold` exit 2 with a pointer to `anthill init`.
