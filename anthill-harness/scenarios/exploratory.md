# Scenarios: open goals for live runs

Live checks of the concepts (`CONCEPTS.md`). Each goal is given as the text below and nothing
else, on a fresh clone of the named repository, with a hard budget. Run directories:
`~/code/harness-runs/<name>/`. Since 2026-12-22 a run should, as the baseline, be pointed at work
worth doing; a scenario is rerun only to reproduce or target one issue.

| Name | Goal | Material | Result |
|---|---|---|---|
| perf1 | "Make Spark feel fast on a large knowledge base." | Spark | First questions mode; died in a chain of frames without tools. `analysis/2026-12-21-perf1-questions-mode.md` |
| perf2 | the same | Spark | Revised mode; sound but flat, stopped by its $5 cap. `analysis/2026-12-22-perf2-revised-mode.md` |
| naive1 | the same, plain Claude Code on opus, no harness | Spark | Finished by itself at $2. `analysis/2026-12-22-naive-opus-baseline.md` |
| factory-accept1 | "Come up with an approach for verifying and acceptance testing pull requests in the anthill-factory, and get it working. Right now people review the PRs. I want correctness asserted beyond unit tests: a test that represents the intent of the task, where an agent tests the feature as a real user would, or as close to that as possible." | anthill-factory | Done at $6.72; a usable step, but one reading and one design fixed in the first frame. `analysis/2026-12-22-factory-accept1.md` |
| portal-see1 | "Based on the concept, make it easier to use portal to understand a codebase which has undergone lots of agentic development and where the developers have accumulated a cognitive debt. …" (full text: `~/code/harness-runs/portal-see1/GOAL.md`) | portal | next; first run with the row |

Not run: **onboard1**, "Someone who has never seen Spark should understand what it is for and get
value from it within five minutes." (creative, mostly not code); and "Does Spark surface the
right notes? Find out, and improve it if not." (success has to be defined along the way).

The performance goal stops being exploratory after its first answer: once the baseline is
measured, nothing is unknown. Goals for this harness should keep producing unknowns.

What to read in a run: `DESCENT_SPEC.md` §8.
