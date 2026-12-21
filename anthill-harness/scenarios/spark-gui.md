# Scenario: Spark GUI mission (proof-of-concept run)

The acceptance scenario for the harness as a product. A single broad mission,
given with minimal context, that the harness carries end to end while an
observing supervisor session watches cost, context and progress. It runs once
the harness has passed the smaller missions of the maturity ladder below.

## Target

Spark: a graph-based knowledge base, note-taking and task-tracking tool with a
TUI, CLI (`spark`) and MCP server. Go module at `~/code/spark` inside WSL
(Ubuntu, user shell zsh; Node and the `claude` CLI are on the interactive zsh
PATH: run commands as `zsh -i -c '…'`). The harness runs inside WSL, with
`--workdir ~/code/spark`.

## Mission text given to the harness

The whole input is the goal below; nothing else is supplied. Finding Spark is
part of the task; the observer may point it at `~/code/spark` if it fails to.

> Build a GUI for Spark as a complement to its TUI, covering a representative
> subset of the TUI's core use cases — enough to prove the concept, not a
> complete port. First make it work: the simplest possible UI, ugly but
> functional, with reasonable UX focused on utility. Then do a UX pass: more
> intuitive and smarter, with helpful quality-of-life features. Then a visual
> pass: keep the UX, make it look good — find reference UIs, choose one that
> fits the product by your own judgment, and restyle to it.
> Build yourself a deterministic way to drive the GUI and capture screenshots:
> after a few exploratory runs, record reusable scripts or configs that walk a
> fixed sequence, so before/after screenshots are taken without any model in
> the loop, and use them for critique between passes.
> You may make small changes to Spark itself where the GUI needs them.
> If you are blocked — the harness lacks a capability you need, or a
> technical restriction stops you (environment, tooling, a harness bug) —
> stop all work and escalate to the supervisor with the `escalate` tool;
> do not work around it.

## Success

A success is the GUI reaching the three passes with:

- **Context:** every frame stays under the configured cap for the whole run
  (the live context of any frame never exceeds it).
- **Cost:** total tokens reasonable for the scope (judged by the observer from
  the metrics; there is no fixed number before the ladder runs set a baseline).
- **Goal stability:** later frames still steer by the charter; no drift into
  unrelated work.

Output quality is a bonus, not the criterion. Any working method counts,
whether or not it uses the stack the way the spec imagines.

## Observer setup

- **Escape hatch:** when the agent is blocked — a missing harness
  capability, a harness bug, an environment or tooling restriction — the
  `escalate` tool pauses the run (exit 3) and notifies the supervisor
  session; the agent knows of it from its system prompt. Spark itself is
  in scope: small changes to Spark that the GUI needs are authorized and
  are not a reason to escalate.
- **Logs:** everything under `E:\Dev\harness-runs\<run-id>\` (WSL:
  `/mnt/e/Dev/harness-runs/<run-id>/`), never on C:.
- **Metrics:** per frame and per checkpoint: tokens (input, cache read, cache
  write, output), live context peak, wall time, turns, delegate calls with
  their tier and cost; the cost between a checkpoint and each deeper one.
- **Watchdogs:** alerts to the supervisor on context near the cap, high token
  rate, long wall time without a step result, and repeated nudges or
  overflows; the supervisor pulls the plug on spinning or churn.

## Maturity ladder (before this scenario)

Each rung is a real mission on a small target, run with the full observer
setup; a rung passes when it finishes under its cap with sane metrics.

1. The §13 demo: the ledger feature plan under a 300k cap (ANT-82).
2. A single-feature change in a real small repo (one package, tests exist).
3. A multi-feature plan in a real repo needing research and delegation.
4. A UI task with a self-built screenshot loop (a web page, no target app).
5. This scenario.
