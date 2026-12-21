import { z } from 'zod';
import { renderAnswer, renderDescentHead, renderLine } from '../engine/render.ts';
import type { ToolContext, ToolDef, ToolResult } from '../provider.ts';
import type { Answer, FrameState, Way } from '../store/frame-store.ts';
import { createLineLog } from '../store/line-log.ts';
import { estimateTokens } from '../tokens.ts';
import { defineTool, fail, isoStamp, limitsOf, ok, resolveRef, wrap, type ToolDeps } from './deps.ts';
import { BREADCRUMB_MAX_TOKENS, overCap } from './frame-tools.ts';
import { runReadOnlyChild } from './inquire-tool.ts';

export { renderAnswer };

const wayEnum = z.enum(['look', 'try', 'make']);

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
  way: Way;
  tier?: 'small' | 'medium' | 'large';
  scope?: string;
  refs?: string[];
}

/** `descend`: opens one child for one question; ends the frame. */
export function descendTool(deps: ToolDeps): ToolDef {
  return defineTool({
    name: 'descend',
    description:
      'Open a child for one question. question: what you need answered. use: what the answer will be used for (the decision or step it unlocks). ' +
      'way: look (read the material and report), try (a throwaway experiment; only what it showed is kept) or make (produce a real increment; the harness commits it). ' +
      'tier: small, medium or large (the strongest and most expensive). scope: where to look. refs: files the child needs. ' +
      'It ends your cycle; the answer opens your next one. State your frame first, and restate it after each answer before you descend again.',
    schema: {
      question: z.string().min(1),
      use: z.string().min(1),
      way: wayEnum,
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
      if (a.way !== 'look' && caller.depth + 1 > deps.config.limits.maxDepth) {
        return fail(`maximum depth ${deps.config.limits.maxDepth} reached; answer or fail_step`);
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
      const goal = (await deps.run.readText('goal.md')) ?? '';
      const line = await renderLine(deps.frames, caller.id, goal);
      const abs = resolved as string[];

      if (a.way !== 'look') {
        if (caller.depth + 1 > deps.config.limits.maxDepth) {
          return fail(`maximum depth ${deps.config.limits.maxDepth} reached; answer or fail_step`);
        }
        if (caller.anchor && caller.anchor.contextTokens >= limitsOf(deps).soft) {
          return fail('frame anchor too large; answer or fail_step');
        }
        await deps.frames.setIntent(caller.id, {
          kind: 'descend',
          question: a.question,
          use: a.use,
          way: a.way,
          ...(a.tier ? { tier: a.tier } : {}),
          ...(a.scope ? { scope: a.scope } : {}),
          refs: abs,
          line,
        });
        return ok('recorded');
      }

      if (!deps.runFresh) return fail('look is not available');
      const max = deps.config.limits.maxFrames;
      if ((await deps.frames.list()).length >= max) return fail(`frame limit reached (${max})`);
      const tier = a.tier ?? deps.config.lead.inquiryTiers.survey;
      const descent = { question: a.question, use: a.use, way: 'look' as const };
      const head = (id: string) => renderDescentHead({
        frameId: id,
        depth: caller.depth + 1,
        parent: caller.id,
        line,
        question: a.question,
        use: a.use,
        way: 'look',
        ...(a.scope ? { scope: a.scope } : {}),
        refs: abs,
      });
      const { child, r } = await runReadOnlyChild(deps, { ...(ctx as ToolContext), runDir: runDirOf(deps, ctx) }, caller, {
        head,
        tier,
        mode: 'look',
        extra: { descent },
      });
      const ai = await deps.frames.intent(child.id);
      const answer: Answer | undefined =
        ai?.kind === 'answer'
          ? { facts: ai.facts, pointers: ai.pointers, ...(ai.reframe ? { reframe: ai.reframe } : {}), ...(ai.way ? { way: ai.way } : {}) }
          : undefined;
      const updated = answer ? await deps.frames.update(child.id, { answer }) : child;
      const log = createLineLog(runDirOf(deps, ctx), () => isoStamp(deps));
      await deps.events.append({ type: 'descent', frame: caller.id, child: child.id, way: 'look', tier });
      await deps.events.append({
        type: 'answer',
        frame: child.id,
        parent: caller.id,
        way: answer?.way ?? 'look',
        facts: answer?.facts.length ?? 0,
        pointers: answer?.pointers.length ?? 0,
        outcome: r.outcome,
      });
      await log.descent(caller.id, child.id, descent, tier);
      await log.returned(updated, r.outcome, r.summary);
      await deps.frames.setIntent(caller.id, {
        kind: 'descend',
        question: a.question,
        use: a.use,
        way: 'look',
        tier,
        ...(a.scope ? { scope: a.scope } : {}),
        refs: abs,
        line,
        child: child.id,
      });
      return ok(`${child.id} answered; your cycle ends and the answer opens your next cycle`);
    }),
  });
}

interface AnswerArgs {
  facts: string[];
  pointers?: string[];
  reframe?: string;
  way?: Way;
}

/** `answer`: returns from the frame with facts and pointers; ends the frame. */
export function answerTool(deps: ToolDeps): ToolDef {
  const lead = deps.config.lead;
  return defineTool({
    name: 'answer',
    description:
      'Return from this frame: facts (a few plain statements that matter for what the answer is used for), pointers (where the detail lives: files, commits, reports), ' +
      'reframe (anything that changes the picture above, optional), way (look, try or make, when another way fitted better than expected). Your context is discarded with the return.',
    schema: {
      facts: z.array(z.string().min(1)).min(1),
      pointers: z.array(z.string().min(1)).optional(),
      reframe: z.string().min(1).optional(),
      way: wayEnum.optional(),
    },
    endsFrame: true,
    handler: wrap(deps, 'answer', async (a: AnswerArgs, ctx): Promise<ToolResult> => {
      const frame = await deps.frames.get(ctx.frameId);
      if (frame.kind === 'delegate' && !frame.descent) return fail('answer is for frames on a line of questions');
      if (!Array.isArray(a.facts) || a.facts.length === 0 || a.facts.some((f) => !f || !f.trim())) {
        return fail('answer needs at least one non-empty fact');
      }
      if (a.facts.length > lead.maxFacts) {
        return fail(`too many facts: ${a.facts.length}, max ${lead.maxFacts}; merge them into fewer statements and call answer again`);
      }
      const answer: Answer = {
        facts: a.facts,
        pointers: a.pointers ?? [],
        ...(a.reframe ? { reframe: a.reframe } : {}),
        ...(a.way ? { way: a.way } : {}),
      };
      const tokens = estimateTokens(renderAnswer(answer));
      if (tokens > lead.reportMaxTokens) return fail(`answer too long: ${tokens} tokens, max ${lead.reportMaxTokens}`);
      await deps.frames.setIntent(ctx.frameId, { kind: 'answer', ...answer });
      return ok('recorded');
    }),
  });
}
