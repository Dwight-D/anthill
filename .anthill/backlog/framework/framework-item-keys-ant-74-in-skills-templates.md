---
title: 'Framework: item keys (ANT-74) in skills, templates and brief template'
summary: Replace slug-style item references in skills, templates (brief-template, bindings, README, workstreams) and INSTALLATION.md with the ANT-N key form; CHANGELOG entry with the consumer action (anthill migrate).
value: Skills, templates and adoption docs refer to items by slug examples; with PREFIX-N keys as ids every example, brief template line and CHANGELOG consumer action must say key (ANT-74) so agents write and recognise the new form
workstream: framework
status: triaged
dispatch: approved
disposition: auto
priority: high
reporter: supervisor
change-type: doc
risk: reversible
verify: grep over anthill-fw finds no slug-style example id in a backlog verb; CHANGELOG.md carries the keys entry; every edited skill reads self-contained
source: supervisor session 2026-11-17, ITEM_KEYS_SPEC.md
created-at: "2026-11-17T13:47:51Z"
triaged-at: "2026-11-17T13:47:51Z"
---

## Description

## Acceptance

## Triage
Split of the keys mission at triage: CLI side is backlog-item-keys-prefix-n-ids-ant-74-with-file; dispatched after the CLI phase lands so the re-vendor carries both.

## Evidence

## Log
- 2026-11-17T13:47:51Z new by worker:38acdb2e
- 2026-11-17T13:47:51Z triage → framework by worker:38acdb2e
- 2026-11-17T13:47:51Z approve by worker:38acdb2e
