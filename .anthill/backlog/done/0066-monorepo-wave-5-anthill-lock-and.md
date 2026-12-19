---
title: 'Monorepo wave 5: anthill lock and anthill supervise'
value: Part of moving Anthill into one monorepo with plugin-installed skills and a CLI init/fallback install step.
status: done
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
delivered-at: "2026-12-19T01:24:57Z"
closed-at: "2026-12-19T01:24:57Z"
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
**2026-12-19T01:24:57Z** — task-loop:ANT-66
.anthill/backlog/work/ANT-66/evidence.md: tests pass, acceptance 4 passed
# Evidence — ANT-66

Path: tested

## Build gate (implementer, api.md)
`go build . ./anthill-cli/... && go vet . ./anthill-cli/... && test -z "$(gofmt -l assets.go anthill-cli)"`: exit 0.
## Compile gate (test-writer, tests.md)
`go vet . ./anthill-cli/...` exit 0; `gofmt -l assets.go anthill-cli` printed nothing.
## Tests (test-writer, tests.md)
## Cases
Spec A6.7 / Wave 5 (acceptance line 2):
1. Key encoding relative path (`src/pkg/a.go` -> `src__pkg__a.go`) -> A6.7 layout.
2. Key encoding absolute path inside root -> A6.7 normalisation.
3. Key encoding backslash path -> A6.7 normalisation.
4. `.gitignore` (`*`, `!.gitignore`) written on first claim -> A6.7.
5. Claim by holder is idempotent (exit 0) and refreshes mtime -> A6.7.
6. Claim by other -> exit 5, prints holder -> A6.7.
7. Stale takeover with `ANTHILL_LOCK_STALE_MIN=0` -> exit 0, holder replaced.
8. Stale takeover by directory age (45 min > default 30) -> exit 0.
9. Release by holder -> exit 0, dir gone; release by other -> 5, lock kept; release absent -> 0.
10. Wrong arg count (claim/release/list) -> exit 2.
11. Lock dir created in bash-script layout is read (held, claimable and releasable by its holder).
12. `list` empty (text and `--json` `{"locks":[]}`), text one line per lock with `min`, `--json` entries file/holder/age_min.
13. `claim --json` fields (file, worker, outcome; holder, age_min on exit 5).
14. Root via `ANTHILL_ROOT`.

Spec A6.8 / Wave 5 (acceptance line 3):
15. `supervise --dry-run --json` argv without project skill -> `/anthill:supervisor <mission>`, `--autocompact 200k` default, env `ANTHILL_SUPERVISOR=1`, cwd = root.
16. Same with `.claude/skills/supervisor/SKILL.md` -> `/supervisor <mission>`.
17. `--autocompact 500k` override.
18. cwd = root when run from a subdirectory (walk-up).
19. `claude` not on PATH -> exit 6.

Not covered here: package-level unit tests of `internal/lock` (api.md lists no Go signatures); the same behaviours are exercised through the binary. Acceptance lines 1 and 4 are gate/grep checks, not test cases.

## Files
- anthill-cli/test/lock_supervise_test.go (new)

## Recipe
unit: Go (root) `go test -count=1 . ./anthill-cli/...`; tests written: `TestLock*`, `TestSupervise*` (package `anthill-cli/test`). Plugin side: `node --test tests/` then `claude plugin test .` in `anthill-claude/`, in full.

## Test results (test-runner: your own Result line and Runs section)

Result: pass

## Runs

- unit (Go, root): `go test -count=1 . ./anthill-cli/...` — exit 0. Packages: 13 ok, 0 FAIL. Per-test counts not reported at package level (see the verbose run below).
- Verbose lock/supervise run: `go test -count=1 -v -run 'TestLock|TestSupervise' ./anthill-cli/test/` — exit 0. passed 23 / failed 0 / skipped 0 (Lock 18, Supervise 5).
- unit (plugin, `anthill-claude/`): `node --test tests/` — exit 0. passed 378, failed 0, skipped 0.
- unit (plugin, `anthill-claude/`): `claude plugin test .` — exit 0. passed 34, failed 0.
- `node --check hooks/scripts/*.mjs` (anthill-claude/): `parse-anthill-command.mjs` exit 0, `session-link.mjs` exit 0, `supervisor-compact.mjs` exit 0.

## Acceptance checks (test-runner, test-report.md)

1. G-go passes at the root and G-plugin passes in `anthill-claude/` (spec B5 header), plus `node --check` of `anthill-claude/hooks/scripts/*.mjs` — status: passed
   - command: `go test -count=1 . ./anthill-cli/...` (G-go recipe run), exit 0; `node --test tests/` and `claude plugin test .` in `anthill-claude/`, exit 0 each; `node --check` on each of the 3 hook scripts, exit 0.
   - tail: `ok  	github.com/Dwight-D/anthill/anthill-cli/test	99.203s` / `pass 378` / ` 34 pass` / `check hooks/scripts/supervisor-compact.mjs 0`

2. `anthill lock claim|release|list` behaves per spec A6.7 (exit codes 0/5/2, `--json`, key encoding, stale takeover, `.gitignore`, reads the bash-script lock layout), covered by the unit and e2e tests listed under "Tests" in spec B5 Wave 5 — status: passed
   - cases: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14
   - command: `go test -count=1 . ./anthill-cli/...` (recipe run), exit 0; covering verbose run `go test -count=1 -v -run 'TestLock|TestSupervise' ./anthill-cli/test/`, exit 0, all 18 TestLock* PASS
   - tail: `--- PASS: TestLockClaimJSON (0.12s)` / `--- PASS: TestLockRootFromEnv (0.07s)` / `PASS` / `ok  	github.com/Dwight-D/anthill/anthill-cli/test	4.532s`

3. `anthill supervise` behaves per spec A6.8: `--dry-run --json` argv with and without a project `.claude/skills/supervisor/SKILL.md`, `ANTHILL_SUPERVISOR=1`, cwd = root, exit 6 when `claude` is not on PATH; covered by e2e tests — status: passed
   - cases: 15, 16, 17, 18, 19
   - command: `go test -count=1 -v -run 'TestLock|TestSupervise' ./anthill-cli/test/` (recipe run), exit 0; all 5 TestSupervise* PASS
   - tail: `--- PASS: TestSuperviseDryRunWithoutProjectSkill (0.06s)` / `--- PASS: TestSuperviseDryRunWithProjectSkill (0.08s)` / `--- PASS: TestSuperviseDryRunAutocompactFlag (0.07s)` / `--- PASS: TestSuperviseCwdIsRootFromSubdir (0.07s)` / `--- PASS: TestSuperviseClaudeAbsentExit6 (0.06s)`

4. `anthill-fw/template/tools/` is deleted and `grep -rn "filelock.sh\|tools/supervise" anthill-claude/skills anthill-fw/template anthill-fw/INSTALLATION.md anthill-fw/CLI_SPEC.md` prints nothing — status: passed
   - command: `ls anthill-fw/template/tools` → exit 2, `ls: cannot access 'anthill-fw/template/tools': No such file or directory`; `grep -rn "filelock.sh\|tools/supervise" anthill-claude/skills anthill-fw/template anthill-fw/INSTALLATION.md anthill-fw/CLI_SPEC.md` → exit 1, no output
   - tail: `ls: cannot access 'anthill-fw/template/tools': No such file or directory` / (grep: no output)

## Commits (from api.md and tests.md)
api.md:
0ba47a3

tests.md:
See below (committed path-scoped, `ANT-66:` prefix).

## Log
- 2026-12-19T00:09:04Z new by worker:f1f8d80a
- 2026-12-19T00:09:05Z reporter: worker → supervisor
- 2026-12-19T01:16:19Z attach spec docs/specs/monorepo-plugin-install.md by worker:f1f8d80a
- 2026-12-19T01:16:19Z plan research=none test=unit acceptance by worker:f1f8d80a
- 2026-12-19T01:16:19Z claim (from new) by task-loop:ANT-66 (session f1f8d80a…)
- 2026-12-19T01:16:31Z stage explore by task-loop:ANT-66
- 2026-12-19T01:16:57Z stage implement by task-loop:ANT-66
- 2026-12-19T01:18:22Z stage write-tests by task-loop:ANT-66
- 2026-12-19T01:19:29Z stage run-tests by task-loop:ANT-66
- 2026-12-19T01:21:54Z stage implement by task-loop:ANT-66
- 2026-12-19T01:22:15Z stage run-tests by task-loop:ANT-66
- 2026-12-19T01:24:57Z stage deliver by task-loop:ANT-66
- 2026-12-19T01:24:57Z deliver by task-loop:ANT-66
- 2026-12-19T01:24:57Z close --done by worker:f1f8d80a: anthill lock and supervise; template tools/ removed; Go + plugin suites green
