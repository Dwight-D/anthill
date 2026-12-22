# Descent as a line of questions

Status: **agreed with the user 2026-12-21; first version built in ANT-107; §3-4 revised the same day
(one descend move with two choices, every frame works this way) and built in ANT-108, except split and
join (ANT-109)** (mapping: `HARNESS_SPEC.md` §6.1b). Replaces `LEAD_SPEC.md` §13 and gives a
first answer to §12.
**The concepts themselves are stated in `CONCEPTS.md`**; this document is their specification and
the record of how they were decided.
Sources: the user's direction (2026-12-21), the planning probe
(`analysis/2026-12-21-planning-probe.md`), `DECISIONS.md` D4 and D11.

## 1. What this is for

The harness should move a loose, open goal toward a concrete result by small steps, each one
answering the question that unlocks the next. Understanding is built on the way down, used to
answer one question, and discarded when the answer is in. The probe showed the opposite: the lead
designed the whole solution, cut it into six ordered tasks and handed the first one down.

The framework is deliberately loose. It fixes how knowledge moves between levels; it does not say
which questions to ask, in what order, or when a goal is defined well enough. That is the model's
judgement.

## 2. The frame

A frame holds three things, all in words:

- **Want.** What this level is trying to get or find out. May be loose ("improve performance").
- **Facts.** What is established so far and matters to the want. Short statements. A definition of
  success, a measured baseline, a constraint, a delivered increment ("a plain GUI serves the node
  view; commit abc123") are all facts; none of them is mandatory and none has to come first.
- **Open questions.** What the frame does not yet know and thinks it may need to. Unordered, not a
  commitment: each restatement may drop, reword or add questions.

There is no plan, no task list and no milestone sequence in a frame.

The stack renders as one line from the root down, each level its want and newest facts:

    Improve performance > I want to measure > there is no telemetry; we have to build a baseline

## 3. The moves

There is one way down, **descend**, and one way back, **return**, followed by a **restate**.

**Descend.** A frame picks one open question and opens a child for it. It says the question and
what the answer will be used for (the decision or step it unlocks), and makes two choices:

- **What the child starts from.** *The line* (default): the breadcrumb line and the question,
  nothing else of the parent. Right when the parent's understanding fits in its few facts, which
  is the normal state of a frame that has been thinking. Or *my context*: the child is a fork of
  the parent's context. Right when the parent has been reading or doing and its understanding
  cannot be written into a brief without cost and loss.
- **Whether the child may change things.** *Read-only* children look at the material and report;
  they are cheap and safe. Others may build, run and change. A child says in its answer what it
  left in the world: nothing, or an increment that stays. An experiment is a descent whose answer
  says nothing was kept; building is a way of answering ("what is the smallest GUI that proves
  this works?" is answered by building it). Neither is a separate kind of move.

The child never receives the parent's other open questions.

**Several at once (split and join).** A frame may open several children in one move. This is for
the point where a frame knows enough that the remaining work is separable pieces needing the same
understanding: typically several children from *my context*, each building one piece. The frame's
facts hold the pieces as a short checklist ("building five parts of a benchmark suite; three are
back; run it when all are in"); it restates once, when all have returned. What the pieces share
(a generator, a skeleton) is built before the split. Children that may change things each work in
their own copy of the material (for code, a git worktree) and the join brings the copies
together; read-only children share the material. The split is local and short-lived: it exists
only at the level where the understanding exists and is gone after the join.

**Return.** A child returns an **answer**: a few facts, anything that changes the picture above
("there is no telemetry"), and pointers to what it left in the world (commits, files, a report).
An answer is small (`lead.maxAnswerFacts`, start at 5, each a sentence or two); detail goes into a
report file behind a pointer. The child's context, including everything it learned to get there,
is discarded with the rewind.

**Restate.** After a return the parent rewrites its own frame: facts updated with the answer, open
questions revised, and it says what it now wants to do. The harness requires the restatement
before the next descent. The question just answered, and the thinking that led to it, are gone.

**Finish.** A frame returns upward when it can answer the question it was opened for. The root
finishes when no open question still matters to its want.

## 4. Doing versus descending (LEAD_SPEC §12)

Every frame works this way, whatever its model tier: a child opened to build something holds a
want, facts and open questions like its parent, and can descend or split in turn. A frame answers
its question itself when it can do so within its own context, descends with a narrower question
when it does not know enough, and splits when it knows enough and the work is large and
separable.

Three things are independent and the harness keeps them so:

- **Which model** a child runs on. Chosen for how hard the question is (and cost, D1). It changes
  nothing else about the frame.
- **Do or descend.** Every frame has both: the tools to work on the material (reading always;
  changing unless it was opened read-only) and the frame tools. No tier is a frame without hands.
- **Depth.** Position on the stack, nothing more. Each frame is told its depth and how many levels
  remain. A frame on the last level is not offered descend and answers its question itself.

A descent carries a narrower question than the one the frame holds. A frame that would hand its
whole question to a child does the work itself instead.

## 5. What makes it not a waterfall

Structure, since prompt-only guidance has not held (D4, D11):

- A frame has no tool that records a sequence of future steps.
- A child never sees a plan, only the line and its question.
- A return is facts, not "done": the parent has to decide what they mean.
- The restatement is required, so every return is a point where the approach can change.
- Facts per frame are capped (number to be tuned), so a level keeps what steers and compresses
  the rest.

Wandering is allowed and wanted: keeping several open questions alive is how a frame goes broad
instead of stopping at the first acceptable answer.

## 6. What is parked or changes

- **Concept map** (`map_*`, `concepts` on briefs): parked behind `lead.map: false`, not removed.
  It was a way to give the lead abstractions instead of code; question and answer does that job.
  Revisit as a persistence aid if a later run shows a need.
- **`inquire`** stays in plan mode; read-only descents replace it in questions mode.
- **`task_*`, `plan_write`** are not offered to frames working this way. The task board as a
  human-facing record of increments (phase 2) is a separate question.
- **Judging**: no independent check of a returned answer for now. The parent takes the returned
  facts and asks a read-only question when in doubt. Evidence checks come back later, for correctness
  and reliability, once runs show the approach works.
- **The switch.** `lead.mode: "questions" | "plan"` (default `questions`); `plan` is the
  behaviour of `LEAD_SPEC.md` §1–7, kept for comparison (`DECISIONS.md`).

## 7. Decisions (user, 2026-12-21)

1. **Open questions stay in the frame.** They set an exploratory tone, and keeping the parent's
   context in play to guide the approach is the point of the stack (otherwise plain subagents
   would do). If frames oversteer on them, hide them (`lead.openQuestions: false`).
2. **No checks on returns for now** (§6).
3. **Success definition is optional** and is a fact like any other (§2).
4. **The concept map is parked** (§6).

5. **One descend move** (revision): the ways look, try and make of the first version are dropped
   in favour of the two choices of §3. Parallel forks are an option on descend, not a new move.
6. **Context of a child**: the line by default; the parent's context when the understanding
   cannot be cheaply written down. (The first idea, children always keeping the parent's context,
   does not pay for the handover ceremony when the parent is a small thinking frame.)

7. **Difficulty, depth and do-or-descend are decoupled** (2026-12-22, after perf1:
   `analysis/2026-12-21-perf1-questions-mode.md`). Picking a stronger model for a hard problem is
   right and must not take the tools away (§4).
8. **Split and join is deferred** (2026-12-22). Serial building at one level is acceptable while a
   piece answers one well-scoped question; the fork choice on descend stays available.

9. **No separate distillation step** (2026-12-22). A frame's context is not rebuilt or trimmed
   after it restates. The distillation is the answer a child returns and the restatement it
   shapes. Children start from the line, so a parent's own reading does not travel down; revisit
   only if runs show chained forks carrying baggage.

10. **A child defaults to the medium model** (2026-12-22, `models.child`, ANT-112); a frame picks
    the large one for a hard question.
11. **Runs are pointed at work worth doing** (2026-12-22). No repeated reruns of one experiment;
    a rerun to reproduce or target one issue is allowed on occasion (§8).
12. **The row: lateral movement** (2026-12-22; `CONCEPTS.md` §2). One idea for both alternatives
    and parts; "row" is a working name; it is a fourth, optional thing a frame holds, at most one
    at a time. The user's example: "make this level look nicer" has alternatives (assets,
    lighting, layout); layout is too big for one step and cannot be cut by going deeper, so the
    frame surveys the level and works through it area by area, checking after each area whether
    the work moves toward the want, and able to drop the approach after the first one.

Tunable, not decided: the cap on facts per frame (`lead.maxFacts`, start at 7; the frame merges
older facts itself when it is over).

## 8. Validation (controller, live)

Each live run is pointed at real work (decision 11): `scenarios/exploratory.md` lists the goals
and what each run showed. Read a run's `line.md` and metrics for: what the root holds, how far
ahead it committed, whether each descent asked something the asker could not have answered,
what was kept after each return, and whether an answer changed the next step. Record each run
under `analysis/` and move what it teaches into `CONCEPTS.md` §5 and §6.
