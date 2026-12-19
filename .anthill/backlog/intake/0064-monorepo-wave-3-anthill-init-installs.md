---
title: 'Monorepo wave 3: anthill init installs the template; scaffold and sync retire'
value: Part of moving Anthill into one monorepo with plugin-installed skills and a CLI init/fallback install step.
status: in-progress
stage: explore
dispatch: proposed
priority: normal
reporter: supervisor
research: none
spec: docs/specs/monorepo-plugin-install.md
test: [unit]
created-at: "2026-12-19T00:09:04Z"
claimed-at: "2026-12-19T00:52:20Z"
claimed-by: task-loop:ANT-64
session: f1f8d80a-fe78-49e6-9042-751f0b4d5eb5
---

## Description
Wave 3 of the monorepo + plugin-installed-skills mission (user mission 2026-12-19). Scope, commands, files, tests and acceptance checks are specified in docs/specs/monorepo-plugin-install.md section B5 Wave 3; dependencies per its wave table B9. Execute exactly that section; the spec is the contract.

## Acceptance
- G-go passes at the root and G-plugin passes in `anthill-claude/` (spec docs/specs/monorepo-plugin-install.md B5 header), including `node --check` of `anthill-claude/hooks/scripts/*.mjs` (workflow scripts are exempt: `workflows/task-loop.js` uses a top-level return by design).
- `anthill init` behaves per spec A6.1 (without `--skills`): installs the template only (no skills), is idempotent, keeps derived files, updates pristine-legacy invariant files and keeps edited ones unless `--force`, replaces the old-marker `.gitignore` block; covered by `test/init_template_test.go`.
- `scaffold` and `sync` are hidden stubs that exit 2; `anthill version` prints no template ref; `TemplateRef`, `TemplateRepo` and `sync.go` are gone; `anthill-claude/skills/sync/` is deleted.
- The legacy blob table (`legacy/blobs.txt`, `legacy/gen.sh`) and lookup exist per A6.6, with unit tests for raw and CRLF-normalised matches and unknown -> edited.
- Template text and `anthill-fw/CLI_SPEC.md` describe skills as coming from the plugin (or project copies); a grep for `anthill sync` and `.claude/skills/` in `anthill-fw/template` returns nothing.

## Triage

## Plan

## Evidence

## Log
- 2026-12-19T00:09:04Z new by worker:f1f8d80a
- 2026-12-19T00:09:05Z reporter: worker → supervisor
- 2026-12-19T00:37:51Z attach spec docs/specs/monorepo-plugin-install.md by worker:f1f8d80a
- 2026-12-19T00:37:51Z plan research=none test=unit acceptance by worker:f1f8d80a
- 2026-12-19T00:37:51Z claim (from new) by task-loop:ANT-64 (session f1f8d80a…)
- 2026-12-19T00:38:02Z stage explore by task-loop:ANT-64
- 2026-12-19T00:38:20Z stage implement by task-loop:ANT-64
- 2026-12-19T00:43:42Z stage write-tests by task-loop:ANT-64
- 2026-12-19T00:48:28Z stage run-tests by task-loop:ANT-64
- 2026-12-19T00:51:28Z stage implement by task-loop:ANT-64
- 2026-12-19T00:52:08Z block by worker:f1f8d80a: incomplete: no remaining waves named
- 2026-12-19T00:52:20Z claim (from blocked) by task-loop:ANT-64 (session f1f8d80a…)
- 2026-12-19T00:52:57Z stage explore by task-loop:ANT-64
