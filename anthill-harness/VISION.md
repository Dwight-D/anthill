# Anthill harness — operating vision

Date: 2026-12-21. Status: the original operating model, kept as background. **The current
concepts are in `CONCEPTS.md`** (2026-12-22). What still holds from this document: the stack of
bounded levels, distil then rewind, details in stores, bounded context (§1, §2.1–2.3, §2.7, §6).
What has been replaced: the checkpoint contract (§2.4), judgement and verdict (§2.6), task lists
as the unit of descent (§2.5), and a mandatory aligned goal definition (§3); a level now holds a
want, facts and open questions, descends with one question and restates on the answer.

---

## 1. What the harness is

The Anthill harness drives a goal to an outcome with an agent whose working
memory is a **hierarchical context stack**. The top of the stack holds what
the agent cares about most abstractly and most durably: the goal and the
values by which outcomes are weighed. Each level below holds a narrower,
more concrete piece of work. The agent moves down the stack to increase
resolution (from abstract goals to concrete actions) and back up the stack
to judge results against the intent that produced them.

Context holds only steering information: pinned statements of intent,
criteria, the latest distilled result, and the current next-step note.
Everything bulky — surveys, reports, task lists, code, logs — lives in
persistent stores, and the stack references it by path.

The mechanism is general. Driving a broad, open goal to an aligned outcome
(section 4) is one workflow it supports; executing a given plan, fixing a
defect, or researching a question are others built from the same parts.

---

## 2. The mechanism

### 2.1 Levels, pins and breadcrumbs

The stack holds two kinds of content:

- **Pinned statements** are durable. A pinned statement records an aligned
  intent at one level: what is wanted, the criteria by which success is
  observed, and the judgements and values that shaped it. It stays on the
  stack for as long as work under it continues, and every deeper level sees
  it.
- **Breadcrumbs** are temporary. A breadcrumb is a short next-step note
  placed one level deeper than the statement it serves ("work through tasks
  1-3, then submit for critique"). It guides the agent's next moves and is
  replaced as soon as the agent moves on.

Pins preserve the absolute things the agent cares about; breadcrumbs lay a
trail it follows into the near future.

### 2.2 Pinning with a rewind

Reaching a pinnable statement takes work: reasoning, exploration, reading,
probing, asking. Once the statement is reached, that work has served its
purpose. The agent writes the statement so that it explicitly captures the
judgements and values the exploration produced, then **rewinds**: the
context rolls back to the last checkpoint, and the statement is pinned there
in place of all the exploration. Its breadcrumb goes one level deeper. When
the agent resumes from the rewound context, it sees the pin and the
breadcrumb, and nothing of the exploration except what was recorded in
stores.

### 2.3 Checkpoints

Every pin forms a **checkpoint**: a restorable conversation position at
which the stack holds exactly the pinned statements down to that level. Work
always resumes from a checkpoint, never from the tail of a long exploration.
A checkpoint can be restored to: re-entering it yields the same pinned
context, so a failed or abandoned line of work below it costs nothing above
it.

### 2.4 The checkpoint contract

At every checkpoint — every time the agent pins a statement and descends —
the agent states three things:

1. **Approach** — how it wants to proceed at the next level down.
2. **Success check** — how it will determine whether the descent yielded a
   successful outcome: the criteria it will judge the returned result by.
3. **After** — what it will do once the descent returns: descend into a
   further subgoal, or unravel back up to evaluate against a higher goal or
   choose a new direction.

The contract is what makes the later judgement possible: the agent that
receives the result is the agent that set the criteria.

### 2.5 Descent

Descent increases resolution. At each level the agent either acts directly
(edits, commands, small delegated jobs) or narrows further: it surveys or
probes the area, analyses what it finds until it reaches a conclusion on
the next step, records findings as a task list and a report in the stores,
and distils its chosen approach into a statement. It pins that statement
with a rewind, references the task list and report from it, and leaves a
breadcrumb for the level below.

### 2.6 Return and judgement

When the work at a level is done (or cannot continue), the agent distils its
outcome into a short **status report** — what was achieved, what changed
(by reference), how it measures against the criteria it was given, what
remains — and submits it upward with a rewind. The level below disappears
from context; only the report travels up.

The agent at the level above resumes from its own checkpoint: it is, in
effect, the **past agent** that pushed the work, holding exactly the intent
and criteria it had then. It reviews the report against the success check
it stated and gives a **verdict**:

- **Satisfied** — it folds the result into its state (marks tasks done,
  updates its task list, plan or checkpoint) and picks the next step.
- **Not satisfied** — it sends the work back down with what is missing, or
  changes direction.

Having folded the result, it follows its contract's "after": either it
descends again into a new subgoal, or it unravels further up — itself
submitting a report to the level above — until, at the top, the outcome is
evaluated against the original goal definition.

### 2.7 Stores

Stores hold everything the stack only references: the goal definition, the
plan, task lists (deterministic status, acceptance, evidence), reports and
notes, survey results, and the event log. Stores make any rewind safe:
nothing that matters lives only in a discarded context.

---

## 3. Goal definition and alignment

Every run starts by turning the given goal into a **goal definition**: a
statement clear enough that outcomes can be weighed or observed, even if
only qualitatively. The agent reasons about what achieving the goal means
and expands it into:

- the **intent** — what the goal means in this context;
- **criteria** — observable signs by which an outcome is judged better or
  worse, and by which "done" is recognised;
- **values and judgements** — priorities and trade-offs (what matters more,
  what to avoid);
- a **baseline** where useful — how things stand now, so that later
  evaluation can compare against it;
- **scope** — what is in and out.

The agent derives the definition by itself when it has guidance (a plan
with acceptance criteria, project documents, conventions, prior decisions),
or asks the user when it does not. The definition is **aligned** with the
user before it is pinned: either the user confirms it, or the input itself
carries the user's alignment (a plan the user wrote is an aligned
definition). Once aligned, the definition becomes the run's top-level
agenda item: it is pinned at the top of the stack with a rewind, replacing
all the reasoning and exploration that produced it, and its breadcrumb
names the first step.

---

## 4. Worked example: improving a landing page

The user gives a broad goal: "improve the landing page on the website".

**Define.** The agent reasons about what "improve" means here. Reading the
site, the project's documents and any guidance, it concludes that the page
should look more professional, be easier to digest and understand, and
convince visitors to spend five minutes trying the project in the browser.
It frames this as three high-level goals — visual design, informational
content, legibility — with observable criteria for each (e.g. "a visitor
can say what the project does after reading the first screen"; "the
try-in-browser action is visible without scrolling"). Lacking guidance on
priorities, it asks the user, who confirms the definition and ranks
informational content first.

**Pin.** The agent writes the aligned goal definition, capturing the
criteria and the user's ranking, and rewinds: the definition is pinned at
the top of the stack, the exploration is gone, and a breadcrumb one level
deeper reads "survey the page against the three goals; start with
informational content". Its checkpoint contract: approach — survey, then
work goal by goal in priority order; success check — each goal's criteria
observably met; after — unravel to the top and evaluate the whole page
against the definition.

**Descend.** Following the breadcrumb, it surveys the page to see what is
in most dire need, probing deeper until it reaches a conclusion: the
opening copy does not say what the project is, and the try-it link is
buried. It writes a task list of findings (tasks 1-3) and a short report,
distils its chosen approach — "rewrite the hero copy and surface the
try-it link; criteria: one-sentence statement of purpose above the fold,
try-it button visible without scrolling" — and pins it with a rewind,
referencing the task list and report. The breadcrumb below: "work through
tasks 1-3, then submit for critique".

**Work.** At the deepest level it edits the page, delegating narrow jobs
(copy variants, a screenshot check) to cheaper helpers. When tasks 1-3 are
done, it distils the outcome — what changed, where, and how each criterion
is met — and submits that status report upward with a rewind.

**Judge.** The level above resumes from its checkpoint, holding the
approach and criteria it pinned. It reviews the report against them. The
purpose statement is there, but the button still needs scrolling on
mobile: it sends the work back down with that gap. The second report
satisfies the criteria; it folds the result in (tasks 1-3 done, content
goal marked met in its task list and checkpoint) and consults its "after".

**Next or unravel.** Visual design and legibility remain, so it descends
into the next subgoal with a new pin, criteria and breadcrumb. When all
three are done, it unravels to the top and evaluates the page against the
goal definition and the baseline it recorded at the start, then reports
the run's outcome to the user.

---

## 5. Workflows

The parts above — goal definition, pins, breadcrumbs, checkpoints, the
checkpoint contract, descent, return and judgement, stores — form the
general mechanism. A workflow is a particular way of using them:

- **Open goal to aligned outcome** — the landing-page pattern: define and
  align, then descend and judge.
- **Plan execution** — a user-written plan is the aligned goal definition;
  its deliverables and acceptance criteria seed the task list and the
  criteria, and the agent descends task by task.
- Others (defect fixing, research, review) supply their own definition
  step, criteria and depth, on the same stack.

---

## 6. Principles

- **Distil, then rewind.** Exploration is spent once it yields a statement;
  the statement, not the exploration, carries forward.
- **Pins hold values; breadcrumbs hold moves.** Durable intent and
  judgement go in pins; transient next steps go in breadcrumbs.
- **The judge is the one who set the criteria.** Results are evaluated by
  the level that asked for them, from the checkpoint where it asked.
- **Every descent has a contract.** No push without an approach, a success
  check and an "after".
- **Details live in stores.** Context carries references, not content.
- **Bounded context.** Every level runs under a hard context cap; the stack
  shape is what keeps each level small.

---

## 7. Glossary

Vision terms and their counterparts in the build spec (`HARNESS_SPEC.md`).

| Vision term | Meaning | Spec term |
|---|---|---|
| Context stack | The hierarchy of levels from goal to concrete work | Stack (`run.json.stack`) |
| Level | One bounded context with one purpose | Frame (`background`, `root`, `step`) |
| Pinned statement | Durable aligned intent at one level | Frame head (`head.md`); the root head carries the goal definition |
| Checkpoint | Restorable position holding the pins down to a level | Anchor (frame id + anchor version, a `Continuation`); restore via `resume --from` is a later milestone (spec §16) |
| Checkpoint contract | Approach, success check, after | Head-turn approach (`approach.md`) and the push contract (criteria, then) |
| Pinning with a rewind | Replace exploration with a statement and resume from a checkpoint | Push (child head = pinned statement) and rewind to the anchor |
| Breadcrumb | Temporary next-step note one level deeper | Cycle message "Next" section, from the frame's current next-step note |
| Descent | Moving to a narrower level | Push (`handoff`, context `inherit`) |
| Unravel / return | Submitting a distilled outcome upward | Pop (`complete_step` / `fail_step`) |
| Status report | Distilled outcome plus measurement against criteria | `complete_step` summary, outcome, files, assessment |
| Past agent | The level above, resumed from its checkpoint | Parent frame's next cycle from its anchor |
| Judgement / verdict | The past agent's review against its criteria | `judge_step` verdict |
| Folding into state | Recording the accepted result | Task status and evidence, `plan.md`, notes |
| Goal definition | Intent, criteria, values, baseline, scope | Background frame output, or the plan file's acceptance items (D8); `charter.md` |
| Agenda item (top level) | The pinned goal definition | Root head "Goal definition" section |
| Survey / probe | Exploration that narrows the next step | Step frame or fresh `handoff` doing read-only work |
| Task list | Findings turned into units of work | Task store (`tasks/T-NNNN-*.md`) |
| Report | Written findings referenced from a pin | Note (`notes/<slug>.md`), referenced by path |
| Cheaper helper | Narrow job on a smaller model and context | Fresh child (`handoff` context `fresh`, tiers) |
| Asking the user | Alignment or a decision only the user can make | Escalation (`escalate`, `resume --answer`) |
