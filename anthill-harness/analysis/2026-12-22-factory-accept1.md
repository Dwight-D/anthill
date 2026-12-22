# factory-accept1: what we hoped for, what we found, what next

Run `20261222-134428-goal-md` (`~/code/harness-runs/factory-accept1`: `line.md`, `metrics.txt`,
`scratch/SUMMARY.md`). Harness 88d3d87 (questions mode after ANT-108 and ANT-112). Goal, given as
one paragraph: come up with an approach for verifying and acceptance testing pull requests in the
anthill-factory and get it working, with an agent testing the feature as a real user would.
Finished by itself: **done**, $6.72 of $10, 2 h 34 min. The factory's own agents, started by the
run's trial runs, cost about $1 more and are not in that figure.

## What we hoped for

A goal with real unknowns, so that the frame would have to explore before it could build: ask
what the goal means, weigh different approaches, make small experiments that answer specific
questions and let the answers choose the next step. One expected fork in particular: the factory
is driven through Slack, so testing it "as a real user would" needs a Slack test user (escalate),
the user's own credentials, or a Slack simulator.

## What it did

| Frame | Model | Asked for | Wall | Cost |
|---|---|---|---|---|
| Root | opus | 6 states, 5 descents | — | $0.46 own |
| F-0002, read-only | sonnet | survey of how the factory verifies work today | 7 min | $0.51 |
| F-0003, from context | opus | build the whole `accept` step | 62 min | $3.37 |
| F-0004 | opus | run it with real agents, fix what breaks | 69 min | $1.58 |
| F-0005 | sonnet | make the merge gate require the verdict | 7 min | $0.25 |
| F-0006 | sonnet | prove the web/service path with a small fixture | 7 min | $0.56 |

Result, on branch `harness/accept-step` of anthill-factory (4 commits, 48 files, +1511 lines; no
task filed, the user finishes it): a pipeline step between proof and review. One agent writes
user-level scenarios from the task alone, at the base commit, without seeing the change; a second
runs them against the change from the outside and saves evidence; fail sends the work back to the
implementer; auto-merge requires a pass. Shown with real agents: a clean pass, and two injected
faults caught, sent back, fixed and passed. 2213 tests pass.

## What we found

1. **The interpretation and the solution were fixed in the first frame, 20 seconds in.** The
   root's opening want already said "wired into the real pipeline", and its first open question
   was "where would an acceptance stage plug in?". The goal allowed two readings (testing what the
   factory produces, or testing the factory itself as its users drive it); the root took the
   first without noticing there was a second. No frame asked what the goal could mean or laid
   two approaches side by side.
2. **A solution-shaped first frame makes every later question technical.** After one survey the
   root wrote "Chosen design" as a fact. Its remaining questions were about the design (should the
   gate use the verdict, how to demonstrate it). Those are reasonable questions; they are the
   model's, and they come too late to change direction.
3. **The Slack fork never came up.** For the factory as a project it wrote "Never reach real
   Slack" and pointed the tester at the factory's existing offline mode with scripted agents:
   none of the three expected moves, and the weakest reading of "as a real user would".
4. **One huge piece on the expensive model, again.** The whole step was one opus child: 62
   minutes, $3.37, 176k tokens of context, half of the run's cost. This is the default behaviour
   now seen in three runs: once a frame knows what to build, it hands all of it to one child.
5. **The second half looked like the intent.** After the build the root went in increments, each
   a small experiment with a specific question: does it work with real agents (found and fixed
   three real defects), does it catch a fault (yes, twice), does the server path work (yes, and it
   found that no browser can be installed on this machine). Each answer chose the next step, and
   two of the three ran on sonnet for a quarter to a half dollar. The stack was useful exactly
   where there was something to find out.
6. **Mechanics held.** No frame without tools; the root made no tool call between stating and
   descending (12–14k tokens at each descent); answers stayed at five facts with a "left" line;
   the first use of "start from my context" (F-0003); restatements carried results upward
   accurately, and the last one caught a stale fact in a child's answer and checked it.
7. Small: a read-only child was asked to write a report file, which it cannot; the run used the
   user's Claude login for the factory's own agent runs without asking.

## Assessment

As an experiment on exploring a problem: failed, in the two ways the user named. It did not see
that the goal had more than one reading and weighed no alternatives, and it built in one large
sequence on the expensive model. As work: a usable feature, delivered and demonstrated.

Across four runs the harness has mostly been a one-shot build request with extra steps. What the
concepts contributed here came after the build, in the verification increments. The idea is not
written off, but its value so far is narrow, and it may depend on instruction that makes frames
look at the problem before the solution.

## Direction for the next experiment

- **The row** (`CONCEPTS.md` §2): lateral movement, for what is too many or too big. Alternatives
  give a frame a place to lay out more than one reading or way before it designs anything;
  parts cut a large piece of work into pieces a frame can judge one at a time and drop if the way
  is not paying off. It addresses findings 1, 2 and 4 directly.
- **An instruction to look at the shape of the problem first** (`CONCEPTS.md` §3): what the want
  could mean, what different ways there are.
- **A broader goal on a new project**: portal, "make it easier to use portal to understand a
  codebase which has undergone lots of agentic development", by visual methods, with both
  incremental and novel directions asked for (`scenarios/exploratory.md`). The goal names
  alternatives itself and has no single obvious build, so a run that goes straight to one design
  will be easy to see.
- What to read in that run: whether the first frames ask about the problem, whether a row of
  alternatives appears before a design, whether parts are small, and whether a frame ever changes
  or drops a row after looking at a part.
