---
title: 'anthill-claude: in-session ''Now'' pane showing active backlog items and their sessions'
summary: 'anthill-claude mod: docked Now pane (active + validation rows from the CLI''s --json), key chips under transcript rows, detail view on press, hover card, status line, /ant command.'
value: 'Phase 4b of Backlog v2: a mod Pane beside the chat rendering ''anthill backlog list --active --json'' + ''anthill session list --json'', refreshed on turn.complete, so a supervisor session sees what its workers hold without leaving Claude Code (the TUI Now mode covers the terminal case; this covers the in-session case)'
workstream: dev
status: done
dispatch: approved
disposition: auto
priority: high
reporter: user
change-type: tooling
risk: additive
verify: claude plugin validate and claude plugin test green in anthill-claude; pane renders list and detail from fixture JSON; chips drawn for ANT-N mentions in user and assistant rows
source: supervisor session 2026-11-17, BACKLOG_V2_SPEC.md §8.2
created-at: "2026-11-17T12:12:44Z"
triaged-at: "2026-11-17T13:47:51Z"
claimed-at: "2026-11-17T14:46:11Z"
claimed-by: claude-pane
session: 38acdb2e-2f54-4bd2-a2e8-29b22a9eec0f
delivered-at: "2026-11-17T15:02:56Z"
closed-at: "2026-11-17T15:03:41Z"
former-id: anthill-claude-in-session-now-pane-showing-active
---

## Description
Phase 4b of Backlog v2: a mod Pane beside the chat rendering 'anthill backlog list --active --json' + 'anthill session list --json', refreshed on turn.complete, so a supervisor session sees what its workers hold without leaving Claude Code (the TUI Now mode covers the terminal case; this covers the in-session case)

## Acceptance

## Triage
Phase 4b of backlog v2; depends on the CLI key scheme (ANT-N) landing first. Mockup: claude.ai/artifact/52SoZaCYjZzR93xG8UFeV6; spec: anthill-cli/docs/ITEM_KEYS_SPEC.md §plugin.

## Evidence
**2026-11-17T15:02:56Z** — claude-pane
Branch now-pane in anthill-claude, head 294745dd37e9ed805dec9a212a92812f9d357103 (6 commits on main, pushed to origin/now-pane; not merged, not tagged). plugin.json 0.4.0 with types ./types/index.d.ts; README section 'Now pane and key chips'; CHANGELOG 0.4.0.

claude plugin validate .: '✔ Validation passed with warnings' (warnings pre-existing: no icon, plugin name). Hooks listed: session.start, turn.complete, tool.call{tool=Bash|PowerShell}, command.run{command=ant}, ui.close{id=anthill-now}, ui.render{component=Pane, requestId=anthill-now}, ui.render{component=AssistantMessage|UserMessage}; state reads/writes anthill-claude.now-install/now/now-selected/now-details.
node --test tests/: 'tests 37 / pass 37 / fail 0' (20 existing + now-pane-keys 7 + now-pane-model 9 + refreshVerb 1).
claude plugin test .: '9 pass / 0 fail. Ran 9 tests across 1 file.' (tests/now-pane.test.tsx: list render on 4 surfaces, inline placement, row press to detail + back, /ant 5 selecting + /ant toggle, chips per distinct key with the engine row kept, untouched rows without a key / from a task notification, chip press opening focused, inert without an installation, refresh on a backlog verb with a failed list keeping the last state).
tsc: the types are not laid in the repo (.claude-plugin/types/ appears only once a session loads the plugin), so run with an external tsconfig (the d.ts header's options + allowJs, include = the plugin-authoring skill's types/claude-code.d.ts + hooks, types, tests/*.test.tsx): 'tsc exit 0', clean, after rewriting the pre-existing loop matchers in timestamps/session-correlation to one-of matchers (behavior unchanged).

Fixtures: tests/fixtures/now-pane/{list-active,list-all,session-list,show-ANT-5}.json are anthill 0.2.0's real --json output against this installation; list-active.3.json / session-list.3.json are the same shape with two active + one validation item for the spec's row-model test.

Spec calls (also in commit c4bec5e): Escape has no pane key event and closeOnEscape is unset, so Escape only returns the keys; the person's close while the detail view is up goes back to the list (ui.close refused), a second close closes the pane. REFRESH_VERBS adds 'set' beside the spec's new/triage/approve/renumber. turn.complete refreshes main-session turns only (subagent claims reach the pane via the tool.call trigger). Hover card is an unkeyed Box inside the keyed chip Box (validator rule). Decisions not written to .anthill/decisions.md (parent .anthill/ is off-limits per the brief).

Manual check: install/refresh the plugin from anthill-claude (branch now-pane), open a session in E:/Dev/frameworks/anthill (>=144 columns for the unasked pane), mention ANT-5 in a prompt: a chip 'ANT-5 · anthill-claude mod: docked Now pane (active + … · in-progress' appears under the prompt and under the reply that names it; hover shows the card; /ant opens the Anthill · ANT pane with ACTIVE (1) ANT-5 in-progress claude-pane 38acdb2e <age> dev; /ant 5 opens the detail (title, pills, claimed-by, former-id, SUMMARY, ACCEPTANCE, LOG last 3, copy key / open file / transcript / back); status line 'anthill ANT · 1 active · 0 validation'.

## Log
- 2026-11-17T12:53:02Z migrate schema 1 → 2 by anthill
- 2026-11-17T13:47:51Z triage → dev by worker:38acdb2e
- 2026-11-17T13:47:51Z approve by worker:38acdb2e
- 2026-11-17T14:45:08Z migrate schema 2 → 3 by anthill: anthill-claude-in-session-now-pane-showing-active → ANT-5
- 2026-11-17T14:46:11Z claim by claude-pane (session 38acdb2e…)
- 2026-11-17T15:02:56Z deliver by claude-pane
- 2026-11-17T15:03:41Z close --done by worker:38acdb2e: Verified on 294745d: plugin validate passed, node --test 37/37, claude plugin test 9/9; merged to main as 0.4.0
