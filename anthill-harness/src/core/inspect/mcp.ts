/** The inspector's tools over MCP: one tool per section D query, same names and arguments. */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import type { Inspector } from './queries.ts';

type Content = { type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string };
interface ToolResult {
  [k: string]: unknown;
  content: Content[];
  isError?: boolean;
}

const json = (v: unknown): ToolResult => ({ content: [{ type: 'text', text: JSON.stringify(v, null, 2) }] });
const text = (t: string): ToolResult => ({ content: [{ type: 'text', text: t }] });
const wrap = async (fn: () => Promise<ToolResult>): Promise<ToolResult> => {
  try {
    return await fn();
  } catch (e) {
    return { content: [{ type: 'text', text: (e as Error).message }], isError: true };
  }
};

const run = z.string().optional().describe('Run: key <name>/<id>, a name (its latest run) or a run id. Omitted: the newest live run, else the newest.');
const format = z.enum(['text', 'json']).optional();

export const TOOL_NAMES = ['list_runs', 'run_summary', 'frame_tree', 'active_path', 'frame_detail', 'timeline', 'activity', 'cost', 'escalations', 'read_file'] as const;

export function createMcpServer(ins: Inspector): McpServer {
  const server = new McpServer({ name: 'anthill-harness-inspector', version: '0.1.0' });
  const tool = <S extends z.ZodRawShape>(name: string, description: string, inputSchema: S, cb: (a: z.infer<z.ZodObject<S>>) => Promise<ToolResult>) =>
    server.registerTool(name, { description, inputSchema }, ((a: z.infer<z.ZodObject<S>>) => wrap(() => cb(a))) as never);

  tool('list_runs', 'List the runs under the runs root, newest first: key, status, live, cost, goal.', {}, async () => json(await ins.listRuns()));
  tool('run_summary', 'The state of a run in one page: goal, active path, what came back, open assumptions, alerts, cost. Text by default.', { run, format }, async (a) =>
    a.format === 'json' ? json(await ins.runSummary(a.run)) : text(await ins.runSummaryText(a.run)));
  tool('frame_tree', 'The frames of a run as a tree, with a status phrase and cost per row.', { run, under: z.string().optional(), depth: z.number().int().min(0).optional(), format }, async (a) =>
    a.format === 'text' ? text(await ins.frameTreeText(a.run, { ...(a.under ? { under: a.under } : {}), ...(a.depth !== undefined ? { depth: a.depth } : {}) })) : json(await ins.frameTree(a.run, { ...(a.under ? { under: a.under } : {}), ...(a.depth !== undefined ? { depth: a.depth } : {}) })));
  tool('active_path', 'The frames from the root to the frame at work: want, bar, row of bets, the bet being taken. `at` rebuilds the path at an earlier time.', { run, at: z.string().optional().describe('ISO timestamp') }, async (a) => json(await ins.activePath(a.run, a.at)));
  tool('frame_detail', 'One frame: state, versions with diffs, children (expected beside came back), answer, activity, cost, files.', { run, frame: z.string(), history: z.boolean().optional(), format }, async (a) =>
    a.format === 'text' ? text(await ins.frameDetailText(a.run, a.frame)) : json(await ins.frameDetail(a.run, a.frame, a.history === true)));
  tool('timeline', 'Events of a run as one line each. Tool calls and what frames said only with tools=true.', {
    run, since: z.string().optional(), after: z.number().int().optional(), frame: z.string().optional(), kinds: z.array(z.string()).optional(), tools: z.boolean().optional(), limit: z.number().int().min(1).optional(),
  }, async (a) => json(await ins.timeline(a.run, {
    ...(a.since ? { since: a.since } : {}), ...(a.after !== undefined ? { after: a.after } : {}), ...(a.frame ? { frame: a.frame } : {}),
    ...(a.kinds ? { kinds: a.kinds } : {}), ...(a.tools !== undefined ? { tools: a.tools } : {}), ...(a.limit ? { limit: a.limit } : {}),
  })));
  tool('activity', 'What a frame is doing now: in-flight tool, recent tools, what it said, context, idle time.', { run, frame: z.string().optional(), last: z.number().int().min(1).optional() }, async (a) =>
    json(await ins.activity(a.run, { ...(a.frame ? { frame: a.frame } : {}), ...(a.last ? { last: a.last } : {}) })));
  tool('cost', 'Cost by subtree at the configured prices, with budget, share and time.', { run, under: z.string().optional() }, async (a) => json(await ins.cost(a.run, a.under)));
  tool('escalations', 'The escalations of a run.', { run, open: z.boolean().optional() }, async (a) => json(await ins.escalations(a.run, a.open)));
  tool('read_file', 'A text or image file under the run directory (scratch, spill, head.md, summary.md). Refused outside it.', { run, path: z.string().describe('Relative to the run directory') }, async (a) => {
    const r = await ins.readFile(a.run, a.path);
    if (r.kind === 'image') return { content: [{ type: 'image', data: r.data!, mimeType: r.mimeType! }, { type: 'text', text: r.path }] };
    if (r.kind === 'text') return text(`${r.text ?? ''}${r.truncated ? '\n[truncated]' : ''}`);
    return json(r);
  });
  return server;
}

/** Serve the tools over stdio until the client closes it. Nothing else writes to stdout. */
export async function serveStdio(ins: Inspector): Promise<void> {
  const server = createMcpServer(ins);
  const transport = new StdioServerTransport();
  await new Promise<void>((done) => {
    transport.onclose = () => done();
    server.connect(transport).catch(() => done());
    process.stdin.once('end', done);
  });
  await server.close().catch(() => undefined);
}
