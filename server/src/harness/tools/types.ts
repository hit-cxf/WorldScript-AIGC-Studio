import type { Model } from '@earendil-works/pi-ai';
import type { LoadedPipeline } from '../../pipelines/registry.js';
import type {
  FileChipRef,
  SubagentRecord,
  SubagentStep,
} from '../../types/contract.js';

export interface ToolResultDetails {
  summary?: string;
  fileRefs?: FileChipRef[];
  tool?: string;
  action?: string;
  exitCode?: number;
  subagentId?: string;
  [key: string]: unknown;
}

export interface UsageDelta {
  inputTokens: number;
  outputTokens: number;
  cachedTokens?: number;
  reasoningTokens?: number;
  costUsd: number;
}

export interface ToolRuntimeContext {
  projectId: string;
  projectDir: string;
  pipeline: LoadedPipeline | null;
  activeModel: Model<'openai-completions'>;
  onMediaChanged: () => Promise<void>;
  onFilesChanged: () => Promise<void>;
  onCheckVideos: () => Promise<void>;
  onAddUsage: (delta: UsageDelta) => void;
  onSubagentStart?: (record: SubagentRecord) => void;
  onSubagentEvent?: (subagentId: string, step: SubagentStep) => void;
  onSubagentEnd?: (record: SubagentRecord) => void;
  registerChildAbort?: (abortFn: () => void) => () => void;
}
