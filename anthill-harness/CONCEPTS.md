# The concepts

Status: rewritten 2026-12-23 from the user's restatement of the idea; it replaces the 2026-12-22
version ("a line of questions"). This is the one place that states the ideas the harness gives its
agents. The prompt (`src/core/engine/prompts.ts`, `questionsSystem`; agreed text in
`FRAME_PROMPT.md`) and the tools carry these ideas since ANT-114. `VISION.md` says why the harness
has this shape. A change of concept is made here first, then in the prompt, which should use the
same words and no others. What changed and why: `DECISIONS.md` D16.

## 1. What the harness is for

To carry a broad, ambitious goal a long way with little supervision, by always making the move
that is worth most right now, and judging again after every move.

A goal of this kind has many parts that feed one whole. A game needs art direction, assets,
mechanics, levels. None of them is done once. The whole rises in passes: a rough version of
everything first, then whichever part holds the whole back, again and again. What to work on next
is never read off a list. It is decided each time from where the whole stands.

A plain conversation keeps what is recent and loses what is old. Here it is the reverse. The goal
and the reasons stay at the top. The detail of the work drops off at the bottom when the work is
done. A level never fills up with the detail of what it asked for; it gets the result and thinks
again.

It must work for any material: code, a 3D model, a communication plan, a brand strategy. No
concept below may depend on the material being code.

The framework is firm about the rhythm and loose about everything else. It fixes three moments:
what a level says when it sends work down, what comes back, and what the level does with it. It
does not say what kinds of work there are, which to pick, or how to do them; that is the model's
judgement.

## 2. The ideas

There are eight. An agent should be able to hold all of them at once.

**The stack.** The levels from the goal down to the work in hand. Each level exists to serve the
one above it.

    Make the game look nicer > improve the art direction > critique the current art direction

Written out as one line, each level's want and its newest picture, it is called *the line*.

**The frame.** What one level holds, in words:

- *Want*: what this level is trying to get, and why the level above wants it. It may be loose.
- *Picture*: what is established, and where the whole stands now. A measurement, a constraint, a
  thing that now exists, "the levels are rough and the mechanics are ahead of them" are all part
  of the picture. So is *the bar*: how good the whole is meant to be for now (a rough trial, a
  working prototype, ready for others). Kept short; older parts are merged.
- *Readings*: what the want could mean, when it allows more than one meaning: each reading with
  what it would lead to. The want says which one the frame takes and why. The top frame always
  writes them down, before it lays out a row.
- *Row*: the bets it holds (below).
- *Assumptions*: what it relies on and cannot check itself (below).

A frame holds no plan: no sequence fixed ahead of time.

**The bet.** One thing the frame could do next toward its want: a way to try, a part to raise, a
thing to find out, a thing to build. Each bet says what it is, why it might be worth it, and
where it stands (untried, tried and promising, good enough for now, dead). Bets are not sorted
into kinds. Some compete, so one winning removes the others. Some add up, so each is needed.
Which is which shows when results come back. Repairing what is wrong is one sort of bet and adding
what is missing is another; a row of repairs only is too narrow. The bets a frame holds lie side by side in its
*row*. A row has no order and is not a queue. It comes from a look at the material, not from
assumption, and it is written again at every restatement.

What is already there is always one of the ways. Before a bet to make something new, the frame
looks for what exists that does the same or nearly, under another name or made for another
purpose, and searches by what the thing does, not by the name it would give it. Extending or
broadening what is there is weighed against building new; a second thing beside the first is the
costlier choice more often than it looks. This holds for any material: a mechanic in a game, a
section of a document, a message in a campaign.

**Descend.** Taking one bet down to a level below. The frame says four things:

- the bet, and what it is for: what is wrong or missing, who it is for, the direction chosen and
  the limits that hold. This is the problem, not the design of the answer;
- what it expects to come back: its own idea of the answer, as a guess;
- what the result would change: which other bets it would lift or kill;
- how much it is worth: come back when it is settled or when that much effort is spent,
  whichever is first.

A descent takes one bet among several. A frame whose row holds a single bet has nothing to judge
between: sending that bet down sends its whole want down, and the level adds cost and no
judgement. Such a frame does the work itself, or lays out what else it could do. The harness asks
once when a frame's first descent is from a row of one; a frame that has judged an answer and
has one bet left is not passing its want down.

The expectation is the frame's own guess. It does not bind the child and is not a test the child
passes or fails. It exists so that the frame can be surprised. A child may beat it: a better answer
to the want is worth more than a faithful copy of the guess. A descent that writes the answer's
design into what the bet is for leaves the child nothing to find out; it can only build what it
was handed, and the frame loses what the child would have found.

The frame also chooses what the child starts from: *my context* (the default), so that the child
works from the same understanding and the same reasons; or *the line* only, when shared
background would not help or would bias (mechanical work, an unbiased review). And it chooses
whether the child may change things or only look and run (read-only: it may build and run but leaves the project as it found it), and which model it runs on.

**The trial.** (Agreed 2026-12-23; built in ANT-121.) When a choice will shape much of what follows,
and which way is better can only be told by seeing it, the frame does not choose by reasoning. It
takes two or three ways that differ in kind down at once, each as a small version with nothing
kept, and the answers come back together. The frame puts them side by side and picks one, mixes
them, or drops them all. Three conditions, none tied to a kind of material: the choice carries
later work; quality shows only in the thing (a layout, a game loop, an art style, a tone of
voice, broad against deep); a small version is cheap next to the full one. How a small version is
made is the child's craft. A trial is rare; it is for the choices that carry the rest.

Each child of a trial starts from the same understanding and commits to one way. That is how the
stack gets difference where one context would settle on its first idea.

**The answer.** What comes back:

- what happened, set against what was expected; and the surprise, when there was one;
- what was left in the world (nothing, or the thing that now exists), with something the parent
  can look at;
- anything that matters above the parent: a finding that changes a want higher up;
- pointers to the detail.

Everything else the child learned is discarded. A child may come back early: the want no longer
holds, there is a cheaper way, the bet rests on something that cannot be checked from here. That
is a full answer and a good one. Finishing work that no longer makes sense is the failure.

**Restate.** After every answer the frame writes itself again: the picture with the answer folded
in, every bet on the row looked at again, the assumptions. Where it can, it looks at the thing
itself and not at the report of it. Then it asks what is worth most now, and makes one move:

- drop bets the answer has killed;
- hand its own want back up, when the answer shows the want no longer holds;
- descend again to find out more;
- commit to a bet and move it toward building and refinement;
- move sideways to another bet on the row;
- return, because the want is met well enough for what the level above will use it for, or the
  worth of the bet is spent, or nothing left on the row is worth its cost. Untried bets are no
  reason to stay; the answer names the ones worth knowing about.

A broad goal at the top is held to a higher standard. It is not met while the bets the frame
rates most valuable are untried and within its power; those are taken, not handed back. A goal
with no natural end is done when another pass would change little, not when the easy fixes are.

The restatement replaces what the frame held before; the earlier row no longer stands. This is
required before the next descent, also when nothing changed.

**The assumption.** Something the frame relies on and cannot judge by itself: that the mechanics
are fun, that users want this. Before a thing counts as one, the frame looks for a way to see its
own work (run it, capture it, look at the picture); much that seems to need a person can be
judged once it can be seen. When a check waits on the world, the time one look takes is part of
choosing the check (added after bh-melee1, where a run spent 30 hours mostly waiting on real-time
fights; a prose line, no forcing step, to be watched). Matters of taste are the frame's to decide unless the goal says
otherwise. What remains is named, with how it would be checked (a person, a playtest, a later
measurement). A question of this kind is never handed back empty: the frame makes the thing in a
form a person can react to (a small version, two or three variants side by side). An assumption
about what the want means is checked before anything is built on it, by the cheapest means (the
material itself, a small trial of each reading, a question to the person), and never left for
the final report. Otherwise a frame may go on with an assumption open, by a rule of thumb ("the
mechanics fit together on paper"). It does not build far past one that much of its row rests on,
and works meanwhile on what it can judge itself: correctness, performance, how a thing looks.

## 3. The rhythm

Every level works the same way: look at where the whole stands, judge what is worth most, make
one move, look again.

A frame does the work itself when it fits in its own context. It descends when the detail of the
work would crowd out the frame's own view: the reading, the trials, the building. If it would
hand its whole want down unchanged, it does the work itself.

Where something that matters is unknown, bets buy understanding. Before a frame settles on a way,
it asks about the shape of the problem: what the want could mean, and what different ways there
are to get it. What to build is derived from the goal and the reasons by small experiments and
research, not assumed. This is not a matter of depth. A frame handed one part of a whole still has
to find out what that part should be; it is not a builder because it is low in the stack. A frame
that was finding out starts building when it knows enough, and goes back to finding out when a
result surprises it.

A want has three layers, and they are settled separately.

- *What is wanted*: the goal and the problem. Who it is for, what is wrong or missing.
- *How it should work*: the design, seen from outside. What the thing does for the person using
  it, how it looks and behaves, how the need is met.
- *How it is built*: the means. Parts, names, mechanisms.

A layer is settled when it was chosen on evidence: it was seen, tried, compared, or is plain. A
sentence written about it does not settle it. The frame that can judge a layer settles it, inline
when it is plain, by descents that find out or by a trial when it is not. These are layers of one
question, not phases every piece of work must pass through: a small thing has all three settled
in one frame in one breath.

A descent says which layers it hands down settled and which are the child's. Handed the what
alone, the child owns the how: it looks, tries and compares before it builds. Handed the what and
a how that was really settled, the child builds; that is cheaper work, fit for a smaller model or
a start from the line alone, and the child comes back if the how does not hold. How it is built
is the builder's and is rarely handed down at all. The failure this guards against is a how that
nobody settled, handed down as if it were.

What the frame expects back is stated one layer above what the child owns: as what the result
will do and be like, loosely, not as its parts.

A choice settles only what it was about. A look that has been chosen does not settle a layout, and
a layout does not settle how a thing is used. A direction handed down is a direction, not a
blueprint.

Building is a way of finding out. "What is the smallest thing that proves this works?" is
answered by building it.

Work over a row of parts takes one of two shapes, and the frame chooses and may change its mind.

- *One pass.* Each part is taken to the finished standard once. It fits when the parts are
  mostly independent, what is wanted is known, and one part can be judged without the others.
  The first part is a trial of the way. Each part is judged against the finished standard. One
  pass says how the frame moves across its parts. It does not settle the design of a part: the
  frame that takes a part chooses its own shape for it.
- *A rising bar.* Every part is brought to the same low bar, the whole is judged, and the bar is
  raised: a rough trial, then a prototype, then something others can use. It fits when the parts
  only show their worth together, when what is wanted is still uncertain, or when much rests on
  an assumption. A descent is worth only what the current bar needs; work beyond the bar is
  waste, since the next look at the whole may throw the part away. The judgement is made on the
  whole, at each raise: go up, stay and fix what holds it back, or drop the way.

The rungs are not written on the row; that would be a plan. The row holds the parts, the picture
holds the bar, and the next bar is chosen from what this pass showed. The shapes mix: a whole
that is raised in passes can hold a part that is done in one.

Learning travels up. What a level learns reshapes the level above, which reshapes its row, and
only those lower parts that still matter are kept. Then the frame descends again from the new
understanding.

Three things are independent: how hard a bet is (the model), how deep a level sits (its position,
nothing more), and whether a level does or descends (its judgement, each time). The last level
cannot descend and does the work.

## 4. What is absent, on purpose

- A plan, task list or milestone order anywhere in a frame.
- Kinds: of bet (question, part, alternative, task), of descent (look, try, make), of frame
  (lead, worker). There is one of each.
- A contract that binds a child and a pass-or-fail verdict on a return. The expectation is the
  parent's guess, and the return is judged by what it does to the picture.
- A required definition of success. When one exists it is part of the picture.

## 5. What the runs have shown

Each line is a finding with its record under `analysis/`. All runs but the last were made under
earlier versions of the concepts.

- Prompt guidance alone does not stop a waterfall; removing the tools that record a sequence does
  (`2026-12-21-planning-probe.md`).
- The frame works at the top: want, facts, open questions and no plan; an answer corrected a
  wrong fact above it (`2026-12-22-perf2-revised-mode.md`).
- Tying the model to whether a level has tools ends a run in a chain of levels that can only pass
  the job down (`2026-12-21-perf1-questions-mode.md`).
- A level with tools did not fill itself with reading before descending (perf2; one run).
- On a goal whose unknowns run out after one answer, the line is flat and costs more than one
  agent working straight through (`2026-12-22-naive-opus-baseline.md`).
- A frame committed to the first reading and way it thought of, and every later question was
  technical (`2026-12-22-factory-accept1.md`).
- On a broad goal the harness gave no better result than a plain run and spent more
  (`2026-12-23-portal-see1-vs-naive.md`). The user's reading: the context handling works; the
  different way of thinking did not appear from the structure alone.

- Under these concepts, on an easy goal, the rhythm appeared at the root: bets laid out after a
  look, every descent with an expectation, every answer with a surprise, a bar that moved, both
  restatements changing the row. The surprises trimmed the row and did not change the approach;
  the children stated no frame of their own (`2026-12-23-bets-probe1.md`).
- A child that may only read cannot take a hands-on look. Read-only now means: may build and run,
  leaves the project as it found it (bets-probe1; ANT-115).

- On an ambiguous goal run to its end, a frame changed course on evidence: an expectation was
  refuted and its bet dropped; a child came back early because its want no longer held, and the
  root laid a different bet; a finding three levels down reshaped the top row; children stated
  frames and descended (`2026-12-23-team1.md`).
- Readings of the want are still not weighed. In both runs of 2026-12-23 the first row held bets
  inside one reading, and in one the first bar was already a solution; a named assumption that
  the whole row rested on was left for the final report (`2026-12-23-bh-missions1.md`, team1).
- A surprise was always given while the answer required one; many were routine notes (team1).
  It is now given only when there is one.

- With readings in the frame, a top frame laid out three before its row and chose its first bet
  because it served all of them. The same run stopped with most of its budget unspent: it built
  the cheap fixes and handed the valuable, taste-dependent work back to the person. No frame was
  told what the goal was worth, and the frame could not look at its own visual work
  (`2026-12-23-bh-polish1.md`).

- Given a way to see its work, authority over taste and a higher standard for "met", a top frame
  carried a broad goal to its end: every part built and checked by looking, and a last look at
  the whole that found what each part had missed. The row was worked as a list in one pass, with
  no variants compared (`2026-12-24-bh-polish2.md`).

- With the trial, a top frame compared three different concepts before building one, and chose on
  facts the rivals brought back that were not in its first picture. The question on a first build
  got reasons, not stock answers. The rivals were paper designs; a trial of small built versions
  has not been seen (`2026-12-24-bh-solo1.md`).

- A frame raised its own bar between passes (rough core first, then the layers that make it
  interesting). The same run showed wasted depth: two levels in a row handed their whole job to
  one child (`2026-12-24-bh-solo2.md`).

- The scout looked for what its bet needed under the name it had given it ("companion orders")
  and reported that nothing existed; a later level then built orders beside a command system the
  game already had (told by the user, 2026-12-24). In three places a frame with one bet on its
  row sent it down within seconds and with no work of its own (bh-solo2, lines 29-56 and 144-213).
  Both now have a line in the prompt, and the second a question from the harness.

- On a goal left vague on purpose, a top frame raised its bar three times, each bar chosen from the
  last pass, and changed course on a worth-spent return and on a hole its own handover pass found.
  Frames looked for what exists and built on it. The question on a row of one never fired; one
  pass-through got round it with a token second bet. The trial was again paper. The final answer
  understated what it had changed in shared code (`2026-12-24-bh-world1.md`).

- On a UI redesign a trial of three looks, made as mock-ups over real captures, worked: the first
  trial of made things. After it the top frame set "one pass per surface, to the finished
  standard", and every frame below worked as a builder: all later bars read "finished standard",
  16 of 36 `compared` answers declined a trial with "the layout follows from the theme", and the
  bets handed down were designs (an icon bar with categories, thumbnails, costs, a hint strip)
  that the children copied into their wants. The largest job was a like-for-like port that the
  redesign then replaced (36% of the cost). The direction was read as a blueprint. Three things in
  the prompt carried it: the bar passed down as it stood, the line that a part following from a
  choice already made needs no trial, and "near the top, most good moves find something out". All
  three are reworded, and a descent now hands down the problem, not the solution
  (`2026-12-25-bh-ui1-ui2.md`; diagnosis with the user, 2026-12-25).

- After the rewording (a descent hands down the problem; exploring at every depth), frames below the
  top laid out readings (27 of 31) and set low bars of their own, and several put an independent
  look on their own row. No frame held a trial: the design of a whole mode was settled by one frame
  in three minutes. Expectations were still written as designs. Wording removed the excuse; it did
  not produce comparing. A wrong fact in the line was rediscovered by nine children in turn
  (`2026-12-26-bh-coop1.md`).
- A `how` field on `descend` (whose the how is: the child's, or settled by the frame), with a
  question when a how was handed down settled with nothing looked at, was tried and dropped. In
  bh-foes1 it had no effect: 44 descents said `child`, none `settled`; the two settled-how
  questions both ended in `child`; no trial followed (`2026-12-27-bh-foes1.md`). The three layers
  stay as guidance in the head and the prompt, with no field behind them.

## 6. Open, in order of importance

0. **The trial, built (ANT-121).** To watch: stock answers to the `compared` question; rivals that
   are shades of one idea; trials used so often that they cost more than they decide.
   Also to watch: whether frames now find what exists before building beside it, and whether the
   question on a row of one stops pass-through levels without stopping descents that are right.
   To watch after the 2026-12-25 rewording: whether frames below the top lay out readings and
   compare ways for their own part; whether descents state a problem or still a design; whether
   the looser bar makes lower frames spend on rough versions where the answer was plain.
   Proposed by run self1 and not taken: a question, before a want-met return, about when the whole
   was last seen by a frame that had not built it.
   Seen in bh-world1: an answer that understates what was changed outside the part the frame was
   given. What an answer must say about changes to shared material is open.
1. **Comparing before committing.** Not seen in any run: each part is designed in a sentence
   and built. The trial (item 0) is the answer on trial. Ambition, the earlier first question, is
   answered for now: with eyes, taste and the higher standard a frame went the whole way
   (bh-polish2); telling a frame its worth in money was not needed.
2. **Does the result pay?** A frame changing course on evidence has now been seen once (team1).
   Unknown: whether the result is better than a plain session's, and at what cost. team1's
   output was not reviewed.
3. **Is it the method or the stack?** The three moments can be given to a plain session with
   subagents. If they do not help there, the stack will not rescue them; if they do, what the
   stack adds is the thing to measure.
4. **How a restatement replaces.** The idea says the earlier row no longer stands. Whether that
   is a rewind of the context, a document the frame keeps, or messages added on top is a choice
   of build, and added messages leave the old row in view.
5. **What a part keeps between visits.** A part is raised, left, and raised again later. What
   was learned about it lives in the parent's picture and in the thing itself. Unknown whether
   that is enough.
6. **Keeping or dropping the parent's context.** Keeping is the default. It should stop paying
   at some size of context and for some kinds of work. An optimisation for later; as built, the
   fork is taken before the frame's own reading (ANT-110).
7. **Better words.** Row, frame, restate and descend name containers and mechanics. Words that
   name the stance may carry the behaviour better. After the instructions are right.
8. **Several bets at once** (split and join, `DESCENT_SPEC.md` §3). Deferred.
9. **The material's own rules.** A project's standing instructions (for code, its CLAUDE.md)
   should reach every level. Not verified that they do.

## 7. Words no longer used

| Old word | Now |
|---|---|
| Question (with its use) | A bet; a thing to find out is one sort of bet |
| Open questions | Untried bets on the row |
| Facts | The picture |
| Row of alternatives, row of parts | One row of bets |
| Lead, worker (by model tier) | A frame; the model is a separate choice |
| Look, try, make | Descend, read-only or not; the answer says what was left |
| Inquiry | A read-only descent |
| Pin, checkpoint contract, verdict (`VISION.md` §2) | Frame, bet with its expectation, answer and restatement |
| Concept map | Parked (`lead.map`) |
| Plan mode | The earlier behaviour, kept behind `lead.mode: "plan"` for comparison |
