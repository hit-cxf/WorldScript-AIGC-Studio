export type ProviderId = 'dashscope' | 'moonshot' | 'deepseek' | 'zhipu' | 'minimax' | 'custom';

export type AspectRatioOption = '16:9' | '9:16' | 'both';

export type RenderQuality = 'draft' | 'production';

export interface ProviderPreset {
  id: ProviderId;
  name: string;
  badge: string;
  baseUrl: string;
  defaultModel: string;
  recommendedModels: string[];
  defaultVisionModel: string;
  defaultAudioModel: string;
  docHint: string;
}

export interface StudioSettings {
  provider: ProviderId;
  apiKey: string;
  apiKeyMasked?: string;
  apiKeyConfigured?: boolean;
  apiKeySet?: boolean;
  baseUrl: string;
  model: string;
  visionModel: string;
  audioModel: string;
  subagentModel?: string;
  thinkingLevel?: 'off' | 'low' | 'medium' | 'high';
  defaultPipeline: string;
  defaultAspectRatio: AspectRatioOption;
  renderQuality: RenderQuality;
  concurrency: number;
  presets?: ProviderPreset[];
}

export interface SettingsTestResult {
  ok: boolean;
  latencyMs?: number;
  modelReturned?: string;
  supportsVision?: boolean;
  error?: string;
}

export interface HealthResponse {
  ok: boolean;
  version?: string;
  harness?: string;
  apiKeyConfigured?: boolean;
  activeProvider?: string;
  activeModel?: string;
}

export interface PipelineDefinition {
  id: string;
  name: string;
  englishName: string;
  description: string;
  status: 'active' | 'coming_soon' | 'beta';
  tags: string[];
  accentColor?: string;
  defaultAspectRatio?: AspectRatioOption;
  estimatedTime?: string;
  estimatedCost?: string;
  stylePresets?: Array<{ id: string; label: string; swatch: string }>;
}

export interface DemoItem {
  id: string;
  title: string;
  subtitle: string;
  pipelineId: string;
  style: string;
  durationSec: number;
  resolution?: string;
  videoUrl16x9?: string;
  videoUrl9x16?: string;
  posterUrl?: string;
  tags: string[];
  promptTemplate?: string;
  accentGradient?: string;
  highlights?: string[];
  isPlaceholder?: boolean;
}

export interface DemoPipelineGroup {
  pipelineId: string;
  pipelineName: string;
  pipelineEnglishName: string;
  pipelineDescription: string;
  status: 'active' | 'coming_soon';
  badge?: string;
  demos: DemoItem[];
}

export type ProjectStatus = 'idle' | 'running' | 'done' | 'error';

export interface ProjectStats {
  totalCostUsd: number;
  totalCostCny: number;
  totalTokens: number;
  inputTokens: number;
  outputTokens: number;
  elapsedSec: number;
  turnCount: number;
}

export interface ProjectSummary {
  id: string;
  title: string;
  pipelineId: string;
  pipelineName?: string;
  aspectRatio: AspectRatioOption;
  stylePreset?: string;
  status: ProjectStatus;
  createdAt: string;
  updatedAt: string;
  stats?: Partial<ProjectStats>;
}

export interface FileChipRef {
  path: string;
  name: string;
  kind?: FileKind;
  label?: string;
}

export interface ToolCallRecord {
  id: string;
  name: string;
  status: 'running' | 'done' | 'error';
  params?: Record<string, unknown> | string;
  outputSummary?: string;
  durationMs?: number;
  startedAt?: string;
  endedAt?: string;
  fileRefs?: FileChipRef[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  thinking?: string;
  toolCalls?: ToolCallRecord[];
  fileRefs?: FileChipRef[];
  attachedAnnotationIds?: string[];
  timestamp: string;
  isStreaming?: boolean;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
    costCny?: number;
    costUsd?: number;
    durationMs?: number;
  };
}

export interface SubagentStep {
  id: string;
  type: 'thought' | 'message' | 'tool' | 'error';
  content?: string;
  toolCallId?: string;
  toolCall?: ToolCallRecord;
  fileRefs?: FileChipRef[];
  timestamp: string;
}

export interface SubagentRecord {
  id: string;
  name: string;
  role: string;
  status: 'running' | 'done' | 'error';
  model: string;
  startedAt: string;
  endedAt?: string;
  durationMs?: number;
  tokens?: number;
  summary?: string;
  steps: SubagentStep[];
}

export type ClipStatus = 'downloaded' | 'purified' | 'stylized' | 'mounted' | 'discarded';

export interface MediaClipItem {
  clipId: string;
  label: string;
  startSec: number;
  endSec: number;
  quote?: string;
  status: ClipStatus;
  filePath: string;
  rawPath?: string;
  playablePath?: string;
  previewPath?: string;
  streamUrl?: string;
  mountPath?: string;
  audioPath?: string;
  thumbnailPath?: string;
  thumbnailUrl?: string;
}

export interface MediaSourceGroup {
  sourceId: string;
  title: string;
  platform: 'youtube' | 'bilibili' | 'local' | 'other';
  url?: string;
  localPath?: string;
  thumbnailPath?: string;
  thumbnailUrl?: string;
  durationSec: number;
  type: 'video' | 'audio';
  downloadedAt?: string;
  audioStats?: { firstSoundSec?: number; lastSoundSec?: number };
  clips: MediaClipItem[];
}

export type FileKind =
  | 'video'
  | 'image'
  | 'audio'
  | 'markdown'
  | 'json'
  | 'code'
  | 'text'
  | 'other';

export interface WorkspaceFileItem {
  path: string;
  relativePath: string;
  name: string;
  kind: FileKind;
  sizeBytes?: number;
  updatedAt?: string;
  category?: 'output' | 'media' | 'qa' | 'assets' | 'scripts' | 'other';
  durationSec?: number;
}

export interface FilePreviewResponse {
  path: string;
  name: string;
  kind: FileKind;
  mimeType?: string;
  sizeBytes?: number;
  content?: string;
  streamUrl?: string;
  truncated?: boolean;
}

export interface GeneratedVideo {
  id: string;
  name: string;
  path: string;
  aspectRatio: '16:9' | '9:16';
  variant: 'master' | 'compressed' | 'draft' | 'clip';
  durationSec?: number;
  resolution?: string;
  sizeBytes?: number;
  createdAt?: string;
}

export type AnnotationTag =
  | '画面/构图'
  | '去水印'
  | '字幕/题签'
  | '配音/人声'
  | '配乐/节奏'
  | '3D场景';

export interface VideoAnnotation {
  id: string;
  videoPath: string;
  videoName?: string;
  type: 'point' | 'range';
  startSec: number;
  endSec?: number;
  tag: AnnotationTag;
  note: string;
  resolved: boolean;
  createdAt: string;
}

export interface ProjectDetail extends ProjectSummary {
  workspaceDir?: string;
  stats: ProjectStats;
  messages: ChatMessage[];
  subagents: SubagentRecord[];
  media: MediaSourceGroup[];
  files: WorkspaceFileItem[];
  videos: GeneratedVideo[];
  annotations: VideoAnnotation[];
}

export type RightTab = 'subagents' | 'media' | 'preview' | 'editor';

export interface StudioSseEvent {
  type:
    | 'token'
    | 'thinking'
    | 'tool_start'
    | 'tool_end'
    | 'subagent_start'
    | 'subagent_event'
    | 'subagent_end'
    | 'media_updated'
    | 'files_updated'
    | 'video_ready'
    | 'usage'
    | 'done'
    | 'error'
    | 'ping';
  payload: Record<string, unknown>;
}
