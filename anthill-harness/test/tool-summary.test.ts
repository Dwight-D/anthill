import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cut, toolSummary } from '../src/core/engine/tool-summary.ts';

test('cut: collapses whitespace runs, leaves short text whole', () => {
  assert.equal(cut('a  b\n\n c', 50), 'a b c');
  assert.equal(cut('  padded  ', 50), 'padded');
});

test('cut: a long text is at most n characters and ends with an ellipsis', () => {
  const s = cut('x'.repeat(500), 200);
  assert.ok(s.length <= 200, String(s.length));
  assert.ok(s.endsWith('…'));
});

test('shell: the command', () => {
  assert.equal(toolSummary('shell', 'shell', { command: 'ls -la src' }), 'ls -la src');
});

test('read, write and edit: the path; written content is never included', () => {
  assert.equal(toolSummary('read', 'read', { file_path: '/x/y.ts' }), '/x/y.ts');
  const w = toolSummary('write', 'write', { file_path: '/x/w.ts', content: 'TOP-SECRET-CONTENT' });
  assert.match(w, /\/x\/w\.ts/);
  assert.doesNotMatch(w, /SECRET/);
  const e = toolSummary('edit', 'edit', { file_path: '/x/e.ts', old_string: 'OLD-SENTINEL', new_string: 'NEW-SENTINEL' });
  assert.match(e, /\/x\/e\.ts/);
  assert.doesNotMatch(e, /SENTINEL/);
});

test('grep: the pattern with the path and the glob when present', () => {
  assert.equal(toolSummary('grep', 'grep', { pattern: 'foo', path: 'src', glob: '*.ts' }), 'foo in src (*.ts)');
  assert.equal(toolSummary('grep', 'grep', { pattern: 'foo' }), 'foo');
});

test('glob: the pattern with the path', () => {
  assert.equal(toolSummary('glob', 'glob', { pattern: '**/*.ts', path: 'src' }), '**/*.ts in src');
});

test('harness tools: state want, descend bet or rival bets, answer ground and first item', () => {
  assert.equal(toolSummary(undefined, 'state', { want: 'THE-WANT', picture: ['p'] }), 'THE-WANT');
  assert.equal(toolSummary(undefined, 'descend', { bet: 'BET-X', for: 'f' }), 'BET-X');
  assert.equal(toolSummary(undefined, 'descend', { rivals: [{ bet: 'A', expect: 'e' }, { bet: 'B', expect: 'e' }] }), 'A, B');
  assert.equal(toolSummary(undefined, 'answer', { ground: 'want-met', happened: ['did x', 'did y'] }), 'want-met: did x');
});

test('another harness tool: the input as JSON', () => {
  assert.equal(toolSummary(undefined, 'ping', { x: 'hello' }), '{"x":"hello"}');
});

test('an input that is not an object gives an empty summary', () => {
  assert.equal(toolSummary('shell', 'shell', 'just a string'), '');
  assert.equal(toolSummary('shell', 'shell', null), '');
});

test('every summary is cut to 200 characters', () => {
  const s = toolSummary('shell', 'shell', { command: 'echo ' + 'y'.repeat(1000) });
  assert.ok(s.length <= 200, String(s.length));
});
