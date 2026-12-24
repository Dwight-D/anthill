import { readdir, readFile, stat } from 'node:fs/promises';
import { hostname } from 'node:os';
import { basename, dirname, resolve } from 'node:path';
import { pidAlive } from '../fsutil.ts';
import { InspectError } from './types.ts';

/** One run found under a runs root. */
export interface RunRef {
  key: string;
  name: string;
  id: string;
  path: string;
}

const isDir = async (p: string): Promise<boolean> => {
  try {
    return (await stat(p)).isDirectory();
  } catch {
    return false;
  }
};
const exists = async (p: string): Promise<boolean> => {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
};
const names = async (dir: string): Promise<string[]> => {
  try {
    return (await readdir(dir)).sort();
  } catch {
    return [];
  }
};

/** The name of a run: the directory above `logs/` when its parent is named `logs`, else the run id. */
export function runName(runDir: string): string {
  const parent = dirname(runDir);
  return basename(parent) === 'logs' ? basename(dirname(parent)) : basename(runDir);
}

export function refOf(runDir: string): RunRef {
  const id = basename(runDir);
  const name = runName(runDir);
  return { key: `${name}/${id}`, name, id, path: runDir };
}

/** Both layouts, one level deep: `<root>/<id>/run.json` and `<root>/<name>/logs/<id>/run.json`. Oldest first. */
export async function scanRuns(root: string): Promise<RunRef[]> {
  const found: string[] = [];
  for (const n of await names(root)) {
    const d = `${root}/${n}`;
    if (!(await isDir(d))) continue;
    if (await exists(`${d}/run.json`)) {
      found.push(d);
      continue;
    }
    for (const r of await names(`${d}/logs`)) {
      const rd = `${d}/logs/${r}`;
      if (await exists(`${rd}/run.json`)) found.push(rd);
    }
  }
  return found.map(refOf).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : a.key < b.key ? -1 : 1));
}

/** A run is live when `run.lock` holds a live pid on this host, or any pid on another host. */
export async function lockLive(runDir: string): Promise<boolean> {
  let txt: string;
  try {
    txt = await readFile(`${runDir}/run.lock`, 'utf8');
  } catch {
    return false;
  }
  try {
    const lock = JSON.parse(txt) as { pid?: number; host?: string };
    if (typeof lock.pid !== 'number') return false;
    return lock.host !== hostname() || pidAlive(lock.pid);
  } catch {
    return false;
  }
}

export interface ResolveOpts {
  /** The CLI may name a run directory by path; HTTP and MCP may not. */
  allowPath?: boolean;
}

/** A key, a name (its latest run) or a bare run id; with `allowPath`, a run directory. Omitted: the newest live run, else the newest. */
export async function resolveRun(root: string, ref: string | undefined, opts: ResolveOpts = {}): Promise<RunRef> {
  const all = await scanRuns(root);
  if (ref === undefined || ref === '') {
    const live: RunRef[] = [];
    for (const r of all) if (await lockLive(r.path)) live.push(r);
    const pick = newest(live.length > 0 ? live : all);
    if (!pick) throw new InspectError('unknown_run', `no runs under ${root}`);
    return pick;
  }
  const byKey = all.find((r) => r.key === ref);
  if (byKey) return byKey;
  const byName = newest(all.filter((r) => r.name === ref));
  if (byName) return byName;
  const byId = newest(all.filter((r) => r.id === ref));
  if (byId) return byId;
  if (opts.allowPath) {
    const p = resolve(ref);
    if (await exists(`${p}/run.json`)) return refOf(p);
  }
  throw new InspectError('unknown_run', `unknown run "${ref}" under ${root}`);
}

function newest(refs: RunRef[]): RunRef | undefined {
  return [...refs].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).at(-1);
}
