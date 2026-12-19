---
title: 'Relax backlog status transitions: statuses reflect reality, the CLI does not gate the order of steps'
summary: Any status verb (claim, deliver, block, release, close, park, ...) succeeds from any status where the result is meaningful; no --force needed; the Log records the jump
value: 'Supervisor/brief instructions and the CLI disagree: a mission-greenlit untriaged item cannot be claimed (transitions.go:151-152), so workers run unclaimed and the item shows no in-progress state. Either the CLI allows forced claim from new, or the skill says triage first.'
workstream: cli
status: done
dispatch: approved
disposition: interactive
priority: high
reporter: supervisor
change-type: contract-edit
risk: behavior-change
verify: cd anthill-cli && go build ./... && go test ./...
created-at: "2026-11-29T10:05:04Z"
triaged-at: "2026-11-29T10:09:28Z"
claimed-at: "2026-11-29T10:09:51Z"
claimed-by: workflow:relax-transitions
session: ebd88f27-6489-449c-8eb2-b2da4baad47a
delivered-at: "2026-11-29T10:18:48Z"
closed-at: "2026-11-29T10:18:48Z"
---

## Description

## Acceptance

## Triage
User directive 2026-11-29: items exist to reflect actual status, not to enforce a sequence. Claimed = being worked, closed = closed.

## Evidence
**2026-11-29T10:18:48Z** — workflow:relax-transitions
anthill-cli main e7dbd5e (merge of relax-transitions: c88902b impl, bb15919 + 9ee73a6 tests). Implementer evidence: go build + go vet exit 0. Tests written by a separate agent. Runner (separate agent) + supervisor re-run: go build ./... exit 0, go vet ./... exit 0, go test ./... exit 0 on the branch and again on main after merge. One fix round. Stage files: .anthill/supervisor/scratchpad/ant-12/{api,tests,test-report}.md. Ships in the next CLI release (0.3.0).

## Log
- 2026-11-29T10:05:04Z new by worker:ebd88f27
- 2026-11-29T10:09:28Z rename 0012-claim-force-refuses-status-new-items.md → 0012-relax-backlog-status-transitions.md by worker:ebd88f27
- 2026-11-29T10:09:28Z triage → cli by worker:ebd88f27
- 2026-11-29T10:09:28Z approve by worker:ebd88f27
- 2026-11-29T10:09:51Z claim (forced) by workflow:relax-transitions (session ebd88f27…)
- 2026-11-29T10:18:48Z deliver by workflow:relax-transitions
- 2026-11-29T10:18:48Z close --done by worker:ebd88f27: Status verbs succeed from any status; claim needs no --force and takes over; merged to anthill-cli main e7dbd5e, unreleased until CLI 0.3.0
