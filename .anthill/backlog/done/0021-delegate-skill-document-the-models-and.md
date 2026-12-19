---
title: 'delegate skill: document the models and efforts launch arguments'
summary: delegate skill section 'Choosing models' with the default role table, the models/efforts arguments and three examples
value: The supervisor can pick models per run only if the delegate skill says how; ANT-19 added the arguments to the workflow.
workstream: framework
status: done
dispatch: approved
disposition: interactive
priority: normal
reporter: supervisor
change-type: doc
risk: additive
verify: manual
created-at: "2026-11-29T12:00:25Z"
triaged-at: "2026-11-29T12:00:25Z"
claimed-at: "2026-11-29T12:00:30Z"
claimed-by: task-loop:ANT-21
session: ebd88f27-6489-449c-8eb2-b2da4baad47a
delivered-at: "2026-11-29T12:02:27Z"
closed-at: "2026-11-29T12:02:37Z"
---

## Description

## Acceptance
- `anthill-fw/.claude/skills/delegate/SKILL.md` has a short section "Choosing models" after "Choose a preset": the default role → model table (lead sonnet; explorer, test-runner haiku; researcher, spec-writer, reviewer opus; implementer, test-writer sonnet), the `models` and `efforts` launch arguments (role name → value, one run only), and three examples: `preset: 'spec', models: { 'spec-writer': 'fable' }`; `preset: 'spec', models: { 'spec-writer': 'sonnet' }`; `preset: 'build', models: { implementer: 'opus' }` with no spec slot filled (brief spec, design done by the implementer).
- The section states that the controller sets these only on the user's instruction or a standing preference recorded in the agenda.
- `anthill-fw/CHANGELOG.md` has an Unreleased entry.
- The skill reads self-contained; LF line endings kept.
- Evidence: `git diff --stat` of the two files, and `grep -n "Choosing models" .claude/skills/delegate/SKILL.md` printing one line.

## Triage
Wave 6 dogfood (d): crash-resume test on the trivial path. Lands in anthill-fw/.claude/skills/delegate/SKILL.md + CHANGELOG.

## Evidence
**2026-11-29T12:01:38Z** — task-loop:ANT-21
api.md: build gate exit 0
# Evidence — ANT-21

Path: trivial
**2026-11-29T12:02:27Z** — task-loop:ANT-21
.anthill/backlog/work/ANT-21/evidence.md: build gate exit 0
# Evidence — ANT-21
Path: trivial

## Build gate
Command: anthill-fw gate "none" (cross-references resolve; `file` reports UTF-8; `grep -n "Choosing models"` prints one line, 61)
Exit code: 0
```
SKILL.md: Unicode text, UTF-8 text
CHANGELOG.md: Unicode text, UTF-8 text
2 files changed, 34 insertions(+)
```

## Commits
5701281
ceb0cf8

## Build gate
Command: `grep -n "Choosing models" .claude/skills/delegate/SKILL.md` (anthill-fw; no build, cross-references unchanged, CHANGELOG entry present)
Exit code: 0
Output: `61:## Choosing models`

## Commits
5701281

## Log
- 2026-11-29T12:00:25Z new by worker:ebd88f27
- 2026-11-29T12:00:25Z triage → framework by worker:ebd88f27
- 2026-11-29T12:00:25Z approve by worker:ebd88f27
- 2026-11-29T12:00:30Z claim by task-loop:ANT-21 (session ebd88f27…)
- 2026-11-29T12:00:31Z stage plan by task-loop:ANT-21
- 2026-11-29T12:00:33Z stage spec by task-loop:ANT-21
- 2026-11-29T12:00:41Z stage explore by task-loop:ANT-21
- 2026-11-29T12:01:06Z stage implement by task-loop:ANT-21
- 2026-11-29T12:01:37Z stage deliver by task-loop:ANT-21
- 2026-11-29T12:01:38Z deliver by task-loop:ANT-21
- 2026-11-29T12:01:57Z close --reject by worker:ebd88f27: delegate/SKILL.md was rewritten in Windows-1252 (em dashes are byte 0x97; file is no longer UTF-8)
- 2026-11-29T12:01:57Z work --clear api by worker:ebd88f27
- 2026-11-29T12:02:06Z stage implement by task-loop:ANT-21
- 2026-11-29T12:02:27Z stage deliver by task-loop:ANT-21
- 2026-11-29T12:02:27Z deliver by task-loop:ANT-21
- 2026-11-29T12:02:37Z close --done by worker:ebd88f27: delegate skill 'Choosing models' section; UTF-8 verified by supervisor (file + additive-only diff); anthill-fw main
