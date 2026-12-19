---
title: 'Task loop: per-launch model override per role (models launch argument)'
summary: 'Launch argument models: { <role>: <model> } overrides the model of any role for one run; delegate skill documents it'
value: 'The user picks the model per run: spec with fable or opus, a simpler spec with sonnet, or a brief spec plus an opus implementer for complex narrow changes; today the role-to-model table is fixed in the script.'
workstream: dev
status: done
dispatch: approved
disposition: interactive
priority: high
reporter: supervisor
change-type: new-flag
risk: additive
verify: cd anthill-claude && node --test tests/
created-at: "2026-11-29T11:53:51Z"
triaged-at: "2026-11-29T11:53:51Z"
claimed-at: "2026-11-29T11:57:49Z"
claimed-by: task-loop:ANT-19
session: ebd88f27-6489-449c-8eb2-b2da4baad47a
delivered-at: "2026-11-29T11:59:45Z"
closed-at: "2026-11-29T12:00:06Z"
---

## Description

## Acceptance
- The workflow accepts an optional launch argument `models`, an object mapping role names (`lead`, `researcher`, `explorer`, `spec-writer`, `reviewer`, `implementer`, `test-writer`, `test-runner`) to a model (`haiku`, `sonnet`, `opus`, `fable`, or a full model id). A role named there runs on that model for every call of that role in the run, fix rounds included; other roles keep the default table.
- An optional `efforts` object overrides reasoning effort per role the same way (`low` | `medium` | `high` | `xhigh` | `max`).
- An unknown role name, or a non-string model, ends the run at once with `outcome: blocked`, reason `bad args: …`, without touching the item — the existing bad-args behaviour.
- The return value reports the models used per role under `models`, so the controller sees what ran.
- `tests/task-loop.spec.mjs` covers: override applied to the named role only; applied in fix rounds; bad role name blocked; defaults unchanged with no `models`. `node --test tests/` and `claude plugin test .` pass.
- `docs/specs/spec-task-loop.md` describes the argument in the launch section (§3.1), the role → type → model section (§4.2) and the return value (§3.11), with the three usage examples: spec with fable, spec with sonnet, brief spec plus opus implementer.

## Triage
User-approved 2026-11-29. Lands in anthill-claude (workflows/task-loop.js, spec, tests); the delegate skill text in anthill-fw is a follow-up.

## Evidence
**2026-11-29T11:59:45Z** — task-loop:ANT-19
E:/Dev/frameworks/anthill/anthill-claude: build exit 0 (claude plugin validate), tests pass (node --test 214/0 fail; claude plugin test 29/0 fail)
# Evidence — ANT-19

Path: tested

## Build gate (implementer, api.md)

`cd anthill-claude && claude plugin validate .` exit 0
Last line: ✔ Validation passed with warnings

## Compile gate (test-writer, tests.md)

`cd anthill-claude && claude plugin validate .` exit 0
Last line: ✔ Validation passed with warnings

## Test results (test-runner)

Result: pass

## Runs

### unit (anthill-claude): `node --test tests/`
- Exit code: 0
- Passed: 214
- Failed: 0
- Skipped: 0

### unit (anthill-claude): `claude plugin test .`
- Exit code: 0
- Passed: 29
- Failed: 0
- Skipped: 0 (not reported)

## Commits

From api.md:
e99feeb

From tests.md:
a22ae9a (branch task-loop-ANT-19)

## Log
- 2026-11-29T11:53:51Z new by worker:ebd88f27
- 2026-11-29T11:53:51Z triage → dev by worker:ebd88f27
- 2026-11-29T11:53:51Z approve by worker:ebd88f27
- 2026-11-29T11:57:49Z claim by task-loop:ANT-19 (session ebd88f27…)
- 2026-11-29T11:57:49Z stage plan by task-loop:ANT-19
- 2026-11-29T11:57:51Z stage spec by task-loop:ANT-19
- 2026-11-29T11:58:00Z stage explore by task-loop:ANT-19
- 2026-11-29T11:58:23Z stage implement by task-loop:ANT-19
- 2026-11-29T11:58:51Z stage write-tests by task-loop:ANT-19
- 2026-11-29T11:59:18Z stage run-tests by task-loop:ANT-19
- 2026-11-29T11:59:41Z stage deliver by task-loop:ANT-19
- 2026-11-29T11:59:45Z deliver by task-loop:ANT-19
- 2026-11-29T12:00:06Z close --done by worker:ebd88f27: models/efforts launch args per role, bad-arg block, models reported in the return; runner evidence 214/214 + 29/29, supervisor re-run identical; anthill-claude main
