import { getSessionMessages } from '@anthropic-ai/claude-agent-sdk';
import { ContinuationRejected, type Continuation } from '../../core/provider.ts';

export interface ClaudeAnchor {
  sessionId: string;
  uuid: string;
}

export function makeContinuation(anchor: ClaudeAnchor): Continuation {
  return { provider: 'claude', opaque: { sessionId: anchor.sessionId, uuid: anchor.uuid } };
}

/** Reads a Claude continuation; throws ContinuationRejected when it is not one (§9.3). */
export function parseContinuation(c: Continuation): ClaudeAnchor {
  const o = c.opaque as Partial<ClaudeAnchor> | null;
  if (c.provider !== 'claude' || !o || typeof o.sessionId !== 'string' || typeof o.uuid !== 'string') {
    throw new ContinuationRejected(`not a Claude continuation (provider "${c.provider}")`);
  }
  return { sessionId: o.sessionId, uuid: o.uuid };
}

/** Query options that fork the original session at the anchor; the original is never mutated. */
export function resumeOptions(anchor: ClaudeAnchor): { resume: string; resumeSessionAt: string; forkSession: true } {
  return { resume: anchor.sessionId, resumeSessionAt: anchor.uuid, forkSession: true };
}

/** The last chain entry's uuid (R§4, R-open-3); undefined for an empty chain. */
export function lastChainUuid(messages: readonly { uuid: string }[]): string | undefined {
  return messages.length ? messages[messages.length - 1]!.uuid : undefined;
}

export type GetMessages = (sessionId: string, opts: { dir: string }) => Promise<readonly { uuid: string }[]>;

/** The continuation addressing the end of `sessionId`; undefined when the session has no chain. */
export async function captureAnchor(
  sessionId: string,
  cwd: string,
  getMessages: GetMessages = getSessionMessages,
): Promise<Continuation | undefined> {
  const uuid = lastChainUuid(await getMessages(sessionId, { dir: cwd }));
  return uuid ? makeContinuation({ sessionId, uuid }) : undefined;
}

/**
 * The continuation addressing message `uuid` of `sessionId`; undefined when the session chain does
 * not contain it (the caller then continues from the rendered prefix).
 */
export async function captureAnchorAt(
  sessionId: string,
  cwd: string,
  uuid: string,
  getMessages: GetMessages = getSessionMessages,
): Promise<Continuation | undefined> {
  const chain = await getMessages(sessionId, { dir: cwd });
  return chain.some((m) => m.uuid === uuid) ? makeContinuation({ sessionId, uuid }) : undefined;
}

/** True for a result that refuses a resume (§9.3): `Resume rejected ...` or a missing session. */
export function isResumeRejected(result: { subtype?: string; errors?: readonly string[]; result?: string }): boolean {
  if (result.subtype !== 'error_during_execution') return false;
  const texts = [...(result.errors ?? []), ...(typeof result.result === 'string' ? [result.result] : [])];
  return texts.some((t) => t.trimStart().startsWith('Resume rejected') || /no conversation found/i.test(t));
}
