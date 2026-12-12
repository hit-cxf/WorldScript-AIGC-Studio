import type { AgentTool } from '@earendil-works/pi-agent-core';
import { createAnnotationTools } from './annotations-tool.js';
import { createFsTools } from './fs-tools.js';
import { createInspectAudioTool } from './inspect-audio.js';
import { createInspectImageTool } from './inspect-image.js';
import { createRunPipelineTool } from './run-pipeline-tool.js';
import { createRunShellTool } from './run-shell.js';
import { createSpawnSubagentTool } from './spawn-subagent.js';
import type { ToolResultDetails, ToolRuntimeContext } from './types.js';

export function createStudioTools(ctx: ToolRuntimeContext): AgentTool<any, ToolResultDetails>[] {
  return [
    createRunPipelineTool(ctx),
    createInspectImageTool(ctx),
    createInspectAudioTool(ctx),
    createSpawnSubagentTool(ctx),
    ...createFsTools(ctx),
    ...createAnnotationTools(ctx),
    createRunShellTool(ctx),
  ];
}
