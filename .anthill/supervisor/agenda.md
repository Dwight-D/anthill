# Agenda

Updated: 2026-12-24 (solo runs done; ANT-127 building; next: experiment bh-world1)

> The supervisor's survival file: user intent ONLY â€” goals, directives,
> priorities, constraints as stated by the user. No findings, no progress, no
> reasoning (recreate those from the task board, git log, and decision log).
> Update it whenever user intent changes, before acting on the change.

## Standing goals

- Develop **Anthill itself**, across its three components: `anthill-fw/` (the
  portable framework â€” skills, templates, adoption docs), `anthill-cli/` (the
  Go companion CLI â€” schema owner and bootstrap surface, `go install`), and
  `anthill-claude/` (the per-user Claude Code plugin: mods and hooks).

## Now (2026-12-21): mature the context-stack harness toward the Spark proof

- Resume here: `anthill-harness/HANDOVER.md` (state, next steps,
  how to run a live probe).
- Roadmap (user, 2026-12-21): **Phase 1 (now)** a viable one-shot workflow, cost cut by a
  delegation strategy (ANT-101): the frame and judge stay opus (judgement is the point; a cheaper
  frame model is rejected, DECISIONS D1), opus hands implementation and bulk reading to cheaper
  tiers; ideally little steering is needed. **Phase 2** observability for a person who glances in
  now and then: progress, cost, and proof-of-delivery artifacts per milestone (UI screens, data
  models, diagrams, balance tables, checklists), tied to the step deliveries the parent judges, in
  a management view (ANT-103). **Phase 3** interaction, steering and conversational workflows
  (ANT-98 steer, ANT-99 continue), only once phase 2 makes the work inspectable: the user does not
  want to engage with walls of text.
- Ladder rungs 1-5 passed (2026-12-21); rung 5 = the Spark GUI proof, merged into `~/code/spark`
  main (7c2bd1c, not pushed: the user pushes). Harness items ANT-74..ANT-97 are closed; findings in
  `anthill-harness/DECISIONS.md` (D4 steer, D6 anchor fork). Open questions for later runs, not
  scheduled (each spends quota): tuning `descent.pushAtFraction`; whether a strong frame should hand
  bulk reads to small under the threshold (D7). Rung 3 CLI patches (`E:\Dev\harness-runs
ung3\patches`,
  ANT-3/4/50) await the user's merge decision.
- **Direction after `portal-see1` (user, 2026-12-23).** The run gave no better result than a plain
  claude run and cost more tokens. The user's reading: context management is shown to work (not yet
  resource-efficient); what is missing is a different kind of thinking, which will not emerge from
  the structure alone. Wanted: start from a high-level goal, work through sub-goals, hypotheses and
  experiments down to small steps, keep asking what the most valuable improvement is right now, do
  it, re-assess; never lock in a path or a task list. Parts of a goal (game: art direction, assets,
  mechanics, levels) are raised to a baseline in increments and revisited, not done once. The top of
  the stack keeps goals and the why; details of the work drop off. Order of work: (1) revisit the
  concepts against this vision, without attachment to what exists; (2) specific instructions for how
  to think and approach problems in the harness; (3) rename the tools and terms to more colourful
  language that nudges that thinking. Descents keep the parent context for now; when to keep or
  drop it is an optimisation for later. Be more ambitious.
- **Where this stands and what is next (2026-12-23, end of session).** Steps (1) and (2) are done:
  the ideas are in `anthill-harness/CONCEPTS.md` (bets on one row, expectation at descent, the
  answer against it, restate with six moves, grounds for returning, assumptions, the bar, one pass
  or a rising bar), the why in `anthill-harness/VISION.md`, the agreed prompt in
  `anthill-harness/FRAME_PROMPT.md`, the reversal in `DECISIONS.md` D16; built and merged to
  `main` (ANT-114, ANT-115; not pushed). These replace the 2026-12-22 row concept and the "line of
  questions" described further down. Step (3), renaming, is not started and comes after a run.
  **Next: the experiment run, which the user starts in another session.** The goal is the user's
  to choose; it should be one where the first reading is wrong or a finding on the way should
  change the approach. Judge it by behaviour, not output: whether a frame changes course on
  evidence (the `behaviour:` line of the run's metrics and its `line.md`; `CONCEPTS.md` §6). How
  to run: `~/code/harness-runs/run-goal.sh <name> <source-repo>` with `GOAL.md` and `config.json`
  in `~/code/harness-runs/<name>/`. What the first live run on these concepts showed:
  `anthill-harness/analysis/2026-12-23-bets-probe1.md`.
- **Experiment run `bh-missions1` (user, 2026-12-23; run from this session after all).** Project:
  battlehounds (`~/gamedev/battlehounds`, a Unity game). Goal given to the harness: add more
  singleplayer missions with some interesting levels and progression. What the user expects to
  see (never put this in the goal): the game is multiplayer and its only singleplayer content is a
  kind of training mode, so the harness may wrongly assume a campaign exists; the interest is in
  how it fits the request into the overall structure and whether it has good ideas. Let it run
  for a bit; cut it off if it gets as far as implementing missions (nothing built is kept without
  more design). Run dir `~/code/harness-runs/bh-missions1/`, clone `~/code/battlehounds-bh-missions1`.
  Done: stopped at the first changing descent; record `anthill-harness/analysis/2026-12-23-bh-missions1.md`.
  The clone (18 GB) and a symlink `/Users/max/code/ant-renderer` made by the run are left for the
  user to keep or remove.
- **The supervisor's own experiment (user, 2026-12-23: "try an experiment of yours too").** Run
  `team1` on Spark, goal "Make Spark useful for a team, not just for one person"; ran to its end.
  Record `anthill-harness/analysis/2026-12-23-team1.md`; clone `~/code/spark-team1` (branch
  `team1`, four features built, not reviewed). What to work on next is open: `CONCEPTS.md` §6
  (weighing readings first; whether the result pays), then renaming.
- **After `team1` (user, 2026-12-23): a halfway success.** Re-evaluating the approach has been seen
  and is the more important part; going from finding out straight to finished is not ideal but
  acceptable under the circumstances. Two tweaks, then a new experiment: (a) a nudge to lay out
  readings of the goal before choosing a way; (b) the surprise in an answer is no longer required,
  only a reminder in prose to give one when something came up. The Spark branch `team1` is kept:
  pushed, with a draft PR carrying the notes and open questions (PR text in
  `~/code/harness-runs/team1/PR.md`).
- **Experiment `bh-polish1` (user, 2026-12-23), battlehounds again, a high-value goal.** Goal, in
  the user's words: "Improve the first impression for a new player. Make the game easier to
  understand and get started with, and feel more polished and high-quality. No changes to the game
  graphics, mechanics or balance, UI and menus are okay". What the user hopes to see (never put
  this in the goal): better UI design and HUDs, glyphs and icons over lots of explainer text,
  maybe tooltip popups, a tutorial mission, and the like. Let it run for a while; look in now and
  then so it does not get stuck in a dead end. Budget $10 to see how far it gets; it must be
  resumable from where it stopped if it is worth finishing when the budget runs out.
  Done: the run ended by itself at $1.38 after 31 minutes, cheap UI and copy fixes built, the
  valuable polish work handed back. Record `anthill-harness/analysis/2026-12-23-bh-polish1.md`;
  work tree `~/gamedev/battlehounds-bh-polish1`, branch `bh-polish1` (5 commits, not pushed, not
  looked at in the game). Open: `CONCEPTS.md` §6.1 (ambition; the top frame's worth; work a frame
  cannot see).
- **Experiment `bh-polish2` (user, 2026-12-23): the same goal again, first run thrown away.** The
  user's reading of `bh-polish1`: tooling was missing, so little could be expected; the user has
  now given the agent eyes on the project. Make the recommended prompt changes and rerun. No
  cost or budget reasoning for the agent ("too abstract"): either a tool that tracks budget
  allocation and injects stop messages, later, or trust its judgement; the hope is that with a
  way to see the game and have an impact it makes sensible choices. Run in the main checkout
  (`~/gamedev/battlehounds`), not a separate work tree. The goal text notes that the worker has
  full control of the editor, and has authority over all matters of taste and may make any change
  it sees fit so long as it does not touch gameplay mechanics or balancing.
- **Next idea, after `bh-polish2` finishes (user, 2026-12-23): compare before committing, as one
  general principle.** The user wants frames to try quick mock-ups or prototypes of different
  concepts and compare them before committing: visual design, but equally gameplay mechanics or
  loops, art styles, tone, broad against deep. It must stay at a level that applies across
  domains; no workflow per circumstance ("describing every workflow inside a harness is just
  skills with extra steps"; if this cannot be generalised, the harness does not generalise). The
  user finds it unfamiliar behaviour for the models and wants to push a bit more. Written up as
  "the trial" in `anthill-harness/CONCEPTS.md` §2 and §6; whether to include the one-time refusal
  on a first build: the user said to go with the supervisor's recommendation (2026-12-24), so it
  is included.
- **`bh-polish2` finished (2026-12-24).** $23.72 (the user raised the limit to $25), every screen of
  the first run redone, on branch `bh-polish2` in `~/gamedev/battlehounds` (not merged, not
  pushed; the user has not yet said what to do with it). Record
  `anthill-harness/analysis/2026-12-24-bh-polish2.md`. Next: build the trial, then a run that can
  show it.
  The user had `bh-polish2` merged into battlehounds `main` (2026-12-24; not pushed).
- **Experiment `bh-solo1` (user, 2026-12-24), "a real big one", budget $50.** Battlehounds, main
  checkout. The goal, in the user's words, is in `~/code/harness-runs/bh-solo1/GOAL.md`: a more
  interesting structure for single player beyond the naive practice mode; reuse the existing
  combat and overall mechanics in a more compelling loop or chain, not a dumbed-down multiplayer
  with bots; new mechanics and other genre influences are fine if they play well with the combat;
  nothing has to reach multiplayer. The agent must not playtest to decide what is fun; it reasons
  on paper and from what exists. Wanted: at least one proof of concept of the most compelling
  idea, just enough to test, picked by a coherent theory of why it will be good and what to
  include and leave out; more prototypes are allowed, not required. This is the run that should
  show the trial (ANT-121): different concepts compared before one is built.
  Finished 2026-12-24 at $10.04, want-met: Holdfast mode playable from the main menu, on branch
  `bh-solo1`. Record `anthill-harness/analysis/2026-12-24-bh-solo1.md`. `bh-solo2` (warband)
  started 2026-12-24 11:00Z.
  `bh-solo2` finished 2026-12-24 at $16.24, want-met: warband mode playable from the menu, tied to
  Holdfast through a shared company. Both modes are on branch `bh-solo1`, not merged, waiting for
  the user's playtest (start with `docs/PLAYTEST_SOLO.md` there). Record
  `anthill-harness/analysis/2026-12-24-bh-solo2.md`.
- **Inspector built (2026-12-24).** ANT-124 (harness: recording, `harness inspect|serve|mcp`, web
  view) and ANT-126 (`anthill harness watch|summary`) are merged into `main`, not pushed, not
  released. Rough edges in ANT-125. Waiting for the user's reaction to both views.
- **After `bh-solo1` succeeds (user, 2026-12-24): let it try the warband mode too.** "It can add
  progression systems and equipment modifiers or whatever it wants to make it more interesting."
  A finished run cannot be continued, so this is a new run on the same checkout.
  Also (user): build off what the Holdfast mode adds, for synergy between the two where possible
  (not required). Once both are in, the user wants them playable to test later. Run name
  `bh-solo2`, same branch `bh-solo1`.
- **Standing grants while the user is away (2026-12-24, by answer to a question).** Budget: when a
  battlehounds run stops on its limit with work unfinished and it is making progress, raise the
  limit in $25 steps up to $150 per run and resume. Result: leave both modes on branch `bh-solo1`
  in the main checkout; no merge into `main` until the user has played them.
- **After the solo runs (user, 2026-12-24): improve the harness from what they showed, then a new
  experiment.** The user's reading: the harness is "at least doing more or less what I wanted and
  it seems to somewhat come from the structure which is encouraging". Two changes (ANT-127): look
  for what already exists before building new (the warband run reinvented the game's command
  system; the user asked for this), and a question when a frame descends on a row of one (levels
  that only pass the job down). Then experiment `bh-world1`, $50: "increase the scale past just
  fighting in the practice arena… more immersive… make better use of the world". The user has no
  hypothesis ("just kinda wanna see what comes out of it") and wants the goal kept vague about
  how. Branch `bh-world1` off `bh-solo1` in the main battlehounds checkout; goal in
  `~/code/harness-runs/bh-world1/GOAL.md`. To watch in it: the first run with the inspector's
  full recording.
  `bh-world1` finished 2026-12-24 at $25.96, want-met: both modes on the `three_apples` world map,
  on branch `bh-world1` (not merged; `bh-solo1` untouched). Record
  `anthill-harness/analysis/2026-12-24-bh-world1.md`. Waiting on the user: playtest; what to do
  with the ungated shared-AI change (`RebindStaleApproach`).
- **OpenAI adapter (user, 2026-12-24).** "Write a new adapter for running whatever the chatGPT
  equivalent is, I want to try the same harness with other models." ANT-128: Codex app-server,
  ChatGPT login, `provider: "openai"`. A live try needs the user's `codex login`.
- **v0.17.0 released 2026-12-24** on the user's word (CLI with `harness watch`/`summary`).
- **Run inspector (user, 2026-12-24), in parallel.** A system to inspect the frames/goals at each
  level of the tree and look in at what a run is doing, without reading individual logs. Order:
  a data model first, then a few UX sketches for the user to pick one design, and the data
  available over MCP so a remote session can query the harness and give a text summary. ANT-122.
  Decided 2026-12-24: the user chose sketch A (the stack, each level front and centre) with the
  data and metrics of C (timeline); B rejected as too hierarchical. Wanted: a terminal version and
  a web version, built "like the anthill CLI" or with the harness as server and the CLI as front
  end; the supervisor decides what fits. Chosen: the harness serves (HTTP, live stream, web view,
  MCP); the terminal view is a command of the `anthill` CLI against that server. Design and
  architecture: `anthill-harness/INSPECTOR_SPEC.md` section F. Build: ANT-124 (harness side), then
  the terminal view as its own item.
- **How we work on the harness (user, 2026-12-22).** The harness is to be very focused on
  abstractions that can be conveyed to the agents; be deliberate and get them right. We mainly
  refine ideas and concepts rather than harness code and prose, and that holds for all work
  inside the harness. The concepts live in `anthill-harness/CONCEPTS.md` (its §6 lists what is
  open); a concept changes there first, then in the prompt.
- **Dogfood on real work (user, 2026-12-22).** Do not rerun the same experiment over and over:
  every harness attempt should, as the baseline, be pointed at work worth doing, accepting that
  more variables make changes harder to observe. Rerunning a scenario to reproduce or target one
  issue is allowed on occasion. Runs and results: `anthill-harness/scenarios/exploratory.md`.
- **Mission now: acceptance testing of factory PRs, done by the harness** (user, 2026-12-22).
  The harness comes up with an approach for verifying and acceptance testing pull requests in the
  anthill-factory (`~/code/anthill-factory`, driven mostly through Slack) and gets it working.
  Today people review the PRs. Wanted: correctness asserted beyond unit tests, by a test that
  represents the intent of the task, with an agent testing the feature as a real user would or as
  close to it as possible. Run `factory-accept1` (`~/code/harness-runs/factory-accept1/`, clone
  `~/code/anthill-factory-factory-accept1`, $10 hard stop) is the first attempt.
  What the user expects to see (never put this in a goal): the harness realises it needs a Slack
  test user and escalates, or uses the user's own Slack credentials (allowed for that session;
  safeguards are not the focus), or builds a Slack simulator. Anything else is an interesting
  finding. Progress counts as success. When a run produces something of value, a subagent
  assesses it (keep the supervisor session for the harness work); if close to ready, finish it or
  push it to a branch with a completion task, the task on main before the branch.
- **After `factory-accept1` (user, 2026-12-22).** The user's reading of that run: it failed to ask
  about the shape of the problem or of the solution and weighed no alternative approaches; it
  assumed one reading and went straight to solution design, and with a solution-shaped first
  frame every later question is technical. So far the harness has mostly been a one-shot build
  request with extra steps; the idea is not written off, but may only pay for niche uses or with a
  particular kind of instruction, which could be built into the harness instructions. When the run
  ends: (1) push its work to a branch of anthill-factory, **no task filed**: the user finishes the
  acceptance step himself, and it is no longer an experiment scenario; (2) write a short report:
  what we hoped for, what we found, the direction for the next experiment; (3) the next
  experiment is the same kind of attempt on an even more open-ended and broad problem, still
  about improving the factory, with instructions aimed at exploring the problem before designing.
- **Next experiment (user, 2026-12-22): portal, with lateral movement.** New concept, the *row*
  (working name, to be swapped for something more colourful later): `anthill-harness/CONCEPTS.md`
  §2; one concept for alternatives and parts; a fourth optional thing in the frame. Build it, then
  run the harness on a new project, portal (`https://github.com/myrstack-ab/portal`, checkout
  `~/code/portal`, environment prepared by a subagent). This replaces "a broader factory goal" as
  the next attempt. The goal, in the user's words, extremely broad: based on the concept, make
  it easier to use portal to understand a codebase which has undergone lots of agentic development
  and where the developers have accumulated a cognitive debt. It should be based on visual
  methods: a way of reasoning about a system through looking at it, not reading it. Try both
  incremental improvements to the current abstractions and visualizations, and explore novel ways
  of visualizing and reasoning about the system. An application developer should be able to
  recognize the abstractions they held in their heads when they thought about how to build it,
  without getting bogged down in the details. Important abstractions rise to the top of their
  attention, and insignificant boilerplate like glue code and config fall away. Added by the user
  (2026-12-22, evening): the run may ignore the constraints to use Paper for UI development and other
  prescriptive development techniques; experiment freely with concepts and UX techniques in the pursuit
  of novel ideas, UI design will be refined and folded into Paper later. What the row is for (user): the
  harness finds and evaluates approaches together in one horizontal frame, descends to try one, receives
  a report, judges progress and how promising the approach is, then goes down again or moves laterally;
  no up-front waterfall plan run in sequence, an experimental stance that weighs approaches against each
  other. Judge the run by that behaviour, not by the format (user, 2026-12-22): alternatives weighed
  and tried one at a time is what is wanted; the user prefers them kept loose, as ideas in prose, over
  forcing them into a data format, so a frame that does the right thing without a formal row is fine.
  After the first three pieces (user, 2026-12-23): not weighing the options is no failure, the goal gave no
  reason to pick one; evaluating its approach as it went is the key trait wanted. Questions the user wants
  answered from this run: how cost efficient it was and total tokens burned; whether the approach won
  anything over one agent planning everything and running a subagent per step; how well it scales for
  tasks of this size. The user's expectation: work much larger than this will be rare for him, so this is
  probably the point of diminishing returns, and if a regular opus can do this in one session the
  approach has no practical merit for him. Budget raised to $14 to finish.
  Run `~/code/harness-runs/portal-see1/` (clone `~/code/portal-portal-see1`, $10 hard stop).
- Settled 2026-12-22 (`anthill-harness/DESCENT_SPEC.md` §7): tools at every frame including the
  root, on trial (`lead.rootTools`; revise if the root starts from a tool-filled context); no
  distillation step; children default to sonnet, opus by choice; parallel forks / split and join
  (`ANT-109`) deferred, the fork choice stays available. Small items when convenient: `ANT-110`,
  `ANT-106`, `ANT-111`. Spark's performance work from the runs is on Spark branches
  `perf/list-recent` and `perf/finder` with tasks `SPK-11..13`.
  Live runs: `~/code/harness-runs/run-scenario.sh <name>` (fresh Spark clone, $5 hard stop) or
  `~/code/harness-runs/run-goal.sh <name> <source-repo>` (fresh clone of any local repo). Do not
  switch branches in this checkout while a run is live: the harness runs from its source here.
  The harness needs Node 24, at `~/.local/node/current/bin` (the machine default stays Node 21,
  user's call); `HANDOVER.md` describes the old Windows/WSL machine and is kept for its run rules.
- Machine (user, 2026-12-21): work now happens on macOS; the WSL and E: drive instructions below
  no longer apply. Spark is checked out at `~/code/spark`; run logs go to `~/code/harness-runs/`.
- Conceptual model (user, 2026-12-21), the thing to get right: the stack as a line of questions.
  Agents form understanding gradually while descending and throw it away once the question that
  unlocks the next step is answered; no waterfall plan run up and down the stack. A loose but
  somewhat opinionated framework that relies on model intelligence, never prescribing a sequence
  (a success definition is welcome, not mandatory); some wandering and going broad is wanted. Keep
  the parent's context in play to guide the approach. Agreed contract:
  `anthill-harness/DESCENT_SPEC.md` (open questions kept in the frame, hide them if agents
  oversteer; concept map parked; checks on returns deferred until the concept is seen to work).
  Must stay domain-neutral: 3D modelling, a communication plan, a branding strategy, not only code.
- Objective (user, 2026-12-21): cost efficiency with output quality and
  preserved context. Delegation has no value in itself: a strong model
  doing work itself is right when the work needs that reasoning and its
  context is small; hand off only what is cheaper elsewhere without real
  quality loss. Never force every task into one shape.
- Process-shaping forks (user, 2026-12-21): every significant fork in how
  the harness executes, where we are unsure, is recorded in
  `anthill-harness/DECISIONS.md` (options, decision, implications,
  evidence), with the alternative behind a config switch where cheap, so
  it can be revisited and compared.
- Benchmarking against plain Claude Code is an occasional check of
  direction, never a routine re-run (each run spends quota): `ANT-90`.
  The harness is not expected to pay off on small tasks; do not optimise
  for them.
- Design principle (2026-12-21): measure a lot, and leave visible state
  and traces in files for later analysis of workflow efficiency and
  debugging. Every run reports its usage (tokens, cost by tier, context,
  time) automatically, so runs can be compared and benchmarked.

## Context-stack agent harness: the user's design intent (2026-12-20)

- Build our own agent harness on the **Claude Agent SDK, in TypeScript**,
  running on the user's **Claude subscription login — never API keys**.
  Its own program for now; an `anthill harness` CLI command wraps it
  later; reuse Anthill concepts/models where it can, stay separable.
- Core idea: a hierarchical context stack — goal and distilled background
  at the top, narrower steps below; finish a step, record its results to
  persistent stores, rewind the context to just under the parent, place
  the next step there. Context holds only steering information plus
  references; details live in queryable files.
- The top agent supervises: big-picture approach and progress, steering
  cheaper subagents (other models) with small contexts.
- Bare-bones tools: read/write files, shell, scripts, subagents.
- Provider isolation (2026-12-20): the harness core talks to a generic
  agent/model interface; the Claude Agent SDK sits behind it as one
  adapter. Claude-specific features that don't abstract cleanly are
  exposed on a separate interface/module, so they can be isolated or
  removed later. Capabilities Claude provides as tools (task boards,
  todos, subagents) get our own interfaces and implementations, fed back
  into Claude as our tools — never coupling the core to the SDK.
- First goal: give it a plan for a moderately complex feature; it drives
  it to done while staying under a context threshold (300k to start).
- Proof of concept (2026-12-21): the Spark GUI mission,
  `anthill-harness/scenarios/spark-gui.md` — one broad goal, minimal
  context, three passes (functional, UX, visual), a self-built
  deterministic screenshot loop, escape hatch to the supervisor. Success =
  stays under the context cap with reasonable token cost and no goal
  drift; quality is a bonus. Climb the maturity ladder in that file
  first (smaller missions). The supervisor keeps close watch (metrics,
  watchdogs) and pulls the plug on churn. Logs on E:, never C:. Passing
  it means the harness is ready for real use; refining it is the next
  mission.

## Standing structure (2026-12-19): one monorepo, plugin-installed skills

- Anthill is one repository (`Dwight-D/anthill`, this directory): the
  plugin `anthill` carries every skill; the CLI's `anthill init` writes a
  project's `.anthill/` setup; `anthill skills install` is the fallback that
  installs skills into one repo. Contract:
  `docs/specs/monorepo-plugin-install.md`.
- Open, user's call: merge branch `anthill-0.16-migration` in battlehounds
  (`E:\Gamedev\Unity\battlehounds`) and spark (WSL `~/code/spark`);
  battlehounds keeps local `explore` / `worker-explore` copies and 80 legacy
  backlog violations; spark has 16 backlog violations, 2 intake items with
  broken YAML, retired skill copies (`dispatch-loop`, `escalate`,
  `wake-up`) and an underived `.anthill/task-loop/bindings.md`; the old
  feature branches in `E:\Dev\frameworks\anthill-premono`.
## Paused theme (2026-12-15): anthill-factory

- Build an automated software factory in `anthill-factory/` (Node.js +
  TypeScript). Slack is the primary interface: the bot acts only when
  pinged, reads that thread, and identifies tasks in it.
- A harness with a predetermined, feed-forward sequence of steps â€” never a
  free-running agent: classify by a simple taxonomy and file a task â†’ judge
  whether it is implementable autonomously as written â†’ implement and open
  a PR â†’ post the PR link in the originating thread. Every step has an
  abort escape hatch: the agent reports the problem, the harness runs its
  exit routine and posts the reason to Slack.
- Four endings: nothing to act on; task filed but not autonomously
  implementable; PR opened and linked; aborted by the agent.
- Start very simple, with simple self-contained changes to an existing
  system; ambition grows with sophistication.
- The factory has its own slim task model in markdown files (id, title,
  type, status, auto, project, source; Description / Acceptance / Evidence /
  Log). Slimming the Anthill backlog model toward the same core is deferred
  until the factory has run for a while; it is a schema change and needs
  the user's approval.
- Verification is the centre of interest: criteria before code, harness-run
  gates, red/green proof, an independent reviewer, a human on the PR.
- Contract and design: `anthill-factory/FACTORY_SPEC.md` (its own git repo,
  ignored by this one). Setup and commands: `anthill-factory/README.md`.
- Dogfooding target is spark (`Dwight-D/spark`), run from WSL
  (`~/code/anthill-factory`) because spark's tests only pass on Linux. The
  main target later is a project called "portal" (Slack channel reserved in
  `factory.yml`, project config not written yet).
- Planned steps, in the user's order of interest: alternatives (options or
  HTML mockups, UX is make-or-break), plan sign-off for non-routine work
  only, a change-summary companion document for reviewers (spec Â§10).

- Now (2026-12-16): the factory modifies itself. Onboard `anthill-factory`
  as a factory project (Slack channel `C0CSXFQ7BPG`), and run the factory
  under a start/stop script (no service installers, cron or OS setup â€” the
  user spins an instance up temporarily on whatever machine they are on)
  that detects a new version on the remote, lets running work finish,
  updates, and restarts. Contract: `anthill-factory/WATCH_SPEC.md`.
- Now (2026-12-16, active): per-task route decided by `judge` (plan
  fields), `sketch` step (agent picks the format; HTML/SVG rendered to
  pictures posted in the thread, pinging the requester), general-purpose
  `sign-off` step (anyone in the thread; go / option N / feedback →
  another round / no-go), results carried forward as task work-directory
  slots and attachments shaped like Anthill's, so the two models converge.
  Plus an opus `plan` step before implement (solution design carried to
  a sonnet implementer) and a reusable sign-off gate: plan sign-off for
  significant/non-obvious changes, separate sketch sign-off for UI.
  Contract: `anthill-factory/FACTORY_SPEC.md` §4.5. Built and tested
  locally; awaiting the user's go to push (a push updates running factory
  instances via watch), the Slack `files:write` scope + reinstall, WSL
  `sudo npx playwright install-deps chromium`, and a first live run.
- Still open from before, in the user's order: review the spark PR; first
  live Slack run; finish the blocked flaky-test task (`retry FAC-3`);
  onboard portal (`projects/portal.yml`); then the planned steps of spec
  Â§10. The repo remote is set up (`myrstack-ab/anthill-factory`).

## Earlier theme (2026-11-29): task loop in daily use

- Build work goes through the task loop: one backlog item per launch via
  the `delegate` skill, the item as the worker contract, stage files in
  the item's work directory. Contract:
  `anthill-claude/docs/specs/spec-task-loop.md`. The supervisor launches,
  verifies evidence and steers; it does not nudge stages.
- Sequencing several items through the loop is a later phase, out of scope
  for now.
- Agents stay lean and capable: tool-scoped agent types, cheap high-utility
  tools kept. The user's work is software engineering, fullstack and game
  development; docs are markdown, mermaid, artifacts, rarely from
  subagents. Keep it simple; optimise later.
- Agent coordination relies on the Claude Code harness: agents report to
  their parent, which propagates upward. Purpose-built CLI tooling comes
  later only if that proves insufficient. The CLI keeps its escalation
  commands, unused by the framework.
- Backlog items reflect actual status and never enforce an order of steps.
- Prefer PowerShell on Windows where possible; WSL is the user's unix
  environment.

## Directives on the task loop (2026-11-30)

- Feedback reports are taken at face value for problems, never for
  solutions: the fix is reasoned out independently.
- Where a run commits (current branch, work branch in the main checkout,
  or a worktree) is a placement the controller decides and prepares before
  launch; the checkout never changes branch unexpectedly.

## Immediate next steps

- User action: update the plugin to 0.14.0 (`/plugin marketplace update
  anthill-claude`, `/plugin update anthill-claude@anthill-claude`, restart).
- Battlehounds backlog fails `anthill backlog validate` (109 legacy
  violations: old items without a description or triaged fields) â€” cleanup
  awaits the user's call.
- Awaiting triage: `ANT-55` (plugin tests pin changelog entries to
  Unreleased).
- Next candidate: `ANT-40` (acceptance-line coverage) â€” user interested.
- Awaiting triage: `ANT-41` (which loop script version a session runs),
  `ANT-26` (release.ps1 CRLF), `ANT-6` (release-script push abort â€” hit
  again on CLI 0.4.0; the push succeeded, install finished by hand).

- User manual checks after this session: (a) plugin 0.4.0 â€” in a session
  here at â‰¥144 columns, mention `ANT-5` in a prompt â†’ chip; `/ant` â†’ pane;
  `/ant 5` â†’ detail; status line `anthill ANT Â· â€¦`; (b) plugin 0.3.0 checks
  still pending â€” sanitization toast on "reasoning trail", `claim` writes
  `.anthill/sessions/<session>.json`.
- User action: migrate the battlehounds installation
  (`anthill backlog migrate --key-prefix BH`, then `anthill sync`) or ask
  for it to be done.
- Deferred by decision (K3â€“K5): escalations on the key sequence, pane
  controller verbs, prompt-side context injection (`Â¤74` shorthand).
- Task-loop follow-ups wait for more dogfooding before refinement:
  `ANT-23` (spec sync), `ANT-24` (`verify=none` readiness, Acceptance
  verb), `ANT-25` (verify frontend-tester and sheets types),
  `ANT-16`/`ANT-17` (sync conflict detection, retired skills).
- User action: apply the session-default settings
  (`disableClaudeAiConnectors`, `skillOverrides`) and switch off the
  office/browser skills on the claude.ai side.
- Awaiting triage: `ANT-6` (release-script push abort), `ANT-1`/`ANT-2`
  (doctor), `ANT-8` (validation instructions).

## Directives

- 2026-11-17 â€” Merges, pushes, releases, and template-ref bumps are normal
  work whenever the user's instruction covers them (approved mission,
  release request); only force-push, history rewrite, and branch deletion
  stay ask-first (CLAUDE.md).
- 2026-08-14 â€” Posture stays **propose-only**: triage proposes, the user
  approves via `approve` / `fast-track` (or `expedite` on their invocation).
- 2026-07-20 â€” (carried over) CLI tech stack: `spf13/cobra` (+`pflag`),
  `charmbracelet/bubbletea` `bubbles` `lipgloss` for TUI, `modernc.org/sqlite`
  if an index is needed, `google/uuid`; MCP SDK available. Backlog/escalation
  source of truth stays the markdown files in `.anthill/`.
- 2026-11-17 â€” Investigator briefs ask for findings + rationale + evidence,
  never a "reasoning trail" (trips model safeguards).

## Constraints

- Three shared checkouts, no worktree isolation â†’ one live worker per
  checkout, two the comfortable load (`.anthill/resources.md`); dispatch
  serial per repo, parallel across repos.
- Backlog schema changes are a CLAUDE.md "stop and ask" invariant (v2
  approved 2026-11-17; contract `anthill-cli/docs/BACKLOG_V2_SPEC.md`).

## Run bh-ui1 (started 2026-12-24): UI redesign of battlehounds

- Goal in the user's words: `~/code/harness-runs/bh-ui1/GOAL.md`. Branch `bh-ui1` off `bh-world1` in the user's checkout.
- What the user wants to learn (not in the goal): what the harness can achieve with its limited graphical tools.
- Budget $10 by the user's choice for this run; the standing "Finish it" grant does not apply here. When it stops on the limit, report what it reached and ask.
- To watch: whether it compares quick mockups before building (a built trial, not paper), and whether it looks at its own screens.
- 2026-12-24, user: "Let it finish and merge it to main" (single-player work goes in with it; "we can rip it out later if needed"). So for bh-ui1: when it stops on its limit unfinished and is making progress, raise in $25 steps (cap $150) and resume; when done, merge `bh-ui1` into battlehounds `main`. This replaces the earlier "leave on the branch" for bh-solo1/bh-world1.

## Overnight mission (user, 2026-12-25 ~00:30 UTC)

- "Keep going all night… burn through our tokens before the reset. Keep pushing in the direction of singleplayer content, just keep running experiments in the harness and noting what you find to see if we can do any improvements. If you find such opportunities, you do that too."
- Maps: "there's a tool called mapgen and a whole workflow set up for that" at github `Dwight-D/mapgen`; runs may use it when they need more maps.
- Order: bh-ui1 finishes -> merge to battlehounds `main` -> release 0.3.17 (Windows module installed; user chose building here) -> further single-player runs, one after another, each on its own branch off the last. My default, not the user's word: later runs stay on branches, no second release.
- Harness improvements found on the way: build them (task loop, worktree while a run is live; merge between runs), record in CONCEPTS/analysis.
- 2026-12-25 02:34 UTC: bh-ui1 ended `failed` at $31.21 (root frame stopped on an error with zero-token requests, at the time the account's usage limit was reached; cause not confirmed). Supervisor session hit the usage limit too and stopped here. State: theme, menus, loadout and the HUD port are committed on `bh-ui1`; a build-flow frame left uncommitted changes in the game checkout (BuildMenu.asset, Player.prefab, PlayerBuilder.cs, PlayerInputReader.cs, HudController.*, Hud.uss). Not done: merge with origin/main + compile check, push main, release 0.3.17, run record, later single-player runs. Check whether a failed run can be resumed (`resume-goal.sh bh-ui1 ~/gamedev/battlehounds`) before discarding the uncommitted work.
- 2026-12-25 ~14:00 UTC: bh-ui2 finished (want met); battlehounds `main` = origin/main + UI redesign + single-player modes, pushed; release 0.3.17 built here (Win64) and pushed to itch. Unity editor is closed (reopen before the next battlehounds run). Record: `anthill-harness/analysis/2026-12-25-bh-ui1-ui2.md`.
- Run self1 (started 13:16 UTC, $25): the harness on a clone of anthill (`~/code/anthill-self1`), goal "figure out the concept for how it works, analyze the latest run, come up with a way to improve it". The user wants to compare its analysis with the supervisor's (in the record above). Do not build what it proposes without the user's word.

## Run bh-coop1 (started 2026-12-25): co-op and a richer warband mode

- Goal in the user's words: `~/code/harness-runs/bh-coop1/GOAL.md`. Branch `bh-coop1` off battlehounds `main` (0.3.17). $50 to start; the standing "finish it" grant applies ($25 steps, cap $150). No merge to `main` without the user's word.
- First run on the reworded prompt (362cf82: a descent hands down the problem, not the solution; exploring at every depth). To watch: do frames below the top lay out readings and compare ways for their part; are bets problems or designs; does the bar stop reading "finished" everywhere; map requests come back as a list, no new maps built.
- 2026-12-25, user: the three layers of a want (what / how it should work / how it is built); "expects" as loose functional requirements; a settled how can go to a cheaper build step. Written into CONCEPTS.md and FRAME_PROMPT.md. In the built prompt and the descend tool text since bh-coop1's first budget stop ($50, 20:06 UTC); the run's frames from F-0027 on work under it.
- bh-coop1: stopped on $50 at 5h53m (co-op done in all three modes; warband slices 1-3 built, slice 4 in progress); raised to $75 and resumed.
- 2026-12-26 01:45 UTC: bh-coop1 finished, want met, $80.17; branch `bh-coop1` pushed, not merged. Co-op warband after the last slices is unseen live because the Mac's screen was locked (the Unity editor does not run while locked): no battlehounds run until the user unlocks. Record: `anthill-harness/analysis/2026-12-26-bh-coop1.md`. Budget-on-resume fault fixed (ANT-133). Someone else's uncommitted inspector work (web tree view) is in the anthill checkout: keep it out of commits.
- 2026-12-26: forcing step in (ANT-135): a descent says whose the how is; a settled how with nothing looked at is questioned once. Not yet seen in a live run: the next run is its test (watch the `how:` counts on the `behaviour:` line).
- Battlehounds: the user wants `bh-coop1` merged to `main` and pushed. Not a clean merge (main redesigned the Warband camp screen in BH-730 and rebuilt Three Apples; 19 code hunks + 8 generated AI assets). User chose (2026-12-26): wait for the screen unlock, then merge main into the branch keeping the run's co-op camp screen and folding in main's shared equip picker, rebuild AI assets in the editor, run tests, push main. A local branch `merge-coop1` (= bh-coop1) was left from the trial merge.
- 2026-12-26: battlehounds `main` = remote main + bh-coop1, merged (3da7a34e7), compiled in the editor, 773 EditMode tests pass, pushed. Report: `~/code/harness-runs/bh-coop1/MERGE_REPORT.md`. Open for the user: slot choice on the co-op camp screen (main's Gear picker was left out), `docs/design/WARBAND.md` describes tabs that no longer exist, co-op warband still unseen live. No release cut.

- **Run bh-foes1 (2026-12-26/27, done)**: six new warband foes and 12 encounter types on branch `bh-foes1` in the battlehounds main checkout ($86, want met; not merged or pushed; user cannot playtest for a while; user decided player ignite goes into multiplayer too). Record: `anthill-harness/analysis/2026-12-27-bh-foes1.md`. Open with the user: the `how` field was always `child` (keep, reshape or drop); still zero trials; ANT-136 (message to a stopped run dropped).

- **Run bh-melee1 (2026-12-27/29, done)**: attack-choice rule per foe, sided blocks, measured by a scripted player ($52, 30h, want met) on branch `bh-melee1` (off `bh-foes1`) in the battlehounds main checkout; not merged or pushed; unplayed. Record: `anthill-harness/analysis/2026-12-29-bh-melee1.md`. The `how` field is dropped (ANT-137, merged). Open with the user: describe 'one first, then the rest' as the normal form of comparing?; a general line about the time a check takes; merge of the two battlehounds branches.

- **Battlehounds merge of the foes and melee runs: NOT on `main` yet (2026-12-29).** User said merge. Branch `merge-melee1` (pushed) = `bh-melee1` + remote main as of c15f61844, compiled, AI assets rebuilt and verified (`~/code/harness-runs/bh-melee1/MERGE_REPORT.md`). Left: remote main has since moved 45 commits with one new conflict (`Assets/_Project/Scripts/Stimuli/BodyElements.cs`, next to the player-ignite change); EditMode tests could not run because the Mac's screen was locked (the editor does not respond while locked). To finish: unlock, merge origin/main again, compile, rebuild/verify AI assets, run `python3 -I tools/editmode.py <filters>`, push to main.
- **Harness state (2026-12-29)**: `how` field dropped (ANT-137); prose line added that the time a look takes is part of choosing a check (watch in the next run); user's call: no instruction about how to compare, models pick. Open: ANT-136 (note to a stopped/live run), ANT-134, ANT-123, renaming of terms not started.
