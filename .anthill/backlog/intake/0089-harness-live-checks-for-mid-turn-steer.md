---
title: 'Harness: live checks for mid-turn steer and context probe at init'
value: Confirms two adapter behaviours the soft-threshold steering and budget readings depend on, before longer runs rely on them
status: new
dispatch: proposed
priority: normal
reporter: supervisor
hint: cli
created-at: "2026-12-21T00:40:15Z"
---

## Description
From the ANT-80 conformance review (.anthill/supervisor/scratchpad/2026-12-21-ant80-conformance.md, finding 5). The ANT-81 live smoke (anthill-harness/test/live/smoke.live.test.ts, haiku, cap 60k) passes and covers head turn, two steps, delegate, cache read after rewind and step isolation; the init integrity check (exact tool set) passing shows the harness MCP tools are loaded, not deferred. Not covered live: (1) a soft-threshold steer sent while a turn runs lands inside that turn rather than being dropped when the input queue closes at the first result (claude-provider.ts, §9.3); (2) getContextUsage called at system/init (claude-provider.ts:107) works before the first request. Add a live test that drives a frame past softRatio with a long tool-using turn and asserts the steer event and the agent's reaction, and asserts the init context probe value.

(3) Added 2026-12-21 after ANT-92 and ANT-94: test/live/smoke.live.test.ts still describes and asserts the old flow (a step head turn, push_step, the delegate tool). Step frames no longer have a head turn (DECISIONS D5) and push_step/delegate were merged into `handoff` with context inherit|fresh (D7). Update its goal text and assertions to the handoff tool and the no-head-turn steps.

## Acceptance

## Triage

## Plan

## Evidence

## Log
- 2026-12-21T00:40:15Z new by worker:01dcc8f6
- 2026-12-21T00:40:16Z reporter: worker → supervisor
