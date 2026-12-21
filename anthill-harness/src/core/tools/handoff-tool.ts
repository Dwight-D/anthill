import { z } from 'zod';
import { isoSeconds, systemClock } from '../clock.ts';
import { delegateLimits } from '../engine/budget.ts';
import { renderFreshHead, renderFreshResult } from '../engine/render.ts';
import type { Tier, ToolDef, ToolResult } from '../provider.ts';
import type { Criterion, FrameRecord } from '../store/frame-store.ts';
import { createMapStore } from '../store/map-store.ts';
import { defineTool, fail, firstLine, limitsOf, ok, resolveRef, wrap, type ToolDeps } from './deps.ts';
import { BREADCRUMB_MAX_TOKENS, criterionSchema, gate, overCap, renderCriteria } from './frame-tools.ts';

interface HandoffArgs {
  context: 'inherit' | 'fresh';
  brief: string;
  tier?: Tier;
  task?: string;
  criteria?: string | Criterion[];
  next?: string;
  then?: string;
  refs?: string[];
  concepts?: string[];
}

const DESCRIPTION =
  'Hand work to a child on a tier you choose (small, medium, large: the strongest and most expensive). ' +
  'context inherit: an on-stack step that forks from your head; it ends your cycle, your current work leaves your context and you resume at your head with the child\'s result (give criteria, next, then). ' +
  'context fresh: an off-stack subagent that sees only the brief, refs, criteria and next; its result returns here and your cycle continues. ' +
  'With a task the child\'s work is judged (judge_step, with the harness evidence) and committed as that task on accept; give criteria. ' +
  'Without a task it returns a summary only: no judging, no commit. ' +
  'Use fresh, no task, tier small for bulk reading, searching and summarising: it keeps your context lean. ' +
  'criteria may be a list; give a criterion a check command when a command can verify it. ' +
  'concepts names entries of your concept map: their summaries and pointers go into the child\'s brief.';

/**
 * The `handoff` tool (§6.2): `context inherit` records a push intent (the engine attaches an
 * on-stack step child); `context fresh` runs an off-stack child inside the handler. A task makes the
 * child judged and committed; without one it returns a summary only.
 */
export function handoffTool(deps: ToolDeps): ToolDef {
  return defineTool({
    name: 'handoff',
    description: DESCRIPTION,
    schema: {
      context: z.enum(['inherit', 'fresh']),
      brief: z.string().min(1),
      tier: z.enum(['small', 'medium', 'large']).optional(),
      task: z.string().optional(),
      criteria: z.union([z.string().min(1), z.array(criterionSchema).min(1)]).optional(),
      next: z.string().min(1).optional(),
      then: z.string().min(1).optional(),
      refs: z.array(z.string()).optional(),
      concepts: z.array(z.string()).optional(),
    },
    endsFrame: true,
    handler: wrap(deps, 'handoff', async (a: HandoffArgs, ctx): Promise<ToolResult> => {
      const frame = await deps.frames.get(ctx.frameId);
      if (frame.kind === 'delegate') return fail('fresh children cannot hand off');
      const tasked = a.task !== undefined;
      const inherit = a.context === 'inherit';
      if (frame.kind === 'background' && (inherit || tasked)) {
        return fail(
          'the background frame surveys and writes the charter; the root does the work. End with complete_step (summary, charter, next); only an untasked fresh handoff (a read or survey) is allowed here',
        );
      }
      if (inherit || tasked) {
        const g = gate(frame);
        if (g) return g;
      }
      if (inherit && (a.criteria === undefined || a.next === undefined || a.then === undefined)) {
        return fail('inherit handoff needs criteria, next and then');
      }
      if (tasked && a.criteria === undefined) return fail('a tasked handoff needs criteria: the verdict judges by them');
      const d = deps.config.distill;
      const items = a.criteria === undefined || typeof a.criteria === 'string' ? undefined : a.criteria;
      const criteriaText =
        a.criteria === undefined ? undefined : typeof a.criteria === 'string' ? a.criteria : renderCriteria(a.criteria);
      const checkCount = items ? items.filter((i) => i.check).length : 0;
      if (checkCount > deps.config.judge.maxChecks) {
        return fail(`too many checks: ${checkCount}, max ${deps.config.judge.maxChecks}`);
      }
      const problem =
        overCap('brief', a.brief, d.briefMaxTokens) ??
        (criteriaText !== undefined ? overCap('criteria', criteriaText, d.briefMaxTokens) : undefined) ??
        (a.next !== undefined ? overCap('next', a.next, BREADCRUMB_MAX_TOKENS) : undefined) ??
        (a.then !== undefined ? overCap('then', a.then, BREADCRUMB_MAX_TOKENS) : undefined);
      if (problem) return fail(problem);
      if (inherit) {
        if (frame.depth + 1 > deps.config.limits.maxDepth) {
          return fail(`maximum depth ${deps.config.limits.maxDepth} reached; complete_step or fail_step`);
        }
        if (frame.anchor && frame.anchor.contextTokens >= limitsOf(deps).soft) {
          return fail('frame anchor too large; complete_step or fail_step');
        }
      }
      if (a.task) {
        const t = await deps.tasks.get(a.task).catch(() => undefined);
        if (!t) return fail(`unknown task: ${a.task}`);
        if (t.status === 'done') return fail(`task ${a.task} is already done`);
      }
      const refs = a.refs ?? [];
      const workdir = (await deps.run.load()).workdir;
      const resolved = refs.map((r) => resolveRef(ctx.runDir, workdir, r));
      const missing = refs.filter((_, i) => resolved[i] === undefined);
      if (missing.length > 0) return fail(`refs not found: ${missing.join(', ')}`);
      const concepts = a.concepts ?? [];
      if (concepts.length > 0) {
        const unknown = await createMapStore(ctx.runDir).unknown(concepts);
        if (unknown.length > 0) return fail(`unknown concepts: ${unknown.join(', ')}`);
      }

      if (inherit) {
        await deps.frames.setIntent(ctx.frameId, {
          kind: 'push',
          brief: a.brief,
          task: a.task,
          criteria: criteriaText as string,
          ...(items ? { items } : {}),
          next: a.next as string,
          then: a.then as string,
          refs,
          ...(a.tier ? { tier: a.tier } : {}),
          ...(concepts.length > 0 ? { concepts } : {}),
        });
        return ok('recorded');
      }
      return runFreshChild(deps, frame, a, { criteriaText, items, refs: resolved as string[] }, ctx);
    }),
  });
}

async function runFreshChild(
  deps: ToolDeps,
  caller: FrameRecord,
  a: HandoffArgs,
  c: { criteriaText: string | undefined; items: Criterion[] | undefined; refs: string[] },
  ctx: Parameters<NonNullable<ToolDef['handler']>>[1],
): Promise<ToolResult> {
  const { config } = deps;
  if (!deps.runFresh) return fail('fresh handoff is not available');
  const max = config.limits.maxFrames;
  if ((await deps.frames.list()).length >= max) {
    return fail(`frame limit reached (${max}); finish the work without a fresh handoff`);
  }
  const stamp = deps.stamp ?? (() => isoSeconds(systemClock.now()));
  let taskInfo: { id: string; title: string; path: string; summary: string; acceptance: string } | undefined;
  let taskConcepts: string[] | undefined;
  if (a.task) {
    const t = await deps.tasks.get(a.task);
    taskConcepts = t.concepts;
    taskInfo = { id: t.id, title: t.title, path: await deps.tasks.path(t.id), summary: t.summary, acceptance: t.acceptance };
  }
  const conceptNames = [...new Set([...(a.concepts ?? []), ...(taskConcepts ?? [])])];
  const head = renderFreshHead({
    brief: a.brief,
    ...(conceptNames.length > 0 ? { concepts: await createMapStore(ctx.runDir).describe(conceptNames) } : {}),
    refs: c.refs,
    ...(a.next ? { next: a.next } : {}),
    ...(c.criteriaText ? { criteria: c.criteriaText } : {}),
    ...(taskInfo ? { task: taskInfo } : {}),
  });
  let child = await deps.frames.create(
    {
      kind: 'delegate',
      depth: caller.depth + 1,
      parent: caller.id,
      tier: a.tier ?? config.models.frame,
      role: 'worker',
      status: 'running',
      cycles: 0,
      nudges: 0,
      consecutiveOverflows: 0,
      maxContextTokens: 0,
      requests: 0,
      ...(a.task ? { task: a.task } : {}),
      ...(c.criteriaText
        ? { contract: { criteria: c.criteriaText, ...(c.items ? { items: c.items } : {}) } }
        : {}),
    },
    head,
  );
  await deps.events.append({
    type: 'frame_start',
    frame: child.id,
    kind: 'delegate',
    parent: caller.id,
    depth: child.depth,
    tier: child.tier,
    role: 'worker',
    cap: delegateLimits(config.budget).cap,
    task: a.task,
  });
  if (a.task) {
    const t = await deps.tasks.update(a.task, { status: 'in-progress', frame: child.id }, caller.id);
    await deps.events.append({ type: 'task', frame: caller.id, id: t.id, status: t.status, by: caller.id });
    const baseline = await deps.steps?.baseline();
    if (baseline) child = await deps.frames.update(child.id, { baseline });
  }

  const r = await deps.runFresh(child, head, ctx);
  const status: FrameRecord['status'] =
    r.outcome === 'done' || r.outcome === 'partial' || r.outcome === 'blocked' ? 'done' : r.outcome;
  child = await deps.frames.update(child.id, {
    status,
    outcome: r.outcome,
    files: r.files,
    requests: r.requests,
    maxContextTokens: r.maxContextTokens,
    endedAt: stamp(),
  });
  await deps.frames.setSummary(child.id, r.summary);
  if (a.task) {
    const line = firstLine(r.summary);
    if (r.outcome === 'done') {
      await deps.tasks.update(
        a.task,
        { appendEvidence: r.summary, appendLog: `completed by ${child.id}; awaiting verdict` },
        child.id,
      );
    } else if (r.outcome === 'partial') {
      await deps.tasks.update(a.task, { appendLog: `partial: ${line}` }, child.id);
    } else {
      await deps.tasks.update(a.task, { status: 'blocked', appendLog: line }, child.id);
    }
  }
  await deps.events.append({
    type: 'delegate',
    frame: caller.id,
    child: child.id,
    tier: child.tier,
    outcome: r.outcome,
    ...(a.task ? { task: a.task } : {}),
  });
  if (a.task && !ctx.signal.aborted && deps.steps) {
    child = await deps.steps.evidence(child, caller.id);
  }
  if (a.task && !child.verdict) await deps.frames.update(caller.id, { awaitingVerdict: child.id });
  return ok(await renderFreshResult(deps.frames, ctx.runDir, child, r.summary), { endFrame: false });
}
