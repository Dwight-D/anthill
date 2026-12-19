---
title: backlog plan --acceptance-file drops the first line when the file has a UTF-8 BOM
value: Windows PowerShell 5.1 writes a BOM with Set-Content -Encoding utf8; the first acceptance criterion silently vanishes from the parsed list.
status: new
dispatch: proposed
priority: normal
reporter: supervisor
created-at: "2026-12-19T00:15:44Z"
---

## Description
Supervisor session 2026-12-19, planning ANT-62: wrote an acceptance list with PowerShell 5.1 'Set-Content -Encoding utf8' (adds BOM), ran 'anthill backlog plan ANT-62 --acceptance-file <file>'. The item's ## Acceptance got the BOM before the first '- ' and 'anthill backlog work ANT-62 --start --json' listed 5 acceptanceLines instead of 6 (the first, G-go, missing) with no problem reported. Expected: the CLI strips a leading BOM from any file it reads (acceptance, plan, description files), or at least reports the unparsed line. Workaround: stripped U+FEFF from the item file by hand.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-19T00:15:44Z new by worker:f1f8d80a
- 2026-12-19T00:15:44Z reporter: worker → supervisor
