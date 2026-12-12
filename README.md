<p align="center">
  <img src="brand/worldscript-logo-animated.svg" alt="WorldScript · 我思 (<|>)" width="112" />
</p>

<h1 align="center">WorldScript-AIGC-Studio（我思）</h1>

<p align="center">
  <strong>江山如话 · The Wor<code>l</code>d, The Word.</strong><br/>
  <sub>国产大模型优先、极速低成本、可扩展的多智能体 AIGC 视频创作工作室（Web Studio UI + <code>worldscript</code> CLI）</sub>
</p>

<p align="center">
  <img src="brand/worldscript-logo-motion.gif" alt="WorldScript · 我思 — 江山如话 · The World, The Word." width="520" />
</p>

---

**WorldScript-AIGC-Studio（我思）** 以 **`<|>`** 为视觉图腾——当光标 **`|`** 落入 `Word`，一念成界，展开左右书页与代码双翼 `< >`，化作 **`World`**。底层基于 `@earendil-works/pi-agent-core` + `@earendil-works/pi-ai` 构建，以自然语言与声明式脚本编排完整视听世界，提供本地 **Web Studio UI** 与原生 **`worldscript` CLI** 双入口。

## Key Highlights

- **Domestic Multi-Provider Support**: First-class presets for **Alibaba DashScope (`qwen4-max` / `qwen4-35b-a3b` / `qwen3.5-omni-plus`)**, **Moonshot (Kimi)**, **DeepSeek**, **Zhipu (GLM)**, **MiniMax**, and any Custom OpenAI-compatible gateway.
- **Cost & Speed Engineered**:
  - Static system prompt prefix for automatic **95% DashScope prefix cache read discount** (`cached_tokens`).
  - Automatic context media pruning (`transformContext`) strips stale base64 images from older turns.
  - Subagent isolation (`MediaScout`, `VisualQA`, `AudioQA`) defaults to ultra-low-cost vision models (`qwen4-35b-a3b`).
  - Dedicated streaming `input_audio` routing to `qwen3.5-omni-plus` / `qwen3-omni-flash` for audio QA.
- **Declarative Extensible Pipelines (`pipelines/`)**:
  - Ships with **`papercraft-remix`（立体书混剪）**: JSON-driven 3D Three.js papercraft world, `yt-dlp` subtitle scouting, 100px watermark-removal grids, Apple Silicon MPS Demucs vocal purification, silk/cardstock mounts, and 2-pass linear `-16 LUFS` mastering for 16:9 & 9:16.
  - Plugin-ready via `pipelines/registry.json` (`POST /api/pipelines`).
- **Dual Interface (Web UI + CLI)**:
  - Unified local persistence in `.worldscript-data/projects/` (shared seamlessly between Web UI and CLI).
  - Built-in Video Editor timestamp point/range annotations compile cleanly into surgical multi-turn edits.

## Quick Start

### 1. Install & Build

```bash
npm install
npm run build
# Optional: rebuild Web UI bundle (web/dist is served automatically by `worldscript start`)
pnpm --dir web install && pnpm --dir web build
```

### 2. Configure API Key

Never commit real keys. Copy `.env.example` to `.env` (gitignored) OR configure via CLI / Web UI Settings:

```bash
cp .env.example .env
# Or save locally via CLI (chmod 0600, never logged raw):
npm run worldscript -- config --provider dashscope --model qwen4-max --api-key "<YOUR_KEY>" --test
```

### 3. Start Local Web Studio

```bash
npm start
# or
worldscript start --port 3847 --open
# or directly without global link
node ./cli/bin/worldscript.mjs start --port 3847 --open
```

Open `http://127.0.0.1:3847` to access the **WorldScript · 我思** Web Studio UI (Showcase Gallery, Chat Workspace, Subagents, Stacked Media Library, File Preview, and Video Editor Annotator).

### 4. First-Class `worldscript` CLI Usage

```bash
# Run a new video creation turn directly in terminal
worldscript run "使用宋画青绿风格，规划一部关于李清照的90秒立体书混剪蓝图" --pipeline papercraft-remix --model qwen4-max
# (or: node ./cli/bin/worldscript.mjs run "...")

# List all saved projects (shared with Web UI)
worldscript projects

# Resume any project (single-turn follow-up or interactive REPL)
worldscript resume <projectId> "把第 2 段台词的人声再提亮 2dB"
worldscript resume <projectId> --annotations

# Inspect pipelines & demos
worldscript pipelines
worldscript demos
```

## Architecture & Docs

- [docs/HARNESS_ARCHITECTURE.md](docs/HARNESS_ARCHITECTURE.md) — Agent harness selection, DashScope `qwen4-max` verification, multi-provider compat matrix, and toolset design.
- [docs/API_CONTRACT.md](docs/API_CONTRACT.md) — Locked HTTP REST + SSE + HTTP 206 Range streaming + `media_manifest.json` contract.
- [docs/QWEN4_MAX_BENCHMARK.md](docs/QWEN4_MAX_BENCHMARK.md) — End-to-end `qwen4-max` + `qwen4-35b-a3b` + `qwen3.5-omni-plus` production benchmark & surgical edit telemetry.

## License

Apache License 2.0 — see [LICENSE](LICENSE).
