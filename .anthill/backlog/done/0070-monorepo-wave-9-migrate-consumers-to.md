---
title: 'Monorepo wave 9: Migrate consumers to the plugin model'
value: Part of moving Anthill into one monorepo with plugin-installed skills and a CLI init/fallback install step.
status: done
dispatch: proposed
priority: normal
reporter: supervisor
created-at: "2026-12-19T00:09:04Z"
claimed-at: "2026-12-19T11:05:35Z"
claimed-by: supervisor
session: f1f8d80a-fe78-49e6-9042-751f0b4d5eb5
delivered-at: "2026-12-19T11:05:35Z"
closed-at: "2026-12-19T11:05:36Z"
---

## Description
Wave 9 of the monorepo + plugin-installed-skills mission (user mission 2026-12-19). Scope, commands, files, tests and acceptance checks are specified in docs/specs/monorepo-plugin-install.md section B5 Wave 9; dependencies per its wave table B9. Execute exactly that section; the spec is the contract.

## Acceptance

## Triage

## Plan

## Evidence
**2026-12-19T11:05:35Z** — supervisor
This repo: migrate + doctor ok (plugin anthill@anthill 0.16.0, no copies, no legacy tools), pushed 67cbff5. Battlehounds: branch anthill-0.16-migration 8f8d33b72 (10 skills + 3 tools removed; explore/worker-explore kept as local edits); doctor plugin/skills ok, backlog-valid FAIL is the known 80 legacy violations. Spark (WSL): branch anthill-0.16-migration 627ecb1 + 1ccd1aa (schema 5, SPK keys; 2 items skipped for broken YAML); doctor plugin/skills ok, backlog-valid 16 violations. Plugin swapped on Windows and WSL; WSL CLI 0.16.0.

## Log
- 2026-12-19T00:09:04Z new by worker:f1f8d80a
- 2026-12-19T00:09:05Z reporter: worker → supervisor
- 2026-12-19T11:05:35Z claim (from new) by supervisor (session f1f8d80a…)
- 2026-12-19T11:05:35Z deliver by supervisor
- 2026-12-19T11:05:36Z close --done by worker:f1f8d80a: Consumers migrated: this repo on main; battlehounds and spark on branch anthill-0.16-migration (unmerged, user's call)
