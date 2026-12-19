---
title: 'Monorepo wave 8: Release v0.16.0; archive anthill-cli and anthill-claude'
value: Part of moving Anthill into one monorepo with plugin-installed skills and a CLI init/fallback install step.
status: done
dispatch: proposed
priority: normal
reporter: supervisor
created-at: "2026-12-19T00:09:04Z"
claimed-at: "2026-12-19T01:45:59Z"
claimed-by: supervisor
session: f1f8d80a-fe78-49e6-9042-751f0b4d5eb5
delivered-at: "2026-12-19T01:50:10Z"
closed-at: "2026-12-19T01:50:10Z"
---

## Description
Wave 8 of the monorepo + plugin-installed-skills mission (user mission 2026-12-19). Scope, commands, files, tests and acceptance checks are specified in docs/specs/monorepo-plugin-install.md section B5 Wave 8; dependencies per its wave table B9. Execute exactly that section; the spec is the contract.

## Acceptance

## Triage

## Plan

## Evidence
**2026-12-19T01:50:10Z** — supervisor
release.ps1 0.16.0 exit 0: all gates passed, v0.16.0 tagged+pushed (3f7a1cb), installed anthill 0.16.0, public module @v0.16.0 verified; pointer READMEs pushed (anthill-cli ccce423, anthill-claude c1a9717); gh isArchived true for both

## Log
- 2026-12-19T00:09:04Z new by worker:f1f8d80a
- 2026-12-19T00:09:05Z reporter: worker → supervisor
- 2026-12-19T01:45:59Z claim (from new) by supervisor (session f1f8d80a…)
- 2026-12-19T01:50:10Z deliver by supervisor
- 2026-12-19T01:50:10Z close --done by worker:f1f8d80a: v0.16.0 released; old cli/claude repos archived with pointers
