# portal-see1 against plain opus: cost, result, scale

## Summary

1. **Cost.** The harness run cost $13.45 on its own price table (about $15.8 as Claude Code
   prices it) and used 26.8M tokens in 348 requests. The root cost $0.66 (5%), the six children
   $12.80 (95%); the four build items on opus took $11.74. It was not cost efficient at this
   size: the plain session cost $5.65 on the same table ($6.28 as billed), 2.4 times less.
2. **Did it win anything?** It produced more: 4 views touched against 2, 1450 added lines against
   857, 11 new tests against 4. It did not produce better ideas: its main new view (Parts) and
   the plain session's (Gist) are the same idea, and the plain session has three ideas more. For
   a search for ideas I would rather have the plain result; for code to merge, the harness
   result. Over a planner that briefs one subagent after another, the run shows no gain.
3. **Scale.** The evidence mostly supports the belief. Plain opus finished in one session: 21
   minutes, 223k of a 1M window, no subagents. But it did less work. By arithmetic, not
   measurement, the costs would meet at the amount of work the harness did, about twice the
   plain session's scope; the harness is cheaper only beyond that, and slower throughout.

One run each, no user rating; views judged from screenshots and reports, neither branch run.

## Sources and conditions

- Harness run `portal-see1`: `~/code/harness-runs/portal-see1/` (`metrics.txt`, `run.out`, and
  under `logs/20261222-171048-goal-md/`: `line.md`, `report.md`, `metrics.json`, `events.jsonl`,
  `run.json`, `escalations/E-0001.md`, `scratch/F-0003..F-0007`). Code: `~/code/portal-portal-see1`,
  branch `portal-see1`.
- Plain run `portal-naive1`: `~/code/harness-runs/portal-naive1/` (`result.json`, `status.txt`,
  `stream.jsonl`, `scratch/REPORT.md`, `scratch/shots/`). Code: `~/code/portal-portal-naive1`,
  branch `portal-naive1`. One Claude Code session on opus, no harness.
- Both start from commit `354bf73` with the same first paragraph as goal.

The conditions differ in three ways:

- **Permission to skip Paper.** The harness run began without it, found the rule in
  `docs/design.md`, and stopped to ask (`E-0001.md`). The plain run had the permission in its
  `GOAL.md`. So it is not known whether plain opus would have asked.
- **Budget stop.** The harness run was stopped once by its $10 cap and resumed with a $14 cap
  (`run.out`, `config.json`). The child that was running started again from nothing; see below.
- **Overlap.** The plain run ran 23:12:15 to 23:33:05 UTC (`stream.jsonl`). The harness run's last
  17 minutes, 23:11:53 to 23:28:44 (`events.jsonl`), ran at the same time on the same machine.
  Both ran a local server and the test suite. The effect on either wall time is unknown.

## The numbers side by side

| | Harness `portal-see1` | Plain opus `portal-naive1` | Source |
|---|---|---|---|
| Cost, harness price table | $13.45 | $5.65 (computed) | `metrics.txt`; `result.json` usage times the table in `metrics.txt` |
| Cost, as Claude Code prices it | about $15.8 | $6.28 | `events.jsonl` provider reports; `result.json` |
| Tokens, all kinds | 26,791,476 | 15,502,068 | sums of the four rows below |
| Input, uncached | 714 | 220 | `metrics.txt`; `result.json` |
| Cache read | 25,769,685 | 15,213,267 | same |
| Cache write | 790,851 | 211,166 | same |
| Output | 230,226 | 77,415 (21,616 thinking) | same |
| Requests | 348 | 110 (118 turns) | `metrics.txt`; `stream.jsonl` message ids, `result.json` |
| Tool calls | 421 | 117 | `metrics.json`; `stream.jsonl` |
| Subagents | 6 children, one at a time | 0 | `metrics.txt`; `result.json` `subagent_stats` |
| Wall time, start to end | 6 h 17 min 56 s | 20 min 51 s | `metrics.txt`; `status.txt` |
| Wall time, working | about 56 min | 20 min 51 s (11 min 40 s in the API) | `events.jsonl` gaps; `result.json` |
| Context peak | 167,289 (child F-0003); root 16,231 | 223,075 of 1,000,000 | `metrics.txt`; `stream.jsonl` usage |
| Mean context per request | about 76k | about 140k | tokens in, divided by requests |
| Commits | 5 | 3 | `git log 354bf73..<branch>` |
| Diff | 18 files, +1450 −33 | 9 files, +857 −7 | `git diff --shortstat` |
| of which `src/` | +1119 | +767 | `git diff --numstat` |
| of which `test/` | +328 | +90 | same |
| Tests reported passing | 412, 11 new | 405, 4 new | `scratch/F-0007/REPORT.md`; `scratch/REPORT.md` |
| Views produced | 2 new pictures (Flow lines, Parts), 2 changed (Map, drill-down) | 1 new tab (Gist), 1 changed (Map) | reports and screenshots |
| Code bases tried on | 1 (portal) | 3 (portal, spark, anthill-factory) | reports |

Notes on the cost rows. The harness prices cache writes at $5 per million tokens. Claude Code
charged $8 for both runs (one-hour cache), which is why each run has two figures. The harness's
provider reports sum to $16.47, but each of the root's eight resumed reports seems to count its
first 9,464-token cache write again; without that the sum is about $15.8. I did not check this
against billing. The ratio is 2.4 to 2.5 on either basis.

## 1. Cost of the harness run

### Per frame

| Frame | Model | What | Requests | Wall | Context peak | Cost | Share |
|---|---|---|---|---|---|---|---|
| F-0001 | opus | root: 8 states, 7 descents, 1 escalation | 17 | whole run | 16,231 | $0.66 | 5% |
| F-0002 | opus | survey, read-only | 25 | 1:05:07 | 85,032 | $0.80 | 6% |
| F-0003 | opus | item 1: weighted Map, plumbing strip | 89 | 0:14:14 | 167,289 | $3.67 | 27% |
| F-0004 | opus | item 2: Flow lines picture | 42 | 0:08:55 | 115,174 | $1.85 | 14% |
| F-0005 | opus | item 3: drill-down | 62 | 0:10:49 | 131,403 | $2.32 | 17% |
| F-0006 | opus | item 4: Parts tab | 97 | 0:44:42 | 152,679 | $3.90 | 29% |
| F-0007 | sonnet | item 5: call direction follow-up | 16 | 0:02:51 | 55,141 | $0.26 | 2% |
| Total | | | 348 | 6:17:56 | 167,289 | $13.45 | |

All from `metrics.txt`. Root against children: $0.66 against $12.80. Opus against sonnet: $13.19
against $0.26.

### Where the money went

- **By token kind** (computed from `metrics.txt`): cache read $5.10 (38%), output $4.53 (34%),
  cache write $3.82 (28%). The plain run on the same table: cache read $3.04 (54%), output $1.55
  (27%), cache write $1.06 (19%).
- **The root is cheap and stays small.** It never held more than 16k tokens and made two tool
  calls of its own (one shell, one grep). The stack's promise about the top level holds.
- **The children are not small.** Each build child grew to 115k–167k. That is not far below the
  plain session's 223k. Throwing context away between items kept the mean context per request
  at about half the plain run's, but the run made 3.2 times as many requests.
- **Learning the code five times.** The plain session had 97k of context when it wrote its first
  source file, and learned the code once (`stream.jsonl`). The harness run learned it in the
  survey (85k) and again in each build child: their context at the first file write was 94k,
  73k, 67k and 72k (`events.jsonl`). The four build children spent about $2.9 before their first
  write. That figure includes starting the server and taking "before" screenshots, so it is an
  upper bound for re-learning. It is 22% of the run.
- **The budget stop cost $0.85.** F-0006 had made 28 requests and held 86k of context when the
  cap stopped it. After the resume its first request held 11.5k: it began again from nothing
  (`events.jsonl`). Without the stop the run would have cost about $12.60.
- **Output is three times the plain run's** (230k against 77k tokens) for 1.7 times the diff.
  The children also wrote reports, answers, helper scripts and more tests.
- **Per added line**, on the harness table: $9.30 per thousand lines against $6.60. That is 1.4
  times, not 2.4. Much of the cost gap is that the harness run did more work.

### Finding

At this size the harness costs more for the same kind of result. Most of the extra is work the
plain session chose not to do; the rest is re-learning per child and the restart. The root's own
overhead is not the problem: at 5% it could be free and the answer would be the same.

## 2. Did the harness approach win anything?

### What each built

Harness (`report.md`, `scratch/F-0003..F-0007/REPORT.md`):

- **Map, changed.** Parts ordered by importance. Five core boxes are larger with a weight bar.
  Six glue parts fold into a "Plumbing · 6" line. Infra becomes a Plumbing row at the bottom.
- **Flow lines, new, on the Flows tab.** The top 8 of 93 flows as rows over columns of spec
  parts. Numbered stops, "7 of 8" counts under each column, plumbing folded into one column.
- **Drill-down, changed.** 12 lines instead of about 52. A caption names the three main paths
  through the part in words and counts what was left out.
- **Parts, new tab.** Spec parts in four columns along the request path. Each box has a name, a
  one-line role from the spec, lines of code and flow count. The 8 heaviest calls are drawn.
- **Follow-up on sonnet.** Real call direction in Parts in place of a guess.

Plain (`scratch/REPORT.md`, final message in `result.json`):

- **Gist, new tab.** Five columns: calls in, ways in, the core, ways out, keeps and calls. Circle
  area is lines of code, a ring is the share of flows, line width is calls. A one-sentence
  headline. Glue goes in a tray, each with its reason.
- **Inside Gist:** concept chips (words that name files in several parts) with a concept by part
  grid; follow a flow with numbered stops; spec against code, lighting 19 connections the code
  makes that the spec does not draw.
- **Map, changed.** A weight bar per box, heavy parts outlined, glue dimmed. Concept chips above.
- It seeded two other repos into the local server, and fixed two problems that showed there.

### What the screenshots show

I looked at `after-map.png`, `after-flows.png`, `crop-after-platform.portal.useCases.png` and
F-0007's `after-parts.png` for the harness, and `01`, `04`, `05` and `10` in `shots/` for the
plain run.

- **Parts and Gist are the same idea.** Parts along the request path, sized by importance, glue
  set aside. Both reached the same finding about portal: the code goes around Use cases. The two
  runs reached it separately. The plain run got there for less than half the cost.
- **Gist is more a picture.** Size tells you what is big before you read anything. The goal asks
  for reasoning by looking, not reading. Parts is tidy and legible but is mostly boxes of text;
  you read roles and numbers. Its lines meet in one gutter and are hard to follow.
- **Gist is rougher.** Lines run through labels ("Use cases" and "Code readers" are struck
  through in `10`). The spec against code overlay is a red tangle. Colour carries meaning.
  Concept words are weak ("flow", "system", "try", "change"). It set aside Claude adapters,
  which matters. The report admits the last three.
- **The harness views are more disciplined.** Text sizes hold. Colour carries nothing. Each
  report lists where it departs from `docs/design.md`. Each part has before and after shots.
- **Flow lines is the harness run's best picture.** It is clear at a glance where flows meet.
  The left-to-right order is only roughly the call order, so you still read the numbers.
- **The drill-down change is a text caption.** The lines on the map are still hard to follow;
  the child's own report says so. It helps, but not by looking.
- **The plain run has ideas the harness run lacks:** concepts that cut across layers, spec
  against code as a picture, and a check on other code bases. **The harness run has work the
  plain run lacks:** the Flows tab and the drill-down are untouched in the plain branch.

### Against the goal text

| The goal asks for | Harness | Plain |
|---|---|---|
| Looking, not reading | Flow lines yes; Parts and drill-down lean on text | Gist yes; cluttered in places |
| Incremental improvements | Map, drill-down | Map only |
| Novel ways | Flow lines, Parts | Gist with concepts, follow a flow, spec against code |
| Developers recognise their abstractions | Parts: names and roles from the spec | Gist: names, spec text on hover, concept words |
| Important rises, glue falls away | yes, three views | yes, two views |

### Which I would rather have

- **As a search for ideas, the plain result.** The goal says to explore, and the user said the
  design will be redone in Paper. On that reading rough but varied beats tidy. The plain run
  gives more distinct ideas, tried on three code bases, for $6 and 21 minutes.
- **As code to keep, the harness result.** More views covered, 11 tests against 4, design rules
  followed and departures stated.
- **Weighed together, the plain result at this price.** The harness result is larger, not
  better, and the extra is mostly the two incremental changes.

Uncertain: one run each. No user rating. I did not run either branch, so interaction (hover,
follow a flow) is judged from stills. Test counts are as reported. A second plain run could be
narrower or wider than this one.

### Against a planner with one subagent per step

This was not measured. The run itself is the evidence.

- The row's four titles are the survey child's own list of ideas, regrouped (`line.md`, F-0002's
  answer and state v3). No title, order or count changed until a fifth was added.
- What did change is the brief for each next item. Item 2 was told to reuse item 1's
  `weightsOf`. Item 3 was told to reuse item 2's `flowLines`. Item 4 changed shape: item 3 found
  that a grid cannot show step order, so the brief moved from "concepts with plain names" to
  "laid out along the request path". This is the clearest case of an answer changing the next
  step.
- A planner that writes all briefs first would have missed those three. A planner that writes
  each brief after the last subagent returns would not. An ordinary Claude Code session with
  subagents works the second way. Against that, the run shows no gain.
- The root never looked at a picture. Its only own tool calls were one shell and one grep
  (`metrics.txt`). It took each child's judgement as fact. So "evaluated as it went" means the
  children judged their own work and the root folded that in.
- What the harness adds beyond the pattern: a root that stays at 16k however long the run, a
  readable record of every state and brief (`line.md`), a budget stop that can be resumed, and
  a way to stop and ask. These matter for long unattended runs. They did not change the result
  here.

## 3. How does it scale at this size?

The belief to test: larger work than this will be rare; this is about the point of diminishing
returns; if plain opus does this in one session the approach has no practical merit.

**What supports it**

- Plain opus did finish in one session: 21 minutes, 223k of a 1M window, no compaction, no
  subagents (`result.json`, `stream.jsonl`). The problem the stack exists for, a context too
  large to keep, did not arise.
- This is the second measured comparison with the same sign. On spark it was about $5 against
  $2 (`2026-12-22-naive-opus-baseline.md`). Here it is $13.45 against $5.65.
- The harness was slower even with the waits removed: 56 minutes of work against 21. Its
  children run one at a time, and here they had to, since each built on the one before.

**What qualifies it**

- Plain opus did not do the same amount. It stopped by choice with about 60% of the diff and
  half the views. "Opus does this in one session" is true of the goal, not of the harness run's
  scope.
- A single session gets dearer as it goes. Its context grew about 1.5k per request while
  building. At the end each request paid about $0.045 just to re-read the context. The harness
  run's mean was about $0.015 per request.
- Arithmetic, not measurement: had the plain session gone on to the harness run's amount of
  work (1.7 times its requests, context near 340k), it would have cost about $12 on the harness
  table. The harness cost $13.45, or $12.60 without the restart. So the cost lines cross near
  this run's own scope, about twice what the plain session did. Beyond that the harness is
  cheaper per part, at roughly $2–4 a part. This assumes the session keeps its quality at
  300k and more, which nothing here tests.

**Finding**

The belief holds for cost and time at this size, and the reason is a little different from "it
has no merit". The harness is not far behind per unit of work. It did more than was needed to
answer the goal, and it cannot be faster than one session. Its gain starts at about twice this
size. If such work is rare, the gain is rare.

The one thing it did that the plain session did not is keep going across the whole breadth of
the goal. Whether that needs a harness is untested. A plain session told to lay out the parts
and work through them may do the same.

## The row, briefly

- Laid out as four parts at state v3, right after the user's answer. Two were marked
  incremental and two novel, matching the goal's wording (`line.md`).
- Executed in order, one child each. All done, none dropped, none reordered (`metrics.txt`:
  parts 1, items done 5, dropped 0).
- Each return reshaped the next brief, as listed above. The root restated after every return.
- A fifth item was added from item 4's own named weak spot and given to sonnet: $0.26, 3
  minutes. The child's judgement was that the gain was modest.
- No alternatives were weighed (`metrics.txt`: alternatives 0). The user regards that as fine
  here, since the goal asked for everything. The run does not show whether a frame would lay
  out alternatives when the goal does not name them.
- Each child reported honestly on its own work: weak spots, what was not done, "gain modest".
  That is the evaluation the user valued. The limit is the one above: the root did not look for
  itself, and no part was ever judged to have failed.
- Open from `CONCEPTS.md` §6: whether a frame ever changes or drops a row after a part. Here it
  added to the row. It did not drop or reorder.

## Wall time

Total 6:17:56 (`metrics.txt`), split from gaps in `events.jsonl`:

| | Time |
|---|---|
| Waiting for the user's answer to E-0001 (18:16:32 to 22:05:23) | 3:48:51 |
| Waiting for the cap to be raised (22:42:25 to 23:11:53) | 0:29:28 |
| Four silent waits inside F-0002 | 1:03:23 |
| Working | about 0:56 |

- **F-0002, 65 minutes for 25 requests.** Its working time was under two minutes. The rest is
  four waits of 903, 921, 1041 and 938 seconds. Each sits between a request going out and its
  response coming back. The log has a stall alarm (909 s against a 600 s threshold) and no
  retry, throttle or error event. So the logs do not give the cause. Four waits of nearly equal
  length, each ending in a normal response, look like a request that hung and was retried after
  a timeout. That is a guess. The plain run had not started, so it was not the cause.
- **F-0006, 44 minutes.** 29:28 of it is the budget stop. Working time was about 15 minutes: 2
  before the stop and 13 after. The 2 before were repeated, since the frame restarted.
- **F-0002 could not do part of its question.** It was read-only and had no shell. It was asked
  to run the server and take screenshots, and judged from old images in the repo instead.
- The other stall alarms (F-0003, F-0005, F-0006) are not waits. No gap over two minutes exists
  in those frames; the alarm seems to count time since the last step result.

## Direction

What the two runs say: for goals of this size, a plain opus session gives a comparable answer
for 2.4 times less money and at least 2.7 times less time. The harness's root and line work as
designed. Its cost is in the children, which are full-size sessions that each learn the code
again. The row behaved well and is the part worth keeping.

Options:

- **A. Use plain sessions for work of this size; park the harness.** No more development for
  now. Bring it out for a job clearly more than twice this size, or one that must run
  unattended for hours with a budget stop.
- **B. Take the row out of the harness.** Write it as a short instruction or skill for a plain
  session: lay out the parts, do them in turn, restate after each, say what each taught. Run it
  once on this same goal. Cost about $6–12. It answers the open question in section 3: does
  breadth need a harness?
- **C. Keep developing the harness for larger work.** The run points at what to fix first:
  children re-learning the code (start from context, or pass a code map down), parts on sonnet
  by default (the one sonnet child cost $0.26), a resume that does not restart the child, and a
  root that looks at the evidence itself.
- **D. One more harness run on a goal about three times this size** before deciding, to test
  the crossover arithmetic instead of trusting it.

Recommendation: A and B together. The evidence for A is two comparisons with the same sign. B
is cheap and tests the only advantage the harness showed here. C and D are worth their cost
only if larger work turns out to be common, and the user's own estimate is that it will not be.
The decision is the user's.
