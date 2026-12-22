# perf1 on the first questions mode (ANT-107)

Run `20261221-195035-goal-md` (`~/code/harness-runs/perf1`, harness 309f5e1), goal "Make Spark feel
fast on a large knowledge base.", $5 hard budget. Ended **escalated** (exit 3) at $3.36 after
2 h 36 min wall. Record: `line.md` and `metrics.txt` in the run directory. Scenario:
`scenarios/exploratory.md`.

## What it did

| Frame | Tier | Kind | Result | Wall | Cost |
|---|---|---|---|---|---|
| F-0001 root | large | lead | want, facts, open questions; 3 restatements | — | $0.26 own |
| F-0002 | medium | look | what Spark is, what measures speed, suspicions | 1 min | $0.21 |
| F-0003 | medium | make | benchmark of GUI handlers and CLI at 1k–100k, no optimising (commit b3fc673) | 28 min | $1.03 |
| F-0004 | medium | make | finder keystroke fix with old-vs-new tests and before/after numbers (commit ed56911) | 1 h 40 | $0.99 |
| F-0005 | large | make | bound frequent-word search; one look child (F-0006, $0.43), then descended | 25 min | $0.87 |
| F-0007 → F-0008 → F-0009 | large | make | each handed a narrower copy of the job down; F-0009 failed, F-0008 escalated | 77 s | $0.27 |

Measured effect of the one fix that landed: 8-key burst settles 2.0 s → ~80 ms after the last key
at 50k nodes, 5.2 s → ~120 ms at 100k. Common-word search (440 ms at 50k) was the job in progress.

## Findings

1. **The shape is right.** The root held a want, facts and open questions and no plan. The first
   answer changed the picture (the GUI is unmeasured, nothing exists above 10k), the root measured
   before changing anything, and each next target was chosen from numbers. It set a working
   definition of "large" and "fast" itself and marked it as its own.
2. **Why it died: model tier decided whether a frame had tools.** The root gave the third build job
   to the large tier, presumably because the ranking problem was harder. A large-tier frame is a
   lead with no file or shell tools, so it could only descend; each large frame passed the job to
   another large child until F-0009 hit the depth limit (4) with no tools and no way down. Evidence:
   `line.md`, F-0009: "I have no file/shell tools … at the maximum depth".
   Difficulty (which model), depth, and descend-or-do are three separate things; the code ties them.
3. **Questions and answers are omnibus.** Descents are long paragraphs with many constraints;
   answers are seven dense facts. The root's facts fill to the cap with numbers.
4. **Drift toward a queue.** By the third restatement the want reads "finder, then frequent-word
   search, then node open". Derived from measurements, but an order of future steps.
5. **Serial building.** F-0003 and F-0004 each built everything in one context (peak 127k tokens).
   User's read (2026-12-22): acceptable for now when the piece is one well-scoped question at one
   level; splitting is a later optimisation.
6. Unexplained: F-0006 took 23 min wall for 18 requests. The browser-side change of ed56911 was
   only syntax-checked.

## Consequences

- Finding 2 → `DESCENT_SPEC.md` §4 and decision 7; built in ANT-108.
- Finding 3 → the answer cap of ANT-108.
- Finding 5 → ANT-109 (split and join), deferred.
- The run is the live probe ANT-107 was waiting for: the mode works as specified; its defects are
  the revisions above.
