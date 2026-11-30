---
title: 'Item plan (framework): delegate and triage set plan fields; delegate launches with the start state'
summary: 'Item plan, framework part (anthill-fw): delegate and triage skills set plan fields and launch with the start state; backlog and bindings templates; schema stamp 5 (spec-item-plan.md sections 5, 6.3)'
value: One contract surface for every way an item reaches the loop; the delegate preset table stops being the planner prompt
workstream: framework
status: done
dispatch: proposed
disposition: interactive
priority: normal
reporter: user
change-type: contract-edit
risk: behavior-change
verify: none
spec: anthill-claude/docs/specs/spec-item-plan.md
source: design session 2026-11-30; anthill-claude/docs/specs/spec-item-plan.md
created-at: "2026-11-30T13:05:36Z"
triaged-at: "2026-11-30T15:28:19Z"
claimed-at: "2026-11-30T15:28:25Z"
claimed-by: task-loop:ANT-45
session: 6ef2616c-0033-4ee6-b824-441fdce3a6f7
delivered-at: "2026-11-30T15:31:41Z"
closed-at: "2026-11-30T15:31:52Z"
---

## Description
Design session 2026-11-30 (user + main session) reviewed the task-loop plan stage. Finding: the plan call (task-loop.js lead contract, steps 1-6) is one sonnet agent doing four kinds of work: data propagation (init, claim, slot booleans, placement checks), routing (missing recipe / path-bound / placement blocks), classification (verify -> test modes) and judgement (research? spec depth? brief spec). The judgement runs before explore and its outputs are mostly overridden by presets, so the supervisor is the real planner. Decision (user-approved, including the frontmatter schema change): the plan lives on the item as frontmatter fields research / spec / test plus a ## Plan section; a decided field is obeyed, an undecided one is decided once by the lead after explore and written back. Full spec: anthill-claude/docs/specs/spec-item-plan.md (requirement ids F-IP-*; waves in section 6.4).

This item is the framework part: spec section 5 and 6.3 (wave 4). Depends on the plugin item (launch argument names). .claude/skills/delegate/SKILL.md sections 1-4: preconditions shrink to a description that says what to change; the controller sets the plan fields it can decide from context (`anthill backlog plan`, `attach`), runs `anthill backlog work <KEY> --start ... --json` and passes the JSON as the `state` launch arg; the preset table becomes the F-IP-D02 situation table; re-planning via `plan --force` / `--clear`. .claude/skills/triage/SKILL.md: set plan fields that are evident from the item text alone, no exploration (F-IP-T01/T02). Backlog README and task-loop bindings templates per spec 5.3. CHANGELOG with the consumer upgrade steps (CLI upgrade, migrate, sync, plugin update).

## Acceptance
All commands run in `anthill-fw/`. Requirement ids are those of `../anthill-claude/docs/specs/spec-item-plan.md`.
- `grep -n "work <KEY> --start" .claude/skills/delegate/SKILL.md` shows the start step (F-IP-D03) and `grep -n "state" .claude/skills/delegate/SKILL.md` shows the launch passing the start state as `state` (F-IP-D04).
- `grep -c "specDepth\|work <KEY> --init" .claude/skills/delegate/SKILL.md` prints 0.
- `grep -n "anthill backlog plan" .claude/skills/delegate/SKILL.md` shows the plan-what-the-session-knows table (F-IP-D02) and re-planning with `--force` / `--clear` (F-IP-D06).
- The delegate skill states: presets are shorthand for `until` and gates; `{ key }` alone is a complete launch; a run resumes without clearing a slot and `work --clear` is for redoing a completed stage (F-IP-R04); the return's `plan.decidedByRun` (F-IP-D05); a lead-decided research stops at research review unless the launch names `gates.research` (F-IP-L04). `grep -n "decidedByRun\|gates.research\|--clear" .claude/skills/delegate/SKILL.md` shows each.
- `grep -n "anthill backlog plan" .claude/skills/triage/SKILL.md` shows F-IP-T01..T03 (set only fields evident from the text; never `research: none` or `spec: brief` on an item triage cannot fully judge; `design` → `--spec full`).
- `grep -n "^schema:" .anthill/backlog/workstreams.md` prints `schema: 5`.
- `.anthill/backlog/README.md` describes the `research`, `spec`, `test` fields, the `## Plan` section, the `plan` verb and `anthill backlog list --review`: `grep -n "## Plan\|backlog plan\|--review" .anthill/backlog/README.md` shows each.
- `.anthill/task-loop/bindings.md` states that `### <mode>` headings under `## Test recipes` and `Path-bound:` lines are read by the CLI, and that `Path-bound: none` means not bound: `grep -n "read by the CLI\|Path-bound" .anthill/task-loop/bindings.md`.
- Template character preserved: `grep -c "PROJECT-SPECIFIC TIER" .anthill/task-loop/bindings.md .anthill/backlog/README.md .anthill/backlog/workstreams.md` prints the same counts as on `main` (`git show main:<file> | grep -c …`).
- No contrast wording in the skills: `grep -n -i "no longer\|previously\|used to\|instead of the old" .claude/skills/delegate/SKILL.md .claude/skills/triage/SKILL.md` prints nothing.
- `CHANGELOG.md` has an entry with the consumer steps: upgrade the CLI, `anthill backlog migrate`, `anthill sync`, update the plugin.

## Triage

## Evidence
**2026-11-30T15:31:41Z** — task-loop:ANT-45
.anthill/backlog/work/ANT-45/evidence.md: build exit 0, acceptance checks 11/11 passed
# Evidence — ANT-45
Path: trivial

## Build gate (implementer, api.md)
Command: none (structured prose; bindings for anthill-fw/)
Exit code: 0
Output: no build gate; acceptance greps listed in evidence.md pass.

## Commits
d61e5b5
d845b55

## Acceptance checks
- Start step and state arg: `grep -n "work <KEY> --start" .claude/skills/delegate/SKILL.md` and `grep -n "state" ...` — exit 0; line 82 and lines 168-169.
- `grep -c "specDepth\|work <KEY> --init" .claude/skills/delegate/SKILL.md` — prints 0.
- `grep -n "anthill backlog plan" .claude/skills/delegate/SKILL.md` — exit 0; lines 52-60, 261.
- `grep -n "decidedByRun\|gates.research\|--clear" .claude/skills/delegate/SKILL.md` — exit 0; lines 190, 206, 254.
- `grep -n "anthill backlog plan" .claude/skills/triage/SKILL.md` — exit 0; lines 53, 83.
- `grep -n "^schema:" .anthill/backlog/workstreams.md` — `2:schema: 5`.
- `grep -n "## Plan\|backlog plan\|--review" .anthill/backlog/README.md` — exit 0; lines 55, 57, 66.
- `grep -n "read by the CLI\|Path-bound" .anthill/task-loop/bindings.md` — exit 0; lines 7-10.
- `grep -c "PROJECT-SPECIFIC TIER"` on task-loop bindings / README / workstreams — 1 / 0 / 1, equal to main.
- `grep -n -i "no longer\|previously\|used to\|instead of the old"` on delegate and triage skills — no output (exit 1).
- `grep -n "anthill backlog migrate" CHANGELOG.md` — exit 0; line 11 carries the consumer steps.

## Log
- 2026-11-30T13:05:36Z new by worker:6ef2616c
- 2026-11-30T13:05:37Z reporter: worker → user
- 2026-11-30T15:28:19Z triage → framework by worker:6ef2616c
- 2026-11-30T15:28:19Z attach spec anthill-claude/docs/specs/spec-item-plan.md by worker:6ef2616c
- 2026-11-30T15:28:25Z claim by task-loop:ANT-45 (session 6ef2616c…)
- 2026-11-30T15:28:25Z stage plan by task-loop:ANT-45
- 2026-11-30T15:28:30Z stage explore by task-loop:ANT-45
- 2026-11-30T15:29:01Z stage implement by task-loop:ANT-45
- 2026-11-30T15:31:41Z stage deliver by task-loop:ANT-45
- 2026-11-30T15:31:41Z deliver by task-loop:ANT-45
- 2026-11-30T15:31:52Z close --done by worker:6ef2616c
- 2026-11-30T15:38:51Z migrate schema 4 → 5 by anthill
