# Planning probe: lead frames on the Spark GUI goal (2026-12-21)

LEAD_SPEC.md §11.1. Run `20261221-183704-goal-md` (macOS, harness 8b6abc7, Spark at 2e8388e, goal
`scenarios/spark-gui.md`), interrupted at the root's first push. Run directory (not in git):
`~/code/harness-runs/probe1/logs/20261221-183704-goal-md/`.

## Numbers (metrics.txt in the probe directory)

| | value |
|---|---|
| wall time to first handoff | 9.9 min |
| total cost | $1.74 |
| large (opus, two lead frames) | $0.55, 9 requests, peak context 30.6k, ingested 50k chars |
| medium (2 study inquiries) | $0.53 |
| small (7 inquiries) | $0.65 |
| inquiries | 9 (5 survey, 2 study, 2 glance), ingesting 520k chars of material |
| map | 57 concepts, 47 relations, 7 kinds |
| decisions | 7 |
| tasks created before any work | 6 |

Baseline: in run 20261221-151348 (no leads) opus itself read 98k chars in its first 30 s; the full
mission without leads cost $7.21, opus $6.59.

## Findings

1. **The lead understands Spark well enough to plan from inquiries alone.** The plan names the
   right seams (per-call scope like the MCP server, a clock seam for reproducible screenshots, an
   edit conflict check, live-database safety, the spec-first rule of the repository) without the
   lead reading a file. Opus's share of the understanding cost is a third ($0.55 of $1.74).
2. **It is a waterfall.** Before any work the lead held a complete design (7 decisions down to a
   hidden `--now` flag and an opaque revision check), 6 ordered tasks covering all three passes,
   and a 57-concept map. The first task handed down is "write the GUI spec". Nothing in the plan
   is a question; every return can only confirm or fail it. This is the baseline §13 replaces.
3. **Inquiries are omnibus.** Each question bundles 5 to 10 sub-questions ("its purpose, main
   parts, tooling, conventions, git state …"); the lead asks for everything about an area, not
   for the fact its next decision needs.
4. **The map only grows.** 57 concepts after 10 minutes, each task brief carrying 4 to 9 of them;
   understanding accumulates at the top instead of being discarded with the descent.
5. **The background lead still inquires to read its goal** (F-0002, $0.01): ANT-105 put the goal
   text in the root head only.
6. **Probe hygiene:** the clone carried Spark's `main`, which already holds the first GUI; the
   lead noticed it and told workers not to read it. A full run should clone a single branch.
