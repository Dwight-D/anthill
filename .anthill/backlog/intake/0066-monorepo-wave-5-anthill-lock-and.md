---
title: 'Monorepo wave 5: anthill lock and anthill supervise'
value: Part of moving Anthill into one monorepo with plugin-installed skills and a CLI init/fallback install step.
status: in-progress
dispatch: proposed
priority: normal
reporter: supervisor
research: none
spec: docs/specs/monorepo-plugin-install.md
test: [unit]
created-at: "2026-12-19T00:09:04Z"
claimed-at: "2026-12-19T01:16:19Z"
claimed-by: task-loop:ANT-66
session: f1f8d80a-fe78-49e6-9042-751f0b4d5eb5
---

## Description
Wave 5 of the monorepo + plugin-installed-skills mission (user mission 2026-12-19). Scope, commands, files, tests and acceptance checks are specified in docs/specs/monorepo-plugin-install.md section B5 Wave 5; dependencies per its wave table B9. Execute exactly that section; the spec is the contract.

## Acceptance
- G-go passes at the root and G-plugin passes in `anthill-claude/` (spec docs/specs/monorepo-plugin-install.md B5 header), plus `node --check` of `anthill-claude/hooks/scripts/*.mjs`.
- `anthill lock claim|release|list` behaves per spec A6.7 (exit codes 0/5/2, `--json`, key encoding, stale takeover, `.gitignore`, reads the bash-script lock layout), covered by the unit and e2e tests listed under "Tests" in spec B5 Wave 5.
- `anthill supervise` behaves per spec A6.8: `--dry-run --json` argv with and without a project `.claude/skills/supervisor/SKILL.md`, `ANTHILL_SUPERVISOR=1`, cwd = root, exit 6 when `claude` is not on PATH; covered by e2e tests.
- `anthill-fw/template/tools/` is deleted and `grep -rn "filelock.sh\|tools/supervise" anthill-claude/skills anthill-fw/template anthill-fw/INSTALLATION.md anthill-fw/CLI_SPEC.md` prints nothing.

## Triage

## Plan

## Evidence

## Log
- 2026-12-19T00:09:04Z new by worker:f1f8d80a
- 2026-12-19T00:09:05Z reporter: worker → supervisor
- 2026-12-19T01:16:19Z attach spec docs/specs/monorepo-plugin-install.md by worker:f1f8d80a
- 2026-12-19T01:16:19Z plan research=none test=unit acceptance by worker:f1f8d80a
- 2026-12-19T01:16:19Z claim (from new) by task-loop:ANT-66 (session f1f8d80a…)
