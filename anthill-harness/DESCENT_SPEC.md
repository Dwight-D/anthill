# Descent: bets, expectations and restatement

Status: **revised 2026-12-23 to `CONCEPTS.md` (D16), built in ANT-114.** Earlier: agreed with the
user 2026-12-21 and built in ANT-107/108 as a line of questions (history in §7). Split and join
of independent bets are still not built (ANT-109); the trial (rivals) is built in ANT-121. Mapping: `HARNESS_SPEC.md` §6.1b. Replaces `LEAD_SPEC.md` §13 and
gives a first answer to §12.
**The concepts themselves are stated in `CONCEPTS.md`**; this document is their specification and
the record of how they were decided. The prompt text is `FRAME_PROMPT.md` part A.
Sources: the user's direction (2026-12-21, 2026-12-23), the planning probe
(`analysis/2026-12-21-planning-probe.md`), `DECISIONS.md` D4, D11 and D16.

## 1. What this is for

The harness should move a loose, open goal toward a concrete result by judgement at each level:
what is worth doing next, and what a result means once it is back. A level keeps what it wants and
why, sends detailed work down, and gets back what happened, tested against what it expected.
Understanding is built on the way down, used for one bet, and discarded when the answer is in. The
probe showed the opposite: the lead designed the whole solution, cut it into six ordered tasks and
handed the first one down.

The framework is deliberately loose. It fixes how knowledge moves between levels; it does not say
which bets to take, in what order, or when a goal is defined well enough. That is the model's
judgement.

## 2. The frame

A frame holds, all in words:

- **Want.** What this level is trying to get, and why the level above wants it. May be loose.
- **Picture.** What is established and where the whole stands. Short statements (at most
  `lead.maxFacts`); with an optional **bar**: how good the whole is meant to be for now.
- **Readings.** What the want could mean: who it is for, what would count as getting it, which
  kind of answer is wanted, each with the work it would lead to. A reading is a different thing
  the want could be asking for, not a way to do it. Optional, except that the first state of the
  root frame needs at least two; the want then says which reading the frame takes and why.
- **Row.** The bets the frame holds side by side: name, why it might be worth it, standing
  (`untried`, `promising`, `good-enough`, `dead`). Unordered, at most 7, possibly empty (a frame
  that does its work itself). A state replaces the whole row.
- **Assumptions.** What the frame relies on and cannot check itself, each with how it would be
  checked (at most 5).

There is no plan, no task list and no milestone sequence in a frame. The stack renders as one line
from the root down, each level its want and newest picture statements.

## 3. The moves

There is one way down, **descend**, and one way back, **answer**, followed by a **restate**.

**Descend.** A frame takes one bet of its row to a child. It gives the four things the child needs
to serve the want: `bet` (a name on its row; a dead bet is refused), `for` (what it is for),
`expect` (what it expects to come back: a guess, not a test for the child), `changes` (which other
bets the result would lift or kill) and `worth` (how much it is worth; the child comes back when
the bet is settled or about that much is spent). Two choices remain:

- **What the child starts from.** *My context* (`from: "context"`, the default): the child is a
  fork of the parent's context. Or *the line* (`from: "line"`): the line and the bet, nothing else
  of the parent; right for mechanical work or an unbiased review. A context fork is refused when
  the parent's anchor is at the soft threshold; the message names `from: "line"`.
- **Whether the child may change things.** *Read-only* children may build and run but must leave the project as they found it (the harness checks the work tree on answer), and report;
  others may build, run and change. A child says in its answer what it left in the world.
  `tier` picks the model only.

The child's first message carries the bet, what it is for, the parent's expectation, what the
result would change, the worth and the bar. The child never receives the parent's other bets (on
`from: "line"`).

**Trial (ANT-121).** `descend` takes `rivals` (2 or 3 bets of the row, each with its own `expect`)
in place of `bet` and `expect`. The children run one after another in the order given, each
read-only, each forked from the same point of the parent's context (the parent's anchor, which does
not move while it waits), so none sees another's work. Each rival's first message names its own
way and says it is rival i of n; it carries no other rival's bet. The answers come back in one
message under `### Rival <i>: <bet>`, and the parent must restate before it descends again. A
rival that fails does not stop the others. A stopped run resumes with the next rival. The first
descent of a frame that may change things, with no trial held and no `compared`, is refused once
with a question (`compareAsked`); with `compared` (what it was set against, or "nothing, because
...") it passes; later descents are never asked, nor read-only ones. Records: `trials` on the
parent, `descent.trial` on a rival, `descent.compared`; `line.md` entries and the `behaviour:` line
count them.

A descent (not a trial) by a frame whose row holds exactly one bet that is not dead (dead bets do
not count) is refused once (`rowOneAsked`), and only when it is the frame's first descent (`descended` unset: no descent or trial sent yet), with the row-of-one question: this sends the
whole want down; do the work yourself, or lay out what else you could do; descend again if you
still mean it. The second attempt goes through. This check runs before the `compared` question,
which comes on the next call. The `compared` question also asks what is already there that does
something like it. The `behaviour:` line counts row-of-one questions asked and those followed by a
descent.

**Whose the how is.** A descent that may change things (not a trial, not read-only) takes `how`:
`child` (the how is the child's to find) or `settled` (the parent has settled it). Without it the
descent is refused every time: "Say whose the how is: how: child (the child finds how it should
work) or how: settled (you have settled it)." The child's head carries "## The how is yours" or
"## The how is settled" after "What it is for". A `settled` descent from a frame that has held no
trial and has had no read-only child answer is refused once (`settledHowAsked`) with a question
that offers a trial, `how: child`, or `compared` saying why it is plain; the repeat goes through.
Order: row-of-one, settled-how, compared; one refusal per call. `Descent.how`, `line.md` (`How:`)
and the `descent` event carry it; the frame records what followed the question
(`settledHowOutcome`: trial, child, kept) and the `behaviour:` line counts how and the outcomes.

**Answer.** A child returns `happened` (against what was expected; at most `lead.maxAnswerFacts`),
`surprise` (optional: only when something turned out differently from what the parent expected; left out otherwise, and then no `Surprise:` line is shown), `left` (nothing, or the thing that now exists, with something the level
above can look at), `above` (what matters higher than the parent), `pointers`, and `ground`: why it
returns now (`want-met`, `worth-spent`, `want-no-longer-holds`, `nothing-worth-its-cost`). An early
return is a good answer. Detail goes into a report file behind a pointer. The child's context is
discarded with the return. The root answers with a ground too.

**Restate.** After a return the parent restates: the picture with the answer folded in, every bet
on the row looked at again, assumptions revisited. The restated row replaces the stored one. The
harness requires the restatement before the next descent. A restatement that leaves the row as it
was is accepted ("row unchanged").

**Finish.** A frame returns upward on one of the four grounds. Untried bets on its row are no
reason to stay.

## 4. Doing versus descending (LEAD_SPEC §12)

Every frame works this way, whatever its model tier. A frame does the work itself when it fits in
its own context, and descends when the detail would crowd out its view of the whole. Three things
are independent and the harness keeps them so:

- **Which model** a child runs on: chosen for how hard the bet is, and cost (D1).
- **Do or descend.** Every frame has both: the tools to work on the material (reading and the shell always;
  edit and write unless it was opened read-only) and the frame tools.
- **Depth.** Position on the stack, nothing more. A frame on the last level is not offered descend.

A frame that would hand its whole want down unchanged does the work itself.

## 5. What makes it not a waterfall

Structure, since prompt-only guidance has not held (D4, D11):

- A frame has no tool that records a sequence of future steps; the row has no order.
- A child never sees a plan; the expectation is a guess, not a contract.
- A return carries a ground, and a surprise when there was one, not "done": the parent compares it with what it
  expected and has to decide what it means.
- The restatement is required and replaces the row, so every return is a point where the approach
  can change.
- The picture is capped, so a level keeps what steers and compresses the rest.

## 6. What is parked or changes

- **Retired by D16 / ANT-114:** row kinds (`alternatives`, `parts`), `item`, `toward`, open
  questions and facts (now picture). `lead.openQuestions` and `lead.row` stay in the config schema
  only so old run snapshots load; they have no effect.
- **Concept map** (`map_*`, `concepts` on briefs): parked behind `lead.map: false`, not removed.
- **`inquire`** stays in plan mode; read-only descents replace it in questions mode.
- **`task_*`, `plan_write`** are not offered to frames working this way.
- **Judging**: no independent check of a returned answer for now. The parent compares the answer
  with its expectation and asks a read-only bet when in doubt.
- **The switch.** `lead.mode: "questions" | "plan"` (default `questions`); `plan` is the
  behaviour of `LEAD_SPEC.md` §1-7, kept for comparison. The earlier questions model is not kept
  behind a switch. Questions runs started before ANT-114 cannot be resumed (old frame shape);
  metrics, `watch` and `status` still read them.

## 7. Decisions (user, 2026-12-21)

1. **Open questions stay in the frame.** *(Superseded by D16, `DECISIONS.md`, 2026-12-23: frames hold bets, not open questions.)* They set an exploratory tone, and keeping the parent's
   context in play to guide the approach is the point of the stack (otherwise plain subagents
   would do). If frames oversteer on them, hide them (`lead.openQuestions: false`).
2. **No checks on returns for now** (§6).
3. **Success definition is optional** and is a fact like any other (§2).
4. **The concept map is parked** (§6).

5. **One descend move** (revision): the ways look, try and make of the first version are dropped
   in favour of the two choices of §3. Parallel forks are an option on descend, not a new move.
6. **Context of a child**: the line by default *(superseded by D16: the parent's context is the default, the line is the choice)*; the parent's context when the understanding
   cannot be cheaply written down. (The first idea, children always keeping the parent's context,
   does not pay for the handover ceremony when the parent is a small thinking frame.)

7. **Difficulty, depth and do-or-descend are decoupled** (2026-12-22, after perf1:
   `analysis/2026-12-21-perf1-questions-mode.md`). Picking a stronger model for a hard problem is
   right and must not take the tools away (§4).
8. **Split and join is deferred** (2026-12-22). Serial building at one level is acceptable while a
   piece answers one well-scoped question; the fork choice on descend stays available. The trial (ANT-121) is the first built part of
   "several at once": rivals run one after another and come back together.

9. **No separate distillation step** (2026-12-22). A frame's context is not rebuilt or trimmed
   after it restates. The distillation is the answer a child returns and the restatement it
   shapes. Children start from the line, so a parent's own reading does not travel down; revisit
   only if runs show chained forks carrying baggage.

10. **A child defaults to the medium model** (2026-12-22, `models.child`, ANT-112); a frame picks
    the large one for a hard question.
11. **Runs are pointed at work worth doing** (2026-12-22). No repeated reruns of one experiment;
    a rerun to reproduce or target one issue is allowed on occasion (§8).
12. **The row: lateral movement** *(row kinds superseded by D16: one row of bets)* (2026-12-22; `CONCEPTS.md` §2). One idea for both alternatives
    and parts; "row" is a working name; it is a fourth, optional thing a frame holds, at most one
    at a time. The user's example: "make this level look nicer" has alternatives (assets,
    lighting, layout); layout is too big for one step and cannot be cut by going deeper, so the
    frame surveys the level and works through it area by area, checking after each area whether
    the work moves toward the want, and able to drop the approach after the first one.

Tunable, not decided: the cap on facts per frame (`lead.maxFacts`, start at 7; the frame merges
older facts itself when it is over).

## 8. Validation (controller, live)

Each live run is pointed at real work (decision 11): `scenarios/exploratory.md` lists the goals
and what each run showed. Read a run's `line.md` and the `behaviour:` line of the metrics for the
four behaviours of `CONCEPTS.md` §6.1: the frame holds bets (the `Row` of each state), descends
with an expectation (`Expects:`), is surprised or not (`Surprise:`), and restates and returns on a
ground (`Row (changed|unchanged)`, `Ground:`). Record each run under `analysis/` and move what it
teaches into `CONCEPTS.md` §5 and §6.
