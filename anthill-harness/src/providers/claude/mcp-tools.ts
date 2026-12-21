import { createSdkMcpServer, tool, type McpSdkServerConfigWithInstance } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import type { ToolContext, ToolDef } from '../../core/provider.ts';
import type { RunState } from './hooks.ts';

export interface ToolCallResult {
  content: { type: 'text'; text: string }[];
  isError?: boolean;
  _meta?: Record<string, unknown>;
}

const text = (t: string, isError: boolean): ToolCallResult => ({
  content: [{ type: 'text', text: t }],
  ...(isError ? { isError: true } : {}),
});

/**
 * Runs one ToolDef for the model (§9.1): validates `args`, calls the core handler, applies the
 * core output guard, and marks a frame-ending success with `_meta['claude/endTurn']` and the run's
 * endFrame flag. The second and later frame-ending calls return isError "frame already ending".
 */
export async function runToolDef(
  def: ToolDef,
  args: unknown,
  ctx: ToolContext,
  state: RunState,
  guard: (toolName: string, text: string) => string,
): Promise<ToolCallResult> {
  const parsed = z.object(def.schema).safeParse(args ?? {});
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.') || '(args)'}: ${i.message}`).join('; ');
    return text(`invalid arguments for ${def.name}: ${msg}`, true);
  }
  if (def.endsFrame && state.endFrame) return text('frame already ending', true);
  let r;
  try {
    r = await def.handler(parsed.data, ctx);
  } catch (e) {
    return text(`tool ${def.name} failed: ${(e as Error).message}`, true);
  }
  const isError = r.isError ?? false;
  const wantsEnd = !isError && (r.endFrame ?? def.endsFrame);
  if (wantsEnd && state.endFrame) return text('frame already ending', true);
  const out = text(guard(def.name, r.content), isError);
  if (wantsEnd) {
    state.endFrame = true;
    out._meta = { 'claude/endTurn': true };
  }
  return out;
}

/**
 * One in-process MCP server exposing every ToolDef (§9.1). Tools are `alwaysLoad: true` (server and
 * tool level) so tool search never defers them: deferral would change the tool prefix the cache keys on.
 */
export function buildHarnessServer(args: {
  serverName: string;
  tools: readonly ToolDef[];
  ctx: ToolContext;
  state: RunState;
  guard: (toolName: string, text: string) => string;
}): McpSdkServerConfigWithInstance {
  const tools = args.tools.map((def) =>
    tool(
      def.name,
      def.description,
      def.schema as never,
      async (a: unknown) => (await runToolDef(def, a, args.ctx, args.state, args.guard)) as never,
      { alwaysLoad: true },
    ),
  );
  return createSdkMcpServer({ name: args.serverName, version: '1', tools: tools as never, alwaysLoad: true });
}
