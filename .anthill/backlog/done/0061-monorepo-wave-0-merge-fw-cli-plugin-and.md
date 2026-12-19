---
title: 'Monorepo wave 0: Merge fw, CLI, plugin and harness histories into Dwight-D/anthill'
value: Part of moving Anthill into one monorepo with plugin-installed skills and a CLI init/fallback install step.
status: done
dispatch: proposed
priority: normal
reporter: supervisor
created-at: "2026-12-19T00:09:04Z"
claimed-at: "2026-12-19T00:09:29Z"
claimed-by: wave0-merge
session: f1f8d80a-fe78-49e6-9042-751f0b4d5eb5
delivered-at: "2026-12-19T00:14:43Z"
closed-at: "2026-12-19T00:15:02Z"
---

## Description
Wave 0 of the monorepo + plugin-installed-skills mission (user mission 2026-12-19). Scope, commands, files, tests and acceptance checks are specified in docs/specs/monorepo-plugin-install.md section B4; dependencies per its wave table B9. Execute exactly that section; the spec is the contract.

## Acceptance

## Triage

## Plan

## Evidence
**2026-12-19T00:14:43Z** — wave0-merge
main 4a42f5573d63 pushed to Dwight-D/anthill (plain push c15b186..4a42f55, fast-forward); local E:\Dev\frameworks\anthill fast-forwarded 256a345..4a42f55, tracks origin/main, hooksPath .githooks. Tree checks: step 2 six paths equal (run with MSYS_NO_PATHCONV=1, see report), step 3 anthill-cli/anthill-claude trees equal source HEAD trees. go build exit 0; go test ./... exit 0 (508 incl. subtests); node --test tests/ 360 pass 0 fail. merge-base --is-ancestor c15b186 HEAD exit 0. Reports: .anthill/supervisor/scratchpad/2026-12-19-wave0-merge.md, 2026-12-19-wave0-tests.md

## Log
- 2026-12-19T00:09:04Z new by worker:f1f8d80a
- 2026-12-19T00:09:04Z reporter: worker → supervisor
- 2026-12-19T00:09:29Z claim (from new) by wave0-merge (session f1f8d80a…)
- 2026-12-19T00:14:43Z deliver by wave0-merge
- 2026-12-19T00:15:02Z close --done by worker:f1f8d80a: Monorepo history merged and pushed (4a42f55, fast-forward of Dwight-D/anthill); suites green; local cut-over done
