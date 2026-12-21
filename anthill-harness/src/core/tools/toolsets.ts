import type { ToolDef } from '../provider.ts';
import type { ToolDeps } from './deps.ts';
import { completeStepTool, escalateTool, failStepTool, judgeStepTool } from './frame-tools.ts';
import { decideTool } from './decide-tool.ts';
import { handoffTool } from './handoff-tool.ts';
import { inquireTool, inquiryReportTool } from './inquire-tool.ts';
import { mapKindTool, mapNoteTool, mapRelateTool, mapViewTool } from './map-tools.ts';
import { noteTool } from './note-tools.ts';
import { planWriteTool } from './plan-tools.ts';
import { reportTool } from './report-tool.ts';
import { taskCreateTool, taskListTool, taskShowTool, taskUpdateTool } from './task-tools.ts';

/**
 * The toolset of background, root and step frames: one identical list for every frame.
 * `handoff` comes first.
 */
export function frameToolset(deps: ToolDeps): ToolDef[] {
  return [
    handoffTool(deps),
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
}

/** The toolset of fresh handoff children: report, note, task_show. */
export function delegateToolset(deps: ToolDeps): ToolDef[] {
  return [reportTool(deps), noteTool(deps), taskShowTool(deps)];
}

/**
 * The toolset of lead frames (LEAD_SPEC §2): the frame toolset plus the concept map, `inquire` and
 * `decide`. One identical list for every lead frame.
 */
export function leadToolset(deps: ToolDeps): ToolDef[] {
  return [
    ...frameToolset(deps),
    mapNoteTool(deps),
    mapRelateTool(deps),
    mapKindTool(deps),
    mapViewTool(deps),
    inquireTool(deps),
    decideTool(deps),
  ];
}

/** The toolset of inquiry children (LEAD_SPEC §4): the inquiry `report` only. */
export function inquiryToolset(deps: ToolDeps): ToolDef[] {
  return [inquiryReportTool(deps)];
}
