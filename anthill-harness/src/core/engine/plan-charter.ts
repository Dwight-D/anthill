import type { Charter } from '../store/frame-store.ts';

export interface PlanSection {
  heading: string;
  acceptance: string[];
}
export interface ParsedPlan {
  /** First level-1 heading text. */
  title?: string;
  /** First paragraph after the title, before the first section ('' if none). */
  opening: string;
  sections: PlanSection[];
  /** Every acceptance item, document order. */
  items: { section: string; text: string }[];
}

const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const ACC_HEADING = /^acceptance(\s+criteria)?:?$/i;
const MARKER = /^(\*\*|__)?acceptance(\s+criteria)?:?(\*\*|__)?:?$/i;
const ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;

function indentOf(line: string): number {
  return line.length - line.trimStart().length;
}

/** Deterministic markdown reader for plan files: sections and their acceptance items. */
export function parsePlan(text: string): ParsedPlan {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const sections: PlanSection[] = [];
  const items: { section: string; text: string }[] = [];
  let title: string | undefined;
  let firstSectionLine = -1;
  let titleLine = -1;
  let inFence = false;
  let block: 'none' | 'heading' | 'marker' = 'none';
  let cur: PlanSection | undefined;
  let baseIndent = -1;
  let current: string | undefined;
  let pendingBlank = false;
  const fenced = new Set<number>();

  const flush = (): void => {
    if (current !== undefined) {
      const t = current.trim();
      if (t) {
        const tag = cur ? cur.heading : (title ?? 'Plan');
        items.push({ section: tag, text: t });
        cur?.acceptance.push(t);
      }
    }
    current = undefined;
  };
  const endList = (): void => {
    flush();
    baseIndent = -1;
    pendingBlank = false;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const trimmed = line.trim();
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      inFence = !inFence;
      fenced.add(i);
      endList();
      if (block === 'marker') block = 'none';
      continue;
    }
    if (inFence) {
      fenced.add(i);
      continue;
    }
    const h = HEADING.exec(line);
    if (h) {
      endList();
      const level = h[1]!.length;
      const htext = h[2]!;
      block = 'none';
      if (level === 1 && title === undefined) {
        title = htext;
        titleLine = i;
        continue;
      }
      if (level <= 2) {
        if (firstSectionLine < 0) firstSectionLine = i;
        cur = { heading: htext, acceptance: [] };
        sections.push(cur);
        if (level === 2 && ACC_HEADING.test(htext)) block = 'heading';
        continue;
      }
      if (ACC_HEADING.test(htext)) block = 'heading';
      continue;
    }
    if (MARKER.test(trimmed)) {
      endList();
      block = 'marker';
      continue;
    }
    if (block === 'none') continue;
    if (trimmed === '') {
      if (baseIndent >= 0) pendingBlank = true;
      continue;
    }
    const m = ITEM.exec(line);
    if (m && (baseIndent < 0 || m[1]!.length <= baseIndent)) {
      if (baseIndent < 0) baseIndent = m[1]!.length;
      if (m[1]!.length === baseIndent) {
        flush();
        current = m[3]!.trim();
        pendingBlank = false;
        continue;
      }
    }
    if (baseIndent >= 0 && !pendingBlank && indentOf(line) > baseIndent) {
      current = (current ?? '') + ' ' + trimmed;
      continue;
    }
    // anything else ends the list
    endList();
    if (block === 'marker') block = 'none';
  }
  flush();

  // Opening paragraph.
  const start = titleLine >= 0 ? titleLine + 1 : 0;
  const end = firstSectionLine >= 0 ? firstSectionLine : lines.length;
  const para: string[] = [];
  for (let i = start; i < end; i++) {
    const line = lines[i]!;
    const t = line.trim();
    const special = fenced.has(i) || HEADING.test(line) || MARKER.test(t) || ITEM.test(line);
    if (t === '' || special) {
      if (para.length) break;
      continue;
    }
    para.push(t);
  }
  return { ...(title !== undefined ? { title } : {}), opening: para.join(' ').trim(), sections, items };
}

export function planCharter(plan: ParsedPlan, inputPath: string): Charter | undefined {
  if (plan.items.length === 0) return undefined;
  const intent =
    [plan.title, plan.opening].filter(Boolean).join('\n\n') || `Drive the plan in ${inputPath} to done.`;
  const scopeSections = plan.sections.filter((s) => !ACC_HEADING.test(s.heading));
  const charter: Charter = {
    intent,
    criteria: plan.items.map((i) => `[${i.section}] ${i.text}`),
    values: [
      `The plan file ${inputPath} is the specification: each section's text defines its deliverable, and the run is done when every acceptance item holds.`,
    ],
  };
  if (scopeSections.length > 0) {
    charter.scope = scopeSections
      .map((s) => `- ${s.heading}${s.acceptance.length ? '' : ' (no acceptance items)'}`)
      .join('\n');
  }
  return charter;
}

export function planBackground(inputPath: string): string {
  return `No background survey ran: the harness took the goal definition from the plan file ${inputPath} (charter.mode auto). The root frame surveys the project itself: it reads the plan file and the code the plan names before working.\n`;
}
