import { z } from 'zod';
import { join } from 'node:path';
import { renderAnswer, renderLine } from '../engine/render.ts';
import type { ToolDef, ToolResult } from '../provider.ts';
import { descentReadOnly, type Answer, type DescentFrom, type DescentItem, type FrameState, type Row, type RowKind, type RowStatus } from '../store/frame-store.ts';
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

export const ROW_MAX_ITEMS = 7;
export const ROW_NAME_MAX_TOKENS = 40;

const ROW_STATUSES: Record<RowKind, RowStatus[]> = {
  alternatives: ['open', 'chosen', 'dropped'],
  parts: ['open', 'done', 'dropped'],
};

/** The lines of a row: `Row (<kind>):` then `- name: status`. */
export function renderRow(row: Row): string[] {
  return [`Row (${row.kind}):`, ...row.items.map((i) => `- ${i.name}: ${i.status}`)];
}

/** Counts of a row for events: kind, items and per status. */
export function rowCounts(row: Row): { kind: RowKind; items: number; open: number; chosen: number; done: number; dropped: number } {
  const n = (s: RowStatus): number => row.items.filter((i) => i.status === s).length;
  return { kind: row.kind, items: row.items.length, open: n('open'), chosen: n('chosen'), done: n('done'), dropped: n('dropped') };
}

/** Row rules (CONCEPTS.md §2): at most one row, named items with statuses, items dropped not removed. */
export function validateRow(row: unknown, prev: Row | undefined): { row: Row } | { error: string } {
  if (typeof row !== 'object' || row === null || Array.isArray(row)) {
    return { error: 'a frame holds at most one row: pass one object {kind, items}' };
  }
  const r = row as { kind?: unknown; items?: unknown };
  if (r.kind !== 'alternatives' && r.kind !== 'parts') return { error: 'row kind must be alternatives or parts' };
  const kind: RowKind = r.kind;
  const raw = Array.isArray(r.items) ? r.items : [];
  if (raw.length < 2 || raw.length > ROW_MAX_ITEMS) {
    return { error: `a row holds 2 to ${ROW_MAX_ITEMS} items, you gave ${raw.length}; ${raw.length < 2 ? 'with one item there is nothing beside it: do it or descend' : 'group them into fewer'}` };
  }
  const items: { name: string; status: RowStatus }[] = [];
  for (const it of raw as { name?: unknown; status?: unknown }[]) {
    const name = typeof it?.name === 'string' ? it.name.trim() : '';
    if (!name) return { error: 'a row item needs a name' };
    if (estimateTokens(name) > ROW_NAME_MAX_TOKENS) return { error: `item name too long (max ${ROW_NAME_MAX_TOKENS} tokens): ${name.slice(0, 40)}...; name it shortly` };
    if (items.some((i) => i.name === name)) return { error: `item name repeated: ${name}; names within a row are distinct` };
    const status = typeof it.status === 'string' ? it.status.trim() : '';
    if (!(ROW_STATUSES[kind] as string[]).includes(status)) {
      return { error: `status of ${name} is ${status || 'missing'}; a row of ${kind} takes ${ROW_STATUSES[kind].join(', ')}` };
    }
    items.push({ name, status: status as RowStatus });
  }
  if (items.filter((i) => i.status === 'chosen').length > 1) return { error: 'at most one item of a row of alternatives is chosen' };
  if (prev) {
    if (prev.kind !== kind) {
      const open = prev.items.filter((i) => i.status === 'open').map((i) => i.name);
      if (open.length > 0) {
        return {
          error: `you hold a row of ${prev.kind} with open items (${open.join(', ')}); a frame holds at most one row: close or drop them, or drop the row (state without row), before you lay out a row of ${kind}`,
        };
      }
    } else {
      const missing = prev.items.filter((p) => !items.some((i) => i.name === p.name));
      if (missing.length > 0) return { error: `items of your row are not removed: set status dropped (${missing.map((m) => m.name).join(', ')})` };
    }
  }
  return { row: { kind, items } };
}

function renderState(want: string, facts: string[], open: string[], now?: string, row?: Row): string {
  return [
    `Want: ${want}`,
    ...facts.map((f) => `- ${f}`),
    ...open.map((q) => `? ${q}`),
    ...(now ? [`Now: ${now}`] : []),
    ...(row ? renderRow(row) : []),
  ].join('\n');
}

interface StateArgs {
  want: string;
  facts: string[];
  open?: string[];
  now?: string;
  row?: unknown;
}

/** `state`: records the frame's want, facts and open questions. Does not end the frame. */
export function stateTool(deps: ToolDeps): ToolDef {
  const lead = deps.config.lead;
  const open = lead.openQuestions;
  const rowOn = lead.row;
  return defineTool({
    name: 'state',
    description:
      'Record your frame: want (what this frame is trying to get or find out), facts (what is established and matters to the want, at most ' +
      `${lead.maxFacts}; merge older ones), ` +
      (open ? 'open (what you do not know yet and may need; unordered, not a commitment), ' : '') +
      (rowOn ? 'row (optional: the row of your frame, {kind: alternatives or parts, items: [{name, status}]}; pass it on every state to keep it, a state without row drops it), ' : '') +
      'now (what you will do next, optional). Call it again to restate; it replaces the previous state. You must restate after an answer returns before you descend again.',
    schema: {
      want: z.string().min(1),
      facts: z.array(z.string().min(1)),
      ...(open ? { open: z.array(z.string().min(1)).optional() } : {}),
      now: z.string().min(1).optional(),
      ...(rowOn
        ? {
            row: z
              .object({
                kind: z.enum(['alternatives', 'parts']),
                items: z.array(z.object({ name: z.string().min(1), status: z.enum(['open', 'chosen', 'done', 'dropped']) })),
              })
              .optional(),
          }
        : {}),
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
      const prevRow = frame.state?.row;
      let row: Row | undefined;
      if (rowOn && a.row !== undefined) {
        const v = validateRow(a.row, prevRow);
        if ('error' in v) return fail(v.error);
        row = v.row;
      }
      const problem =
        overCap('want', a.want, BREADCRUMB_MAX_TOKENS) ??
        (a.now ? overCap('now', a.now, BREADCRUMB_MAX_TOKENS) : undefined) ??
        overCap('state', renderState(a.want, a.facts, openList, a.now, row), deps.config.distill.planMaxTokens);
      if (problem) return fail(problem);
      const prev = frame.state;
      const state: FrameState = {
        want: a.want,
        facts: a.facts,
        open: openList,
        ...(a.now ? { now: a.now } : {}),
        ...(row ? { row } : {}),
        newest: newestFacts(prev?.facts ?? [], a.facts),
        version: (prev?.version ?? 0) + 1,
        at: isoStamp(deps),
      };
      const restated = frame.restateDue !== undefined;
      await deps.frames.update(frame.id, { state, restateDue: undefined });
      await createLineLog(runDirOf(deps, ctx), () => isoStamp(deps)).state(frame.id, state, open, frame.restateDue, prevRow);
      await deps.events.append({
        type: 'state',
        frame: frame.id,
        version: state.version,
        facts: state.facts.length,
        open: state.open.length,
        restated,
        ...(row ? { row: rowCounts(row) } : {}),
      });
      let note = '';
      if (row && (!prevRow || prevRow.kind !== row.kind)) note = `; row laid out (${row.kind}, ${row.items.length} items)`;
      else if (row && prevRow && JSON.stringify(prevRow) !== JSON.stringify(row)) note = '; row changed';
      else if (!row && prevRow) note = '; row dropped (no row given)';
      return ok(`recorded (v${state.version})${note}`);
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
  item?: string;
}

/** `descend`: opens one child for one question; ends the frame. */
export function descendTool(deps: ToolDeps): ToolDef {
  const rowOn = deps.config.lead.row;
  return defineTool({
    name: 'descend',
    description:
      'Open a child for one question. question: what you need answered; it must be narrower than your own question, and if you would hand your whole question down, do the work yourself. ' +
      'use: what the answer will be used for (the decision or step it unlocks). ' +
      'from: line (default; the child gets the line above it and the question, nothing else) or context (the child gets a fork of your context, for when your understanding cannot be cheaply written down). ' +
      'readOnly: true opens a child that reads and reports and changes nothing (default false: the child may build, run and change; the harness commits the work tree when it answers). ' +
      'tier: small, medium or large; it picks the model only, by how hard the question is and by cost. The child runs on the medium model unless you pass a tier: choose large when the question is hard to reason about, small for simple lookups. scope: where to read. refs: files the child needs. ' +
      (rowOn
        ? 'item: the name of an item of your row; the child gets that item as its work (question then states the work and need not be worded as a question) and its answer must say how far it moved your want. '
        : '') +
      'A read-only child cannot write files: it returns its findings in its answer. ' +
      'It ends your cycle; the answer opens your next one. State your frame first, and restate it after each answer before you descend again.',
    schema: {
      question: z.string().min(1),
      use: z.string().min(1),
      from: z.enum(['line', 'context']).optional(),
      readOnly: z.boolean().optional(),
      tier: z.enum(['small', 'medium', 'large']).optional(),
      scope: z.string().optional(),
      refs: z.array(z.string()).optional(),
      ...(rowOn ? { item: z.string().min(1).optional() } : {}),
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
      let item: DescentItem | undefined;
      if (rowOn && a.item !== undefined) {
        const row = caller.state.row;
        const name = a.item.trim();
        if (!row) return fail('you hold no row: lay one out with state (row) before you descend for an item');
        const found = row.items.find((i) => i.name === name);
        if (!found) return fail(`no item named ${name} in your row: ${row.items.map((i) => i.name).join(', ')}`);
        if (found.status === 'dropped') return fail(`item ${name} is dropped; restate it open to descend for it`);
        item = { name, kind: row.kind, want: caller.state.want, others: row.items.filter((i) => i.name !== name).map((i) => i.name) };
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
        ...(item ? { item } : {}),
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
  toward?: string;
}

/** `answer`: returns from the frame with facts and pointers; ends the frame. */
export function answerTool(deps: ToolDeps): ToolDef {
  const lead = deps.config.lead;
  return defineTool({
    name: 'answer',
    description:
      `Return from this frame: facts (a few plain statements that matter for what the answer is used for, at most ${lead.maxAnswerFacts}; write longer detail to a report file and put its path in pointers; a read-only frame cannot write: merge instead), ` +
      'pointers (where the detail lives: files, commits, reports), ' +
      'reframe (anything that changes the picture above, optional), ' +
      'left (what you left in the world: "nothing", or the increment that stays), ' +
      (lead.row ? 'toward (required when you were opened for an item of a row: how far this moved the want above, and what the frame above can see). ' : '') +
      'Your context is discarded with the return.',
    schema: {
      facts: z.array(z.string().min(1)).min(1),
      pointers: z.array(z.string().min(1)).optional(),
      reframe: z.string().min(1).optional(),
      left: z.string().min(1),
      ...(lead.row ? { toward: z.string().min(1).optional() } : {}),
    },
    endsFrame: true,
    handler: wrap(deps, 'answer', async (a: AnswerArgs, ctx): Promise<ToolResult> => {
      const frame = await deps.frames.get(ctx.frameId);
      if (frame.kind === 'delegate') return fail('answer is for frames on a line of questions');
      if (!Array.isArray(a.facts) || a.facts.length === 0 || a.facts.some((f) => !f || !f.trim())) {
        return fail('answer needs at least one non-empty fact');
      }
      if (a.facts.length > lead.maxAnswerFacts) {
        if (descentReadOnly(frame.descent)) {
          return fail(
            `too many facts: ${a.facts.length}, max ${lead.maxAnswerFacts}. Keep the ${lead.maxAnswerFacts} that matter most and merge the rest into them; a read-only frame cannot write a report file.`,
          );
        }
        const report = join(runDirOf(deps, ctx), 'scratch', ctx.frameId, 'report.md');
        return fail(
          `too many facts: ${a.facts.length}, max ${lead.maxAnswerFacts}. Keep the ${lead.maxAnswerFacts} that matter most for what the answer is used for; write the rest to a report file (${report}) and add its path to pointers, then call answer again.`,
        );
      }
      if (typeof a.left !== 'string' || !a.left.trim()) {
        return fail('say what you left in the world (left): nothing, or the increment that stays');
      }
      const toward = lead.row && typeof a.toward === 'string' && a.toward.trim() ? a.toward.trim() : undefined;
      if (lead.row && frame.descent?.item && !toward) {
        return fail(`you were opened for item ${frame.descent.item.name} of a row: say in toward how far this moved the want above and what it can look at`);
      }
      if (toward) {
        const over = overCap('toward', toward, BREADCRUMB_MAX_TOKENS);
        if (over) return fail(over);
      }
      const answer: Answer = {
        facts: a.facts,
        pointers: a.pointers ?? [],
        ...(a.reframe ? { reframe: a.reframe } : {}),
        left: a.left,
        ...(toward ? { toward } : {}),
      };
      const tokens = estimateTokens(renderAnswer(answer));
      if (tokens > lead.reportMaxTokens) return fail(`answer too long: ${tokens} tokens, max ${lead.reportMaxTokens}`);
      await deps.frames.setIntent(ctx.frameId, { kind: 'answer', ...answer, left: a.left });
      return ok('recorded');
    }),
  });
}
