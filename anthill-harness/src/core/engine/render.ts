import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DEFAULT_CONFIG } from '../../config.ts';
import { budgetLimits } from './budget.ts';
import type { DoneReason } from '../provider.ts';
import { descentBet, descentFrom, descentReadOnly, type Answer, type Descent, type Charter, type DescentFrom, type FrameRecord, type FrameStore, type Ground } from '../store/frame-store.ts';
import type { EscalationStore } from '../store/escalation-store.ts';
import type { NoteStore } from '../store/note-store.ts';
import type { RunStore } from '../store/run-store.ts';
import type { Task, TaskStore } from '../store/task-store.ts';

const MAX_TASK_ROWS = 40;
const MAX_NOTE_LINES = 30;

/** Stores a cycle message is rendered from. */
export interface RenderDeps {
  runDir: string;
  run: RunStore;
  frames: FrameStore;
  tasks: TaskStore;
  notes: NoteStore;
  escalations: EscalationStore;
}

function firstLine(text: string): string {
  return text.split('\n', 1)[0] ?? '';
}

/** `renderCharter(charter)`: the text of `charter.md`. */
export function renderCharter(c: Charter): string {
  const lines = ['## Intent', c.intent, '## Success criteria', ...c.criteria.map((x) => `- ${x}`)];
  lines.push('## Values and judgements', ...c.values.map((x) => `- ${x}`));
  if (c.baseline) lines.push('## Baseline', c.baseline);
  if (c.scope) lines.push('## Scope', c.scope);
  return lines.join('\n') + '\n';
}

export interface BackgroundHeadArgs {
  goal: string;
  workdir: string;
  runDir: string;
  /** Path of the copied plan file (`input.md`) when the input was a file. */
  inputPath?: string;
  /** Distilled-background cap in tokens. */
  backgroundMaxTokens?: number;
}

export function renderBackgroundHead(a: BackgroundHeadArgs): string {
  const lines = [
    '# Goal',
    a.goal,
    '',
    '# Harness',
    `Workdir: ${a.workdir}`,
    `Run directory: ${a.runDir}`,
  ];
  if (a.inputPath) lines.push(`Plan file: ${a.inputPath}`);
  const cap = a.backgroundMaxTokens ? ` (at most ${a.backgroundMaxTokens} tokens)` : '';
  lines.push(
    '',
    '# Instructions',
    'Survey what the goal needs: read the input file, explore the code, and record details as notes. Define the goal. Finish with complete_step carrying:',
    `- summary: the distilled background${cap}: what exists, constraints, priorities, file references.`,
    '- charter: the goal definition: intent, observable success criteria, values and judgements, optional baseline and scope. When the input is a plan, its deliverables, acceptance criteria and stated priorities are the definition, restated in the charter. Otherwise derive it from the goal text and the project guidance (README, docs, conventions).',
    "- next: the root frame's first breadcrumb.",
    'When no observable criteria can be derived, escalate with a proposed definition as context and alternatives as options; otherwise proceed without asking.',
  );
  return lines.join('\n') + '\n';
}

export interface RootHeadArgs {
  goal: string;
  charter: string;
  background: string;
  runDir: string;
  workdir: string;
  frameId: string;
  cap: number;
  /** Plan file path when the charter came from the plan (no background survey ran). */
  survey?: string;
  /** The root is a lead frame: it surveys by inquiry, not by reading. */
  lead?: boolean;
  /** Content of the run's input file (file or plan goal), shown to a lead root so it need not inquire to read its goal. */
  goalText?: string;
  /** A run on a line of questions: the head holds the goal and the Harness lines only. */
  questions?: boolean;
}

/** Character cap on the goal text a lead root head carries. */
export const GOAL_TEXT_CAP_CHARS = 12000;

function renderGoalText(text: string, runDir: string): string {
  if (text.length <= GOAL_TEXT_CAP_CHARS) return text;
  return `${text.slice(0, GOAL_TEXT_CAP_CHARS)}\n[goal truncated: ${text.length - GOAL_TEXT_CAP_CHARS} chars; full text at ${runDir}/input.md]`;
}

export function renderRootHead(a: RootHeadArgs): string {
  if (a.questions) {
    const body = a.goalText ? `\n\n${renderGoalText(a.goalText, a.runDir)}` : '';
    return (
      `# Goal\n${a.goal}${body}\n\n# Harness\nRun directory: ${a.runDir}  Workdir: ${a.workdir}\n` +
      `Frame: ${a.frameId} (root, depth 0). Context cap per frame: ${a.cap} tokens.\n`
    );
  }
  const goalBody = a.lead && a.goalText ? `\n\n${renderGoalText(a.goalText, a.runDir)}` : '';
  return (
    `# Goal\n${a.goal}${goalBody}\n\n# Goal definition (pinned)\n${a.charter}\n\n# Background (distilled)\n${a.background}\n\n` +
    (a.survey
      ? `# Survey\nRoot frame: no background survey ran; the goal definition above was taken from the plan file ${a.survey}. ${
          a.lead
            ? 'Survey the project through inquiries (the plan file and the material it names) and record what later work needs in the concept map.'
            : 'Survey the project yourself before working: read the plan file and the code it names, narrowly, and record what later work needs as notes.'
        }\n\n`
      : '') +
    `# Harness\nRun directory: ${a.runDir}  Workdir: ${a.workdir}\n` +
    `Frame: ${a.frameId} (root, depth 0). Context cap per frame: ${a.cap} tokens.\n`
  );
}

export interface StepHeadArgs {
  frameId: string;
  depth: number;
  parent: string;
  brief: string;
  criteria: string;
  refs: string[];
  /** Concept-map entries (summaries and pointers) the brief carries, already rendered. */
  concepts?: string;
  task?: { id: string; title: string; path: string; summary: string; acceptance: string };
}

export function renderStepHead(a: StepHeadArgs): string {
  let out =
    `# Step ${a.frameId} (depth ${a.depth}), pushed by ${a.parent}\n${a.brief}\n\n` +
    `## Success criteria (set by ${a.parent})\n${a.criteria}\n`;
  if (a.concepts) out += `\n## Concepts\n${a.concepts}\n`;
  if (a.refs.length > 0) out += `\n## References\n${a.refs.map((r) => `- ${r}`).join('\n')}\n`;
  if (a.task) {
    const t = a.task;
    out += `\n## Task ${t.id}: ${t.title}\nFile: ${t.path}\nSummary: ${t.summary}\nAcceptance:\n${t.acceptance}\n`;
  }
  return out;
}

export interface InquiryHeadArgs {
  question: string;
  depth: 'glance' | 'survey' | 'study';
  scope?: string;
  /** Rendered concept entries given as context. */
  concepts?: string;
}

/** The head of an inquiry child (LEAD_SPEC §4). */
export function renderInquiryHead(a: InquiryHeadArgs): string {
  let out = `# Inquiry (${a.depth})\n${a.question}\n`;
  if (a.scope) out += `\n## Scope\n${a.scope}\n`;
  if (a.concepts) out += `\n## Concepts you were given\n${a.concepts}\n`;
  return out;
}

/** One segment of the line: the frame's want and its newest facts. */
export function lineSegment(f: FrameRecord, goal: string): string {
  const want = f.state?.want ?? (descentBet(f.descent) || firstLine(goal));
  const newest = f.state?.newest ?? [];
  return newest.length > 0 ? `${want}: ${newest.join('; ')}` : want;
}

/** The breadcrumb from the root down to `frameId`: each level's want and newest picture, joined with ` > `. */
export async function renderLine(frames: FrameStore, frameId: string, goal: string): Promise<string> {
  const segs: string[] = [];
  const seen = new Set<string>();
  for (let f: FrameRecord | undefined = await frames.get(frameId); f && !seen.has(f.id); f = f.parent ? await frames.get(f.parent) : undefined) {
    seen.add(f.id);
    segs.unshift(lineSegment(f, goal));
  }
  return segs.join(' > ');
}

export interface DescentHeadArgs {
  frameId: string;
  depth: number;
  parent: string;
  line: string;
  bet: string;
  why: string;
  for: string;
  expect: string;
  changes: string;
  worth: string;
  bar?: string;
  from: DescentFrom;
  readOnly: boolean;
  maxDepth: number;
  scope?: string;
  refs: string[];
  scratch?: string;
  trial?: { index: number; of: number };
  how?: 'child' | 'settled';
}

/** The depth section: where the frame stands and how many levels remain below it. */
export function depthText(depth: number, maxDepth: number): string {
  const remain = maxDepth - depth;
  return remain > 0
    ? `Depth ${depth} of ${maxDepth}: ${remain} level${remain === 1 ? '' : 's'} remain${remain === 1 ? 's' : ''} below you.`
    : `Depth ${depth} of ${maxDepth}: the last level. descend is not offered; do the work yourself.`;
}

/** The head of a child opened by descend (DESCENT_SPEC): its bet, what the parent expects, what the result changes and the worth. */
export function renderDescentHead(a: DescentHeadArgs): string {
  const start =
    a.from === 'context'
      ? `A fork of ${a.parent}'s context: you continue from what ${a.parent} knew, with the bet below.`
      : `The line and your bet below; you see nothing else of ${a.parent}'s work.`;
  const rights = a.readOnly
    ? `Read-only: you may build and run (read, glob, grep, shell), but must leave the project as you found it: the harness refuses your answer while the work tree differs from how it was when you opened. Write anything you need outside the project, in a temporary directory (${a.scratch ?? 'a scratch directory'}). Children you open are read-only too. Return what you found in your answer.`
    : `You may build, run and change. Say in answer (left) what you left in the world. The harness commits the work tree when you answer. Put throwaway files under ${a.scratch ?? 'a scratch directory'}.`;
  let out =
    `# Frame ${a.frameId} (depth ${a.depth}), opened by ${a.parent} ${a.trial ? `as rival ${a.trial.index} of ${a.trial.of} in a trial` : 'to take one bet'}\n` +
    `## Start\n${start}\n\n` +
    `## Line\n${a.line}\n\n` +
    (a.trial
      ? `## The trial\nYou are rival ${a.trial.index} of ${a.trial.of} in a trial: ${a.parent} sends ${a.trial.of} ways to the same want to ${a.trial.of} children, one after another, each from the same point of its context, and puts the answers side by side. Your way is the bet below; take that way only. Make a small version of it quickly, with something ${a.parent} can look at (a file in your scratch directory, a capture, a sample), and keep nothing in the project.\n\n`
      : '') +
    `## Your bet\n${a.bet}: ${a.why}\n\n` +
    `## What it is for\n${a.for}\n\n` +
    (a.how === 'child'
      ? `## The how is yours\nHow this should work is yours to find: look, try and compare before you build. What ${a.parent} expects is its guess.\n\n`
      : a.how === 'settled'
        ? `## The how is settled\n${a.parent} has settled how this should work: build it, and come back if it does not hold.\n\n`
        : '') +
    `## What ${a.parent} expects back\n${a.expect}\nThis is ${a.parent}'s guess at the answer, not a specification and not a test; you may beat it. Say in your answer what happened against it, and, if something turned out differently, say so as a surprise.\n\n` +
    `## What the result would change\n${a.changes}\n\n` +
    `## Worth\n${a.worth}\nCome back when the bet is settled or about that much effort is spent, whichever is first.\n\n` +
    (a.bar ? `## The bar ${a.parent} works to\n${a.bar}\nThis says how far ${a.parent} is taking its parts. How you get your part there is yours to choose: one pass, or rough versions first.\n\n` : '') +
    `## Rights\n${rights}\n\n## Depth\n${depthText(a.depth, a.maxDepth)}\n\n` +
    `## Your answer\nServe ${a.parent}'s want, not the wording of the bet. Come back early when the want no longer holds, there is a much cheaper way, or it rests on something you cannot check from here; that is a good answer. answer with happened, left, above, pointers and ground, and a surprise only if there was one.\n`;
  if (a.scope) out += `\n## Where to read\n${a.scope}\n`;
  if (a.refs.length > 0) out += `\n## References\n${a.refs.map((r) => `- ${r}`).join('\n')}\n`;
  return out;
}

const GROUND_LABELS: Record<Ground, string> = {
  'want-met': 'the want is met',
  'worth-spent': 'the worth is spent',
  'want-no-longer-holds': 'the want no longer holds',
  'nothing-worth-its-cost': 'nothing left is worth its cost',
};
/** The words for a ground; an unknown value is returned as is. */
export function groundLabel(g: Ground | string): string {
  return GROUND_LABELS[g as Ground] ?? String(g);
}

/** The answer as plain lines; also the summary of the returning frame. */
export function renderAnswer(a: Answer): string {
  const lines = a.happened.map((f) => `- ${f}`);
  if (a.surprise) lines.push(`Surprise: ${a.surprise}`);
  lines.push(`Left in the world: ${a.left}`);
  if (a.above) lines.push(`Matters above: ${a.above}`);
  lines.push(`Ground: ${groundLabel(a.ground)}`);
  if (a.pointers.length > 0) lines.push('Pointers:', ...a.pointers.map((p) => `- ${p}`));
  return lines.join('\n');
}

export interface FreshHeadArgs {
  brief: string;
  /** Absolute paths. */
  refs: string[];
  next?: string;
  criteria?: string;
  concepts?: string;
  task?: { id: string; title: string; path: string; summary: string; acceptance: string };
}

/** The head of a fresh handoff child: what it sees besides its system prompt. */
export function renderFreshHead(a: FreshHeadArgs): string {
  let out = `# Fresh handoff brief\n${a.brief}\n`;
  if (a.criteria) out += `\n## Success criteria\n${a.criteria}\n`;
  if (a.next) out += `\n## First moves\n${a.next}\n`;
  if (a.concepts) out += `\n## Concepts\n${a.concepts}\n`;
  if (a.refs.length > 0) out += `\n## References\n${a.refs.map((r) => `- ${r}`).join('\n')}\n`;
  if (a.task) {
    const t = a.task;
    out += `\n## Task ${t.id}: ${t.title}\nFile: ${t.path}\nSummary: ${t.summary}\nAcceptance:\n${t.acceptance}\n`;
  }
  return out;
}

/** The only text the caller of a fresh handoff receives (§6.3). A tasked child adds its criteria and evidence. */
export async function renderFreshResult(
  frames: FrameStore,
  runDir: string,
  c: FrameRecord,
  summary: string,
): Promise<string> {
  let out =
    `handoff ${c.id} fresh (${c.tier}) task ${c.task ?? 'none'} outcome: ${c.outcome ?? 'failed'}; max context ${c.maxContextTokens}\n` +
    `${summary}\n` +
    `files: ${c.files && c.files.length > 0 ? c.files.join(', ') : 'none'}\n` +
    `transcript events: events.jsonl frame=${c.id}`;
  if (!c.task) return out;
  const fresh = await frames.get(c.id);
  out += `\nCriteria you set:\n${fresh.contract?.criteria ?? 'none'}`;
  if (fresh.evidence) {
    const text = await readFile(join(runDir, fresh.evidence.path), 'utf8').catch(() => undefined);
    out += '\n' + (text?.trimEnd() ?? `Evidence: missing (${fresh.evidence.path})`);
  }
  if (fresh.verdict?.by === 'harness') {
    const why = fresh.verdict.reason.replace(/^auto-accept \(harness\): /, '');
    out += `\nAccepted by the harness (auto-accept): ${why}. No judge_step needed.`;
  } else if (!fresh.verdict) {
    out += `\nJudge it now: judge_step child=${c.id}.`;
  }
  return out;
}

/** A frame continues its parent's conversation: a plan-mode step, or a descent child opened `from: context`. */
export const forksParent = (f: FrameRecord): boolean => !f.descent || descentFrom(f.descent) === 'context';

/** `renderPrefix(F)`: heads (pins) and approaches (contracts) from the top ancestor down to F. */
export async function renderPrefix(frames: FrameStore, frame: FrameRecord): Promise<string> {
  const chain: FrameRecord[] = [];
  for (let f: FrameRecord | undefined = frame; f; f = f.parent && forksParent(f) ? await frames.get(f.parent) : undefined) {
    chain.unshift(f);
  }
  let out = '# Stack context\n';
  for (const f of chain) {
    const head = await frames.head(f.id);
    if (f.id === frame.id) {
      out += `## Frame ${f.id} (${f.kind}, depth ${f.depth}) — current\n${head}`;
    } else {
      const approach = (await frames.approach(f.id)) ?? '';
      out += `## Frame ${f.id} (${f.kind}, depth ${f.depth})\n${head}\n### Approach recorded for ${f.id}\n${approach}\n`;
    }
  }
  return out;
}

export interface AutoSummaryInput {
  reason: DoneReason;
  budget?: 'none' | 'soft' | 'hard';
  maxContextTokens: number;
  lastText: string;
  filesTouched: string[];
}

/** `renderAutoSummary(F, result)`; `head` is the frame's head text. */
export function renderAutoSummary(frame: FrameRecord, head: string, r: AutoSummaryInput): string {
  let why: string;
  if (r.reason === 'max_turns') why = 'max turns';
  else if (r.reason === 'end_turn') why = 'no frame tool';
  else if (r.reason === 'error') why = 'error';
  else if (r.reason === 'interrupted' && r.budget === 'hard') why = `overflow at ${r.maxContextTokens} tokens`;
  else why = r.reason;
  return (
    `Auto-summary (harness): frame ${frame.id} stopped: ${why}.\n` +
    `Brief: ${firstLine(head)}\n` +
    `Files written or edited: ${r.filesTouched.length > 0 ? r.filesTouched.join(', ') : 'none'}\n` +
    `Last assistant text: ${r.lastText.slice(-800)}`
  );
}

/** The first line of a step's brief: the line after the `# Step` heading of its head. */
function briefFirstLine(head: string): string {
  const lines = head.split('\n');
  return lines[0]?.startsWith('# Step ') ? (lines[1] ?? '') : firstLine(head);
}

async function lastStepResult(d: RenderDeps, f: FrameRecord): Promise<string> {
  const p = f.pending;
  if (!p || p.kind === 'first') return 'None (first cycle).';
  switch (p.kind) {
    case 'pop': {
      const c = await d.frames.get(p.child);
      const summary = (await d.frames.summary(c.id)) ?? '';
      const brief = briefFirstLine(await d.frames.head(c.id));
      let evidence = '';
      if (c.evidence) {
        const text = await readFile(join(d.runDir, c.evidence.path), 'utf8').catch(() => undefined);
        evidence = '\n' + (text?.trimEnd() ?? `Evidence: missing (${c.evidence.path})`);
      }
      if (c.verdict?.by === 'harness') {
        const why = c.verdict.reason.replace(/^auto-accept \(harness\): /, '');
        evidence += `\nAccepted by the harness (auto-accept): ${why}. No judge_step needed.`;
      }
      return (
        `Step ${c.id} (task ${c.task ?? 'none'}) outcome: ${c.outcome ?? 'failed'}; max context ${c.maxContextTokens}.\n` +
        `You pushed it to: ${brief}\n` +
        `Criteria you set:\n${c.contract?.criteria ?? 'none'}\n` +
        `Its report:\n${summary}\n` +
        `Its assessment:\n${c.assessment ?? 'none (stopped by the harness)'}\n` +
        `Files: ${c.files && c.files.length > 0 ? c.files.join(', ') : 'none'}` +
        evidence +
        (c.task ? '' : '\nUntasked handoff: no judge_step needed.')
      );
    }
    case 'trial':
      return 'A trial returned (questions mode only).';
    case 'nudge':
      return p.reason === 'tool_error'
        ? 'Your last frame-ending tool call was rejected. End this cycle with handoff (context inherit), complete_step, fail_step or escalate.'
        : 'Your last cycle ended without handoff (context inherit), complete_step, fail_step or escalate. End this cycle with one of them.';
    case 'answer': {
      const e = await d.escalations.get(p.escalation);
      return `User answer to ${e.id} (${firstLine(e.question)}):\n${e.answer ?? ''}`;
    }
    case 'resumed':
      return 'The run was resumed after an interruption. Check task status before continuing.';
    case 'overflow_retry': {
      const auto = (await d.frames.summary(f.id)) ?? '';
      return `Your last cycle hit the context limit and was stopped. Auto-summary:\n${auto}\nDo less per cycle: hand off reading (fresh, small), hand off smaller steps.`;
    }
  }
}

function taskTable(tasks: Task[]): string {
  const rows = tasks.slice(0, MAX_TASK_ROWS).map((t) => `| ${t.id} | ${t.status} | ${t.order} | ${t.title} |`);
  const lines = ['| id | status | order | title |', '|---|---|---|---|', ...rows];
  if (tasks.length > MAX_TASK_ROWS) lines.push(`+${tasks.length - MAX_TASK_ROWS} more (task_list)`);
  const count = (s: Task['status']) => tasks.filter((t) => t.status === s).length;
  lines.push(
    `Counts: new ${count('new')}, in-progress ${count('in-progress')}, blocked ${count('blocked')}, ` +
      `done ${count('done')}, discarded ${count('discarded')}`,
  );
  return lines.join('\n');
}

/**
 * The tokens F's conversation holds when the cycle message is appended: its anchor's context, or, for
 * a step frame before its first cycle ends (no anchor yet), the context of the parent anchor it forks from.
 */
async function contextUse(d: RenderDeps, f: FrameRecord): Promise<number> {
  if (f.anchor) return f.anchor.contextTokens;
  if (f.parent && forksParent(f)) return (await d.frames.get(f.parent)).anchor?.contextTokens ?? 0;
  return 0;
}

function budgetLines(f: FrameRecord, used: number, limits: { cap: number; soft: number; hard: number }): string[] {
  return [
    `Context use: ${used} of ${limits.cap} tokens (${Math.round((used / limits.cap) * 100)}% of the cap).`,
    `Anchor context ${f.anchor?.contextTokens ?? 0} tokens; soft ${limits.soft}; hard ${limits.hard}; cap ${limits.cap}.`,
  ];
}

/** `from line, read-only, small`: how a descent child was opened. */
export function descentTag(d: Partial<Descent> | undefined, tier: string): string {
  return `from ${descentFrom(d)}, ${descentReadOnly(d) ? 'read-only' : 'may change'}, ${tier}`;
}

async function childResult(d: RenderDeps, c: FrameRecord, withFor: boolean): Promise<string> {
  const desc = c.descent;
  if (c.answer) {
    const a = c.answer;
    const lines = [`${c.id} (${descentTag(desc, c.tier)}) answered for bet ${descentBet(desc)}`];
    if (withFor && desc?.for) lines.push(`For: ${desc.for}`);
    if (desc?.expect) lines.push(`You expected: ${desc.expect}`);
    lines.push('What happened:', ...a.happened.map((x) => `- ${x}`));
    if (a.surprise) lines.push(`Surprise: ${a.surprise}`);
    lines.push(`Left in the world: ${a.left}`);
    if (a.above) lines.push(`Matters above you: ${a.above}`);
    lines.push(`Ground: ${groundLabel(a.ground)}`);
    if (a.pointers.length > 0) lines.push('Pointers:', ...a.pointers.map((x) => `- ${x}`));
    return lines.join('\n');
  }
  const summary = (await d.frames.summary(c.id)) ?? '';
  return `${c.id} (${desc ? descentTag(desc, c.tier) : 'child'}) returned without an answer: outcome ${c.outcome ?? 'failed'}.\n${summary}`;
}

async function lastQuestionsResult(d: RenderDeps, f: FrameRecord): Promise<string> {
  const p = f.pending;
  if (!p || p.kind === 'first') return 'None (first cycle).';
  switch (p.kind) {
    case 'pop': {
      const c = await d.frames.get(p.child);
      return childResult(d, c, true);
    }
    case 'trial': {
      const t = f.trials?.find((x) => x.id === p.trial);
      if (!t) return `Trial ${p.trial}: record not found.`;
      const out = [`Trial ${t.id}: ${t.rivals.length} rivals for ${t.for}; their answers side by side.`];
      for (let i = 0; i < t.rivals.length; i++) {
        const id = t.children?.[i];
        out.push('', `### Rival ${i + 1}: ${t.rivals[i]?.bet}`);
        out.push(id ? await childResult(d, await d.frames.get(id), false) : 'no frame recorded');
      }
      out.push('', 'Look at what each made, put them side by side, and pick one, mix them, or drop them all.');
      return out.join('\n');
    }
    case 'nudge':
      return 'Your last cycle ended without descend, answer, fail_step or escalate. End this cycle with one of them.';
    case 'answer': {
      const e = await d.escalations.get(p.escalation);
      return `User answer to ${e.id} (${firstLine(e.question)}):\n${e.answer ?? ''}`;
    }
    case 'resumed':
      return 'The run was resumed after an interruption. Check your frame before continuing.';
    case 'overflow_retry': {
      const auto = (await d.frames.summary(f.id)) ?? '';
      return `Your last cycle hit the context limit and was stopped. Auto-summary:\n${auto}\nDo less per cycle: descend with a smaller bet.`;
    }
  }
}

/** The cycle message of a frame on a line of questions (DESCENT_SPEC): last result, the frame, the line. */
export async function renderQuestionsCycle(d: RenderDeps, f: FrameRecord): Promise<string> {
  const run = await d.run.load();
  const lead = run.config.lead ?? DEFAULT_CONFIG.lead;
  const maxDepth = (run.config.limits ?? DEFAULT_CONFIG.limits).maxDepth;
  const lastLevel = f.depth >= maxDepth;
  const limits = budgetLimits(run.config.budget);
  const goal = (await d.run.readText('goal.md')) ?? '';
  const out: string[] = [`# Cycle ${f.cycles + 1} — frame ${f.id}`, '## Last result', await lastQuestionsResult(d, f)];
  out.push('## Your frame');
  const st = f.state;
  if (st) {
    out.push(`Want: ${st.want}`, `Picture (${st.picture.length} of ${lead.maxFacts}):`);
    st.picture.forEach((x, i) => out.push(`${i + 1}. ${x}`));
    if (st.readings && st.readings.length > 0) out.push('Readings:', ...st.readings.map((x) => `- ${x}`));
    if (st.bar) out.push(`Bar: ${st.bar}`);
    if (st.row.length > 0) out.push('Row:', ...st.row.map((b) => `- ${b.name} (${b.standing}): ${b.why}`));
    if (st.assumptions.length > 0) out.push('Assumptions:', ...st.assumptions.map((x) => `- ${x.what} (check: ${x.check})`));
  } else {
    out.push('Not stated yet: state your frame (want, picture, row) before you descend.');
  }
  out.push('## Depth', depthText(f.depth, maxDepth));
  if (descentReadOnly(f.descent)) out.push('Read-only frame: you change nothing; children you open are read-only too.');
  out.push('## Line', await renderLine(d.frames, f.id, goal));
  if (f.restateDue) {
    out.push(
      '## Restate',
      `${f.restateDue} answered. Restate your frame (state) before you descend again: fold the answer into your picture, look again at every bet on your row and at your assumptions, then make the move worth most now. Your restatement replaces your row.`,
    );
  }
  out.push('## Budget', ...budgetLines(f, await contextUse(d, f), limits));
  out.push('## Next', lastLevel ? 'End this cycle with answer, fail_step or escalate.' : 'End this cycle with descend, answer, fail_step or escalate.');
  return out.join('\n') + '\n';
}

/**
 * `renderCycle(F)`: the message appended at the anchor each cycle. `Cycle <n>` is `F.cycles + 1`
 * (the engine increments `cycles` after the run). The auto-summary of an `overflow_retry` is read
 * from F's `summary.md`.
 */
export async function renderCycle(d: RenderDeps, f: FrameRecord): Promise<string> {
  const run = await d.run.load();
  const all = await d.tasks.list();
  const scoped =
    f.kind === 'step' && f.task ? all.filter((t) => t.id === f.task || t.parent === f.task) : f.kind === 'step' ? [] : all;
  const notes = await d.notes.index();
  const limits = budgetLimits(run.config.budget);

  const out: string[] = [`# Cycle ${f.cycles + 1} — frame ${f.id}`, '## Last step result', await lastStepResult(d, f)];
  if (f.awaitingVerdict && f.pending?.kind !== 'pop') {
    out.push(
      '## Awaiting your judgement',
      `Step ${f.awaitingVerdict} returned and is not judged. Call judge_step before complete_step or a further handoff.`,
    );
  }
  out.push('## Plan', (await d.run.readText('plan.md')) || 'No plan yet.');
  out.push('## Tasks', taskTable(scoped));
  out.push('## Notes');
  for (const n of notes.slice(0, MAX_NOTE_LINES)) out.push(`- ${n.path} — ${n.title}`);
  if (notes.length > MAX_NOTE_LINES) out.push(`+${notes.length - MAX_NOTE_LINES} more`);
  const used = await contextUse(d, f);
  const descent = run.config.descent ?? DEFAULT_CONFIG.descent;
  out.push('## Budget', ...budgetLines(f, used, limits));
  if (descent.mode === 'lazy') {
    const at = Math.floor(limits.cap * descent.pushAtFraction);
    out.push(`Push threshold: ${at} tokens (${Math.round(descent.pushAtFraction * 100)}% of the cap).`);
  }
  out.push('## Next');
  if (f.next) out.push(`Your breadcrumb: ${f.next}`);
  if (f.awaitingVerdict) out.push(`Judge ${f.awaitingVerdict} first (judge_step).`);
  const firstCycle = !f.pending || f.pending.kind === 'first';
  if (f.kind === 'root' && firstCycle && all.length === 0) {
    out.push(
      descent.mode === 'lazy'
        ? 'No tasks exist. Create the tasks for the goal (task_create) and write the plan (plan_write), then work them.'
        : 'No tasks exist. Push a planning step that creates tasks (task_create) and writes the plan (plan_write).',
    );
    if (run.input.kind === 'file') out.push(`The plan file is at ${d.runDir}/input.md.`);
  }
  out.push('End this cycle with handoff (context inherit), complete_step, fail_step or escalate.');
  return out.join('\n') + '\n';
}
