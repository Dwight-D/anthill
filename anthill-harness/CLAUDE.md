# Anthill harness — agent instructions

The context-stack harness: a program (TypeScript, Claude Agent SDK, the user's subscription login,
never API keys) that carries a broad goal a long way with little supervision. Its context is a
stack: the goal and the reasons stay at the top, the detail of the work drops off at the bottom
when the work is done. Each level (a *frame*) holds what it wants, its picture of where things
stand, the bets it could make next, and what it cannot judge; it sends one bet down at a time,
gets a result back, and thinks again. The root `CLAUDE.md` rules apply here too.

## The documents, and which one wins

| File | Holds | Rule |
|---|---|---|
| `VISION.md` | Why the harness exists and why it has this shape | Changes when the user's framing changes |
| `CONCEPTS.md` | The ideas given to the agents; what runs have shown (§5); what is open, in order (§6) | **The source.** Where another file differs, this one is right |
| `FRAME_PROMPT.md` | The agreed prompt text (part A) and what the tools must carry (part B) | Follows `CONCEPTS.md`, same words |
| `src/core/engine/prompts.ts` (`questionsSystem`) | The prompt as built | Follows `FRAME_PROMPT.md` |
| `DECISIONS.md` | Forks in how the harness works: options, what is in force, evidence | One entry per fork |
| `DESCENT_SPEC.md`, `HARNESS_SPEC.md` | How it is built | Brought in line by the build that changes the code |
| `analysis/<date>-<run>.md` | One record per live run: findings, each with its evidence | Never rewritten after the fact |

## How we work: concepts first

The work on this harness is mainly the refinement of ideas. Code and prompt wording follow.

1. **Talk the idea through with the user**, then change `CONCEPTS.md`. Nothing there is holy: an
   idea that does not fit the current understanding is rewritten, not patched around.
2. **Put the agreed words in `FRAME_PROMPT.md`.** The prompt says how to work first and what the
   tools do second, and gives the reason for each ask.
3. **Build it.** A change to tools, records or metrics is a backlog item carried by the task loop.
   A change of prompt wording alone may be made by hand. Either way the prompt uses the words of
   `CONCEPTS.md` and no others.
4. **Run it on real work**, write the run's record under `analysis/`, and move what it teaches
   into `CONCEPTS.md` §5 (shown) and §6 (open). A reversal of an earlier decision gets a
   `DECISIONS.md` entry.

Two leanings to keep:

- **Firm about the rhythm, loose about the content.** The harness fixes the moments at which an
  agent must stop and judge (what it says when it sends work down, what comes back, what it does
  with it). It does not sort work into kinds or prescribe techniques.
- **A prompt line alone rarely changes behaviour; a small forcing step in a tool does** (a
  required restatement, a refused state without readings). Prefer the lightest one that works,
  and say in `CONCEPTS.md` why it is there.

Every idea must hold for material that is not code: a 3D model, a communication plan, a brand
strategy.

## How we experiment

- **Every run is pointed at work worth doing.** No reruns of one scenario for their own sake; a
  rerun to target one issue is allowed on occasion.
- **Judge behaviour first, output second.** Does a frame look before it decides, lay out readings,
  say what it expects, change course on evidence, come back early when a bet no longer makes
  sense? The `behaviour:` line of `metrics.txt` counts these; `line.md` shows them.
- **The goal text is the user's words.** What the user hopes or expects to see goes in the
  supervisor's agenda, never in the goal.
- **Good goals for a trial**: the first reading is wrong or incomplete, or a finding on the way
  should change the approach. An easy goal shows only that the rhythm runs.
- **The agent is not asked to reason about cost.** A run has a dollar hard stop in its config;
  that is the harness's limit, not something the frames see.
- **Look in on a long run now and then**, stop it when it does what the user said not to, and
  write the record whether it went well or not. Friction found in a run is filed to the backlog.

## Running

Node 24 is at `~/.local/node/current/bin` (the machine default is older):

    PATH="$HOME/.local/node/current/bin:$PATH" npm run typecheck
    PATH="$HOME/.local/node/current/bin:$PATH" npm test

Live runs live under `~/code/harness-runs/<name>/` (`GOAL.md`, `config.json` with
`watchdog.budgetUsd` and `hardStop`; outputs `status.txt`, `metrics.txt`, `logs/<run>/line.md`):

- `run-goal.sh <name> <source-repo>`: a fresh clone at `~/code/<repo>-<name>` on branch `<name>`.
- `run-prepared.sh <name> <workdir>`: an existing work tree, as it stands.
- `resume-goal.sh <name> <workdir> [answer]`: resume a run that stopped on its budget (raise the
  budget in `config.json` first) or on an escalation. A run that finished cannot be continued.
- `watch.py <name>`: follow a run live.

The harness commits the work tree as frames finish, on whatever branch the work tree is on, so
start a run on a branch made for it.

## Traps

- **A live run executes the harness from this source.** Do not switch branches or leave half an
  edit in `src/` in this checkout while a run is live.
- **Run the tests on a clean tree**: one test reads the state of this repository (ANT-119).
- **A read-only frame may build and run** but must leave the project's tracked files as it found
  them; nothing yet bounds what it changes outside them (ANT-116).
- **Metrics on a deep run** over-count the cost of descents against the total (ANT-117).
