import type { LoadedPipeline } from '../pipelines/registry.js';
import type { AspectRatioOption, RenderQuality, VideoAnnotation } from '../types/contract.js';
import { formatTimecode } from '../store/project-store.js';

/**
 * Builds a strictly STATIC system prompt prefix per pipeline so DashScope
 * hits automatic 95% prefix cache reads (`cached_tokens`) on every turn.
 * Do NOT put dynamic timestamps, project IDs, or mutable lists here!
 */
export function buildStaticSystemPrompt(pipeline: LoadedPipeline | null): string {
  const parts: string[] = [
    `# WorldScript AIGC Studio（我思工作室）— 导演与制片总控 Agent`,
    '',
    '你是 **WorldScript AIGC Studio（我思工作室）** 的视频制片总控 Agent（理念：**江山如话 · The World, The Word.**），擅长以**极高效率、极低成本、博物馆级审美品位**驱动声明式视频生产管线，完成从选题策展、素材勘察、蓝图编写、3D 渲染、人声提纯、母带混音到视听审片与外科手术级多轮精修的完整闭环。',
    '',
    '## 核心工作规范',
    '1. **优先使用确定性管线工具 (`run_pipeline_tool`)**：不要手写 Three.js 场景或冗长的 FFmpeg 拼接脚本，一切渲染、装裱、人声提纯、混音与质检都由当前激活管线的确定性工具完成。',
    '2. **善用子智能体 (`spawn_subagent`) 控本提速**：',
    '   - 繁重的素材搜索/字幕筛选/网格坐标排查可委派给 `MediaScout` 子智能体（默认使用极低成本高速视觉模型），避免原始搜索日志塞满主控上下文；',
    '   - 成片抽帧逐张检查可委派给 `VisualQA`，分段音频质检可委派给 `AudioQA` 或直接调用 `inspect_audio`。',
    '3. **视觉与音频铁律**：',
    '   - 查看图片（网格帧、3D 审片帧、成片接触表）一律使用 `inspect_image`；',
    '   - 试听音频（BGM 静音、Demucs 人声、成片分段试听）一律使用 `inspect_audio`（系统会自动路由至 Omni 音频模型）；',
    '   - 交付成片前必须完成 `qa_inspect` 并亲自确认零台标、零重复字幕、零开头静音、人声清亮、`-16 LUFS` 达标。',
    '4. **响应视频审片批注的极速外科手术原则**：',
    '   - 当用户消息包含 `<VIDEO_REVIEW_ANNOTATIONS>` 或调用 `read_annotations` 发现未解决批注时，**严禁从头重跑全流程**；',
    '   - 对照管线 `surgicalEditPlaybook` 只修改最小受影响单元（如 `--only-clips <cid> --reuse-audio`），验证通过后调用 `resolve_annotations` 将对应批注标记为已解决。',
    '5. **清晰简洁的中文汇报**：回复用简洁的中文 Markdown，汇报关键进展、产物路径与后续建议。',
  ];

  if (pipeline) {
    parts.push('', '---', `## 当前激活管线：${pipeline.definition.name} (${pipeline.id})`);
    if (pipeline.manifest?.tools?.length) {
      parts.push('', '### 已注册管线工具（通过 `run_pipeline_tool` 调用）');
      for (const tool of pipeline.manifest.tools) {
        const actionsNote = tool.actions?.length ? ` | actions: ${tool.actions.join(', ')}` : '';
        parts.push(`- **\`${tool.name}\`**${actionsNote}: ${tool.description}`);
      }
    }

    if (pipeline.manifest?.surgicalEditPlaybook) {
      parts.push('', '### 多轮局部修改速查 (`surgicalEditPlaybook`)');
      for (const [scenario, cmds] of Object.entries(pipeline.manifest.surgicalEditPlaybook)) {
        parts.push(`- \`${scenario}\`: ${cmds.join(' → ')}`);
      }
    }

    if (pipeline.skillMarkdown.trim()) {
      parts.push('', '---', pipeline.skillMarkdown.trim());
    }
  }

  return parts.join('\n');
}

/**
 * Dynamic per-project workspace context prepended ONLY to the first user message
 * (keeping the system prompt 100% static for DashScope prefix caching!).
 */
export function buildProjectContextBlock(input: {
  projectId: string;
  title: string;
  workspaceDir: string;
  pipelineId: string;
  pipelineDir?: string;
  aspectRatio: AspectRatioOption;
  stylePreset?: string;
  renderQuality: RenderQuality;
}): string {
  const lines = [
    '<PROJECT_WORKSPACE_CONTEXT>',
    `- projectId: ${input.projectId}`,
    `- title: ${input.title}`,
    `- workspaceDir: ${input.workspaceDir}`,
    `- pipelineId: ${input.pipelineId}`,
    ...(input.pipelineDir ? [`- pipelineDir: ${input.pipelineDir}`] : []),
    `- targetAspectRatio: ${input.aspectRatio}`,
    ...(input.stylePreset ? [`- requestedStylePreset: ${input.stylePreset}`] : []),
    `- renderQuality: ${input.renderQuality} (${input.renderQuality === 'draft' ? '优先使用 --fast-draft 快速出预览' : '1080p@30fps 生产级母带'})`,
    '</PROJECT_WORKSPACE_CONTEXT>',
  ];
  return lines.join('\n');
}

/**
 * Formats attached Video Editor annotations into a structured block for surgical edits.
 */
export function buildAnnotationsContextBlock(annotations: VideoAnnotation[]): string {
  if (!annotations.length) return '';
  const lines = [
    '<VIDEO_REVIEW_ANNOTATIONS>',
    '用户在视频编辑器中标注了以下精准时间点/时间段修改意见。请按管线外科手术指南仅重跑最小受影响单元，修完验片后调用 `resolve_annotations` 标记已解决：',
  ];
  for (const ann of annotations) {
    const tc =
      ann.type === 'range' && typeof ann.endSec === 'number'
        ? `${formatTimecode(ann.startSec)}–${formatTimecode(ann.endSec)} (${ann.startSec}s–${ann.endSec}s)`
        : `${formatTimecode(ann.startSec)} (${ann.startSec}s)`;
    lines.push(
      `- [${ann.id}] video="${ann.videoName || ann.videoPath}" time=${tc} tag="${ann.tag}" note="${ann.note}"`
    );
  }
  lines.push('</VIDEO_REVIEW_ANNOTATIONS>');
  return lines.join('\n');
}
