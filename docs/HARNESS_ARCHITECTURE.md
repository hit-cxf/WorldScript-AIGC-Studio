# WorldScript-AIGC-Studio — Agent Harness Selection & System Architecture

> **Status:** Locked Architecture Specification (v1.0)
> **Verified On:** macOS (Apple Silicon), Node `v25.9.0`, npm `11.12.1`, Python `3.13.12`, live Alibaba DashScope API (`https://dashscope.aliyuncs.com/compatible-mode/v1`)
> **Selected Harness Core:** **`@earendil-works/pi-agent-core@^1.10.0`** + **`@earendil-works/pi-ai@^1.10.0`** (TypeScript / ESM, successor to the deprecated `@mariozechner/pi-*@0.73.1` packages)

---

## 1. Executive Summary

WorldScript-AIGC-Studio is a **domestic-model-first, ultra-low-cost, fast-turnaround, extensible AIGC video production platform** providing both a local Web Studio UI (`web/`) and a first-class CLI (`worldscript`).

To turn 1-hour closed-model video sessions into **5–15 minute, sub-¥5 RMB runs** with **30-second surgical multi-turn edits**, the architecture combines two pillars:

1. **Lean, Multi-Provider Agent Harness (`server/` + `cli/`)** built directly on **`@earendil-works/pi-agent-core@1.10.0`** + **`@earendil-works/pi-ai@1.10.0`**:
   - First-class OpenAI-compatible multi-provider support with battle-tested Chinese provider compatibility layers (`dashscope`/Qwen, `moonshot`/Kimi, `deepseek`, `zhipu`/GLM, `minimax`, Custom OpenAI-compatible).
   - Native typed streaming event bus (`thinking_delta`, `text_delta`, `tool_execution_start/update/end`, `usage`, `abort`) feeding both SSE (Web UI) and ANSI terminal output (CLI).
   - Isolated child `Agent` subagent spawning (`MediaScout`, `VisualQA`, `AudioQA`) with full transcript persistence and zero parent-context pollution.
   - Automatic prefix prompt caching, image auto-resizing, and context pruning (`transformContext`) to keep token budgets flat across long multi-turn editing sessions.
2. **Declarative, Deterministic Pipeline Plugins (`pipelines/`)** (starting with `papercraft-remix`, extensible to `chat-mv`, `vox-archive`, etc.):
   - Eliminates 1,500+ lines of fragile LLM-generated Three.js/FFmpeg code by driving rendering, Demucs vocal isolation, mount generation, and 2-pass `-16 LUFS` mastering from a single declarative `blueprint.json`.
   - Every pipeline tool emits structured JSON on stdout and keeps `<projectDir>/media_manifest.json` synchronized for the Web UI's stacked Media Library.

---

## 2. Live Alibaba DashScope API Verification

All probes below were executed live against `https://dashscope.aliyuncs.com/compatible-mode/v1` using a valid DashScope API key (stored locally via `.env` or `.worldscript-data/settings.json`; **never hardcoded or committed**).

### 2.1 Accessible Model Catalog (`GET /models`)

`GET /models` returned **HTTP 200 (0.44s)** with **197 accessible models**, including both Alibaba Qwen models and DashScope-hosted third-party domestic models:

| Role in WorldScript Studio | Verified Model ID | Native Vision | Native Audio | Context Window | Approx. Cost (USD / 1M tok) | Live Probe Result |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| **Primary Orchestrator (Default)** | **`qwen4-max`** | Yes | No | `1,000,000` | Input `$1.50` / Output `$4.50` / Cache Read `$0.075` | **PASS** — TTFT `1.24–1.29s`, parallel tools + vision in tool results + prefix cache verified |
| **Fast/Cheap Subagent (Scout / VisualQA)** | **`qwen4-35b-a3b`** | Yes | No | `1,000,000` | Input `$0.06` / Output `$0.36` / Cache Read `$0.003` | **PASS** — Vision responded in `0.87s` (25× cheaper than `qwen4-max`) |
| **Audio QA Helper (Default)** | **`qwen3.5-omni-plus`** | Yes | **Yes** | `128,000` | Low omni tier | **PASS** — `input_audio` WAV verified in `1.36s` (concise, no overthinking) |
| **Ultra-Fast Audio QA Fallback** | **`qwen3-omni-flash`** / **`qwen3.8-omni-flash`** | Yes | **Yes** | `128K` / `1M` | Input `$0.15` / Output `$0.47` | **PASS** — `input_audio` WAV verified in `0.55s` / `2.48s` |
| **Alternative General Models (on DashScope)** | `qwen3.8-max`, `qwen3.6-plus`, `qwen3.5-plus`, `qwen-max`, `qwen3-vl-plus` | Yes (except `qwen-max`) | No | `128K–1M` | Varies | **PASS** — all responded HTTP 200 |
| **Cross-Vendor Domestic Models (also on DashScope)** | `deepseek-v4-pro`, `deepseek-v4.1-flash`, `kimi-k3.1-pro`, `glm-5.4`, `MiniMax/MiniMax-M4` | Mixed | No | `200K–1M` | Varies | Listed in `/models` |

> **Exact Model ID Warning:** `qwen4-max-latest`, `qwen4-plus`, `qwen4`, `qwen3-max`, `qwen3-coder-plus`, `qwen-vl-max`, and `qwen-omni-turbo` all returned **HTTP 404 (`model_not_found`)** on this DashScope endpoint. Always use the exact verified IDs: `qwen4-max`, `qwen4-35b-a3b`, `qwen3.5-omni-plus`, `qwen3.8-omni-flash`, `qwen3-omni-flash`, `qwen3.6-plus`, `qwen3-vl-plus`.

### 2.2 `qwen4-max` Empirical Capability & Quirk Matrix

| Capability | Live Verification Result | Required Harness Handling |
| :--- | :--- | :--- |
| **Default Reasoning (`enable_thinking`)** | **Enabled by default.** Streams reasoning tokens in `delta.reasoning_content` and final answer in `delta.content`; reports `usage.completion_tokens_details.reasoning_tokens`. | Stream `thinking_delta` to UI accordion (`thinking` SSE event); expose `thinkingLevel` (`off` / `low` / `medium` / `high`). |
| **Quirk #1: `max_tokens` Includes Reasoning Tokens** | Setting `max_tokens: 16` caused `reasoning_tokens: 15` to consume the entire budget, returning `content: ""`! | Always set `max_tokens >= 16384` (up to `32768`) per turn AND cap thinking via `thinking_budget` (e.g., `low: 512`, `medium: 2048`, `high: 6144`) or `reasoning_effort`. |
| **Disabling / Bounding Thinking** | `enable_thinking: false` verified (`reasoning_tokens: 0`, latency dropped `4.37s → 2.54s`, completion tokens `272 → 47`). `thinking_budget: 256` and `reasoning_effort: "low"` also verified HTTP 200. | Use `thinkingLevel: "off"` or `"low"` for mechanical steps (`media_scout`, quick status summaries) and `"medium"/"high"` for creative `blueprint.json` authoring. |
| **Quirk #2: `developer` Role Rejected (HTTP 400)** | Sending `role: "developer"` failed with `400 invalid_parameter_error: developer is not one of ['system', 'assistant', 'user', 'tool', 'function']`. | **MUST set `compat.supportsDeveloperRole = false`** on DashScope (and all domestic OpenAI-compatible presets). |
| **Streaming + Usage Telemetry** | `stream: true` + `stream_options: { include_usage: true }` returned exact `prompt_tokens`, `completion_tokens`, `reasoning_tokens`, `image_tokens`, and `cached_tokens` in the final chunk. | Set `compat.supportsUsageInStreaming = true` and accumulate live token + USD/CNY cost per turn. |
| **Parallel & Strict Tool Calling** | Issued **2 parallel tool calls** (`media_scout` with nested `crop_box` object + `read_file`) in `3.27s` (`ttft: 1.29s`), valid JSON arguments, `finish_reason: "tool_calls"`, `strict: true` accepted. | Enable `toolExecution: "parallel"` in `Agent` for independent read/scout/QA calls; use `executionMode: "sequential"` on stateful/GPU-bound tools (`purify_voices`, `render_3d`). |
| **Multi-Turn Tool History & Prompt Caching** | Multi-turn follow-up succeeded cleanly without replaying `reasoning_content` AND automatically hit **DashScope Prefix Cache** (`cached_tokens: 256 / 566` on turn 2 — **95% input discount**!). | Keep system prompt + tool declarations + `SKILL.md` strictly static at the prefix of the conversation; append dynamic project state only in user/tool messages. |
| **Native Vision (User & Tool Messages!)** | **Native vision verified in BOTH `role: "user"` (`1.57s`) AND `role: "tool"` (`2.45s`)!** Live E2E test via `pi-agent-core` on a real 1280×720 CCTV frame completed a 2-turn tool+vision loop in **`6.41s` (`$0.0068 / ¥0.05`)**, accurately identifying top-left `CCTV-1 综合`, top-right `CCTV.com 央视网`, bottom Chinese subtitle, and vertical name caption. | `inspect_image` returns `{ type: "image", data, mimeType }` directly inside `AgentToolResult.content` when `model.input.includes("image")`; auto-fallback to `settings.visionModel` helper call when active model is text-only (e.g., `deepseek-v4-pro`). |
| **Audio Input (`input_audio`)** | `qwen4-max` returned **HTTP 400** (`incorrect modal audio`). **`qwen3.5-omni-plus`** (`1.36s`), **`qwen3-omni-flash`** (`0.55s`), and **`qwen3.8-omni-flash`** (`2.48s`) all passed with `input_audio` (`data:;base64,...`, `format: "wav"`, `modalities: ["text"]`, `stream: true`). | Route all `inspect_audio` tool calls and `AudioQA` subagent tasks directly to `settings.audioModel` (default `qwen3.5-omni-plus`) using streaming `input_audio` payloads. |

---

## 3. Open-Source Agent Harness Evaluation & Winner

We audited seven leading open-source agent frameworks/harnesses for live installability on this machine (Node `v25.9.0` / Python `3.13.12`) and scored them against our six engineering criteria:

| Candidate | Verified Version (Registry) | Runtime | (a) Domestic Multi-Provider | (b) Streaming Event Bus (CLI + Web) | (c) Subagents & Transcripts | (d) Skill / Plugin Extensibility | (e) Token / Context Overhead | (f) Local Server + CLI Embedding | Verdict |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **`@earendil-works/pi-agent-core` + `@earendil-works/pi-ai`** *(successor to `@mariozechner/pi-*@0.73.1`)* | **`1.10.0`** (npm) | Node / TS | **10/10** — Built-in `qwen-token-plan-cn`, `deepseek`, `moonshotai-cn`, `zai-coding-cn`, `minimax-cn`, plus granular `OpenAICompletionsCompat` (`thinkingFormat`, `supportsDeveloperRole`, `thinkingTokenBudgetField`, `zaiToolStream`, `requiresReasoningContentOnAssistantMessages`) & auto image resizing | **10/10** — First-class `Agent.subscribe()` emitting `thinking_delta`, `text_delta`, `tool_execution_start/update/end`, `usage`, `abort` | **9.5/10** — Lightweight `new Agent(...)` child instances share `Models` registry, stream events to parent bus, and serialize clean transcripts | **10/10** — Dynamic `tools`, `systemPrompt`, `beforeToolCall`, `afterToolCall`, `transformContext` hooks | **10/10** — Zero hidden system bloat; explicit `transformContext` pruning & prefix-cache preservation | **10/10** — Embeds directly in one Node/TS process serving both HTTP+SSE (`server/`) and `worldscript` CLI | **SELECTED WINNER** |
| **OpenCode (`opencode-ai`)** | `1.19.6` (npm) | Go/TS binary | 8/10 | 7/10 (coupled to own TUI/RPC) | 7/10 | 7/10 | 7/10 (coding-centric prompts) | 5/10 (monolithic binary; awkward to embed custom media/annotation REST API) | Reject — heavy fork burden |
| **OpenAI Agents SDK (`@openai/agents` / `openai-agents`)** | `0.23.2` (npm) / `0.27.0` (PyPI) | TS / Py | 6/10 (Responses API biased; weak Qwen/GLM/DeepSeek thinking compat) | 8/10 | 9/10 (handoffs) | 8/10 | 8/10 | 8/10 | Reject — domestic compat gaps |
| **Vercel AI SDK (`ai` + `@ai-sdk/openai-compatible`)** | `7.1.5` / `3.0.105` (npm) | Node / TS | 7.5/10 (lacks per-provider domestic compat catalog like `thinking_budget` / `zaiToolStream`) | 8/10 (LLM stream only; no stateful agent loop/steering/abortable tool progress) | 6/10 (DIY loop) | 7/10 | 9/10 | 9/10 | Runner-up — requires building agent loop from scratch |
| **Claude Agent SDK (`@anthropic-ai/claude-agent-sdk`)** | `0.3.346` (npm) / `0.2.193` (PyPI) | TS / Py | 2/10 (locked to Anthropic Messages / Claude Code runtime) | 8/10 | 9/10 | 9/10 | 7/10 | 6/10 | Reject — closed-model lock-in |
| **PydanticAI (`pydantic-ai`)** | `2.81.0` (PyPI) | Python | 7/10 | 7.5/10 | 8/10 | 8/10 | 8/10 | 7/10 (splits TS frontend & Python backend tooling) | Reject — lacks Pi's domestic compat matrix & TS unification |
| **LangGraph (`@langchain/langgraph` / `langgraph`)** | `1.8.0` (npm) / `1.3.3` (PyPI) | TS / Py | 6/10 | 7/10 | 7/10 | 6/10 | 6/10 (graph state boilerplate) | 6/10 | Reject — over-engineered for interactive studio |

### Why `@earendil-works/pi-agent-core@1.10.0` + `@earendil-works/pi-ai@1.10.0` Wins Decisively

1. **Important Package Migration Discovery:** Installing `@mariozechner/pi-ai@0.73.1` emits npm deprecation warnings directing users to **`@earendil-works/pi-ai@1.10.0`** and **`@earendil-works/pi-agent-core@1.10.0`**. Version `1.10.0` brings `createModels()` / `createProvider()`, built-in 2026 domestic model catalogs (`qwen4-max`, `deepseek-v4-pro`, `kimi-k3.1-pro`, `glm-5.4`, `MiniMax-M4`), `OpenAICompletionsCompat` with `thinkingFormat: "qwen" | "deepseek" | "zai" | "openai"`, `thinkingTokenBudgetField: "thinking_budget"`, automatic image resizing (`inputLimits.images.resize`), `beforeToolCall`/`afterToolCall`, `toolExecution: "parallel"`, and `AgentToolUpdateCallback` (`onUpdate`) for live tool progress!
2. **Empirically Verified Live:** We ran a live end-to-end multimodal tool-calling smoke test using `@earendil-works/pi-agent-core@1.10.0` + `@earendil-works/pi-ai@1.10.0` against live DashScope `qwen4-max` with zero errors (`6.41s`, `$0.0068`, accurate visual QA inspection of a real documentary frame).
3. **Zero Language Split Between Harness, Server, CLI, and Web UI:** The entire control plane (`server/`, `cli/`, `web/`) is clean TypeScript sharing exact contract types, while heavy media/ML compute (`yt-dlp`, Playwright/Three.js, PyTorch/MPS Demucs, FFmpeg) stays cleanly isolated in pipeline Python scripts (`pipelines/*/tools/*.py`) invoked as deterministic subprocesses.

---

## 4. Target System Architecture

```mermaid
flowchart TB
    subgraph Clients["Clients (Dual Interface)"]
        WebUI["Web Studio UI (web/)\nReact 19 + Vite + Tailwind\n5173 (dev) / 3847 (prod)"]
        CLI["WorldScript CLI (cli/)\nworldscript start | run | resume | config"]
    end

    subgraph Server["WorldScript Harness Server (server/ — Node 25 + TS — 127.0.0.1:3847)"]
        API["HTTP REST + SSE Router\n(/api/demos, /settings, /pipelines,\n/projects, /chat, /events, /files, /annotations)"]
        SessionMgr["Project Session Manager\n(Active Agent Map, SSE Broadcaster,\nAbortController, JSON/JSONL Store)"]
        CoreAgent["Pi Main Agent\n(@earendil-works/pi-agent-core Agent)\n+ transformContext + Prefix Cache"]
        SubMgr["Subagent Runner\n(MediaScout / VisualQA / AudioQA)\nIsolated Child Agent + Transcripts"]
        ToolReg["Core Studio Tools\n(run_pipeline_tool, inspect_image,\ninspect_audio, spawn_subagent,\nread/write/edit_file, run_shell)"]
        PiAI["@earendil-works/pi-ai Models Registry\n(DashScope / Moonshot / DeepSeek / Zhipu / Custom)"]
    end

    subgraph Pipelines["Extensible Pipeline Plugins (pipelines/)"]
        Reg["pipelines/registry.json"]
        PR["papercraft-remix/\nSKILL.md + pipeline.json +\nblueprint.schema.json + world/ + tools/"]
        Future["Future Plugins\n(chat-mv/, vox-archive/, ...)"]
    end

    subgraph Compute["Local Media & ML Runtime (macOS)"]
        YTDLP["yt-dlp (search / subs / --download-sections)"]
        Chrome["Headless Chrome WebGL (Playwright)\nDeclarative 3D Papercraft Engine"]
        Demucs["Meta Demucs (htdemucs on Apple Silicon MPS)"]
        FFmpeg["FFmpeg / FFprobe (2-pass -16 LUFS, bt709)"]
    end

    subgraph Providers["Domestic & OpenAI-Compatible LLM APIs"]
        DS["Alibaba DashScope\nqwen4-max / qwen4-35b-a3b / qwen3.5-omni-plus"]
        Others["Moonshot Kimi / DeepSeek / Zhipu GLM / Custom"]
    end

    WebUI <-->|"REST + SSE + Range Stream"| API
    CLI <-->|"Direct Runtime or Local API"| SessionMgr
    API --> SessionMgr
    SessionMgr --> CoreAgent
    CoreAgent --> ToolReg
    ToolReg --> SubMgr
    CoreAgent --> PiAI
    SubMgr --> PiAI
    PiAI <--> DS
    PiAI <--> Others
    ToolReg --> Reg
    ToolReg --> PR
    PR --> YTDLP & Chrome & Demucs & FFmpeg
```

### 4.1 Directory Layout

```text
WorldScript-AIGC-Studio/
├── package.json                  # Workspace root scripts (dev, build, start, worldscript)
├── .gitignore                    # MUST ignore .env, .env.local, .worldscript-data/, projects/, node_modules/
├── .env.example                  # Template with placeholder keys ONLY (never real secrets)
├── docs/
│   ├── HARNESS_ARCHITECTURE.md   # This document
│   └── API_CONTRACT.md           # Canonical HTTP REST + SSE + Media Manifest contract
├── server/                       # Owned by harness-dev
│   ├── package.json              # Depends on @earendil-works/pi-ai@^1.10.0, @earendil-works/pi-agent-core@^1.10.0, hono (or express), tsx
│   ├── tsconfig.json
│   └── src/
│       ├── index.ts              # Server bootstrap on 127.0.0.1:3847 + static web/dist serving
│       ├── config/
│       │   ├── providers.ts      # Domestic provider presets + pi-ai compat & cost tables
│       │   └── settings.ts       # Local settings store (.worldscript-data/settings.json + .env fallback)
│       ├── harness/
│       │   ├── model-factory.ts  # Builds pi-ai MutableModels + dynamic Model<openai-completions>
│       │   ├── audio-client.ts   # Dedicated streaming input_audio caller (qwen3.5-omni-plus / qwen3-omni-flash)
│       │   ├── context-prune.ts  # transformContext hook: strips stale base64 images & truncates old tool logs
│       │   ├── prompt-builder.ts # Stable system prompt prefix (Studio Core + active pipeline SKILL.md)
│       │   ├── subagent.ts       # Child Agent spawner, SSE forwarder, transcript persister
│       │   ├── session.ts        # ProjectSession: owns Pi Agent, SSE subscriber set, stats accumulator, abort()
│       │   └── tools/            # run_pipeline_tool, inspect_image, inspect_audio, spawn_subagent, fs, shell, annotations
│       ├── pipelines/
│       │   └── registry.ts       # Loads pipelines/registry.json + pipeline.json + SKILL.md; supports POST register
│       ├── store/
│       │   └── project-store.ts  # File-backed persistence (project.json, messages.jsonl, agent_transcript.json, annotations.json)
│       ├── routes/               # demos, settings, pipelines, projects, chat/events/abort, subagents, media, files, annotations
│       └── utils/
│           ├── path-guard.ts     # Strict realpath allowlist & dotfile blocker for /api/files/*
│           └── file-watcher.ts   # Syncs media_manifest.json & detects new output MP4s for video_ready SSE
├── cli/                          # Thin CLI sharing @worldscript-studio/server
│   ├── bin/worldscript.mjs       # Executable entrypoint
│   └── src/index.ts              # CLI commands: worldscript start | run | resume | projects | config | pipelines | demos
├── pipelines/                    # Owned by pipeline-distiller
│   ├── registry.json
│   └── papercraft-remix/
└── web/                          # Owned by frontend
```

---

## 5. Multi-Provider Domestic Compatibility Matrix (`server/src/config/providers.ts`)

Every preset builds a `Model<"openai-completions">` registered with `@earendil-works/pi-ai`'s `createProvider({ ..., api: openAICompletionsApi() })`. All presets enforce `supportsDeveloperRole: false` and `supportsUsageInStreaming: true`.

| Preset ID | Display Name | Default `baseUrl` | Default Main Model | Vision Helper | Audio Helper | Verified `pi-ai` `compat` Flags |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`dashscope`** | 阿里云百炼 (Qwen) | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen4-max` | `qwen4-max` (or `qwen4-35b-a3b`) | `qwen3.5-omni-plus` (or `qwen3-omni-flash`) | `supportsDeveloperRole: false`, `supportsStore: false`, `thinkingFormat: "qwen"`, `supportsThinkingTokenBudget: true`, `thinkingTokenBudgetField: "thinking_budget"`, `supportsReasoningEffort: true`, `supportsStrictMode: true`, `maxTokensField: "max_tokens"` |
| **`moonshot`** | Moonshot (Kimi) | `https://api.moonshot.cn/v1` | `kimi-k3.1-pro` | `kimi-k3.1-pro` | *(optional / DashScope)* | `supportsDeveloperRole: false`, `supportsStore: false`, `thinkingFormat: "openai"`, `supportsReasoningEffort: true`, `requiresReasoningContentOnAssistantMessages: true`, `supportsStrictMode: false`, `maxTokensField: "max_tokens"` |
| **`deepseek`** | DeepSeek | `https://api.deepseek.com/v1` | `deepseek-v4-pro` | `deepseek-v4.1-flash` | *(optional)* | `supportsDeveloperRole: false`, `supportsStore: false`, `thinkingFormat: "deepseek"`, `requiresReasoningContentOnAssistantMessages: true`, `supportsStrictMode: true`, `maxTokensField: "max_tokens"` |
| **`zhipu`** | 智谱 AI (GLM) | `https://open.bigmodel.cn/api/paas/v4` | `glm-5.4` | `glm-5.4` | *(optional)* | `supportsDeveloperRole: false`, `supportsStore: false`, `thinkingFormat: "zai"`, `supportsReasoningEffort: true`, `zaiToolStream: true`, `supportsStrictMode: true`, `maxTokensField: "max_tokens"` |
| **`custom`** | 自定义 OpenAI 兼容 | *(user input)* | *(user input)* | *(user input)* | *(optional)* | `supportsDeveloperRole: false`, `supportsStore: false`, `supportsUsageInStreaming: true`, `maxTokensField: "max_tokens"` |

### Reference `pi-ai` v1.10.0 Wiring Pattern (Empirically Tested)

```ts
import { Agent } from "@earendil-works/pi-agent-core";
import { createModels, createProvider } from "@earendil-works/pi-ai";
import { openAICompletionsApi } from "@earendil-works/pi-ai/api/openai-completions.lazy";

const models = createModels();
models.setProvider(createProvider({
  id: preset.id,
  name: preset.name,
  baseUrl: settings.baseUrl,
  auth: {
    apiKey: {
      type: "apiKey",
      label: `${preset.name} API Key`,
      resolve: () => (resolvedKey ? { type: "apiKey", key: resolvedKey, source: "settings" } : undefined),
    },
  },
  models: [activeModel],
  api: openAICompletionsApi(),
}));

const agent = new Agent({
  initialState: {
    systemPrompt,
    model: activeModel,
    thinkingLevel: "medium",
    tools,
  },
  streamFn: (model, context, options) => models.streamSimple(model, context, options),
  getApiKey: () => resolvedKey,
  thinkingBudgets: { minimal: 256, low: 512, medium: 2048, high: 6144 },
  toolExecution: "parallel",
  transformContext: pruneStaleMediaAndLogs,
});
```

> **Note for `harness-dev`:** `@earendil-works/pi-ai`'s `package.json` exposes strict `exports`: use `@earendil-works/pi-ai` (root), `@earendil-works/pi-ai/api/openai-completions.lazy` (for `openAICompletionsApi`), `@earendil-works/pi-ai/providers/*`, and `@earendil-works/pi-ai/compat`. Always set `inputLimits: { images: { resize: { maxWidth: 1600, maxHeight: 1600, maxBytes: 3_500_000, jpegQuality: 82 } } }` on vision models so QA stills never blow up token counts.

---

## 6. Core Toolset & Subagent Architecture

### 6.1 Compact Tool Surface (10 Tools Max — Preserves Prefix Cache & Reasoning Accuracy)

Domestic models execute far more reliably with **8–10 crisp, well-typed tools** than with 40 noisy tools. Every tool's `AgentToolResult.details` carries `fileRefs?: FileChipRef[]` so the server automatically attaches clickable File Chips to chat tool-call cards.

| Tool Name | Execution Mode | Purpose & UI Integration |
| :--- | :---: | :--- |
| **`run_pipeline_tool`** | `sequential` (for GPU/render) / `parallel` (for scout/grid) | Invokes a registered tool from the active pipeline's `pipeline.json` (e.g., `media_scout`, `purify_voices`, `make_assets`, `render_3d`, `synth_foley`, `compose_film`, `qa_inspect`) with the exact configured Python venv (`playwrightPython` or `demucsPython`). Streams progress via `onUpdate`, parses final-line JSON, and automatically triggers `media_updated` / `files_updated` / `video_ready` SSE events! |
| **`inspect_image`** | `parallel` | Reads a local PNG/JPEG/WebP image inside the project workspace. If `activeModel.input.includes("image")` (true for `qwen4-max`), returns `ImageContent` directly in `AgentToolResult.content` so the agent sees the frame natively; otherwise delegates to `settings.visionModel` and returns a concise visual report. |
| **`inspect_audio`** | `parallel` | Reads a local WAV/MP3 (e.g., `media/qa/audition_*.mp3` or Demucs voice track), downsamples/encodes to base64 WAV/MP3 (≤ 20s slice), calls `settings.audioModel` (`qwen3.5-omni-plus` / `qwen3-omni-flash`) with `input_audio` + `stream: true`, and returns structured QA notes (leading silence, voice clarity, BGM bleed, clipping). |
| **`spawn_subagent`** | `parallel` | Spawns a bounded child `Agent` with a role preset (`MediaScout`, `ScriptDirector`, `VisualQA`, `AudioQA`, or custom), optional cheaper/faster model override (defaulting to `qwen4-35b-a3b` for `MediaScout`/`VisualQA`, `qwen4-max` for `ScriptDirector`), and a scoped tool list. Streams `subagent_start`, `subagent_event`, `subagent_end` to SSE and saves the full transcript under `subagents/<id>.json`. Returns ONLY a compact JSON/Markdown summary to the parent agent. |
| **`read_file`** | `parallel` | Reads workspace text/JSON/MD files with line limits to prevent context bloat. |
| **`write_file`** | `sequential` | Writes/overwrites workspace files (e.g., `blueprint.json`), validating JSON syntax if `.json`. Emits `files_updated`. |
| **`edit_file`** | `sequential` | Targeted string replacement for surgical edits to `blueprint.json` without rewriting the whole file. |
| **`list_files`** | `parallel` | Lists workspace directory tree with sizes and kinds. |
| **`run_shell`** | `sequential` | Workspace-scoped shell escape hatch (e.g., `ffprobe` spot-checks) with timeout (default 120s), `AbortSignal` kill, and stdout/stderr head+tail truncation (max 8 KB returned to LLM). |
| **`resolve_annotations`** | `parallel` | Reads open Video Editor annotations or marks specified `annotationIds` as `resolved: true` once surgical fixes are verified. |

### 6.2 Subagent Lifecycle & Isolation Pattern

```text
Parent Agent (qwen4-max)
  ├── spawn_subagent(role="MediaScout", model="qwen4-35b-a3b", tools=[run_pipeline_tool(media_scout), inspect_image])
  │     ├── emits SSE: subagent_start  { subagentId, name, role, model }
  │     ├── emits SSE: subagent_event  { subagentId, step: { id, type: "tool"|"thought"|"message", ... } }
  │     ├── persists full trace -> projects/<id>/subagents/<subagentId>.json
  │     └── emits SSE: subagent_end    { subagentId, status, durationMs, tokens, summary }
  │
  └── receives concise 400-token structured summary (exact URLs, subtitle timestamps, crop boxes!)
```

- **Cost/Speed Win:** `MediaScout` and `VisualQA` subagents running on `qwen4-35b-a3b` cost **$0.06 / 1M input** (25× cheaper than `qwen4-max`) and respond in `<1s`, while keeping 30+ raw search results and high-res grid frames completely out of the orchestrator's context window!
- **Abort Propagation:** Calling `POST /api/projects/:id/abort` triggers the parent `AbortController`, which aborts both the main `Agent`, any active child `Agent` subagents, and any spawned Python/FFmpeg subprocesses (`SIGTERM` → `SIGKILL` after 3s).

### 6.3 Token & Cost Optimization Pipeline

1. **Static Prefix Caching:** System prompt (`Studio Core` + `pipelines/<id>/SKILL.md` + compact schema summary) + tool definitions remain byte-identical across turns → triggers DashScope automatic prefix caching (**95% cost reduction**, `$0.075/1M` cached input).
2. **`transformContext` Media Pruning:** Before every LLM call, `transformContext` walks `messages` and replaces `ImageContent` blocks older than the last 2 turns with `{ type: "text", text: "[Earlier inspected image omitted to save tokens: <path>]" }`. Raw visual facts already captured in assistant prose remain intact; base64 blobs never snowball.
3. **Dual Currency Cost Telemetry:** `pi-ai` computes `usage.cost.total` (USD); the session tracks `inputTokens`, `outputTokens`, `cachedTokens`, `reasoningTokens`, `totalCostUsd`, and `totalCostCny` (default FX `7.2`, configurable) and emits `usage` SSE events after every turn (including subagent token rollups!).
4. **Fast Surgical Multi-Turn Edits:** When a user attaches Video Editor annotations (`annotationIds`), the server resolves those timestamps/notes into a structured `<VIDEO_REVIEW_ANNOTATIONS>` block referencing `pipeline.json`'s `surgicalEditPlaybook` (e.g., `--only <cid>`, `--reuse-clips`, `--reuse-audio`), enabling 20–45 second targeted fixes instead of full 10-minute re-renders.

---

## 7. Persistence, Security & Secrets Hygiene

### 7.1 Zero-Native-Dependency File Persistence

Node `v25.9.0` frequently breaks native C++ addons like `better-sqlite3`. Using atomic JSON + append-only JSONL files requires **zero native builds**, starts in `<50ms`, and lets users inspect or version any project folder directly:

```text
<repo-root>/.worldscript-data/         # Or override via WORLDSCRIPT_DATA_DIR (gitignored)
├── settings.json                      # chmod 0600 — provider, apiKey (never exposed unmasked via API), baseUrl, models, defaults
└── projects/
    └── <projectId>/                   # e.g. proj_20261212_a1b2c3
        ├── project.json               # ProjectSummary + stats + workspaceDir
        ├── messages.jsonl             # Append-only ChatMessage records (UI history)
        ├── agent_transcript.json      # Serializable pi-agent-core AgentMessage[] (resumable LLM state)
        ├── annotations.json           # VideoAnnotation[]
        ├── media_manifest.json        # Synchronized by pipeline tools (grouped by sourceId -> clips[])
        ├── subagents/
        │   └── <subagentId>.json      # Full SubagentRecord + steps[]
        ├── blueprint.json             # Active pipeline declarative blueprint
        ├── media/                     # raw/, frames/, assets/, styled_clips/, audio/, qa/
        └── output/                    # Final 16:9 & 9:16 Master + Compressed MP4s
```

### 7.2 Secrets & Path Security Rules

1. **API Keys:**
   - Resolved in precedence order: `settings.json` (saved via Web UI Settings or `worldscript config`) → process `.env` (`DASHSCOPE_API_KEY`, `MOONSHOT_API_KEY`, `DEEPSEEK_API_KEY`, `ZHIPU_API_KEY`, `OPENAI_API_KEY`).
   - `.gitignore` at repo root MUST exclude `.env`, `.env.*` (except `.env.example`), `.worldscript-data/`, `projects/`, `node_modules/`, and `web/dist/`.
   - `GET /api/settings` **NEVER** returns the raw key; it returns `apiKey: ""`, `apiKeyMasked: "api-****xyz"`, and `apiKeyConfigured: true`.
   - `PUT /api/settings` treats an empty string `""` or masked value (`****`) as "keep existing stored key".
2. **File Streaming & Preview Path Guard (`server/src/utils/path-guard.ts`):**
   - Resolves `fs.realpathSync(requestedPath)` and permits read access **ONLY** if the resolved path resides strictly inside:
     1. `<studioProjectsRoot>` (user project workspaces), OR
     2. Registered demo directories read from `pipelines/registry.json` (read-only allowlist of the existing demo folders), OR
     3. `<repoRoot>/pipelines/` (read-only schema/skill previews).
   - Explicitly denies dotfiles/secrets (`.env`, `settings.json`, `.git`), symlinks escaping allowlisted roots, and non-existent paths (`403 Forbidden` / `404 Not Found`).
3. **Bind Address:** Defaults to `127.0.0.1:3847` (loopback-only) unless explicitly overridden via `WORLDSCRIPT_HOST`.

---

## 8. Dual Interface: CLI (`worldscript`) & Web UI

Both interfaces run on the **exact same `server/src/harness/` core**:

| Command | Behavior |
| :--- | :--- |
| `worldscript start [--port 3847] [--open]` | Starts the local HTTP+SSE server serving `/api/*` and built `web/dist/` (opens browser if `--open`). |
| `worldscript run "<prompt>" [--pipeline papercraft-remix] [--aspect 16:9\|9:16\|both] [--quality draft\|production] [--title "..."]` | Creates a new project in the shared store and runs the Pi Agent interactively in the terminal with live streaming thinking/tool/subagent/cost telemetry. The same project immediately appears in the Web UI Project List! |
| `worldscript resume <projectId> ["<follow-up prompt>"]` | Loads `agent_transcript.json` and resumes an existing project (including projects created in the Web UI or annotated in the Video Editor!). |
| `worldscript config [--provider dashscope --model qwen4-max --api-key ...]` | Reads/updates `.worldscript-data/settings.json` (never prints raw API keys). |
| `worldscript pipelines` / `worldscript demos` | Lists registered pipelines and available showcase demos. |
