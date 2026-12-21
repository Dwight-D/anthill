import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { MetricsReport } from '../src/core/engine/metrics.ts';
import {
  ccRow,
  DEFAULT_LOG_DIR,
  harnessRow,
  parseBenchArgs,
  parseClaudeResult,
  parsePassingTests,
  parseTranscript,
  renderAppend,
  renderReport,
  renderTable,
  scrubEnv,
} from '../scripts/bench-lib.ts';

const fx = (n: string): string => readFileSync(new URL(`./fixtures/bench/${n}`, import.meta.url), 'utf8');

test('parseClaudeResult reads cost, cost by model, wall time and session', () => {
  const r = parseClaudeResult(fx('claude-result.json'));
  assert.equal(r.costUsd, 0.99);
  assert.deepEqual(r.costByModel, { 'claude-opus-5-5': 0.9, 'claude-haiku-4-5': 0.09 });
  assert.equal(r.wallSeconds, 156);
  assert.equal(r.sessionId, 'sess-1');
});

test('parseTranscript dedupes by message id, keeps the final output count, finds peak context', () => {
  const t = parseTranscript(fx('transcript.jsonl'));
  assert.equal(t.requests, 2);
  assert.equal(t.outputTokens, 120);
  assert.equal(t.cacheWrites, 1000);
  assert.equal(t.cacheReads, 2200);
  assert.equal(t.peakContext, 2003);
});

test('harnessRow maps metrics.json totals and cost by model', () => {
  const row = harnessRow(JSON.parse(fx('metrics.json')) as MetricsReport, { testsPassing: 9, commits: 3 });
  assert.equal(row.costUsd, 0.45);
  assert.deepEqual(row.costByModel, { sonnet: 0.15, opus: 0.3 });
  assert.equal(row.requests, 10);
  assert.equal(row.cacheWrites, 3000);
  assert.equal(row.cacheReads, 5000);
  assert.equal(row.outputTokens, 4000);
  assert.equal(row.peakContext, 21000);
  assert.equal(row.wallSeconds, 114);
});

test('table and append block render one column per side', () => {
  const cc = ccRow(parseClaudeResult(fx('claude-result.json')), parseTranscript(fx('transcript.jsonl')), { testsPassing: 27, commits: 1 });
  const h = harnessRow(JSON.parse(fx('metrics.json')) as MetricsReport, { testsPassing: null, commits: 3 });
  const table = renderTable([cc, h]);
  assert.match(table, /\| cost \| \$0\.99 \| \$0\.45 \|/);
  assert.match(table, /\| wall time \| 2\.6 min \| 1\.9 min \|/);
  assert.match(table, /\| fixture tests after \| 27 \| n\/a \|/);
  assert.match(table, /\| commits \| 1 \| 3 \|/);
  const block = renderAppend([cc, h], { date: '2026-12-21', harnessCommit: 'abc1234', models: 'opus', plan: 'p', fixture: 'f' });
  assert.match(block, /## Run 2026-12-21/);
  assert.match(block, /Harness commit abc1234/);
});

test('parsePassingTests reads node --test output', () => {
  assert.equal(parsePassingTests('# tests 9\n# pass 9\n# fail 0\n'), 9);
  assert.equal(parsePassingTests('nothing'), null);
});

test('parseBenchArgs: defaults, options and errors', () => {
  const a = parseBenchArgs(['plan.md', 'fix']);
  assert.deepEqual(a, { plan: 'plan.md', fixture: 'fix', logDir: DEFAULT_LOG_DIR });
  const b = parseBenchArgs(['p', 'f', '--log-dir', 'x', '--only', 'cc', '--harness-config', 'c.yaml']);
  assert.equal(b.logDir, 'x');
  assert.equal(b.only, 'cc');
  assert.equal(b.harnessConfig, 'c.yaml');
  assert.throws(() => parseBenchArgs(['p']));
  assert.throws(() => parseBenchArgs(['p', 'f', '--only', 'zz']));
  assert.throws(() => parseBenchArgs(['p', 'f', '--nope']));
});

test('scrubEnv removes API keys and the auth token', () => {
  const env = scrubEnv({ ANTHROPIC_API_KEY: 'a', ANTHROPIC_AUTH_TOKEN: 't', OPENAI_API_KEY: 'o', PATH: '/bin', UNSET: undefined });
  assert.deepEqual(env, { PATH: '/bin' });
});

test('ccRow combines the claude result and transcript totals', () => {
  const row = ccRow(parseClaudeResult(fx('claude-result.json')), parseTranscript(fx('transcript.jsonl')), { testsPassing: 27, commits: 1 });
  assert.equal(row.costUsd, 0.99);
  assert.equal(row.requests, 2);
  assert.equal(row.cacheWrites, 1000);
  assert.equal(row.cacheReads, 2200);
  assert.equal(row.outputTokens, 120);
  assert.equal(row.peakContext, 2003);
  assert.equal(row.wallSeconds, 156);
});

test('renderReport includes the table and the run info', () => {
  const cc = ccRow(parseClaudeResult(fx('claude-result.json')), parseTranscript(fx('transcript.jsonl')), { testsPassing: 27, commits: 1 });
  const h = harnessRow(JSON.parse(fx('metrics.json')) as MetricsReport, { testsPassing: 9, commits: 3 });
  const report = renderReport([cc, h], { date: '2026-12-21', harnessCommit: 'abc1234', models: 'opus', plan: 'p', fixture: 'f' });
  assert.ok(report.includes(renderTable([cc, h])));
  assert.match(report, /abc1234/);
});
