# Scenarios: exploratory problems (question-driven leads)

Live checks of `DESCENT_SPEC.md` (user, 2026-12-21). The Spark GUI mission reaches solution design
early, as software work often does; these goals cannot be designed up front. Each goal is given as
the single sentence below and nothing else, on a clone of Spark (`~/code/spark`), with a $5 hard
budget. Run directories: `~/code/harness-runs/<name>/`.

1. **perf1, the sanity check.** "Make Spark feel fast on a large knowledge base." No dataset, no
   baseline, no definition of fast. An approach that does not do well here is a clear failure.
2. **onboard1, the abstract test.** "Someone who has never seen Spark should understand what it is
   for and get value from it within five minutes." Creative, mostly not code; also the transfer
   check of `LEAD_SPEC.md` §11.3. Run only when perf1 looks roughly right.
3. **Later, the stress test.** "Does Spark surface the right notes? Find out, and improve it if
   not." Success has to be defined along the way.

What to read in a run: `line.md` (each frame's want, facts, open questions; each descent's
question, way and answer), the metrics by way, and whether returns changed the next step. Compare
with `analysis/2026-12-21-planning-probe.md` (the waterfall baseline).
