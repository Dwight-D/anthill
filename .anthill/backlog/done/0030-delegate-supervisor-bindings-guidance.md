---
title: 'Delegate/supervisor/bindings: guidance from the first task-loop trial'
summary: delegate/supervisor/bindings template/INSTALLATION guidance from the first task-loop trial
value: First delegate in a project doesn't stall; fewer controller and bindings errors; spec runs overlap builds
workstream: framework
status: done
dispatch: approved
disposition: open
priority: normal
reporter: supervisor
change-type: docs
risk: reversible
verify: none
source: battlehounds task-loop trial 2026-11-30
created-at: "2026-11-30T08:15:02Z"
triaged-at: "2026-11-30T08:34:42Z"
claimed-at: "2026-11-30T09:44:05Z"
claimed-by: task-loop:ANT-30
session: 89d60455-58ae-4093-901f-a3c3210f5c06
delivered-at: "2026-11-30T09:45:42Z"
closed-at: "2026-11-30T09:46:08Z"
---

## Description
Framework-side follow-ups from the first task-loop field trial (battlehounds, 14 runs, 9 items):
- delegate: on any outcome, file each `followups` entry with `anthill backlog new` (the controller did it ad hoc).
- delegate: the "never relaunch past an escalate gate without the user's say-so" rule should distinguish routing/environment/classification questions (controller authority) from product/design questions (go up).
- delegate: spec and research presets write only the work directory and switch no branch; state that they may run concurrently with a build run (BH-177 waited 20 min behind a spec run).
- delegate: review large specs headings-first, read selectively (9k vs 30k tokens on BH-182).
- delegate: document the `startAt` launch argument once the plugin ships it.
- supervisor: name the .anthill/task-loop/bindings.md precondition; a first delegate in a project stalls on the unfilled template.
- task-loop bindings template: per-recipe `Arguments` (exact name granularity the runner accepts, e.g. method vs fixture names) and `Preflight` (refresh, `test list` check). Two BH-182 stalls came from these.
- INSTALLATION.md: a derivation step for the task-loop bindings.

## Acceptance
Revised by design review (.anthill/supervisor/scratchpad/2026-11-30-task-loop-redesign.md §P8–P14) and the user's decisions of 2026-11-30 (no `startAt`; controller-prepared placement; delivery as a controller command). Documents what ANT-28, ANT-35, ANT-36, ANT-37 and ANT-29 shipped; runs after them.
- anthill-fw/.claude/skills/delegate/SKILL.md states: file every `followups` entry with `anthill backlog new`; escalate-gate authority split (routing/environment/classification = controller, product/design = user); spec and research presets touch only the work directory, need no placement and may run beside a build run; re-entry = `work --clear <slot>` + steer in `instructions.md` (read by every role) + relaunch, including for `blocked`; choosing and preparing a placement (`current` / `branch`) before launch and merging/switching back after; running the deliver command from `controllerCommands`; spec reading follows the core + per-wave layout (headings first); a lean spec-writer reads project skills as documents named in `requirements.md`/`instructions.md`.
- Delegate precondition on `.anthill/task-loop/bindings.md` points at the INSTALLATION derivation step (one source; the supervisor skill is not changed for this).
- The task-loop bindings template: per-recipe `Arguments` (exact name granularity the runner accepts), `Preflight` (refresh, test-list check) and `Output` (summary + failures only) fields with one-line guidance each; the branch section holds commit conventions and an optional default placement; template placeholder character preserved.
- INSTALLATION.md has a derivation step for the task-loop bindings, ending with a one-time smoke run of each recipe against one existing test at the granularity the test-writer will use.
- The backlog README in the template states that item files keep their creation slug (ANT-34) and that CLI moves between directories are committed with `git add -A .anthill/backlog` (git records them as renames); the CLI stages nothing.
- Every edited artifact reads self-contained; cross-references resolve; CHANGELOG.md has an entry.

## Triage
User mission 2026-11-30. Runs last in the task-loop sequence.

## Evidence
**2026-11-30T09:45:42Z** — task-loop:ANT-30
.anthill/backlog/work/ANT-30/evidence.md: build exit 0, acceptance checks 0/0
# Evidence — ANT-30
Path: trivial

## Build gate (implementer, api.md)
Command: none for anthill-fw (structured prose); cross-reference/placeholder greps
Exit code: 0
Last lines: all greps matched

## Commits
60cfec3

## Acceptance checks
none named

## Log
- 2026-11-30T08:15:02Z new by worker:676b3663
- 2026-11-30T08:34:30Z approve by worker:89d60455
- 2026-11-30T08:34:42Z triage → framework by worker:89d60455
- 2026-11-30T09:44:05Z claim by task-loop:ANT-30 (session 89d60455…)
- 2026-11-30T09:44:05Z stage plan by task-loop:ANT-30
- 2026-11-30T09:44:10Z stage spec by task-loop:ANT-30
- 2026-11-30T09:44:21Z stage explore by task-loop:ANT-30
- 2026-11-30T09:44:54Z stage implement by task-loop:ANT-30
- 2026-11-30T09:45:42Z stage deliver by task-loop:ANT-30
- 2026-11-30T09:45:42Z deliver by task-loop:ANT-30
- 2026-11-30T09:46:08Z close --done by worker:89d60455: delegate: preconditions, re-entry, follow-ups, escalate authority, placement, spec reading; bindings template Arguments/Preflight/Output + commit conventions/default placement; INSTALLATION smoke run; backlog README slug/moves; CHANGELOG; controller wording fixes; merged to anthill-fw main
