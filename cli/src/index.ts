import { spawn } from 'node:child_process';
import readline from 'node:readline';
import { Command } from 'commander';
import {
  compileAnnotationsPrompt,
  createProject,
  getProjectDetail,
  getSanitizedSettings,
  listDemoGroupsAsync,
  listPipelines,
  listProjects,
  projectExists,
  saveSettings,
  sessionManager,
  startServer,
  testSettingsConnection,
  type AspectRatioOption,
  type GeneratedVideo,
  type ProjectStats,
  type ProviderId,
  type RenderQuality,
  type StudioSseEvent,
  type StudioThinkingLevel,
} from '@worldscript-studio/server';

const C = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
};

function fmtDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0s';
  if (sec < 60) return `${Math.round(sec)}s`;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}m${String(s).padStart(2, '0')}s`;
}

function fmtCost(stats?: Partial<ProjectStats>): string {
  const cny = stats?.totalCostCny ?? 0;
  const usd = stats?.totalCostUsd ?? 0;
  return `¥${cny.toFixed(3)} ($${usd.toFixed(4)})`;
}

async function runInteractiveTurn(opts: {
  projectId: string;
  prompt: string;
  annotationIds?: string[];
  model?: string;
  provider?: ProviderId;
  thinkingLevel?: StudioThinkingLevel;
}): Promise<boolean> {
  const session = sessionManager.getOrCreate(opts.projectId);
  let inThinking = false;
  let thinkingChars = 0;
  let streamedAnyText = false;
  let latestStats: ProjectStats | undefined;
  let hadError = false;
  const readyVideos = new Map<string, GeneratedVideo>();

  const flushNewline = () => {
    if (inThinking) {
      process.stdout.write(`${C.reset}\n`);
      inThinking = false;
    } else if (streamedAnyText) {
      process.stdout.write('\n');
      streamedAnyText = false;
    }
  };

  const unsubscribe = session.subscribe((evt: StudioSseEvent) => {
    const p = evt.payload;
    switch (evt.type) {
      case 'thinking': {
        const delta = String(p.delta ?? '');
        if (!delta) break;
        if (!inThinking) {
          if (streamedAnyText) {
            process.stdout.write('\n');
            streamedAnyText = false;
          }
          process.stdout.write(`${C.dim}💭 [思考] `);
          inThinking = true;
        }
        thinkingChars += delta.length;
        if (thinkingChars <= 420) {
          process.stdout.write(delta.replace(/\n+/g, ' '));
        } else if (thinkingChars - delta.length <= 420) {
          process.stdout.write('…');
        }
        break;
      }

      case 'token': {
        const delta = String(p.delta ?? '');
        if (!delta) break;
        if (inThinking) {
          process.stdout.write(`${C.reset}\n\n`);
          inThinking = false;
        }
        process.stdout.write(delta);
        streamedAnyText = true;
        break;
      }

      case 'tool_start': {
        flushNewline();
        const name = String(p.name ?? 'tool');
        const paramsStr = p.params ? JSON.stringify(p.params).slice(0, 140) : '';
        console.log(`${C.cyan}⚙  [Tool] ${C.bold}${name}${C.reset}${C.dim} ${paramsStr}${C.reset}`);
        break;
      }

      case 'tool_end': {
        const name = String(p.name ?? 'tool');
        const isErr = Boolean(p.error);
        const dur = typeof p.durationMs === 'number' ? `${(p.durationMs / 1000).toFixed(1)}s` : '';
        const summary = String(p.outputSummary ?? '');
        const icon = isErr ? `${C.red}✖` : `${C.green}✔`;
        console.log(`${icon}  [${name}${dur ? ` ${dur}` : ''}]${C.reset} ${summary}`);
        break;
      }

      case 'subagent_start': {
        flushNewline();
        const name = String(p.name ?? 'Subagent');
        const model = String(p.model ?? '');
        const role = String(p.role ?? '');
        console.log(`${C.magenta}🤖 [Subagent Start] ${C.bold}${name}${C.reset}${C.dim} (${role} · ${model})${C.reset}`);
        break;
      }

      case 'subagent_event': {
        const stepType = String(p.stepType ?? '');
        const content = String(p.content ?? '');
        if (stepType === 'tool' && content) {
          console.log(`${C.dim}   ↳ ${content.slice(0, 140)}${C.reset}`);
        }
        break;
      }

      case 'subagent_end': {
        const status = String(p.status ?? 'done');
        const dur = typeof p.durationMs === 'number' ? `${(p.durationMs / 1000).toFixed(1)}s` : '';
        const tokens = typeof p.tokens === 'number' ? `${p.tokens} tok` : '';
        const summary = String(p.summary ?? '').slice(0, 160);
        const color = status === 'error' ? C.red : C.magenta;
        console.log(`${color}🤖 [Subagent ${status}]${C.reset}${C.dim} ${dur} ${tokens}${C.reset} ${summary}`);
        break;
      }

      case 'video_ready': {
        const video = p.video as GeneratedVideo | undefined;
        if (video?.path) {
          readyVideos.set(video.path, video);
          flushNewline();
          console.log(
            `${C.green}${C.bold}🎬 [成片就绪]${C.reset} ${video.name} (${video.aspectRatio} · ${video.variant}) -> ${video.path}`
          );
        }
        break;
      }

      case 'usage': {
        if (p.stats && typeof p.stats === 'object') {
          latestStats = p.stats as ProjectStats;
        }
        break;
      }

      case 'error': {
        flushNewline();
        hadError = true;
        console.error(`${C.red}✖ 错误: ${String(p.error ?? p.message ?? '未知错误')}${C.reset}`);
        break;
      }

      case 'done': {
        flushNewline();
        if (p.stats && typeof p.stats === 'object') {
          latestStats = p.stats as ProjectStats;
        }
        if (p.aborted) {
          console.log(`${C.yellow}⏹  任务已中止${C.reset}`);
        }
        break;
      }
    }
  });

  const onSigInt = () => {
    console.log(`\n${C.yellow}正在中止任务并清理子进程...${C.reset}`);
    session.abort();
  };
  process.once('SIGINT', onSigInt);

  try {
    const { completion } = await session.startTurn({
      message: opts.prompt,
      annotationIds: opts.annotationIds,
      modelOverride: opts.model,
      providerOverride: opts.provider,
      thinkingLevelOverride: opts.thinkingLevel,
    });
    await completion;
  } finally {
    process.off('SIGINT', onSigInt);
    unsubscribe();
  }

  // Print telemetry footer
  if (latestStats) {
    const cacheNote =
      typeof latestStats.cachedTokens === 'number' && latestStats.cachedTokens > 0
        ? ` | cacheHit=${latestStats.cachedTokens}`
        : '';
    console.log(
      `\n${C.dim}─────────────────────────────────────────────────────────────────${C.reset}`
    );
    console.log(
      `${C.bold}📊 Telemetry:${C.reset} tokens=${latestStats.totalTokens} (in=${latestStats.inputTokens}, out=${latestStats.outputTokens}${cacheNote}) | cost=${fmtCost(latestStats)} | elapsed=${fmtDuration(latestStats.elapsedSec)} | project=${opts.projectId}`
    );
  }

  const detail = await getProjectDetail(opts.projectId);
  const videos = readyVideos.size > 0 ? Array.from(readyVideos.values()) : detail?.videos ?? [];
  if (videos.length > 0) {
    console.log(`${C.green}${C.bold}📁 Generated Videos:${C.reset}`);
    for (const v of videos) {
      console.log(`   - [${v.aspectRatio} · ${v.variant}] ${v.path}`);
    }
  }

  return !hadError;
}

const program = new Command();

program
  .name('worldscript')
  .description('WorldScript · 我思（江山如话 · The World, The Word.）— Domestic-model-first AIGC video production studio & CLI')
  .addHelpText(
    'beforeAll',
    `\n${C.bold}<|> WorldScript · 我思${C.reset}  ${C.dim}江山如话 · The Wor${C.reset}${C.red}${C.bold}l${C.reset}${C.dim}d, The Word.${C.reset}\n`
  )
  .version('1.0.0');

// ── worldscript start ─────────────────────────────────────────────────────────
program
  .command('start')
  .description('Start the WorldScript · 我思 HTTP+SSE server (serving API + built Web UI)')
  .option('-p, --port <port>', 'Port number', '3847')
  .option('-H, --host <host>', 'Host interface', '127.0.0.1')
  .option('--open', 'Open Studio URL in default browser', false)
  .action(async (opts: { port: string; host: string; open: boolean }) => {
    const port = Number(opts.port) || 3847;
    const running = await startServer({ port, host: opts.host });

    if (opts.open) {
      const opener = process.platform === 'darwin' ? 'open' : 'xdg-open';
      spawn(opener, [running.url], { detached: true, stdio: 'ignore' }).unref();
    }

    const shutdown = async () => {
      console.log('\nShutting down WorldScript · 我思 server...');
      await running.close();
      process.exit(0);
    };
    process.on('SIGINT', () => void shutdown());
    process.on('SIGTERM', () => void shutdown());
  });

// ── worldscript run ───────────────────────────────────────────────────────────
program
  .command('run <prompt>')
  .description('Create (or attach to) a project and run an agent production turn in terminal')
  .option('--pipeline <id>', 'Pipeline ID (default: configured defaultPipeline)')
  .option('--model <id>', 'Model ID override (e.g. qwen4-max, qwen4-35b-a3b)')
  .option('--provider <id>', 'Provider override (dashscope|moonshot|deepseek|zhipu|minimax|custom)')
  .option('--aspect <ratio>', 'Aspect ratio: 16:9 | 9:16 | both')
  .option('--quality <level>', 'Render quality: draft | production')
  .option('--style <preset>', 'Style preset ID (e.g. song_mudgold, song_qinglv, modern_stage)')
  .option('--title <title>', 'Project title')
  .option('--project <id>', 'Existing project ID to run inside')
  .option('--thinking <level>', 'Thinking level: off | low | medium | high')
  .action(
    async (
      prompt: string,
      opts: {
        pipeline?: string;
        model?: string;
        provider?: ProviderId;
        aspect?: AspectRatioOption;
        quality?: RenderQuality;
        style?: string;
        title?: string;
        project?: string;
        thinking?: StudioThinkingLevel;
      }
    ) => {
      const settings = getSanitizedSettings();
      if (opts.quality && ['draft', 'production'].includes(opts.quality)) {
        saveSettings({ renderQuality: opts.quality });
      }

      let projectId = opts.project?.trim();
      if (projectId) {
        if (!projectExists(projectId)) {
          console.error(`${C.red}项目不存在: ${projectId}${C.reset}`);
          process.exit(1);
        }
      } else {
        const title = opts.title?.trim() || prompt.replace(/\s+/g, ' ').slice(0, 32);
        const created = await createProject({
          title,
          pipelineId: opts.pipeline || settings.defaultPipeline || 'papercraft-remix',
          aspectRatio: opts.aspect || settings.defaultAspectRatio || '16:9',
          stylePreset: opts.style,
        });
        projectId = created.id;
      }

      const activeModel = opts.model || settings.model;
      console.log(
        `${C.bold}<|> WorldScript · 我思 Run${C.reset} | project=${C.cyan}${projectId}${C.reset} | pipeline=${opts.pipeline || settings.defaultPipeline} | model=${C.yellow}${activeModel}${C.reset}\n`
      );

      const ok = await runInteractiveTurn({
        projectId,
        prompt,
        model: opts.model,
        provider: opts.provider,
        thinkingLevel: opts.thinking,
      });

      process.exit(ok ? 0 : 1);
    }
  );

// ── worldscript resume ────────────────────────────────────────────────────────
program
  .command('resume <projectId> [followUp]')
  .description('Resume any saved project session (including Web UI projects) for multi-turn edits')
  .option('--model <id>', 'Model ID override')
  .option('--provider <id>', 'Provider override')
  .option('--thinking <level>', 'Thinking level: off | low | medium | high')
  .option('--annotations', 'Compile and attach all open Video Editor annotations', false)
  .action(
    async (
      projectId: string,
      followUp: string | undefined,
      opts: {
        model?: string;
        provider?: ProviderId;
        thinking?: StudioThinkingLevel;
        annotations?: boolean;
      }
    ) => {
      const detail = await getProjectDetail(projectId);
      if (!detail) {
        console.error(`${C.red}项目不存在: ${projectId}${C.reset}`);
        process.exit(1);
      }

      console.log(
        `${C.bold}<|> WorldScript · 我思 Resuming Project:${C.reset} ${detail.title} (${C.cyan}${detail.id}${C.reset}) | pipeline=${detail.pipelineId} | history=${detail.messages.length} msgs | cost=${fmtCost(detail.stats)}`
      );

      let initialPrompt = followUp?.trim() || '';
      let annotationIds: string[] | undefined;

      if (opts.annotations) {
        const compiled = compileAnnotationsPrompt(projectId, undefined, initialPrompt);
        if (compiled.count > 0) {
          initialPrompt = compiled.prompt;
          annotationIds = compiled.annotationIds;
          console.log(`${C.yellow}📌 已附加 ${compiled.count} 条待处理视频批注${C.reset}\n`);
        }
      }

      if (initialPrompt) {
        const ok = await runInteractiveTurn({
          projectId,
          prompt: initialPrompt,
          annotationIds,
          model: opts.model,
          provider: opts.provider,
          thinkingLevel: opts.thinking,
        });
        process.exit(ok ? 0 : 1);
      }

      // Interactive REPL mode
      console.log(`${C.dim}输入多轮修改指令并回车，输入 /exit 退出。${C.reset}\n`);
      const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
        prompt: `${C.cyan}worldscript (${projectId})> ${C.reset}`,
      });

      rl.prompt();
      for await (const line of rl) {
        const text = line.trim();
        if (!text) {
          rl.prompt();
          continue;
        }
        if (text === '/exit' || text === '/quit' || text === 'exit') {
          break;
        }
        await runInteractiveTurn({
          projectId,
          prompt: text,
          model: opts.model,
          provider: opts.provider,
          thinkingLevel: opts.thinking,
        });
        console.log('');
        rl.prompt();
      }
      rl.close();
    }
  );

// ── worldscript projects ──────────────────────────────────────────────────────
program
  .command('projects')
  .description('List all saved projects with status, cost, and duration')
  .option('--json', 'Output raw JSON', false)
  .action((opts: { json: boolean }) => {
    const projects = listProjects();
    if (opts.json) {
      console.log(JSON.stringify(projects, null, 2));
      return;
    }
    if (projects.length === 0) {
      console.log('暂无保存的项目。运行 `worldscript run "你的创意"` 或启动 Web UI 创建第一个项目。');
      return;
    }
    console.log(`\n${C.bold}Saved Projects (${projects.length}):${C.reset}\n`);
    for (const p of projects) {
      const statusColor =
        p.status === 'done' ? C.green : p.status === 'running' ? C.yellow : p.status === 'error' ? C.red : C.dim;
      console.log(
        `  ${C.cyan}${p.id}${C.reset}  [${statusColor}${p.status.padEnd(7)}${C.reset}]  ${C.bold}${p.title}${C.reset}`
      );
      console.log(
        `     ${C.dim}pipeline=${p.pipelineId} | aspect=${p.aspectRatio} | turns=${p.stats?.turnCount ?? 0} | tokens=${p.stats?.totalTokens ?? 0} | cost=${fmtCost(p.stats)} | elapsed=${fmtDuration(p.stats?.elapsedSec ?? 0)} | updated=${p.updatedAt}${C.reset}`
      );
    }
    console.log('');
  });

// ── worldscript config ────────────────────────────────────────────────────────
program
  .command('config')
  .description('Inspect or update provider, model, base URL, API key, and studio defaults')
  .option('--provider <id>', 'Provider preset: dashscope | moonshot | deepseek | zhipu | minimax | custom')
  .option('--model <id>', 'Primary model ID')
  .option('--subagent-model <id>', 'Subagent model ID (e.g. qwen4-35b-a3b)')
  .option('--vision-model <id>', 'Vision helper model ID')
  .option('--audio-model <id>', 'Audio omni model ID (e.g. qwen3.5-omni-plus)')
  .option('--base-url <url>', 'OpenAI-compatible base URL')
  .option('--api-key <key>', 'API key (stored locally chmod 0600, never printed raw)')
  .option('--thinking <level>', 'Default thinking level: off | low | medium | high')
  .option('--pipeline <id>', 'Default pipeline ID')
  .option('--aspect <ratio>', 'Default aspect ratio: 16:9 | 9:16 | both')
  .option('--quality <level>', 'Default render quality: draft | production')
  .option('--test', 'Test live connectivity against the configured provider/model', false)
  .action(
    async (opts: {
      provider?: ProviderId;
      model?: string;
      subagentModel?: string;
      visionModel?: string;
      audioModel?: string;
      baseUrl?: string;
      apiKey?: string;
      thinking?: StudioThinkingLevel;
      pipeline?: string;
      aspect?: AspectRatioOption;
      quality?: RenderQuality;
      test?: boolean;
    }) => {
      const hasUpdates = Boolean(
        opts.provider ||
          opts.model ||
          opts.subagentModel ||
          opts.visionModel ||
          opts.audioModel ||
          opts.baseUrl ||
          opts.apiKey ||
          opts.thinking ||
          opts.pipeline ||
          opts.aspect ||
          opts.quality
      );

      const settings = hasUpdates
        ? saveSettings({
            provider: opts.provider,
            model: opts.model,
            subagentModel: opts.subagentModel,
            visionModel: opts.visionModel,
            audioModel: opts.audioModel,
            baseUrl: opts.baseUrl,
            apiKey: opts.apiKey,
            thinkingLevel: opts.thinking,
            defaultPipeline: opts.pipeline,
            defaultAspectRatio: opts.aspect,
            renderQuality: opts.quality,
          })
        : getSanitizedSettings();

      console.log(`\n${C.bold}<|> WorldScript · 我思 Configuration${C.reset}`);
      console.log(`  Provider:        ${settings.provider}`);
      console.log(`  Base URL:        ${settings.baseUrl}`);
      console.log(`  API Key:         ${settings.apiKeyConfigured ? `${C.green}${settings.apiKeyMasked}${C.reset}` : `${C.red}NOT CONFIGURED${C.reset}`}`);
      console.log(`  Main Model:      ${settings.model}`);
      console.log(`  Subagent Model:  ${settings.subagentModel}`);
      console.log(`  Vision Model:    ${settings.visionModel}`);
      console.log(`  Audio Model:     ${settings.audioModel}`);
      console.log(`  Thinking Level:  ${settings.thinkingLevel}`);
      console.log(`  Default Pipeline:${settings.defaultPipeline} (${settings.defaultAspectRatio}, ${settings.renderQuality})\n`);

      if (opts.test) {
        console.log('Testing live provider connectivity...');
        const probe = await testSettingsConnection();
        if (probe.ok) {
          console.log(
            `${C.green}✔ Connected!${C.reset} model=${probe.modelReturned} | latency=${probe.latencyMs}ms | nativeVision=${probe.supportsVision}`
          );
        } else {
          console.error(`${C.red}✖ Connection failed:${C.reset} ${probe.error}`);
          process.exit(1);
        }
      }
    }
  );

// ── worldscript pipelines ─────────────────────────────────────────────────────
program
  .command('pipelines')
  .description('List registered video production pipelines')
  .action(() => {
    const list = listPipelines();
    console.log(`\n${C.bold}Registered Pipelines (${list.length}):${C.reset}\n`);
    for (const p of list) {
      const badge = p.status === 'active' ? `${C.green}active${C.reset}` : `${C.yellow}${p.status}${C.reset}`;
      console.log(`  ${C.bold}${p.id}${C.reset} (${p.name} / ${p.englishName}) [${badge}]`);
      console.log(`     ${C.dim}${p.description}${C.reset}`);
    }
    console.log('');
  });

// ── worldscript demos ─────────────────────────────────────────────────────────
program
  .command('demos')
  .description('List showcase demo videos grouped by pipeline')
  .action(async () => {
    const groups = await listDemoGroupsAsync();
    for (const g of groups) {
      console.log(`\n${C.bold}${g.pipelineName} (${g.pipelineEnglishName})${C.reset} [${g.status}]`);
      for (const d of g.demos) {
        console.log(`  - ${C.cyan}${d.id}${C.reset}: ${d.title} (${d.durationSec}s · ${d.style})`);
      }
    }
    console.log('');
  });

await program.parseAsync(process.argv);
