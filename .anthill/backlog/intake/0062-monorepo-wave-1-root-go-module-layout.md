---
title: 'Monorepo wave 1: Root Go module, layout and embedded assets'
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
claimed-at: "2026-12-19T00:15:28Z"
claimed-by: task-loop:ANT-62
session: f1f8d80a-fe78-49e6-9042-751f0b4d5eb5
---

## Description
Wave 1 of the monorepo + plugin-installed-skills mission (user mission 2026-12-19). Scope, commands, files, tests and acceptance checks are specified in docs/specs/monorepo-plugin-install.md section B5 Wave 1; dependencies per its wave table B9. Execute exactly that section; the spec is the contract.

## Acceptance
- G-go passes at the repository root: `go build . ./anthill-cli/...`, `go vet . ./anthill-cli/...`, `gofmt -l assets.go anthill-cli` prints nothing, `go test -count=1 . ./anthill-cli/...` exit 0 (spec docs/specs/monorepo-plugin-install.md B5).
- G-plugin passes in `anthill-claude/`: `node --test tests/`, `claude plugin validate .`, `claude plugin test .` exit 0.
- `assets_test.go` covers the cases listed under "Tests" in spec B5 Wave 1 (skills list, no dot segment in Template(), PluginManifest semver, no stray `.claude/skills` or `.anthill` directories, dot-mapping bootstrap unit test).
- The path-mapped `diff -r` of the moved template plus skills against the vendored copy, run before its deletion, printed nothing; its output is recorded in the work directory.
- The CLI payload is byte-identical to the pre-wave payload (existing scaffold/sync/init tests green unchanged).
- [controller] After push: `go install github.com/Dwight-D/anthill/anthill-cli/cmd/anthill@<pushed SHA>` from a temp dir with GOPROXY=direct, and `<temp>/anthill version` succeed.

## Triage

## Plan

## Evidence

## Log
- 2026-12-19T00:09:04Z new by worker:f1f8d80a
- 2026-12-19T00:09:04Z reporter: worker → supervisor
- 2026-12-19T00:15:27Z attach spec docs/specs/monorepo-plugin-install.md by worker:f1f8d80a
- 2026-12-19T00:15:27Z plan research=none test=unit acceptance by worker:f1f8d80a
- 2026-12-19T00:15:28Z claim (from new) by task-loop:ANT-62 (session f1f8d80a…)
- 2026-12-19T00:15:55Z stage explore by task-loop:ANT-62
