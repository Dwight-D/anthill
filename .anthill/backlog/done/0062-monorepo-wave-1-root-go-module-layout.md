---
title: 'Monorepo wave 1: Root Go module, layout and embedded assets'
value: Part of moving Anthill into one monorepo with plugin-installed skills and a CLI init/fallback install step.
status: done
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
delivered-at: "2026-12-19T00:24:22Z"
closed-at: "2026-12-19T00:24:47Z"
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
**2026-12-19T00:24:22Z** — task-loop:ANT-62
.anthill/backlog/work/ANT-62/evidence.md: tests pass, acceptance 5 passed, 1 pending (controller: 1)
# Evidence — ANT-62

Path: tested

## Build gate (implementer, api.md)
`go build . ./anthill-cli/... && go vet . ./anthill-cli/... && test -z "$(gofmt -l assets.go anthill-cli)"` exit 0 (no output). `claude plugin validate .` in anthill-claude/: "Validation passed with warnings".

## Compile gate (test-writer, tests.md)
`go vet . ./anthill-cli/...` exit 0; `gofmt -l assets.go assets_test.go anthill-cli` printed nothing.

## Tests (test-writer, tests.md)

### Cases
1. TestSkillsHoldSkillMD: Skills() has non-empty SKILL.md for each of the 13 named skills -> spec B5 wave 1 Tests (skills list), acceptance line 3.
2. TestTemplateHasNoDotSegments: no Template() path segment starts with `.`, template non-empty -> spec Tests, acceptance 3.
3. TestPluginManifestSemver: PluginManifest parses, `version` is semver -> spec Tests, acceptance 3.
4. TestRepositoryTreeLayout: tree walk (skip .git, node_modules, anthill-factory, root .anthill) has no `.claude/skills` other than root's and no `.anthill` outside anthill-cli/test/testdata/ -> spec Tests, acceptance 3.
5. TestDotMap: dot-X segment mapping, bare `dot-` unmapped, non-segment prefixes untouched -> spec Tests (dot-mapping unit test), api.md edge case.
6. TestTemplateFSPayloadPaths: payload has .anthill, .gitignore, .claude/skills/{autonomous,sync}/SKILL.md, no unmapped dot- top-level -> acceptance 5 (payload paths unchanged).


### Files
- assets_test.go (new)
- anthill-cli/internal/bootstrap/dotmap_test.go (new)


### Recipe
unit: Go (root) `go test -count=1 . ./anthill-cli/...` (new tests: TestSkillsHoldSkillMD, TestTemplateHasNoDotSegments, TestPluginManifestSemver, TestRepositoryTreeLayout, TestDotMap, TestTemplateFSPayloadPaths); anthill-claude/ `node --test tests/` then `claude plugin test .`.


## Test results (test-runner: test-report.md)

Result: pass


- unit (Go): `go test -count=1 . ./anthill-cli/...`, exit 0, passed 514, failed 0, skipped 0 (counted from `go test -v` output; 9 packages ok)
- unit (plugin): `node --test tests/`, exit 0, passed 360, failed 0, skipped 0
- unit (plugin): `claude plugin test .`, exit 0, passed 34, failed 0, skipped 0


## Acceptance checks (test-runner, test-report.md)

1. passed. Command: `go build . ./anthill-cli/... && go vet . ./anthill-cli/... && test -z "$(gofmt -l assets.go anthill-cli)" && go test -count=1 . ./anthill-cli/...`, exit 0, cases none. Tail: build, vet and gofmt printed nothing; `ok github.com/Dwight-D/anthill` and all anthill-cli packages ok.
2. passed. Command: `cd anthill-claude && node --test tests/ && claude plugin validate . && claude plugin test .`, exit 0, cases none. Tail: `# pass 360`, `Validation passed with warnings`, ` 34 pass / 0 fail / Ran 34 tests across 2 files.`
3. passed. Command: recipe run `go test -count=1 . ./anthill-cli/...`, exit 0, cases [1, 2, 3, 4, 5]. Tail: `--- PASS: TestSkillsHoldSkillMD`, `--- PASS: TestTemplateHasNoDotSegments`, `--- PASS: TestPluginManifestSemver`, `--- PASS: TestRepositoryTreeLayout`, `--- PASS: TestDotMap`; `ok github.com/Dwight-D/anthill/anthill-cli/internal/bootstrap`.
4. passed. Command: `cat .anthill/backlog/work/ANT-62/diff-proof.txt`, exit 0, cases none. Tail: template section `(no output: identical)`; all ten skill diffs `exit 0`; file-set comparison lists the same ten SKILL.md files.
5. passed. Command: recipe run `go test -count=1 . ./anthill-cli/...`, exit 0, cases [6]. Tail: `--- PASS: TestTemplateFSPayloadPaths`; existing scaffold, sync and init tests in `internal/bootstrap`, `internal/backlog` and `anthill-cli/test` PASS unchanged.
6. pending. Owner: controller. Reason: runs only after push (go install from pushed SHA).


## Commits (from api.md and tests.md)
### api.md
d7796a5

### tests.md
(see git log, "ANT-62: tests")

## Log
- 2026-12-19T00:09:04Z new by worker:f1f8d80a
- 2026-12-19T00:09:04Z reporter: worker → supervisor
- 2026-12-19T00:15:27Z attach spec docs/specs/monorepo-plugin-install.md by worker:f1f8d80a
- 2026-12-19T00:15:27Z plan research=none test=unit acceptance by worker:f1f8d80a
- 2026-12-19T00:15:28Z claim (from new) by task-loop:ANT-62 (session f1f8d80a…)
- 2026-12-19T00:15:55Z stage explore by task-loop:ANT-62
- 2026-12-19T00:16:19Z stage implement by task-loop:ANT-62
- 2026-12-19T00:19:10Z stage write-tests by task-loop:ANT-62
- 2026-12-19T00:19:43Z stage run-tests by task-loop:ANT-62
- 2026-12-19T00:22:07Z stage implement by task-loop:ANT-62
- 2026-12-19T00:22:17Z stage run-tests by task-loop:ANT-62
- 2026-12-19T00:24:22Z stage deliver by task-loop:ANT-62
- 2026-12-19T00:24:22Z deliver by task-loop:ANT-62
- 2026-12-19T00:24:47Z close --done by worker:f1f8d80a: Wave 1 landed (d7796a5, 0cf6891): root module, plugin skills, dot- template; Go 514 + node 360 + plugin 34 pass; go install @0cf6891 via GOPROXY=direct works
