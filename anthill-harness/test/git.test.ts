import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NotAGitRepo, createGit } from '../src/core/git.ts';

function sh(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

function tmp(): string {
  return mkdtempSync(join(tmpdir(), 'harness-git-'));
}

function repo(): string {
  const dir = tmp();
  sh(dir, 'init', '-q');
  sh(dir, 'config', 'user.email', 'test@example.com');
  sh(dir, 'config', 'user.name', 'Test');
  sh(dir, 'config', 'commit.gpgsign', 'false');
  return dir;
}

async function withRepo(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = repo();
  try {
    await fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('assertRepo: throws NotAGitRepo outside a repository', async () => {
  const dir = tmp();
  try {
    await assert.rejects(createGit(dir).assertRepo(), NotAGitRepo);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('assertRepo: resolves inside a repository', async () => {
  await withRepo(async (dir) => {
    await createGit(dir).assertRepo();
  });
});

test('commitAll: commits changes and returns the new HEAD sha', async () => {
  await withRepo(async (dir) => {
    writeFileSync(join(dir, 'a.txt'), 'one');
    const sha = await createGit(dir).commitAll({ subject: 'T-0001: first' }, ['.harness']);
    assert.ok(sha);
    assert.equal(sha, sh(dir, 'rev-parse', 'HEAD'));
    assert.equal(sh(dir, 'log', '-1', '--format=%s'), 'T-0001: first');
  });
});

test('commitAll: body becomes the commit message body', async () => {
  await withRepo(async (dir) => {
    writeFileSync(join(dir, 'a.txt'), 'one');
    await createGit(dir).commitAll({ subject: 'subj', body: 'the body text' }, ['.harness']);
    assert.equal(sh(dir, 'log', '-1', '--format=%b'), 'the body text');
  });
});

test('commitAll: returns undefined and makes no commit when nothing is staged', async () => {
  await withRepo(async (dir) => {
    const git = createGit(dir);
    writeFileSync(join(dir, 'a.txt'), 'one');
    await git.commitAll({ subject: 'first' }, ['.harness']);
    const head = sh(dir, 'rev-parse', 'HEAD');
    assert.equal(await git.commitAll({ subject: 'second' }, ['.harness']), undefined);
    assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
  });
});

test('commitAll: excluded paths are not committed', async () => {
  await withRepo(async (dir) => {
    mkdirSync(join(dir, '.harness', 'runs'), { recursive: true });
    writeFileSync(join(dir, '.harness', 'runs', 'r.json'), '{}');
    writeFileSync(join(dir, 'a.txt'), 'one');
    await createGit(dir).commitAll({ subject: 'x' }, ['.harness']);
    const files = sh(dir, 'show', '--name-only', '--format=', 'HEAD').split('\n');
    assert.deepEqual(files, ['a.txt']);
  });
});

test('commitAll: an excluded path that is also gitignored does not fail the commit', async () => {
  await withRepo(async (dir) => {
    writeFileSync(join(dir, '.gitignore'), '.harness/\n');
    mkdirSync(join(dir, '.harness', 'runs'), { recursive: true });
    writeFileSync(join(dir, '.harness', 'runs', 'r.json'), '{}');
    writeFileSync(join(dir, 'a.txt'), 'one');
    const sha = await createGit(dir).commitAll({ subject: 'x' }, ['.harness']);
    assert.ok(sha);
    const files = sh(dir, 'show', '--name-only', '--format=', 'HEAD').split('\n').sort();
    assert.deepEqual(files, ['.gitignore', 'a.txt']);
  });
});

test('commitAll: only excluded changes yields undefined', async () => {
  await withRepo(async (dir) => {
    mkdirSync(join(dir, '.harness'), { recursive: true });
    writeFileSync(join(dir, '.harness', 'x'), 'x');
    assert.equal(await createGit(dir).commitAll({ subject: 'x' }, ['.harness']), undefined);
  });
});

test('commitAll: a rejecting pre-commit hook throws and leaves no commit', async () => {
  await withRepo(async (dir) => {
    const hook = join(dir, '.git', 'hooks', 'pre-commit');
    writeFileSync(hook, '#!/bin/sh\necho "hook says no" >&2\nexit 1\n');
    chmodSync(hook, 0o755);
    writeFileSync(join(dir, 'a.txt'), 'one');
    await assert.rejects(createGit(dir).commitAll({ subject: 'x' }, ['.harness']), Error);
    assert.throws(() => sh(dir, 'rev-parse', '--verify', 'HEAD'));
  });
});
