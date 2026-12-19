---
title: 'Monorepo wave 4: Project-copy skills (anthill skills) and anthill migrate'
value: Part of moving Anthill into one monorepo with plugin-installed skills and a CLI init/fallback install step.
status: in-progress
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

## Log
- 2026-12-19T00:09:04Z new by worker:f1f8d80a
- 2026-12-19T00:09:05Z reporter: worker → supervisor
- 2026-12-19T00:57:40Z attach spec docs/specs/monorepo-plugin-install.md by worker:f1f8d80a
- 2026-12-19T00:57:40Z plan research=none test=unit acceptance by worker:f1f8d80a
- 2026-12-19T00:57:40Z claim (from new) by task-loop:ANT-65 (session f1f8d80a…)
