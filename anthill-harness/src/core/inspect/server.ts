/** `serve`: JSON over HTTP, the live stream, the web view and MCP at /mcp. Read-only; binds 127.0.0.1. */
import { createReadStream } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { readEventsFrom } from './follow.ts';
import { createMcpServer } from './mcp.ts';
import type { Inspector } from './queries.ts';
import { InspectError } from './types.ts';

export interface ServerOpts {
  inspector: Inspector;
  port: number;
  host?: string;
  webDir?: string;
}
export interface RunningServer {
  port: number;
  url: string;
  close(): Promise<void>;
}

const STATIC: Record<string, { file: string; type: string }> = {
  '/': { file: 'index.html', type: 'text/html; charset=utf-8' },
  '/app.js': { file: 'app.js', type: 'text/javascript; charset=utf-8' },
  '/style.css': { file: 'style.css', type: 'text/css; charset=utf-8' },
};
const DEFAULT_WEB = resolve(dirname(fileURLToPath(import.meta.url)), '../../../web/inspector');
const MAX_BODY = 1_000_000;

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}
function sendError(res: ServerResponse, status: number, code: string, message: string): void {
  sendJson(res, status, { error: { code, message } });
}
function sendText(res: ServerResponse, text: string): void {
  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
  res.end(text);
}

class Args {
  constructor(private q: URLSearchParams) {}
  str(k: string): string | undefined {
    const v = this.q.get(k);
    return v === null || v === '' ? undefined : v;
  }
  int(k: string): number | undefined {
    const v = this.str(k);
    if (v === undefined) return undefined;
    const n = Number(v);
    if (!Number.isInteger(n)) throw new InspectError('bad_request', `${k} must be an integer, got "${v}"`);
    return n;
  }
  bool(k: string): boolean | undefined {
    const v = this.str(k);
    if (v === undefined) return undefined;
    if (v === 'true' || v === '1') return true;
    if (v === 'false' || v === '0') return false;
    throw new InspectError('bad_request', `${k} must be true, false, 1 or 0, got "${v}"`);
  }
  list(k: string): string[] | undefined {
    return this.str(k)?.split(',').map((x) => x.trim()).filter(Boolean);
  }
}

const opt = <T extends object>(o: T): Partial<T> => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;

async function handleApi(ins: Inspector, name: string, a: Args, res: ServerResponse): Promise<void> {
  const run = a.str('run');
  const text = a.str('format') === 'text';
  switch (name) {
    case 'list_runs': return sendJson(res, 200, await ins.listRuns());
    case 'run_summary': return text ? sendText(res, await ins.runSummaryText(run)) : sendJson(res, 200, await ins.runSummary(run));
    case 'frame_tree': {
      const args = opt({ under: a.str('under'), depth: a.int('depth') });
      return text ? sendText(res, await ins.frameTreeText(run, args)) : sendJson(res, 200, await ins.frameTree(run, args));
    }
    case 'active_path': return sendJson(res, 200, await ins.activePath(run, a.str('at')));
    case 'frame_detail': {
      const frame = a.str('frame');
      if (!frame) throw new InspectError('bad_request', 'frame is required');
      return text ? sendText(res, await ins.frameDetailText(run, frame)) : sendJson(res, 200, await ins.frameDetail(run, frame, a.bool('history') === true));
    }
    case 'timeline':
      return sendJson(res, 200, await ins.timeline(run, opt({ since: a.str('since'), after: a.int('after'), frame: a.str('frame'), kinds: a.list('kinds'), tools: a.bool('tools'), limit: a.int('limit') })));
    case 'activity': return sendJson(res, 200, await ins.activity(run, opt({ frame: a.str('frame'), last: a.int('last') })));
    case 'cost': return sendJson(res, 200, await ins.cost(run, a.str('under')));
    case 'escalations': return sendJson(res, 200, await ins.escalations(run, a.bool('open')));
    case 'read_file': {
      const path = a.str('path');
      if (path === undefined) throw new InspectError('bad_request', 'path is required');
      return sendJson(res, 200, await ins.readFile(run, path));
    }
    case 'view': return sendJson(res, 200, await ins.view(run, a.str('at')));
    case 'raw': {
      const path = a.str('path');
      if (path === undefined) throw new InspectError('bad_request', 'path is required');
      const f = await ins.rawFile(run, path);
      res.writeHead(200, { 'content-type': f.mime, 'content-length': f.size, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      createReadStream(f.real).pipe(res);
      return;
    }
    case 'stream': return stream(ins, a, res);
    default: throw new InspectError('not_found', `no such endpoint: /api/${name}`);
  }
}

async function stream(ins: Inspector, a: Args, res: ServerResponse): Promise<void> {
  const ref = await ins.resolve(a.str('run'));
  const last = (res.req as IncomingMessage).headers['last-event-id'];
  const fromHeader = typeof last === 'string' && /^\d+$/.test(last) ? Number(last) : undefined;
  let offset = fromHeader ?? a.int('from') ?? (await ins.eventsSize(ref));
  res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' });
  res.write('retry: 2000\n\n');
  let closed = false;
  let busy = false;
  const finish = () => {
    closed = true;
    clearInterval(poll);
    clearInterval(beat);
  };
  const tick = async () => {
    if (closed || busy) return;
    busy = true;
    try {
      const st = await ins.runState(ref); // read before draining: events written before the end are delivered first
      const batch = await readEventsFrom(`${ref.path}/events.jsonl`, offset);
      for (const { offset: o, event } of batch.events) res.write(`id: ${o}\nevent: harness\ndata: ${JSON.stringify(event)}\n\n`);
      offset = batch.offset;
      if (!st.live && st.status !== 'running') {
        res.write(`event: end\ndata: ${JSON.stringify({ status: st.status })}\n\n`);
        finish();
        res.end();
      }
    } catch {
      finish();
      res.end();
    } finally {
      busy = false;
    }
  };
  const poll = setInterval(() => void tick(), 1000);
  const beat = setInterval(() => !closed && res.write(': keep-alive\n\n'), 15_000);
  res.on('close', finish);
  void tick();
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let n = 0;
  for await (const c of req) {
    n += (c as Buffer).length;
    if (n > MAX_BODY) throw new InspectError('too_large', 'request body too large');
    chunks.push(c as Buffer);
  }
  if (n === 0) return undefined;
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new InspectError('bad_request', 'invalid JSON');
  }
}

export async function startServer(opts: ServerOpts): Promise<RunningServer> {
  const host = opts.host ?? '127.0.0.1';
  const webDir = opts.webDir ?? DEFAULT_WEB;
  const ins = opts.inspector;
  let boundPort = opts.port;

  const hostOk = (h: string | undefined): boolean => h === `127.0.0.1:${boundPort}` || h === `localhost:${boundPort}`;
  const originOk = (o: string | undefined): boolean => {
    if (!o) return true;
    try {
      const u = new URL(o);
      return u.hostname === '127.0.0.1' || u.hostname === 'localhost';
    } catch {
      return false;
    }
  };

  const server: Server = createServer((req, res) => {
    void (async () => {
      try {
        if (!hostOk(req.headers.host)) return sendError(res, 403, 'forbidden_host', 'host not allowed');
        const url = new URL(req.url ?? '/', `http://${req.headers.host}`);
        const path = url.pathname;
        if (path === '/mcp') {
          if (!originOk(req.headers.origin)) return sendError(res, 403, 'forbidden_host', 'origin not allowed');
          if (req.method !== 'POST') {
            res.writeHead(405, { allow: 'POST' });
            return void res.end();
          }
          const body = await readBody(req);
          const mcp = createMcpServer(ins);
          const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
          res.on('close', () => void transport.close().then(() => mcp.close()).catch(() => undefined));
          await mcp.connect(transport);
          await transport.handleRequest(req, res, body);
          return;
        }
        if (path.startsWith('/api/')) {
          if (req.method !== 'GET') return sendError(res, 400, 'bad_request', 'GET only');
          await handleApi(ins, path.slice(5), new Args(url.searchParams), res);
          return;
        }
        const st = STATIC[path];
        if (st && req.method === 'GET') {
          try {
            const body = await readFile(`${webDir}/${st.file}`);
            res.writeHead(200, { 'content-type': st.type, 'cache-control': 'no-store' });
            return void res.end(body);
          } catch {
            return sendError(res, 404, 'not_found', `${st.file} is not available`);
          }
        }
        sendError(res, 404, 'not_found', `not found: ${path}`);
      } catch (e) {
        if (res.headersSent) return void res.end();
        if (e instanceof InspectError) return sendError(res, e.status, e.code, e.message);
        sendError(res, 500, 'internal', (e as Error).message);
      }
    })();
  });

  await new Promise<void>((ok, fail) => {
    server.once('error', fail);
    server.listen(opts.port, host, () => {
      server.off('error', fail);
      ok();
    });
  });
  boundPort = (server.address() as AddressInfo).port;
  return {
    port: boundPort,
    url: `http://${host}:${boundPort}/`,
    close: () =>
      new Promise<void>((done) => {
        server.close(() => done());
        server.closeAllConnections();
      }),
  };
}
