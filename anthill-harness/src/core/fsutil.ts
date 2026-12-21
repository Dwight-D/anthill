import { mkdir, open, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { hostname } from 'node:os';
import { dirname } from 'node:path';
import { parse, stringify } from 'yaml';
import type { Clock } from './clock.ts';
import { isoSeconds } from './clock.ts';
import { formatId } from './ids.ts';

/** Write `<file>.tmp-<pid>` then rename over `file`; creates parent directories. */
export async function atomicWrite(file: string, data: string): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  await writeFile(tmp, data, 'utf8');
  await rename(tmp, file);
}

export async function readTextIfExists(file: string): Promise<string | undefined> {
  try {
    return await readFile(file, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw e;
  }
}

/**
 * Split a markdown body into sections keyed by the given heading names. Only a line
 * `## <name>` with a name in `known` starts a section; any other line (including other
 * `## ` lines) belongs to the current section's content.
 */
export function splitSections(body: string, known: readonly string[]): Record<string, string> {
  const out: Record<string, string[]> = {};
  let cur: string[] | undefined;
  for (const line of body.split('\n')) {
    const m = /^## (.*?)\s*$/.exec(line);
    if (m && known.includes(m[1]!)) {
      cur = [];
      out[m[1]!] = cur;
    } else cur?.push(line);
  }
  const res: Record<string, string> = {};
  for (const [k, v] of Object.entries(out)) res[k] = v.join('\n').replace(/\s+$/, '');
  return res;
}

export type Frontmatter = Record<string, unknown>;

/** Parse `---\n<yaml>\n---\n<body>`. Empty YAML values read as `undefined`. */
export function parseFrontmatter(text: string): { data: Frontmatter; body: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) return { data: {}, body: text };
  const raw = (parse(m[1]!) ?? {}) as Record<string, unknown>;
  const data: Frontmatter = {};
  for (const [k, v] of Object.entries(raw)) if (v !== null && v !== undefined) data[k] = v;
  return { data, body: m[2]!.replace(/^\r?\n/, '') };
}

export function formatFrontmatter(data: Frontmatter, body: string): string {
  const clean: Frontmatter = {};
  for (const [k, v] of Object.entries(data)) if (v !== undefined) clean[k] = v;
  const yamlText = stringify(clean, { lineWidth: 0 }).trimEnd();
  return `---\n${yamlText}\n---\n\n${body}`;
}

export async function readFrontmatter(
  file: string,
): Promise<{ data: Frontmatter; body: string }> {
  return parseFrontmatter(await readFile(file, 'utf8'));
}

export async function writeFrontmatter(
  file: string,
  data: Frontmatter,
  body: string,
): Promise<void> {
  await atomicWrite(file, formatFrontmatter(data, body));
}

/** Serialises async read-modify-write sections per key within the process. */
const chains = new Map<string, Promise<unknown>>();
export function serialized<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = chains.get(key) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  chains.set(
    key,
    next.catch(() => undefined),
  );
  return next;
}

/** Issue the next id of a counter kept in `<runDir>/sequences.json` (`{"F":n,"T":n,"E":n,"spill":n}`). */
export function nextSequence(runDir: string, key: string, prefix?: string): Promise<{ n: number; id: string }> {
  const file = `${runDir}/sequences.json`;
  return serialized(file, async () => {
    const txt = await readTextIfExists(file);
    const seq = (txt ? JSON.parse(txt) : {}) as Record<string, number>;
    const n = (seq[key] ?? 0) + 1;
    seq[key] = n;
    await atomicWrite(file, JSON.stringify(seq));
    return { n, id: formatId(prefix ?? key, n) };
  });
}

export interface LockInfo {
  pid: number;
  host: string;
  startedAt: string;
}

export class RunLockHeld extends Error {}

export function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** `<runDir>/run.lock`: exclusive create; a lock of a dead pid on this host is stale and replaced. */
export class RunLock {
  /** Set when acquisition replaced a stale lock. */
  staleReplaced?: LockInfo;

  private constructor(readonly file: string) {}

  static async acquire(runDir: string, clock: Clock): Promise<RunLock> {
    const file = `${runDir}/run.lock`;
    await mkdir(runDir, { recursive: true });
    const lock = new RunLock(file);
    const info: LockInfo = { pid: process.pid, host: hostname(), startedAt: isoSeconds(clock.now()) };
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const fh = await open(file, 'wx');
        try {
          await fh.writeFile(JSON.stringify(info));
        } finally {
          await fh.close();
        }
        return lock;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      }
      const held = await RunLock.read(runDir);
      if (held && held.host === info.host && pidAlive(held.pid)) {
        throw new RunLockHeld(`run is locked by pid ${held.pid} on ${held.host}`);
      }
      if (held && held.host !== info.host) {
        throw new RunLockHeld(`run is locked by pid ${held.pid} on host ${held.host}`);
      }
      lock.staleReplaced = held;
      await rm(file, { force: true });
    }
    throw new RunLockHeld(`could not acquire ${file}`);
  }

  /** The current lock content, or undefined when absent or unreadable. */
  static async read(runDir: string): Promise<LockInfo | undefined> {
    const txt = await readTextIfExists(`${runDir}/run.lock`);
    if (!txt) return undefined;
    try {
      return JSON.parse(txt) as LockInfo;
    } catch {
      return undefined;
    }
  }

  async release(): Promise<void> {
    await rm(this.file, { force: true });
  }
}

