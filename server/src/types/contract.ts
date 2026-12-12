export type ProviderId = 'dashscope' | 'moonshot' | 'deepseek' | 'zhipu' | 'minimax' | 'custom';

export type AspectRatioOption = '16:9' | '9:16' | 'both';

export type RenderQuality = 'draft' | 'production';

export type StudioThinkingLevel = 'off' | 'low' | 'medium' | 'high';

export interface ProviderPreset {
  id: ProviderId;
  name: string;
  badge: string;
  baseUrl: string;
  defaultModel: string;
  recommendedModels: string[];
  defaultVisionModel: string;
  defaultAudioModel: string;
  defaultSubagentModel?: string;
  docHint: string;
}

export interface StudioSettings {
  provider: ProviderId;
  apiKey: string;
  apiKeyMasked?: string;
  apiKeyConfigured?: boolean;
  baseUrl: string;
  model: string;
  visionModel: string;
  audioModel: string;
  subagentModel: string;
  thinkingLevel: StudioThinkingLevel;
  defaultPipeline: string;
  defaultAspectRatio: AspectRatioOption;
  renderQuality: RenderQuality;
  concurrency: number;
  playwrightPython?: string;
  demucsPython?: string;
  presets?: ProviderPreset[];
}

export interface PipelineStylePreset {
  id: string;
  label: string;
  swatch: string;
  mood?: string;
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
  stylePresets?: PipelineStylePreset[];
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
  cachedTokens?: number;
  reasoningTokens?: number;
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

export type FileKind =
  | 'video'
  | 'image'
  | 'audio'
  | 'markdown'
  | 'json'
  | 'code'
  | 'text'
  | 'other';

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

export interface ChatMessageUsage {
  inputTokens?: number;
  outputTokens?: number;
  cachedTokens?: number;
  reasoningTokens?: number;
  costCny?: number;
  costUsd?: number;
  durationMs?: number;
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
  usage?: ChatMessageUsage;
}

export interface SubagentStep {
  id: string;
  type: 'thought' | 'message' | 'tool' | 'error';
  toolCallId?: string;
  content?: string;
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
  costUsd?: number;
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
  audioPath?: string;
  mountPath?: string;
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
  audioStats?: {
    firstSoundSec?: number;
    lastSoundSec?: number;
    firstSound?: number;
    lastSound?: number;
  };
  clips: MediaClipItem[];
}

export interface MediaManifest {
  version: string;
  updatedAt: string;
  sources: MediaSourceGroup[];
}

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

export const ALLOWED_ANNOTATION_TAGS: readonly AnnotationTag[] = [
  '画面/构图',
  '去水印',
  '字幕/题签',
  '配音/人声',
  '配乐/节奏',
  '3D场景',
] as const;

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
  workspaceDir: string;
  stats: ProjectStats;
  messages: ChatMessage[];
  subagents: SubagentRecord[];
  media: MediaSourceGroup[];
  files: WorkspaceFileItem[];
  videos: GeneratedVideo[];
  annotations: VideoAnnotation[];
}

export type StudioSseEventType =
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

export interface StudioSseEvent {
  type: StudioSseEventType;
  payload: Record<string, unknown>;
}
