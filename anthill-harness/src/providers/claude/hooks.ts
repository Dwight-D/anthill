import type { HookCallback, HookCallbackMatcher } from '@anthropic-ai/claude-agent-sdk';
import type { Builtin } from '../../core/provider.ts';
import { ALL_BUILTINS } from '../../core/provider.ts';
import { fromClaudeName, toClaudeName } from './options.ts';

/** Shared per-run state: set when a frame-ending tool call succeeded. */
export interface RunState {
  endFrame: boolean;
}

export function responseText(response: unknown): string {
  if (typeof response === 'string') return response;
  if (response === undefined || response === null) return '';
  if (typeof response === 'object') {
    const r = response as { content?: unknown; stdout?: unknown };
    if (Array.isArray(r.content) && r.content.every((c) => c && typeof c === 'object' && (c as { type?: string }).type === 'text')) {
      return r.content.map((c) => String((c as { text?: unknown }).text ?? '')).join('\n');
    }
  }
  return JSON.stringify(response);
}

/**
 * PostToolUse for built-in tools: returns `updatedToolOutput = guard(toolName, output)` when the
 * guard changed the output (§9.5); otherwise an empty output.
 */
export function outputGuardHook(guard: (toolName: string, text: string) => string): HookCallback {
  return async (input) => {
    if (input.hook_event_name !== 'PostToolUse') return {};
    const before = responseText(input.tool_response);
    const after = guard(fromClaudeName(input.tool_name) ?? input.tool_name, before);
    if (after === before) return {};
    return { hookSpecificOutput: { hookEventName: 'PostToolUse', updatedToolOutput: after } };
  };
}

/** PostToolUse for the frame-ending MCP tools: `continue: false` while the run's endFrame flag is set (§9.5). */
export function endFrameGuardHook(state: RunState): HookCallback {
  return async () => (state.endFrame ? { continue: false } : {});
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The PostToolUse matchers of §9.2: output guard on the built-ins, end-frame guard on the ending tools. */
export function buildHooks(args: {
  guard: (toolName: string, text: string) => string;
  state: RunState;
  builtins: readonly Builtin[];
  /** Full MCP names (mcp__harness__x) of tools with endsFrame. */
  endingTools: readonly string[];
}): { PostToolUse: HookCallbackMatcher[] } {
  const PostToolUse: HookCallbackMatcher[] = [];
  const builtins = args.builtins.filter((b) => ALL_BUILTINS.includes(b)).map(toClaudeName);
  if (builtins.length) {
    PostToolUse.push({ matcher: `^(${builtins.map(escapeRe).join('|')})$`, hooks: [outputGuardHook(args.guard)] });
  }
  if (args.endingTools.length) {
    PostToolUse.push({
      matcher: `^(${args.endingTools.map(escapeRe).join('|')})$`,
      hooks: [endFrameGuardHook(args.state)],
    });
  }
  return { PostToolUse };
}
