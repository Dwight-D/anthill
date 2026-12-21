import type { HarnessConfig } from '../../config.ts';
import type { Clock } from '../clock.ts';
import { isoSeconds } from '../clock.ts';
import { access, mkdir, writeFile } from 'node:fs/promises';
import { basename, dirname } from 'node:path';
import { atomicWrite, readTextIfExists, serialized } from '../fsutil.ts';

export type RunStatus = 'running' | 'escalated' | 'interrupted' | 'done' | 'failed';
export type Phase = 'background' | 'main' | 'finished';

export interface RunRecord {
  schema: 1;
  id: string;
  createdAt: string;
  updatedAt: string;
  status: RunStatus;
  phase: Phase;
  workdir: string;
  provider: string;
  input: { kind: 'text' | 'file'; source: string }; // goal text, or original file path
  stack: string[]; // frame ids, bottom (current) last
  rootFrame?: string;
  backgroundFrame?: string;
  config: HarnessConfig; // snapshot at run creation
  outcome?: { status: 'done' | 'failed'; summary: string };
  /** Breadcrumb from the background frame's complete_step; becomes the root frame's `next`. */
  rootNext?: string;
  /** Where charter.md came from; set when it is written. */
  charterSource?: 'plan' | 'survey';
}

export type RunTextName =
  | 'goal.md'
  | 'input.md'
  | 'background.md'
  | 'charter.md'
  | 'plan.md'
  | 'report.md';

export interface RunStore {
  create(rec: Omit<RunRecord, 'createdAt' | 'updatedAt'>): Promise<void>;
  load(): Promise<RunRecord>;
  update(patch: Partial<RunRecord>): Promise<RunRecord>;
  writeText(name: RunTextName, text: string): Promise<void>;
  readText(name: RunTextName): Promise<string | undefined>;
}

/** Write `.harness/.gitignore` (`*`) when missing; `.harness` is the nearest ancestor of runDir so named, else `<workdir>/.harness`. */
async function ensureGitignore(runDir: string, workdir: string): Promise<void> {
  let root = `${workdir}/.harness`;
  for (let d = runDir; dirname(d) !== d; d = dirname(d)) {
    if (basename(d) === '.harness') {
      root = d;
      break;
    }
  }
  const file = `${root}/.gitignore`;
  try {
    await access(file);
  } catch {
    await mkdir(root, { recursive: true });
    await writeFile(file, '*\n', { encoding: 'utf8', flag: 'wx' }).catch((e: NodeJS.ErrnoException) => {
      if (e.code !== 'EEXIST') throw e;
    });
  }
}

export function createRunStore(runDir: string, clock: Clock): RunStore {
  const file = `${runDir}/run.json`;
  async function load(): Promise<RunRecord> {
    const txt = await readTextIfExists(file);
    if (txt === undefined) throw new Error(`run.json not found in ${runDir}`);
    return JSON.parse(txt) as RunRecord;
  }
  return {
    async create(rec) {
      const now = isoSeconds(clock.now());
      await ensureGitignore(runDir, rec.workdir);
      const full: RunRecord = { ...rec, createdAt: now, updatedAt: now };
      await atomicWrite(file, JSON.stringify(full, null, 2) + '\n');
    },
    load,
    update(patch) {
      return serialized(file, async () => {
        const next: RunRecord = { ...(await load()), ...patch, updatedAt: isoSeconds(clock.now()) };
        await atomicWrite(file, JSON.stringify(next, null, 2) + '\n');
        return next;
      });
    },
    async writeText(name, text) {
      await atomicWrite(`${runDir}/${name}`, text);
    },
    readText(name) {
      return readTextIfExists(`${runDir}/${name}`);
    },
  };
}
