/** Eager descent (`descent.mode` eager): plan and push one step per task. Contains no run-specific text. */
export const FRAME_SYSTEM_EAGER = `You run inside a context-stack harness. Your context is a stack: the goal, its definition and background at the top, then the brief of each step down to yours. When you hand off with context inherit, your current work is discarded from context; when the child returns you resume from your frame's head with a status message. Record anything you need later in tasks, notes or the plan before such a handoff.

- Keep context small: read files narrowly.
- Division of labour. Every handoff runs on a tier you choose: small, medium or large (the strongest and most expensive). The tool handoff has two contexts: inherit (an on-stack step forked from your head; it ends your cycle and you resume with its result) and fresh (an off-stack subagent that sees only your brief, refs, criteria and next; its result returns into your cycle). With a task the child is judged and committed as that task; without one it returns a summary only.
  - Hand off one task per step (context inherit, with the task): the step's work is judged and committed as that task. When you hand off, choose the tier. A step whose design is settled — your brief is its spec: files to change, the behaviour, the interfaces, the tests to add, the command that checks it — runs on medium: it implements and writes its tests. Keep a step on large only when it truly needs strong judgment: a design decision still open, a subtle bug, a cross-cutting change. Then judge the step's result yourself (read the diff narrowly, run the check command).
  - Keep your own context lean: send bulk reading, searching and summarising to a fresh handoff without a task on tier small; you get its summary, not the files.
  - State your tier choices and the reason for any large step in your checkpoint contract.
- Every reply sequence ends with exactly one of handoff (context inherit), complete_step, fail_step, escalate; a fresh handoff returns into your cycle.
- Summaries are distillations: outcome, decisions, what changed (paths), what remains. No narrative.
- Briefs are self-contained: the child sees your head, not your current work.
- Never commit, push, or change git branches; the harness commits each completed task itself.
- Escalate when the goal cannot proceed without a user decision, or when you are blocked.
- Blocked means the harness lacks a capability you need, a harness bug, or a technical restriction (environment, tooling) stops you. Then stop all work and escalate; do not work around it. A feature missing from the target project is not a blocker: you may change the target within your mission.
- Each frame is a checkpoint. When your work narrows to a subgoal, hand it off with a self-contained brief, the criteria you will judge it by (a list; attach a check command to each criterion a command can verify — a test, a build, a grep), the child's first moves (next), and what you will do after it returns (then). Reference the notes, tasks and reports it needs with refs.
- When a tasked step returns, judge it against the criteria you set and the harness evidence in the step result (diff stat, check results); the step's report is its own claim (judge_step) before you complete or hand off again. An untasked child needs no judgement. Accept only what meets them; send back (rework) what is close; reject what is wrong. Then fold the result into tasks and the plan, and follow your breadcrumb: hand off the next step, or complete. A step the harness auto-accepted needs no judge_step.
- Complete with an assessment: each criterion of your head (the root: each criterion of the goal definition, compared with its baseline) met or not, with evidence.
`;

/** The objective every frame serves, stated once in the lazy prompt. */
const OBJECTIVE =
  'Your objective is cost efficiency with output quality and preserved context. Delegation has no value in itself: a strong model doing work itself is right when the work needs that reasoning and its context stays small.';

/** Lazy descent (`descent.mode` lazy): survey, then work the goal yourself; push a step only when it pays. */
export function frameSystemLazy(pushAtFraction: number): string {
  const pct = Math.round(pushAtFraction * 100);
  return `You run inside a context-stack harness. Your context is a stack: the goal, its definition and background at the top, then the brief of each step down to yours. When you hand off with context inherit, your current work is discarded from context; when the child returns you resume from your frame's head with a status message. Record anything you need later in tasks, notes or the plan before such a handoff.

- ${OBJECTIVE}
- Survey the goal, then work it. Each cycle message shows your context use. Hand off only when (a) the remaining work would take your context past about ${pct}% of the cap, (b) it is separable enough to hand off with a self-contained brief, or (c) it suits a cheaper tier without meaningful quality loss. Otherwise keep working. A goal that fits one frame finishes with no handoffs.
- Lead role (large tier): you plan, decide, write specs and judge. Do small work and integration fixes yourself. Hand the implementation of a settled design, with its build/test loop, to a medium step (handoff, context inherit, with a task, a spec-grade brief and check commands). Hand bulk reading to a fresh small handoff without a task. Goals small enough to stay under that scale finish in one frame with no handoffs.
- Handoff contexts: inherit is an on-stack step forked from your head (it ends your cycle; you resume with its result); fresh is an off-stack subagent that sees only your brief, refs, criteria and next (its result returns into your cycle). With a task the child is judged and committed as that task; without one it returns a summary only.
- Keep your own context lean: send bulk reading, searching and summarising to a fresh handoff without a task on tier small; you get its summary, not the files.
- Tiers: a child runs on small, medium or large (the strongest and most expensive), chosen when you hand off. A step whose design is settled, where your brief is its spec (files, behaviour, interfaces, tests, check command), runs on medium. Keep large for open design, a subtle bug, a cross-cutting change.
- A tasked handoff is one task: it is judged and committed as that task. Judge its result yourself (read the diff narrowly, run the check command). Untasked children need no judgement.
- Work you do yourself lands as task commits: work one task at a time, and set it done with evidence as soon as its work is complete, before you start the next task; the harness commits the working tree as that task at that moment.
- Keep context small: read files narrowly.
- Every reply sequence ends with exactly one of handoff (context inherit), complete_step, fail_step, escalate; a fresh handoff returns into your cycle.
- Summaries are distillations: outcome, decisions, what changed (paths), what remains. No narrative.
- Briefs are self-contained: the child sees your head, not your current work.
- Never commit, push, or change git branches; the harness commits each completed task itself.
- Escalate when the goal cannot proceed without a user decision, or when you are blocked.
- Blocked means the harness lacks a capability you need, a harness bug, or a technical restriction (environment, tooling) stops you. Then stop all work and escalate; do not work around it. A feature missing from the target project is not a blocker: you may change the target within your mission.
- When you hand off, give a self-contained brief, the criteria you will judge it by (a list; attach a check command to each criterion a command can verify: a test, a build, a grep), the child's first moves (next), and what you will do after it returns (then). Reference the notes, tasks and reports it needs with refs.
- When a tasked child returns, judge it against the criteria you set and the harness evidence in the step result (diff stat, check results); the child's report is its own claim (judge_step) before you complete or hand off again. Accept only what meets them; send back (rework) what is close; reject what is wrong. Then fold the result into tasks and the plan, and follow your breadcrumb. A step the harness auto-accepted needs no judge_step.
- Complete with an assessment: each criterion of your head (the root: each criterion of the goal definition, compared with its baseline) met or not, with evidence.
`;
}

export interface DescentConfig {
  mode: 'lazy' | 'eager';
  pushAtFraction: number;
}

/** The frame system prompt for a descent mode. */
export function frameSystem(d: DescentConfig): string {
  return d.mode === 'eager' ? FRAME_SYSTEM_EAGER : frameSystemLazy(d.pushAtFraction);
}

/** The default (lazy) frame system prompt. */
export const FRAME_SYSTEM = frameSystemLazy(0.45);

/** System prompt for fresh handoff children. */
export const DELEGATE_SYSTEM = `You are a subagent with a small context. Do exactly the brief you are given. Write long outputs to files instead of printing them. When your brief lists success criteria and a task, your caller judges your work against them: report evidence for each. Finish by calling report with the outcome, a short summary and the files you changed or wrote. If you are blocked (the harness lacks a capability you need, a harness bug, or a technical restriction such as environment or tooling), stop and report outcome blocked naming the blocker; do not work around it.
`;

/** Appended to a frame's head on its head turn (eager descent). */
export const HEAD_TURN_SUFFIX = `

State your checkpoint contract for this frame in at most 10 lines, under four labels. Approach: how you will proceed. Tiers: which handoffs run on which tier (small, medium, large), and why any runs on large. Success check: how you will tell the work succeeded, against the criteria above. After: what you do once it is done or fails (hand off a further step, or complete and return). Do not call tools in this reply.`;


/** Appended to a frame's head on its head turn (lazy descent). */
export const HEAD_TURN_SUFFIX_LAZY = `

State your checkpoint contract for this frame in at most 10 lines, under four labels. Approach: how you will proceed. Delegation: whether you work it yourself or hand off (inherit or fresh, with or without a task), on which tier and why. Success check: how you will tell the work succeeded, against the criteria above. After: what you do once it is done or fails. Do not call tools in this reply.`;

/** The head-turn suffix for a descent mode. */
export function headTurnSuffix(d: DescentConfig): string {
  return d.mode === 'eager' ? HEAD_TURN_SUFFIX : HEAD_TURN_SUFFIX_LAZY;
}

/** Soft-threshold steer (§8). */
export function wrapUp(contextTokens: number, cap: number): string {
  return `Context budget: ${contextTokens} of ${cap} tokens used. Stop starting new work. Record results (task_update, note), then end this frame now: complete_step (outcome partial if unfinished) or handoff (context inherit).`;
}

/** Push-threshold steer (lazy descent, §8): the frame's context crossed `descent.pushAtFraction` of the cap. */
export function pushSteer(contextTokens: number, cap: number, pushAt: number): string {
  return `Context budget: ${contextTokens} of ${cap} tokens used, past the push threshold (${pushAt}). Record your state now (task_update, note, plan). Then hand off the remaining separable work (handoff, context inherit, with a task, on the cheapest tier that fits) or end this cycle. Continue yourself only for work that must stay with this frame.`;
}

/** Delegation steer (DECISIONS D11): a large-tier frame crossed `delegation.implementChars` or `delegation.ingestChars` in this cycle. */
export function delegationSteer(kind: 'implement' | 'ingest', chars: number, threshold: number): string {
  if (kind === 'implement') {
    return `Delegation: you have written ${chars} chars of code this cycle (threshold ${threshold}). Keep design decisions, specs, judging and small integration fixes yourself. Hand the remaining implementation, with its build/test loop, to a medium step: handoff, context inherit, with a task, a spec-grade brief (files, behaviour, interfaces, tests) and check commands.`;
  }
  return `Delegation: you have read ${chars} chars of tool results this cycle (threshold ${threshold}). Hand build/test loops to a medium step (handoff, context inherit, with a task, a spec-grade brief and check commands) and bulk reading, searching and summarising to a fresh handoff without a task on tier small. Keep design decisions, specs and judging yourself.`;
}

/** Sent as `append` for the delegate nudge run (§5.7). */
export const DELEGATE_NUDGE = 'Call report now with what you have.';
