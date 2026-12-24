import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

/**
 * The adapter's view of the Codex app-server (HARNESS_SPEC §9a.2): requests, notifications and
 * server requests over one connection. Unit tests implement it in memory.
 */
export interface AppServerTransport {
  request<T>(method: string, params: unknown): Promise<T>;
  notify(method: string, params: unknown): void;
  onNotification(h: (method: string, params: unknown) => void): void;
  /** Server requests (e.g. `item/tool/call`); the handler's value is the response. */
  onServerRequest(h: (method: string, params: unknown) => Promise<unknown>): void;
  onClose(h: (reason: string) => void): void;
  close(): Promise<void>;
}

/** A JSON-RPC error response (also used for refused server requests). */
export class JsonRpcError extends Error {
  constructor(
    message: string,
    readonly code: number,
  ) {
    super(message);
  }
}

export interface SpawnAppServerOptions {
  /** Path of a `codex` executable; default: the pinned `@openai/codex` package's bin. */
  codexPath?: string | null;
  env: NodeJS.ProcessEnv;
  debug?: (msg: string) => void;
}

/** Command that starts `codex`: the override, or `node <@openai/codex bin>`. */
export function codexCommand(codexPath?: string | null): { cmd: string; args: string[] } {
  if (codexPath) return { cmd: codexPath, args: [] };
  const req = createRequire(import.meta.url);
  const pkgPath = req.resolve('@openai/codex/package.json');
  const pkg = req(pkgPath) as { bin?: string | Record<string, string> };
  const bin = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin?.codex;
  if (!bin) throw new Error('@openai/codex has no codex bin');
  return { cmd: process.execPath, args: [join(dirname(pkgPath), bin)] };
}

interface Pending {
  resolve(v: unknown): void;
  reject(e: Error): void;
}

/**
 * Starts `codex app-server --forced-login-method chatgpt` and speaks newline-delimited JSON-RPC on
 * its stdio. Each incoming line is handled on its own: a server-request handler is not awaited by
 * the read loop (a harness tool may run a whole nested run over this same connection).
 */
export async function spawnAppServer(opts: SpawnAppServerOptions): Promise<AppServerTransport> {
  const { cmd, args } = codexCommand(opts.codexPath);
  const child = spawn(cmd, [...args, 'app-server', '--forced-login-method', 'chatgpt'], {
    env: opts.env,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let nextId = 1;
  const pending = new Map<number | string, Pending>();
  const notifHandlers: ((m: string, p: unknown) => void)[] = [];
  const closeHandlers: ((reason: string) => void)[] = [];
  let serverRequest: ((m: string, p: unknown) => Promise<unknown>) | undefined;
  let closed: string | undefined;

  const write = (msg: unknown) => {
    if (closed !== undefined) return;
    child.stdin.write(JSON.stringify(msg) + '\n');
  };
  const finish = (reason: string) => {
    if (closed !== undefined) return;
    closed = reason;
    for (const p of pending.values()) p.reject(new Error(`codex app-server exited: ${reason}`));
    pending.clear();
    for (const h of closeHandlers) h(reason);
  };

  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (d: string) => opts.debug?.(`codex stderr: ${d.trimEnd()}`));
  child.on('error', (e) => finish(e.message));
  child.on('exit', (code, signal) => finish(signal ? `signal ${signal}` : `code ${code}`));
  child.stdin.on('error', (e) => finish(e.message));

  const handle = (line: string) => {
    let msg: { id?: number | string; method?: string; params?: unknown; result?: unknown; error?: { code: number; message: string } };
    try {
      msg = JSON.parse(line) as typeof msg;
    } catch {
      opts.debug?.(`codex: unparsable line: ${line.slice(0, 200)}`);
      return;
    }
    if (msg.method !== undefined && msg.id !== undefined) {
      const id = msg.id;
      const h = serverRequest;
      const run = h ? h(msg.method, msg.params) : Promise.reject(new JsonRpcError(`no handler for ${msg.method}`, -32601));
      run.then(
        (result) => write({ id, result }),
        (e: unknown) => write({ id, error: { code: e instanceof JsonRpcError ? e.code : -32603, message: (e as Error).message } }),
      );
      return;
    }
    if (msg.method !== undefined) {
      for (const h of notifHandlers) {
        try {
          h(msg.method, msg.params);
        } catch (e) {
          opts.debug?.(`codex: notification handler threw: ${(e as Error).message}`);
        }
      }
      return;
    }
    if (msg.id !== undefined) {
      const p = pending.get(msg.id);
      if (!p) return;
      pending.delete(msg.id);
      if (msg.error) p.reject(new JsonRpcError(msg.error.message, msg.error.code));
      else p.resolve(msg.result);
    }
  };

  let buf = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk: string) => {
    buf += chunk;
    let nl: number;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (line) handle(line);
    }
  });

  return {
    request<T>(method: string, params: unknown): Promise<T> {
      if (closed !== undefined) return Promise.reject(new Error(`codex app-server exited: ${closed}`));
      const id = nextId++;
      return new Promise<T>((resolve, reject) => {
        pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
        write({ id, method, params });
      });
    },
    notify(method, params) {
      write({ method, params });
    },
    onNotification(h) {
      notifHandlers.push(h);
    },
    onServerRequest(h) {
      serverRequest = h;
    },
    onClose(h) {
      closeHandlers.push(h);
    },
    async close() {
      if (closed !== undefined) return;
      const exited = new Promise<void>((r) => child.once('exit', () => r()));
      child.stdin.end();
      child.kill('SIGTERM');
      await Promise.race([exited, new Promise<void>((r) => setTimeout(r, 2000).unref())]);
      finish('closed');
    },
  };
}
