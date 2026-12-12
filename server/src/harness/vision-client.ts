import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { getModelProfile } from '../config/providers.js';
import { loadRawSettings, resolveEffectiveApiKey } from '../config/settings.js';
import { inferMimeType } from '../utils/media-scanner.js';

const execFileAsync = promisify(execFile);

export interface PreparedImage {
  base64: string;
  mimeType: string;
  sizeBytes: number;
}

/**
 * Reads an image file and downscales via macOS `sips` if larger than ~1.8 MB
 * so visual QA stays crisp while keeping token cost minimal.
 */
export async function readAndPrepareImage(filePath: string, maxDim = 1600): Promise<PreparedImage> {
  const stat = fs.statSync(filePath);
  const mimeType = inferMimeType(filePath);

  if (stat.size <= 1_800_000 && (mimeType === 'image/jpeg' || mimeType === 'image/png' || mimeType === 'image/webp')) {
    const buf = fs.readFileSync(filePath);
    return {
      base64: buf.toString('base64'),
      mimeType,
      sizeBytes: buf.length,
    };
  }

  // Try macOS sips for fast zero-dependency resize to JPEG
  const tmpOut = path.join(
    os.tmpdir(),
    `worldscript_img_${process.pid}_${crypto.randomBytes(4).toString('hex')}.jpg`
  );
  try {
    await execFileAsync(
      'sips',
      ['-Z', String(maxDim), '-s', 'format', 'jpeg', '-s', 'formatOptions', '82', filePath, '--out', tmpOut],
      { timeout: 10_000 }
    );
    const buf = fs.readFileSync(tmpOut);
    return {
      base64: buf.toString('base64'),
      mimeType: 'image/jpeg',
      sizeBytes: buf.length,
    };
  } catch {
    // Fallback to raw image if sips unavailable
    const buf = fs.readFileSync(filePath);
    return {
      base64: buf.toString('base64'),
      mimeType: mimeType.startsWith('image/') ? mimeType : 'image/jpeg',
      sizeBytes: buf.length,
    };
  } finally {
    try {
      fs.unlinkSync(tmpOut);
    } catch {
      // ignore
    }
  }
}

/**
 * Fallback helper when active primary model is text-only (e.g. DeepSeek-V4-Pro):
 * delegates image inspection to `settings.visionModel`.
 */
export async function inspectImageWithVisionHelper(input: {
  filePath: string;
  question: string;
  signal?: AbortSignal;
}): Promise<{
  text: string;
  model: string;
  durationMs: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}> {
  const stored = loadRawSettings();
  const visionModel = stored.visionModel?.trim() || stored.model;
  const baseUrl = stored.baseUrl.replace(/\/+$/, '');
  const apiKey = resolveEffectiveApiKey(stored.provider, stored);

  if (!apiKey) {
    throw new Error('未配置 API Key，无法调用视觉辅助模型');
  }

  const startedAt = Date.now();
  const prepared = await readAndPrepareImage(input.filePath);

  const body: Record<string, unknown> = {
    model: visionModel,
    max_tokens: 2048,
    stream: false,
    messages: [
      {
        role: 'system',
        content:
          '你是影视后期视觉审片员。请精确描述画面中的台标/水印/角标位置（如有坐标网格请给出精确像素坐标 x,y,w,h）、底部字幕位置、主体构图、裁边与文字排版问题。保持简洁准确。',
      },
      {
        role: 'user',
        content: [
          {
            type: 'image_url',
            image_url: {
              url: `data:${prepared.mimeType};base64,${prepared.base64}`,
            },
          },
          {
            type: 'text',
            text: input.question || '请审片这张画面，重点排查台标水印、重复字幕、文字裁边、穿模与构图问题。',
          },
        ],
      },
    ],
  };

  if (stored.provider === 'dashscope' || baseUrl.includes('dashscope.aliyuncs.com')) {
    body.enable_thinking = false;
  }

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
    signal: input.signal,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`视觉辅助模型 (${visionModel}) 请求失败 HTTP ${res.status}: ${errText.slice(0, 300)}`);
  }

  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };

  const text = json.choices?.[0]?.message?.content?.trim() || '（视觉模型返回空结果）';
  const inputTokens = json.usage?.prompt_tokens ?? 0;
  const outputTokens = json.usage?.completion_tokens ?? 0;
  const profile = getModelProfile(stored.provider, visionModel);
  const costUsd =
    (inputTokens / 1_000_000) * profile.cost.input +
    (outputTokens / 1_000_000) * profile.cost.output;

  return {
    text,
    model: visionModel,
    durationMs: Date.now() - startedAt,
    inputTokens,
    outputTokens,
    costUsd,
  };
}
