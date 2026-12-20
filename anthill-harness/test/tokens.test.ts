import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateTokens, truncateToTokens } from '../src/core/tokens.ts';

test('estimateTokens: empty string is 0', () => {
  assert.equal(estimateTokens(''), 0);
});

test('estimateTokens: ceil(length / 4)', () => {
  assert.equal(estimateTokens('a'), 1);
  assert.equal(estimateTokens('abcd'), 1);
  assert.equal(estimateTokens('abcde'), 2);
  assert.equal(estimateTokens('x'.repeat(400)), 100);
  assert.equal(estimateTokens('x'.repeat(401)), 101);
});

test('truncateToTokens: returns first maxTokens*4 chars', () => {
  const text = 'abcdefghijklmnop';
  assert.equal(truncateToTokens(text, 2), 'abcdefgh');
  assert.equal(truncateToTokens(text, 1), 'abcd');
});

test('truncateToTokens: text within the limit is unchanged', () => {
  assert.equal(truncateToTokens('abcd', 1), 'abcd');
  assert.equal(truncateToTokens('abc', 5), 'abc');
  assert.equal(truncateToTokens('', 5), '');
});

test('truncateToTokens: result fits the token limit', () => {
  const out = truncateToTokens('y'.repeat(1000), 50);
  assert.equal(out.length, 200);
  assert.ok(estimateTokens(out) <= 50);
});

test('truncateToTokens: zero tokens gives empty string', () => {
  assert.equal(truncateToTokens('abcdef', 0), '');
});
