import { z } from 'zod';
import { join } from 'node:path';
import { renderAnswer, renderLine } from '../engine/render.ts';
import type { ToolDef, ToolResult } from '../provider.ts';
import { descentReadOnly, type Answer, type DescentFrom, type FrameState } from '../store/frame-store.ts';
import { createLineLog } from '../store/line-log.ts';
import { estimateTokens } from '../tokens.ts';
import { defineTool, fail, isoStamp, limitsOf, ok, resolveRef, wrap, type ToolDeps } from './deps.ts';
import { BREADCRUMB_MAX_TOKENS, overCap } from './frame-tools.ts';

export { renderAnswer };

/** The newest facts: those not in the previous state (at most 2), else the last fact, else none. */
export function newestFacts(prev: string[], facts: string[]): string[] {
  const fresh = facts.filter((f) => !prev.includes(f));
  if (fresh.length > 0) return fresh.slice(-2);
  return facts.length > 0 ? [facts[facts.length - 1] as string] : [];
}

const runDirOf = (deps: ToolDeps, ctx: { runDir: string }): string => deps.runDir || ctx.runDir;

function renderState(want: string, facts: string[], open: string[], now?: string): string {
  return [`Want: ${want}`, ...facts.map((f) => `- ${f}`), ...open.map((q) => `? ${q}`), ...(now ? [`Now: ${now}`] : [])].join('\n');
}

interface StateArgs {
  want: string;
  facts: string[];
  open?: string[];
  now?: string;
}

/** `state`: records the frame's want, facts and open questions. Does not end the frame. */
export function stateTool(deps: ToolDeps): ToolDef {
  const lead = deps.config.lead;
  const open = lead.openQuestions;
  return defineTool({
    name: 'state',
    description:
      'Record your frame: want (what this frame is trying to get or find out), facts (what is established and matters to the want, at most ' +
      `${lead.maxFacts}; merge older ones), ` +
      (open ? 'open (what you do not know yet and may need; unordered, not a commitment), ' : '') +
      'now (what you will do next, optional). Call it again to restate; it replaces the previous state. You must restate after an answer returns before you descend again.',
    schema: {
      want: z.string().min(1),
      facts: z.array(z.string().min(1)),
      ...(open ? { open: z.array(z.string().min(1)).optional() } : {}),
      now: z.string().min(1).optional(),
    },
    endsFrame: false,
    handler: wrap(deps, 'state', async (a: StateArgs, ctx): Promise<ToolResult> => {
      const frame = await deps.frames.get(ctx.frameId);
      if (frame.kind === 'delegate') return fail('fresh children do not keep a frame');
      if (!a.want || !a.want.trim()) return fail('want is empty; say what this frame is trying to get or find out');
      if (!Array.isArray(a.facts) || a.facts.some((f) => !f || !f.trim())) return fail('facts must be non-empty statements');
      if ((a.open ?? []).some((q) => !q || !q.trim())) return fail('open questions must be non-empty');
      if (a.facts.length > lead.maxFacts) {
        return fail(`too many facts: ${a.facts.length}, max ${lead.maxFacts}; merge older facts into fewer statements and call state again`);
      }
      const openList = open ? (a.open ?? []) : [];
      const problem =
        overCap('want', a.want, BREADCRUMB_MAX_TOKENS) ??
        (a.now ? overCap('now', a.now, BREADCRUMB_MAX_TOKENS) : undefined) ??
        overCap('state', renderState(a.want, a.facts, openList, a.now), deps.config.distill.planMaxTokens);
      if (problem) return fail(problem);
      const prev = frame.state;
      const state: FrameState = {
        want: a.want,
        facts: a.facts,
        open: openList,
        ...(a.now ? { now: a.now } : {}),
        newest: newestFacts(prev?.facts ?? [], a.facts),
        version: (prev?.version ?? 0) + 1,
        at: isoStamp(deps),
      };
      const restated = frame.restateDue !== undefined;
      await deps.frames.update(frame.id, { state, restateDue: undefined });
      await createLineLog(runDirOf(deps, ctx), () => isoStamp(deps)).state(frame.id, state, open, frame.restateDue);
      await deps.events.append({
        type: 'state',
        frame: frame.id,
        version: state.version,
        facts: state.facts.length,
        open: state.open.length,
        restated,
      });
      return ok(`recorded (v${state.version})`);
    }),
  });
}

interface DescendArgs {
  question: string;
  use: string;
  from?: DescentFrom;
  readOnly?: boolean;
  tier?: 'small' | 'medium' | 'large';
  scope?: string;
  refs?: string[];
}

/** `descend`: opens one child for one question; ends the frame. */
export function descendTool(deps: ToolDeps): ToolDef {
  return defineTool({
    name: 'descend',
    description:
      'Open a child for one question. question: what you need answered; it must be narrower than your own question, and if you would hand your whole question down, do the work yourself. ' +
      'use: what the answer will be used for (the decision or step it unlocks). ' +
      'from: line (default; the child gets the line above it and the question, nothing else) or context (the child gets a fork of your context, for when your understanding cannot be cheaply written down). ' +
      'readOnly: true opens a child that reads and reports and changes nothing (default false: the child may build, run and change; the harness commits the work tree when it answers). ' +
      'tier: small, medium or large; it picks the model only, by how hard the question is and by cost. The child runs on the medium model unless you pass a tier: choose large when the question is hard to reason about, small for simple lookups. scope: where to read. refs: files the child needs. ' +
      'It ends your cycle; the answer opens your next one. State your frame first, and restate it after each answer before you descend again.',
    schema: {
      question: z.string().min(1),
      use: z.string().min(1),
      from: z.enum(['line', 'context']).optional(),
      readOnly: z.boolean().optional(),
      tier: z.enum(['small', 'medium', 'large']).optional(),
      scope: z.string().optional(),
      refs: z.array(z.string()).optional(),
    },
    endsFrame: true,
    handler: wrap(deps, 'descend', async (a: DescendArgs, ctx): Promise<ToolResult> => {
      if (!a.question || !a.question.trim()) return fail('question is empty; say what you need answered');
      if (!a.use || !a.use.trim()) return fail('use is empty; say what the answer will be used for');
      const caller = await deps.frames.get(ctx.frameId);
      if (caller.kind === 'delegate') return fail('fresh children cannot descend');
      if (!caller.state) return fail('state your frame first (state: want, facts, open questions), then descend');
      if (caller.restateDue) {
        return fail(
          `restate your frame first: ${caller.restateDue} answered and you have not restated since. Call state, then descend; a second descent without a restatement is refused`,
        );
      }
      const d = deps.config.distill;
      const problem =
        overCap('question', a.question, BREADCRUMB_MAX_TOKENS) ??
        overCap('use', a.use, BREADCRUMB_MAX_TOKENS) ??
        (a.scope ? overCap('scope', a.scope, d.briefMaxTokens) : undefined);
      if (problem) return fail(problem);
      const refs = a.refs ?? [];
      const workdir = (await deps.run.load()).workdir;
      const resolved = refs.map((r) => resolveRef(runDirOf(deps, ctx), workdir, r));
      const missing = refs.filter((_, i) => resolved[i] === undefined);
      if (missing.length > 0) return fail(`refs not found: ${missing.join(', ')}`);
      if (caller.depth + 1 > deps.config.limits.maxDepth) {
        return fail(`maximum depth ${deps.config.limits.maxDepth} reached; you are on the last level: answer your question yourself (or fail_step)`);
      }
      const callerReadOnly = descentReadOnly(caller.descent);
      if (callerReadOnly && a.readOnly === false) {
        return fail('this frame is read-only; its children are read-only too');
      }
      const readOnly = callerReadOnly || a.readOnly === true;
      const from: DescentFrom = a.from ?? 'line';
      if (from === 'context' && caller.anchor && caller.anchor.contextTokens >= limitsOf(deps).soft) {
        return fail('frame anchor too large; answer or fail_step');
      }
      const goal = (await deps.run.readText('goal.md')) ?? '';
      const line = await renderLine(deps.frames, caller.id, goal);
      await deps.frames.setIntent(caller.id, {
        kind: 'descend',
        question: a.question,
        use: a.use,
        from,
        readOnly,
        ...(a.tier ? { tier: a.tier } : {}),
        ...(a.scope ? { scope: a.scope } : {}),
        refs: resolved as string[],
        line,
      });
      return ok('recorded');
    }),
  });
}

interface AnswerArgs {
  facts: string[];
  pointers?: string[];
  reframe?: string;
  left: string;
}

/** `answer`: returns from the frame with facts and pointers; ends the frame. */
export function answerTool(deps: ToolDeps): ToolDef {
  const lead = deps.config.lead;
  return defineTool({
    name: 'answer',
    description:
      `Return from this frame: facts (a few plain statements that matter for what the answer is used for, at most ${lead.maxAnswerFacts}; write longer detail to a report file and put its path in pointers), ` +
      'pointers (where the detail lives: files, commits, reports), ' +
      'reframe (anything that changes the picture above, optional), ' +
      'left (what you left in the world: "nothing", or the increment that stays). Your context is discarded with the return.',
    schema: {
      facts: z.array(z.string().min(1)).min(1),
      pointers: z.array(z.string().min(1)).optional(),
      reframe: z.string().min(1).optional(),
      left: z.string().min(1),
    },
    endsFrame: true,
    handler: wrap(deps, 'answer', async (a: AnswerArgs, ctx): Promise<ToolResult> => {
      const frame = await deps.frames.get(ctx.frameId);
      if (frame.kind === 'delegate') return fail('answer is for frames on a line of questions');
      if (!Array.isArray(a.facts) || a.facts.length === 0 || a.facts.some((f) => !f || !f.trim())) {
        return fail('answer needs at least one non-empty fact');
      }
      if (a.facts.length > lead.maxAnswerFacts) {
        const report = join(runDirOf(deps, ctx), 'scratch', ctx.frameId, 'report.md');
        return fail(
          `too many facts: ${a.facts.length}, max ${lead.maxAnswerFacts}. Keep the ${lead.maxAnswerFacts} that matter most for what the answer is used for; write the rest to a report file (${report}) and add its path to pointers, then call answer again.`,
        );
      }
      if (typeof a.left !== 'string' || !a.left.trim()) {
        return fail('say what you left in the world (left): nothing, or the increment that stays');
      }
      const answer: Answer = {
        facts: a.facts,
        pointers: a.pointers ?? [],
        ...(a.reframe ? { reframe: a.reframe } : {}),
        left: a.left,
      };
      const tokens = estimateTokens(renderAnswer(answer));
      if (tokens > lead.reportMaxTokens) return fail(`answer too long: ${tokens} tokens, max ${lead.reportMaxTokens}`);
      await deps.frames.setIntent(ctx.frameId, { kind: 'answer', ...answer, left: a.left });
      return ok('recorded');
    }),
  });
}
