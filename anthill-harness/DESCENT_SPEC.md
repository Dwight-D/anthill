# Descent as a line of questions (draft for review)

Status: **draft, not built.** Replaces `LEAD_SPEC.md` §13 and answers part of §12 once agreed.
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

**Descend.** A frame picks one open question and opens a child for it. The child receives the
breadcrumb line, the question, and what the answer will be used for (the decision or step it
unlocks). It does not receive the parent's other open questions.

A question can be answered three ways; the frame names which it expects, the child may say another
fits better:

- **look**: read the material and report;
- **try**: a throwaway experiment whose product is discarded, only what it showed is kept;
- **make**: produce a real increment (a change, a document, a model) and report what now exists
  and what making it revealed.

Making is a way of answering, not a separate mode: "what is the smallest GUI that proves this
works?" is answered by building it.

**Return.** A child returns an **answer**: a few facts, anything that changes the picture above
("there is no telemetry"), and pointers to what it left in the world (commits, files, a report).
Its context, including everything it learned to get there, is discarded with the rewind. Detail
stays reachable through the pointers, never in the parent's context.

**Restate.** After a return the parent rewrites its own frame: facts updated with the answer, open
questions revised, and it says what it now wants to do. The harness requires the restatement
before the next descent. The question just answered, and the thinking that led to it, are gone.

**Finish.** A frame returns upward when it can answer the question it was opened for. The root
finishes when no open question still matters to its want.

## 4. Doing versus descending (LEAD_SPEC §12)

One rule in place of roles tied to tiers: a frame answers its question itself when it can do so
within its own context, and descends with a narrower question when it cannot. Which model tier a
child runs on stays a cost decision (D1), separate from this.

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
- **`inquire`** stays and becomes the *look* descent.
- **`task_*`, `plan_write`** are not offered to frames working this way. The task board as a
  human-facing record of increments (phase 2) is a separate question.
- **Judging** (`judge_step`) becomes part of restating: does the answer answer the question?

## 7. Open points for the user

1. Open questions in the frame: keep (as specified in §2) or leave them out and let the frame
   hold only want and facts?
2. Cap on facts per frame, and whether older facts may be merged by the frame itself.
3. Whether a *make* descent's result needs an independent check before the parent accepts its
   facts (today's judge evidence), or the parent asks a *look* question when in doubt.
4. Validation: one probe on the Spark GUI goal comparing the first ten minutes with the planning
   probe (what the root holds, how many steps it committed to in advance).
