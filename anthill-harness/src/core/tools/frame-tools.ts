import { z } from 'zod';
import { renderCharter } from '../engine/render.ts';
import type { Tier, ToolDef, ToolResult } from '../provider.ts';
import type { Charter, Criterion, FrameRecord, Verdict } from '../store/frame-store.ts';
import { estimateTokens } from '../tokens.ts';
import { defineTool, fail, firstLine, limitsOf, ok, resolveRef, wrap, type ToolDeps } from './deps.ts';

/** Max tokens of a breadcrumb (`next`, `then`). */
export const BREADCRUMB_MAX_TOKENS = 400;

export function overCap(label: string, text: string, max: number): string | undefined {
  const tokens = estimateTokens(text);
  return tokens > max ? `${label} too long: ${tokens} tokens, max ${max}` : undefined;
}

export const criterionSchema = z
  .object({
    text: z.string().min(1),
    check: z.string().min(1).optional(),
    paths: z.array(z.string().min(1)).optional(),
  })
  .strict();

/** The criteria list as the one text the step head and the pop message show. */
export function renderCriteria(items: Criterion[]): string {
  return items
    .map((i) => {
      const out = [`- ${i.text}`];
      if (i.check) out.push(`  check: \`${i.check}\``);
      if (i.paths && i.paths.length > 0) out.push(`  depends on: ${i.paths.join(', ')}`);
      return out.join('\n');
    })
    .join('\n');
}

export function gate(frame: FrameRecord): ToolResult | undefined {
  return frame.awaitingVerdict ? fail(`judge step ${frame.awaitingVerdict} first (judge_step)`) : undefined;
}

const charterSchema = z.object({
  intent: z.string(),
  criteria: z.array(z.string()),
  values: z.array(z.string()),
  baseline: z.string().optional(),
  scope: z.string().optional(),
});

export function completeStepTool(deps: ToolDeps): ToolDef {
  return defineTool({
    name: 'complete_step',
    description:
      'End this frame and return to your parent. Root and step frames must give an assessment against their criteria. ' +
      'The background frame gives summary (distilled background), charter (goal definition) and next (root\'s first breadcrumb).',
    schema: {
      outcome: z.enum(['done', 'partial', 'blocked']),
      summary: z.string().min(1),
      files: z.array(z.string()).optional(),
      assessment: z.string().optional(),
      charter: charterSchema.optional(),
      next: z.string().optional(),
    },
    endsFrame: true,
    handler: wrap(
      deps,
      'complete_step',
      async (
        a: {
          outcome: 'done' | 'partial' | 'blocked';
          summary: string;
          files?: string[];
          assessment?: string;
          charter?: Charter;
          next?: string;
        },
        ctx,
      ) => {
        const frame = await deps.frames.get(ctx.frameId);
        if (frame.kind === 'delegate') return fail('delegate frames finish with report');
        const g = gate(frame);
        if (g) return g;
        const d = deps.config.distill;
        const isBackground = frame.kind === 'background';
        if (frame.kind === 'root' && a.outcome !== 'done') return fail('root frame: use fail_step');
        if (!isBackground && (a.charter || a.next !== undefined)) {
          return fail('charter and next are only for the background frame');
        }
        if (!isBackground && !a.assessment?.trim()) {
          return fail('assessment required: each success criterion met or not met, with evidence');
        }
        if (isBackground) {
          if (!a.charter || a.charter.criteria.length === 0) {
            return fail('background frame: charter with at least one success criterion required');
          }
          if (!a.next?.trim()) return fail("background frame: next (the root's first breadcrumb) required");
        }
        const problem =
          overCap('summary', a.summary, isBackground ? d.backgroundMaxTokens : d.summaryMaxTokens) ??
          (a.assessment ? overCap('assessment', a.assessment, d.summaryMaxTokens) : undefined) ??
          (a.charter ? overCap('charter', renderCharter(a.charter), d.planMaxTokens) : undefined) ??
          (a.next ? overCap('next', a.next, BREADCRUMB_MAX_TOKENS) : undefined);
        if (problem) return fail(problem);
        await deps.frames.setIntent(ctx.frameId, {
          kind: 'complete',
          outcome: a.outcome,
          summary: a.summary,
          files: a.files ?? [],
          assessment: a.assessment,
          charter: a.charter,
          next: a.next,
        });
        return ok('recorded');
      },
    ),
  });
}

export function failStepTool(deps: ToolDeps): ToolDef {
  return defineTool({
    name: 'fail_step',
    description: 'End this frame as failed, with the reason. Allowed while a step is awaiting judgement.',
    schema: { reason: z.string().min(1) },
    endsFrame: true,
    handler: wrap(deps, 'fail_step', async (a: { reason: string }, ctx) => {
      const problem = overCap('reason', a.reason, deps.config.distill.summaryMaxTokens);
      if (problem) return fail(problem);
      await deps.frames.setIntent(ctx.frameId, { kind: 'fail', reason: a.reason });
      return ok('recorded');
    }),
  });
}

export function escalateTool(deps: ToolDeps): ToolDef {
  return defineTool({
    name: 'escalate',
    description:
      'Ask the user a question when the goal cannot proceed without a decision, or when you are blocked by the harness or the environment. The run pauses until it is answered.',
    schema: { question: z.string().min(1), context: z.string(), options: z.array(z.string()).optional() },
    endsFrame: true,
    handler: wrap(deps, 'escalate', async (a: { question: string; context: string; options?: string[] }, ctx) => {
      const id = await deps.escalations.create({
        frame: ctx.frameId,
        question: a.question,
        context: a.context,
        options: a.options ?? [],
      });
      await deps.frames.setIntent(ctx.frameId, { kind: 'escalate', escalation: id });
      return ok('recorded');
    }),
  });
}

export function judgeStepTool(deps: ToolDeps): ToolDef {
  return defineTool({
    name: 'judge_step',
    description:
      'Judge the tasked child that just returned against the criteria you set: accept, rework or reject. Required before complete_step or a further handoff (a fresh handoff without a task is allowed).',
    schema: {
      child: z.string(),
      verdict: z.enum(['accept', 'rework', 'reject']),
      reason: z.string().min(1),
    },
    endsFrame: false,
    handler: wrap(deps, 'judge_step', async (a: { child: string; verdict: Verdict; reason: string }, ctx) => {
      const caller = await deps.frames.get(ctx.frameId);
      if (!caller.awaitingVerdict) return fail('no step is awaiting judgement');
      if (caller.awaitingVerdict !== a.child) {
        return fail(`wrong child: ${a.child}; the step awaiting judgement is ${caller.awaitingVerdict}`);
      }
      const problem = overCap('reason', a.reason, deps.config.distill.summaryMaxTokens);
      if (problem) return fail(problem);
      const child = await deps.frames.get(a.child);
      const content = await applyVerdict(deps, { caller: caller.id, child, verdict: a.verdict, reason: a.reason });
      if (child.task && deps.onTaskDone) {
        const t = await deps.tasks.get(child.task).catch(() => undefined);
        if (t?.status === 'done') await deps.onTaskDone();
      }
      return ok(content);
    }),
  });
}

/** Record a verdict on a step: the child's verdict, the parent's gate, the task patch and the
 *  events. Shared by `judge_step` and the harness auto-accept. Returns the tool result text. */
export async function applyVerdict(
  st: Pick<ToolDeps, 'frames' | 'tasks' | 'events'>,
  o: { caller: string; child: FrameRecord; verdict: Verdict; reason: string; by?: 'harness' },
): Promise<string> {
  const { child } = o;
  const actor = o.by ?? o.caller;
  await st.frames.update(child.id, { verdict: { kind: o.verdict, reason: o.reason, ...(o.by ? { by: o.by } : {}) } });
  await st.frames.update(o.caller, { awaitingVerdict: undefined });
  let content = 'recorded';
  if (child.task) {
    const line = firstLine(o.reason);
    const patch =
      o.verdict === 'accept'
        ? child.outcome === 'done'
          ? { status: 'done' as const }
          : { appendLog: `accepted ${child.outcome ?? 'unknown'}: ${line}` }
        : o.verdict === 'rework'
          ? { status: 'in-progress' as const, appendLog: `rework: ${line}` }
          : { status: 'blocked' as const, appendLog: `rejected: ${line}` };
    const t = await st.tasks.update(child.task, patch, actor);
    if ('status' in patch) {
      await st.events.append({ type: 'task', frame: o.caller, id: t.id, status: t.status, by: actor });
    }
    content = `${t.id} ${t.status}`;
  }
  await st.events.append({
    type: 'judge',
    frame: o.caller,
    child: child.id,
    task: child.task,
    verdict: o.verdict,
    ...(o.by ? { by: o.by } : {}),
  });
  return content;
}
