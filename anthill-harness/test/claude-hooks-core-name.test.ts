import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildHooks, outputGuardHook } from '../src/providers/claude/hooks.ts';

const post = (tool_name: string, text: string) =>
  ({ hook_event_name: 'PostToolUse', tool_name, tool_response: text }) as never;
const sig = { signal: new AbortController().signal };

test('outputGuardHook passes the core tool name, not the Claude name, to the guard', async () => {
  const seen: string[] = [];
  const hook = outputGuardHook((n, t) => {
    seen.push(n);
    return t;
  });
  await hook(post('Read', 'x'), undefined, sig);
  await hook(post('Bash', 'x'), undefined, sig);
  await hook(post('Grep', 'x'), undefined, sig);
  assert.deepEqual(seen, ['read', 'shell', 'grep']);
});

test('outputGuardHook passes an unmapped tool name through unchanged', async () => {
  const seen: string[] = [];
  const hook = outputGuardHook((n, t) => {
    seen.push(n);
    return t;
  });
  await hook(post('mcp__harness__ping', 'x'), undefined, sig);
  assert.deepEqual(seen, ['mcp__harness__ping']);
});

test('buildHooks output guard hook reports the core name through its matcher hook', async () => {
  const seen: string[] = [];
  const hooks = buildHooks({
    guard: (n, t) => {
      seen.push(n);
      return t;
    },
    state: { endFrame: false },
    builtins: ['read'],
    endingTools: [],
  });
  await hooks.PostToolUse[0]!.hooks[0]!(post('Read', 'x'), undefined, sig);
  assert.deepEqual(seen, ['read']);
});
