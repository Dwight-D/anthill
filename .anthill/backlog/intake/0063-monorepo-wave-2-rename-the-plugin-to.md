---
title: 'Monorepo wave 2: Rename the plugin to anthill; qualified skill references'
value: Part of moving Anthill into one monorepo with plugin-installed skills and a CLI init/fallback install step.
status: in-progress
dispatch: proposed
priority: normal
reporter: supervisor
research: none
spec: docs/specs/monorepo-plugin-install.md
test: [unit]
created-at: "2026-12-19T00:09:04Z"
claimed-at: "2026-12-19T00:25:05Z"
claimed-by: task-loop:ANT-63
session: f1f8d80a-fe78-49e6-9042-751f0b4d5eb5
---

## Description
Wave 2 of the monorepo + plugin-installed-skills mission (user mission 2026-12-19). Scope, commands, files, tests and acceptance checks are specified in docs/specs/monorepo-plugin-install.md section B5 Wave 2; dependencies per its wave table B9. Execute exactly that section; the spec is the contract.

## Acceptance
- G-plugin passes in `anthill-claude/` (`node --test tests/`, `claude plugin validate .`, `claude plugin test .`), G-mkt passes at the root (`claude plugin validate .`), and G-go passes at the root (spec docs/specs/monorepo-plugin-install.md B5).
- `tests/skills.spec.mjs` exists and checks the four rules listed under "Tests" in spec B5 Wave 2; `tests/agents.spec.mjs` and `tests/task-loop.spec.mjs` assert the `anthill:` names.
- `grep -rn "anthill-claude:"` over md/js/mjs/tsx/ts/json in `anthill-claude` and `.claude-plugin` hits only test fixtures, history assertions and CHANGELOGs.
- `claude plugin validate .` accepts the chosen install-mode frontmatter key (`metadata.anthill-install`, or the spec's stated fallback), and the choice is recorded in the work directory.
- The plugin's name is `anthill` in `anthill-claude/.claude-plugin/plugin.json` and the root `.claude-plugin/marketplace.json` lists it from `./anthill-claude`.

## Triage

## Plan

## Evidence

## Log
- 2026-12-19T00:09:04Z new by worker:f1f8d80a
- 2026-12-19T00:09:05Z reporter: worker → supervisor
- 2026-12-19T00:25:05Z attach spec docs/specs/monorepo-plugin-install.md by worker:f1f8d80a
- 2026-12-19T00:25:05Z plan research=none test=unit acceptance by worker:f1f8d80a
- 2026-12-19T00:25:05Z claim (from new) by task-loop:ANT-63 (session f1f8d80a…)
