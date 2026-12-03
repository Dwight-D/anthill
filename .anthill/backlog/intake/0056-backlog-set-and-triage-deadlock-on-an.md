---
title: backlog set and triage deadlock on an item with status triaged but no workstream
value: A legacy item in that state cannot be repaired with the CLI; it needs a hand edit of frontmatter and a file move
status: new
dispatch: proposed
priority: normal
reporter: supervisor
created-at: "2026-12-03T15:45:11Z"
---

## Description
battlehounds 2026-12-03, CLI 0.7.0, cleanup of 'anthill backlog validate' violations. Items BH-39/41/43/48/49/50/51/53 sat in intake/ with status triaged and no workstream/change-type/risk/verify/disposition (pre-schema legacy). 'anthill backlog set BH-39 workstream=dynamics ...' -> 'error: item BH-39 is untriaged; use anthill backlog triage to give it a workstream'. 'anthill backlog triage BH-39 workstream=dynamics ...' -> 'error: item BH-39 is triaged; only a new item can be triaged'. Expected: one of the two verbs accepts the item (e.g. triage accepts a triaged item missing its triage fields, or set accepts workstream= when status is triaged). Worked around by editing the frontmatter and moving the files by hand (battlehounds commit after 5b059c825).

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-03T15:45:11Z new by worker:2c3fdec9
- 2026-12-03T15:45:12Z reporter: worker → supervisor
