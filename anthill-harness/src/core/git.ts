import { execFile } from 'node:child_process';
import { copyFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve as resolvePath } from 'node:path';

export class NotAGitRepo extends Error {}

export interface Git {
  /** `git rev-parse --is-inside-work-tree` == "true", else throws NotAGitRepo. */
  assertRepo(): Promise<void>;
  /** Stage everything except the excluded paths and commit.
   *  Returns the new HEAD sha, or undefined when nothing is staged (no commit made). */
  commitAll(message: { subject: string; body?: string }, exclude: string[]): Promise<string | undefined>;
  /** Tree sha of the work tree under the workdir: tracked and untracked files, except gitignored
   *  ones and the excluded paths. Leaves HEAD, the index and the work tree untouched. */
  snapshot?(exclude: string[]): Promise<string>;
  /** `git diff --stat` lines (last line is the summary) and changed paths, workdir-relative. */
  diffTrees?(from: string, to: string): Promise<{ stat: string[]; files: string[] }>;
}

interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

function run(cwd: string, args: string[], env?: NodeJS.ProcessEnv): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    execFile(
      'git',
      args,
      { cwd, windowsHide: true, maxBuffer: 64 * 1024 * 1024, env: env ? { ...process.env, ...env } : process.env },
      (err, stdout, stderr) => {
        if (!err) return resolve({ code: 0, stdout: String(stdout), stderr: String(stderr) });
        const code = (err as NodeJS.ErrnoException & { code?: unknown }).code;
        if (typeof code === 'number') return resolve({ code, stdout: String(stdout), stderr: String(stderr) });
        reject(err);
      },
    );
  });
}

function fail(args: string[], r: RunResult): Error {
  return new Error(`git ${args.join(' ')} failed (exit ${r.code}): ${r.stderr.trim() || r.stdout.trim()}`);
}

export function createGit(workdir: string): Git {
  async function must(args: string[]): Promise<string> {
    const r = await run(workdir, args);
    if (r.code !== 0) throw fail(args, r);
    return r.stdout;
  }
  return {
    async assertRepo() {
      let r: RunResult;
      try {
        r = await run(workdir, ['rev-parse', '--is-inside-work-tree']);
      } catch (e) {
        throw new NotAGitRepo(`cannot run git in ${workdir}: ${(e as Error).message}`);
      }
      if (r.code !== 0 || r.stdout.trim() !== 'true') {
        throw new NotAGitRepo(`${workdir} is not inside a git work tree`);
      }
    },
    async commitAll(message, exclude) {
      // stage everything, then unstage the exclusions: an `:(exclude)` pathspec naming a
      // gitignored path makes `git add` fail, and the run dir is usually gitignored
      await must(['add', '-A', '--', '.']);
      for (const p of exclude) await must(['rm', '-r', '--cached', '-q', '--ignore-unmatch', '--', p]);
      const diff = await run(workdir, ['diff', '--cached', '--quiet']);
      if (diff.code === 0) return undefined;
      if (diff.code !== 1) throw fail(['diff', '--cached', '--quiet'], diff);
      const args = ['commit', '-m', message.subject];
      if (message.body) args.push('-m', message.body);
      await must(args);
      return (await must(['rev-parse', 'HEAD'])).trim();
    },
    async snapshot(exclude) {
      const tmp = await mkdtemp(join(tmpdir(), 'harness-idx-'));
      try {
        const idxArgs = ['rev-parse', '--git-path', 'index'];
        const idx = resolvePath(workdir, (await must(idxArgs)).trim());
        const tmpIdx = join(tmp, 'index');
        try {
          await copyFile(idx, tmpIdx);
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
        }
        const env = { GIT_INDEX_FILE: tmpIdx };
        const step = async (args: string[]): Promise<string> => {
          const r = await run(workdir, args, env);
          if (r.code !== 0) throw fail(args, r);
          return r.stdout;
        };
        await step(['add', '-A', '--', '.']);
        for (const p of exclude) await step(['rm', '-r', '--cached', '-q', '--ignore-unmatch', '--', p]);
        return (await step(['write-tree'])).trim();
      } finally {
        await rm(tmp, { recursive: true, force: true }).catch(() => undefined);
      }
    },
    async diffTrees(from, to) {
      const base = ['-c', 'core.quotepath=off', 'diff', '--no-color', '--no-renames', '--relative'];
      const stat = (await must([...base, '--stat=200', from, to])).split(/\r?\n/).filter((l) => l.trim() !== '');
      const files = (await must([...base, '--name-only', from, to])).split(/\r?\n/).filter((l) => l.trim() !== '');
      return { stat, files };
    },
  };
}
