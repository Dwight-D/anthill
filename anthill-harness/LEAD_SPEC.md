# Lead frames: a leader's toolset (spec)

Build contract for the lead role of the context-stack harness. Read with `HARNESS_SPEC.md` (the
engine, frames, handoff, judging) and `DECISIONS.md` (D1, D4, D7, D11).

## 1. Purpose

A **lead frame** is a frame that leads: it understands a problem at the level of ideas, decides,
decomposes the work, commissions knowledge and changes from cheaper frames, and judges what comes
back. It does not touch the material of the problem (files, shell, scene, spreadsheet) itself.
Its toolset is made of logical building blocks, so the problem looks to it like a problem of
understanding and deciding, not like a file and shell problem:

| Building block | Tools | What the lead does with it |
|---|---|---|
| Concept map | `map_note`, `map_relate`, `map_kind`, `map_view` | Holds its understanding of the problem as named ideas and relations in words |
| Inquiry | `inquire` | Commissions a report from a cheap frame that does look at the material |
| Decision | `decide` | Records a choice with its options and rationale |
| Work | `task_*`, `plan_write`, `handoff`, `judge_step` | Decomposes, delegates and judges (as in `HARNESS_SPEC.md`) |
| Frame control | `note`, `complete_step`, `fail_step`, `escalate` | As in `HARNESS_SPEC.md` |

Nothing in this toolset depends on the domain: the same lead works on a Go service, a web UI, a
Blender scene or a game-balance sheet. Domain contact happens only in **worker** frames, which keep
the full tool set (`read`, `write`, `edit`, `shell`, `glob`, `grep`).

## 2. Roles

- A frame's role is set when it starts, from its tier: tiers listed in config `lead.tiers`
  (default `["large"]`) start as **lead**, all others as **worker**. Background, root and step
  frames on a lead tier are leads; fresh children (inquiries and untasked handoffs) are always
  workers.
- A lead has no built-in tools (`builtins: []`). A worker has all of them.
- `lead.tiers: []` makes every frame a worker: the harness behaves as a single-role agent with the
  frame tools.
- A large step for open design is a lead too: it descends further by inquiring and handing off.

Cache note: tool definitions lead the prompt cache, so an inherit step whose role differs from its
parent's starts with a cache write of the parent's anchor. Anchors of leads are small (distilled
head, no file content), so this cost is bounded; `metrics` shows it per push.

## 3. The concept map

The lead's working model of the problem, kept by the harness in the run directory
(`<run>/map.json`, rendered to `<run>/map.md` after every change). It is prose-first: each entry
is a short statement in words, not a parse of the material.

**Concept.** `name` (unique within the run, case-insensitive), `kind`, `summary` (at most 400
chars: what it is and why it matters to the goal), `pointers` (opaque strings that let a worker
find it in the material: `internal/store/store.go#Save`, `README.md §Install`, `scene: Armature`,
`sheet Balance!B2:F40`; the lead never opens them), `confidence` (`known` | `assumed` |
`unknown`), `source` (`lead` or the inquiry id that proposed it).

**Kind.** A named category with a one-line meaning. The map starts with six kinds — `component`
(a part with a responsibility), `abstraction` (an idea the material is organised around), `flow`
(how something moves through the parts), `data` (a shape of information), `constraint` (a rule
that must hold), `question` (something not yet known). The lead adds its own with `map_kind`
(e.g. `rig`, `balance-lever`, `endpoint`).

**Relation.** `from`, `verb` (free words: "depends on", "owns", "is rendered by", "breaks if"),
`to`, optional `note`. Relations make coupling and flow visible in words.

**Tools.**

- `map_note({ name, kind, summary, pointers?, confidence? })` — add or update a concept (fields
  given replace fields stored). Returns `recorded <name>`.
- `map_relate({ from, verb, to, note? })` — add a relation; both ends must exist.
- `map_kind({ name, meaning })` — add a kind.
- `map_view({ focus?, radius?, kinds? })` — the map as an outline: concepts grouped by kind, each
  `name — summary [confidence]`, followed by its relations as sentences (`Store depends on Codec:
  encodes records before write.`). With `focus`, only concepts within `radius` (default 1)
  relations of it. Pointers are omitted unless `focus` is given. Capped at
  `lead.mapViewMaxTokens` (default 4000) with a note of what was cut.

The map is also a human-facing artifact (phase 2 of the roadmap): `map.md` lists the kinds, the
concepts with summaries and the relations, readable without the run.

## 4. Inquiry

`inquire({ question, scope?, depth?, concepts? })` commissions a report and waits for it (an
off-stack fresh child, like an untasked fresh handoff).

- `question`: what the lead needs to know, in its own terms.
- `scope`: where to look, in words or pointers ("the storage package", "the README", "the rig of
  the main character").
- `depth`: `glance` (a narrow fact, a few reads), `survey` (the shape of an area: its parts, ideas
  and connections), `study` (a careful explanation of one mechanism). Tiers per depth in
  `lead.inquiryTiers` (default `glance: small`, `survey: small`, `study: medium`).
- `concepts`: map entries the child receives as context (their summaries and pointers).

The child is a worker with read-only built-ins (`read`, `glob`, `grep`, `shell`; no `write`,
`edit`) and one tool, `report`, which takes:

- `answer`: prose, at most `lead.reportMaxTokens` (default 1500), answering the question in the
  lead's terms, at the level of ideas: what the parts are, what they are for, how they connect,
  what matters for the question. Code or raw material only where a short quote carries the point.
- `concepts`: proposed map entries (name, kind, summary, pointers, confidence).
- `relations`: proposed relations.

The harness merges the proposed entries into the map with `source: <inquiry id>` (an entry the
lead wrote is never overwritten by an inquiry; a conflicting proposal is kept as a `question`
concept naming both), and returns to the lead the answer plus a one-line list of the concepts
added. The full report is kept in `<run>/inquiries/<id>.md`.

The child's system prompt tells it to write for a leader who will not read the material: no
inventory of files, no boilerplate; what the material means for the question.

## 5. Decisions

`decide({ question, options, choice, rationale, concepts? })` records a decision in
`<run>/decisions.md` (numbered, dated, linked to concepts) and adds a relation `decided: <choice>`
from each named concept. Returns `decision D<n> recorded`. Decisions appear in `map_view` under
their concepts and in the human view.

## 6. Work and judging

- `handoff` and `task_create` accept `concepts`: the named map entries (summaries and pointers)
  are put into the child's brief. A lead writes briefs in terms of concepts and outcomes; the
  pointers give the worker where to start.
- A lead judges a step from the harness evidence (diff stat, check output: `HARNESS_SPEC.md` D3)
  and, when it needs to know more, by `inquire` about the result ("does the change keep the
  store's write order?"), never by reading the diff itself.

## 7. The lead's way of working (prompt)

The lead's system prompt teaches a small set of patterns; the tools above are how it applies them. When the goal was given as a file or plan path, the root head carries the input file's text under `# Goal` (capped, with a truncation marker and the path to the full text), so the lead never inquires to read its own goal.

1. **Frame the problem.** Restate the goal as concepts: what must exist or change, what
   constrains it, what is unknown (`question` concepts).
2. **Survey broad, then narrow.** First a `survey` inquiry over the whole material for its main
   parts and ideas; then targeted inquiries only on the concepts the goal touches. Most of the
   material is irrelevant to the goal; ask what matters, not what exists.
3. **Reason at the level of ideas.** Coupling, responsibilities, flows, fit with the goal. A
   lead that wants to see a function body has gone too deep: ask a `glance` or hand it down.
4. **Decide explicitly.** Each fork in the approach is a `decide`.
5. **Decompose and delegate.** Tasks with a spec-grade brief in terms of concepts, outcomes and a
   check command, on the cheapest tier that fits (`HARNESS_SPEC.md`, D1); a large step only for
   open design, which leads in turn.
6. **Judge on evidence.** Accept, rework with notes, or re-plan.

The role is an architect: enterprise level by default (the parts and how they fit the goal),
descending to solution level when a decision needs it, rarely further.

## 8. Config

```
lead: {
  tiers: ["large"],                 // tiers whose frames start as leads; [] = no leads
  inquiryTiers: { glance: "small", survey: "small", study: "medium" },
  reportMaxTokens: 1500,
  mapViewMaxTokens: 4000
}
```

The delegation steer of D11 (b) (`delegation.steer`) defaults to false.

## 9. Metrics

Per frame: `role` (lead | worker). Per run and per lead: inquiries by depth (count, USD), map size
(concepts, relations, kinds), decisions. `metrics.json` carries the same.

## 10. Acceptance

- Lead/worker roles per §2; a lead's request has no built-ins and has the lead tools; workers are
  unchanged.
- Map tools, storage, rendering and merge rules per §3–4; `decide` per §5; `concepts` on handoff
  and task_create per §6.
- `inquire` runs a read-only worker on the tier for its depth and returns answer plus added
  concepts; the report is stored.
- Prompts per §7; config per §8; metrics per §9; `HARNESS_SPEC.md` and `DECISIONS.md` D11 updated.
- Fake-provider tests cover the role split, each map tool, the merge rules, inquiry (tier, tools,
  merge, storage), decide, concepts in briefs, and metrics.
- `npm run typecheck` exits 0, `npm test` passes.

## 11. Validation (controller, live)

1. **Planning probe.** The Spark GUI goal (base commit 2e8388e, goal
   `E:\Dev\harness-runs\rung5b\GOAL.md`), stopped at the root's first handoff. Read: the map,
   the inquiries, the plan and the first brief. Questions: does the lead understand Spark's
   structure well enough to plan the GUI; what did understanding cost (opus vs inquiry USD,
   compared with the 98k chars opus read in the stopped run 20261221-151348).
2. **Full run.** The same mission to done; compare cost, opus share and GUI quality with run
   20261221-120628 ($7.21).
3. **Transfer check.** One goal outside code (a document or data task), to see the same lead
   work without code-specific help.

## 12. Open: when a lead turns to doing

A descent eventually reaches the level where further planning is redundant and the work is
hands-on. That level depends on how abstract the original problem is and how many layers lie
between it and the material, so it is not a depth number. It is not a model tier either: a strong
model is right for hands-on work on a particularly tricky piece (one important algorithm, one
file), though not for scanning large amounts of material. This spec ties the role to the tier as a
first approximation. The open question is a mechanism by which the abstraction level a problem
warrants decides the switch from leading (understanding, deciding, judging) to doing — ideally the
lead's own judgement, coached by tools and instructions, without falling back into doing
everything itself, as frames given only guidelines have done so far (D4, D11). Settle it after the
validation of §11 shows how a lead uses the building blocks.

## 13. Planned: descent as a line of questions (user direction, 2026-12-21)

A lead thinks only far enough ahead to make its next decision. Its frame stands for a loose goal,
and a descent exists to answer the question or solve the problem that unlocks the next step or
informs the next decision on the level above. The stack reads as a line of reasoning, each level a
goal and the facts established so far:

    Improve performance > I want to measure > figure out how to measure in the codebase

When a descent returns, the level above integrates the answer as new facts and restates itself;
the reasoning that led to the descent drops away with the rewind:

    Improve performance > I want to measure > there is no telemetry; we have to build a baseline
    Improve performance > I want to measure > I can measure with X > I will run X to measure Y
    Improve performance > I have measured > analyze the benchmarks

The answer shapes the next step: no telemetry turns "how do we measure" into "plan the telemetry",
whose plan is judged and then built, after which the line is where it would have been had X
existed, at the same context size. Work moves through experiments and partial deliveries that
shape the approach as they land, and success is defined early (what "fast enough" means), so each
level knows when it is done.

Implications for the lead toolset (to be built after the §11 probe):

- Each frame carries a **goal** (a want or a question, in words) and its **facts** (what is now
  established), rendered as the breadcrumb line from the root down; the lead restates its facts
  after every return.
- A handoff states the question and the decision its answer informs; a plan holds the success
  definition and the next step, not a sequence of milestones.
- Whether a descent is the lead's own discarded context or a cheaper delegate is open (see §12).
