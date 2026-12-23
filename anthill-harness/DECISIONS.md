# Context-stack harness: design decisions

This file records the forks in the road that shape how the harness executes a goal: the
approaches considered for each, the one in force, what it implies, and the evidence behind
it. Each entry is a decision we may revisit when runs on bigger missions give more data. Where
cheap, the alternative is kept behind a config switch so a run can try it and `harness metrics`
can compare the outcome.

**Objective every decision serves:** cost efficiency together with quality of output and
preservation of context. Delegation, rewinding and frame depth are means, never goals: a strong
model doing work itself is correct when the work needs that reasoning and its context is small,
and a handover is wrong when it costs more than it saves.

**How to revisit a decision:** flip its switch (or check out the commit named), run the same
plan, and compare `metrics.json` / `runs.jsonl` with the recorded run. Live runs spend
subscription quota: run them only to answer a question this file asks.

Status values: **in force**, **planned** (decided, backlog item open), **open** (undecided,
waiting for data).

---

## D1. Who chooses a step's model

- **Options.** (a) Every frame runs on the frame model (opus). (b) A frame delegates bulk work
  to cheaper subagents on its own initiative. (c) The parent picks the tier (small / medium /
  large) when it pushes a step.
- **In force: (c)**, `handoff.tier`, default `models.frame`. Settled-design steps run on
  medium; large is reserved for open design, subtle bugs, cross-cutting work. Commit 5778c0c.
- **Evidence.** 2026-12-21 demo: under (b) step frames read their brief as a spec and did
  everything themselves on opus (run 2, killed). Under (c) all five steps ran on sonnet, demo
  9/9, cost $1.53 vs $1.72 all-opus.
- **Implications.** The parent's brief must be a spec for medium steps. Tier share is visible
  in `harness metrics` (by tier).
- **The frame model stays large (user, 2026-12-21).** Judgement and strategy are what the
  harness exists for; a cheaper frame or judge model is not a cost lever. Cost is cut only by
  what the large frame hands to cheaper tiers. Spark mission cost split (run 20261221-120628,
  $7.21): large-tier output $3.01, cache writes $2.62, cache reads $0.96, so the lever is the
  large frame producing code and ingesting files itself, addressed by a delegation strategy
  (ANT-101).

## D2. Who marks a task done

- **Options.** (a) The step that did the work. (b) The parent, by accepting the step
  (`judge_step`).
- **In force: (b).** A step frame cannot set a task done; one task per step; the harness
  commits at the cycle end after acceptance. Commit 25c8837.
- **Evidence.** Run 3: a step bundled three tasks and set them done; they were committed before
  any judgment.

## D3. What the judge sees

- **Options.** (a) The child's own summary and assessment. (b) Evidence the harness gathers:
  diff stat and the output of executable criteria the harness runs, plus the child's summary.
  (c) As (b), and accept without a model call when every criterion is executable and passes.
- **In force: (b), and (c) behind the switch `judge.autoAccept` (default false)** (ANT-91). (c)
  applies only when the parent wrote the check command of every criterion, every check passes, and
  the child did not edit the files those commands depend on (else a step can weaken its own tests
  and pass).
- **Implications.** Criteria are lists with an optional check command each. At every step pop the
  harness writes `evidence/<frame>/{evidence.md, evidence.json, check-<n>.log}` in the run
  directory and the pop message carries the evidence block (diff stat, check exit codes and
  output tails; caps in `judge.*`). Auto-accept saves a judge request per step. To compare, flip
  `judge.autoAccept` and compare `metrics.json` `judging` (checks, auto-accepted, refused, model
  verdicts) and the requests and USD of the runs.

## D4. When to descend (push a step)

- **Options.** (a) Eager: the root plans and pushes one step per task. (b) Lazy: the first
  frame surveys and does the work itself; it pushes only when the work would exceed a context
  threshold (around 40–50% of the cap), is separable enough to hand off, or suits a cheaper
  tier.
- **In force: (b), switch `descent.mode`** (`lazy` default, `eager` = (a); threshold
  `descent.pushAtFraction`, default 0.45; switch `descent.steer`, default true) (ANT-92, ANT-97). Every cycle message shows the frame's context
  use (tokens and percent of the cap) and the push threshold; `metrics` reports the token share per
  tier so a frame that does everything on opus with a large context shows up. Work a frame does
  itself lands as task commits at the cycle end.
- **Evidence.** Per-frame overhead dominates small tasks: demo plan, harness $1.53 / 7.2 min /
  61 requests vs plain Claude Code $0.99 / 2.6 min / 24 requests (2026-12-21). Under (b) a small
  task is one frame with no pushes.
  Measured under (b), 2026-12-21: demo plan $0.59 / 2.4 min / 16 requests, 9/9, peak context
  35k, the root did all five tasks itself on opus with no pushes; a two-file goal $0.14 / 6
  requests (vs $0.23 / 15 under (a)). Ladder rung 2, 2026-12-21 (a single feature in a copy of
  this repo: fork-point metrics across engine, metrics, CLI, spec and tests, 203 lines in 7
  files): one root frame on opus, no handoffs, $0.83 / 6.3 min / 12 requests, peak context 87k
  (29% of the 300k cap, under the 45% push threshold), typecheck and 735 tests pass; the result
  was merged as-is. Rung 3 (three Go CLI features on a snapshot of the anthill repo): one root
  frame, no handoffs, $0.98 / 5.7 min / 11 requests, peak 106k (35%), all gates pass; plain Claude
  Code on the same plan $1.48 / 6.0 min / 28 requests (BENCHMARKS.md). Rung 4 (a web task board
  in three passes, functional / UX / visual, with a self-built Playwright screenshot script that
  pins the clock and asserts stored data): background frame plus one root frame, no handoffs,
  $1.08 / 5.3 min / 19 requests, peak 65k, 29 screenshots across the passes. Rung 5 (the Spark
  GUI mission, scenarios/spark-gui.md, WSL): done, $5.75 / 30 min / 66 requests, 3.4k lines in 68
  files (a Go `internal/gui` package with tests, a seeded deterministic capture script, three
  screenshot passes), Go build, vet and tests pass, no cap violation. **The root did not honour
  `descent.pushAtFraction`:** it worked on opus to 241k (80% of the cap) and handed off once
  (one medium step, $0.10) only after the watchdog's context alert at 240k; the root's own
  requests were $5.20 of $5.75, mostly cache reads of its large context (6.1M tokens). The push
  threshold lived only in the prompt; the fix (ANT-97) is a harness-side steer: when a lazy frame's
  live context first crosses `pushAtFraction` of the cap within a cycle, the harness steers it once
  (mid-turn, or as a footer on harness-tool results for providers without steer) to record state
  and hand off separable work or end the cycle, logged as `push_threshold` and counted in
  `metrics`; `descent.steer` false turns it off, and it never fires in eager mode or when the
  threshold is at or above the soft threshold. Measured with the steer (same mission, same base
  commit, run 20261221-120628): the root got the steer at 135k and handed off twice (a medium step
  $0.62, a large visual-restyle step $1.48), peak 155k (was 241k), the root's own requests $4.40
  (was $5.20); total $7.21 / 34.5 min / 90 requests (was $5.75 / 30 min / 66) for more output
  (4.6k lines and 30 screens per pass, vs 3.4k lines and 13 screens). One sample each: the steer
  bounds context; it did not lower total cost here, and per output line the runs are close ($1.6
  vs $1.7 per 1k lines). The steer stays on; tuning `pushAtFraction` needs more samples.
- **Implications.** Under (b) a frame that does several tasks itself must set each done before
  starting the next; the harness commits a task the moment it is set done (one commit per task).
  The harness serves small and large goals with one flow. The descent
  thresholds are tuning knobs (config).

## D5. The head turn (checkpoint contract)

- **Options.** (a) Every frame opens with a no-tools turn stating Approach / Tiers / Success
  check / After. (b) Only the root does; a step's brief, criteria and `then` from the parent are
  its contract.
- **In force: (b), switch `stepHeadTurn`** (default false = (b); true = (a) for steps; the root
  always has a head turn) (ANT-92). Saves one request and one cache write per step. The step's
  anchor (the fork point for its later cycles) is its first assistant text message of its first
  cycle, forked with `resumeSessionAt` + `forkSession`; a step with no such message falls back to
  the rendered prefix.
- **Evidence.** A step's approach written before it reads code is a guess; the root's Tiers
  line demonstrably changed behaviour (run 4).

## D6. Where a child's context forks from

- **Options.** (a) The parent's anchor (end of its head turn): the child sees the parent's
  distilled head only. (b) The parent's tail: the child inherits the parent's current cycle
  (warm cache, no re-reading). (c) Chosen per push by size: tail when the parent's cycle since
  its anchor is small, anchor when its exploration is large relative to what it distilled.
- **In force: (a), decided 2026-12-21 (ANT-95).** `harness metrics` shows, per child, the parent's
  context at the push and the child's re-reads (read and search calls on files the parent read in
  that cycle). Evidence: the demo had 2–4 reads per step; on the Spark mission three inherit pushes
  came with the parent 133k–228k tokens past its anchor, and the children re-read 0, 1 and 1 files.
  Forking from the tail (b) would hand each child 130k–240k of the parent's exploration to save
  about one read; (c) would never pick the tail at these sizes. Revisit only if a run shows
  re-reads that cost more than the parent's cycle.
- **Implications.** (b) trades context size in the child for fewer re-reads; anchor-prefix
  cache reads cost 0.1× input, so the saving is mostly the re-reads.

## D7. Delegate versus step (one `handoff` tool)

- **Options.** (a) Two tools: `push_step` (on-stack, task, judged, committed) and `delegate`
  (off-stack fresh subagent returning a summary). (b) One primitive with context `fresh |
  inherit` and an optional task: with a task it is judged and committed; without, it returns a
  summary.
- **In force: (b)** (ANT-94): tool `handoff` with `context inherit | fresh` and an optional `task`;
  with a task the child is judged and committed, without it returns a summary only. The fresh
  untasked handoff on small is how a strong frame stays lean under D4.
- **Evidence.** `delegate` was never used in four demo runs once tiers existed on push.
- **Measured 2026-12-21.** Demo plan 9/9 with `handoff`. A bulk-read goal (index 22 markdown
  files, ~40k tokens) ran with no handoff: the root read everything itself, $0.44, peak 43k
  (under `descent.pushAtFraction`). Asked explicitly, a fresh untasked handoff on small read a
  spec for $0.02 and the root used its summary. Open question for bigger runs: whether a
  strong frame should hand bulk reads to small even under the push threshold.

## D8. How the run is aligned to the goal (charter)

- **Options.** (a) Always run a background frame that surveys and distils a charter. (b) Scale
  to the input: a plan file with explicit acceptance criteria is pinned as the charter
  directly; a free-text goal still gets the survey.
- **In force: (b), switch `charter.mode`** (`auto` default = (b), `survey` = (a)) (ANT-93).
  Background frame cost $0.05-0.11 and 25-30 s per run. Measured 2026-12-21 (lazy descent): demo
  plan $0.45 / 1.9 min / 10 requests, 9/9, charter with 21 items, vs $0.59 / 2.4 min with (a).
- **Implications.** The plan charter keeps every acceptance item verbatim, tagged with its section;
  the root surveys the project itself (a `# Survey` section in its head).

## D9. Escape hatch

- **Options.** (a) The agent works around missing capabilities. (b) Blockers only: when the
  harness lacks a capability, has a bug, or a technical restriction (environment, tooling)
  stops it, the agent stops and escalates; a feature missing from the target project is not a
  blocker. The escalation reaches a supervisor through the `notify` outbox/command.
- **In force: (b).** ANT-85. Live check 2026-12-21: a Slack-post goal escalated with four
  options instead of working around; `harness answer` resumed it to done.

## D11. What a large-tier frame keeps for itself (delegation strategy)

- **Options.** (a) Prompt guidance only (hand settled implementation to medium, bulk reading to
  small). (b) As (a), plus a harness-side steer when a large-tier frame, within one cycle, writes
  more than a code budget (write/edit inputs, long shell inputs) or ingests more than a result
  budget (tool results), telling it to hand the remaining implementation and its build/test loop to
  a medium step with a spec-grade brief, and bulk reading to a fresh small handoff. (c) Large-tier
  frames get no file-writing tools, so implementation must be handed off. (c') Large-tier
  frames lead: no built-in tools, a toolset of logical building blocks (concept map, inquiry, decision, tasks, judging) with cheap workers doing the reading and the changing.
- **Built and rejected: (b)** (ANT-101). The reactive steer fires after the frame has already spent
  (the code it wrote, the results it read) and interrupts it halfway. The user rejected it. Config
  `delegation` (`implementChars`, `ingestChars`, `steer`) remains, with `steer` false. (c) is
  rejected as a plain tool restriction: small integration fixes would each cost a handoff.
- **In force: (c').** ANT-104, `LEAD_SPEC.md`: the large tier leads. A lead frame has no file or
  shell tools; its toolset is made of logical building blocks (concept map, `inquire`, `decide`,
  tasks, `handoff`, judging), so the problem looks to it like understanding and deciding, and cheap
  workers do the reading and the changing. Domain-neutral. Which depth of a problem a lead descends
  to before work turns hands-on is open (LEAD_SPEC §12).
- **Evidence.** Spark mission, run 20261221-120628: the opus root's tool inputs were ~154k chars
  of code (shell heredocs and `write`) against ~26k chars of briefs, notes and plan, and it ingested
  ~320k chars of build/test output and reads; opus output plus cache writes were $5.63 of $7.21.
  The prompt already asked for settled implementation on medium; rung 5 showed a prompt-only rule
  is ignored until the harness enforces it (D4, ANT-97). Analysis:
  `anthill-harness/analysis/2026-12-21-opus-spend-spark.md`.

## D10. Watchdog placement

- **Options.** (a) An external watcher script per run. (b) In-process: the engine checks rules
  on every event, writes `watch.json` and `watchdog` events; `harness watch` follows the log.
- **In force: (b).** ANT-87. Budget breach with `hardStop` interrupts the run (resumable).

## D12. How a lead moves a goal forward

- **Options.** (a) Plan (`LEAD_SPEC.md` §1-7): concept map, tasks, plan, judged steps. (b) A line of
  questions (`DESCENT_SPEC.md`): each frame holds a want, facts and open questions, opens one child
  per question (`descend`, way look, try or make), receives an answer of facts and pointers, and
  restates its frame before it descends again.
- **In force: (b)** as `lead.mode: "questions"` (default, ANT-107). (a) stays behind
  `lead.mode: "plan"` for comparison; the baseline config is `{mode: "plan", map: true}`.
- **Implications.**
  - No tasks, plan, charter or background frame in a questions run.
  - The concept map is parked behind `lead.map` (default false).
  - No checks on returns (the user confirmed this; they may be added later).
  - The harness commits each `make` answer.
  - Restatement is enforced: `descend` is refused until `state` has been called after a return.
  - The facts cap is `lead.maxFacts` (default 7); `lead.openQuestions` can hide open questions.
- **Evidence.** `analysis/2026-12-21-planning-probe.md` findings 2-5. Pending: the live probe of
  `DESCENT_SPEC.md` §8.

## D13. Tools at the root of a questions run

- **Options.** (a) The root has the built-ins like every frame. (b) The root has the frame tools
  only (state, descend, answer): it frames and delegates, and what it knows comes back as answers.
- **In force: (a)**, `lead.rootTools: true` (default), ANT-108. The tier picks the model and nothing
  else; a frame without material tools and without a way down was how perf1 ended. `rootTools: false`
  gives (b) so the two can be compared. The concern (user, 2026-12-22): a frame that reads with its
  own tools and then descends carries a tool-filled context instead of a clean framing, at every level.
- **Instrumentation.** `line.md` and `metrics` show, per descent, the parent's context since its anchor
  and its own tool calls since its last state. No forced rewind to the stated frame before a descent;
  a possible later revision.

## D14. Default model of a descent child

- **Options.** (a) A changing descent child that names no tier runs on `models.frame` (large).
  (b) It runs on `models.child` (default `medium`); large stays available per descend (`tier`) or
  for every child with `models.child: "large"`.
- **In force: (b)**, ANT-112 (user: sonnet is a good default, opus by choice). The descend tool
  description says so and tells when to choose large (hard to reason about) or small (simple lookups).
  Read-only children keep `lead.inquiryTiers.survey`; the root and plan mode keep `models.frame`;
  handoff keeps `models.frame`.
- **Alternative.** `models.child: "large"` restores the earlier behaviour.

## D15. The row (lateral movement)

- **Options.** (a) Frames only descend: one way down; a frame that knows what to build hands it whole
  to a child. (b) A frame may hold one row of alternatives or parts, whose items are done by children
  and whose answers carry `toward`.
- **In force: (b)**, `lead.row: true` (default), ANT-113. `lead.row: false` gives (a) for comparison.
- **Implications.** At most one row per frame; a kind switch while an item is open is refused; a state
  without the row drops it (recorded in line.md and metrics); items are dropped, not removed; the
  restatement gate is unchanged; the engine stays serial (several items at once deferred, CONCEPTS §6
  item 4); a read-only child returns its findings in its answer, since it cannot write a report.
- **Evidence.** `analysis/2026-12-22-factory-accept1.md`, `analysis/2026-12-22-perf2-revised-mode.md`;
  `DESCENT_SPEC.md` §7 decision 12.

## D16. What drives a frame: value, not unknowns (concepts rewritten 2026-12-23)

- **Options.** (a) A line of questions: a frame descends for what it does not know, and the
  structure ends when the unknowns run out (D12, D15, `DESCENT_SPEC.md`). (b) A frame holds a row
  of bets and always makes the move worth most now, judging again after every answer.
- **In force: (b)** (user, 2026-12-23; `CONCEPTS.md`). Built in ANT-114 (prompt, tools, records).
- **What it reverses.** One row of bets replaces questions, open questions and the two kinds of
  row (D15). A descent carries the frame's expectation, which is its own guess and not a contract;
  there is still no verdict on a return (`DESCENT_SPEC.md` §7.2). A child starts from the parent's context by default (`DESCENT_SPEC.md` §7.6 had the
  line as default). A child may return early with a finding that its want no longer holds.
  A frame names the assumptions it cannot check itself.
- **Evidence.** `analysis/2026-12-22-naive-opus-baseline.md` (flat line once unknowns ran out),
  `analysis/2026-12-22-factory-accept1.md` (first reading taken, no alternatives weighed),
  `analysis/2026-12-23-portal-see1-vs-naive.md` (no better than a plain run, at higher cost).
- **Open.** `CONCEPTS.md` §6: whether the rhythm appears at all, and whether it is the method or
  the stack that pays.
