---
title: Spawn framework workers as tool-scoped custom agents
summary: Lean, tool-scoped custom agents for the task loop (explorer, implementer with shell, researcher with web, frontend tester with computer use, spreadsheet agent) plus trimmed session defaults (document/browser/computer-use skills and most MCP servers off)
value: A general-purpose subagent costs 37.6k tokens before doing anything; a tools-allowlisted agent (like anthill-claude:explorer) costs 9.1k. Dispatch workers and other framework-spawned roles pay the 28k difference on every spawn.
workstream: dev
status: done
dispatch: approved
disposition: interactive
priority: high
reporter: worker
change-type: design
risk: behavior-change
verify: spawn cost of each agent measured against the 37.6k general-purpose baseline
source: context-cost analysis session 2026-11-29
created-at: "2026-11-29T10:32:58Z"
triaged-at: "2026-11-29T10:56:03Z"
claimed-at: "2026-11-29T10:56:04Z"
claimed-by: supervisor
session: ebd88f27-6489-449c-8eb2-b2da4baad47a
delivered-at: "2026-11-29T12:02:57Z"
closed-at: "2026-11-29T12:02:57Z"
---

## Description
Measured breakdown of a general-purpose hello subagent (37.6k): Artifact tool schema ~13k, PowerShell ~3.3k, Agent ~1.9k, other core tools ~5k, skill listing (51 skills) ~8k, CLAUDE.md+memory ~2k, MCP tools/deferred names ~1.3k, system/env/git ~2k. The explorer agent (tools: Read, Glob, Grep, Write, Bash) gets no Artifact/PowerShell/Agent schemas, no skill listing, no MCP: 9.1k.

## Acceptance

## Triage
User mission 2026-11-29; agent definitions fold into ANT-11 wave 5 (plugin role agents).

## Evidence
**2026-11-29T12:02:57Z** — supervisor
Agent types shipped in plugin 0.8.0 and used by the task loop. Measured start cost (hello spawn, haiku): thinker 8.7k, explorer 9.1k, researcher 9.6k, coder 12.7k vs 37.6k general-purpose. frontend-tester and sheets types exist; their MCP tool grants are unverified. Session-default settings handed to the user (not applied by the agent).

## Log
- 2026-11-29T10:32:58Z new by worker:beb62282
- 2026-11-29T10:56:03Z triage → dev by worker:ebd88f27
- 2026-11-29T10:56:03Z approve by worker:ebd88f27
- 2026-11-29T10:56:04Z claim by supervisor (session ebd88f27…)
- 2026-11-29T12:02:57Z deliver by supervisor
- 2026-11-29T12:02:57Z close --done by worker:ebd88f27: Four loop agent types at 8.7-12.7k start cost (baseline 37.6k); two opt-in types unverified; user applies settings
