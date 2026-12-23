# Anthill harness: vision

Date: 2026-12-23. This document says why the harness exists and why it has the shape it has, in
the user's framing of 2026-12-23. The ideas an agent is given are in `CONCEPTS.md`; how it is
built is in `HARNESS_SPEC.md`. The first version of this document (2026-12-21: pins, breadcrumbs,
the checkpoint contract, verdicts, a landing-page example) described an earlier model and is in
the git history.

## 1. The aim

Longer work, with a broader scope, under less supervision. A person sets a high-level goal with
many parts feeding into it, looks in now and then, and gets work that held its direction.

The aim is not to replace what one session already does well. It is autonomy and better output
at a level of ambition where one session stops coping. Small trials come first only to show the
method is viable before days are spent on a large one.

## 2. What goes wrong without it

A plain session keeps what is recent. Its context either rots as it fills, or shifts at each
compaction in a way nobody chose. What the agent worked on last survives. Why it was doing it,
and how it got there, fade. A high-level goal turns into the details of some small step on the
way.

Such a session also almost never changes direction. It steers further and further along the path
it is on, unless a person turns up to steer it, or a set of workflow rules is bolted on to force
a turn.

## 3. The kind of work it is for

Take making a game. It needs art direction, assets, game mechanics, level design. None of these
is done once and finished. Each is brought to some baseline, then the others are, then each is
raised again, and after that the work goes wherever it is most needed: from grey boxes and
concept demos to a prototype, to a vertical slice, to experiments with the systems, a loop that
adds polish a little at a time.

Other product work has the same shape. A task list worked off in order does not fit it, because
what is worth doing next depends on how the last thing turned out.

## 4. What is wanted from the agent

An agent that starts from the goal and works down through sub-goals, hypotheses and experiments
to details and small steps. At every point it reasons about what the most valuable improvement
is right now, does that, and then judges again. It does not lock onto one path or a list.

It knows what it is doing and why. It asks whether the work is producing value, and whether
something else would be worth more for the moment.

What to build is not assumed at the top. It is derived from the goal and the reasons by small
experiments and research, and it gets more concrete the closer the work comes to actual steps.

## 5. Why a stack

The top-level reasoning has to last: the goals, the why, and to a lesser degree the what. The
work needed to answer the questions, run the experiments and build the steps can be thrown away
once it has given its result.

So the context is a stack in which the start stays and the end drops off, the reverse of a
conversation. The framing remains; the detail under it is removed when it has served. This is
meant to keep the agent on what matters.

Each direction of work is an entry beside the others at one level: the row. The entries are
different ways of giving value toward the same goal at that level of abstraction. The agent goes
down into them one at a time (or several at once; that changes nothing in the idea).

## 6. What a descent is

A descent is a way to make progress on the parent's goal or question without loading the parent
with detail. It is thinking handed to a parallel self.

Every descent from one level starts from the same shared understanding and takes it in its own
direction. So the reasons for the work travel down with it, which a written brief to a separate
agent never fully manages. Only the output comes back.

The parent then judges again what the output means for the whole idea and approach. A return can
kill other entries on the row, show the parent's own goal to be wrong and send that up a level,
call for further probes, encourage a way to move toward building and refinement, or let the
frame go sideways to the next entry of a sequence it had bet on.

This is the cornerstone. Understanding moves up to the point in the tree where it matters, the
approach is adjusted from there, only the lower parts that still matter are kept, and the agent
goes down again from the new understanding. The tree is short-lived and pruned often.

Whether a child keeps the parent's context or starts without it is a matter of tuning. Keeping
it is the natural fit and the starting point. It should stop paying past some size of context,
and for work that gains nothing from the background: mechanical tasks, unbiased reviews.

## 7. Method, not only structure

The structure does not produce this way of thinking by itself. Runs so far showed agents using
the stack to carry out an ordinary one-shot build with extra steps. So the harness gives its
agents explicit instructions for how to approach a problem (`CONCEPTS.md` §2 and §3): say what
you expect before you send work down, report against it, restate and choose again after every
return, name what you cannot judge.

The method stays loose where it can. It fixes the moments at which an agent must stop and judge.
It does not sort work into kinds or prescribe techniques, so that a model can do what it is
naturally good at.

## 8. Where this stands

- Shown: the handling of context works. Levels stay bounded and a run holds its goal.
- Not shown: better results than a plain session. The last comparison found none, at a higher
  cost (`analysis/2026-12-23-portal-see1-vs-naive.md`).
- Not yet efficient: tokens per result. Expected to yield to refinement, after the method.
- Built (ANT-114, ANT-115): the concepts of 2026-12-23 are in the prompt and the tools.
- Seen once, on an easy goal: the method at the top level. The agent looked first, laid out bets,
  said what it expected, reported surprises and rewrote its row
  (`analysis/2026-12-23-bets-probe1.md`).
- Seen once, on an ambiguous goal run to its end: a change of course on evidence. A child came
  back early because its goal no longer held and the top level took another way; a finding three
  levels down reshaped the top row (`analysis/2026-12-23-team1.md`).
- Not seen: weighing different readings of a goal before choosing a way. Agents look first now,
  but stay inside their first reading (`analysis/2026-12-23-bh-missions1.md`).
- Not known: whether the results are better than a plain session's.

## 9. What holds from the mechanism

- A stack of bounded levels, each with one purpose and a hard cap on context.
- A level resumes from its own frame when a level below returns; the work below is gone from
  context.
- Detail lives in files and is pointed to, never carried.
- It is not tied to code: the same ideas must serve a 3D model, a communication plan, a brand
  strategy.
