---
title: 'Monorepo wave 2: Rename the plugin to anthill; qualified skill references'
value: Part of moving Anthill into one monorepo with plugin-installed skills and a CLI init/fallback install step.
status: done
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
delivered-at: "2026-12-19T00:37:36Z"
closed-at: "2026-12-19T00:37:36Z"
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
**2026-12-19T00:37:36Z** — task-loop:ANT-63
.anthill/backlog/work/ANT-63/evidence.md: tests pass, acceptance 5 passed
# Evidence — ANT-63

Path: tested

## Build gate (implementer, api.md)

## Build gate
`claude plugin validate .` in `anthill-claude/` and at root: exit 0 (passed with warnings). Go: `go build . ./anthill-cli/... && go vet . ./anthill-cli/... && test -z "$(gofmt -l assets.go anthill-cli)"`: exit 0.

## Compile gate (test-writer, tests.md)

## Compile gate
`node --check` on the three files, then `claude plugin validate .` in anthill-claude/: exit 0 (Validation passed with warnings).

## Tests (test-writer, tests.md)

### Cases
1. agents.spec: worker agents (coder, thinker, researcher) preload `anthill:autonomous`; explorer preloads `anthill:worker-explore`; worker frame text names `anthill:autonomous` and `/anthill:autonomous` or `/autonomous` -> Acceptance 2, spec A4.
2. task-loop.spec: every agentType asserted as `anthill:<type>`; shipped-agent check strips `anthill:` -> Acceptance 2, spec B5 Wave 2.
3. skills.spec: each of the twelve skills (all but `sync`) has `metadata.anthill-install` in {project, plugin-only} -> Acceptance 2, 4, spec A3.
4. skills.spec: explore and worker-explore are `plugin-only`, the rest `project` -> spec A3 table.
5. skills.spec: no bare slash invocation `/<skill>` without `anthill:` in skill text -> Acceptance 2.
6. skills.spec: every `anthill:<x>` token in skills and agents names a skill, agent file or workflow file -> Acceptance 2.
7. skills.spec: agent `skills:` entries are `anthill:`-qualified plugin skills or `xlsx` -> Acceptance 2.
8. skills.spec: plugin.json name is `anthill` -> Acceptance 5.

### Files
- anthill-claude/tests/agents.spec.mjs (modified)
- anthill-claude/tests/task-loop.spec.mjs (modified)
- anthill-claude/tests/skills.spec.mjs (new)

### Recipe
unit: `anthill-claude/`: `node --test tests/` then `claude plugin test .` (no arguments); Go root: `go test -count=1 . ./anthill-cli/...`.

## Test results (test-runner: your own Result line and Runs section)

Result: pass

### Runs

| # | Recipe | Command | Exit | Passed | Failed | Skipped |
|---|--------|---------|------|--------|--------|---------|
| 1 | unit (anthill-claude/) | `node --test tests/` | 0 | 378 | 0 | 0 |
| 2 | unit (anthill-claude/) | `claude plugin test .` | 0 | 34 | 0 | 0 |
| 3 | unit (root) | `go test -count=1 . ./anthill-cli/...` | 0 | 9 packages ok | 0 | 2 packages with no test files |

## Acceptance checks (test-runner, test-report.md)

## Acceptance checks

1. [passed] G-plugin passes in `anthill-claude/` (`node --test tests/`, `claude plugin validate .`, `claude plugin test .`), G-mkt passes at the root (`claude plugin validate .`), and G-go passes at the root (spec docs/specs/monorepo-plugin-install.md B5).
   - command: `node --test tests/` (anthill-claude/, run 1); `claude plugin validate .` (anthill-claude/); `claude plugin test .` (anthill-claude/, run 2); `claude plugin validate .` (root); `go test -count=1 . ./anthill-cli/...` (root, run 3)
   - exit code: 0 for all five commands
   - cases: none named in tests.md for this line
   - tail: `ℹ tests 378 / ℹ pass 378 / ℹ fail 0`; `34 pass / 0 fail`; `✔ Validation passed with warnings` (anthill-claude/); `✔ Validation passed` (root); `ok github.com/Dwight-D/anthill ... ok .../anthill-cli/test`

2. [passed] `tests/skills.spec.mjs` exists and checks the four rules listed under "Tests" in spec B5 Wave 2; `tests/agents.spec.mjs` and `tests/task-loop.spec.mjs` assert the `anthill:` names.
   - command: `node --test tests/` (anthill-claude/, run 1; recorded from that run)
   - exit code: 0
   - cases: 1, 2, 3, 5, 6, 7
   - tail: `ℹ tests 378 / ℹ pass 378 / ℹ fail 0`; `✔ twelve skills besides sync exist`; `✔ no bare slash invocation of a plugin skill (must be /anthill:<skill>)`; `✔ agent skills entries are anthill:-qualified or external (xlsx)`; `✔ plugin manifest is named anthill`; file present at anthill-claude/tests/skills.spec.mjs (3774 bytes); `anthill:` occurrences: agents.spec.mjs 5, task-loop.spec.mjs 13

3. [passed] `grep -rn "anthill-claude:"` over md/js/mjs/tsx/ts/json in `anthill-claude` and `.claude-plugin` hits only test fixtures, history assertions and CHANGELOGs.
   - command: `grep -rn "anthill-claude:" --include=*.md --include=*.js --include=*.mjs --include=*.tsx --include=*.ts --include=*.json anthill-claude .claude-plugin`
   - exit code: 0 (matches found)
   - cases: none named in tests.md for this line
   - tail: all hits in allowed locations only:
     - anthill-claude/CHANGELOG.md:40, :55, :61 (CHANGELOG)
     - anthill-claude/tests/fixtures/now-pane/list-active.3.json:4, list-active.json:4, list-all.json:4, show-ANT-5.json:3 (test fixtures)
     - no hits under `.claude-plugin/`

4. [passed] `claude plugin validate .` accepts the chosen install-mode frontmatter key (`metadata.anthill-install`, or the spec's stated fallback), and the choice is recorded in the work directory.
   - command: `claude plugin validate .` (anthill-claude/)
   - exit code: 0
   - cases: none named in tests.md for this line
   - tail: `Validating plugin manifest: E:\Dev\frameworks\anthill\anthill-claude\.claude-plugin\plugin.json` ... `✔ Validation passed with warnings`. No error for `metadata.anthill-install`. Choice recorded in `.anthill/backlog/work/ANT-63/api.md` Summary: "`claude plugin validate .` accepts the `metadata.anthill-install` key ... so the spec's top-level fallback is not used."

5. [passed] The plugin's name is `anthill` in `anthill-claude/.claude-plugin/plugin.json` and the root `.claude-plugin/marketplace.json` lists it from `./anthill-claude`.
   - command: `node -e` reading `./anthill-claude/.claude-plugin/plugin.json` and `./.claude-plugin/marketplace.json`
   - exit code: 0
   - cases: 8
   - tail: `plugin name: anthill`; `[{"name":"anthill","source":"./anthill-claude"}]`

## Commits (from api.md and tests.md)

## Commits
a4759e3

## Commits
2e4b3d0

## Log
- 2026-12-19T00:09:04Z new by worker:f1f8d80a
- 2026-12-19T00:09:05Z reporter: worker → supervisor
- 2026-12-19T00:25:05Z attach spec docs/specs/monorepo-plugin-install.md by worker:f1f8d80a
- 2026-12-19T00:25:05Z plan research=none test=unit acceptance by worker:f1f8d80a
- 2026-12-19T00:25:05Z claim (from new) by task-loop:ANT-63 (session f1f8d80a…)
- 2026-12-19T00:25:17Z stage explore by task-loop:ANT-63
- 2026-12-19T00:25:59Z stage implement by task-loop:ANT-63
- 2026-12-19T00:27:29Z stage write-tests by task-loop:ANT-63
- 2026-12-19T00:28:19Z stage run-tests by task-loop:ANT-63
- 2026-12-19T00:31:15Z stage implement by task-loop:ANT-63
- 2026-12-19T00:31:27Z stage write-tests by task-loop:ANT-63
- 2026-12-19T00:31:38Z stage run-tests by task-loop:ANT-63
- 2026-12-19T00:34:07Z stage escalated by task-loop:ANT-63
- 2026-12-19T00:34:16Z work --clear test-report by worker:f1f8d80a
- 2026-12-19T00:34:29Z stage run-tests by task-loop:ANT-63
- 2026-12-19T00:37:36Z stage deliver by task-loop:ANT-63
- 2026-12-19T00:37:36Z deliver by task-loop:ANT-63
- 2026-12-19T00:37:36Z close --done by worker:f1f8d80a: Plugin renamed anthill; qualified skill refs; node 378 + plugin 34 + Go green; root marketplace validates
