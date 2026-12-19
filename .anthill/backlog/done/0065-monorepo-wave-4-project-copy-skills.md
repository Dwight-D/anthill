---
title: 'Monorepo wave 4: Project-copy skills (anthill skills) and anthill migrate'
value: Part of moving Anthill into one monorepo with plugin-installed skills and a CLI init/fallback install step.
status: done
dispatch: proposed
priority: normal
reporter: supervisor
research: none
spec: docs/specs/monorepo-plugin-install.md
test: [unit]
created-at: "2026-12-19T00:09:04Z"
claimed-at: "2026-12-19T00:57:40Z"
claimed-by: task-loop:ANT-65
session: f1f8d80a-fe78-49e6-9042-751f0b4d5eb5
delivered-at: "2026-12-19T01:16:03Z"
closed-at: "2026-12-19T01:16:09Z"
---

## Description
Wave 4 of the monorepo + plugin-installed-skills mission (user mission 2026-12-19). Scope, commands, files, tests and acceptance checks are specified in docs/specs/monorepo-plugin-install.md section B5 Wave 4; dependencies per its wave table B9. Execute exactly that section; the spec is the contract.

## Acceptance
- G-go passes at the root (spec docs/specs/monorepo-plugin-install.md B5 header).
- `anthill skills install|remove|list` and `anthill init --skills` behave per spec A6.1/A6.2, with the manifest `.anthill/skills.json`; rendering rewrites only `anthill:<installed skill>` tokens (agent types, `anthill:task-loop` and plugin-only skills untouched), covered by the unit and e2e tests listed under "Tests" in spec B5 Wave 4.
- `anthill migrate` behaves per spec A6.3: on the legacy fixture under `anthill-cli/test/testdata/legacy-install/` it removes pristine skills and tools, keeps edited copies (exit 5), converts framework.md, is idempotent, honours `--keep-skills`, and keeps and re-renders copies in a repo holding `.anthill/skills.json`.
- `anthill doctor` reports the `skills`, `skills-version`, `plugin` and `legacy-tools` checks per A6.4, tested with a fake `installed_plugins.json` via `CLAUDE_CONFIG_DIR`.
- No tracked `.claude/skills` or `.anthill` directory is added outside the allowed places (`assets_test.go` stays green); `anthill-fw/CLI_SPEC.md` documents `skills`, `migrate` and doctor.

## Triage

## Plan

## Evidence
**2026-12-19T01:16:03Z** — task-loop:ANT-65
.anthill/backlog/work/ANT-65/evidence.md: tests pass, acceptance 5 passed
# Evidence — ANT-65

Path: tested

## Build gate (implementer, api.md)

`go build . ./anthill-cli/... && go vet . ./anthill-cli/... && test -z "$(gofmt -l assets.go anthill-cli)"` exit 0

## Compile gate (test-writer, tests.md)

`go vet . ./anthill-cli/...` and `gofmt -l assets.go anthill-cli` -> exit 0, no output.

## Tests (test-writer, tests.md)

## Cases

Unit (anthill-cli/internal/skills/skills_test.go):
1. Render rewrites only installed `anthill:<skill>` tokens -> spec B5 W4 unit, A4.
2. Render leaves agent types, `anthill:task-loop`, plugin-only skill tokens -> same.
3. Token boundaries `dispatch` vs `dispatch-receive` (both / only one installed) -> same.
4. No-token text is identity; Hash is sha256 hex.
5. Catalog modes (12 skills; explore, worker-explore plugin-only; the rest project).
6. Every rendered project skill file: no installed-skill token remains; each remaining `anthill:<x>` names a file in anthill-claude/agents or workflows (read from disk). Deviation: a plugin-only skill name (e.g. `anthill:explore` in supervisor) is also accepted, since spec says plugin-only tokens stay untouched.

e2e skills (A6.1/A6.2):
7. install fresh: files, plugin-only absent, rendered tokens, manifest hash/version, framework.md stamp.
8. install --json shape; idempotent (no writes, bytes and manifest equal).
9. upgrade of manifest-pristine copy; refuse edited skill (exit 5, others still processed); --force; --dry-run writes nothing; pristine legacy copy overwritten.
10. remove: pristine removed, .claude/skills and manifest gone, stamp `skills: plugin`; edited kept -> exit 5; legacy `sync` copy removed; --dry-run.
11. list: plugin / project copy / project copy, edited / legacy copy / other skill with this name; modes.
12. init --skills installs; plain init does not; refusal -> exit 5.

e2e migrate (A6.3) on testdata/legacy-install (dot- mapped at setup):
13. exit 4 without .anthill.
14. fixture: skills+tools removed, tools/ removed, framework.md converted, references file:line listed, CLAUDE.md untouched, exit 0.
15. idempotent; edited skill/tool kept -> exit 5; --keep-skills; repo with manifest keeps and re-renders; --dry-run.

e2e doctor (A6.4):
16. skills manifest healthy / edited hard / missing hard; skills-version skew info; legacy copies strict naming `anthill migrate`; legacy-tools info; plugin via fake installed_plugins.json (CLAUDE_CONFIG_DIR): match, version mismatch, leftover anthill-claude, absent file.

## Files
- anthill-cli/internal/skills/skills_test.go
- anthill-cli/test/skills_cmd_test.go
- anthill-cli/test/migrate_cmd_test.go
- anthill-cli/test/doctor_skills_test.go
- anthill-cli/test/testdata/legacy-install/** (22 files, c15b186 payload with dot- names, plus a CLAUDE.md with reference lines)

## Recipe
unit: `go test -count=1 . ./anthill-cli/...`; new tests: internal/skills Test{Render*,Hash*,Catalog*,RenderedShippedSkills}; test package TestSkills*, TestInitSkills*, TestMigrate*, TestDoctor{Skills,LegacySkills,LegacyTools,Plugin}*.

## Test results (test-runner)

Result: pass

## Runs

### unit
- Command: `go test -count=1 . ./anthill-cli/...`
- Exit code: 0
- Counts (per package; `go test` without `-v` reports no per-test counts): passed 11 packages (ok), failed 0, skipped 2 (`cmd/anthill`, `session`: no test files)

## Acceptance checks (test-runner, test-report.md)

1. [passed] G-go passes at the root (spec docs/specs/monorepo-plugin-install.md B5 header).
   - Command: `go build . ./anthill-cli/... && go vet . ./anthill-cli/... && test -z "$(gofmt -l assets.go anthill-cli)"`
   - Exit code: 0
   - Cases: none
   - Tail: no output (build, vet and gofmt silent)

2. [passed] `anthill skills install|remove|list` and `anthill init --skills` behave per spec A6.1/A6.2, with the manifest `.anthill/skills.json`; rendering rewrites only `anthill:<installed skill>` tokens (agent types, `anthill:task-loop` and plugin-only skills untouched), covered by the unit and e2e tests listed under "Tests" in spec B5 Wave 4.
   - Command: `go test -count=1 . ./anthill-cli/...` (unit recipe run)
   - Exit code: 0
   - Cases: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12
   - Tail: `ok  	github.com/Dwight-D/anthill/anthill-cli/internal/skills	0.608s` / `ok  	github.com/Dwight-D/anthill/anthill-cli/test	85.251s`

3. [passed] `anthill migrate` behaves per spec A6.3: on the legacy fixture under `anthill-cli/test/testdata/legacy-install/` it removes pristine skills and tools, keeps edited copies (exit 5), converts framework.md, is idempotent, honours `--keep-skills`, and keeps and re-renders copies in a repo holding `.anthill/skills.json`.
   - Command: `go test -count=1 . ./anthill-cli/...` (unit recipe run)
   - Exit code: 0
   - Cases: 13, 14, 15
   - Tail: `ok  	github.com/Dwight-D/anthill/anthill-cli/test	85.251s`

4. [passed] `anthill doctor` reports the `skills`, `skills-version`, `plugin` and `legacy-tools` checks per A6.4, tested with a fake `installed_plugins.json` via `CLAUDE_CONFIG_DIR`.
   - Command: `go test -count=1 . ./anthill-cli/...` (unit recipe run)
   - Exit code: 0
   - Cases: 16
   - Tail: `ok  	github.com/Dwight-D/anthill/anthill-cli/test	85.251s`

5. [passed] No tracked `.claude/skills` or `.anthill` directory is added outside the allowed places (`assets_test.go` stays green); `anthill-fw/CLI_SPEC.md` documents `skills`, `migrate` and doctor.
   - Command: `go test -count=1 -v . ` (root package incl. assets_test.go: TestRepositoryTreeLayout, TestSkillsHoldSkillMD, TestTemplateHasNoDotSegments, TestPluginManifestSemver) and `grep -n -E 'skills|migrate|doctor' anthill-fw/CLI_SPEC.md`
   - Exit code: 0 (both)
   - Cases: none
   - Tail: `--- PASS: TestRepositoryTreeLayout (0.01s)`; CLI_SPEC.md matches at lines 91-182

## Commits (from api.md and tests.md)

From api.md:
6cc6c80

From tests.md:
eff90c1
a9bee7b (fix round 1: stamp assertions match framework.md bullets; legacy doctor test no longer asserts plain exit 0)

## Log
- 2026-12-19T00:09:04Z new by worker:f1f8d80a
- 2026-12-19T00:09:05Z reporter: worker → supervisor
- 2026-12-19T00:57:40Z attach spec docs/specs/monorepo-plugin-install.md by worker:f1f8d80a
- 2026-12-19T00:57:40Z plan research=none test=unit acceptance by worker:f1f8d80a
- 2026-12-19T00:57:40Z claim (from new) by task-loop:ANT-65 (session f1f8d80a…)
- 2026-12-19T00:57:52Z stage explore by task-loop:ANT-65
- 2026-12-19T00:58:35Z stage implement by task-loop:ANT-65
- 2026-12-19T01:02:33Z stage write-tests by task-loop:ANT-65
- 2026-12-19T01:05:08Z stage run-tests by task-loop:ANT-65
- 2026-12-19T01:07:43Z stage write-tests by task-loop:ANT-65
- 2026-12-19T01:09:33Z stage run-tests by task-loop:ANT-65
- 2026-12-19T01:13:23Z stage write-tests by task-loop:ANT-65
- 2026-12-19T01:13:39Z stage run-tests by task-loop:ANT-65
- 2026-12-19T01:16:03Z stage deliver by task-loop:ANT-65
- 2026-12-19T01:16:03Z deliver by task-loop:ANT-65
- 2026-12-19T01:16:09Z close --done by worker:f1f8d80a: skills install/remove/list, init --skills, migrate, doctor checks; Go suite green; smoke: 10 skills rendered, only agent types and plugin-only refs stay qualified
