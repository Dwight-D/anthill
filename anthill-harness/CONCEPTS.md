# The concepts

Status: current as of 2026-12-22. This is the one place that states the ideas the harness gives its
agents. The work on this harness is mainly the refinement of these ideas; code and prompt wording
follow from them. A change of concept is made here first, then in the prompt
(`src/core/engine/prompts.ts`, `questionsSystem`), which should use the same words and no others.
How each idea was arrived at: `DESCENT_SPEC.md` §7 and `DECISIONS.md`. How it is built:
`HARNESS_SPEC.md` §6.1b.

## 1. What the harness is for

To move a loose goal toward a concrete result by small steps, each one answering the question
that unlocks the next. Understanding is built on the way down, used to answer one question, and
thrown away when the answer is in.

It must work for any material: code, a 3D model, a communication plan, a brand strategy. No
concept below may depend on the material being code.

The framework is loose on purpose. It fixes how knowledge moves between levels. It does not say
which questions to ask, in what order, or when a goal is clear enough; that is the model's
judgement. An agent is on the right track when it weighs different approaches, makes small
experiments that answer specific questions, lets each answer pick the next step, and keeps making
progress.

## 2. The ideas

There are seven. An agent should be able to hold all of them at once.

**The line.** The stack, read from the top: each level's want and its newest facts. It is all a
level sees of the levels above it.

    Improve performance > I want to measure: there is no telemetry; we have to build a baseline

**The frame.** What one level holds, in words:

- *Want*: what this level is trying to get or find out. It may be loose.
- *Facts*: what is established and matters to the want. A definition of success, a measurement, a
  constraint, a thing that now exists are all facts. None is required and none has to come first.
  A frame keeps few (seven) and merges older ones.
- *Open questions*: what the frame does not know yet and thinks it may need. Unordered and not a
  commitment. They are how a frame stays broad instead of stopping at the first acceptable answer.

A frame holds no plan: no sequence of different steps fixed ahead of time. It may hold a row.

**The question.** One thing a frame does not know, together with what the answer will be used
for: the decision or step it unlocks. A question is narrower than the want of the frame that asks
it.

**Descend.** Opening a level below for one question. The frame makes three independent choices:

- what the child starts from: *the line* (the default), or *my context* when the frame's
  understanding cannot be written down cheaply;
- whether the child may change things, or only read;
- which model it runs on: a stronger one for a harder question. This changes nothing else.

**The answer.** What comes back: a few facts (five at most), anything that changes the picture
above, what was left in the world (nothing, or the thing that now exists), and pointers to the
detail. Everything else the child learned is discarded. The answer is the distillation; there is
no other.

**Restate.** After an answer the frame rewrites itself: facts with the answer folded in, open
questions revised, and what it now wants to do. This is the point where the approach can change,
and it is required before the next descent.

**The row.** (Working name.) Things of the same depth laid side by side at one level. Moving down
is for what a frame does not know; moving sideways is for what is too many or too big. A row is
one of two kinds:

- *Alternatives*: different ways to get the want, or different readings of it. The frame takes
  one, judges what came back, and may switch to another.
- *Parts*: pieces of one way, of the same kind and mostly independent (the areas of a level, the
  screens of an app). The frame works through them in turn.

The frame that laid out the row owns it, and holds at most one. A row comes from a look at the
material, not from assumption. Each item is done by a child and returns an answer that says how
far it moved the frame's want, with something the frame can look at. After each return the frame
restates and decides: go on, change the rest of the row, or drop the row and take another way.
The first part is in effect a trial of the way.

A row is not a plan. A plan schedules different steps (design, build, test) and so fixes the
thinking ahead of time. A row of parts repeats one step over pieces of the material: it cuts
size, not thinking, and it is re-examined after every part.

## 3. Do, descend or move sideways

Every level can do all three. A frame answers its question itself when it can within its own
context. It descends when it does not know enough. It lays out a row when it knows what to do and
the work is too big for one go, or when there is more than one way and it has not weighed them.
If it would hand its whole question down, it does the work itself.

Before a frame settles on a way, it asks about the shape of the problem: what the want could
mean, and what different ways there are to get it. A want that allows more than one reading or
way gets a row of alternatives before anything is designed.

Three things are independent: how hard a question is (the model), how deep a level sits (its
position, nothing more), and whether a level does or descends (its judgement, each time). The
last level cannot descend and does the work.

Building is a way of answering. "What is the smallest thing that proves this works?" is answered
by building it. An experiment is a descent whose answer says nothing was kept.

## 4. What is absent, on purpose

- A plan, task list or milestone order anywhere in a frame.
- A contract for a descent (approach, success check, what happens after) and a verdict on a
  return. The parent takes the answer as facts and asks again when in doubt. Checks on answers may
  return later for reliability.
- A required definition of success. When one exists it is a fact.
- A step that rebuilds or trims a frame's context. Children start from the line, so what a level
  read does not travel down.
- Kinds of descent (look, try, make) and kinds of frame (lead, worker). There is one of each.

## 5. What the runs have shown

Each line is a finding with its record under `analysis/`.

- Prompt guidance alone does not stop a waterfall; removing the tools that record a sequence does
  (`2026-12-21-planning-probe.md`).
- The frame works at the top: want, facts, open questions and no plan; an answer corrected a
  wrong fact above it (`2026-12-22-perf2-revised-mode.md`).
- Tying the model to whether a level has tools ends a run in a chain of levels that can only pass
  the job down (`2026-12-21-perf1-questions-mode.md`).
- A level with tools did not fill itself with reading before descending (perf2; one run).
- On a goal whose unknowns run out after one answer, the line is flat and costs more than one
  agent working straight through: about $5 and an hour against $2 and a quarter of an hour, for a
  similar change. The harness runs measured more widely and left a repeatable benchmark; the plain
  run followed the project's own rules better (`2026-12-22-naive-opus-baseline.md`).

## 6. Open, in order of importance

1. **Does the row do its work?** Added 2026-12-22, not yet run. It is meant to answer three
   things seen in runs: a frame that knows what to do handing down one huge piece of work; work
   orders dressed as questions (a work order is legitimate as a part of a row; asking stays for
   what is unknown); and a frame committing to the first reading and way it thought of
   (`analysis/2026-12-22-factory-accept1.md`). To watch: whether frames lay out alternatives
   before designing, whether parts are small enough to judge, and whether a frame ever changes or
   drops a row after looking at a part.
2. **A better word than "row".**
3. **Levels below the root.** Children state their frame once and then work in one long context.
   They have not restated or descended. Unknown whether that is right for narrow questions or the
   concepts not reaching them.
4. **Several items of a row at once** (split and join, `DESCENT_SPEC.md` §3). Deferred: a later
   optimisation of a row whose parts are independent, not an idea of its own.
5. **Starting from my context.** Used once. As built, the child forks the frame before its own
   reading, which is not what the idea says (ANT-110). The risk to watch is chained forks
   carrying baggage down a deep tree.
6. **The material's own rules.** A project's standing instructions (for code, its CLAUDE.md)
   should reach every level. Not verified that they do.

## 7. Words no longer used

| Old word | Now |
|---|---|
| Lead, worker (by model tier) | A frame; the model is a separate choice |
| Look, try, make | Descend, read-only or not; the answer says what was left |
| Inquiry | A read-only descent |
| Pin, checkpoint contract, verdict (`VISION.md` §2) | Frame, question with its use, answer and restatement |
| Concept map | Parked (`lead.map`) |
| Plan mode | The earlier behaviour, kept behind `lead.mode: "plan"` for comparison |
