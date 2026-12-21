import type { HookCallbackMatcher, McpSdkServerConfigWithInstance, Options } from '@anthropic-ai/claude-agent-sdk';
import type { Builtin, FrameRequest } from '../../core/provider.ts';
import type { ClaudeProviderOptions } from './extensions.ts';
import { type ClaudeAnchor, resumeOptions } from './continuation.ts';
import { scrubbedEnv } from './integrity.ts';

const CLAUDE_NAMES: Record<Builtin, string> = {
  read: 'Read',
  write: 'Write',
  edit: 'Edit',
  shell: 'Bash',
  glob: 'Glob',
  grep: 'Grep',
};

export const toClaudeName = (b: Builtin): string => CLAUDE_NAMES[b];

/** The core builtin for a Claude built-in tool name; undefined for any other tool. */
export function fromClaudeName(name: string): Builtin | undefined {
  for (const [b, n] of Object.entries(CLAUDE_NAMES)) if (n === name) return b as Builtin;
  return undefined;
}

export const mcpToolName = (serverName: string, tool: string): string => `mcp__${serverName}__${tool}`;

/** The tool names `system/init.tools` must list for a request (§9.6). */
export function expectedToolNames(req: Pick<FrameRequest, 'builtins' | 'tools'>, serverName: string): string[] {
  return [...req.builtins.map(toClaudeName), ...req.tools.map((t) => mcpToolName(serverName, t.name))];
}

export interface BuildOptionsArgs {
  req: FrameRequest;
  opts: ClaudeProviderOptions;
  server: McpSdkServerConfigWithInstance;
  hooks: { PostToolUse: HookCallbackMatcher[] };
  abortController: AbortController;
  /** The anchor to fork from (`req.continuation` parsed). */
  anchor?: ClaudeAnchor;
  /** Base environment (default process.env); scrubbed by `scrubbedEnv`. */
  env?: Record<string, string | undefined>;
}

/** The fixed isolation options of §9.2. Pure: no I/O. */
export function buildQueryOptions(a: BuildOptionsArgs): Options {
  const { req, opts } = a;
  const claudeBuiltins = req.builtins.map(toClaudeName);
  const server = opts.serverName;
  const options: Options = {
    model: opts.tiers[req.model],
    cwd: req.cwd,
    systemPrompt: { type: 'custom', prompt: req.system, snapshot: true },
    settingSources: [],
    tools: claudeBuiltins,
    mcpServers: { [server]: a.server },
    allowedTools: [...claudeBuiltins, mcpToolName(server, '*')],
    strictMcpConfig: true,
    skills: [],
    toolAliases: { TodoWrite: mcpToolName(server, 'task_create'), Agent: mcpToolName(server, 'delegate') },
    env: scrubbedEnv(a.env),
    hooks: a.hooks,
    includePartialMessages: true,
    maxTurns: req.maxTurns,
    abortController: a.abortController,
    ...(opts.cliPath ? { pathToClaudeCodeExecutable: opts.cliPath } : {}),
    ...(a.anchor ? resumeOptions(a.anchor) : {}),
  };
  return options;
}
