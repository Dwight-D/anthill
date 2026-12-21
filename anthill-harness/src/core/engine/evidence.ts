import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, matchesGlob, relative, resolve } from 'node:path';
import type { HarnessConfig } from '../../config.ts';
import type { Git } from '../git.ts';
import type { Criterion, FrameRecord } from '../store/frame-store.ts';

/** Step evidence: the diff stat since the step began and the criterion checks' results (§5.10). */

export const CHECK_LOG_MAX_BYTES = 65536;

export interface CheckResult {
  n: number;
  criterion: string;
  command: string;
  exit: number | null;
  signal?: string;
  timedOut: boolean;
  ms: number;
  tail: string;
  error?: string;
}
export type DiffEvidence = { stat: string[]; files: string[] } | { unavailable: string };
export interface Evidence {
  child: string;
  diff: DiffEvidence;
  checks: CheckResult[];
  /** Number of criteria of the step's contract (for the "k of m" line). */
  criteria?: number;
  ms: number;
}
export interface AutoDecision {
  result: 'off' | 'accepted' | 'refused';
  reason: string;
}
type JudgeConfig = HarnessConfig['judge'];

const KILL_GRACE_MS = 5000;

export function runCheck(
  command: string,
  o: { cwd: string; timeoutMs: number; shell: string[] | null; tailChars: number; logPath: string },
): Promise<Omit<CheckResult, 'n' | 'criterion' | 'command'>> {
  return new Promise((done) => {
    const started = Date.now();
    let settled = false;
    let timedOut = false;
    let buf = Buffer.alloc(0);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let grace: ReturnType<typeof setTimeout> | undefined;

    const finish = async (r: { exit: number | null; signal?: string; error?: string }): Promise<void> => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (grace) clearTimeout(grace);
      let text = buf.toString('utf8');
      try {
        await mkdir(dirname(o.logPath), { recursive: true });
        await writeFile(o.logPath, text, 'utf8');
      } catch {
        /* the log is a courtesy */
      }
      text = text.trimEnd();
      const tail = text.length > o.tailChars ? '…' + text.slice(text.length - o.tailChars).trimEnd() : text;
      done({
        exit: r.exit,
        ...(r.signal ? { signal: r.signal } : {}),
        timedOut,
        ms: Date.now() - started,
        tail,
        ...(r.error ? { error: r.error } : {}),
      });
    };

    const append = (d: Buffer): void => {
      buf = Buffer.concat([buf, d]);
      if (buf.length > CHECK_LOG_MAX_BYTES) buf = buf.subarray(buf.length - CHECK_LOG_MAX_BYTES);
    };

    let child;
    const opts = {
      cwd: o.cwd,
      env: { ...process.env, CI: '1' },
      stdio: ['ignore', 'pipe', 'pipe'] as ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      detached: process.platform !== 'win32',
    };
    try {
      child =
        o.shell === null
          ? spawn(command, { ...opts, shell: true })
          : spawn(o.shell[0] as string, [...o.shell.slice(1), command], opts);
    } catch (e) {
      void finish({ exit: null, error: (e as Error).message });
      return;
    }
    child.stdout?.on('data', append);
    child.stderr?.on('data', append);
    child.on('error', (e) => void finish({ exit: null, error: e.message }));
    child.on('close', (code, signal) => void finish({ exit: code, ...(signal ? { signal } : {}) }));
    timer = setTimeout(() => {
      timedOut = true;
      const pid = child.pid;
      try {
        if (pid !== undefined) {
          if (process.platform === 'win32') {
            spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => {});
          } else {
            process.kill(-pid, 'SIGKILL');
          }
        } else {
          child.kill('SIGKILL');
        }
      } catch {
        try {
          child.kill('SIGKILL');
        } catch {
          /* already gone */
        }
      }
      grace = setTimeout(() => void finish({ exit: null, signal: 'SIGKILL' }), KILL_GRACE_MS);
    }, o.timeoutMs);
  });
}

const GLOB_CHARS = /[*?[{]/;

const norm = (p: string): string => p.replaceAll('\\', '/').replace(/^(\.\/)+/, '');

/** Command tokens that name an existing file or directory inside the workdir, workdir-relative. */
export function commandPaths(command: string, workdir: string): string[] {
  const out: string[] = [];
  for (const raw of command.split(/[\s;&|<>()]+/)) {
    let t = raw.replace(/^['"]+|['"]+$/g, '');
    if (t.startsWith('-')) {
      const eq = t.indexOf('=');
      if (eq < 0) continue;
      t = t.slice(eq + 1).replace(/^['"]+|['"]+$/g, '');
    }
    if (!t) continue;
    t = norm(t);
    if (isAbsolute(t) || /^[a-zA-Z]:\//.test(t)) {
      const rel = relative(workdir, t).replaceAll('\\', '/');
      if (!rel || rel.startsWith('..') || isAbsolute(rel)) continue;
      t = rel;
    }
    if (!t || t === '.') continue;
    const abs = resolve(workdir, t);
    const rel = relative(workdir, abs).replaceAll('\\', '/');
    if (!rel || rel.startsWith('..') || isAbsolute(rel)) continue;
    if (!existsSync(abs)) continue;
    if (!out.includes(t)) out.push(t);
  }
  return out;
}

function guardMatches(file: string, entry: string): boolean {
  const e = norm(entry).replace(/\/+$/, '');
  if (GLOB_CHARS.test(e)) return matchesGlob(file, e);
  return file === e || file.startsWith(e + '/');
}

/** The guard that covers `file`, or undefined. Guards: each item's `paths`, the paths its check
 *  names, and the configured patterns. */
export function isGuarded(file: string, items: Criterion[], workdir: string, patterns: string[]): string | undefined {
  const f = norm(file);
  for (const it of items) {
    const guards = [...(it.paths ?? []), ...(it.check ? commandPaths(it.check, workdir) : [])];
    for (const g of guards) if (guardMatches(f, g)) return g;
  }
  for (const p of patterns) if (matchesGlob(f, p)) return p;
  return undefined;
}

export function decideAutoAccept(f: FrameRecord, e: Evidence, judge: JudgeConfig, workdir: string): AutoDecision {
  const refuse = (reason: string): AutoDecision => ({ result: 'refused', reason });
  if (!judge.autoAccept) return { result: 'off', reason: 'switch off' };
  if (f.outcome !== 'done') return refuse(`outcome ${f.outcome ?? 'none'}`);
  const items = f.contract?.items;
  if (!items || items.length === 0) return refuse('criteria without checks');
  const bare = items.findIndex((i) => !i.check);
  if (bare >= 0) return refuse(`criterion ${bare + 1} has no check`);
  if ('unavailable' in e.diff) return refuse(`diff unavailable: ${e.diff.unavailable}`);
  for (const c of e.checks) {
    if (c.timedOut) return refuse(`check ${c.n} timed out`);
    if (c.exit !== 0) return refuse(`check ${c.n} failed (exit ${c.exit ?? 'none'})`);
  }
  if (e.checks.length < items.length) return refuse('checks missing');
  for (const file of e.diff.files) {
    const g = isGuarded(file, items, workdir, judge.guardPatterns);
    if (g) return refuse(`diff touches ${file} (guard ${g})`);
  }
  return {
    result: 'accepted',
    reason: `all ${e.checks.length} checks passed; the diff touches no path the checks depend on`,
  };
}

const firstLineOf = (s: string): string => s.split(/\r?\n/, 1)[0] ?? '';

export function renderEvidence(e: Evidence, d: AutoDecision, judge: JudgeConfig): string {
  const lines: string[] = ['Evidence (gathered by the harness):'];
  if ('unavailable' in e.diff) {
    lines.push(`Diff since the step began: unavailable (${e.diff.unavailable})`);
  } else if (e.diff.files.length === 0) {
    lines.push('Diff since the step began: no changes');
  } else {
    const stat = e.diff.stat;
    lines.push(`Diff since the step began: ${(stat.at(-1) ?? `${e.diff.files.length} files changed`).trim()}`);
    const body = stat.slice(0, -1);
    const max = judge.diffStatMaxLines;
    lines.push(...body.slice(0, max));
    if (body.length > max) lines.push(`… +${body.length - max} more files`);
  }
  const m = e.checks.length;
  lines.push(`Checks: ${m === 0 ? 'none (no criterion carries a check)' : `${m} of ${e.criteria ?? m} criteria carry a check`}`);
  for (const c of e.checks) {
    const tag = c.timedOut ? 'timeout' : c.exit === 0 ? 'pass' : 'fail';
    lines.push(
      `- [${tag}] exit ${c.exit ?? 'none'}, ${(c.ms / 1000).toFixed(1)} s — ${firstLineOf(c.criterion)}`,
      `  $ ${c.command}`,
    );
    if (c.error) lines.push(`  error: ${c.error}`);
    if (c.tail) for (const l of c.tail.split(/\r?\n/)) lines.push(`  ${l}`);
  }
  lines.push(`Auto-accept: ${d.result === 'off' ? 'off' : `${d.result}: ${d.reason}`}`);
  return lines.join('\n');
}

export async function collectEvidence(o: {
  workdir: string;
  runDir: string;
  frame: FrameRecord;
  git: Git;
  exclude: string[];
  judge: JudgeConfig;
  onCheck?: (r: CheckResult) => Promise<void>;
}): Promise<Evidence> {
  const started = Date.now();
  const { frame, git, judge } = o;
  let diff: DiffEvidence;
  try {
    if (!git.snapshot || !git.diffTrees) diff = { unavailable: 'git does not support snapshots' };
    else if (!frame.baseline) diff = { unavailable: 'no baseline snapshot' };
    else {
      const now = await git.snapshot(o.exclude);
      diff = await git.diffTrees(frame.baseline.tree, now);
    }
  } catch (e) {
    diff = { unavailable: firstLineOf((e as Error).message).slice(0, 200) };
  }
  const checks: CheckResult[] = [];
  let n = 0;
  for (const item of frame.contract?.items ?? []) {
    if (!item.check) continue;
    n++;
    const r = await runCheck(item.check, {
      cwd: o.workdir,
      timeoutMs: judge.checkTimeoutSeconds * 1000,
      shell: judge.shell,
      tailChars: judge.outputTailChars,
      logPath: join(o.runDir, 'evidence', frame.id, `check-${n}.log`),
    });
    const res: CheckResult = { n, criterion: item.text, command: item.check, ...r };
    checks.push(res);
    if (o.onCheck) await o.onCheck(res);
  }
  return { child: frame.id, diff, checks, criteria: frame.contract?.items?.length ?? 0, ms: Date.now() - started };
}
