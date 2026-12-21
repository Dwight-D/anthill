# Where the opus spend went on the Spark GUI mission (rung 5b)

Run 20261221-120628 (`E:\Dev\harness-runs\rung5b\logs\`), Spark GUI mission with the push-threshold
steer, total $7.21. Source: `events.jsonl` (tool_call inputChars, tool_result chars, usage per
request) aggregated per frame; prices from `metrics.json` (opus: output $20/M, cache write $5/M,
cache read $0.2/M; sonnet half).

## Findings

| Frame (tier) | Requests | Output tok | Cache-write tok | Main tool inputs (chars) | Main tool results ingested (chars) |
|---|---|---|---|---|---|
| background (opus) | 12 | 13k | 68k | shell 9k | shell 127k |
| root (opus) | 42 | 107k | 325k | shell 130k, write 24k, handoff briefs 17k, notes/plan 9k | shell 260k, read 61k |
| step (sonnet) | 23 | 34k | 69k | shell 46k | shell 37k, read 14k |
| step (opus, visual restyle) | 13 | 31k | 130k | shell 42k | shell 90k |

1. **The opus root implemented.** About 154k chars of its tool inputs are code (shell heredocs
   130k, `write` 24k): roughly 40k of its 107k output tokens, plus the thinking spent producing
   them. Only 17k chars went to handoff briefs and 9k to notes and plan, the lead work.
2. **The opus root ingested build/test output.** 260k chars of shell results (builds, `go test`,
   Playwright runs) and 61k of file reads entered opus context. Each was written to the cache once
   ($5/M) and re-read on every later request of the cycle.
3. **Cache writes track ingestion plus own output.** The root's 325k cache-write tokens are about
   its ingested results (~80k tokens) plus its own output (~107k) plus the anchor rewrites of its
   three cycles. Cutting what opus produces and ingests cuts both lines.
4. **The root chose opus for the visual restyle step** ($1.48): implementation of a design on the
   large tier.
5. **The background survey ran on opus** and ingested 127k chars of shell output.

## Rationale for the strategy (ANT-101)

The opus spend that is not judgement is: writing code, running build/test loops, and reading
bulk material. A lead that plans, specs and judges needs little of that. Rung 5 showed a
prompt-only rule (the push threshold) was ignored until the harness enforced it (ANT-97), so the
strategy needs a harness-side signal, not only prompt text.

Estimate: if the opus root kept only planning, specs, judging and small integration fixes
(~30k output, ~100k cache writes, about $1.1) and medium steps did the implementation (~$1.5 more
than today's medium share), the run would be roughly $4.5-5 instead of $7.21. To be measured.
