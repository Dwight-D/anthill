import { mkdir, readdir } from 'node:fs/promises';
import type { Clock } from '../clock.ts';
import { isoSeconds } from '../clock.ts';
import { readFrontmatter, serialized, nextSequence, splitSections, writeFrontmatter } from '../fsutil.ts';
import { slugify } from '../ids.ts';

export type TaskStatus = 'new' | 'in-progress' | 'blocked' | 'done' | 'discarded';
export interface Task {
  id: string;
  title: string;
  summary: string;
  status: TaskStatus;
  priority: 'high' | 'normal' | 'low';
  order: number;
  parent?: string;
  /** Concept-map entries (names) the task's brief carries (LEAD_SPEC §6). */
  concepts?: string[];
  frame?: string;
  /** Set by the commit step (§5.9): a commit sha, or 'none' when there was nothing to commit. */
  commit?: string;
  createdAt: string;
  updatedAt: string;
  closedAt?: string;
  description: string;
  acceptance: string;
  evidence: string;
  log: string[];
}
export interface TaskStore {
  create(
    t: {
      title: string;
      summary: string;
      description: string;
      acceptance: string;
      priority?: Task['priority'];
      order?: number;
      parent?: string;
      concepts?: string[];
    },
    by: string,
  ): Promise<Task>;
  get(id: string): Promise<Task>;
  /** Absolute path of the task file; throws when the task does not exist. */
  path(id: string): Promise<string>;
  update(
    id: string,
    patch: {
      status?: TaskStatus;
      title?: string;
      summary?: string;
      priority?: Task['priority'];
      order?: number;
      acceptance?: string;
      appendEvidence?: string;
      appendLog?: string;
      frame?: string;
      commit?: string;
    },
    by: string,
  ): Promise<Task>;
  /** Tasks with status done and no `commit` field, sorted by closed-at then id. */
  uncommitted(): Promise<Task[]>;
  list(filter?: { status?: TaskStatus[]; parent?: string }): Promise<Task[]>;
}

function render(t: Task): { data: Record<string, unknown>; body: string } {
  const data: Record<string, unknown> = {
    id: t.id,
    title: t.title,
    summary: t.summary,
    status: t.status,
    priority: t.priority,
    order: t.order,
    parent: t.parent,
    concepts: t.concepts && t.concepts.length > 0 ? t.concepts : undefined,
    frame: t.frame,
    commit: t.commit,
    'created-at': t.createdAt,
    'updated-at': t.updatedAt,
    'closed-at': t.closedAt,
  };
  const body =
    `## Description\n${t.description}\n\n## Acceptance\n${t.acceptance}\n\n` +
    `## Evidence\n${t.evidence}\n\n## Log\n${t.log.map((l) => `- ${l}`).join('\n')}\n`;
  return { data, body };
}

function sections(body: string): Record<string, string> {
  return splitSections(body, ['Description', 'Acceptance', 'Evidence', 'Log']);
}

function parseTask(data: Record<string, unknown>, body: string): Task {
  const s = sections(body);
  const str = (k: string) => (data[k] === undefined ? undefined : String(data[k]));
  return {
    id: String(data.id),
    title: String(data.title ?? ''),
    summary: String(data.summary ?? ''),
    status: String(data.status) as TaskStatus,
    priority: (str('priority') ?? 'normal') as Task['priority'],
    order: Number(data.order ?? 0),
    parent: str('parent'),
    ...(Array.isArray(data.concepts) && data.concepts.length > 0 ? { concepts: data.concepts.map(String) } : {}),
    frame: str('frame'),
    commit: str('commit'),
    createdAt: String(data['created-at']),
    updatedAt: String(data['updated-at']),
    closedAt: str('closed-at'),
    description: s.Description ?? '',
    acceptance: s.Acceptance ?? '',
    evidence: s.Evidence ?? '',
    log: (s.Log ?? '')
      .split('\n')
      .filter((l) => l.startsWith('- '))
      .map((l) => l.slice(2)),
  };
}

export function createTaskStore(runDir: string, clock: Clock): TaskStore {
  const dir = `${runDir}/tasks`;
  const lockKey = `${dir}/*`;

  async function fileFor(id: string): Promise<string> {
    let names: string[] = [];
    try {
      names = await readdir(dir);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
    const hit = names.find((n) => n.startsWith(`${id}-`) && n.endsWith('.md'));
    if (!hit) throw new Error(`task not found: ${id}`);
    return `${dir}/${hit}`;
  }

  async function load(id: string): Promise<Task> {
    const { data, body } = await readFrontmatter(await fileFor(id));
    return parseTask(data, body);
  }

  async function save(file: string, t: Task): Promise<void> {
    const { data, body } = render(t);
    await writeFrontmatter(file, data, body);
  }

  async function all(): Promise<Task[]> {
    let names: string[] = [];
    try {
      names = await readdir(dir);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
    const out: Task[] = [];
    for (const n of names.filter((x) => /^T-\d+-.*\.md$/.test(x)).sort()) {
      const { data, body } = await readFrontmatter(`${dir}/${n}`);
      out.push(parseTask(data, body));
    }
    return out;
  }

  const byOrder = (a: Task, b: Task) => a.order - b.order || a.id.localeCompare(b.id);

  return {
    create(t, by) {
      return serialized(lockKey, async () => {
        await mkdir(dir, { recursive: true });
        const { id } = await nextSequence(runDir, 'T');
        const existing = await all();
        const now = isoSeconds(clock.now());
        const task: Task = {
          id,
          title: t.title,
          summary: t.summary,
          status: 'new',
          priority: t.priority ?? 'normal',
          order: t.order ?? existing.reduce((m, x) => Math.max(m, x.order), 0) + 1,
          parent: t.parent,
          ...(t.concepts && t.concepts.length > 0 ? { concepts: t.concepts } : {}),
          createdAt: now,
          updatedAt: now,
          description: t.description,
          acceptance: t.acceptance,
          evidence: '',
          log: [`${now} new by ${by}`],
        };
        await save(`${dir}/${id}-${slugify(t.title)}.md`, task);
        return task;
      });
    },
    get: load,
    path: fileFor,
    update(id, patch, by) {
      return serialized(lockKey, async () => {
        const file = await fileFor(id);
        const { data, body } = await readFrontmatter(file);
        const t = parseTask(data, body);
        const now = isoSeconds(clock.now());
        if (patch.title !== undefined) t.title = patch.title;
        if (patch.summary !== undefined) t.summary = patch.summary;
        if (patch.priority !== undefined) t.priority = patch.priority;
        if (patch.order !== undefined) t.order = patch.order;
        if (patch.acceptance !== undefined) t.acceptance = patch.acceptance;
        if (patch.frame !== undefined) t.frame = patch.frame;
        if (patch.commit !== undefined) t.commit = patch.commit;
        if (patch.appendEvidence !== undefined) {
          t.evidence = t.evidence ? `${t.evidence}\n${patch.appendEvidence}` : patch.appendEvidence;
        }
        if (patch.status !== undefined) {
          t.status = patch.status;
          t.log.push(`${now} ${patch.status} by ${by}`);
          t.closedAt = patch.status === 'done' || patch.status === 'discarded' ? now : undefined;
        }
        if (patch.appendLog !== undefined) t.log.push(`${now} ${patch.appendLog}`);
        t.updatedAt = now;
        await save(file, t);
        return t;
      });
    },
    async uncommitted() {
      return (await all())
        .filter((t) => t.status === 'done' && t.commit === undefined)
        .sort((a, b) => (a.closedAt ?? '').localeCompare(b.closedAt ?? '') || a.id.localeCompare(b.id));
    },
    async list(filter) {
      return (await all())
        .filter((t) => !filter?.status || filter.status.includes(t.status))
        .filter((t) => !filter?.parent || t.parent === filter.parent)
        .sort(byOrder);
    },
  };
}
