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

// ---------------------------------------------------------------- snapshot / diffTrees (ANT-91)

function lsTree(dir: string, tree: string): string[] {
  return sh(dir, 'ls-tree', '-r', '--name-only', tree).split('\n').filter(Boolean).sort();
}

test('snapshot: captures tracked-modified and untracked files, skips gitignored and excluded paths', async () => {
  await withRepo(async (dir) => {
    writeFileSync(join(dir, 'a.txt'), 'one');
    writeFileSync(join(dir, '.gitignore'), '*.log\n');
    sh(dir, 'add', '-A');
    sh(dir, 'commit', '-q', '-m', 'init');
    writeFileSync(join(dir, 'a.txt'), 'two');
    writeFileSync(join(dir, 'b.txt'), 'new');
    writeFileSync(join(dir, 'c.log'), 'ignored');
    mkdirSync(join(dir, '.harness', 'runs'), { recursive: true });
    writeFileSync(join(dir, '.harness', 'runs', 'r.json'), '{}');
    const git = createGit(dir);
    const tree = await git.snapshot!(['.harness']);
    assert.match(tree, /^[0-9a-f]{40,64}$/);
    assert.deepEqual(lsTree(dir, tree), ['.gitignore', 'a.txt', 'b.txt']);
    assert.equal(sh(dir, 'cat-file', '-p', `${tree}:a.txt`), 'two');
  });
});

test('snapshot: leaves git status, the real index and HEAD unchanged', async () => {
  await withRepo(async (dir) => {
    writeFileSync(join(dir, 'a.txt'), 'one');
    sh(dir, 'add', '-A');
    sh(dir, 'commit', '-q', '-m', 'init');
    writeFileSync(join(dir, 'a.txt'), 'two');
    writeFileSync(join(dir, 'b.txt'), 'new');
    const status = sh(dir, 'status', '--porcelain');
    const index = sh(dir, 'ls-files', '-s');
    const head = sh(dir, 'rev-parse', 'HEAD');
    await createGit(dir).snapshot!([]);
    assert.equal(sh(dir, 'status', '--porcelain'), status);
    assert.equal(sh(dir, 'ls-files', '-s'), index);
    assert.equal(sh(dir, 'rev-parse', 'HEAD'), head);
    assert.match(status, /\?\? b\.txt/);
  });
});

test('snapshot: works in an empty repository with no HEAD and no index', async () => {
  await withRepo(async (dir) => {
    writeFileSync(join(dir, 'a.txt'), 'one');
    const tree = await createGit(dir).snapshot!([]);
    assert.deepEqual(lsTree(dir, tree), ['a.txt']);
  });
});

test('diffTrees: lists stat and files for a modified and a new untracked file', async () => {
  await withRepo(async (dir) => {
    writeFileSync(join(dir, 'a.txt'), 'one\n');
    sh(dir, 'add', '-A');
    sh(dir, 'commit', '-q', '-m', 'init');
    const git = createGit(dir);
    const t1 = await git.snapshot!([]);
    writeFileSync(join(dir, 'a.txt'), 'two\n');
    writeFileSync(join(dir, 'new.txt'), 'fresh\n');
    const t2 = await git.snapshot!([]);
    const d = await git.diffTrees!(t1, t2);
    assert.deepEqual([...d.files].sort(), ['a.txt', 'new.txt']);
    assert.ok(d.stat.length >= 3, d.stat.join('\n'));
    assert.match(d.stat[d.stat.length - 1]!, /2 files changed/);
    assert.ok(d.stat.some((l) => l.includes('new.txt')));
  });
});

test('diffTrees: a commit made between the snapshots does not hide changes since the baseline', async () => {
  await withRepo(async (dir) => {
    writeFileSync(join(dir, 'a.txt'), 'one\n');
    sh(dir, 'add', '-A');
    sh(dir, 'commit', '-q', '-m', 'init');
    const git = createGit(dir);
    const t1 = await git.snapshot!([]);
    writeFileSync(join(dir, 'b.txt'), 'b\n');
    sh(dir, 'add', '-A');
    sh(dir, 'commit', '-q', '-m', 'between');
    writeFileSync(join(dir, 'c.txt'), 'c\n');
    const t2 = await git.snapshot!([]);
    const d = await git.diffTrees!(t1, t2);
    assert.deepEqual([...d.files].sort(), ['b.txt', 'c.txt']);
  });
});

test('diffTrees: equal trees give empty stat and files', async () => {
  await withRepo(async (dir) => {
    writeFileSync(join(dir, 'a.txt'), 'one\n');
    const git = createGit(dir);
    const t1 = await git.snapshot!([]);
    const t2 = await git.snapshot!([]);
    assert.deepEqual(await git.diffTrees!(t1, t2), { stat: [], files: [] });
  });
});

test('diffTrees: a workdir below the repo root reports workdir-relative paths', async () => {
  await withRepo(async (dir) => {
    mkdirSync(join(dir, 'sub'));
    writeFileSync(join(dir, 'sub', 'x.txt'), 'x\n');
    sh(dir, 'add', '-A');
    sh(dir, 'commit', '-q', '-m', 'init');
    const git = createGit(join(dir, 'sub'));
    const t1 = await git.snapshot!([]);
    // A different length on purpose: a same-size rewrite within git's timestamp granularity can
    // look unchanged to the index (racy git), which made this test fail now and then (ANT-119).
    writeFileSync(join(dir, 'sub', 'x.txt'), 'changed\n');
    writeFileSync(join(dir, 'outside.txt'), 'o\n');
    const t2 = await git.snapshot!([]);
    const d = await git.diffTrees!(t1, t2);
    assert.deepEqual(d.files, ['x.txt']);
  });
});

test('diffTrees: an unknown tree throws', async () => {
  await withRepo(async (dir) => {
    await assert.rejects(createGit(dir).diffTrees!('0'.repeat(40), '1'.repeat(40)), Error);
  });
});
