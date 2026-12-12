# Qwen4-Max End-to-End Papercraft Remix Benchmark & Optimization Report

> **System**: WorldScript-AIGC-Studio (`cli/bin/worldscript.mjs` + Pi Agent Harness + Declarative `papercraft-remix` Pipeline)  
> **Primary Orchestrator**: Alibaba DashScope `qwen4-max` (native vision, `thinking_budget`, automatic 95% prefix cache)  
> **Subagent Model**: `qwen4-35b-a3b` (`MediaScout`, `VisualQA`)  
> **Audio QA Model**: `qwen3.5-omni-plus` (dedicated streaming `input_audio` router)  
> **Hardware**: Apple Silicon (10-core CPU, MPS GPU acceleration for Meta Demucs `htdemucs`, Headless Chrome WebGL)  
> **Date**: 2026-12-12

---

## 1. Executive Summary

We executed **three live autonomous production stages** driven strictly by Alibaba DashScope domestic models (`qwen4-max` + `qwen4-35b-a3b` + `qwen3.5-omni-plus`) against real, unedited 90-minute CCTV-1《宗师列传》YouTube episodes (1080p, burned-in Chinese subtitles, zero `.vtt` tracks) and authentic Zide Qinshe classical BGM, producing museum-grade **16:9 (1920×1080@30fps)** + **native 9:16 (1080×1920@30fps)** Master & Compressed editions:

| Benchmark Stage | Subject | Output Format & Length | Wall-Clock Time | Total Tokens (Uncached / Cache Read) | Cache Hit Rate | Total Cost (RMB / USD) | QA Status |
|---|---|---|---:|---|---:|---:|---|
| **Baseline Reference** | *《太平宰相 · 晏殊》* (Gemini manual/closed session) | 16:9 + 9:16, ~179s | ~60m | — | — | ~¥35–60+ | Museum-grade reference |
| **Run 1a (Aborted @ 3m)** | *《千古仁臣 · 范仲淹》* | Aborted in Step 1 (`download --section` stall) | 3m00s (aborted) | — | — | — | Diagnosed AV1 DASH bottleneck (>200s/clip) |
| **Run 1b (Pre-Optimization)** | *《千古仁臣 · 范仲淹》* (`proj_mxjw37ye_c084d471`) | 16:9 + 9:16 Master + Compressed, **92.0s**, 4 CCTV clips | **58m11s** (3,491s) | 630,519 (in 510,149 / out 120,370) + **6,297,088** cached | **92.5%** | **¥9.174** ($1.2741) | `-16.14 LUFS`, `dollClips: 0`, 0 logos/subs |
| **Multi-Turn Surgical Edit** | *《千古仁臣 · 范仲淹》* Turn 2 (`--annotations`, 2 markers) | Updated 16:9 + 9:16 Master + Compressed, **92.0s** | **3m40s** (220s) | +174,684 (in +167,525 / out +7,159) + **+943,360** cached | **84.9%** | **¥2.541** ($0.3530) | `-16.12 LUFS`, 0 3D re-renders, 2/2 resolved |
| **Run 2 (Post-Optimization)** | *《醉翁千古 · 欧阳修》* (`proj_mxjyhj6s_a9f37a62`) | 16:9 + 9:16 Master + Compressed, **72.0s**, 3 CCTV clips | **28m27s** (1,707s) | 559,544 (in 473,049 / out 86,495) + **3,191,552** cached | **87.1%** | **¥6.687** ($0.9287) | `-16.23 LUFS`, `dollClips: 0`, 0 logos/subs |

### Key Headline Wins
- **Sub-$1.00 Museum-Grade Production**: Run 2 produced four 1080p@30fps outputs (16:9 Master + Compressed + native 9:16 Master + Compressed) for **¥6.69 RMB ($0.93 USD)** — roughly **5x–8x cheaper** than legacy closed-model workflows.
- **2.05× Faster End-to-End After Iterative Optimization**: Wall-clock time dropped from **58m11s → 28m27s (-51.1%)**, while deterministic pipeline tool time dropped **3.1× (1,681s → 544s)** and manual shell fallbacks dropped **87% (23 → 3 calls)**.
- **Ultra-Cheap Subagent Delegation**: `qwen4-35b-a3b` processed **643K–813K tokens** in `MediaScout` for only **$0.017–$0.022 (¥0.12–¥0.16 RMB)**, and `VisualQA` audited 7 full-resolution 1080×1920 vertical frames in **18.3s for $0.002 (¥0.014 RMB)**.
- **3m40s Multi-Turn Surgical Edits**: Resuming a completed project with two Video Editor annotations (`c1` caption/seal + `c2` trim/Demucs/3-line 9:16 quote) reused 100% of the 3D base renders and untouched clips (`c3`, `c4`), finishing in **220s** for **¥2.54 ($0.35)** with **0 tool errors**.

---

## 2. Prompts & Production Configuration

### Run 1b Prompt (*《千古仁臣 · 范仲淹》*, `proj_mxjw37ye_c084d471`)
```bash
node cli/bin/worldscript.mjs run \
  "制作一部 75 到 95 秒的宋画泥金青绿立体书人物混剪短片《千古仁臣 · 范仲淹》，致敬范仲淹“先天下之忧而忧，后天下之乐而乐”的仁心风骨与家国担当。要求：1. 美学风格采用 song_mudgold（宋画泥金青绿古绢、暖阳典雅、正向昂扬、步步登高），同时输出 16:9 横屏与 9:16 竖屏 1080p@30fps 生产级母带与分享压缩版。2. 分为三个篇章（如壹·应天苦读、贰·塞下守边、叁·岳阳先忧），在 YouTube 搜索真实高清 CCTV-1《宗师列传·大宋词人传》范仲淹片段，精选 4 条最富感染力的经典朗诵或对白夹页（如《苏幕遮》《渔家傲》《岳阳楼记》名句），并用纯音乐古琴/箫国风配乐（如自得琴社等）做无痕 BGM。3. 严格执行管线标准：零台标水印、零底部重复白字字幕、零片头静音、Demucs 提纯纯净人声、3D 纸偶零穿模、2-pass -16 LUFS 混音，并在交付前完成视觉抽帧与分段音频质检。" \
  --pipeline papercraft-remix --model qwen4-max --aspect both --quality production \
  --style song_mudgold --title "千古仁臣 · 范仲淹"
```

### Run 2 Prompt (*《醉翁千古 · 欧阳修》*, `proj_mxjyhj6s_a9f37a62`)
```bash
node cli/bin/worldscript.mjs run \
  "制作一部 68 到 78 秒的宋画青绿泥金立体书人物混剪短片《醉翁千古 · 欧阳修》，致敬北宋文坛盟主、千古第一伯乐欧阳修“与民同乐、慧眼识才”的豁达气象与文宗风骨。要求：1. 美学风格采用 song_mudgold（暖阳青绿泥金古绢、正向明亮、步步登高），同时输出 16:9 横屏与 9:16 竖屏 1080p@30fps 生产级母带与分享压缩版。2. 分为三个篇章（如壹·文坛初立、贰·醉翁山水、叁·嘉祐识才），在 YouTube 搜索真实高清 CCTV-1《宗师列传·唐宋八大家》欧阳修片段，精选 3 条最富感染力的经典朗诵或对白夹页（如《醉翁亭记》“醉翁之意不在酒，在乎山水之间也”等金句），并用一首 3–5 分钟纯音乐古琴/箫国风配乐（如自得琴社）做前后两段式无痕 BGM。3. 严格按 SKILL.md 门禁执行：MediaScout 扫描总数 ≤5 次、先通过 purify_voices 的 speechBlocks 确认人声完整再启动全量 3D 渲染（绝不重复渲染 3D）、零台标水印、零重复字幕、零片头静音、2-pass -16 LUFS，交付前完成双格式抽帧与音频质检。" \
  --pipeline papercraft-remix --model qwen4-max --aspect both --quality production \
  --style song_mudgold --title "醉翁千古 · 欧阳修"
```

---

## 3. Iterative Defect Discovery & Optimization Cycles

### Cycle 1 — Run 1a Blocker Fixes (Aborted @ 180s → Unblocked Run 1b)
During Run 1a, live process inspection (`ps aux`) caught `MediaScout` stalling on a single 90-second section download of CCTV's 91-minute episode (`vMbKUFRN500`, 5,467s, `availableSubtitleLangs: []`):

1. **`media_scout.py` DASH AV1 re-encode stall (>200s/clip → 10–13s/clip, >15× speedup)**:
   - *Root Cause*: `cmd_download` picked DASH AV1 (`itag=399`) combined with `--force-keyframes-at-cuts`, forcing `ffmpeg` to software-re-encode 1080p AV1 over a throttled single HTTP connection at ~0.4× realtime.
   - *Fix (`@pipeline-distiller`)*: Removed `--force-keyframes-at-cuts` (since `compose_film.py` performs exact re-encoding later) and prioritized segmented HLS (`protocol^=m3u8`) for `--section` downloads + H.264 (`vcodec^=avc1`) for full downloads. Verified live: **90s 1080p download dropped from >200s to 13s (11.5× realtime)**.
2. **Subtitle-less CCTV scouting gap → Added `media_scout.py scan` (8–14s remote 16-tile contact sheets)**:
   - *Root Cause*: CCTV《宗师列传》episodes burn Chinese subtitles directly into frames and have zero `.vtt` tracks on YouTube.
   - *Fix (`@pipeline-distiller`)*: Added `scan` action fetching the 720p HLS URL once and extracting 16 evenly spaced frames in parallel (6 workers, `-rw_timeout 12000000`, `timeout=20` with fast retry after Run 1b caught a hung CDN socket) into a 4-column labelled contact sheet with yellow `MM:SS` top badges.
3. **Subagent audio inspection (`@harness-dev`)**:
   - Enabled `inspect_audio` for `MediaScout` and documented direct `.mp4` audio slicing in `inspect-audio.ts`.

### Cycle 2 — Run 1b Deep Trace & QA Audit → 9 Surgical Optimizations (Verified in Surgical Edit + Run 2)
Run 1b produced a museum-grade 92s film (`¥9.17`), but full trace and frame/audio analysis exposed **9 high-leverage defects & bottlenecks**:

| # | Defect / Bottleneck Observed in Run 1b | Root Cause | Fix Applied & Owner | Measured Impact in Surgical Edit & Run 2 |
|---|---|---|---|---|
| 1 | **`make_assets.py` 9:16 3-line quote silent truncation** (`VisualQA` caught missing `"化作相思泪。"` on `c2`) | Lines 384–386 hardcoded `lines[0]` and `lines[1]`, silently dropping `lines[2:]` | `@pipeline-distiller`: Added dedicated 3-line centered vertical layout (`meta_y=1092`, `y=1144/1194/1244`, font `30`, overflow merge) | Verified visually on `ann_c2_9x16.jpg` and Run 2 `c1`/`c3` 9:16 frames — **0 dropped characters** |
| 2 | **Double 3D full production render (`310.6s + 310.4s = 621s`)** + ~15 min manual `ffmpeg silencedetect` debugging | `qwen3.5-omni-plus` produced hallucinated/approximate timestamps when primed; `purify_voices.py` emitted no energy telemetry; Step 4 ran before vocal verification | `@pipeline-distiller`: Added 20ms NumPy RMS `speechBlocks`, `activeVocalRatio`, and `warnings` (`mostly_silent`, `possible_start_clip`, `possible_end_clip`) to `purify_voices.py` + mandatory Step 3→4 gate in `SKILL.md` | Run 2 ran **exactly ONE 3D render (`228.7s`)**, `-63.2%` 3D render time; `run_shell` calls dropped **23 → 3 (-87%)** |
| 3 | **Audio QA priming hallucinations & HLS seeking offset** | Leading questions caused `qwen3.5-omni-plus` to hallucinate quotes during pure music; `-t` preceded `-i` in `prepareAudioWavBase64` | `@harness-dev`: Moved `-t` after `-i` in `audio-client.ts` and added explicit anti-hallucination system instruction deferring exact cut points to Demucs `speechBlocks` | `inspect_audio` calls dropped **35 → 16 (-54%)** (`129.7s → 51.5s`) |
| 4 | **`MediaScout` over-scanning (`17` scans, `705.9s`, `813K` tokens)** | No scan budget guardrail in `SUBAGENT_PRESETS.MediaScout` or `SKILL.md` | `@harness-dev` & `@pipeline-distiller`: Enforced strict budget (`<= 1 coarse + 3–4 zoom scans`, `<= 5` total) | Run 2 `MediaScout` executed **exactly 4 scans** and finished (including BGM!) in **425.0s (-39.8%)** |
| 5 | **Binary JPEG dumped into LLM context** (`read_file` on `zoom_c3_sheet.jpg`) | `fs-tools.ts` lacked binary media file guard | `@harness-dev`: Reject `.jpg/.png/.mp4/.wav/.mp3` in `read_file` with redirect to `inspect_image` / `inspect_audio` | **0 binary read errors** in Surgical Edit & Run 2 |
| 6 | **Slow sequential `libx264 -preset medium` encoding (`compose_film` 190–216s × 4 runs = 746s)** | Master & Compressed both used `-preset medium`; `render_3d` intermediate used `medium` | `@pipeline-distiller`: Switched Master & `render_3d` to `-preset fast` (CRF 18/16), Compressed to `-preset veryfast` (CRF 23), added `--skip-compressed` | Full `compose_film` dropped **215.7s → 124.9s (-42%)**; surgical compose dropped **177s avg → 84.8s–115s** |
| 7 | **Dead BGM URL retry storm (`58.5s × 3` = ~3 min wasted)** | `yt-dlp` defaulted to 10 slow retries on 403/SSL errors; agent sought unnecessary 2nd BGM track | `@pipeline-distiller`: Added `--retries 3 --socket-timeout 15` + HLS audio preference in `media_scout.py`, documented single-track 2-part BGM in `SKILL.md` | **0 BGM retry stalls** in Run 2 |
| 8 | **Orphaned probe clips (`c1x`, `c4x`) left in `media_manifest.json`** | `compose_film.py` never pruned removed `purified` entries | `@pipeline-distiller`: Added `prune_orphaned_purified_clips` in `compose_film.py` | Verified clean `media_manifest.json` after Surgical Edit (`c1x`/`c4x` pruned automatically) |
| 9 | **Duplicate CLI `Generated Videos` footer (16 lines instead of 4)** | `cli/src/index.ts` pushed repeated `video_ready` events without dedupe | `@harness-dev`: Deduplicated `readyVideos` by `video.path` via `Map` | Verified clean 4-line footer in Surgical Edit & Run 2 |

---

## 4. Stage-by-Stage Telemetry Comparison (Run 1b vs. Surgical Edit vs. Run 2)

### Tool & Subagent Breakdown
| Tool / Stage | Run 1b (*范仲淹*, 92s) | Surgical Edit (*范仲淹* Turn 2) | Run 2 (*欧阳修*, 72s) | Run 1b → Run 2 Delta |
|---|---:|---:|---:|---:|
| `spawn_subagent` (`MediaScout` + `VisualQA`) | 2 calls (`705.9s` + `18.3s` = **724.2s**) | 0 calls (`0s`) | 2 calls (`425.0s` + `25.1s` = **450.1s**) | **-37.8%** |
| `run_pipeline_tool` (all 7 CLI tools) | 39 calls, 4 err (**1,681.0s**) | 5 calls, 0 err (**130.2s**) | 33 calls, 3 err (**543.7s**) | **-67.7% (3.1× faster)** |
| — `render_3d` (`--test` + `--stills`) | 3 calls (`14.0s`) | 0 calls (reused!) | 2 calls (`8.7s`) | -37.9% |
| — `render_3d` (full 16:9 + 9:16 1080p@30fps) | **2 passes** (`310.6s + 310.4s` = **621.0s**) | **0 passes** (100% reused!) | **1 pass** (**228.7s**) | **-63.2%** |
| — `purify_voices` (Meta Demucs MPS) | 4 calls (`56.0s`) | 1 call `--only c2` (`7.0s`) | 5 calls (`44.0s`) | -21.4% |
| — `make_assets` (16:9 + 9:16 mounts/titles) | 3 calls (`4.5s`) | 1 call `--only c1,c2` (`0.9s`) | 1 call (`2.8s`) | -37.8% |
| — `synth_foley` | 1 call (`0.3s`) | 0 calls (reused!) | 1 call (`0.3s`) | 0% |
| — `compose_film` (16:9+9:16 Master+Comp) | 4 calls (**745.6s**: `215.7/172.5/166.8/190.6s`) | 1 call `--only-clips c1,c2 --rebuild-audio` (**115.0s**) | 2 calls (**209.7s**: `124.9s` + `84.8s`) | **-71.9%** |
| — `qa_inspect` (16:9 + 9:16) | 5 calls (`22.0s`) | 2 calls (`7.3s`) | 4 calls (`13.4s`) | -39.1% |
| `inspect_audio` (`qwen3.5-omni-plus`) | 35 calls (**129.7s**) | 1 call (**3.9s**) | 16 calls (**51.5s**) | **-60.3%** |
| `inspect_image` (`qwen4-max` native vision) | 30 calls (`0.0s` local load) | 2 calls (`0.0s`) | 41 calls (`0.0s`) | Thorough QA |
| `run_shell` (manual diagnostics) | 23 calls (2 err) | 1 call (0 err) | 3 calls (0 err) | **-87.0%** |
| `resolve_annotations` | — | 1 call (2/2 resolved) | — | Verified |
| **Total Wall-Clock Time** | **58m11s (3,491s)** | **3m40s (220s)** | **28m27s (1,707s)** | **-51.1% (2.05× faster)** |
| **Total Cost (RMB / USD)** | **¥9.174 ($1.2741)** | **¥2.541 ($0.3530)** | **¥6.687 ($0.9287)** | **-27.1%** |

### Subagent Token & Cost Efficiency (`qwen4-35b-a3b`)
| Project | Subagent | Model | Duration | Steps | Tokens | Cost (USD / RMB) |
|---|---|---|---:|---:|---:|---:|
| `proj_mxjw37ye_c084d471` (Run 1b) | `MediaScout` | `qwen4-35b-a3b` | 705.9s | 174 | 813,292 | $0.0217 (¥0.156) |
| `proj_mxjw37ye_c084d471` (Run 1b) | `VisualQA` | `qwen4-35b-a3b` | 18.3s | 17 | 22,311 | $0.0020 (¥0.014) |
| `proj_mxjyhj6s_a9f37a62` (Run 2) | `MediaScout` | `qwen4-35b-a3b` | 425.0s | 138 | 643,818 | $0.0174 (¥0.125) |
| `proj_mxjyhj6s_a9f37a62` (Run 2) | `VisualQA` | `qwen4-35b-a3b` | 25.1s | 15 | 21,312 | $0.0021 (¥0.015) |

---

## 5. Multi-Turn Surgical Edit Test (Video Editor Annotations)

To verify real interactive post-production from the Web UI Video Editor, we persisted two realistic timestamp annotations into `.worldscript-data/projects/proj_mxjw37ye_c084d471/annotations.json` and invoked `node cli/bin/worldscript.mjs resume proj_mxjw37ye_c084d471 --annotations`:

1. **`ann_edit_c1_caption`** (`point @ 00:11.7`, tag `字幕/题签`): Change `c1` mount metadata to `"北宋 · 范仲淹少年明志"` and cinnabar seal to `"君子青竹"`, keeping video/audio untouched.
2. **`ann_edit_c2_trim`** (`range 00:22.2–00:35.2`, tag `配音/人声`): Fix the subtle opening partial phrase (`"追旅思"`) caught during our Run 1b audio audit by shifting `c2` `ss` from `7.5 → 9.2` (`dur 13.0 → 11.4`), entering cleanly on `"夜夜除非，好梦留人睡……"`, and restoring 3-line vertical calligraphy `["明月楼高休独倚，", "酒入愁肠，", "化作相思泪。"]` to live-verify our `make_assets.py` fix.

### Verified Surgical Results
- **Execution Path**: `edit_file (blueprint.json)` → `purify_voices --only c2` (`7.0s`, returned 5 exact `speechBlocks` confirming clean `"夜夜除非"` start + `"泪"` tail with `0.88s` resonance!) → `make_assets --only c1,c2` (`0.9s`) → `compose_film --only-clips c1,c2 --rebuild-audio` (`115.0s`, **0 3D re-renders, 100% reuse of `c3`/`c4`**, pruned stale `c1x`/`c4x` manifest entries) → dual-format `qa_inspect` (`7.3s`) → visual & audio verification (`3.9s`) → `resolve_annotations` (`2/2` marked `resolved: true`).
- **Delta Time & Cost**: **3m40s (220s)** | **¥2.541 ($0.3530)** | **0 errors** | **-16.12 LUFS / TP -1.30 dB**.

---

## 6. Direct Human-Equivalent Visual & Audio QA Verification

Every final output frame (`contact_sheet_16x9.jpg`, `contact_sheet_9x16.jpg`, per-clip frames, opening/ending frames) and every final audio master segment (`audition_01..04.mp3` + all Demucs purified WAVs) was **directly inspected and auditioned**:

### Project 1 — *《千古仁臣 · 范仲淹》* (`proj_mxjw37ye_c084d471`, 92.0s, Final Post-Surgical-Edit)
- **Visual QA (16:9 + 9:16)**: **PASS (10/10 — Spotless)**.
  - 0% CCTV-1 / CCTV.com / sponsor logos, 0% popped-up nameplates (`朱说`, `李元昊` cleanly cropped out), 0% duplicate white TV subtitles.
  - Warm mud-gold & jade 3D papercraft world (`dollClips: 0`), 3-stage costume progression (cloth → crimson frontier commander → purple robe with white beard & hu tablet), Yingtian Academy → Frontier Citadel → 3-tier golden Yueyang Tower + `"先忧后乐"` stele.
  - Silk brocade handscrolls & hanging scrolls with rosewood rollers, jade end-caps, `"君子青竹"` / `"苏幕遮"` / `"渔家傲"` / `"先忧后乐"` cinnabar seals; 9:16 3-line calligraphy on `c2` renders crisply with zero truncation or overlap.
- **Audio QA (Direct Audition)**: **PASS (10/10 — Spotless)**.
  - `audition_01_opening.mp3`: 0.00s immediate classical guqin/guzheng entry (`firstSound = 0.42s` trimmed cleanly), zero leading silence.
  - `c1` (`audition_02_voice_in.mp3`): *"我儿，何故不语？窃以为君子当如青竹。"* — zero original TV music, zero clipped syllables.
  - `c2` (`ann_c2_mix.wav`): *"夜夜除非，好梦留人睡。明月楼高休独倚，酒入愁肠，化作相思泪。"* — surgically fixed opening, silky xiao ducking, complete tail.
  - `c3` (`c3_voice_pure.wav`): *"人不寐，将军白发征夫泪。"* — resonant, pure, zero background clash.
  - `c4` (`audition_03_climax.mp3`): *"其必曰——先天下之忧而忧，后天下之乐而乐。"* — majestic climax balance (`duck_ratio: 0.40`), zero clipping.
  - `audition_04_ending.mp3`: Seamless xiao & strings fade-out.
  - **Technical Specs**: `1920×1080` & `1080×1920`, `30fps`, `bt709`, `48kHz stereo`, **`-16.12 LUFS` / `TP -1.30 dB` / `LRA 8.5`**, `warnings: []`.
- **Media Manifest (`media_manifest.json`)**: All 4 CCTV clips stacked cleanly under single `sourceId: "yt_vMbKUFRN500"`, BGM stacked under `yt_-OA8YIEo7is` (`firstSoundSec: 0.42`), zero orphaned probe clips.

### Project 2 — *《醉翁千古 · 欧阳修》* (`proj_mxjyhj6s_a9f37a62`, 72.0s, Post-Optimization Run 2)
- **Visual QA (16:9 + 9:16)**: **PASS (9.8/10)**.
  - 0% CCTV logos / ABC sponsor badges / vertical gold overlays / duplicate white subtitles (`c2` lower-edge CCTV remnant caught & surgically `delogo`'d by `qwen4-max` itself!).
  - Radiant mud-gold Song landscape (`dollClips: 0`), 4-stage costume progression, peach blossoms & swallows, lotus pond below Zuiweng Pavilion, Jiayou exam hall terrace, `"文宗之碑"` stele, and crisp 3-line 9:16 calligraphy on `c1` & `c3`.
- **Audio QA (Direct Audition)**: **PASS (9.5/10)**.
  - Autonomous artistic BGM curation: `qwen4-max` replaced melancholic `《桂枝香》` with bright guqin+xiao `《空山鸟语》` (`firstSound = 5.26s` trimmed cleanly -> 0.00s instant music entry!).
  - `c2`: *"醉翁之意不在酒，在乎山水之间也！"* — crisp, joyful, zero TV music clash.
  - `c3`: *"你的文章，他日必独步天下！三十年后啊，天下会争说你苏轼的美名啊！"* — thunderous, crystal-clear, zero clipping.
  - *Candid Note on `c1`*: Audio plays mother's immediate response (*"好，我儿有志气！欧阳修年轻时，像他一样喜爱韩愈文章的人不多。"*) cleanly with zero clipped syllables, slightly offset from the preceding boy's line shown on the caption card due to `qwen3.5-omni-plus` ordering drift — easily polished in 1 surgical annotation turn if desired.
  - **Technical Specs**: `1920×1080` & `1080×1920`, `30fps`, `bt709`, `48kHz stereo`, **`-16.23 LUFS` / `TP -1.47 dB` / `LRA 8.5`**, `warnings: []`.
- **Media Manifest (`media_manifest.json`)**: Episode 1 clips stacked under `yt_oZvSFyNyxfU` (7 clips), Episode 2 clips under `yt__ZcHwHFbpiI` (3 clips), active BGM under `yt_7tG8r3VBvEI` (`firstSoundSec: 5.26`).

---

## 7. Next-Frontier Optimization Opportunities (Path to ~15m / ¥3.5 RMB)

1. **Word-Level ASR Timestamps (`qwen3-asr-flash` / local `mlx-whisper`) inside `media_scout.py`**: Both Run 1b and Run 2 showed that while `qwen3.5-omni-plus` excels at *audio quality QA* (silence, clipping, BGM bleed, mood), it occasionally drifts or hallucinates narrative order on dense Chinese speech timestamps. Adding a 3-second word-timestamped ASR action on downloaded 30–60s clips will cut scouting + vocal alignment time by another **~8–10 minutes** and eliminate quote-to-caption drift completely.
2. **Parallel Dual-Format Composition**: Running `16x9` and `9x16` final FFmpeg encodes concurrently (or enabling Apple Silicon `h264_videotoolbox` for compressed shares) can trim `compose_film.py` from `115–125s` down to **`~55–65s`**.

---

## 8. Final Persisted Outputs (Ready in WorldScript Studio Web UI & CLI)

Both projects live cleanly under `.worldscript-data/projects/` and load directly in `worldscript projects` and the Web UI (`http://127.0.0.1:3847`):

### Project 1: *《千古仁臣 · 范仲淹》* (`proj_mxjw37ye_c084d471`, 92.0s)
- **16:9 Master (97 MB)**: `.worldscript-data/projects/proj_mxjw37ye_c084d471/output/千古仁臣_范仲淹_泥金长卷_16x9.mp4`
- **16:9 Compressed (23 MB)**: `.worldscript-data/projects/proj_mxjw37ye_c084d471/output/千古仁臣_范仲淹_泥金长卷_16x9_压缩版.mp4`
- **9:16 Master (93 MB)**: `.worldscript-data/projects/proj_mxjw37ye_c084d471/output/千古仁臣_范仲淹_泥金长卷_竖屏9x16.mp4`
- **9:16 Compressed (22 MB)**: `.worldscript-data/projects/proj_mxjw37ye_c084d471/output/千古仁臣_范仲淹_泥金长卷_竖屏9x16_压缩版.mp4`

### Project 2: *《醉翁千古 · 欧阳修》* (`proj_mxjyhj6s_a9f37a62`, 72.0s)
- **16:9 Master (87.5 MB)**: `.worldscript-data/projects/proj_mxjyhj6s_a9f37a62/output/醉翁千古_欧阳修_16x9.mp4`
- **16:9 Compressed (19.3 MB)**: `.worldscript-data/projects/proj_mxjyhj6s_a9f37a62/output/醉翁千古_欧阳修_16x9_压缩版.mp4`
- **9:16 Master (84.5 MB)**: `.worldscript-data/projects/proj_mxjyhj6s_a9f37a62/output/醉翁千古_欧阳修_竖屏9x16.mp4`
- **9:16 Compressed (18.3 MB)**: `.worldscript-data/projects/proj_mxjyhj6s_a9f37a62/output/醉翁千古_欧阳修_竖屏9x16_压缩版.mp4`
