import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { getModelProfile, getProviderConfig } from '../config/providers.js';
import { loadRawSettings, resolveEffectiveApiKey } from '../config/settings.js';

const execFileAsync = promisify(execFile);

export interface AudioInspectResult {
  text: string;
  model: string;
  durationMs: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

/**
 * Extracts a compact mono 16kHz WAV slice (default <= 22s) so omni audio models
 * respond fast (< 2s) and cleanly without hitting payload size caps.
 */
async function prepareAudioWavBase64(
  filePath: string,
  startSec = 0,
  durationSec = 22
): Promise<{ base64: string; format: 'wav' }> {
  const safeDuration = Math.max(1, Math.min(30, durationSec));
  const safeStart = Math.max(0, startSec);
  const tmpFile = path.join(
    os.tmpdir(),
    `worldscript_audio_${process.pid}_${crypto.randomBytes(4).toString('hex')}.wav`
  );

  try {
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-ss',
        String(safeStart),
        '-i',
        filePath,
        '-t',
        String(safeDuration),
        '-ac',
        '1',
        '-ar',
        '16000',
        '-c:a',
        'pcm_s16le',
        tmpFile,
      ],
      { timeout: 20_000 }
    );
    const buf = fs.readFileSync(tmpFile);
    return { base64: buf.toString('base64'), format: 'wav' };
  } finally {
    try {
      fs.unlinkSync(tmpFile);
    } catch {
      // ignore cleanup error
    }
  }
}

/**
 * Streams an `input_audio` request to the configured audio omni model
 * (default: DashScope `qwen3.5-omni-plus` / `qwen3-omni-flash`).
 * Note: `qwen4-max` rejects `input_audio` with HTTP 400, so audio QA ALWAYS
 * routes through this dedicated helper.
 */
export async function inspectAudioWithOmni(input: {
  filePath: string;
  question: string;
  startSec?: number;
  durationSec?: number;
  signal?: AbortSignal;
}): Promise<AudioInspectResult> {
  const stored = loadRawSettings();
  const dashscopeCfg = getProviderConfig('dashscope');

  // Prefer DashScope when audioModel is a Qwen omni model or when active provider is dashscope
  const audioModel = stored.audioModel?.trim() || 'qwen3.5-omni-plus';
  const useDashscope =
    stored.provider === 'dashscope' ||
    audioModel.toLowerCase().includes('omni') ||
    stored.baseUrl.includes('dashscope.aliyuncs.com');

  const baseUrl = (
    useDashscope ? dashscopeCfg.baseUrl : stored.baseUrl
  ).replace(/\/+$/, '');
  const apiKey = useDashscope
    ? resolveEffectiveApiKey('dashscope', stored) || resolveEffectiveApiKey(stored.provider, stored)
    : resolveEffectiveApiKey(stored.provider, stored);

  if (!apiKey) {
    throw new Error('无法执行音频质检：未配置 DashScope / 音频模型 API Key');
  }

  const startedAt = Date.now();
  const { base64, format } = await prepareAudioWavBase64(
    input.filePath,
    input.startSec ?? 0,
    input.durationSec ?? 22
  );

  const payload = {
    model: audioModel,
    stream: true,
    stream_options: { include_usage: true },
    modalities: ['text'],
    max_tokens: 1024,
    messages: [
      {
        role: 'system',
        content:
          '你是专业影视音频质检与听写工程师。严格客观基于真实听到的声音作答，严禁迎合提问中预设的台词或时间戳！若片段为纯音乐、静音或未出现所问台词，必须如实回答【纯音乐/无人声】或【未听到该台词】，绝不可编造台词。若用户要求核对台词/朗诵内容，请如实转写实际听到的人声并给出大致相对秒数（时间估计仅供参考，精裁以 Demucs 输出的 speechBlocks 能量区间为准），标注首尾是否完整无截字；若用户要求质检，请简洁客观汇报：1) 开头静音延迟；2) 人声是否清亮/有无原片杂乐残留；3) 有无截字/爆音/底噪；4) BGM 与人声平衡度。保持精炼。',
      },
      {
        role: 'user',
        content: [
          {
            type: 'input_audio',
            input_audio: {
              data: `data:;base64,${base64}`,
              format,
            },
          },
          {
            type: 'text',
            text: input.question || '请检查这段音频的清晰度、人声纯净度、开头静音和响度平衡。',
          },
        ],
      },
    ],
  };

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(payload),
    signal: input.signal,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`音频模型 (${audioModel}) 请求失败 HTTP ${res.status}: ${errText.slice(0, 300)}`);
  }

  if (!res.body) {
    throw new Error(`音频模型 (${audioModel}) 未返回响应流`);
  }

  let text = '';
  let inputTokens = 0;
  let outputTokens = 0;
  let buffer = '';

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let newlineIdx: number;
    while ((newlineIdx = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newlineIdx).trim();
      buffer = buffer.slice(newlineIdx + 1);
      if (!line.startsWith('data:')) continue;
      const dataStr = line.slice(5).trim();
      if (!dataStr || dataStr === '[DONE]') continue;
      try {
        const chunk = JSON.parse(dataStr) as {
          choices?: Array<{ delta?: { content?: string } }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number };
        };
        const delta = chunk.choices?.[0]?.delta?.content;
        if (typeof delta === 'string') {
          text += delta;
        }
        if (chunk.usage) {
          inputTokens = chunk.usage.prompt_tokens ?? inputTokens;
          outputTokens = chunk.usage.completion_tokens ?? outputTokens;
        }
      } catch {
        // ignore partial JSON chunk
      }
    }
  }

  const profile = getModelProfile('dashscope', audioModel);
  const costUsd =
    (inputTokens / 1_000_000) * profile.cost.input +
    (outputTokens / 1_000_000) * profile.cost.output;

  return {
    text: text.trim() || '（音频模型返回空文本）',
    model: audioModel,
    durationMs: Date.now() - startedAt,
    inputTokens,
    outputTokens,
    costUsd,
  };
}
