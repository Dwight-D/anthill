import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ContinuationRejected } from '../src/core/provider.ts';
import { InputQueue, userMessage } from '../src/providers/claude/input-queue.ts';
import {
  captureAnchor,
  isResumeRejected,
  lastChainUuid,
  makeContinuation,
  parseContinuation,
  resumeOptions,
} from '../src/providers/claude/continuation.ts';
import { foldPrompt } from '../src/providers/claude/claude-provider.ts';

// --- input queue -------------------------------------------------------------------------------

test('userMessage has the streaming-input shape', () => {
  assert.deepEqual(userMessage('hi'), {
    type: 'user',
    message: { role: 'user', content: 'hi' },
    parent_tool_use_id: null,
  });
});

test('InputQueue delivers buffered messages in order, then ends on close', async () => {
  const q = new InputQueue();
  assert.equal(q.push('a'), true);
  assert.equal(q.push('b'), true);
  q.close();
  const got: string[] = [];
  for await (const m of q) got.push(m.message.content);
  assert.deepEqual(got, ['a', 'b']);
});

test('InputQueue wakes a waiting consumer on push and on close', async () => {
  const q = new InputQueue();
  const it = q[Symbol.asyncIterator]();
  const p = it.next();
  q.push('late');
  assert.equal((await p).value?.message.content, 'late');
  const p2 = it.next();
  q.close();
  assert.equal((await p2).done, true);
});

test('closed InputQueue drops pushes and returns false', async () => {
  const q = new InputQueue();
  q.close();
  assert.equal(q.push('x'), false);
  const r = await q[Symbol.asyncIterator]().next();
  assert.equal(r.done, true);
});

test('InputQueue close is idempotent and return() closes the queue', async () => {
  const q = new InputQueue();
  q.close();
  q.close();
  const q2 = new InputQueue();
  await q2[Symbol.asyncIterator]().return?.();
  assert.equal(q2.push('x'), false);
});

// --- continuation ------------------------------------------------------------------------------

test('continuation round-trips and addresses provider claude', () => {
  const c = makeContinuation({ sessionId: 'S', uuid: 'U' });
  assert.equal(c.provider, 'claude');
  assert.deepEqual(parseContinuation(c), { sessionId: 'S', uuid: 'U' });
});

test('parseContinuation rejects foreign or malformed continuations', () => {
  assert.throws(() => parseContinuation({ provider: 'fake', opaque: { sessionId: 'S', uuid: 'U' } }), ContinuationRejected);
  assert.throws(() => parseContinuation({ provider: 'claude', opaque: null }), ContinuationRejected);
  assert.throws(() => parseContinuation({ provider: 'claude', opaque: { sessionId: 'S' } }), ContinuationRejected);
});

test('resumeOptions forks at the anchor', () => {
  assert.deepEqual(resumeOptions({ sessionId: 'S', uuid: 'U' }), {
    resume: 'S',
    resumeSessionAt: 'U',
    forkSession: true,
  });
});

test('lastChainUuid and captureAnchor use the last chain entry', async () => {
  assert.equal(lastChainUuid([]), undefined);
  assert.equal(lastChainUuid([{ uuid: 'a' }, { uuid: 'b' }]), 'b');
  const c = await captureAnchor('S', '/w', async (sid, o) => {
    assert.equal(sid, 'S');
    assert.equal(o.dir, '/w');
    return [{ uuid: 'a' }, { uuid: 'z' }];
  });
  assert.deepEqual(c, makeContinuation({ sessionId: 'S', uuid: 'z' }));
  assert.equal(await captureAnchor('S', '/w', async () => []), undefined);
});

// --- refusal detection on fixture results ------------------------------------------------------

test('isResumeRejected recognises resume refusals only', () => {
  assert.equal(
    isResumeRejected({ subtype: 'error_during_execution', errors: ['Resume rejected: bad anchor'] }),
    true,
  );
  assert.equal(
    isResumeRejected({ subtype: 'error_during_execution', errors: ['No conversation found with session ID: S'] }),
    true,
  );
  assert.equal(isResumeRejected({ subtype: 'error_during_execution', result: '  Resume rejected: x' }), true);
  assert.equal(isResumeRejected({ subtype: 'error_during_execution', errors: ['network down'] }), false);
  assert.equal(isResumeRejected({ subtype: 'success', result: 'Resume rejected' }), false);
  assert.equal(isResumeRejected({}), false);
});

// --- prompt folding ----------------------------------------------------------------------------

test('foldPrompt includes the prefix messages and the appended message', () => {
  const folded = foldPrompt({
    prefix: [
      { role: 'user', text: 'FIRST-USER' },
      { role: 'assistant', text: 'FIRST-ASSISTANT' },
    ],
    append: 'NEW-MESSAGE',
  } as never);
  for (const s of ['FIRST-USER', 'FIRST-ASSISTANT', 'NEW-MESSAGE']) assert.ok(folded.includes(s), s);
  assert.ok(folded.indexOf('FIRST-USER') < folded.indexOf('FIRST-ASSISTANT'));
  assert.ok(folded.indexOf('FIRST-ASSISTANT') < folded.indexOf('NEW-MESSAGE'));
});
