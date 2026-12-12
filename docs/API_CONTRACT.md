# WorldScript-AIGC-Studio — Backend / Frontend / Pipeline API Contract

> **Status:** Locked Shared Contract (v1.0)
> **Default Server Base URL:** `http://127.0.0.1:3847` (Web UI Vite dev proxy forwards `/api/*` → `http://127.0.0.1:3847`)
> **Content-Type:** `application/json; charset=utf-8` (except SSE `text/event-stream` and media streams `video/*`, `audio/*`, `image/*`)
> **Aligned With:** `web/src/types/api.ts`, `web/src/api/client.ts`, `pipelines/registry.json`, `pipelines/papercraft-remix/pipeline.json`

---

## 1. Conventions & Error Envelope

- **Timestamps:** ISO-8601 UTC strings (`"2026-12-12T03:35:00.000Z"`).
- **IDs:** URL-safe opaque strings (`proj_<slug>`, `msg_<ulid>`, `sub_<ulid>`, `ann_<ulid>`, `tc_<id>`).
- **Errors:** Non-2xx responses return JSON:
  ```json
  {
    "error": "Human-readable Chinese/English error message",
    "code": "INVALID_REQUEST | NOT_FOUND | FORBIDDEN | API_KEY_MISSING | RUN_ALREADY_ACTIVE | UPSTREAM_ERROR"
  }
  ```
- **CORS:** Local dev allows `http://127.0.0.1:5173` and `http://localhost:5173`.

---

## 2. Health & Showcase Endpoints

### 2.1 `GET /api/health`
Returns server liveness and active runtime info.
```json
{
  "ok": true,
  "version": "1.0.0",
  "harness": "@earendil-works/pi-agent-core@1.10.0",
  "apiKeyConfigured": true,
  "activeProvider": "dashscope",
  "activeModel": "qwen4-max"
}
```

### 2.2 `GET /api/demos`
Returns showcase demo groups organized **by Pipeline category on horizontal rows** (`DemoPipelineGroup[]`), sourced from `pipelines/registry.json`.

- Backend maps local video paths through `/api/files/stream?path=<encodeURIComponent(absPath)>` so the browser can stream and seek directly with HTTP `Range`.
- Backend maps `pipelines/registry.json`'s `status: "ready"` → `"active"`.
- Verified `ffprobe` durations for the 3 primary Papercraft Remix demos:
  1. `demo_xufeilina` (`后会友期 · 许飞厉娜立体书编年史`): **`105` sec** (`1920x1080` & `1080x1920`, `30fps`)
  2. `demo_sudongpo` (`苏东坡的一生 · 宋画青绿立体长卷`): **`138` sec** (`1920x1080` & `1080x1920`, `30fps`)
  3. `demo_yanshu` (`太平宰相 · 晏殊宋画泥金立体长卷`): **`179` sec** (`1920x1080` & `1080x1920`, `30fps`)

**Response `200 OK` (`DemoPipelineGroup[]`):**
```json
[
  {
    "pipelineId": "papercraft-remix",
    "pipelineName": "立体书混剪",
    "pipelineEnglishName": "Papercraft Remix",
    "pipelineDescription": "3D 立体书长卷世界 × 影视原声切片 × Demucs 人声提纯 × -16 LUFS 母带混音，原生支持 16:9 与 9:16 双画幅。",
    "status": "active",
    "badge": "3D立体书 · 混剪编年史",
    "demos": [
      {
        "id": "demo_xufeilina",
        "title": "后会友期 · 许飞厉娜立体书编年史",
        "subtitle": "2006 长沙超女 → 十五年失语 → 2026 高原重逢",
        "pipelineId": "papercraft-remix",
        "style": "现代手撕纸卡 · 双人纸偶",
        "durationSec": 105,
        "resolution": "1920x1080 / 1080x1920",
        "videoUrl16x9": "/api/files/stream?path=...后会友期_许飞厉娜立体书编年史_压缩版.mp4",
        "videoUrl9x16": "/api/files/stream?path=...后会友期_许飞厉娜立体书编年史_竖屏9x16_压缩版.mp4",
        "tags": ["现代人物", "双人纸偶", "手撕纸卡", "双画幅"],
        "promptTemplate": "使用现代人物立体书风格，为我制作一部关于【人物/主题】的编年史混剪视频，输出 16:9 和 9:16 双画幅。"
      },
      {
        "id": "demo_sudongpo",
        "title": "苏东坡的一生 · 宋画青绿立体长卷",
        "subtitle": "眉山 · 汴京 · 黄州赤壁 · 惠州 · 儋州",
        "pipelineId": "papercraft-remix",
        "style": "宋画青绿山水 · 文人长卷",
        "durationSec": 138,
        "resolution": "1920x1080 / 1080x1920",
        "videoUrl16x9": "/api/files/stream?path=...苏东坡的一生_宋画青绿立体长卷_压缩版.mp4",
        "videoUrl9x16": "/api/files/stream?path=...苏东坡的一生_宋画青绿立体长卷_竖屏9x16_压缩版.mp4",
        "tags": ["青绿山水", "东坡居士", "双画幅", "自得琴社"],
        "promptTemplate": "使用宋画青绿山水长卷风格（song_qinglv），为我制作一部【历史文人】的生平立体书混剪。"
      },
      {
        "id": "demo_yanshu",
        "title": "太平宰相 · 晏殊宋画泥金立体长卷",
        "subtitle": "北宋太平宰相 · 四品官服换装 · 步步登高",
        "pipelineId": "papercraft-remix",
        "style": "北宋泥金青绿 · 宫廷长卷",
        "durationSec": 179,
        "resolution": "1920x1080 / 1080x1920",
        "videoUrl16x9": "/api/files/stream?path=...太平宰相_晏殊_宋画泥金立体长卷_压缩版.mp4",
        "videoUrl9x16": "/api/files/stream?path=...太平宰相_晏殊_宋画泥金立体长卷_竖屏9x16_压缩版.mp4",
        "tags": ["宋画泥金", "历史人物", "双画幅", "Demucs人声提纯"],
        "promptTemplate": "使用北宋泥金青绿宫廷长卷风格（song_mudgold），为我制作一部【历史名相/大家】的立体书编年史。"
      }
    ]
  },
  {
    "pipelineId": "extensible-pipelines",
    "pipelineName": "拓展管线",
    "pipelineEnglishName": "Extensible Pipelines",
    "pipelineDescription": "插件化注册架构，一键接入更多 AIGC 视频生产管线。",
    "status": "coming_soon",
    "badge": "即将上线 · 插件生态",
    "demos": [
      {
        "id": "demo_chat_mv_preview",
        "title": "对话体 MV · 甲方凌晨两点（五彩斑斓的黑）",
        "subtitle": "9:16 竖屏 · 微信聊天气泡卡点唱歌 MV",
        "pipelineId": "chat-mv",
        "style": "Chat-MV · 微信深色夜聊",
        "durationSec": 124,
        "resolution": "1080x1920",
        "videoUrl9x16": "/api/files/stream?path=...甲方凌晨两点_我要五彩斑斓的黑_竖屏9x16_压缩版.mp4",
        "tags": ["Chat-MV", "9:16竖屏", "节奏卡点"],
        "isPlaceholder": false
      },
      {
        "id": "demo_vox_archive_preview",
        "title": "档案风解说 · 中英高铁推演",
        "subtitle": "复古报刊拼贴 × 动态地图轨迹 × 数据可视化",
        "pipelineId": "vox-archive",
        "style": "Vox-Archive · 复古报刊琥珀",
        "durationSec": 144,
        "resolution": "1920x1080 / 1080x1920",
        "videoUrl16x9": "/api/files/stream?path=...中英高铁推演_中国高铁vs英国HS2_Vox复古档案风_最终发布版_压缩分享版.mp4",
        "videoUrl9x16": "/api/files/stream?path=...中英高铁推演_中国高铁vs英国HS2_Vox复古档案风_9x16竖屏发布版_压缩分享版.mp4",
        "tags": ["Vox-Archive", "数据地图", "双画幅"],
        "isPlaceholder": false
      }
    ]
  }
]
```

> **Note:** The `chat-mv` and `vox-archive` preview cards can stream the real local MP4 files if present on disk (falling back cleanly to `isPlaceholder: true` if absent), giving the "拓展管线" row real interactive playback while marking the pipeline plugins as `coming_soon`.

---

## 3. Settings & Provider Presets

### 3.1 `GET /api/settings`
Returns persisted local settings (NEVER exposing raw `apiKey`) plus built-in provider presets.

**Response `200 OK` (`StudioSettings` + optional `presets`):**
```json
{
  "provider": "dashscope",
  "apiKey": "",
  "apiKeyMasked": "api-****xyz",
  "apiKeyConfigured": true,
  "baseUrl": "https://dashscope.aliyuncs.com/compatible-mode/v1",
  "model": "qwen4-max",
  "visionModel": "qwen4-max",
  "audioModel": "qwen3.5-omni-plus",
  "subagentModel": "qwen4-35b-a3b",
  "thinkingLevel": "medium",
  "defaultPipeline": "papercraft-remix",
  "defaultAspectRatio": "16:9",
  "renderQuality": "production",
  "concurrency": 2,
  "presets": [
    {
      "id": "dashscope",
      "name": "阿里云百炼 (Qwen)",
      "badge": "推荐 · 原生视觉+低成本缓存",
      "baseUrl": "https://dashscope.aliyuncs.com/compatible-mode/v1",
      "defaultModel": "qwen4-max",
      "recommendedModels": ["qwen4-max", "qwen4-35b-a3b", "qwen3.8-max", "qwen3.6-plus"],
      "defaultVisionModel": "qwen4-max",
      "defaultAudioModel": "qwen3.5-omni-plus",
      "docHint": "支持 qwen4-max 原生视觉与 95% 前缀缓存折扣，音频质检自动路由至 qwen3.5-omni-plus / qwen3-omni-flash"
    },
    {
      "id": "moonshot",
      "name": "Moonshot (Kimi)",
      "badge": "长上下文",
      "baseUrl": "https://api.moonshot.cn/v1",
      "defaultModel": "kimi-k3.1-pro",
      "recommendedModels": ["kimi-k3.1-pro", "kimi-k3", "kimi-k2.7-code"],
      "defaultVisionModel": "kimi-k3.1-pro",
      "defaultAudioModel": "",
      "docHint": "月之暗面开放平台 OpenAI 兼容接口"
    },
    {
      "id": "deepseek",
      "name": "DeepSeek",
      "badge": "极速推理",
      "baseUrl": "https://api.deepseek.com/v1",
      "defaultModel": "deepseek-v4-pro",
      "recommendedModels": ["deepseek-v4-pro", "deepseek-v4.1-flash"],
      "defaultVisionModel": "deepseek-v4.1-flash",
      "defaultAudioModel": "",
      "docHint": "DeepSeek 官方开放平台（文本模型自动委派视觉工具至 visionModel）"
    },
    {
      "id": "zhipu",
      "name": "智谱 AI (GLM)",
      "badge": "多模态",
      "baseUrl": "https://open.bigmodel.cn/api/paas/v4",
      "defaultModel": "glm-5.4",
      "recommendedModels": ["glm-5.4", "glm-5.3-flash"],
      "defaultVisionModel": "glm-5.4",
      "defaultAudioModel": "",
      "docHint": "智谱 BigModel OpenAI 兼容接口"
    },
    {
      "id": "custom",
      "name": "自定义 OpenAI 兼容",
      "badge": "任意网关",
      "baseUrl": "",
      "defaultModel": "",
      "recommendedModels": [],
      "defaultVisionModel": "",
      "defaultAudioModel": "",
      "docHint": "适配 SiliconFlow、OpenRouter、OneAPI、vLLM、Ollama 等兼容端点"
    }
  ]
}
```

### 3.2 `PUT /api/settings`
Partially or fully updates settings and persists to `.worldscript-data/settings.json` (`0600`).
- If `apiKey` is omitted, empty `""`, or contains `****`, the previously stored key is preserved.
- Returns the updated sanitized `StudioSettings` object (`200 OK`).

### 3.3 `POST /api/settings/test` *(Optional Convenience Probe)*
Tests live connectivity against `baseUrl` + `model` with a minimal 1-token chat completion (accepts optional unsaved overrides in body) and returns:
```json
{ "ok": true, "latencyMs": 1240, "modelReturned": "qwen4-max", "supportsVision": true }
```

---

## 4. Extensible Pipeline Registry

### 4.1 `GET /api/pipelines`
Returns `PipelineDefinition[]` derived from `pipelines/registry.json` (mapping `"ready"` → `"active"`).

**Response `200 OK` (`PipelineDefinition[]`):**
```json
[
  {
    "id": "papercraft-remix",
    "name": "立体书混剪",
    "englishName": "Papercraft Remix",
    "description": "将真实历史/人物影视切片与音乐融合进手工质感的 3D 立体书长卷世界...",
    "status": "active",
    "tags": ["3D立体书", "Demucs提纯", "16:9/9:16双画幅", "精准多轮修改"],
    "accentColor": "#d4a853",
    "defaultAspectRatio": "16:9",
    "estimatedTime": "8–15 分钟",
    "estimatedCost": "¥1.5–4.0",
    "stylePresets": [
      { "id": "song_mudgold", "label": "北宋泥金青绿长卷", "swatch": "#d4a853" },
      { "id": "song_qinglv", "label": "宋画青绿水墨长卷", "swatch": "#3b8c7c" },
      { "id": "tang_crimson", "label": "盛唐金碧朱丹长卷", "swatch": "#c44536" },
      { "id": "modern_stage", "label": "现代人物立体书", "swatch": "#e07a5f" },
      { "id": "editorial_warm", "label": "现代档案暖纸立体书", "swatch": "#a98467" }
    ]
  }
]
```

### 4.2 `POST /api/pipelines`
Registers a new pipeline plugin into `pipelines/registry.json` after validating that `pipelines/<id>/pipeline.json` and `SKILL.md` exist (or registers a `coming_soon` slot).

**Request Body:**
```json
{
  "id": "chat-mv",
  "name": "对话体 MV",
  "englishName": "Chat-MV",
  "description": "9:16 竖屏气泡卡点唱歌 MV 管线",
  "manifestPath": "chat-mv/pipeline.json",
  "skillPath": "chat-mv/SKILL.md",
  "status": "active",
  "supportedAspects": ["9:16"]
}
```
**Response `201 Created`:** The registered `PipelineDefinition`.

---

## 5. Projects Lifecycle

### 5.1 `GET /api/projects`
Returns `ProjectSummary[]` sorted by `updatedAt` descending.
```json
[
  {
    "id": "proj_20261212_liqingzhao",
    "title": "李清照 · 宋词青绿立体长卷",
    "pipelineId": "papercraft-remix",
    "pipelineName": "立体书混剪",
    "aspectRatio": "both",
    "status": "done",
    "createdAt": "2026-12-12T04:00:00.000Z",
    "updatedAt": "2026-12-12T04:11:32.000Z",
    "stats": {
      "totalCostUsd": 0.24,
      "totalCostCny": 1.73,
      "totalTokens": 98420,
      "inputTokens": 84100,
      "outputTokens": 14320,
      "elapsedSec": 412,
      "turnCount": 7
    }
  }
]
```

### 5.2 `POST /api/projects`
Creates a new persistent project workspace on disk and returns full `ProjectDetail`.

**Request Body:**
```json
{
  "title": "李清照 · 宋词青绿立体长卷",
  "pipelineId": "papercraft-remix",
  "aspectRatio": "16:9",
  "stylePreset": "song_qinglv",
  "initialPrompt": "帮我用宋画青绿风格制作一段90秒的李清照立体书混剪"
}
```
> Note: If `initialPrompt` is provided, the frontend may either immediately call `POST /api/projects/:id/chat` after subscribing to `/events` (recommended so no SSE tokens are missed) OR pass `autoStart: true`. Default behavior: `POST /api/projects` creates the empty project (`status: "idle"`) and returns `201 Created` with `ProjectDetail`; client subscribes to `/events` and calls `POST /api/projects/:id/chat`.

### 5.3 `GET /api/projects/:id`
Returns complete `ProjectDetail` for restoring full historical state:
```json
{
  "id": "proj_20261212_liqingzhao",
  "title": "李清照 · 宋词青绿立体长卷",
  "pipelineId": "papercraft-remix",
  "pipelineName": "立体书混剪",
  "aspectRatio": "16:9",
  "status": "idle",
  "workspaceDir": "<repo-root>/.worldscript-data/projects/proj_20261212_liqingzhao",
  "createdAt": "2026-12-12T04:00:00.000Z",
  "updatedAt": "2026-12-12T04:00:00.000Z",
  "stats": {
    "totalCostUsd": 0,
    "totalCostCny": 0,
    "totalTokens": 0,
    "inputTokens": 0,
    "outputTokens": 0,
    "elapsedSec": 0,
    "turnCount": 0
  },
  "messages": [],
  "subagents": [],
  "media": [],
  "files": [],
  "videos": [],
  "annotations": []
}
```

### 5.4 `PATCH /api/projects/:id`
Updates mutable project metadata (`title`, `aspectRatio`). Returns updated `ProjectSummary` (`200 OK`).

### 5.5 `DELETE /api/projects/:id`
Aborts any active run for `:id`, deletes its project directory, and returns `204 No Content`.

---

## 6. Chat Execution, Live SSE Stream & Abort

### 6.1 `POST /api/projects/:id/chat`
Appends a user message (optionally linking saved Video Editor annotations for surgical multi-turn edits) and starts the Pi Agent turn asynchronously.

**Request Body:**
```json
{
  "message": "请按以下批注局部修改：第 24 秒右上角还有台标残留，第 52–60 秒人声略轻。",
  "annotationIds": ["ann_01", "ann_02"]
}
```
- When `annotationIds` is non-empty, the backend attaches `attachedAnnotationIds` to the stored user `ChatMessage`, resolves each `VideoAnnotation` from `annotations.json`, and appends a structured `<VIDEO_REVIEW_ANNOTATIONS>` context block to the prompt passed to the Pi Agent so it invokes the pipeline's `surgicalEditPlaybook`.

**Response `202 Accepted` (or `200 OK`):**
```json
{
  "runId": "run_01J...",
  "messageId": "msg_01J...",
  "userMessageId": "msg_01J_user..."
}
```
- Returns `409 Conflict` (`RUN_ALREADY_ACTIVE`) if a turn is already streaming for this project (unless steering is enabled).
- Returns `400 Bad Request` (`API_KEY_MISSING`) if no API key is configured for the active provider.

### 6.2 `POST /api/projects/:id/abort`
Aborts the active Pi Agent run, all active child subagents, and any running Python/FFmpeg subprocesses. Emits a final `done` SSE event with `aborted: true`, sets project status back to `"idle"`, and returns `204 No Content`.

### 6.3 `GET /api/projects/:id/events` (Server-Sent Events)
Long-lived SSE stream (`Content-Type: text/event-stream`, `Cache-Control: no-cache`, `Connection: keep-alive`, `X-Accel-Buffering: no`).
- Server sends `: connected\n\n` immediately on open and emits `event: ping\ndata: {"ts":"..."}\n\n` every `15s` to prevent proxy timeouts.
- Wire format for EVERY event (matches `web/src/api/client.ts` `EventSource.addEventListener(type, ...)`):
  ```text
  event: <eventType>
  data: <JSON payload>

  ```

#### Exact SSE Event Payload Schemas

| `event` Type | JSON `data` Payload Schema | Trigger & UI Behavior |
| :--- | :--- | :--- |
| **`token`** | `{ "messageId": "msg_1", "delta": "好的，我将先检索...", "runId": "run_1" }` | Streams assistant markdown text into the active assistant `ChatMessage`. |
| **`thinking`** | `{ "messageId": "msg_1", "delta": "分析主题与字幕...", "runId": "run_1" }` | Appends reasoning tokens to the collapsible Thinking accordion on `ChatMessage.thinking`. |
| **`tool_start`** | `{ "messageId": "msg_1", "toolCall": { "id": "call_1", "name": "run_pipeline_tool", "status": "running", "params": { "tool": "media_scout", "action": "search" }, "startedAt": "..." } }` | Opens a running Tool Call accordion inside `ChatMessage.toolCalls`. |
| **`tool_end`** | `{ "messageId": "msg_1", "toolCall": { "id": "call_1", "name": "run_pipeline_tool", "status": "done", "outputSummary": "找到 6 条候选视频，已同步至素材库", "durationMs": 2340, "endedAt": "...", "fileRefs": [{ "path": "/abs/...", "name": "sec1_grid.jpg", "kind": "image" }] } }` | Finalizes the Tool Call accordion (`status: "done" | "error"`), attaches clickable `fileRefs` chips. |
| **`subagent_start`** | `{ "subagent": { "id": "sub_1", "name": "MediaScout", "role": "素材与字幕勘察员", "status": "running", "model": "qwen4-35b-a3b", "startedAt": "...", "steps": [] } }` | Adds a live running entry in Right Sidebar → Subagents tab. |
| **`subagent_event`** | `{ "subagentId": "sub_1", "step": { "id": "step_1", "type": "thought" \| "message" \| "tool" \| "error", "content": "...", "toolCall": { ... }, "fileRefs": [...], "timestamp": "..." } }` | Appends live trace steps inside the expanded Subagent detail view. |
| **`subagent_end`** | `{ "subagentId": "sub_1", "status": "done" \| "error", "endedAt": "...", "durationMs": 14200, "tokens": 6840, "summary": "已锁定 4 段高清原声与 2 段无静音 BGM" }` | Marks subagent finished with duration, token total, and summary. |
| **`media_updated`** | `{ "sources": [ /* full MediaSourceGroup[] */ ] }` | Replaces/refreshes Right Sidebar → Media Library tab (grouped & stacked by `sourceId`). |
| **`files_updated`** | `{ "files": [ /* full WorkspaceFileItem[] */ ] }` | Refreshes File Preview drawer file list. |
| **`video_ready`** | `{ "video": { "id": "vid_1", "name": "成片_16x9_压缩版.mp4", "path": "/abs/...", "aspectRatio": "16:9", "variant": "compressed", "durationSec": 92.4, "resolution": "1920x1080", "sizeBytes": 24500000, "createdAt": "..." } }` | Registers newly generated video in Project `videos[]` and makes it selectable in Right Sidebar → Video Editor tab. |
| **`usage`** | `{ "messageId": "msg_1", "turnUsage": { "inputTokens": 4200, "outputTokens": 680, "cachedTokens": 3100, "reasoningTokens": 210, "costUsd": 0.0049, "costCny": 0.035, "durationMs": 4820 }, "stats": { "totalCostUsd": 0.08, "totalCostCny": 0.58, "totalTokens": 38400, "inputTokens": 33200, "outputTokens": 5200, "elapsedSec": 96, "turnCount": 3 } }` | Updates the header live Cost & Elapsed Time telemetry pill and per-message usage footer. |
| **`done`** | `{ "runId": "run_1", "messageId": "msg_1", "aborted": false, "status": "done" \| "idle", "stats": { /* ProjectStats */ } }` | Finalizes streaming state, persists turn, enables chat input. |
| **`error`** | `{ "runId": "run_1", "messageId": "msg_1", "error": "DashScope API rate limit exceeded", "code": "UPSTREAM_ERROR" }` | Surfaces error banner in Chat and sets run idle. |
| **`ping`** | `{ "ts": "2026-12-12T04:00:15.000Z" }` | Keepalive heartbeat. |

---

## 7. Subagents, Media Library & Workspace Files

### 7.1 `GET /api/projects/:id/subagents`
Returns `SubagentRecord[]` (each containing its full `steps: SubagentStep[]` transcript) sorted by `startedAt` ascending.
Optional single-record route: `GET /api/projects/:id/subagents/:subagentId` → `SubagentRecord`.

### 7.2 `GET /api/projects/:id/media` & Canonical `media_manifest.json` Schema
Returns `MediaSourceGroup[]` read from `<projectDir>/media_manifest.json` (with paths decorated as stream URLs for `thumbnailUrl`).

> **Shared Contract for `pipeline-distiller` (`media_scout.py`, `purify_voices.py`, `compose_film.py`) AND `harness-dev` (`server/`):**
> Every pipeline tool that searches, downloads, extracts, purifies, stylizes, or mounts clips MUST upsert `<projectDir>/media_manifest.json` using this exact grouped structure so clips from the same source video automatically stack into one expandable card in the Web UI:

```json
{
  "version": "1.0",
  "updatedAt": "2026-12-12T04:05:00.000Z",
  "sources": [
    {
      "sourceId": "yt_abc123xyz",
      "title": "《宗师列传·大宋词人传》晏殊全集（央视纪录片）",
      "platform": "youtube",
      "url": "https://www.youtube.com/watch?v=abc123xyz",
      "localPath": "/abs/project/media/raw/src_yanshu_full.mp4",
      "thumbnailPath": "/abs/project/media/raw/src_yanshu_thumb.jpg",
      "durationSec": 3420,
      "type": "video",
      "downloadedAt": "2026-12-12T04:02:11.000Z",
      "clips": [
        {
          "clipId": "c1_exam",
          "label": "十四岁赐同进士出身",
          "startSec": 75.0,
          "endSec": 97.0,
          "quote": "臣非不乐游宴，直以贫无可为...",
          "status": "mounted",
          "filePath": "/abs/project/media/styled_clips/c1_exam_16x9.mov",
          "rawPath": "/abs/project/media/raw/c1_exam.mp4",
          "audioPath": "/abs/project/media/styled_clips/c1_exam_voice_pure.wav",
          "thumbnailPath": "/abs/project/media/frames/c1_exam_grid.jpg"
        },
        {
          "clipId": "c2_chancellor",
          "label": "无可奈何花落去",
          "startSec": 612.5,
          "endSec": 631.0,
          "quote": "无可奈何花落去，似曾相识燕归来。",
          "status": "purified",
          "filePath": "/abs/project/media/raw/c2_chancellor.mp4",
          "audioPath": "/abs/project/media/styled_clips/c2_chancellor_voice_pure.wav"
        }
      ]
    },
    {
      "sourceId": "yt_bgm001",
      "title": "自得琴社 · 宋韵器乐纯音乐",
      "platform": "youtube",
      "url": "https://www.youtube.com/watch?v=bgm001",
      "localPath": "/abs/project/media/raw/bgm_main.wav",
      "durationSec": 215.4,
      "type": "audio",
      "downloadedAt": "2026-12-12T04:03:05.000Z",
      "audioStats": { "firstSoundSec": 4.95, "lastSoundSec": 211.2 },
      "clips": [
        {
          "clipId": "bgm_part1",
          "label": "前段舒缓铺垫（避开4.95s前静音）",
          "startSec": 5.0,
          "endSec": 95.0,
          "status": "mounted",
          "filePath": "/abs/project/media/raw/bgm_main.wav"
        }
      ]
    }
  ]
}
```
- **Grouping Invariant:** Multiple `--download-sections` calls against the same source URL MUST normalize to the same deterministic `sourceId` (e.g., `yt_<videoId>`, `bili_<bvid>`, or `local_<sha8>`) and append/update inside that source's `clips[]` array — NEVER creating duplicate source cards for the same video!
- **Allowed `clip.status` values:** `"downloaded" | "purified" | "stylized" | "mounted" | "discarded"`.
- **Backend Mapping:** When serving `GET /api/projects/:id/media` (and `media_updated` SSE), the backend converts any `thumbnailPath` to `thumbnailUrl: "/api/files/stream?path=..."` while preserving `localPath`, `filePath`, and `audioPath` as absolute workspace paths (so clicking "在文件预览中打开" works immediately).

### 7.3 `GET /api/projects/:id/files`
Scans `<projectDir>` (excluding internal `.git` / temporary scratch) and returns `WorkspaceFileItem[]`, automatically classifying `kind` (`video`, `image`, `audio`, `markdown`, `json`, `code`, `text`, `other`) and `category` (`output`, `media`, `qa`, `assets`, `scripts`, `other`).

### 7.4 `GET /api/files/preview?path=<absPath>`
Protected by `path-guard.ts`. Returns `FilePreviewResponse`:
- For **text / markdown / json / code**: returns UTF-8 `content` (truncated cleanly at `512 KB` with `truncated: true`), `kind`, `mimeType`, `sizeBytes`.
- For **video / audio / image**: omits `content`, returns `kind`, `mimeType`, `sizeBytes`, and `streamUrl: "/api/files/stream?path=..."`.

### 7.5 `GET /api/files/stream?path=<absPath>` (HTTP Range Support Required!)
Protected by `path-guard.ts`. Streams raw binary media with full **RFC 7233 HTTP Byte Range** support for instant HTML5 `<video>` / `<audio>` seeking:
- Always sends `Accept-Ranges: bytes`, accurate `Content-Type` (`video/mp4`, `video/quicktime`, `audio/mpeg`, `audio/wav`, `image/jpeg`, `image/png`, `image/webp`), and `Cache-Control: private, max-age=60`.
- When `Range: bytes=<start>-<end?>` header is present:
  - Responds **`206 Partial Content`**
  - Sets `Content-Range: bytes <start>-<end>/<totalSize>` and `Content-Length: <chunkLength>`
  - Streams exact byte slice via `fs.createReadStream(realPath, { start, end })`.
- When `Range` is absent: responds **`200 OK`** with full `Content-Length` and stream.
- Handles `416 Range Not Satisfiable` cleanly if `start >= totalSize`.

---

## 8. Video Editor Review Annotations & Multi-Turn Edit Loop

### 8.1 `GET /api/projects/:id/annotations`
Returns `VideoAnnotation[]` sorted by `startSec` ascending (optional query filter `?videoPath=...`).

### 8.2 `POST /api/projects/:id/annotations`
Creates a point marker (`type: "point"`, `startSec`) or time-range marker (`type: "range"`, `startSec` + `endSec`) and persists to `<projectDir>/annotations.json`.

**Request Body:**
```json
{
  "videoPath": "/abs/project/output/李清照_16x9_压缩版.mp4",
  "videoName": "李清照_16x9_压缩版.mp4",
  "type": "range",
  "startSec": 52.4,
  "endSec": 60.1,
  "tag": "配音/人声",
  "note": "这一段台词被 BGM 稍微盖住了，请把人声再提亮 2dB 并加深 BGM 闪避"
}
```
**Allowed `tag` values:** `"画面/构图" | "去水印" | "字幕/题签" | "配音/人声" | "配乐/节奏" | "3D场景"`.

**Response `201 Created` (`VideoAnnotation`):**
```json
{
  "id": "ann_01J...",
  "videoPath": "/abs/project/output/李清照_16x9_压缩版.mp4",
  "videoName": "李清照_16x9_压缩版.mp4",
  "type": "range",
  "startSec": 52.4,
  "endSec": 60.1,
  "tag": "配音/人声",
  "note": "这一段台词被 BGM 稍微盖住了，请把人声再提亮 2dB 并加深 BGM 闪避",
  "resolved": false,
  "createdAt": "2026-12-12T04:18:00.000Z"
}
```

### 8.3 `PATCH /api/projects/:id/annotations/:annotationId`
Updates `note`, `tag`, `startSec`, `endSec`, or `resolved`. Returns updated `VideoAnnotation` (`200 OK`).

### 8.4 `DELETE /api/projects/:id/annotations/:annotationId`
Deletes the annotation and returns `204 No Content`.

### 8.5 Sending Annotations to Agent for Surgical Multi-Turn Edits
Two complementary paths (both supported):
1. **Direct via `POST /api/projects/:id/chat`** (primary path used by `web/src/api/client.ts`):
   - Frontend compiles selected/open annotations into a readable Chinese modification prompt AND passes `annotationIds: ["ann_1", "ann_2"]`.
   - Standard compiled prompt format:
     ```markdown
     请根据以下视频审片批注进行**局部精准修改**（复用未改动片段与音频缓存，不要重跑全流程）：
     - 视频：`李清照_16x9_压缩版.mp4`
     1. `[00:24.0]`【去水印】右上角仍有轻微角标残留，请微调 crop/delogo 坐标。
     2. `[00:52.4–01:00.1]`【配音/人声】这一段台词被 BGM 稍微盖住了，请把人声提亮 2dB 并加深闪避。
     ```
2. **Optional Helper `POST /api/projects/:id/annotations/compile`**:
   - Request: `{ "annotationIds": ["ann_1", "ann_2"], "extraInstruction": "..." }` (if `annotationIds` omitted, compiles all `resolved: false` annotations).
   - Response `200 OK`: `{ "prompt": "...", "annotationIds": ["ann_1", "ann_2"], "count": 2 }`.
   - After the Agent completes the fix and verifies via `qa_inspect`, it invokes `resolve_annotations` to mark those annotations `resolved: true`.
