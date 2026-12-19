---
title: 'Task loop: delivery as a controller command after the script validates'
summary: task-loop delivery is a controllerCommands entry emitted after the script validates
value: No delivery the script disagrees with; removes deliver-only calls and the DELIVER yes/no prompt variants
workstream: framework
status: done
dispatch: approved
disposition: interactive
priority: normal
reporter: supervisor
change-type: contract-edit
risk: reversible
verify: cd anthill-claude && node --test tests/
created-at: "2026-11-30T08:58:03Z"
triaged-at: "2026-11-30T08:59:06Z"
claimed-at: "2026-11-30T09:11:39Z"
claimed-by: task-loop:ANT-37
session: 89d60455-58ae-4093-901f-a3c3210f5c06
delivered-at: "2026-11-30T09:17:36Z"
closed-at: "2026-11-30T09:17:57Z"
---

## Description
The delivering agent (test-runner on the tested path, implementer on the trivial path) runs `anthill backlog deliver` inside its own call, before the workflow script validates its return. When the script's checks disagree (a failed acceptance check, a missing section), the item is already delivered. Design review: .anthill/supervisor/scratchpad/2026-11-30-task-loop-redesign.md §P16 (F7, alternative b). User decision 2026-11-30: file and run.

## Acceptance
- The delivering agent writes evidence.md and returns; it runs no `anthill backlog deliver` or `stage … deliver`.
- The script validates the return (Result pass, every acceptance check passed, build gate exit 0) and, on success, emits the stage and deliver commands as `controllerCommands` entries (the mechanism block and stage commands already use), with outcome `delivered`; on disagreement it returns blocked naming the failed check and emits no deliver command.
- The `deliver-only` agent mode and the `DELIVER: yes/no` prompt variants are removed.
- The delegate skill (anthill-fw) states that the controller runs the deliver command from `controllerCommands` before verifying evidence and closing.
- docs/specs/spec-task-loop.md restates delivery and evidence provenance (evidence comes from the runner; the controller only executes the command), self-contained.
- tests/task-loop.spec.mjs covers: delivered outcome carries the deliver command; a failed check yields blocked and no deliver command; no role contract instructs a deliver.
- `node --test tests/` and `claude plugin test .` pass in anthill-claude/; `claude plugin validate .` exit 0; CHANGELOG entries in each touched repo.

## Triage
Design review P16b; user decision 2026-11-30.

## Evidence
**2026-11-30T09:17:36Z** — task-loop:ANT-37
.anthill/backlog/work/ANT-37/evidence.md: build exit 0, tests pass (node 268/0, plugin test 29/0), acceptance checks 5/5 passed
# Evidence — ANT-37

Path: tested

## Build gate (implementer, api.md)
`claude plugin validate .` (anthill-claude), exit 0
Validation passed with warnings

## Compile gate (test-writer, tests.md)
- `claude plugin validate .` (anthill-claude), exit 0
- Last line: `Validation passed with warnings`

## Test results (test-runner)
Result: pass

- `cd anthill-claude && node --test tests/` — exit 0 — passed 268, failed 0, skipped 0
- `cd anthill-claude && claude plugin test .` — exit 0 — passed 29, failed 0, skipped 0

## Acceptance checks (test-runner, test-report.md)
- check: `claude plugin validate .` (anthill-claude) exit 0 — command `claude plugin validate .` — exit 0 — passed
  tail: `✔ Validation passed with warnings`
- check: `node --test tests/` and `claude plugin test .` (named in acceptance), first: `node --test tests/` — recorded from Run 1 — exit 0 — passed
  tail: `ℹ pass 268`, `ℹ fail 0`
- check: `claude plugin test .` (named in acceptance) — recorded from Run 2 — exit 0 — passed
  tail: `Ran 29 tests across 2 files.`, `29 pass`, `0 fail`
- check: CHANGELOG entry in each touched repo, anthill-claude — command `grep -n "ANT-37" anthill-claude/CHANGELOG.md` — exit 0 — passed
  tail: `5:- task-loop (ANT-37): delivery is a controller command. The script validates the return (acceptance checks all passed, build gate exit 0 or Result pass), then...`
- check: CHANGELOG entry in each touched repo, anthill-fw — command `grep -n "Task-loop delivery is a controller command" anthill-fw/CHANGELOG.md` — exit 0 — passed (the entry carries no item key; `grep "ANT-37"` returns exit 1)
  tail: `10:- **Task-loop delivery is a controller command.** `delegate` runs the deliver stage and `anthill backlog deliver` commands the run returns in `controllerCommands` before verifying evidence and closing; the run's agents write `evidence.md` and never deliver. Consumer action: re-copy `delegate` (`anthill sync`).`

## Commits
### From api.md
1badd86 (anthill-claude)
08617c7 (anthill-fw)

### From tests.md
- c922785 (anthill-claude, branch main)

## Log
- 2026-11-30T08:58:03Z new by worker:89d60455
- 2026-11-30T08:59:06Z triage → framework by worker:89d60455
- 2026-11-30T08:59:07Z approve by worker:89d60455
- 2026-11-30T09:11:39Z claim by task-loop:ANT-37 (session 89d60455…)
- 2026-11-30T09:11:39Z stage plan by task-loop:ANT-37
- 2026-11-30T09:11:48Z stage spec by task-loop:ANT-37
- 2026-11-30T09:11:57Z stage explore by task-loop:ANT-37
- 2026-11-30T09:12:36Z stage implement by task-loop:ANT-37
- 2026-11-30T09:14:25Z stage write-tests by task-loop:ANT-37
- 2026-11-30T09:15:38Z stage run-tests by task-loop:ANT-37
- 2026-11-30T09:16:31Z stage write-tests by task-loop:ANT-37
- 2026-11-30T09:16:47Z stage run-tests by task-loop:ANT-37
- 2026-11-30T09:17:36Z stage deliver by task-loop:ANT-37
- 2026-11-30T09:17:36Z deliver by task-loop:ANT-37
- 2026-11-30T09:17:57Z close --done by worker:89d60455: Script validates then emits stage+deliver as controllerCommands; agents write evidence.md only; deliver-only/DELIVER variants removed; delegate skill updated (anthill-fw 08617c7); node 268/0 plugin 29/0; committed on main (placement current)
