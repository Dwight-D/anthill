# perf2: perf1's goal on the revised questions mode (ANT-108)

Run `20261222-120622-goal-md` (`~/code/harness-runs/perf2`, harness 02c0b2c), goal "Make Spark feel
fast on a large knowledge base.", $5 hard budget. Ended **interrupted** by the budget (exit 4) at
$5.09 after 1 h 08 min, in the middle of its third child. Record: `line.md`, `metrics.txt`.
Compare: `2026-12-21-perf1-questions-mode.md`.

## What it did

| Frame | Model | Result | Wall | Cost |
|---|---|---|---|---|
| F-0001 root | opus | 3 states, 3 descents, 2 shell calls of its own before its first state | — | $0.23 own |
| F-0002 | opus | generator, 47-operation benchmark, causes with file:line; nothing fixed (commit 49f343c) | 9 min | $1.96 |
| F-0003 | opus | list 169 → 20 ms, recent 606 → 19 ms at 30k nodes; output byte-identical (commit 1988bf1) | 33 min | $1.26 |
| F-0004 | opus | CLI search/query fix; stopped by the budget | 25 min | $1.64 |

## Findings

1. **The defect that ended perf1 is gone.** No frame without tools, no relay chain: depth never
   passed 1. Every child worked with its own tools and returned.
2. **Every child ran on opus.** The default model of a descent child is the frame tier (large), and
   the root never chose another. perf1's builders were sonnet ($1.03 and $0.99 for the comparable
   two pieces; here $1.96 and $1.26). With the tier no longer deciding the role, the default is now
   only a cost choice, and the expensive one.
3. **The root stayed clean.** Two shell calls in total, 0 tool calls between each state and
   descent, 13–14k tokens live at each descent. Root tools did not lead to a tool-filled framing.
4. **Answers are smaller and say what was left** (5 facts, a "Left" line, pointers). The cap held.
5. **No child stated its frame again or descended.** Each child stated once on opening and then
   worked for 30–50 requests in one context (peak 114k). Flat: root → builder, three times.
6. **Questions are still work orders.** The descents to F-0003 and F-0004 list the fixes to make
   ("Fixes: push the type filters into SQL …"). The root reads the previous answer's causes and
   prescribes the solution; the child implements it. The root's open questions after the first
   answer are the remaining fix list ("Can list and recent reach under 50 ms with …?").
7. **A fact was corrected upward**: ISS-01 (pragmas ignored) was in the root's first facts and the
   first answer refuted it; the root dropped it. This is the return-and-restate working as meant.
8. No child started from the parent's context (0 of 3).

## Reading

Sound engineering (measure, rank, fix the biggest, verify output identity, re-measure), and a
queue of fixes derived from one measurement rather than a line of questions: after the baseline
there was nothing the root did not know how to do, so it never asked. This goal stops being
exploratory after the first answer. The next attempt uses a goal with real unknowns
(`~/code/harness-runs/factory-accept1`).
