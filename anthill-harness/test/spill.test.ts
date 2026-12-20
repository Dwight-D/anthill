import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { outputGuard } from '../src/core/engine/spill.ts';
import { estimateTokens } from '../src/core/tokens.ts';

function withDir(fn: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'harness-spill-'));
  try {
    fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const opts = (runDir: string, frameId = 'F-0001', extra = {}) => ({
  runDir,
  frameId,
  maxToolResultTokens: 100,
  spillPreviewTokens: 10,
  ...extra,
});

test('text at or below maxToolResultTokens is returned unchanged and nothing is written', () => {
  withDir((dir) => {
    const g = outputGuard(opts(dir));
    const small = 'a'.repeat(400); // exactly 100 estimated tokens
    assert.equal(estimateTokens(small), 100);
    assert.equal(g('read', small), small);
    assert.equal(g('read', ''), '');
    assert.equal(existsSync(join(dir, 'spill')), false);
  });
});

test('larger text is replaced by the preview and a truncation marker naming the spill file', () => {
  withDir((dir) => {
    const g = outputGuard(opts(dir));
    const big = Array.from({ length: 500 }, (_, i) => String(i % 10)).join('') + 'END';
    const out = g('shell', big);
    const m = /\n\[output truncated: (\d+) chars; full text at (.+)\]$/.exec(out);
    assert.ok(m, out);
    assert.equal(Number(m[1]), big.length);
    assert.equal(out.slice(0, m.index), big.slice(0, 10 * 4));
    assert.equal(readFileSync(m[2], 'utf8'), big);
  });
});

test('spill file lives under <runDir>/spill and its name carries the frame id', () => {
  withDir((dir) => {
    const g = outputGuard(opts(dir, 'F-0007'));
    g('read', 'x'.repeat(1000));
    const names = readdirSync(join(dir, 'spill'));
    assert.equal(names.length, 1);
    assert.ok(names[0]!.startsWith('F-0007-'), names[0]);
    assert.ok(names[0]!.endsWith('.txt'));
  });
});

test('the marker path is absolute', () => {
  withDir((dir) => {
    const out = outputGuard(opts(dir))('read', 'y'.repeat(1000));
    const m = /full text at (.+)\]$/.exec(out);
    assert.ok(m);
    assert.ok(/^([a-zA-Z]:)?[\\/]/.test(m[1]!), m[1]);
  });
});

test('successive spills in one run get distinct files, across guards and frames', () => {
  withDir((dir) => {
    const a = outputGuard(opts(dir, 'F-0001'));
    const b = outputGuard(opts(dir, 'F-0002'));
    a('read', 'a'.repeat(1000));
    a('read', 'b'.repeat(1000));
    b('read', 'c'.repeat(1000));
    const names = readdirSync(join(dir, 'spill'));
    assert.equal(new Set(names).size, 3);
    const contents = names.map((n) => readFileSync(join(dir, 'spill', n), 'utf8')[0]).sort();
    assert.deepEqual(contents, ['a', 'b', 'c']);
  });
});

test('numbering is seeded from existing spill files: they are never overwritten', () => {
  withDir((dir) => {
    mkdirSync(join(dir, 'spill'), { recursive: true });
    writeFileSync(join(dir, 'spill', 'F-0001-1.txt'), 'old-one');
    writeFileSync(join(dir, 'spill', 'F-0001-2.txt'), 'old-two');
    outputGuard(opts(dir, 'F-0001'))('read', 'n'.repeat(1000));
    const names = readdirSync(join(dir, 'spill')).sort();
    assert.equal(names.length, 3);
    assert.equal(readFileSync(join(dir, 'spill', 'F-0001-1.txt'), 'utf8'), 'old-one');
    assert.equal(readFileSync(join(dir, 'spill', 'F-0001-2.txt'), 'utf8'), 'old-two');
  });
});

test('onSpill is called after the write with tool, chars and path; not called for small text', () => {
  withDir((dir) => {
    const seen: { tool: string; chars: number; path: string }[] = [];
    const g = outputGuard(
      opts(dir, 'F-0001', {
        onSpill: (i: { tool: string; chars: number; path: string }) => {
          assert.equal(readFileSync(i.path, 'utf8').length, i.chars);
          seen.push(i);
        },
      }),
    );
    g('read', 'tiny');
    assert.equal(seen.length, 0);
    g('grep', 'z'.repeat(1234));
    assert.equal(seen.length, 1);
    assert.equal(seen[0]!.tool, 'grep');
    assert.equal(seen[0]!.chars, 1234);
    assert.ok(existsSync(seen[0]!.path));
  });
});
