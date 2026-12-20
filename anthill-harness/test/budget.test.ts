import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AgentEvent } from '../src/core/provider.ts';
import { BudgetGuard, budgetLimits, delegateLimits } from '../src/core/engine/budget.ts';
import { DEFAULT_CONFIG } from '../src/config.ts';

const budget = DEFAULT_CONFIG.budget;

function usage(contextTokens: number): Extract<AgentEvent, { type: 'usage' }> {
  return {
    type: 'usage',
    requestId: 'r',
    inputTokens: contextTokens,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    outputTokens: 0,
    contextTokens,
  };
}

test('budgetLimits: default cap, soft = floor(cap x softRatio), hard = floor(cap x hardRatio)', () => {
  assert.deepEqual(budgetLimits(budget), { cap: 300000, soft: 225000, hard: 270000 });
});

test('budgetLimits: explicit cap applies the ratios with floor', () => {
  assert.deepEqual(budgetLimits(budget, 1001), { cap: 1001, soft: 750, hard: 900 });
  assert.deepEqual(budgetLimits({ ...budget, softRatio: 0.5, hardRatio: 0.8 }, 1000), {
    cap: 1000,
    soft: 500,
    hard: 800,
  });
});

test('delegateLimits: default is delegateCap', () => {
  assert.deepEqual(delegateLimits(budget), { cap: 100000, soft: 75000, hard: 90000 });
});

test('delegateLimits: requested below delegateCap is used; above is clamped', () => {
  assert.equal(delegateLimits(budget, 40000).cap, 40000);
  assert.equal(delegateLimits(budget, 40000).soft, 30000);
  assert.equal(delegateLimits(budget, 500000).cap, 100000);
});

test('BudgetGuard: below soft returns none', () => {
  const g = new BudgetGuard({ cap: 1000, soft: 750, hard: 900 });
  assert.equal(g.observe(usage(100)), 'none');
  assert.equal(g.observe(usage(749)), 'none');
});

test('BudgetGuard: soft fires once, at contextTokens >= soft', () => {
  const g = new BudgetGuard({ cap: 1000, soft: 750, hard: 900 });
  assert.equal(g.observe(usage(750)), 'soft');
  assert.equal(g.observe(usage(800)), 'none');
  assert.equal(g.observe(usage(850)), 'none');
});

test('BudgetGuard: hard fires once, and soft still fires afterwards only if it had not', () => {
  const g = new BudgetGuard({ cap: 1000, soft: 750, hard: 900 });
  assert.equal(g.observe(usage(760)), 'soft');
  assert.equal(g.observe(usage(900)), 'hard');
  assert.equal(g.observe(usage(950)), 'none');
});

test('BudgetGuard: a jump past hard reports hard (hard is checked before soft)', () => {
  const g = new BudgetGuard({ cap: 1000, soft: 750, hard: 900 });
  assert.equal(g.observe(usage(920)), 'hard');
  assert.notEqual(g.observe(usage(930)), 'hard');
});

test('BudgetGuard: max tracks the highest contextTokens', () => {
  const g = new BudgetGuard({ cap: 1000, soft: 750, hard: 900 });
  g.observe(usage(100));
  g.observe(usage(600));
  g.observe(usage(300));
  assert.equal(g.max, 600);
});

test('BudgetGuard: overCap counts events strictly above cap', () => {
  const g = new BudgetGuard({ cap: 1000, soft: 750, hard: 900 });
  g.observe(usage(1000));
  assert.equal(g.overCap, 0);
  g.observe(usage(1001));
  g.observe(usage(1200));
  assert.equal(g.overCap, 2);
});

test('BudgetGuard: reached is the highest fired threshold; limits are exposed', () => {
  const limits = { cap: 1000, soft: 750, hard: 900 };
  const g = new BudgetGuard(limits);
  assert.deepEqual(g.limits, limits);
  g.observe(usage(760));
  assert.equal(g.reached, 'soft');
  g.observe(usage(910));
  assert.equal(g.reached, 'hard');
});
