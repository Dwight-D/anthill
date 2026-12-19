---
title: 'Monorepo wave 3: anthill init installs the template; scaffold and sync retire'
value: Part of moving Anthill into one monorepo with plugin-installed skills and a CLI init/fallback install step.
status: done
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
delivered-at: "2026-12-19T00:57:28Z"
closed-at: "2026-12-19T00:57:28Z"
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
**2026-12-19T00:57:28Z** — task-loop:ANT-64
.anthill/backlog/work/ANT-64/evidence.md: tests pass, acceptance 5 passed
# Evidence — ANT-64

Path: tested

## Build gate
`go build . ./anthill-cli/... && go vet . ./anthill-cli/... && test -z "$(gofmt -l assets.go anthill-cli)"`: build exit 0, gofmt clean; vet fails only on existing test files: `vet.exe: anthill-cli\internal\bootstrap\bootstrap_test.go:83:18: undefined: StampFramework`.
`node --check anthill-claude/hooks/scripts/*.mjs`: exit 0. `node --check anthill-claude/workflows/task-loop.js`: fails "Illegal return statement" (top-level return; file untouched by this wave).

## Compile gate
`go vet . ./anthill-cli/...` exit 0; `gofmt -l assets.go anthill-cli` prints nothing.

## Tests (test-writer, tests.md)

## Cases
1. TestInitFreshInstall / TestInitTemplateFreshManifest: fresh install manifest, no skills/tools, installed-with stamped -> A6.1, acceptance 2.
2. TestInitIdempotent / TestInitTemplateIdempotent: re-run changes nothing -> acceptance 2 (idempotent).
3. TestInitKeepsDerivedFile / TestInitTemplateKeepsDerivedFile: derived kept, even with --force -> A6.1.
4. TestInitInvariantLegacyUpdated (raw + CRLF) / TestInitTemplateInvariantLegacyUpdated: pristine-legacy invariant updated -> acceptance 2.
5. TestInitInvariantEditedKeptUnlessForce / TestInitTemplateInvariantEditedKeptUnlessForce: edited invariant kept (locally edited, exit 0), --force overwrites -> acceptance 2.
6. TestMergeGitignoreReplacesBlock / TestInitGitignoreOutcomes / TestInitTemplateGitignoreOldMarkerReplaced / TestInitTemplateAppendsExistingGitignore / TestInitTemplateOutsideGit: old-marker block replaced, append, skip outside git -> acceptance 2.
7. TestInitClaudeTemplateOnlyOnFreshInstall / TestInitTemplateClaudeTemplateOnlyFresh -> A6.1.
8. TestInitDryRunWritesNothing / TestInitTemplateDryRun, TestInitWorkstreams, TestInitPartialApply, TestInitTemplateInvalidPrefixExit2 -> A6.1.
9. TestRetiredStubsExit2 (scaffold, sync hidden, exit 2, messages), TestVersionVerbShape (`anthill <v>`, json {"version"}) -> acceptance 3.
10. legacy: TestMatchRaw, TestMatchCRLFNormalised, TestMatchUnknownIsEdited, TestKnownAndPaths, TestBlobsTableShape, TestBlobHashKnownVectors -> acceptance 4 (A6.6).
11. TestStampMarkerAndRead, TestFrameworkInvariantFilesAreValid, TestCheckInvariantFilesStates, TestCheckSkillCopies -> spec Wave 3 framework.go/integrity.
12. Doctor: TestDoctorEditedInvariantFileInfo, TestDoctorLegacyInvariantFileStrict, TestDoctorMissingInvariantFileStrict, TestDoctorSkillsPluginMode, TestDoctorNoSyncStatus, TestDoctorGreenOnDerivedInstall -> A6.4.
13. assets_test: skill set is twelve (sync deleted) -> acceptance 3.
14. TestNewOnFreshTreeStampsSchema: init fills key-prefix, never replaces a real one -> A6.1.

## Files
- anthill-cli/internal/bootstrap/{bootstrap_test.go, scaffold_regression_test.go, doctor_falsepos_test.go, dotmap_test.go} (modified)
- anthill-cli/internal/bootstrap/legacy/legacy_test.go (new); anthill-cli/internal/bootstrap/testdata/legacy-anthill-README.md (fixture: pre-wave-3 .anthill/README.md, a listed legacy blob)
- anthill-cli/test/init_template_test.go (git mv from scaffold_test.go, rewritten); bootstrap_helpers_test.go, init_doctor_test.go, doctor_integrity_test.go, version_test.go, doctor_derivation_test.go, validate_test.go (modified; the last two were not on the BROKEN list but asserted retired behaviour and referenced removed helpers)
- anthill-cli/test/sync_test.go, version_ref_test.go (deleted per spec); assets_test.go (modified)
- doctor_falsepos_test.go: TestAutonomousByteExact and bootstrap_test.go autonomous tests removed (skills are no longer in the embedded template payload).

## Recipe
unit: Go (root) `go test -count=1 . ./anthill-cli/...`; new tests named above.

## Test results (test-runner: test-report.md)

Result: pass

## Runs

| Recipe | Command | Exit | Passed | Failed | Skipped |
|---|---|---|---|---|---|
| unit (Go root) | `go test -count=1 . ./anthill-cli/...` | 0 | 11 packages ok | 0 | 0 (3 packages without test files) |
| unit (plugin) | `node --test tests/` (in anthill-claude) | 0 | 378 | 0 | 0 |
| unit (plugin) | `claude plugin test .` (in anthill-claude) | 0 | 34 | 0 | 0 |


## Acceptance checks

1. [passed] G-go passes at the root and G-plugin passes in anthill-claude/, including node --check of hooks/scripts/*.mjs — command: `go build . ./anthill-cli/... && go vet . ./anthill-cli/... && test -z "$(gofmt -l assets.go anthill-cli)" && (cd anthill-claude && claude plugin validate .) && (cd anthill-claude && for f in hooks/scripts/*.mjs; do node --check "$f" || exit 1; done)`; exit code 0; cases: none; tail: `✔ Validation passed with warnings` (plugin validate); node --check printed no failures; vet/gofmt clean.
2. [passed] `anthill init` behaves per spec A6.1 (without --skills), idempotent, derived files kept, invariant legacy updated, edited kept unless --force, old-marker .gitignore block replaced; covered by test/init_template_test.go — command: `go test -count=1 . ./anthill-cli/...` (recipe run); exit code 0; cases: 1, 2, 4, 5, 6; tail: `ok  	github.com/Dwight-D/anthill/anthill-cli/test	73.179s`.
3. [passed] scaffold and sync are hidden stubs exiting 2; version prints no template ref; TemplateRef/TemplateRepo/sync.go gone; anthill-claude/skills/sync/ deleted — command: `go test -count=1 . ./anthill-cli/...` (recipe run); exit code 0; cases: 9, 13; tail: `ok  	github.com/Dwight-D/anthill/anthill-cli/test	73.179s`.
4. [passed] Legacy blob table (legacy/blobs.txt, legacy/gen.sh) and lookup exist per A6.6; unit tests for raw, CRLF-normalised and unknown -> edited — command: `go test -count=1 . ./anthill-cli/...` (recipe run); exit code 0; cases: 10; tail: `ok  	github.com/Dwight-D/anthill/anthill-cli/internal/bootstrap/legacy	0.471s`.
5. [passed] Template text and anthill-fw/CLI_SPEC.md describe skills as coming from the plugin or project copies; no `anthill sync` or `.claude/skills/` in anthill-fw/template — command: `grep -rn "anthill sync\|\.claude/skills/" anthill-fw/template; echo $?`; exit code 1 (no matches, as the line requires); tail: `1`. CLI_SPEC.md lines 56, 112, 126 reference the plugin.


## Commits
38d6dd6

## Commits
see git log (ANT-64: tests)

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
- 2026-12-19T00:54:01Z stage implement by task-loop:ANT-64
- 2026-12-19T00:54:30Z stage write-tests by task-loop:ANT-64
- 2026-12-19T00:54:52Z stage run-tests by task-loop:ANT-64
- 2026-12-19T00:57:28Z stage deliver by task-loop:ANT-64
- 2026-12-19T00:57:28Z deliver by task-loop:ANT-64
- 2026-12-19T00:57:28Z close --done by worker:f1f8d80a: init owns the template; scaffold/sync retired to stubs; legacy blob table; Go + plugin suites green
