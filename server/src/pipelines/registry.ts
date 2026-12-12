import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  AspectRatioOption,
  DemoItem,
  DemoPipelineGroup,
  PipelineDefinition,
  PipelineStylePreset,
} from '../types/contract.js';
import {
  ensureDir,
  getDemosDir,
  PIPELINE_REGISTRY_PATH,
  PIPELINES_DIR,
  getThumbsDir,
} from '../config/paths.js';

const execFileAsync = promisify(execFile);

export interface RawRegistryDemo {
  id: string;
  title: string;
  subtitle?: string;
  stylePreset?: string;
  style?: string;
  duration?: number;
  aspect?: string;
  video16x9?: string;
  video9x16?: string;
  master16x9?: string;
  master9x16?: string;
  tags?: string[];
  promptTemplate?: string;
}

export interface RawRegistryPipeline {
  id: string;
  name: string;
  nameEn?: string;
  englishName?: string;
  category?: string;
  status: 'ready' | 'active' | 'coming_soon' | 'beta';
  version?: string;
  manifest?: string | null;
  skill?: string | null;
  schema?: string | null;
  accent?: string;
  badge?: string;
  description: string;
  supportedAspects?: AspectRatioOption[];
  stylePresets?: Array<{ id: string; label: string; mood?: string; swatch?: string }>;
  demos?: RawRegistryDemo[];
}

export interface RawRegistryFile {
  version: string;
  studio?: string;
  defaultPipelineId?: string;
  pipelines: RawRegistryPipeline[];
}

export interface PipelineToolSpec {
  name: string;
  script: string;
  python?: string;
  description: string;
  actions?: string[];
  executionMode?: 'parallel' | 'sequential';
}

export interface PipelineManifest {
  id: string;
  name: string;
  nameEn?: string;
  version: string;
  skillFile?: string;
  blueprintSchema?: string;
  worldDir?: string;
  toolsDir?: string;
  runtime?: Record<string, string>;
  stateMachine?: Array<{
    step: number;
    id: string;
    title: string;
    tools: string[];
    outputs: string[];
  }>;
  tools: PipelineToolSpec[];
  surgicalEditPlaybook?: Record<string, string[]>;
}

export interface LoadedPipeline {
  id: string;
  definition: PipelineDefinition;
  pipelineDir: string;
  manifest: PipelineManifest | null;
  skillMarkdown: string;
  blueprintSchemaText: string;
}

const STYLE_SWATCHES: Record<string, string> = {
  song_mudgold: '#d4a853',
  song_qinglv: '#3b8c7c',
  tang_crimson: '#c44536',
  modern_stage: '#e07a5f',
  editorial_warm: '#a98467',
  wechat_dark: '#4ca882',
  imessage_clean: '#3b82f6',
  newsprint_amber: '#d97706',
};

const DEMO_ENRICHMENT: Record<
  string,
  {
    order: number;
    durationSec: number;
    style: string;
    promptTemplate: string;
    accentGradient: string;
    highlights: string[];
  }
> = {
  demo_xufeilina: {
    order: 1,
    durationSec: 105,
    style: '现代手撕纸卡 · 双人纸偶',
    promptTemplate:
      '使用现代人物立体书风格（modern_stage），为我制作一部关于【人物/主题】的编年史混剪视频，输出 16:9 和 9:16 双画幅。',
    accentGradient: 'from-[#e04f3e]/35 via-[#2a1c22] to-[#161920]',
    highlights: ['多年代真声串联', '手撕奶油纸卡装裱', '16:9 / 9:16 双画幅'],
  },
  demo_sudongpo: {
    order: 2,
    durationSec: 138,
    style: '宋画青绿山水 · 文人长卷',
    promptTemplate:
      '使用宋画青绿山水长卷风格（song_qinglv），为我制作一部【历史文人】的生平立体书混剪，输出 16:9 和 9:16 双画幅。',
    accentGradient: 'from-[#357a67]/40 via-[#1b2b29] to-[#161920]',
    highlights: ['青绿层峦 3D 立体卷轴', '绫绢装裱与朱砂闲章', '自得琴社国风配乐'],
  },
  demo_yanshu: {
    order: 3,
    durationSec: 179,
    style: '北宋泥金青绿 · 宫廷长卷',
    promptTemplate:
      '使用北宋泥金青绿宫廷长卷风格（song_mudgold），为我制作一部【历史名相/大家】的立体书编年史，输出 16:9 和 9:16 双画幅。',
    accentGradient: 'from-[#d4a853]/40 via-[#2a2216] to-[#161920]',
    highlights: ['北宋宫廷泥金立体书', '四品官服换装演进', 'Demucs 人声提纯 + -16 LUFS 母带'],
  },
};

function resolveDemoAssetPath(rawPath?: string): string | undefined {
  if (!rawPath || !rawPath.trim()) return undefined;
  const trimmed = rawPath.trim();
  const candidate = path.isAbsolute(trimmed)
    ? trimmed
    : path.resolve(getDemosDir(), trimmed);
  return fs.existsSync(candidate) ? candidate : undefined;
}

const EXTENSIBLE_PREVIEWS = [
  {
    id: 'demo_chat_mv_preview',
    title: '对话体 MV · 甲方凌晨两点（五彩斑斓的黑）',
    subtitle: '9:16 竖屏 · 微信聊天气泡卡点唱歌 MV',
    pipelineId: 'chat-mv',
    style: 'Chat-MV · 微信深色夜聊',
    durationSec: 124,
    resolution: '1080x1920',
    local16x9: undefined as string | undefined,
    local9x16: '甲方凌晨两点-五彩斑斓的黑/甲方凌晨两点_我要五彩斑斓的黑_竖屏9x16_压缩版.mp4',
    tags: ['Chat-MV', '9:16竖屏', '节奏卡点', '即将接入'],
    accentGradient: 'from-emerald-500/25 via-[#182422] to-[#161920]',
    highlights: ['人声-气泡毫秒级对齐', 'Retina 微信深色夜聊皮肤', '动态运镜 + 热梗贴纸'],
  },
  {
    id: 'demo_vox_archive_preview',
    title: '档案风解说 · 中英高铁推演',
    subtitle: '复古报刊拼贴 × 动态地图轨迹 × 数据可视化',
    pipelineId: 'vox-archive',
    style: 'Vox-Archive · 复古报刊琥珀',
    durationSec: 144,
    resolution: '1920x1080 / 1080x1920',
    local16x9: '中英高铁推演-Vox档案风/中英高铁推演_中国高铁vs英国HS2_Vox复古档案风_最终发布版_压缩分享版.mp4',
    local9x16: '中英高铁推演-Vox档案风/中英高铁推演_中国高铁vs英国HS2_Vox复古档案风_9x16竖屏发布版_压缩分享版.mp4',
    tags: ['Vox-Archive', '数据地图', '双画幅', '即将接入'],
    accentGradient: 'from-amber-500/25 via-[#251f17] to-[#161920]',
    highlights: ['报刊拼贴与荧光标注', '中英高铁双线时间推演', '16:9 / 9:16 双画幅'],
  },
];

const pendingPosters = new Map<string, Promise<string | undefined>>();

export function buildStreamUrl(absPath: string): string {
  return `/api/files/stream?path=${encodeURIComponent(absPath)}`;
}

function getPosterPath(demoId: string): string {
  return path.join(getThumbsDir(), `${demoId}.jpg`);
}

async function ensureDemoPoster(demoId: string, videoPath?: string): Promise<string | undefined> {
  if (!videoPath || !fs.existsSync(videoPath)) return undefined;
  const thumbPath = getPosterPath(demoId);
  if (fs.existsSync(thumbPath) && fs.statSync(thumbPath).size > 1000) {
    return buildStreamUrl(thumbPath);
  }
  const existing = pendingPosters.get(demoId);
  if (existing) return existing;

  const task = (async (): Promise<string | undefined> => {
    ensureDir(getThumbsDir());
    const extract = async (ss: string) => {
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-ss',
          ss,
          '-i',
          videoPath,
          '-frames:v',
          '1',
          '-vf',
          'scale=720:-2',
          '-q:v',
          '3',
          thumbPath,
        ],
        { timeout: 15_000 }
      );
    };
    try {
      await extract('14');
    } catch {
      try {
        await extract('2');
      } catch {
        return undefined;
      }
    }
    if (fs.existsSync(thumbPath) && fs.statSync(thumbPath).size > 1000) {
      return buildStreamUrl(thumbPath);
    }
    return undefined;
  })().finally(() => {
    pendingPosters.delete(demoId);
  });

  pendingPosters.set(demoId, task);
  return task;
}

function maybeSchedulePoster(demoId: string, videoPath?: string): string | undefined {
  if (!videoPath || !fs.existsSync(videoPath)) return undefined;
  const thumbPath = getPosterPath(demoId);
  if (fs.existsSync(thumbPath) && fs.statSync(thumbPath).size > 1000) {
    return buildStreamUrl(thumbPath);
  }
  void ensureDemoPoster(demoId, videoPath);
  return undefined;
}

export function readRawRegistry(): RawRegistryFile {
  if (!fs.existsSync(PIPELINE_REGISTRY_PATH)) {
    return { version: '1.0.0', defaultPipelineId: 'papercraft-remix', pipelines: [] };
  }
  const raw = fs.readFileSync(PIPELINE_REGISTRY_PATH, 'utf-8');
  return JSON.parse(raw) as RawRegistryFile;
}

function mapStatus(status: RawRegistryPipeline['status']): PipelineDefinition['status'] {
  if (status === 'ready' || status === 'active') return 'active';
  if (status === 'beta') return 'beta';
  return 'coming_soon';
}

export function listPipelines(): PipelineDefinition[] {
  const reg = readRawRegistry();
  return reg.pipelines.map((p) => {
    const status = mapStatus(p.status);
    const stylePresets: PipelineStylePreset[] | undefined = p.stylePresets?.map((sp) => ({
      id: sp.id,
      label: sp.label,
      mood: sp.mood,
      swatch: sp.swatch || STYLE_SWATCHES[sp.id] || p.accent || '#d4a853',
    }));

    const tags =
      p.id === 'papercraft-remix'
        ? ['3D立体书', 'Demucs提纯', '16:9/9:16双画幅', '精准多轮修改']
        : p.badge
          ? p.badge.split(/[·・/]+/).map((s) => s.trim()).filter(Boolean)
          : [];

    return {
      id: p.id,
      name: p.name,
      englishName: p.englishName || p.nameEn || p.id,
      description: p.description,
      status,
      tags,
      accentColor: p.accent || '#d4a853',
      defaultAspectRatio: p.supportedAspects?.[0] ?? '16:9',
      estimatedTime: p.id === 'papercraft-remix' ? '8–15 分钟' : '3–8 分钟',
      estimatedCost: p.id === 'papercraft-remix' ? '¥1.5–4.0' : '¥0.5–1.5',
      stylePresets,
    };
  });
}

export function listDemoGroups(): DemoPipelineGroup[] {
  const reg = readRawRegistry();
  const groups: DemoPipelineGroup[] = [];

  for (const p of reg.pipelines) {
    const status = mapStatus(p.status);
    if (status !== 'active') continue;

    const mappedDemos: Array<{ order: number; item: DemoItem }> = (p.demos ?? []).map((d, idx) => {
      const enriched = DEMO_ENRICHMENT[d.id];
      const v16 = resolveDemoAssetPath(d.video16x9);
      const v9 = resolveDemoAssetPath(d.video9x16);
      const posterUrl = maybeSchedulePoster(d.id, v16 || v9);
      const resolution =
        v16 && v9 ? '1920x1080 / 1080x1920' : v9 ? '1080x1920' : '1920x1080';

      return {
        order: enriched?.order ?? 100 + idx,
        item: {
          id: d.id,
          title: d.title,
          subtitle: d.subtitle || '',
          pipelineId: p.id,
          style: enriched?.style || d.style || d.stylePreset || p.name,
          durationSec: enriched?.durationSec ?? d.duration ?? 120,
          resolution,
          videoUrl16x9: v16 ? buildStreamUrl(v16) : undefined,
          videoUrl9x16: v9 ? buildStreamUrl(v9) : undefined,
          posterUrl,
          tags: d.tags ?? [],
          promptTemplate: d.promptTemplate || enriched?.promptTemplate,
          accentGradient: enriched?.accentGradient,
          highlights: enriched?.highlights,
          isPlaceholder: !v16 && !v9,
        },
      };
    });

    mappedDemos.sort((a, b) => a.order - b.order);

    groups.push({
      pipelineId: p.id,
      pipelineName: p.name,
      pipelineEnglishName: p.englishName || p.nameEn || p.id,
      pipelineDescription: p.description,
      status: 'active',
      badge: p.badge || '旗舰管线 · 已就绪',
      demos: mappedDemos.map((m) => m.item),
    });
  }

  // Row 2: Extensible Pipelines showcase (streams real preview MP4s if present on disk)
  const extensibleDemos: DemoItem[] = EXTENSIBLE_PREVIEWS.map((item) => {
    const v16 = resolveDemoAssetPath(item.local16x9);
    const v9 = resolveDemoAssetPath(item.local9x16);
    const posterUrl = maybeSchedulePoster(item.id, v16 || v9);
    return {
      id: item.id,
      title: item.title,
      subtitle: item.subtitle,
      pipelineId: item.pipelineId,
      style: item.style,
      durationSec: item.durationSec,
      resolution: item.resolution,
      videoUrl16x9: v16 ? buildStreamUrl(v16) : undefined,
      videoUrl9x16: v9 ? buildStreamUrl(v9) : undefined,
      posterUrl,
      tags: item.tags,
      accentGradient: item.accentGradient,
      highlights: item.highlights,
      isPlaceholder: !v16 && !v9,
    };
  });

  groups.push({
    pipelineId: 'extensible-pipelines',
    pipelineName: '拓展管线',
    pipelineEnglishName: 'Extensible Pipelines',
    pipelineDescription: '插件化注册架构（pipelines/registry.json），一键接入更多 AIGC 视频生产管线。',
    status: 'coming_soon',
    badge: '即将上线 · 插件生态',
    demos: extensibleDemos,
  });

  return groups;
}

export function getAllowedDemoDirs(): string[] {
  const dirs = new Set<string>();
  const reg = readRawRegistry();
  for (const p of reg.pipelines) {
    for (const d of p.demos ?? []) {
      for (const rawCandidate of [d.video16x9, d.video9x16, d.master16x9, d.master9x16]) {
        const candidate = resolveDemoAssetPath(rawCandidate);
        if (candidate) {
          try {
            dirs.add(fs.realpathSync(path.dirname(candidate)));
          } catch {
            // ignore broken path
          }
        }
      }
    }
  }
  for (const prev of EXTENSIBLE_PREVIEWS) {
    for (const rawCandidate of [prev.local16x9, prev.local9x16]) {
      const candidate = resolveDemoAssetPath(rawCandidate);
      if (candidate) {
        try {
          dirs.add(fs.realpathSync(path.dirname(candidate)));
        } catch {
          // ignore
        }
      }
    }
  }
  return Array.from(dirs);
}

export function loadPipeline(pipelineId: string): LoadedPipeline | null {
  const reg = readRawRegistry();
  const raw = reg.pipelines.find((p) => p.id === pipelineId);
  const defs = listPipelines();
  const definition = defs.find((d) => d.id === pipelineId);
  if (!raw || !definition) return null;

  const pipelineDir = path.join(PIPELINES_DIR, pipelineId);
  let manifest: PipelineManifest | null = null;
  const manifestPath = raw.manifest
    ? path.join(PIPELINES_DIR, raw.manifest)
    : path.join(pipelineDir, 'pipeline.json');

  if (fs.existsSync(manifestPath)) {
    try {
      manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as PipelineManifest;
    } catch {
      manifest = null;
    }
  }

  let skillMarkdown = '';
  const skillPath = raw.skill
    ? path.join(PIPELINES_DIR, raw.skill)
    : path.join(pipelineDir, 'SKILL.md');
  if (fs.existsSync(skillPath)) {
    skillMarkdown = fs.readFileSync(skillPath, 'utf-8');
  }

  let blueprintSchemaText = '';
  const schemaPath = raw.schema
    ? path.join(PIPELINES_DIR, raw.schema)
    : path.join(pipelineDir, 'blueprint.schema.json');
  if (fs.existsSync(schemaPath)) {
    blueprintSchemaText = fs.readFileSync(schemaPath, 'utf-8');
  }

  return {
    id: pipelineId,
    definition,
    pipelineDir,
    manifest,
    skillMarkdown,
    blueprintSchemaText,
  };
}

export function registerPipeline(input: {
  id: string;
  name: string;
  englishName?: string;
  description: string;
  manifestPath?: string;
  skillPath?: string;
  schemaPath?: string;
  status?: 'active' | 'coming_soon' | 'beta';
  supportedAspects?: AspectRatioOption[];
  accentColor?: string;
  badge?: string;
}): PipelineDefinition {
  const id = input.id.trim();
  if (!/^[a-z0-9][a-z0-9-_]{1,63}$/.test(id)) {
    throw new Error('无效的管线 ID（仅支持小写字母、数字、连字符和下划线）');
  }
  const desiredStatus = input.status ?? 'active';
  const manifestRel = input.manifestPath || `${id}/pipeline.json`;
  const skillRel = input.skillPath || `${id}/SKILL.md`;
  const schemaRel = input.schemaPath || `${id}/blueprint.schema.json`;

  if (desiredStatus === 'active') {
    const absManifest = path.resolve(PIPELINES_DIR, manifestRel);
    const absSkill = path.resolve(PIPELINES_DIR, skillRel);
    if (!absManifest.startsWith(PIPELINES_DIR + path.sep) || !fs.existsSync(absManifest)) {
      throw new Error(`找不到管线清单文件: pipelines/${manifestRel}`);
    }
    if (!absSkill.startsWith(PIPELINES_DIR + path.sep) || !fs.existsSync(absSkill)) {
      throw new Error(`找不到管线操作手册: pipelines/${skillRel}`);
    }
  }

  const reg = readRawRegistry();
  const existingIdx = reg.pipelines.findIndex((p) => p.id === id);
  const entry: RawRegistryPipeline = {
    id,
    name: input.name.trim(),
    nameEn: input.englishName?.trim() || id,
    status: desiredStatus === 'active' ? 'ready' : desiredStatus,
    version: '1.0.0',
    manifest: desiredStatus === 'coming_soon' ? null : manifestRel,
    skill: desiredStatus === 'coming_soon' ? null : skillRel,
    schema: desiredStatus === 'coming_soon' ? null : schemaRel,
    accent: input.accentColor || '#d4a853',
    badge: input.badge || input.englishName || id,
    description: input.description.trim(),
    supportedAspects: input.supportedAspects?.length ? input.supportedAspects : ['16:9'],
    demos: existingIdx >= 0 ? reg.pipelines[existingIdx].demos ?? [] : [],
  };

  if (existingIdx >= 0) {
    reg.pipelines[existingIdx] = { ...reg.pipelines[existingIdx], ...entry };
  } else {
    reg.pipelines.push(entry);
  }

  const tmpPath = `${PIPELINE_REGISTRY_PATH}.tmp.${process.pid}`;
  fs.writeFileSync(tmpPath, JSON.stringify(reg, null, 2), 'utf-8');
  fs.renameSync(tmpPath, PIPELINE_REGISTRY_PATH);

  const updated = listPipelines().find((p) => p.id === id);
  if (!updated) {
    throw new Error('管线注册失败');
  }
  return updated;
}

export async function listDemoGroupsAsync(): Promise<DemoPipelineGroup[]> {
  const reg = readRawRegistry();
  const posterJobs: Promise<unknown>[] = [];

  for (const p of reg.pipelines) {
    if (mapStatus(p.status) !== 'active') continue;
    for (const d of p.demos ?? []) {
      const target = resolveDemoAssetPath(d.video16x9) || resolveDemoAssetPath(d.video9x16);
      if (target) {
        posterJobs.push(ensureDemoPoster(d.id, target));
      }
    }
  }
  for (const item of EXTENSIBLE_PREVIEWS) {
    const target = resolveDemoAssetPath(item.local16x9) || resolveDemoAssetPath(item.local9x16);
    if (target) {
      posterJobs.push(ensureDemoPoster(item.id, target));
    }
  }

  if (posterJobs.length > 0) {
    await Promise.allSettled(posterJobs);
  }
  return listDemoGroups();
}

export async function warmDemoPosters(): Promise<void> {
  try {
    await listDemoGroupsAsync();
  } catch {
    // ignore startup warm errors
  }
}
