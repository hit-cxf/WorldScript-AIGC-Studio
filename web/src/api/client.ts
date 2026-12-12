import type {
  AnnotationTag,
  AspectRatioOption,
  DemoPipelineGroup,
  FilePreviewResponse,
  HealthResponse,
  MediaSourceGroup,
  PipelineDefinition,
  ProjectDetail,
  ProjectSummary,
  SettingsTestResult,
  StudioSettings,
  StudioSseEvent,
  SubagentRecord,
  VideoAnnotation,
  WorkspaceFileItem,
} from '../types/api';

const API_BASE = '/api';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (!res.ok) {
    let message = `请求失败 (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string; message?: string };
      message = body.error || body.message || message;
    } catch {
      // ignore json parse failure
    }
    throw new ApiError(message, res.status);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export function buildFileStreamUrl(filePath: string): string {
  if (!filePath) return '';
  if (filePath.startsWith('http://') || filePath.startsWith('https://') || filePath.startsWith('/api/')) {
    return filePath;
  }
  return `${API_BASE}/files/stream?path=${encodeURIComponent(filePath)}`;
}

export const apiClient = {
  async getHealth(): Promise<HealthResponse> {
    return requestJson<HealthResponse>('/health');
  },

  // Demos & Pipelines
  async getDemos(): Promise<DemoPipelineGroup[]> {
    const data = await requestJson<DemoPipelineGroup[] | { groups?: DemoPipelineGroup[]; pipelines?: DemoPipelineGroup[] }>(
      '/demos'
    );
    if (Array.isArray(data)) return data;
    return data.groups ?? data.pipelines ?? [];
  },

  async getPipelines(): Promise<PipelineDefinition[]> {
    const data = await requestJson<PipelineDefinition[] | { pipelines?: PipelineDefinition[] }>('/pipelines');
    if (Array.isArray(data)) return data;
    return data.pipelines ?? [];
  },

  // Settings
  async getSettings(): Promise<StudioSettings> {
    return requestJson<StudioSettings>('/settings');
  },

  async updateSettings(settings: Partial<StudioSettings>): Promise<StudioSettings> {
    return requestJson<StudioSettings>('/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    });
  },

  async testSettingsConnection(
    overrides?: Partial<Pick<StudioSettings, 'provider' | 'apiKey' | 'baseUrl' | 'model'>>
  ): Promise<SettingsTestResult> {
    return requestJson<SettingsTestResult>('/settings/test', {
      method: 'POST',
      body: JSON.stringify(overrides ?? {}),
    });
  },

  // Projects
  async listProjects(): Promise<ProjectSummary[]> {
    const data = await requestJson<ProjectSummary[] | { projects?: ProjectSummary[] }>('/projects');
    if (Array.isArray(data)) return data;
    return data.projects ?? [];
  },

  async createProject(input: {
    title: string;
    pipelineId: string;
    aspectRatio: AspectRatioOption;
    stylePreset?: string;
    initialPrompt?: string;
  }): Promise<ProjectDetail> {
    return requestJson<ProjectDetail>('/projects', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async getProject(projectId: string): Promise<ProjectDetail> {
    return requestJson<ProjectDetail>(`/projects/${encodeURIComponent(projectId)}`);
  },

  async updateProject(
    projectId: string,
    patch: Partial<{ title: string; aspectRatio: AspectRatioOption }>
  ): Promise<ProjectSummary> {
    return requestJson<ProjectSummary>(`/projects/${encodeURIComponent(projectId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  async deleteProject(projectId: string): Promise<void> {
    await requestJson<void>(`/projects/${encodeURIComponent(projectId)}`, {
      method: 'DELETE',
    });
  },

  // Chat & Abort
  async sendMessage(
    projectId: string,
    input: {
      message: string;
      annotationIds?: string[];
    }
  ): Promise<{ runId?: string; messageId?: string }> {
    return requestJson<{ runId?: string; messageId?: string }>(
      `/projects/${encodeURIComponent(projectId)}/chat`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      }
    );
  },

  async abortRun(projectId: string): Promise<void> {
    await requestJson<void>(`/projects/${encodeURIComponent(projectId)}/abort`, {
      method: 'POST',
    });
  },

  // Sub-resources
  async getSubagents(projectId: string): Promise<SubagentRecord[]> {
    const data = await requestJson<SubagentRecord[] | { subagents?: SubagentRecord[] }>(
      `/projects/${encodeURIComponent(projectId)}/subagents`
    );
    if (Array.isArray(data)) return data;
    return data.subagents ?? [];
  },

  async getMedia(projectId: string): Promise<MediaSourceGroup[]> {
    const data = await requestJson<MediaSourceGroup[] | { sources?: MediaSourceGroup[]; media?: MediaSourceGroup[] }>(
      `/projects/${encodeURIComponent(projectId)}/media`
    );
    if (Array.isArray(data)) return data;
    return data.sources ?? data.media ?? [];
  },

  async getFiles(projectId: string): Promise<WorkspaceFileItem[]> {
    const data = await requestJson<WorkspaceFileItem[] | { files?: WorkspaceFileItem[] }>(
      `/projects/${encodeURIComponent(projectId)}/files`
    );
    if (Array.isArray(data)) return data;
    return data.files ?? [];
  },

  async previewFile(filePath: string): Promise<FilePreviewResponse> {
    return requestJson<FilePreviewResponse>(`/files/preview?path=${encodeURIComponent(filePath)}`);
  },

  // Annotations
  async getAnnotations(projectId: string): Promise<VideoAnnotation[]> {
    const data = await requestJson<VideoAnnotation[] | { annotations?: VideoAnnotation[] }>(
      `/projects/${encodeURIComponent(projectId)}/annotations`
    );
    if (Array.isArray(data)) return data;
    return data.annotations ?? [];
  },

  async createAnnotation(
    projectId: string,
    input: {
      videoPath: string;
      videoName?: string;
      type: 'point' | 'range';
      startSec: number;
      endSec?: number;
      tag: AnnotationTag;
      note: string;
    }
  ): Promise<VideoAnnotation> {
    return requestJson<VideoAnnotation>(`/projects/${encodeURIComponent(projectId)}/annotations`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async updateAnnotation(
    projectId: string,
    annotationId: string,
    patch: Partial<Pick<VideoAnnotation, 'note' | 'tag' | 'startSec' | 'endSec' | 'resolved'>>
  ): Promise<VideoAnnotation> {
    return requestJson<VideoAnnotation>(
      `/projects/${encodeURIComponent(projectId)}/annotations/${encodeURIComponent(annotationId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    );
  },

  async deleteAnnotation(projectId: string, annotationId: string): Promise<void> {
    await requestJson<void>(
      `/projects/${encodeURIComponent(projectId)}/annotations/${encodeURIComponent(annotationId)}`,
      {
        method: 'DELETE',
      }
    );
  },

  async compileAnnotations(
    projectId: string,
    input?: { annotationIds?: string[]; extraInstruction?: string }
  ): Promise<{ prompt: string; annotationIds: string[]; count: number }> {
    return requestJson<{ prompt: string; annotationIds: string[]; count: number }>(
      `/projects/${encodeURIComponent(projectId)}/annotations/compile`,
      {
        method: 'POST',
        body: JSON.stringify(input ?? {}),
      }
    );
  },

  // SSE stream subscription
  subscribeProjectEvents(
    projectId: string,
    onEvent: (event: StudioSseEvent) => void,
    onError?: (err: Event) => void
  ): () => void {
    const url = `${API_BASE}/projects/${encodeURIComponent(projectId)}/events`;
    const source = new EventSource(url);

    const eventTypes: StudioSseEvent['type'][] = [
      'token',
      'thinking',
      'tool_start',
      'tool_end',
      'subagent_start',
      'subagent_event',
      'subagent_end',
      'media_updated',
      'files_updated',
      'video_ready',
      'usage',
      'done',
      'error',
      'ping',
    ];

    const handlers: Array<[string, EventListener]> = [];

    for (const type of eventTypes) {
      const listener: EventListener = (raw) => {
        // Native EventSource reconnect/close fires an Event named 'error' with no `data` field;
        // only forward actual server-sent `event: error` frames that carry a string data payload.
        if (type === 'error' && (!('data' in raw) || typeof (raw as MessageEvent).data !== 'string')) {
          return;
        }
        const msg = raw as MessageEvent<string>;
        let payload: Record<string, unknown> = {};
        try {
          payload = msg.data ? (JSON.parse(msg.data) as Record<string, unknown>) : {};
        } catch {
          payload = { text: msg.data };
        }
        onEvent({ type, payload });
      };
      source.addEventListener(type, listener);
      handlers.push([type, listener]);
    }

    source.onmessage = (msg) => {
      try {
        const parsed = JSON.parse(msg.data) as { type?: StudioSseEvent['type']; payload?: Record<string, unknown> } & Record<string, unknown>;
        if (parsed.type) {
          onEvent({
            type: parsed.type,
            payload: (parsed.payload as Record<string, unknown>) ?? parsed,
          });
        }
      } catch {
        // ignore unformatted keepalive
      }
    };

    source.onerror = (err) => {
      onError?.(err);
    };

    return () => {
      for (const [type, listener] of handlers) {
        source.removeEventListener(type, listener);
      }
      source.close();
    };
  },
};
