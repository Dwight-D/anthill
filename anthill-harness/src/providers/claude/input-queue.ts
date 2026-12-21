/** The streaming-input user message the SDK accepts (shape as in EXP-4's exp2.mjs). */
export interface QueuedUserMessage {
  type: 'user';
  message: { role: 'user'; content: string };
  parent_tool_use_id: null;
}

export function userMessage(text: string): QueuedUserMessage {
  return { type: 'user', message: { role: 'user', content: text }, parent_tool_use_id: null };
}

/**
 * Streaming-input AsyncIterable (§9.3): `push` appends a user message (first message and
 * steers), `close` ends the stream once buffered messages are consumed. Single consumer.
 */
export class InputQueue implements AsyncIterable<QueuedUserMessage> {
  private readonly buffer: QueuedUserMessage[] = [];
  private waiting: ((r: IteratorResult<QueuedUserMessage>) => void) | undefined;
  private closed = false;

  /** Enqueue a user message; false (and dropped) when the queue is closed. */
  push(text: string): boolean {
    if (this.closed) return false;
    const msg = userMessage(text);
    if (this.waiting) {
      const w = this.waiting;
      this.waiting = undefined;
      w({ value: msg, done: false });
    } else {
      this.buffer.push(msg);
    }
    return true;
  }

  /** Close the stream: buffered messages are still delivered, then iteration ends. */
  close(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.waiting) {
      const w = this.waiting;
      this.waiting = undefined;
      w({ value: undefined, done: true });
    }
  }

  get isClosed(): boolean {
    return this.closed;
  }

  /** Messages pushed and not yet consumed. */
  get pending(): number {
    return this.buffer.length;
  }

  [Symbol.asyncIterator](): AsyncIterator<QueuedUserMessage> {
    return {
      next: () => {
        const head = this.buffer.shift();
        if (head) return Promise.resolve({ value: head, done: false });
        if (this.closed) return Promise.resolve({ value: undefined, done: true });
        return new Promise((resolve) => {
          this.waiting = resolve;
        });
      },
      return: () => {
        this.close();
        return Promise.resolve({ value: undefined, done: true });
      },
    };
  }
}
