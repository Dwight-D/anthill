import type { ToolDef } from '../provider.ts';
import type { ToolDeps } from './deps.ts';
import { completeStepTool, escalateTool, failStepTool, judgeStepTool, pushStepTool } from './frame-tools.ts';
import { noteTool } from './note-tools.ts';
import { planWriteTool } from './plan-tools.ts';
import { reportTool } from './report-tool.ts';
import { taskCreateTool, taskListTool, taskShowTool, taskUpdateTool } from './task-tools.ts';

/**
 * The toolset of background, root and step frames: one identical list for every frame.
 * `delegate` (built with the delegate runner) is appended last when given.
 */
export function frameToolset(deps: ToolDeps, delegate?: ToolDef): ToolDef[] {
  const tools = [
    pushStepTool(deps),
    completeStepTool(deps),
    failStepTool(deps),
    escalateTool(deps),
    judgeStepTool(deps),
    taskCreateTool(deps),
    taskUpdateTool(deps),
    taskListTool(deps),
    taskShowTool(deps),
    noteTool(deps),
    planWriteTool(deps),
  ];
  if (delegate) tools.push(delegate);
  return tools;
}

/** The toolset of delegate frames: report, note, task_show. */
export function delegateToolset(deps: ToolDeps): ToolDef[] {
  return [reportTool(deps), noteTool(deps), taskShowTool(deps)];
}
