---
title: 'Monorepo wave 7: Docs and agent instructions for the monorepo'
value: Part of moving Anthill into one monorepo with plugin-installed skills and a CLI init/fallback install step.
status: done
dispatch: proposed
priority: normal
reporter: supervisor
research: none
spec: docs/specs/monorepo-plugin-install.md
test: [manual]
created-at: "2026-12-19T00:09:04Z"
claimed-at: "2026-12-19T01:40:39Z"
claimed-by: task-loop:ANT-68
session: f1f8d80a-fe78-49e6-9042-751f0b4d5eb5
delivered-at: "2026-12-19T01:45:54Z"
closed-at: "2026-12-19T01:45:59Z"
---

## Description
Wave 7 of the monorepo + plugin-installed-skills mission (user mission 2026-12-19). Scope, commands, files, tests and acceptance checks are specified in docs/specs/monorepo-plugin-install.md section B5 Wave 7; dependencies per its wave table B9. Execute exactly that section; the spec is the contract.

## Acceptance
- Every relative link in the edited files resolves; the check used (`lychee --offline` or a grep-and-test-path loop) and its output are recorded in the work directory.
- `grep -rn "anthill sync\|anthill scaffold\|anthill-claude@anthill-claude\|Dwight-D/anthill-cli"` over the edited files hits only the CHANGELOG migration section.
- Root README.md, BOOTSTRAP.md, anthill-fw/INSTALLATION.md, the three CLAUDE.md files, anthill-cli README and docs, the harness prose and the root CHANGELOG 0.16.0 entry cover the content listed in spec B5 Wave 7; the report states whether anthill-fw/README.md was kept or folded.
- G-go passes at the root (docs embedded in the CLI still build).

## Triage

## Plan

## Evidence
**2026-12-19T01:45:54Z** — task-loop:ANT-68
.anthill/backlog/work/ANT-68/evidence.md: build exit 0, acceptance 4 passed
# Evidence — ANT-68
Path: trivial

## Build gate (implementer, api.md)
`go build . ./anthill-cli/... && go vet . ./anthill-cli/... && test -z "$(gofmt -l assets.go anthill-cli)"` exit 0

## Commits
946a12f

## Acceptance checks
1. passed: python link loop over the 12 edited files, exit 0, "checked 29 relative links; broken 0" (link-check.txt).
2. passed: grep over edited files; hits only in CHANGELOG.md (grep-check.txt).
3. passed: content covered; anthill-fw/README.md absent and not created (folded into root README).
4. passed: G-go build gate exit 0.

## Log
- 2026-12-19T00:09:04Z new by worker:f1f8d80a
- 2026-12-19T00:09:05Z reporter: worker → supervisor
- 2026-12-19T01:40:36Z attach spec docs/specs/monorepo-plugin-install.md by worker:f1f8d80a
- 2026-12-19T01:40:36Z plan research=none test=manual acceptance by worker:f1f8d80a
- 2026-12-19T01:40:39Z claim (from new) by task-loop:ANT-68 (session f1f8d80a…)
- 2026-12-19T01:40:49Z stage explore by task-loop:ANT-68
- 2026-12-19T01:41:12Z stage implement by task-loop:ANT-68
- 2026-12-19T01:45:54Z stage deliver by task-loop:ANT-68
- 2026-12-19T01:45:54Z deliver by task-loop:ANT-68
- 2026-12-19T01:45:59Z close --done by worker:f1f8d80a: Docs rebuilt for monorepo + plugin install; 29 relative links resolve; stale terms only in CHANGELOG migration section; anthill-fw/README folded into root README
