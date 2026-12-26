import { z } from 'zod';
import { join } from 'node:path';
import { renderAnswer, renderLine } from '../engine/render.ts';
import type { ToolDef, ToolResult } from '../provider.ts';
import { betsOf, descentReadOnly, GROUNDS, pictureOf, STANDINGS, type Answer, type Assumption, type Bet, type DescentFrom, type FrameState, type Ground, writeStateVersion } from '../store/frame-store.ts';
import { createLineLog } from '../store/line-log.ts';
import { estimateTokens } from '../tokens.ts';
import { defineTool, fail, isoStamp, limitsOf, ok, resolveRef, wrap, type ToolDeps } from './deps.ts';
import { BREADCRUMB_MAX_TOKENS, overCap } from './frame-tools.ts';

export { renderAnswer };

/** The newest picture statements: those not in the previous state (at most 2), else the last one, else none. */
export function newestPicture(prev: string[], picture: string[]): string[] {
  const fresh = picture.filter((f) => !prev.includes(f));
  if (fresh.length > 0) return fresh.slice(-2);
  return picture.length > 0 ? [picture[picture.length - 1] as string] : [];
}

const NO_SURPRISE = new Set(['none', 'nothing', 'no', 'no surprise', 'n/a']);
/** `nothing` when a compared text starts with "nothing" (quotes and brackets stripped), else `named`. */
export function comparedKind(text: string): 'nothing' | 'named' {
  return text.trim().replace(/^["'`(\[{\s]+/, '').toLowerCase().startsWith('nothing') ? 'nothing' : 'named';
}

/** False when the text says there was no surprise (`none`, `nothing`, `no`, `no surprise`, `n/a`). */
export function isSurprise(text: string): boolean {
  return !NO_SURPRISE.has(text.trim().replace(/\.+$/, '').trim().toLowerCase());
}

const runDirOf = (deps: ToolDeps, ctx: { runDir: string }): string => deps.runDir || ctx.runDir;

export const ROW_MAX_BETS = 7;
export const BET_NAME_MAX_TOKENS = 40;
export const BET_WHY_MAX_TOKENS = 120;
export const ASSUMPTIONS_MAX = 5;

/** The lines of a row: `Row:` then `- <name> (<standing>): <why>`. */
export function renderRow(row: Bet[]): string[] {
  return ['Row:', ...row.map((b) => `- ${b.name} (${b.standing}): ${b.why}`)];
}

/** Counts of a row for events: bets and per standing. */
export function betCounts(row: Bet[]): { bets: number; untried: number; promising: number; goodEnough: number; dead: number } {
  const n = (s: string): number => row.filter((b) => b.standing === s).length;
  return { bets: row.length, untried: n('untried'), promising: n('promising'), goodEnough: n('good-enough'), dead: n('dead') };
}

/** Same bets in the same order with the same why and standing. */
export function rowsEqual(a: Bet[], b: Bet[]): boolean {
  return a.length === b.length && a.every((x, i) => x.name === b[i]?.name && x.why === b[i]?.why && x.standing === b[i]?.standing);
}

/** Row rules: 0 to 7 bets (a frame that does its work itself holds none), distinct short names, a why, a standing from the enum. */
export function validateRow(row: unknown): { row: Bet[] } | { error: string } {
  if (!Array.isArray(row)) return { error: 'row must be a list of bets {name, why, standing}' };
  if (row.length > ROW_MAX_BETS) {
    return { error: `a row holds at most ${ROW_MAX_BETS} bets, you gave ${row.length}; group them into fewer` };
  }
  const out: Bet[] = [];
  for (const it of row as { name?: unknown; why?: unknown; standing?: unknown }[]) {
    const name = typeof it?.name === 'string' ? it.name.trim() : '';
    if (!name) return { error: 'a bet needs a name' };
    if (estimateTokens(name) > BET_NAME_MAX_TOKENS) return { error: `bet name too long (max ${BET_NAME_MAX_TOKENS} tokens): ${name.slice(0, 40)}...; name it shortly` };
    if (out.some((b) => b.name === name)) return { error: `bet name repeated: ${name}; names within a row are distinct` };
    const why = typeof it.why === 'string' ? it.why.trim() : '';
    if (!why) return { error: `bet ${name} needs a why: what might make it worth it` };
    if (estimateTokens(why) > BET_WHY_MAX_TOKENS) return { error: `why of bet ${name} too long (max ${BET_WHY_MAX_TOKENS} tokens); say it shortly` };
    const standing = typeof it.standing === 'string' ? it.standing.trim() : '';
    if (!(STANDINGS as string[]).includes(standing)) {
      return { error: `standing of ${name} is ${standing || 'missing'}; it is one of ${STANDINGS.join(', ')}` };
    }
    out.push({ name, why, standing: standing as Bet['standing'] });
  }
  return { row: out };
}

export function renderState(s: Pick<FrameState, 'want' | 'picture' | 'bar' | 'row' | 'assumptions'> & { readings?: string[] }): string {
  return [
    `Want: ${s.want}`,
    ...s.picture.map((f) => `- ${f}`),
    ...(s.readings && s.readings.length > 0 ? ['Readings:', ...s.readings.map((r) => `- ${r}`)] : []),
    ...(s.bar ? [`Bar: ${s.bar}`] : []),
    ...(s.row.length > 0 ? renderRow(s.row) : []),
    ...(s.assumptions.length > 0 ? ['Assumptions:', ...s.assumptions.map((x) => `- ${x.what} (check: ${x.check})`)] : []),
  ].join('\n');
}

interface StateArgs {
  want: string;
  picture: string[];
  readings?: string[];
  bar?: string;
  row: unknown;
  assumptions?: { what?: unknown; check?: unknown }[];
}

/** `state`: records the frame's want, picture, row of bets and assumptions. Does not end the frame. */
export function stateTool(deps: ToolDeps): ToolDef {
  const lead = deps.config.lead;
  return defineTool({
    name: 'state',
    description:
      'Record your frame: want (what this level is trying to get, and why the level above wants it), ' +
      `picture (what is established and where the whole stands, at most ${lead.maxFacts} statements; merge older ones), ` +
      'readings (what the want could mean: each a different thing it could be asking for, with what it would lead to, not a way to do it; the first state of the top frame needs at least two, elsewhere optional), ' +
      'bar (how good the whole is meant to be for now, optional), ' +
      'row (the bets you hold: name, why it might be worth it, standing untried, promising, good-enough or dead), ' +
      'assumptions (what you rely on and cannot check yourself, each with how it would be checked). ' +
      'Each call replaces your whole frame, the row included. You must restate after an answer returns before you descend again.',
    schema: {
      want: z.string().min(1),
      picture: z.array(z.string().min(1)),
      readings: z.array(z.string().min(1)).optional(),
      bar: z.string().min(1).optional(),
      row: z.array(z.object({ name: z.string().min(1), why: z.string().min(1), standing: z.enum(STANDINGS as [string, ...string[]]) })),
      assumptions: z.array(z.object({ what: z.string().min(1), check: z.string().min(1) })).optional(),
    },
    endsFrame: false,
    handler: wrap(deps, 'state', async (a: StateArgs, ctx): Promise<ToolResult> => {
      const frame = await deps.frames.get(ctx.frameId);
      if (frame.kind === 'delegate') return fail('fresh children do not keep a frame');
      if (!a.want || !a.want.trim()) return fail('want is empty; say what this level is trying to get and why the level above wants it');
      if (!Array.isArray(a.picture) || a.picture.length === 0 || a.picture.some((f) => !f || !f.trim())) {
        return fail('picture must be one or more non-empty statements');
      }
      if (a.picture.length > lead.maxFacts) {
        return fail(`too many picture statements: ${a.picture.length}, max ${lead.maxFacts}; merge older ones into fewer and call state again`);
      }
      const readings = (Array.isArray(a.readings) ? a.readings : []).map((r) => (typeof r === 'string' ? r.trim() : '')).filter((r) => r !== '');
      if (!frame.parent && !frame.state && readings.length < 2) {
        return fail(
          `the first state of the top frame needs at least two readings (got ${readings.length}). A reading is a different thing the want could mean: who it is for, what would count as getting it, which kind of answer is wanted, each with the work it would lead to. It is not a way to do it. Add readings and call state again`,
        );
      }
      const v = validateRow(a.row);
      if ('error' in v) return fail(v.error);
      const raw = a.assumptions ?? [];
      if (raw.length > ASSUMPTIONS_MAX) return fail(`too many assumptions: ${raw.length}, max ${ASSUMPTIONS_MAX}; keep the ones that matter`);
      const assumptions: Assumption[] = [];
      for (const x of raw) {
        const what = typeof x?.what === 'string' ? x.what.trim() : '';
        const check = typeof x?.check === 'string' ? x.check.trim() : '';
        if (!what) return fail('an assumption needs what you rely on');
        if (!check) return fail(`assumption "${what.slice(0, 40)}" needs check: how it would be checked`);
        assumptions.push({ what, check });
      }
      const bar = typeof a.bar === 'string' && a.bar.trim() ? a.bar.trim() : undefined;
      const prev = frame.state;
      const draft = { want: a.want, picture: a.picture, ...(readings.length > 0 ? { readings } : {}), ...(bar ? { bar } : {}), row: v.row, assumptions };
      const problem =
        overCap('want', a.want, BREADCRUMB_MAX_TOKENS) ??
        (bar ? overCap('bar', bar, BREADCRUMB_MAX_TOKENS) : undefined) ??
        overCap('state', renderState(draft), deps.config.distill.planMaxTokens);
      if (problem) return fail(problem);
      const state: FrameState = {
        ...draft,
        newest: newestPicture(pictureOf(prev), a.picture),
        version: (prev?.version ?? 0) + 1,
        at: isoStamp(deps),
      };
      const restated = frame.restateDue !== undefined;
      const prevRow = prev ? betsOf(prev) : undefined;
      const rowChanged = prevRow !== undefined && !rowsEqual(prevRow, v.row);
      await deps.frames.update(frame.id, { state, restateDue: undefined });
      await writeStateVersion(runDirOf(deps, ctx), frame.id, {
        version: state.version,
        at: state.at,
        restatedAfter: frame.restateDue ? frame.restateDue.split(', ') : [],
        restated,
        rowChanged,
        state,
      });
      await createLineLog(runDirOf(deps, ctx), () => isoStamp(deps)).state(frame.id, state, frame.restateDue, prevRow);
      await deps.events.append({
        type: 'state',
        frame: frame.id,
        version: state.version,
        picture: state.picture.length,
        bets: betCounts(v.row),
        assumptions: assumptions.length,
        readings: readings.length,
        restated,
        rowChanged,
      });
      const note = !prevRow ? (v.row.length > 0 ? `; row laid out (${v.row.length} bets)` : '') : rowChanged ? '; row changed' : '; row unchanged';
      return ok(`recorded (v${state.version})${note}`);
    }),
  });
}

interface DescendArgs {
  bet?: string;
  rivals?: { bet?: unknown; expect?: unknown }[];
  compared?: string;
  how?: 'child' | 'settled';
  for: string;
  expect?: string;
  changes: string;
  worth: string;
  from?: DescentFrom;
  readOnly?: boolean;
  tier?: 'small' | 'medium' | 'large';
  scope?: string;
  refs?: string[];
}

/** `descend`: opens one child for one bet of the row; ends the frame. */
export function descendTool(deps: ToolDeps): ToolDef {
  return defineTool({
    name: 'descend',
    description:
      'Take one bet of your row down to a child. bet: the name of a bet on your row. for: what it is for (the problem, the direction and the limits that hold; say which of what-is-wanted and how-it-should-work you hand down settled; a design goes here only when you have settled it). ' +
      'expect: what you expect to come back (your guess, stated loosely as what the result will do and be like, not as parts or mechanisms; the child may beat it). ' +
      'changes: which other bets the result would lift or kill. ' +
      'worth: how much it is worth; the child comes back when the bet is settled or about that much effort is spent. ' +
      'from: context (default; the child starts from your context) or line (only the line and the bet: for mechanical work or an unbiased review). ' +
      'readOnly: true opens a child that may build and run but leaves the project as it found it, and reports in its answer (default false: the child may build, run and change; the harness commits the work tree when it answers). ' +
      'tier: small, medium or large; it picks the model only, by how hard the bet is and by cost. The child runs on the medium model unless you pass a tier. scope: where to read. refs: files the child needs. ' +
      'A read-only child has the shell but no edit or write tool and must write anything it needs outside the project (a temporary directory); its answer is refused while the work tree differs from how it found it, and it never commits. ' +
      'rivals: instead of bet and expect, 2 or 3 bets of your row, each with its own expect, sent down as one trial: the children run one after another, each from your context as it stood, each read-only (a small version in its scratch directory, nothing kept in the project); their answers come back together in one message, and you restate before your next descent. ' +
      'compared: on your first descent that may change things, what this way was compared against, counting what is already there that does something like it, or "nothing, because ..."; without it, and with no trial held, that descent is refused once with the question. ' +
      'how: on a descent that may change things (not a trial, not read-only): child (the how is the child\'s to find: it looks, tries and compares before it builds) or settled (you have settled it; the child builds and comes back if it does not hold). A settled how from a frame that has held no trial and has had no read-only child return is refused once with a question. ' +
      'It ends your cycle; the answer opens your next one. Restate your frame after each answer before you descend again.',
    schema: {
      bet: z.string().min(1).optional(),
      expect: z.string().min(1).optional(),
      rivals: z.array(z.object({ bet: z.string().min(1), expect: z.string().min(1) })).optional(),
      compared: z.string().min(1).optional(),
      how: z.enum(['child', 'settled']).optional(),
      for: z.string().min(1),
      changes: z.string().min(1),
      worth: z.string().min(1),
      from: z.enum(['context', 'line']).optional(),
      readOnly: z.boolean().optional(),
      tier: z.enum(['small', 'medium', 'large']).optional(),
      scope: z.string().optional(),
      refs: z.array(z.string()).optional(),
    },
    endsFrame: true,
    handler: wrap(deps, 'descend', async (a: DescendArgs, ctx): Promise<ToolResult> => {
      const trial = Array.isArray(a.rivals);
      for (const k of (trial ? ['for', 'changes', 'worth'] : ['bet', 'for', 'expect', 'changes', 'worth']) as ('bet' | 'for' | 'expect' | 'changes' | 'worth')[]) {
        if (typeof a[k] !== 'string' || !(a[k] as string).trim()) {
          return fail(trial ? `${k} is empty; descend needs for, changes and worth` : `${k} is empty; descend needs bet, for, expect, changes and worth`);
        }
      }
      const caller = await deps.frames.get(ctx.frameId);
      if (caller.kind === 'delegate') return fail('fresh children cannot descend');
      if (!caller.state) return fail('state your frame first (want, picture, row), then descend');
      if (caller.restateDue) {
        return fail(
          `restate your frame first: ${caller.restateDue} answered and you have not restated since. Call state, then descend; a second descent without a restatement is refused`,
        );
      }
      const row = betsOf(caller.state);
      let name = '';
      let found: Bet | undefined;
      const rivalRows: { bet: string; why: string; expect: string }[] = [];
      if (trial) {
        const rivals = a.rivals as { bet?: unknown; expect?: unknown }[];
        if (a.bet !== undefined) return fail('give either bet or rivals, not both');
        if (a.expect !== undefined) return fail('each rival carries its own expect; leave the top-level expect out');
        if (rivals.length < 2 || rivals.length > 3) return fail(`a trial takes 2 or 3 rivals, you gave ${rivals.length}`);
        for (const r of rivals) {
          const rn = typeof r?.bet === 'string' ? r.bet.trim() : '';
          const rb = row.find((b) => b.name === rn);
          if (!rb) return fail(`no bet named ${rn} on your row: ${row.map((b) => b.name).join(', ') || 'the row is empty'}`);
          if (rb.standing === 'dead') return fail(`bet ${rn} is dead on your row; restate it to descend for it`);
          if (rivalRows.some((x) => x.bet === rn)) return fail(`rival ${rn} given twice`);
          const re = typeof r.expect === 'string' ? r.expect.trim() : '';
          if (!re) return fail(`rival ${rn} needs its own expect`);
          const rp = overCap('expect', re, BREADCRUMB_MAX_TOKENS);
          if (rp) return fail(rp);
          rivalRows.push({ bet: rn, why: rb.why, expect: re });
        }
      } else {
        name = (a.bet as string).trim();
        found = row.find((b) => b.name === name);
        if (!found) return fail(`no bet named ${name} on your row: ${row.map((b) => b.name).join(', ') || 'the row is empty'}`);
        if (found.standing === 'dead') return fail(`bet ${name} is dead on your row; restate it to descend for it`);
      }
      const d = deps.config.distill;
      const problem =
        overCap('for', a.for, BREADCRUMB_MAX_TOKENS) ??
        (trial ? undefined : overCap('expect', a.expect as string, BREADCRUMB_MAX_TOKENS)) ??
        overCap('changes', a.changes, BREADCRUMB_MAX_TOKENS) ??
        overCap('worth', a.worth, BREADCRUMB_MAX_TOKENS) ??
        (a.compared ? overCap('compared', a.compared, BREADCRUMB_MAX_TOKENS) : undefined) ??
        (a.scope ? overCap('scope', a.scope, d.briefMaxTokens) : undefined);
      if (problem) return fail(problem);
      const refs = a.refs ?? [];
      const workdir = (await deps.run.load()).workdir;
      const resolved = refs.map((r) => resolveRef(runDirOf(deps, ctx), workdir, r));
      const missing = refs.filter((_, i) => resolved[i] === undefined);
      if (missing.length > 0) return fail(`refs not found: ${missing.join(', ')}`);
      if (caller.depth + 1 > deps.config.limits.maxDepth) {
        return fail(`maximum depth ${deps.config.limits.maxDepth} reached; you are on the last level: do the work yourself (or fail_step)`);
      }
      const callerReadOnly = descentReadOnly(caller.descent);
      if (callerReadOnly && a.readOnly === false) {
        return fail('this frame is read-only; its children are read-only too');
      }
      if (trial) {
        if (a.readOnly === false) return fail('rivals are read-only: each makes its version in its scratch directory and keeps nothing in the project');
        if (a.from === 'line') return fail('rivals start from your context; leave from out');
        if (a.compared !== undefined) return fail('a trial is the comparison; leave compared out');
        if (a.how !== undefined) return fail('a trial is read-only; leave how out');
      }
      const readOnly = trial || callerReadOnly || a.readOnly === true;
      if (!trial && !readOnly && a.how === undefined) {
        return fail('Say whose the how is: how: child (the child finds how it should work) or how: settled (you have settled it).');
      }
      const from: DescentFrom = a.from ?? 'context';
      if (from === 'context' && caller.anchor && caller.anchor.contextTokens >= limitsOf(deps).soft) {
        return fail(trial ? 'your context is too large to fork; answer, or descend with one bet from line' : 'your context is too large to fork; descend with from: "line", or answer');
      }
      if (!trial && !caller.rowOneAsked && !caller.descended && betCounts(row).bets - betCounts(row).dead === 1) {
        await deps.frames.update(caller.id, { rowOneAsked: true });
        return fail(
          'This sends your whole want down: your row holds one bet that is not dead. Do the work yourself, or lay out what else you could do (restate your row); descend again if you still mean it.',
        );
      }
      if (!trial && !readOnly && a.how === 'settled' && !caller.settledHowAsked && !(caller.trials && caller.trials.length > 0)) {
        const kids = await deps.frames.list();
        const looked = kids.some((k) => k.parent === caller.id && k.descent && descentReadOnly(k.descent) && k.answer);
        if (!looked) {
          await deps.frames.update(caller.id, { settledHowAsked: true });
          return fail(
            'You hand down a how as settled. A how is settled when it was seen, tried or compared, or is plain. Nothing in this frame was looked at for it. Hold a trial, hand the how to the child (how: child), or descend again saying in compared why it is plain.',
          );
        }
      }
      const compared = typeof a.compared === 'string' && a.compared.trim() ? a.compared.trim() : undefined;
      if (!trial && !readOnly && !compared && !caller.compareAsked && !(caller.trials && caller.trials.length > 0)) {
        const kids = await deps.frames.list();
        const changing = kids.some((k) => k.parent === caller.id && k.descent && !descentReadOnly(k.descent));
        if (!changing) {
          await deps.frames.update(caller.id, { compareAsked: true });
          return fail(
            'Before you send a child to build: what did you compare this way against, counting what is already there that does something like it? Give compared: the ways you set it against, including what already exists, or "nothing, because ..." when the choice carries little, can be judged without seeing it, or a small version would cost as much as the thing.',
          );
        }
      }
      const goal = (await deps.run.readText('goal.md')) ?? '';
      const line = await renderLine(deps.frames, caller.id, goal);
      if (trial) {
        await deps.frames.setIntent(caller.id, {
          kind: 'trial',
          for: a.for,
          changes: a.changes,
          worth: a.worth,
          ...(caller.state.bar ? { bar: caller.state.bar } : {}),
          ...(a.tier ? { tier: a.tier } : {}),
          ...(a.scope ? { scope: a.scope } : {}),
          refs: resolved as string[],
          line,
          rivals: rivalRows,
        });
        await deps.frames.update(caller.id, { descended: true, ...(caller.settledHowAsked && !caller.settledHowOutcome ? { settledHowOutcome: 'trial' as const } : {}) });
        return ok('recorded');
      }
      await deps.frames.setIntent(caller.id, {
        kind: 'descend',
        bet: name,
        why: (found as Bet).why,
        for: a.for,
        expect: a.expect as string,
        changes: a.changes,
        worth: a.worth,
        ...(compared ? { compared } : {}),
        ...(!readOnly && a.how ? { how: a.how } : {}),
        ...(caller.state.bar ? { bar: caller.state.bar } : {}),
        from,
        readOnly,
        ...(a.tier ? { tier: a.tier } : {}),
        ...(a.scope ? { scope: a.scope } : {}),
        refs: resolved as string[],
        line,
      });
      await deps.frames.update(caller.id, {
        descended: true,
        ...(caller.settledHowAsked && !caller.settledHowOutcome && !readOnly ? { settledHowOutcome: a.how === 'settled' ? ('kept' as const) : ('child' as const) } : {}),
      });
      return ok('recorded');
    }),
  });
}

interface AnswerArgs {
  happened: string[];
  surprise?: string;
  left: string;
  above?: string;
  pointers?: string[];
  ground: Ground;
}

/** `answer`: returns from the frame with what happened, the surprise and the ground; ends the frame. */
export function answerTool(deps: ToolDeps): ToolDef {
  const lead = deps.config.lead;
  return defineTool({
    name: 'answer',
    description:
      `Return from this frame: happened (what happened, against what was expected; at most ${lead.maxAnswerFacts} statements; longer detail goes in a report file named in pointers; a read-only frame leaves no files in the project: merge instead), ` +
      'surprise (optional: only when something turned out differently from what the level above expected, or you found what it would not have guessed; leave it out otherwise), ' +
      'left (what you left in the world: nothing, or the thing that now exists, with something the level above can look at), ' +
      'above (anything that matters higher than the level above, optional), ' +
      'pointers (files, commits, reports), ' +
      `ground (why you return now: ${GROUNDS.join(', ')}; an early return is a good answer). ` +
      'Your context is discarded with the return.',
    schema: {
      happened: z.array(z.string().min(1)).min(1),
      surprise: z.string().min(1).optional(),
      left: z.string().min(1),
      above: z.string().min(1).optional(),
      pointers: z.array(z.string().min(1)).optional(),
      ground: z.enum(GROUNDS as [string, ...string[]]),
    },
    endsFrame: true,
    handler: wrap(deps, 'answer', async (a: AnswerArgs, ctx): Promise<ToolResult> => {
      const frame = await deps.frames.get(ctx.frameId);
      if (frame.kind === 'delegate') return fail('answer is for frames of a questions run');
      if (!Array.isArray(a.happened) || a.happened.length === 0 || a.happened.some((f) => !f || !f.trim())) {
        return fail('answer needs at least one non-empty statement in happened');
      }
      if (a.happened.length > lead.maxAnswerFacts) {
        if (descentReadOnly(frame.descent)) {
          return fail(
            `too many statements in happened: ${a.happened.length}, max ${lead.maxAnswerFacts}. Keep the ${lead.maxAnswerFacts} that matter most and merge the rest into them; a read-only frame leaves no report file in the project.`,
          );
        }
        const report = join(runDirOf(deps, ctx), 'scratch', ctx.frameId, 'report.md');
        return fail(
          `too many statements in happened: ${a.happened.length}, max ${lead.maxAnswerFacts}. Keep the ${lead.maxAnswerFacts} that matter most; write the rest to a report file (${report}) and add its path to pointers, then call answer again.`,
        );
      }
      if (typeof a.left !== 'string' || !a.left.trim()) {
        return fail('say what you left in the world (left): nothing, or the thing that now exists');
      }
      if (!(GROUNDS as string[]).includes(a.ground)) return fail(`ground is ${a.ground ?? 'missing'}; it is one of ${GROUNDS.join(', ')}`);
      if (descentReadOnly(frame.descent) && deps.steps?.changedSince) {
        const changed = await deps.steps.changedSince(frame);
        if (changed.length > 0) {
          const shown = changed.slice(0, 20).join(', ') + (changed.length > 20 ? `, and ${changed.length - 20} more` : '');
          return fail(
            `this frame is read-only and the project differs from how you found it: ${shown}. Restore these paths (undo your changes; put anything you need outside the project, in a temporary directory), then call answer again.`,
          );
        }
      }
      const above = typeof a.above === 'string' && a.above.trim() ? a.above.trim() : undefined;
      const surprise = typeof a.surprise === 'string' && a.surprise.trim() ? a.surprise.trim() : undefined;
      const answer: Answer = {
        happened: a.happened,
        ...(surprise ? { surprise } : {}),
        left: a.left.trim(),
        ...(above ? { above } : {}),
        pointers: a.pointers ?? [],
        ground: a.ground,
      };
      const tokens = estimateTokens(renderAnswer(answer));
      if (tokens > lead.reportMaxTokens) return fail(`answer too long: ${tokens} tokens, max ${lead.reportMaxTokens}`);
      await deps.frames.setIntent(ctx.frameId, { kind: 'answer', ...answer });
      return ok('recorded');
    }),
  });
}
