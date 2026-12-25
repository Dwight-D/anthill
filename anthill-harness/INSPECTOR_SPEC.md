# Run inspector: data model

Status: draft 2026-12-24 (ANT-122, step 1 of 3: data model; UX sketches and the MCP surface follow).
What a viewer (a UI, and an MCP server queried by a remote session) can show about a run without
anyone reading logs. Words are those of `CONCEPTS.md` §2-§3. Evidence is the code under `src/core/`
and one live run, `~/code/harness-runs/bh-solo1/logs/20261224-085739-goal-md/` (questions mode, one
trial, 11 frames, depth 4), read at 2026-12-24T10:52:04Z. Fields are spelled as found on disk.
"Not recorded today" marks a gap; the gaps are the build's work list (§B.12). A guess is marked
as a guess.

The inspector only reads. It never writes into a run directory and takes no lock (`buildStatus`
in `status.ts` already works this way: "no model calls, no lock").

## A. Sources

A run is one directory `<logDir>/<run id>/`. All timestamps are UTC, to the second (`isoSeconds`).

| File | Written by | Holds |
|---|---|---|
| `run.json` | `run-store.ts` | `RunRecord`: `id`, `status` (running, escalated, interrupted, done, failed), `phase`, `workdir`, `provider`, `input{kind,source}`, `stack` (frame ids from the root to the frame at work, last = at work), `rootFrame`, `config` (snapshot: `prices`, `tiers`, `budget.cap`, `limits.maxDepth`, `watchdog.*`), `outcome{status,summary}`, `createdAt`, `updatedAt`. Rewritten when the stack changes, not on every event. |
| `run.lock` | `fsutil.ts` `RunLock` | `pid`, `host`, `startedAt`. Present with a live pid = a process is running the run (`watch-follow.ts` `lockLive`). |
| `goal.md`, `input.md` | `run-store.ts` | The goal text. In the sample `goal.md` only points at `input.md`, which holds the user's words. |
| `frames/<id>/frame.json` | `frame-store.ts` | `FrameRecord`: `id`, `parent`, `kind`, `depth`, `tier`, `status`, `outcome`, `createdAt`, `endedAt`, `cycles`, `requests`, `maxContextTokens`, `nudges`, `pending`, `restateDue`, `anchor`, `baseline{tree,at}`, and for questions mode `state`, `descent`, `answer`, `trials[]`. Holds the **newest** state only. `cycles`, `requests`, `maxContextTokens` are written at the end of a cycle: a frame at work showed 0 for all three with 48 `usage` events logged. |
| `frames/<id>/head.md` | `frame-store.ts` | The opening message the frame got: who opened it, the line, the bet. Text. |
| `frames/<id>/approach.md` | `stack-engine.ts:452,564` | One assistant text: the first text of the frame, or the last text of a cycle that ended `end_turn`. Overwritten. |
| `frames/<id>/summary.md` | `frame-store.ts` | The answer as text, as given to the parent. Only on frames that have returned. |
| `frames/<id>/intent.json` | `frame-store.ts` | The frame's latest ending move (`FrameIntent`: descend, trial, answer...). For descend and trial it carries `line`, `scope`, `refs`, `tier`. Overwritten by the next one. |
| `events.jsonl` | `event-log.ts` | Append-only, one object per line: `ts`, `type`, `frame?`, plus fields per type (table below). A truncated last line is skipped by the reader. |
| `line.md` | `line-log.ts` | Append-only readable record, one `## <ts> ...` entry per state, descent, trial, trial delivery and answer, with the full text of each. The only place earlier state versions exist. |
| `watch.json` | `watchdog.ts` `WatchFile` | Rewritten every `tickSeconds` (15): `status`, `updatedAt`, `activeFrame`, `liveContext{frame,tokens,cap,fraction}`, `tokens{input,cacheRead,cacheWrite,output,churn}`, `usd`, `window{seconds,tokens}`, `lastStepResult{type,frame,at}`, `sinceStepResultSeconds`, `alerts[]{rule,scope,frame,value,threshold,since}`, `stop?`, `thresholds`. |
| `escalations/E-NNNN.md` | `escalation-store.ts` | Frontmatter `id`, `frame`, `status` (open, answered), `created-at`, `answered-at`; sections Question, Context, Options, Answer. None in the sample; shape read from `bh-polish2`. |
| `scratch/<frame id>/` | the frames | Files a frame made outside the project: designs, scripts, logs, screenshots. Answers point here. |
| `spill/<frame>-<n>.txt` | `spill.ts` | Tool results too large for the context (`spill` event: `tool`, `chars`, `path`). |
| `sequences.json` | `fsutil.ts` | Id counters (`{"F":9}`). |
| `../../status.txt`, `run.out`, `metrics.txt`, `config.json`, `GOAL.md` | launcher scripts in `~/code/harness-runs/` | Outside the run directory. `status.txt`: one line, and after the end the harness commit. `run.out`: the `watch` lines. `metrics.txt`: written only when the run has ended. |

Event types in the sample, with their fields (`ts`, `type` omitted). Others exist in the code and
were not seen (`escalation{id}`, `run_end{status}`, `watchdog_stop`, `throttled`, `budget_soft`,
`budget_hard`, `cap_exceeded`, `commit_failed`, `notify`, and those of plan mode).

| Type | Fields |
|---|---|
| `run_start` | `input`, `workdir`, `provider` |
| `frame_start` | `frame`, `kind`, `parent`, `depth`, `tier`, `cap`, `from`, `readOnly` |
| `cycle_start` / `cycle_end` | `frame`, `cycle`, `pending` / `frame`, `reason`, `intent`, `maxContextTokens`, `requests` |
| `usage` | `frame`, `requestId`, `input`, `cacheRead`, `cacheWrite`, `output`, `contextTokens` |
| `provider_report` | `frame`, `resumed`, token counts, `costUsd`, `models{<model>:{...,costUsd}}` |
| `tool_call` | `frame`, `name`, `builtin` (shell, read, write, edit, grep; absent for harness tools), `inputChars`, `path` (file tools only) |
| `tool_result` | `frame`, `name`, `chars`, `isError` |
| `harness_tool` | `frame`, `tool` (state, descend, answer), `ok` |
| `state` | `frame`, `version`, `picture` (count), `bets{bets,untried,promising,goodEnough,dead}`, `assumptions`, `readings` (counts), `restated`, `rowChanged` |
| `trial` / `trial_end` | `frame`, `trial`, `rivals` (count), `bets[]`, `tier` / `frame`, `trial`, `children[]`, `answered` |
| `descent` | `frame` (parent), `child`, `bet`, `from`, `readOnly`, `tier`, `compared`, and on a rival `trial`, `rival`, `of` |
| `push` / `pop` | `frame`, `child`, `refs`, `contextTokens`, `sinceAnchor`, `toolCallsSinceState`, `baseline` / `frame`, `outcome`, `maxContextTokens`, `requests`, `cycles` |
| `answer` | `frame`, `from`, `readOnly`, `happened` (count), `pointers` (count), `surprise` (bool), `ground`, `outcome` |
| `anchor`, `head_turn` | `frame`, `anchorVersion`, `contextTokens`, `at`, `native` |
| `commit` | `frame`, `sha` (the work tree commit made when the frame finished) |
| `spill` | `frame`, `tool`, `chars`, `path` |
| `watchdog` / `watchdog_clear` | `frame`, `rule`, `scope`, `value`, `threshold` (+ `reason`) |

Existing readers to build on: `buildStatus` (`status.ts`: run, stack, frame rows, usage by tier),
`buildMetrics` (`metrics.ts`: a `FrameMetrics` tree with `own` and `total` cost, wall seconds, bet,
expect, surprise, ground, trial), `watchLine` and `followRun` (`watch-follow.ts`: tail by byte
offset until the lock is gone).

## B. The model

Each field names its source. `frame.` = `frames/<id>/frame.json`; `ev:` = an event type in
`events.jsonl`; `derived` = computed by the inspector from the named sources.

### B.1 Run

| Field | Source |
|---|---|
| `id`, `status`, `phase`, `workdir`, `provider` | `run.json` |
| `name` (e.g. `bh-solo1`) | derived: directory two above the run directory. A guess: it holds for runs started by the launcher scripts only |
| `goal` | `input.md`, else `goal.md` (`buildStatus` reads the first line of `goal.md`, which in the sample is only a pointer) |
| `startedAt`, `endedAt` | `run.json.createdAt`; `ev:run_end.ts` |
| `live` | derived: `run.lock` exists and its pid is alive on this host (`followRun`) |
| `rootFrame`, `stack` | `run.json` |
| `budgetUsd`, `spentUsd` | `run.json.config.watchdog.budgetUsd`; `watch.json.usd` |
| `alerts` | `watch.json.alerts`, history from `ev:watchdog`, `ev:watchdog_clear` |
| `outcome` | `run.json.outcome` |
| `maxDepth`, `contextCap` | `run.json.config.limits.maxDepth`, `config.budget.cap` |
| `harnessVersion` (the commit of the harness that ran it) | not recorded today (only in `status.txt`, after the end, outside the run directory) |

### B.2 Frame

| Field | Source |
|---|---|
| `id`, `parent`, `depth`, `kind`, `tier` | `frame.` |
| `children` | derived: frames whose `parent` is this id, in id order |
| `status` | `frame.status`. Seen: `running` (at work), `waiting` (a child is below it), `done`. Also escalated, failed, overflow, exhausted |
| `model` | derived: `run.json.config.tiers[provider][tier]` (`metrics.ts`) |
| `createdAt`, `endedAt` | `frame.` |
| `label` (a short name for the tree) | derived: `frame.descent.bet` (e.g. `full-loop`); the root has none, so the first words of its want. A separate title is not recorded today |
| `state` | `frame.state` (newest version); see B.3 |
| `descent` (how it was opened) | `frame.descent`; see B.6 |
| `answer` | `frame.answer`; see B.8 |
| `trials` | `frame.trials[]`; see B.7 |
| `restateDue` | `frame.restateDue` (child id; the frame owes a restatement before it may descend) |
| `pending` | `frame.pending` (the input of its next cycle). Stale after use: the root still shows `{kind:'trial'}` an hour after the trial was delivered |
| `cycles`, `requests`, `maxContextTokens` | `frame.`, correct once a cycle has ended; while at work, derived from `ev:cycle_start`, `ev:usage` |
| `opening`, `firstWords` | `head.md`, `approach.md` |
| `scratch` (files it made) | directory listing of `scratch/<id>/` |
| `commit` | `ev:commit.sha` for the frame; `frame.baseline.tree` is the tree it started from |

A frame that does its work without calling `state` has no state (5 of 11 in the sample: the three
rivals and the two build frames F-0008, F-0009). The viewer then shows the descent as its want.

### B.3 State (versioned)

| Field | Source |
|---|---|
| `version`, `at` | `frame.state.version`, `.at`; every version: `ev:state.version`, `.ts` |
| `want` | `frame.state.want` |
| `picture[]`, `newest[]` (the statements new in this version, at most 2) | `frame.state.picture`, `.newest` |
| `readings[]` | `frame.state.readings` |
| `readingTaken` | not recorded today as a field; it is prose inside `want` ("Reading taken: ...") or a mark in a reading ("CHOSEN") |
| `bar` | `frame.state.bar` |
| `row[]` | `frame.state.row`; see B.4 |
| `assumptions[]` | `frame.state.assumptions`; see B.5 |
| `restatedAfter` (the answers it followed) | `line.md` heading "states (vN) after F-x, F-y"; `ev:state.restated` says only that it was one |
| `rowChanged` | `ev:state.rowChanged` |
| earlier versions, in full | not recorded today as data. `frame.json` keeps the newest only; the full text of every version is in `line.md` (entry `## <ts> <frame> states (vN)`, with Want, Picture, Readings, Bar, Row, Assumptions), which the inspector has to parse; `ev:state` has counts only |
| `diff` to the version before (bets added, dropped, standing moved; picture lines new) | derived from two versions, so it depends on the line above |

### B.4 Bet

| Field | Source |
|---|---|
| `name`, `why`, `standing` (untried, promising, good-enough, dead) | `frame.state.row[]` |
| `id` | not recorded today; the name is the key, and a frame may rename a bet between versions |
| `descents` (the children it was taken down in) | derived: children whose `descent.bet` equals the name. Held for all 10 descents of the sample; a guess that it always does |
| `standingHistory` | derived from the state versions (so from `line.md` today) |
| `whyStandingMoved` | not recorded today (the reason is prose in the picture) |
| `competesWith` / `addsUpWith` | not recorded today, on purpose: `CONCEPTS.md` says this shows when results come back |

### B.5 Assumption

| Field | Source |
|---|---|
| `what`, `check` | `frame.state.assumptions[]` |
| `since`, `until` (versions it stood in) | derived from the state versions |
| `status` (open, checked, dropped) and what checked it | not recorded today; an assumption simply leaves the list |
| `needsPerson` | not recorded today; a guess can be made from `check` ("User playtest.") |

### B.6 Descent

| Field | Source |
|---|---|
| `parent`, `child`, `at` | `ev:descent.frame`, `.child`, `.ts`; `frame.parent` on the child |
| `bet`, `why`, `for`, `expect`, `changes`, `worth`, `bar` | child `frame.descent` |
| `from` (context, line), `readOnly` | child `frame.descent`; `ev:descent` |
| `tier` | child `frame.tier`; `ev:descent.tier` |
| `compared` (what the way was weighed against) | child `frame.descent.compared`; `ev:descent.compared` |
| `trial{id,index,of}` | child `frame.descent.trial` |
| `line`, `scope`, `refs` | the parent's `intent.json` until its next move overwrites it; afterwards only as text in the child's `head.md`. As data: not recorded today |
| `parentTook` (what the parent had taken in since its last state) | `ev:push.toolCallsSinceState`, `.sinceAnchor`; as a sentence in `line.md` |
| `spent` against `worth` | `worth` is prose ("about 1.5 child build frames"); what was spent is derived (B.11). A comparable figure is not recorded today |

### B.7 Trial and rival

| Field | Source |
|---|---|
| `id`, `for`, `changes`, `worth`, `bar`, `tier`, `startedAt`, `deliveredAt` | parent `frame.trials[]` |
| `rivals[]{bet,why,expect}` | parent `frame.trials[].rivals` |
| `children[]` (one frame per rival, in order) | `frame.trials[].children`; `ev:trial_end.children`; each child's `descent.trial.index` |
| `answered` | `ev:trial_end.answered` |
| rival's answer, cost, surprise | the child frame (B.8, B.11) |
| `choice` (picked one, mixed, dropped all) and which | not recorded today. In the sample the winning rival's bet left the row and a new bet `build-poc` appeared; the choice reads only from the next state's prose and the next descent's `compared` |

Rivals run one after another (`frame-store.ts`: "one after another"; sample: 08:59, 09:01, 09:05).

### B.8 Answer

| Field | Source |
|---|---|
| `happened[]`, `surprise?`, `left`, `above?`, `pointers[]`, `ground` | `frame.answer` |
| `at` | `frame.endedAt`; `ev:answer.ts` |
| `early` (came back before the work was done) | derived: `ground` is `want-no-longer-holds` or `nothing-worth-its-cost` (`metrics.ts` counts these as early) |
| `outcome` | `frame.outcome`; a return without an answer has `outcome` and `summary.md` only |
| `pointerKind` (file, directory, commit) and whether it still exists | not recorded today; pointers are free strings (absolute paths, project-relative paths, "commit <sha>") |
| `expectationMet` | not recorded today, on purpose: there is no verdict; the presence of `surprise` is the signal |
| what the parent did with it | derived: the parent's next state version (`restatedAfter`), its `rowChanged`, and its next move |

### B.9 Escalation

| Field | Source |
|---|---|
| `id`, `frame`, `status`, `question`, `context`, `options[]`, `answer` | `escalations/E-NNNN.md` |
| `createdAt`, `answeredAt` | frontmatter `created-at`, `answered-at` (the store's `get` drops them; read the file) |
| open one for the run | `run.json.status = escalated`; `ev:escalation.id`; `frame.status = escalated` |
| which bet or assumption it concerns | not recorded today |

### B.10 Activity (what a live frame is doing now)

| Field | Source |
|---|---|
| `frame` at work | `run.json.stack` last entry; `watch.json.activeFrame` |
| `lastEventAt`, `idleSeconds` | derived: newest `ts` of any event of the frame, against now |
| `inFlight` (a tool that has not returned, and for how long) | derived: the last `ev:tool_call` of the frame with no later `ev:tool_result`. Calls and results carry no id, so pairing is by order (a guess that it is safe; calls can overlap, as two `read` calls did at 10:50:15Z) |
| `recentTools[]{at,name,path?,inputChars,resultChars,isError,seconds}` | `ev:tool_call`, `ev:tool_result` |
| what a tool call asked (the shell command, the search pattern) | not recorded today. 254 of the sample's 295 tool calls are `shell` with `inputChars` only, so "what is it doing" is today "a shell call of 903 characters" |
| what the frame last said or thought | not recorded today, except `approach.md` (one text, see §A) |
| error text of a failed tool | not recorded today (`isError` only) |
| `context{tokens,cap,fraction}` | `watch.json.liveContext`; per frame, the last `ev:usage.contextTokens` against `ev:frame_start.cap` |
| `cycle`, `harnessMoves` (state, descend, answer and whether accepted) | `ev:cycle_start.cycle`; `ev:harness_tool.tool`, `.ok` (a refused `descend` shows as `ok:false`, without the reason: not recorded today) |
| `stall` | `watch.json.alerts[rule=stall]`. The rule measures seconds since the last push or pop in the run (`sinceStepResultSeconds`), not silence: F-0009 was flagged at 602 s while it logged a tool call every few seconds. The viewer shows both: "no return for 41 min" and `idleSeconds` |
| `filesTouched` | `ev:tool_call.path` for write and edit; changes made through `shell`: not recorded today (after the frame ends, `git show <ev:commit.sha>` in `workdir` lists them) |
| `throttled` | `ev:throttled` (not seen in the sample) |

### B.11 Cost

| Field | Source |
|---|---|
| `own.tokens{input,cacheRead,cacheWrite,output}`, `own.requests` | sum of `ev:usage` for the frame |
| `own.usd` | derived: tokens times `run.json.config.prices[model]` (`metrics.ts` `usdOf`); run total in `watch.json.usd` |
| `total` (the frame and all below it) | derived over the tree (`FrameMetrics.total`). `CLAUDE.md` (ANT-117) says this over-counts on a deep run; the sums in §D were made by hand from `ev:usage` and add up to `watch.json.usd` |
| `wallSeconds`, `ownSeconds` (not waiting on a child) | `frame.createdAt`..`endedAt`; `ev:cycle_start`..`ev:cycle_end` |
| `peakContext` | max `ev:usage.contextTokens`; `frame.maxContextTokens` |
| `toolCalls{name:count}`, `producedChars`, `ingestedChars` | `ev:tool_call`, `ev:tool_result` (`metrics.ts` `applyEvent`) |
| `budgetLeftUsd` | derived: `config.watchdog.budgetUsd` minus `watch.json.usd` |
| the provider's own figure | `ev:provider_report.costUsd`. At 10:50Z these summed to 11.65 USD against 8.79 from the usage events and config prices. Why they differ is not established (see E.5) |

### B.12 The gaps, in order of what they cost a viewer

1. What a tool call asked (B.10): without it "look in at what each is doing" shows names and sizes.
2. Earlier state versions as data (B.3): the state history, bet standing history and every diff
   rest on parsing `line.md`.
3. What the frame last said (B.10).
4. The choice a trial ended in (B.7).
5. The rest: `harnessVersion`, `readingTaken`, bet `id`, `whyStandingMoved`, assumption `status`
   and `needsPerson`, descent `line/scope/refs` as data, `spent` against `worth`, `pointerKind`,
   the escalation's subject, tool error text, the reason a harness move was refused, files changed
   through `shell`, a frame title. `competesWith` and `expectationMet` are absent on purpose.

## C. Derived views

**C.1 The tree.** One row per frame, children indented, in id order. A row: status mark, id, label
(the bet), tier, standing of its bet on the parent's row, cost of the subtree, and one status
phrase by rule: at work → what `inFlight` or the last tool was and `idleSeconds`; waiting → "waits
on <child>"; done → ground, and "surprise" when the answer has one; escalated → the question's
first line. Rivals of one trial are grouped under a trial row. Sources: B.2, B.4, B.7, B.10, B.11.

**C.2 The active path.** `run.json.stack`, root first. Per level: the want (or the descent's
`for` when the frame has no state), the bar, the row with standings, and which bet is being taken
down. This is *the line* of `CONCEPTS.md` with the rows added; a child's `head.md` holds the line
as its parent wrote it.

**C.3 One frame's detail.** Opened from: the descent (bet, for, expect, changes, worth, compared,
from, read-only). Holds: the state (want, picture with `newest` marked, readings, bar, row,
assumptions). History: each version with its `restatedAfter` and the diff to the one before.
Children: each descent with its expectation next to the answer's `happened` and `surprise`. Came
back with: the answer. Now: activity. Cost: own and subtree. Files: scratch, pointers, commit.

**C.4 The timeline.** The entries of `line.md` in order (state, trial, descent, answer, trial
delivered), joined with `ev:watchdog`, `ev:commit`, `ev:escalation`, `ev:run_end`, each one line
with its time. `watchLine` already renders most. Tool calls are left out unless asked for; they
are 60% of the events (589 of 989 in the sample).

**C.5 Cost by subtree.** The tree with `own.usd`, `total.usd`, share of the run, `wallSeconds`,
requests and peak context per frame, and the budget line. A trial sums its rivals.

## D. Queries

Read-only. Every result carries `asOf` (the newest event `ts` read) and `live`. `run` is a run
directory, or a run name resolved under a runs root to its latest run (`latestRunDir`). Results are
JSON; `format: "text"` gives the same content as plain text where noted. A UI polls `timeline` and
`activity` with `since`; an MCP tool maps one to one onto a query, with the same names.

| Name | Arguments | Result |
|---|---|---|
| `list_runs` | `root?` | `[{name, id, status, live, startedAt, spentUsd, goal (first line)}]` |
| `run_summary` | `run`, `format?` (text default, json) | Text as below; json: `{run: Run, path: C.2 rows, alerts, openEscalation?, recent: last 5 timeline entries}` |
| `frame_tree` | `run`, `under?` (frame id), `depth?`, `format?` | `{root: TreeRow}` with `TreeRow = {id, label, tier, status, betStanding?, trial?, usdTotal, phrase, children[]}` (C.1); text: the indented tree |
| `active_path` | `run` | `[{id, depth, want, bar?, row[], taking? (bet name), stateVersion?}]` (C.2) |
| `frame_detail` | `run`, `frame`, `history?` (bool), `format?` | `{frame: Frame, descent?, state?, versions?[]{version, at, restatedAfter, diff, state}, children[]{descent, answer?}, answer?, activity?, cost, files{scratch[], pointers[], commit?}}` (C.3) |
| `timeline` | `run`, `since?` (ts), `frame?`, `kinds?[]`, `tools?` (bool), `limit?` | `[{ts, frame?, kind, text, ref?}]` (C.4) |
| `activity` | `run`, `frame?` (default: the frame at work), `last?` (default 10) | `Activity` (B.10) |
| `cost` | `run`, `under?` | `{budgetUsd, spentUsd, rows: [{id, label, depth, ownUsd, totalUsd, share, wallSeconds, requests, peakContext}]}` (C.5) |
| `escalations` | `run`, `open?` (bool) | `[Escalation]` (B.9) |
| `read_file` | `run`, `path` | The text of a file under the run directory (scratch, spill, `head.md`, `summary.md`), size-capped; refused outside it. Whether it also reads the work tree and returns images: E.4 |

`run_summary` in text, built by hand from the sample at 2026-12-24T10:52:04Z (costs from
`ev:usage` and `config.prices`; they add up to `watch.json.usd` 9.03):

```
bh-solo1  run 20261224-085739-goal-md  running (live)  1h54m  $9.03 of $50  11 frames, depth 4 of 4
Goal: a single-player structure for Battlehounds, with a design theory and one playable Unity POC.

Active path
  F-0001  want: single-player structure, compelling on its own terms; reading taken: Holdfast (R2)
          bar: POC, one holdfast night, 3 waves, verified by a scripted run
          row: build-poc (promising) <-  design-doc (untried)  concept-expedition-extraction (untried)
               concept-warband-run (dead)
  F-0005  build-poc: a playable Holdfast POC F-0001 can point the user at
          row: spike-skeleton (good-enough)  full-loop (promising) <-  tune-verify (untried)
  F-0007  full-loop: bring the skeleton to the POC bar          state v3, restated after F-0009
          row: core-loop (good-enough)  hud-menu-doc (good-enough)  fixups (promising) <-
  F-0010  fixups: close the unverified items (purse charge, respawn, HUD re-run)
          row: do-fixups (promising) <-
  F-0011  do-fixups, at work (sonnet, may change): 3 shell calls in 10 s, last returned 0 s ago,
          context 24 886 of 300 000 (8%)

Done so far
  Trial F-0001/T1, 3 rivals read-only, $2.41: warband-run, holdfast-defense, expedition-extraction.
    All answered, each with a surprise. Next state: build-poc promising, warband-run dead.
  F-0006 spike-skeleton  $3.19  33 min  want-met, surprise: the camp is at site A2, not A1
  F-0008 core-loop       $0.81  25 min  want-met, surprise: there is no torchbearer profile
  F-0009 hud-menu-doc    $0.90  41 min  want-met, surprise: the staging camp had no Outpost
  Commits in /Users/max/gamedev/battlehounds: c978ffb, f83d9ad, 4a9e9c6

Open assumptions (need a person): the user playtests for fun (F-0001); wave sizes are holdable by
  an active player (F-0007)
Alerts: none now. Earlier "stall" on F-0006, F-0008, F-0009: no descent or answer for 10 min while
  each was working; all cleared when the frame answered.
Cost by subtree: trial 2.41 | F-0005 build-poc 5.91 (F-0006 3.19, F-0007 full-loop 2.26) | root own 0.72
```

Two lines of this are beyond what the files give without judgement: the shortened wants and the
shortened surprises (the recorded texts run to several sentences; the summary takes the first
clause, or the bet name), and "need a person" (B.5 `needsPerson`, a guess from `check`).

## E. Open questions

1. **Record what a frame is doing?** Today a tool call logs its name and size only, and no
   assistant text is kept. Recommendation: yes; add to `tool_call` a `summary` of the input cut to
   about 200 characters (the command, the pattern), and log each assistant text cut to about 300
   characters as an event. Small cost in log size; it is the whole of "look in". Uncut inputs stay
   out of the log.
2. **Keep every state version as data?** Recommendation: yes; write `frames/<id>/states/vN.json`
   at each `state` call (with `restatedAfter`), and let the inspector parse `line.md` only for runs
   made before that. The same build records a trial's choice only if the user wants a field for it:
   that needs a word in the `state` or `descend` tool, so it is a concept question first
   (`CONCEPTS.md` §6.0). Until then the viewer shows the rivals beside the next state's row.
3. **Where does the inspector live?** Recommendation: one read-only module in the harness
   (`src/core/inspect/`) over a runs root, used by three thin fronts: a CLI verb (`harness
   inspect`), the MCP server, and the UI's local server. No daemon and no database; a live view
   polls `events.jsonl` by byte offset as `followRun` does.
4. **How far do files go?** Answers point at scratch files, screenshots, project files and
   commits. Recommendation: the UI shows scratch files and images inline and a commit's file list
   through `git show` in `workdir`; over MCP `read_file` returns text under the run directory only,
   and paths for everything else, so a remote session cannot read the project through it.
5. **Which cost is shown?** The usage events priced by `config.prices` gave 8.79 USD where the
   provider's reports summed to 11.65 (B.11). Recommendation: show the first (it is what the
   watchdog's budget stop uses, `watch.json.usd`), label it "at configured prices", and file the
   difference as a separate item to explain before the figure is trusted in comparisons.

## F. Decided (user, 2026-12-24)

The user saw three sketches (https://claude.ai/artifact/KbwPSzpUUUz53pUrjScG7L) and chose: the
simplicity of A (the stack: the frame at each level front and centre) with the data and metrics of
C (the timeline). B (tree and detail) is rejected: "too hierarchical, it looks like a file system
and the semantic meaning at each layer gets lost". Both a terminal version and a web version are
wanted, and MCP access. Section E's five recommendations are adopted (the user left the choices to
the supervisor).

**Architecture.** The harness owns the data and serves it; everything else is a thin front.

- `src/core/inspect/`: the read-only model and the queries of section D, over a runs root.
- `harness serve --runs <root> [--port]`: one local server with (1) the queries as JSON over HTTP,
  (2) a live event stream per run, (3) the web view as static files with no build step, (4) the
  same queries as MCP tools at `/mcp`. `harness mcp --runs <root>` offers the MCP tools over stdio.
- `harness inspect <run>`: the plain-text summary (D) on stdout, for scripts and chat replies.
- The terminal view is a command of the `anthill` CLI (Go, bubbletea and lipgloss, as its other
  views), a client of the server's JSON. It is a separate backlog item.

**The view (web and terminal show the same things in the same order).**

1. Run strip: name, status, elapsed, cost of limit, frames and depth, the goal in one line, alerts.
2. The stack, the main area: one card per level of the active path, the top of the stack first,
   each indented one step. A card shows the bet it was sent for, its want, its bar when it has one,
   its row as chips by standing with the bet now below it marked, and on one quiet line its own
   metrics: state version, time open, cost of its subtree, descents sent and answered. The frame
   at work is marked and shows what it is doing now (E.1). A level that held a trial shows the
   rivals side by side inside its card, with the chosen one marked when the next state shows it.
3. Under the stack, a time strip (from C): one thin lane per level over the run's time, a bar per
   frame, with marks for a trial, a surprise, an alert and a restatement, and the cumulative cost
   under it. Selecting a bar or a mark selects that frame.
4. A side column (below the stack when narrow): what came back so far (each answered descent: its
   bet, cost, time, ground and surprise in one line), what needs a person (assumptions whose check
   is a person, and escalations), and alerts.
5. Selecting a level or a returned frame opens its detail in place: the state versions with what
   changed between them, and each descent as "expected" beside "came back".
A frame that is not on the active path is reached through "what came back" or the time strip, never
through an outline of the tree.

**Amended (user, 2026-12-25): the tree replaces the stack.** The stack hid the shape of the run.
The user wants to see how many ways a frame explored: a single line straight down says a frame
passed its want down without trying alternatives; one wide row says a frame built to a sequence;
a tree about as wide as it is deep is what we hope for. So items 2 and 5 become:

2. The tree, the main area: every frame of the run as a node, each descent of a frame a child on
   the row below it, in the order sent. A node shows its id, its label (the bet), a gist (the
   first clause of what it was sent for, else its want, at most 90 characters, `gistOf`), its cost
   of subtree, time open and ground, and marks for a trial rival (index of n), a surprise and the
   number of children. The edges of the active path are drawn strong, the frame at work is
   marked, rivals hang on dashed edges, and with a time picked on the strip the frames opened
   later fade. A line over the tree gives its shape: frames, rows, the widest row, how many
   frames sent work down and how many children each had on average. A "fit" toggle scales the
   whole tree into the panel. The view carries it as `View.tree` (`GraphNode`).
5. Selecting a node (or a bar, a mark, a returned frame) shows that frame in the detail panel at
   the top of the side column: the card of item 2 of the stack (want, bar, row, what it is doing
   now, rivals) and the detail of C.3. With nothing selected the panel shows the frame at work.

This is not the rejected sketch B: B was an indented outline that read like a file system; the
tree here is drawn as a tree, and its point is the shape.
