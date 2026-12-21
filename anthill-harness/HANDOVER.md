# Harness handover (2026-12-21)

For the next supervisor session (another machine). Read with `.anthill/supervisor/agenda.md`
(intent and phases), `anthill-harness/LEAD_SPEC.md`, `anthill-harness/DECISIONS.md` (D1, D4, D11)
and `anthill-harness/analysis/2026-12-21-opus-spend-spark.md`.

## Where it stands

- On `main` and pushed: the harness with lead frames (ANT-104), the throttle handling, goal files
  (ANT-96), live tests (ANT-89), the rung 3 CLI features (ANT-3, ANT-4, ANT-50).
- **ANT-104 is delivered and in validation.** Its open acceptance line is the planning probe
  (LEAD_SPEC.md §11.1), still unrun: twice killed by host memory pressure (Claude Code reaps
  background shells when Windows runs low), once stuck by a launcher bug (below).
- The reactive delegation steer (ANT-101) is in the code, off by default (`delegation.steer`
  false); the user rejected it as a strategy (D11).
- Open items: ANT-105 (goal text inline for leads; found by the probe), ANT-103 (phase 2: proof of
  delivery and management view), ANT-98 / ANT-99 (phase 3: steer, continue), ANT-100
  (`anthill harness` in the Go CLI), ANT-102 (threshold tuning, parked).

## Next steps, in order

1. **ANT-105**: put the goal text into a lead's head. Small; through the task loop.
2. **Planning probe** (LEAD_SPEC.md §11.1): the Spark GUI goal on a fresh clone of Spark at
   commit 2e8388e, stopped at the root's first handoff. Goal text: `GOAL.md` below. Review the
   run's `map.md`, `inquiries/`, `decisions.md`, plan and first brief. Questions: does the lead
   understand Spark well enough to plan the GUI from inquiries alone; what did understanding cost
   (opus vs inquiry USD). Baselines: in run 20261221-151348 opus read 98k chars in its first 30 s;
   the full mission without leads cost $7.21, opus $6.59 (scratchpad analysis).
   Expectation: the first lead prompt (LEAD_SPEC §7) still says "decompose into tasks", so the lead
   will likely plan the whole GUI up front. That is the baseline for step 3.
3. **Descent as a line of questions** (LEAD_SPEC.md §13, the user's main direction): each frame
   holds a goal and its facts, rendered as a breadcrumb line; a handoff carries a question and the
   decision it informs; a plan holds the success definition and the next step only; the lead
   restates its facts after every return. Spec it from §13 and the probe's findings, review with
   the user, then build. §12 (when a lead turns to doing) stays open until a probe shows how leads
   use the building blocks.
4. **Full Spark run** with leads, compared with $7.21 on cost, opus share and GUI quality; then
   the **transfer check** (one goal outside code, LEAD_SPEC §11.3).
5. **Phase 2** (ANT-103) once phase 1 is viable.

Live runs spend subscription quota: each answers one question; no repeat runs.

## Running a live probe

Constraints: Claude subscription login only (no `ANTHROPIC_API_KEY`); all run logs on a data drive,
never the system drive.

Launcher rules learned the hard way:

- Pass a multi-line goal with `--goal-file` or as a plan-file path; never as argument text through
  `npx` on Windows (it keeps the first line only).
- Keep the harness process in the foreground of its script; a watcher goes in the background. A
  backgrounded interactive shell (`zsh -i`) stops on terminal input and never starts.
- In WSL run scripts as `wsl -- zsh -i <script>` (bash login shells lack Node and Go); write
  scripts to files rather than inline quoting.
- Memory: a cap in `%UserProfile%\.wslconfig` (`[wsl2]` `memory=8GB`) keeps WSL from starving
  Windows; Claude Code kills background commands under memory pressure.
- `scripts/wsl.sh run|resume|status|metrics|answer|watch` syncs the harness to its WSL copy first.
- Every run takes `--config` with `{"watchdog":{"budgetUsd":5,"hardStop":true}}`; an interrupted
  run is resumable (`harness resume`).

Probe script used on the old machine (paths to adapt):

```bash
#!/bin/bash
rm -rf ~/code/spark-probe1
git clone -q ~/code/spark ~/code/spark-probe1
cd ~/code/spark-probe1 && git checkout -q -b probe1 2e8388e
L=<log dir>/probe1/logs
( while true; do sleep 3
    for E in "$L"/*/; do [ -f "${E}events.jsonl" ] || continue
      grep -q '"type":"push"' "${E}events.jsonl" && { pkill -INT -f "tsx src/cli.ts run"; exit 0; }
    done; done ) </dev/null &
WATCH=$!
bash <anthill>/anthill-harness/scripts/wsl.sh run <log dir>/probe1/GOAL.md \
  --workdir "$HOME/code/spark-probe1" --log-dir $L --config <log dir>/probe1/config.json
kill $WATCH 2>/dev/null
```

GOAL.md (the Spark GUI mission, identical to rungs 5 and 5b):

> Build a GUI for Spark as a complement to its TUI, covering a representative subset of the TUI's
> core use cases — enough to prove the concept, not a complete port. First make it work: the
> simplest possible UI, ugly but functional, with reasonable UX focused on utility. Then do a UX
> pass: more intuitive and smarter, with helpful quality-of-life features. Then a visual pass: keep
> the UX, make it look good — find reference UIs, choose one that fits the product by your own
> judgment, and restyle to it. Build yourself a deterministic way to drive the GUI and capture
> screenshots: after a few exploratory runs, record reusable scripts or configs that walk a fixed
> sequence, so before/after screenshots are taken without any model in the loop, and use them for
> critique between passes. You may make small changes to Spark itself where the GUI needs them.
> If you are blocked — the harness lacks a capability you need, or a technical restriction stops
> you (environment, tooling, a harness bug) — stop all work and escalate to the supervisor.

(Check the full text against `anthill-harness/scenarios/spark-gui.md`; it also lists the gates:
Go build, vet and tests.)

## Evidence that stays on the old machine

Run directories under `E:\Dev\harness-runs\` (rung2–rung5d, probe1, loop-logs) are not in git.
What matters from them is recorded in DECISIONS.md, BENCHMARKS.md and the scratchpad analysis.
The Spark GUI results live in the old machine's WSL clones (`~/code/spark-gui`, `-gui2`); the
first is merged into Spark's main.
