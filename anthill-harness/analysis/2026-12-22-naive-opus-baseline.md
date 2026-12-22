# Naive baseline: plain Claude Code on opus, same goal as perf1/perf2

Run `naive1` (`~/code/harness-runs/naive1`: `stream.jsonl`, `result.json`; clone
`~/code/spark-naive1`, branch `naive1`, changes uncommitted). One prompt, the sentence "Make Spark
feel fast on a large knowledge base.", no harness, `--max-budget-usd 5`, opus.

It stopped by itself, reporting done, after 56 turns, 9 min of model time (14 min wall), $2.04 as
Claude Code prices it; $1.77 on the harness's price table (cache write 90k, cache read 3.69M,
output 29k). Context grew to about 100k in one session.

| | perf1 (harness, first mode) | perf2 (harness, revised) | naive1 (plain opus) |
|---|---|---|---|
| Cost | $3.36, died on a harness defect | $5.09, stopped by the cap | $1.77–2.04, finished by choice |
| Wall | 2 h 36 | 1 h 08 | 14 min |
| Measured first | GUI + CLI, 1k–100k, committed suite | 47 operations, committed generator + suite | CLI on a 30k database, throwaway, nothing committed |
| Fixed | GUI finder typing (2.0 s → 80 ms at 50k) | list 169 → 20, recent 606 → 19 ms | list 171 → 20, recent 691 → 41, query 209 → 41 ms |
| Not reached | common-word search | search/query (cut off) | search and GUI, filed as backlog items |
| Schema migration | added one | added one | held back: ask-first by Spark's CLAUDE.md |
| Specs updated | no | no (assessment: one row missing) | yes, before the code |

## Findings

1. For this goal plain opus got about the same code result as perf2's first two children for a
   third of the cost and a fifth of the time. It also fixed `query`, which perf2 did not reach.
2. What the harness runs produced that the naive run did not: a committed, repeatable benchmark
   suite, measurement of the GUI (perf1 found the typing pile-up, the largest user-felt problem,
   which naive1 only mentions as a backlog item), and wider before/after evidence (byte-identical
   output over 30 flag combinations). The naive run picked the cheapest real win and stopped.
3. The naive run followed the repository's own rules better: spec first, ask-first on the
   migration, backlog items for what it left. It read Spark's CLAUDE.md as its own instructions;
   harness frames get the line and a question. Whether harness frames load the workdir's CLAUDE.md
   was not checked.
4. Where the harness spent the difference: each child re-learns the code (perf2: three children,
   each 70–114k of context built from nothing), and the benchmark suite itself ($1.96).
5. The naive run never passed about 100k of context, so the problem the stack exists for (a
   context too large to keep) did not arise. This goal is too small to show a benefit and does
   show the overhead.
