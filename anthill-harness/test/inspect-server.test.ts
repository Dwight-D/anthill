import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { fixedClock } from '../src/core/clock.ts';
import { readEventsFrom } from '../src/core/inspect/follow.ts';
import { createInspector } from '../src/core/inspect/queries.ts';
import { startServer } from '../src/core/inspect/server.ts';
import { GOAL, LIVE_NOW, PNG_BYTES, buildFixture, makeLiveRun, snapshotTree } from './inspect-fixture.ts';

const HARNESS_DIR = join(import.meta.dirname, '..');
const fx = await buildFixture();
const srv = await startServer({
  inspector: createInspector({ root: fx.root, clock: fixedClock(LIVE_NOW, 0) }),
  port: 0,
  webDir: join(HARNESS_DIR, 'web', 'inspector'),
});
const base = `http://127.0.0.1:${srv.port}`;
const dirs = [fx.trial, fx.plain, fx.live, fx.dead, fx.legacy, fx.old];
const before = new Map(dirs.map((d) => [d, snapshotTree(d)]));
const extra: (() => void)[] = [];
after(async () => {
  await srv.close();
  for (const f of extra) f();
  fx.cleanup();
});

const get = (path: string, init?: RequestInit) => fetch(base + path, init);
async function json(path: string): Promise<{ status: number; headers: Headers; body: any }> {
  const r = await get(path);
  return { status: r.status, headers: r.headers, body: await r.json() };
}
/** A request with a chosen Host or Origin header (fetch will not let a test set Host). */
function raw(method: string, path: string, headers: Record<string, string>, body?: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port: srv.port, method, path, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}
const T = 'run=trialrun';

// ---------------------------------------------------------------- the /api/ paths

test('every JSON answer carries asOf and live, JSON content type and no-store', async () => {
  const r = await json('/api/list_runs');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'application/json; charset=utf-8');
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.equal(typeof r.body.asOf, 'string');
  assert.equal(typeof r.body.live, 'boolean');
  assert.ok(Array.isArray(r.body.runs) && r.body.runs.length >= 5);
});

test('/api/run_summary: json, text, and the default run', async () => {
  const j = await json(`/api/run_summary?${T}`);
  assert.equal(j.body.run.name, 'trialrun');
  assert.equal(j.body.path[0].trial.rivals.length, 3);
  assert.ok(Array.isArray(j.body.alerts) && Array.isArray(j.body.recent));
  const t = await get(`/api/run_summary?${T}&format=text`);
  assert.equal(t.headers.get('content-type'), 'text/plain; charset=utf-8');
  const txt = await t.text();
  assert.match(txt, new RegExp(GOAL));
  assert.match(txt, /F-0001\/T1/);
  const d = await json('/api/run_summary');
  assert.equal(d.body.run.name, 'liverun', 'without run: the newest live run');
});

test('/api/frame_tree, active_path, frame_detail', async () => {
  const tree = await json(`/api/frame_tree?${T}&depth=1`);
  assert.equal(tree.body.root.id, 'F-0001');
  assert.ok(tree.body.root.children.every((c: any) => c.children.length === 0));
  const treeText = await get(`/api/frame_tree?${T}&format=text`);
  assert.match(await treeText.text(), /F-0006/);
  const ap = await json(`/api/active_path?${T}`);
  assert.equal(ap.body.pathSource, 'root');
  assert.equal(ap.body.path[0].id, 'F-0001');
  const live = await json('/api/active_path?run=liverun');
  assert.deepEqual(live.body.path.map((l: any) => l.id), ['F-0001', 'F-0005', 'F-0006']);
  assert.equal(live.body.live, true);
  const fd = await json(`/api/frame_detail?${T}&frame=F-0001&history=true`);
  assert.equal(fd.body.versions.length, 3);
  assert.equal((await json(`/api/frame_detail?${T}&frame=F-0001&history=0`)).body.versions, undefined);
  const fdt = await get(`/api/frame_detail?${T}&frame=F-0002&format=text`);
  assert.equal(fdt.headers.get('content-type'), 'text/plain; charset=utf-8');
  assert.match(await fdt.text(), /BET-ALPHA/);
});

test('/api/timeline, activity, cost, escalations', async () => {
  const tl = await json(`/api/timeline?${T}&limit=3`);
  assert.equal(tl.body.entries.length, 3);
  assert.equal(tl.body.next, tl.body.entries[2].seq);
  const kinds = await json(`/api/timeline?${T}&kinds=trial,trial_end`);
  assert.deepEqual(kinds.body.entries.map((e: any) => e.kind), ['trial', 'trial_end']);
  const tools = await json(`/api/timeline?${T}&frame=F-0006&tools=1`);
  assert.ok(tools.body.entries.some((e: any) => e.kind === 'tool'));
  const noTools = await json(`/api/timeline?${T}&frame=F-0006&tools=false`);
  assert.ok(noTools.body.entries.every((e: any) => e.kind !== 'tool'));
  const act = await json(`/api/activity?${T}&frame=F-0006&last=1`);
  assert.equal(act.body.frame, 'F-0006');
  assert.equal(act.body.recentTools.length, 1);
  const cost = await json(`/api/cost?${T}&under=F-0005`);
  assert.deepEqual(cost.body.rows.map((r: any) => r.id), ['F-0005', 'F-0006']);
  assert.equal(cost.body.priceBasis, 'configured prices');
  const esc = await json(`/api/escalations?${T}&open=true`);
  assert.deepEqual(esc.body.escalations, []);
});

test('/api/view and /api/view?at', async () => {
  const v = await json(`/api/view?${T}`);
  for (const k of ['run', 'path', 'pathSource', 'timestrip', 'returns', 'needsPerson', 'alerts']) assert.ok(k in v.body, k);
  assert.equal(v.body.path[0].trial.rivals.length, 3);
  const live = await json('/api/view?run=liverun');
  assert.equal(live.body.path[2].atWork, true);
  assert.equal(live.body.alerts.find((a: any) => a.rule === 'stall').active, true);
  const plain = await json('/api/view?run=plainrun');
  assert.equal(plain.body.path[0].trial, undefined);
});

test('/api/read_file and /api/raw', async () => {
  const f = await json(`/api/read_file?${T}&path=frames/F-0002/frame.json`);
  assert.equal(f.body.kind, 'text');
  assert.match(f.body.text, /F-0002/);
  const dir = await json(`/api/read_file?${T}&path=frames`);
  assert.equal(dir.body.kind, 'dir');
  const img = await get(`/api/raw?${T}&path=scratch/pic.png`);
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await img.arrayBuffer()), PNG_BYTES);
  const txt = await get(`/api/raw?${T}&path=frames/F-0002/frame.json`);
  assert.match(txt.headers.get('content-type') ?? '', /^text\/plain/);
  assert.equal((await get(`/api/raw?${T}&path=scratch/blob.bin`)).status, 415);
});

test('errors: bad_request, unknown_run, unknown_frame, not_found, binary', async () => {
  const noFrame = await json(`/api/frame_detail?${T}`);
  assert.equal(noFrame.status, 400);
  assert.equal(noFrame.body.error.code, 'bad_request');
  assert.equal(typeof noFrame.body.error.message, 'string');
  const noPath = await json(`/api/read_file?${T}`);
  assert.equal(noPath.status, 400);
  const badInt = await json(`/api/timeline?${T}&limit=abc`);
  assert.equal(badInt.status, 400);
  const run = await json('/api/run_summary?run=nope');
  assert.equal(run.status, 404);
  assert.equal(run.body.error.code, 'unknown_run');
  const fr = await json(`/api/frame_detail?${T}&frame=F-0099`);
  assert.equal(fr.status, 404);
  assert.equal(fr.body.error.code, 'unknown_frame');
  const nf = await json(`/api/read_file?${T}&path=no/such`);
  assert.equal(nf.status, 404);
  assert.equal(nf.body.error.code, 'not_found');
  const bin = await json(`/api/read_file?${T}&path=scratch/blob.bin`);
  assert.equal(bin.status, 415);
  assert.equal(bin.body.error.code, 'binary');
  const missing = await json('/api/no_such_query');
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, 'not_found');
});

test('files outside the run directory are refused with 403 outside_run (.., absolute, symlink; read_file and raw)', async () => {
  for (const p of ['../plainrun', '../../../../../../etc/hosts', '/etc/hosts', 'scratch/link-out.txt']) {
    const r = await json(`/api/read_file?${T}&path=${encodeURIComponent(p)}`);
    assert.equal(r.status, 403, p);
    assert.equal(r.body.error.code, 'outside_run', p);
    const w = await get(`/api/raw?${T}&path=${encodeURIComponent(p)}`);
    assert.equal(w.status, 403, `raw ${p}`);
  }
});

test('a Host other than 127.0.0.1:<port> or localhost:<port> is refused', async () => {
  const bad = await raw('GET', '/api/list_runs', { host: 'evil.example:80' });
  assert.equal(bad.status, 403);
  assert.equal(JSON.parse(bad.body).error.code, 'forbidden_host');
  assert.equal((await raw('GET', '/api/list_runs', { host: `localhost:${srv.port}` })).status, 200);
  assert.equal((await raw('GET', '/api/list_runs', { host: `127.0.0.1:${srv.port}` })).status, 200);
});

// ---------------------------------------------------------------- the web view

test('the web view is served at /, /app.js and /style.css; anything else is 404', async () => {
  const idx = await get('/');
  assert.equal(idx.status, 200);
  assert.match(idx.headers.get('content-type') ?? '', /^text\/html/);
  assert.match(await idx.text(), /<html/i);
  const js = await get('/app.js');
  assert.equal(js.status, 200);
  assert.match(js.headers.get('content-type') ?? '', /javascript/);
  assert.equal(await js.text(), readFileSync(join(HARNESS_DIR, 'web', 'inspector', 'app.js'), 'utf8'));
  const css = await get('/style.css');
  assert.equal(css.status, 200);
  assert.match(css.headers.get('content-type') ?? '', /css/);
  assert.equal((await get('/index.html')).status, 404);
  assert.equal((await get('/package.json')).status, 404);
  assert.equal((await raw('GET', '/..%2fpackage.json', { host: `127.0.0.1:${srv.port}` })).status, 404);
  assert.equal((await raw('GET', '/%2e%2e/package.json', { host: `127.0.0.1:${srv.port}` })).status, 404);
});

// ---------------------------------------------------------------- the stream

/** Reads an SSE response until `done(text)` is true, a timeout, or the end of the body. */
async function readSse(res: Response, done: (text: string) => boolean, ms = 10_000): Promise<{ text: string; closed: boolean }> {
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let text = '';
  const stop = Date.now() + ms;
  while (Date.now() < stop) {
    const r = await Promise.race([reader.read(), new Promise<null>((r) => setTimeout(() => r(null), Math.max(1, stop - Date.now())))]);
    if (r === null) break;
    if (r.done) return { text, closed: true };
    text += dec.decode(r.value, { stream: true });
    if (done(text)) break;
  }
  await reader.cancel().catch(() => {});
  return { text, closed: false };
}
const frames = (text: string) =>
  text
    .split('\n\n')
    .map((b) => b.split('\n'))
    .filter((l) => l.some((x) => x.startsWith('event: harness')))
    .map((l) => ({ id: Number(l.find((x) => x.startsWith('id: '))!.slice(4)), data: JSON.parse(l.find((x) => x.startsWith('data: '))!.slice(6)) }));

test('stream of a finished run: retry, every event with its byte offset, then end with the status, then close', async () => {
  const ac = new AbortController();
  const res = await get(`/api/stream?${T}&from=0`, { signal: ac.signal });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') ?? '', /^text\/event-stream/);
  const { text, closed } = await readSse(res, () => false, 15_000);
  assert.ok(closed, 'the server closes after the end event');
  assert.ok(text.startsWith('retry: 2000'));
  const fs = frames(text);
  const lines = readFileSync(join(fx.trial, 'events.jsonl'), 'utf8').split('\n').filter(Boolean);
  assert.equal(fs.length, lines.length);
  assert.equal(fs[0]!.data.type, 'run_start');
  assert.deepEqual(fs.map((f) => f.data), lines.map((l) => JSON.parse(l)));
  assert.equal(fs.at(-1)!.id, statSync(join(fx.trial, 'events.jsonl')).size);
  assert.match(text, /event: end\ndata: \{"status":"done"\}/);
  ac.abort();
});

test('stream resumes after Last-Event-ID and by default sends only new events', async () => {
  const first = await readSse(await get(`/api/stream?${T}&from=0`), (t) => frames(t).length >= 2, 10_000);
  const fs = frames(first.text);
  const again = await readSse(await get(`/api/stream?${T}&from=0`, { headers: { 'Last-Event-ID': String(fs[0]!.id) } }), () => false, 15_000);
  assert.deepEqual(frames(again.text)[0]!.data, fs[1]!.data);
  const fresh = await readSse(await get(`/api/stream?${T}`), () => false, 15_000);
  assert.equal(frames(fresh.text).length, 0, 'a finished run, no from: nothing new, then end');
  assert.match(fresh.text, /event: end/);
});

test('stream of a live run delivers a line appended after connect, never a partial line', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-stream-'));
  extra.push(() => rmSync(dir, { recursive: true, force: true }));
  const root = join(dir, 'runs');
  mkdirSync(root);
  const run = makeLiveRun(root, fx.trial, 'streamrun');
  const s = await startServer({ inspector: createInspector({ root }), port: 0, webDir: join(HARNESS_DIR, 'web', 'inspector') });
  try {
    const file = join(run, 'events.jsonl');
    const ac = new AbortController();
    const res = await fetch(`http://127.0.0.1:${s.port}/api/stream?run=streamrun`, { signal: ac.signal });
    const line = JSON.stringify({ ts: '2026-12-21T10:31:00Z', frame: 'F-0006', type: 'tool_result', id: 'live-1', name: 'shell', chars: 3, isError: false });
    const reading = readSse(res, (t) => frames(t).length >= 1, 12_000);
    await new Promise((r) => setTimeout(r, 300));
    appendFileSync(file, line.slice(0, 20)); // a truncated last line
    await new Promise((r) => setTimeout(r, 1600));
    appendFileSync(file, line.slice(20) + '\n');
    const { text } = await reading;
    const fs = frames(text);
    assert.equal(fs.length, 1);
    assert.deepEqual(fs[0]!.data, JSON.parse(line));
    assert.equal(fs[0]!.id, statSync(file).size, 'the offset is past the completed line');
    assert.ok(!text.includes('event: end'), 'a live run does not end');
    ac.abort();
  } finally {
    await s.close();
  }
});

test('readEventsFrom reads complete lines from an offset, skips a bad line and leaves a truncated one', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-follow-'));
  extra.push(() => rmSync(dir, { recursive: true, force: true }));
  const f = join(dir, 'events.jsonl');
  const a = '{"ts":"2026-12-21T10:00:00Z","type":"run_start"}\n';
  const bad = 'not json\n';
  const b = '{"ts":"2026-12-21T10:00:01Z","type":"frame_start","frame":"F-0001"}\n';
  appendFileSync(f, a + bad + b + '{"ts":"2026-12-21T10:00:02Z","ty');
  const r = await readEventsFrom(f, 0);
  assert.deepEqual(r.events.map((e) => e.event.type), ['run_start', 'frame_start']);
  assert.equal(r.events[0]!.offset, Buffer.byteLength(a));
  assert.equal(r.offset, Buffer.byteLength(a + bad + b));
  const rest = await readEventsFrom(f, Buffer.byteLength(a));
  assert.deepEqual(rest.events.map((e) => e.event.type), ['frame_start']);
  appendFileSync(f, 'pe":"usage"}\n');
  assert.deepEqual((await readEventsFrom(f, r.offset)).events.map((e) => e.event.type), ['usage']);
});

// ---------------------------------------------------------------- MCP

const TOOLS = ['list_runs', 'run_summary', 'frame_tree', 'active_path', 'frame_detail', 'timeline', 'activity', 'cost', 'escalations', 'read_file'];

async function exerciseMcp(client: Client): Promise<void> {
  const listed = await client.listTools();
  assert.deepEqual(listed.tools.map((t) => t.name).sort(), [...TOOLS].sort());
  const sum = await client.callTool({ name: 'run_summary', arguments: { run: 'trialrun' } });
  const block = (sum.content as { type: string; text: string }[])[0]!;
  assert.equal(block.type, 'text');
  assert.match(block.text, new RegExp(GOAL));
  assert.match(block.text, /F-0001\/T1/);
  assert.ok(!block.text.trim().startsWith('{'), 'run_summary is plain text by default');
  const tree = await client.callTool({ name: 'frame_tree', arguments: { run: 'trialrun', depth: 1 } });
  assert.equal(JSON.parse((tree.content as { text: string }[])[0]!.text).root.id, 'F-0001');
  const list = await client.callTool({ name: 'list_runs', arguments: {} });
  assert.ok(JSON.parse((list.content as { text: string }[])[0]!.text).runs.length >= 5);
  const live = await client.callTool({ name: 'activity', arguments: { run: 'liverun' } });
  assert.equal(JSON.parse((live.content as { text: string }[])[0]!.text).inFlight.name, 'shell');
  const img = await client.callTool({ name: 'read_file', arguments: { run: 'trialrun', path: 'scratch/pic.png' } });
  const ib = (img.content as { type: string; mimeType?: string; data?: string }[])[0]!;
  assert.equal(ib.type, 'image');
  assert.equal(ib.mimeType, 'image/png');
  assert.equal(ib.data, PNG_BYTES.toString('base64'));
  const bad = await client.callTool({ name: 'run_summary', arguments: { run: 'nope' } });
  assert.equal(bad.isError, true);
  const out = await client.callTool({ name: 'read_file', arguments: { run: 'trialrun', path: '../plainrun' } });
  assert.equal(out.isError, true);
}

test('MCP at /mcp lists the tools and answers, including the plain-text summary', async () => {
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`)));
  try {
    await exerciseMcp(client);
  } finally {
    await client.close();
  }
});

test('/mcp: GET and DELETE are 405; a foreign Origin is refused', async () => {
  assert.equal((await get('/mcp')).status, 405);
  assert.equal((await get('/mcp', { method: 'DELETE' })).status, 405);
  const r = await raw('POST', '/mcp', { host: `127.0.0.1:${srv.port}`, origin: 'http://evil.example', 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, '{"jsonrpc":"2.0","id":1,"method":"tools/list"}');
  assert.equal(r.status, 403);
});

test('MCP over stdio lists the tools and answers', async () => {
  const client = new Client({ name: 'test', version: '1' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['--import', 'tsx', 'src/cli.ts', 'mcp', '--runs', fx.root],
    cwd: HARNESS_DIR,
    stderr: 'ignore',
  });
  await client.connect(transport);
  try {
    const listed = await client.listTools();
    assert.deepEqual(listed.tools.map((t) => t.name).sort(), [...TOOLS].sort());
    const sum = await client.callTool({ name: 'run_summary', arguments: { run: 'trialrun' } });
    assert.match((sum.content as { text: string }[])[0]!.text, new RegExp(GOAL));
    const bad = await client.callTool({ name: 'run_summary', arguments: { run: 'nope' } });
    assert.equal(bad.isError, true);
  } finally {
    await client.close();
  }
});

// ---------------------------------------------------------------- read-only

test('after every request above the run directories are unchanged', () => {
  for (const [d, snap] of before) assert.deepEqual(snapshotTree(d), snap, basename(d));
});
