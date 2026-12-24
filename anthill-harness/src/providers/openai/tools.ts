import { z } from 'zod';
import type { ToolContext, ToolDef } from '../../core/provider.ts';
import type { DynamicToolSpec } from './protocol.ts';

/** Per-run flag shared by the tool runner and the run loop. */
export interface RunState {
  endFrame: boolean;
}

export interface DynamicToolResult {
  text: string;
  isError: boolean;
  /** This call ended the frame (a frame-ending success). */
  endFrame: boolean;
}

/** The harness tools as Codex dynamic tools (`thread/start.dynamicTools`). */
export function dynamicToolSpecs(tools: readonly ToolDef[]): DynamicToolSpec[] {
  return tools.map((t) => ({
    type: 'function',
    name: t.name,
    description: t.description,
    inputSchema: z.toJSONSchema(z.object(t.schema)),
  }));
}

/**
 * Runs one ToolDef for the model (§9a.3), the logic of the Claude adapter's `runToolDef`: validates
 * `args`, calls the core handler, applies the output guard, and sets `state.endFrame` on a
 * frame-ending success. The second and later frame-ending calls return "frame already ending".
 */
export async function runDynamicTool(
  def: ToolDef,
  args: unknown,
  ctx: ToolContext,
  state: RunState,
  guard: (toolName: string, text: string) => string,
): Promise<DynamicToolResult> {
  const err = (text: string): DynamicToolResult => ({ text, isError: true, endFrame: false });
  const parsed = z.object(def.schema).safeParse(args ?? {});
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.') || '(args)'}: ${i.message}`).join('; ');
    return err(`invalid arguments for ${def.name}: ${msg}`);
  }
  if (def.endsFrame && state.endFrame) return err('frame already ending');
  let r;
  try {
    r = await def.handler(parsed.data, ctx);
  } catch (e) {
    return err(`tool ${def.name} failed: ${(e as Error).message}`);
  }
  const isError = r.isError ?? false;
  const wantsEnd = !isError && (r.endFrame ?? def.endsFrame);
  if (wantsEnd && state.endFrame) return err('frame already ending');
  const text = guard(def.name, r.content);
  if (wantsEnd) state.endFrame = true;
  return { text, isError, endFrame: wantsEnd };
}
