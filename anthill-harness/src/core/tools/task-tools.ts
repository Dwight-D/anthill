import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import type { ToolDef } from '../provider.ts';
import { createMapStore } from '../store/map-store.ts';
import type { Task, TaskStatus } from '../store/task-store.ts';
import { defineTool, fail, guardFor, ok, wrap, type ToolDeps } from './deps.ts';

const MAX_LIST_ROWS = 100;
const STATUS = z.enum(['new', 'in-progress', 'blocked', 'done', 'discarded']);
const PRIORITY = z.enum(['high', 'normal', 'low']);

const oneLine = (t: Task): string => `${t.id} ${t.status} (${t.priority}, order ${t.order}) — ${t.title}`;

export function taskCreateTool(deps: ToolDeps): ToolDef {
  return defineTool({
    name: 'task_create',
    description:
      'Create a task (T-NNNN). Returns its id and file path. concepts names entries of your concept map: when the task is handed off, their summaries and pointers go into the child\'s brief.',
    schema: {
      title: z.string().min(1),
      summary: z.string(),
      description: z.string(),
      acceptance: z.string(),
      priority: PRIORITY.optional(),
      order: z.number().int().optional(),
      parent: z.string().optional(),
      concepts: z.array(z.string()).optional(),
    },
    endsFrame: false,
    handler: wrap(
      deps,
      'task_create',
      async (
        a: {
          title: string;
          summary: string;
          description: string;
          acceptance: string;
          priority?: Task['priority'];
          order?: number;
          parent?: string;
          concepts?: string[];
        },
        ctx,
      ) => {
        if (a.parent) await deps.tasks.get(a.parent);
        if (a.concepts && a.concepts.length > 0) {
          const unknown = await createMapStore(ctx.runDir).unknown(a.concepts);
          if (unknown.length > 0) return fail(`unknown concepts: ${unknown.join(', ')}`);
        }
        const t = await deps.tasks.create(a, ctx.frameId);
        await deps.events.append({ type: 'task', frame: ctx.frameId, id: t.id, status: t.status, by: ctx.frameId });
        return ok(`${t.id} ${await deps.tasks.path(t.id)}`);
      },
    ),
  });
}

export function taskUpdateTool(deps: ToolDeps): ToolDef {
  return defineTool({
    name: 'task_update',
    description:
      'Update a task. `evidence` and `log` are appended. A task set to done is committed by the harness at the end of the cycle.',
    schema: {
      id: z.string(),
      status: STATUS.optional(),
      title: z.string().optional(),
      summary: z.string().optional(),
      priority: PRIORITY.optional(),
      order: z.number().int().optional(),
      acceptance: z.string().optional(),
      evidence: z.string().optional(),
      log: z.string().optional(),
    },
    endsFrame: false,
    handler: wrap(
      deps,
      'task_update',
      async (
        a: {
          id: string;
          status?: TaskStatus;
          title?: string;
          summary?: string;
          priority?: Task['priority'];
          order?: number;
          acceptance?: string;
          evidence?: string;
          log?: string;
        },
        ctx,
      ) => {
        if (a.status === 'done' && (await deps.frames.get(ctx.frameId)).kind === 'step') {
          return fail('a step cannot set a task done: record evidence, then complete_step; the parent sets it done by accepting the step (judge_step)');
        }
        const t = await deps.tasks.update(
          a.id,
          {
            status: a.status,
            title: a.title,
            summary: a.summary,
            priority: a.priority,
            order: a.order,
            acceptance: a.acceptance,
            appendEvidence: a.evidence,
            appendLog: a.log,
            frame: a.status === 'in-progress' ? ctx.frameId : undefined,
          },
          ctx.frameId,
        );
        if (a.status) {
          await deps.events.append({
            type: 'task',
            frame: ctx.frameId,
            id: t.id,
            status: t.status,
            by: ctx.frameId,
            ...(a.evidence ? { evidence: a.evidence.split('\n', 1)[0] } : {}),
          });
        }
        if (a.status === 'done' && deps.onTaskDone) {
          await deps.onTaskDone();
          return ok(oneLine(await deps.tasks.get(t.id)));
        }
        return ok(oneLine(t));
      },
    ),
  });
}

export function taskListTool(deps: ToolDeps): ToolDef {
  return defineTool({
    name: 'task_list',
    description: 'List tasks as a table (id | status | priority | order | title), at most 100 rows.',
    schema: { status: z.array(STATUS).optional(), parent: z.string().optional() },
    endsFrame: false,
    handler: wrap(deps, 'task_list', async (a: { status?: TaskStatus[]; parent?: string }) => {
      const tasks = await deps.tasks.list({ status: a.status, parent: a.parent });
      if (tasks.length === 0) return ok('No tasks.');
      const rows = tasks
        .slice(0, MAX_LIST_ROWS)
        .map((t) => `${t.id} | ${t.status} | ${t.priority} | ${t.order} | ${t.title}`);
      const more = tasks.length > MAX_LIST_ROWS ? [`+${tasks.length - MAX_LIST_ROWS} more`] : [];
      return ok(['id | status | priority | order | title', ...rows, ...more].join('\n'));
    }),
  });
}

export function taskShowTool(deps: ToolDeps): ToolDef {
  return defineTool({
    name: 'task_show',
    description: 'Show the full text of a task file.',
    schema: { id: z.string() },
    endsFrame: false,
    handler: wrap(deps, 'task_show', async (a: { id: string }, ctx) => {
      const file = await deps.tasks.path(a.id).catch(() => undefined);
      if (!file) return fail(`task not found: ${a.id}`);
      return ok(guardFor(deps, ctx)('task_show', await readFile(file, 'utf8')));
    }),
  });
}
