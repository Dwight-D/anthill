---
title: 'Monorepo wave 6: One version, one release, CI, CLI version-check hook'
value: Part of moving Anthill into one monorepo with plugin-installed skills and a CLI init/fallback install step.
status: done
dispatch: proposed
priority: normal
reporter: supervisor
research: none
spec: docs/specs/monorepo-plugin-install.md
test: [unit]
created-at: "2026-12-19T00:09:04Z"
claimed-at: "2026-12-19T01:25:10Z"
claimed-by: task-loop:ANT-67
session: f1f8d80a-fe78-49e6-9042-751f0b4d5eb5
closed-at: "2026-12-19T01:40:19Z"
---

## Description
Wave 6 of the monorepo + plugin-installed-skills mission (user mission 2026-12-19). Scope, commands, files, tests and acceptance checks are specified in docs/specs/monorepo-plugin-install.md section B5 Wave 6; dependencies per its wave table B9. Execute exactly that section; the spec is the contract.

## Acceptance
- G-go, G-plugin (plus `node --check` of `anthill-claude/hooks/scripts/*.mjs`) and G-mkt pass (spec docs/specs/monorepo-plugin-install.md B5 header).
- `version.Version` is parsed from the plugin manifest, equals it and is semver (`version_test.go`).
- `anthill-claude/hooks/scripts/cli-version.mjs` is registered in `hooks/hooks.json` per A7 and `tests/cli-version.spec.mjs` covers stub `anthill` binaries (missing, older, equal, newer, garbage output, timeout) and projects with and without `.anthill/`, asserting JSON shape and silence.
- `tools/release.ps1` implements spec A8 (reading backlog ANT-6 and ANT-26 first); `tools/release.ps1 -Version 0.16.0 -DryRun` runs preflight and gates, prints the planned edits and leaves `git status` unchanged; `anthill-cli/tools/release.ps1` and `.claude/skills/release-plugin/` are deleted; `.claude/skills/release/SKILL.md` drives the new script.
- `.github/workflows/ci.yml` has the `go` and `plugin` jobs per A8.

## Triage

## Plan

## Evidence

## Log
- 2026-12-19T00:09:04Z new by worker:f1f8d80a
- 2026-12-19T00:09:05Z reporter: worker → supervisor
- 2026-12-19T01:25:10Z attach spec docs/specs/monorepo-plugin-install.md by worker:f1f8d80a
- 2026-12-19T01:25:10Z plan research=none test=unit acceptance by worker:f1f8d80a
- 2026-12-19T01:25:10Z claim (from new) by task-loop:ANT-67 (session f1f8d80a…)
- 2026-12-19T01:25:27Z stage explore by task-loop:ANT-67
- 2026-12-19T01:25:52Z stage implement by task-loop:ANT-67
- 2026-12-19T01:32:38Z stage write-tests by task-loop:ANT-67
- 2026-12-19T01:33:39Z stage run-tests by task-loop:ANT-67
- 2026-12-19T01:37:19Z block by worker:f1f8d80a: run-tests environment: dry-run preflight saw the item file dirty; controller re-runs
- 2026-12-19T01:40:19Z close --done (from blocked) by worker:f1f8d80a: Version from plugin manifest; cli-version hook + tests; unified release.ps1 (controller dry-run 0.16.0: gates pass, planned edits printed, tree unchanged); CI go+plugin jobs; Go + node 391 + plugin 34 green
