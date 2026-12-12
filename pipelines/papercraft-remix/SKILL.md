---
name: papercraft-remix
description: >-
  WorldScript AIGC Studio 立体书混剪 (Papercraft Remix) 生产管线操作手册。
  通过纯声明式 blueprint.json + 7 个确定性 CLI 工具，零手写 Three.js/FFmpeg 样板代码，
  高效率、低成本产出博物馆级 16:9 / 9:16 3D 立体书人物/历史/文化混剪短片，并支持极速多轮精准局部修改。
---

# 立体书混剪 (Papercraft Remix) — 标准作业手册

> **核心理念**：不要自己手写 Three.js 场景或 FFmpeg 复杂滤镜！你只需专注**选题策展、精准选段、视觉审片、编写 `blueprint.json`**，全部 3D 立体书建模渲染、2D 宣纸/手撕纸卡装裱、Demucs 人声提纯、纸艺拟音、2-pass `-16 LUFS` 母带混音与成片质检都由 `pipelines/papercraft-remix/tools/` 确定性完成。

---

## 环境与路径速查

- **管线根目录**：`$PIPE = ${WORLDSCRIPT_PIPELINE_DIR:-pipelines/papercraft-remix}`（推荐通过 `run_pipeline_tool` 自动解析）
- **Playwright / PIL / NumPy Python**：`$PY_PLAY = ${WORLDSCRIPT_PLAYWRIGHT_PYTHON:-python3}`（可在 `.env` 或 `.worldscript-data/settings.json` 中配置虚拟环境路径）
- **PyTorch (MPS) / Demucs Python**：`$PY_DEMUCS = ${WORLDSCRIPT_DEMUCS_PYTHON:-python3}`（可在 `.env` 或 `.worldscript-data/settings.json` 中配置含 PyTorch/Demucs 的虚拟环境路径）
- **项目工作区**：当前项目的 `$PROJ` 目录（所有工具都接受 `--project $PROJ`，并自动更新 `$PROJ/media_manifest.json` 供 Web UI 素材库堆叠展示）。

---

## 五大内置美学预设 (`style_preset`)

| `style_preset` | 适用主题 | 纸张/装裱风格 | 色调与光影 |
|---|---|---|---|
| `song_mudgold` | 宋代贤相/正向人物/盛世风雅（晏殊风） | 洒金古绢 + 檀木青玉卷轴 + 朱砂官印 + 行楷/仿宋 | 暖阳青绿泥金、步步登高、零苦情阴暗 |
| `song_qinglv` | 文人羁旅/古典诗词/跌宕人生（苏东坡风） | 宋画青绿古绢 + 檀木卷轴 + 朱砂闲章 | 石青石绿 → 赤壁赭红 → 烟雨墨青 → 沧海月夜 |
| `tang_crimson` | 盛唐诗人/长安气象/宫廷史诗 | 泥金朱丹织锦卷轴 + 漆木卷轴 + 御印 | 丹朱宫柱、琉璃金瓦、盛唐牡丹明艳暖阳 |
| `modern_stage` | 现代艺人/综艺/友情/音乐编年史（许飞厉娜风） | 手撕奶油厚纸卡 + 双墨线图版框 + 宋体 | 温暖夏日 → 舞台光晕 → 蓝夜裂谷 → 高原雪峰 |
| `editorial_warm` | 人物特写/科技商业/体育文化/纪实混剪 | 现代暖牛皮纸/博物馆图签卡 + 极细金墨边框 | 暖白自然光、克制胶片感、清晰信息排版 |

---

## 六步标准状态机（严格按序执行，禁止跳步）

### Step 1：素材勘察与字幕定帧 (`media_scout.py`)
**严禁盲目下载整部 1 小时高清视频！** 先查字幕/章节定位精确秒数，再局部下载：

1. **搜索素材**（影视原声片段 + 纯音乐 BGM）：
   ```bash
   $PY_PLAY $PIPE/tools/media_scout.py search --project $PROJ --query "宗师列传 晏殊 央视" --limit 6
   $PY_PLAY $PIPE/tools/media_scout.py search --project $PROJ --query "自得琴社 空山鸟语 纯音乐" --limit 5
   ```
2. **读取元数据、章节与带时间戳字幕**（秒级找到金句起止秒数！）：
   ```bash
   $PY_PLAY $PIPE/tools/media_scout.py inspect --project $PROJ --url "<URL>" --subs
   ```
   > 若视频有字幕，脚本会直接返回带 `[start..end]` 的精简字幕表，**10 秒内即可锁定金句起止时间戳**；
   > **无外挂字幕回退（如央视《宗师列传》硬字幕节目 `transcriptCount: 0`）**：严禁盲下整集，也严禁地毯式扫完整个长视频！**严格控制扫描预算：最多 1 次全片粗扫 + 3~4 次重点窗口精扫（总计 ≤ 5 次 `scan`）**，一旦定位 4~5 段古装演绎/诗词朗诵窗口立刻停止扫描并 `download --section` 下载最终 30–60 秒候选区间：
   > ```bash
   > $PY_PLAY $PIPE/tools/media_scout.py scan --project $PROJ --url "<URL>" --count 16 --name coarse
   > $PY_PLAY $PIPE/tools/media_scout.py scan --project $PROJ --url "<URL>" --start 1200 --end 1500 --count 16 --name zoom_ch2
   > ```
3. **定向区间下载**（支持 `--section 04:10-06:30` 只下所需片段，大幅省时省空间！同一 URL 多次下载会自动归并到同一个 `sourceId` 堆叠卡片；**一首 3–5 分钟优质纯音乐 `bgm_main.wav` 已足够切分出 `bgm_parts[0]` 与 `bgm_parts[1]`，切勿反复重试下载第二首 BGM 浪费时间**）：
   ```bash
   # 下载视频区间（1080p mp4）
   $PY_PLAY $PIPE/tools/media_scout.py download --project $PROJ --url "<URL>" --name sec1_exam --section "04:10-06:30"
   # 下载纯音乐 BGM（自动转 48kHz WAV 并检测开头/结尾静音！）
   $PY_PLAY $PIPE/tools/media_scout.py download --project $PROJ --url "<BGM_URL>" --name bgm_main --audio-only
   ```
4. **检测 BGM 开头静音（铁律！）**：
   - 检查 `download --audio-only` 返回的 `audioStats.firstSound`（或显式调用 `media_scout.py silence --project $PROJ --file media/raw/bgm_main.wav`）。
   - 若开头存在静音（如 `firstSound = 4.95`），`blueprint.json` 中 `audio.bgm_parts[0].start_sec` **必须 ≥ `firstSound`**，确保第 0.0 秒即刻响乐！
5. **提取 100px 青色坐标网格原帧（零台标铁律！）**：
   ```bash
   $PY_PLAY $PIPE/tools/media_scout.py grid --project $PROJ --file media/raw/sec1_exam.mp4 --times 5,15,28
   ```
   - **务必在拟选片段的片头、中段、片尾各抽 1 帧网格图**（防止中段突然弹出人物名牌/诗词角标！），读取台标（CCTV/芒果TV/角标/水印）和底部白字字幕的精确像素坐标，写出无台标、无黑边、无重复字幕的 `crop_expr`（例如 `delogo=x=108:y=72:w=270:h=130,crop=1440:810:210:135`）。

---

### Step 2：编写 `blueprint.json` 并做 3D 静态审片
1. 按照 `$PIPE/blueprint.schema.json`（参考 `$PIPE/example_blueprint.json`）在 `$PROJ/blueprint.json` 编写完整声明式蓝图：
   - **节奏公式**：开篇题签展示 `0.6–5.5s` → 每条夹页素材间保留 `3.0–5.5s` 无遮挡 3D 立体书呼吸运镜（展示换装/过桥/登阶/地标展开）→ 结尾保留 `5.5–7.5s` 全卷合拢收束。
   - **音频结构**：`audio.bgm_parts` 用 2 段（前舒缓铺垫 + 后高潮收尾）加 `4.0s` S 曲线交叉淡化，总时长严格覆盖 `duration`。
   - **纸偶换装**：历史人物可用 `song_official` / `tang_scholar` 按 `until_x` 自动升阶换袍；现代人物用 `modern_person`（双主角可配 `companion_hero`）。
2. **立即跑 `?test` 材质/纸偶零穿模验真 + 4 幕关键帧审片**（耗时仅 ~8 秒！）：
   ```bash
   $PY_PLAY $PIPE/tools/render_3d.py --project $PROJ --test
   $PY_PLAY $PIPE/tools/render_3d.py --project $PROJ --stills 4,25,65,105
   ```
   - 确认输出 JSON 中 **`"dollClips": 0`**！
   - 视觉检查 `media/frames/test_card.jpg` 和 4 张关键帧：地面铺满四边无天空黑边、主角始终处于清晰焦点带、色彩典雅不过曝、前景有移轴虚化衬托微缩感。发现构图问题直接改 `blueprint.json` 坐标秒复测！

---

### Step 3：Demucs 人声提纯 + 2D 装裱题签生成（进入全量 3D 渲染前的强制门禁！）
```bash
# 1. Meta Demucs (htdemucs on MPS) ±1.0s 上下文填充提纯人声 + 广播级温暖 EQ + 20ms RMS 语音能量区间 telemetry
$PY_DEMUCS $PIPE/tools/purify_voices.py --project $PROJ

# 2. 按 blueprint.json 一次性生成 16:9 与 9:16 全部古绢卷轴/手撕纸卡装裱、朱砂印章、章节签与片头片尾
$PY_PLAY $PIPE/tools/make_assets.py --project $PROJ
```
- **【强制门禁 — 杜绝二次全量 3D 渲染！】**：在调用 Step 4 全量 `render_3d.py` 之前，**必须检查 `purify_voices.py` 返回的每条片段 `speechBlocks`、`activeVocalRatio` 和 `warnings`**（并对异常片段做无先验提示的 `inspect_audio` 试听）：
  - 若出现 `"mostly_silent"`（`activeVocalRatio < 0.25`）或 `"possible_start_clip"` / `"possible_end_clip"`，立即调整 `blueprint.json` 的 `ss` / `dur`（并同步 `camera_keys`）后用 `purify_voices.py --only <cid>` 秒级复核，**确认全部人声干净无截字后再进入 Step 4 全量 3D 渲染！**
- `make_assets.py` 支持 1/2/3 行 9:16 竖屏题词并自动测宽安全边距缩放，绝不丢字或压住朱砂印章。

---

### Step 4：渲染 3D 立体书底片 + 合成纸艺拟音
```bash
# 生产级 1080p@30fps（自动按 blueprint.formats 渲染 16x9 和/或 9x16；加 --fast-draft 可快速出 720p@24fps 预览）
$PY_PLAY $PIPE/tools/render_3d.py --project $PROJ

# 从 sound_events.json 合成极轻柔纸张翻折拟音（自动在所有人声夹页窗口内静音！）
$PY_PLAY $PIPE/tools/synth_foley.py --project $PROJ
```

---

### Step 5：片段风格化、2-pass `-16 LUFS` 混音与成片合成 (`compose_film.py`)
```bash
$PY_PLAY $PIPE/tools/compose_film.py --project $PROJ
# 提示：中间审片阶段可附加 --skip-compressed 跳过压缩版编码以提速，最终定稿前跑完整版即可
```
自动完成：
1. 全部夹页素材水彩/宣纸/胶片柔化 + 纸纤维正片叠底 + 装裱合成（ProRes 4444 带透明通道，支持单条增量缓存）。
2. 两段式无痕 BGM 拼接 + 人声段 `-6 dB` 平滑闪避 + 轻柔翻纸拟音 + **2-pass linear `-16 LUFS` 响度定标**（严禁单遍动态 loudnorm 拉爆静音段！）。
3. 按 `formats` 输出 16:9 与/或 9:16 **母版 (`CRF 18`) + 分享压缩版 (`CRF 24 / maxrate 2600k`)**，全链路 `bt709` 色彩标定 + `+faststart`。

---

### Step 6：全片视觉与音频系统质检 (`qa_inspect.py`)
```bash
$PY_PLAY $PIPE/tools/qa_inspect.py --project $PROJ
```
检查产出的：
1. `media/qa/contact_sheet.jpg` 及每条夹页独立高清帧 `media/qa/clip_<id>.jpg`：
   - 核查 **零台标/零水印/零黑边/零重复电视字幕**；
   - 核查 题词文字完整居中、印章无遮挡、画质温润协调。
2. `media/qa/audition_01_opening.mp3`、`audition_02_voice_in.mp3`、`audition_03_climax.mp3`、`audition_04_ending.mp3` 与 `media/qa/qa_report_16x9.json` / `media/qa/qa_report_9x16.json`：
   - 确认片头 0 秒立刻起乐无静音、人声切入清亮无残留原片嘈杂配乐、无截字、无爆音，`integrated_lufs` 位于 `-16.0 ± 1.0 LUFS`。
3. 如发现任何问题，用下方**极速外科手术修改指南**定向修复并复检，无需全片重渲！

---

## 多轮外科手术修改指南（响应用户视频编辑器批注！）

当用户在 Web UI 视频编辑器中打时间点 (`[00:42.5]`) 或时间段 (`[01:12–01:28]`) 批注并要求修改时，**绝不从头重跑全流程**！对照下表只重跑受影响的最小单元（通常 5–30 秒即可出新片）：

| 用户修改意图 | 修改位置 | 极速命令（保留已缓存产物！） |
|---|---|---|
| **改某条片段的去水印裁剪 (`crop_expr`)** | 改 `blueprint.json` 对应 `inserts[i].crop_expr` | `compose_film.py --project $PROJ --only-clips <cid> --reuse-audio` |
| **改某条片段的起止时间 (`ss` / `dur`)** | 改 `blueprint.json` 对应 `ss`/`dur` | `purify_voices.py --project $PROJ --only <cid>` → `compose_film.py --project $PROJ --only-clips <cid> --rebuild-audio` |
| **改字幕/题词/日期/印章文字** | 改 `blueprint.json` 对应 `meta`/`quote`/`seal` | `make_assets.py --project $PROJ --only <cid>` → `compose_film.py --project $PROJ --only-clips <cid> --reuse-audio` |
| **改片头/章节签/片尾跋文** | 改 `blueprint.json` 对应 `title_card`/`chapters`/`ending_card` | `make_assets.py --project $PROJ --titles-only` → `compose_film.py --project $PROJ --reuse-clips --reuse-audio` |
| **调 BGM 音量 / 换 BGM / 调某条人声增益** | 改 `blueprint.json` 中 `audio` 或 `voice_gain_db` | `compose_film.py --project $PROJ --reuse-clips --rebuild-audio` |
| **改 3D 场景地标/运镜/纸偶服装/配色** | 改 `blueprint.json` 中 `world` 或 `camera_keys` | `render_3d.py --project $PROJ --stills <t>` 验真 → `render_3d.py --project $PROJ` → `synth_foley.py --project $PROJ` → `compose_film.py --project $PROJ --reuse-clips --rebuild-audio` |
| **只补出 9:16 竖屏版** | `blueprint.json` 中 `formats` 加入 `"9x16"` | `make_assets.py --project $PROJ --format 9x16` → `render_3d.py --project $PROJ --format 9x16` → `compose_film.py --project $PROJ --format 9x16 --reuse-audio` |

---

## 不可妥协的铁律清单 (Iron Laws)

1. **零台标零重复字幕**：每条原片裁剪前必须先用 `media_scout.py grid` 看清坐标再写 `crop_expr`。
2. **零片头静音**：BGM 必须经 `silence` 检测并从 `firstSound` 起裁。
3. **零原片杂乐打架**：所有带对白/朗诵的原片必须走 `purify_voices.py` (Meta Demucs `htdemucs`) 提纯纯净人声。
4. **2-pass Linear `-16 LUFS`**：混音母带永远使用两遍线性响度定标，绝不用单遍动态 `loudnorm`。
5. **纸偶零穿模 (`dollClips === 0`)**：3D 渲染前必须通过 `render_3d.py --test` 校验。
6. **先审片后交付**：交付给用户前必须跑完 `qa_inspect.py` 并亲眼确认 `contact_sheet.jpg` 与音频指标达标。
