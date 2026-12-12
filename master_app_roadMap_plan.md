# Master Implementation Roadmap: KAOL — Quranic Recitation Video Editor

This is the end-to-end implementation roadmap for KAOL after the scope pivot (`porting.md`). It breaks the work into self-contained, testable vertical phases derived from [`Docs/`](Docs).

Phases 1–5 were built for the earlier Arabic→English subtitle scope and are **already merged**. Phase 6 onward ports and extends them for the new scope.

---

## 0. How to Use This Roadmap (read first)

**Do not read every doc for every phase.** Each phase has a **"Read before implementing"** list that names the exact docs and **section numbers** needed. Read only those, plus:

- [`Agents.md`](Agents.md): always (branching, Bun, code-quality rules). It is short.
- the code the phase touches (see "Files / Modules").

Read [`Context.md`](Docs/Context.md) once, if you have never worked on KAOL; it is a short, non-technical summary. Read [`Architecture.md`](Docs/Architecture.md) §2 (flow diagram) once for orientation. Neither is required again per phase.

Doc map (for lookup only):

| Doc | Topic |
|---|---|
| `Docs/Context.md` | product vision, visual style, definition of done |
| `Docs/Architecture.md` | components, async jobs, states, storage, rules |
| `Docs/Data_contract.md` | every shared type/contract |
| `Docs/Backend.md` | Express, Drizzle, BullMQ, API endpoints |
| `Docs/Frontend.md` | upload, progress, editor, export UI |
| `Docs/Recitation_detection.md` | audio → VAD → ASR → ayah matching |
| `Docs/Quran_data.md` | QUL assets, glyph runs, fonts, build script |
| `Docs/Export.md` | shared overlay renderer, Playwright, FFmpeg export |
| `Docs/Folder_structure.md` | where files go |

---

## 1. Architectural Principles & Implementation Rules

1. **Service boundaries**
   - **Frontend (`apps/web`)**: React + TS + Vite + Tailwind. Upload, progress, editor (preview, style, timeline), export. No ML, matching or FFmpeg logic.
   - **Backend (`apps/api`)**: Express + TS + Bun + Drizzle (PostgreSQL) + BullMQ (Redis). API, job/timeline/export lifecycle, edit validation, media/font serving.
   - **ML Service (`services/ml-service`)**: FastAPI. FFmpeg, silero-vad, `tarteel-ai/whisper-base-ar-quran`, ayah matching, Playwright overlay rendering, FFmpeg export.
   - **`packages/ayah-overlay`**: the **only** place overlay layout and styling are defined. Uses an ordered `OverlayLayer` registry, used by both preview and export.
   - **Extensible export pipeline**: `packages/ayah-overlay` (`OverlayLayer[]`) and `services/ml-service` (`ExportContext` + ordered `VideoFilterStage[]`) follow a Pipeline + Strategy pattern so future editing stages (e.g. video border) plug in without modifying core orchestration.
2. **Quran text is never generated.** Arabic glyphs and the default English come only from the local `data/quran/` dataset. There is no translation model or LLM.
3. **Recitation is never assumed to be linear.** Repeats and going back are first-class.
4. **Async everything**: BullMQ queues `analysis` and `export`. PostgreSQL is the source of truth. Polling, never fake percentages.
5. **Package manager**: Bun only.
6. **Branches**: one `farooq/<feature-name>` branch per phase. Never commit or merge to `main` without Farooq's approval.
7. **Contracts**: integer milliseconds, server-owned IDs (`job_`, `seg_`, `exp_`), camelCase JSON, and validation at every boundary.

---

## 2. Canonical States

```text
Analysis job:  queued → validating_media → extracting_audio → detecting_speech
               → transcribing → matching_ayahs → ready_for_review
               (any → failed; ready_for_review|failed → queued via redetect only)

Export:        queued → rendering_overlays → encoding → completed   (any → failed)
```

---

## 3. Phase Status Overview

| # | Phase | Status |
|---|---|---|
| 1 | Monorepo foundation & scaffolding | ✅ merged |
| 2 | Shared contracts (old scope) | ✅ merged, **replaced by Phase 6** |
| 3 | Database foundation & health | ✅ merged, schema extended in Phase 8 |
| 4 | Local storage & job workspaces | ✅ merged, reused as is |
| 5 | Media upload & job creation | ✅ merged, ported in Phase 8 |
| 6 | Contract port: Quran editor contracts | ✅ done (`farooq/quran-contracts`) |
| 7 | Local Quran data setup | ✅ done , inside data/quran |
| 8 | Job model port: upload with Surah hint, DB schema | ✅ done (`farooq/job-model-port`) |
| 9 | Queue infrastructure & analysis worker shell | ⏳ |
| 10 | Analysis progress polling UI | ⏳ |
| 11 | ML service foundation & Node↔Python bridge | ⏳ |
| 12 | Media validation & audio extraction | ⏳ |
| 13 | VAD speech regions | ⏳ |
| 14 | Quranic ASR & timestamps | ⏳ |
| 15 | Non-linear ayah matching | ⏳ |
| 16 | Detection persistence, timeline API & re-detect | ⏳ |
| 17 | `packages/ayah-overlay` shared renderer | ⏳ |
| 18 | Media streaming, fonts & surah endpoints | ⏳ |
| 19 | Editor: synced preview & style panel | ⏳ |
| 20 | Timeline editing & saving | ⏳ |
| 21 | Export rendering (Playwright PNGs) | ⏳ |
| 22 | FFmpeg composition, export API & export UI | ⏳ |
| 23 | Error boundaries, cleanup & job deletion | ⏳ |
| 24 | Detection evaluation & threshold tuning | ⏳ |
| 25 | End-to-end verification | ⏳ |

---

## 4. Completed Phases (1–5)

These are kept for history. Do not redo them; later phases port them where noted.

### Phase 1 — Monorepo Foundation & Scaffolding ✅
Bun workspaces (`apps/*`, `packages/*`), strict TS config, ESLint 9, Docker Compose (PostgreSQL 16, Redis 7), Python 3.11 venv for `services/ml-service`, `scripts/check-env.ps1`. Ports: api 3000, web 5173, ml 8000.
*Carry-over:* `check-env.ps1` must additionally check FFmpeg/ffprobe and, later, Playwright Chromium (Phase 21).

### Phase 2 — Shared Data Contracts (old scope) ✅ → superseded
Built `words`, `segments`, `transcript`, `translations` and `artifacts` contracts plus Pydantic mirrors and fixtures. **Phase 6 removes them** and introduces the Quran editor contracts.

### Phase 3 — Database Foundation & Health ✅
Drizzle client, `jobs` and `artifacts` tables, migrations, `JobRepository`, `GET /api/health` (DB + Redis).
*Carry-over:* Phase 8 replaces `artifacts` with `timelines` + `exports` and changes `jobs` columns.

### Phase 4 — Local Storage & Job Workspaces ✅
`StorageService` / `LocalStorageService` (traversal-safe, `createJobWorkspace`, `saveStream`, `cleanupJob`), Python `JobWorkspace`. Upload is stored as `data/jobs/{jobId}/input.<ext>`. Reused unchanged. Phase 16/22 add `detection.json` and `exports/{exportId}/` paths.

### Phase 5 — Media Upload & Job Creation ✅
`POST /api/jobs` multipart streaming upload, size/extension validation, `job_` IDs, `MediaDropzone` / `UploadForm`.
*Carry-over:* Phase 8 adds `surahHint`, restricts input to **video** containers, and updates job states.

---

## 5. Remaining Phases

---

### Phase 6 — Contract Port: Quran Editor Contracts

**Branch:** `farooq/quran-contracts`

**Read before implementing**
- `Data_contract.md`: **all** (this phase *is* the contract)
- `Folder_structure.md`: §3 (shared-types layout), §7 (only the `schemas/` line)

**Objective**
Replace the subtitle-era contracts with the Quran editor contracts in TypeScript and Pydantic, plus fixtures.

**Files / Modules**
- `packages/shared-types/src/*` (new: `quran.ts`, `ayah-segments.ts`, `timeline.ts`, `exports.ts`, `ml.ts`; rewrite `jobs.ts`, `media.ts`, `errors.ts`; delete `words.ts`, `segments.ts`, `transcript.ts`, `translations.ts`, `artifacts.ts`)
- `packages/shared-types/fixtures/*`, `tests/conformance.test.ts`
- `services/ml-service/app/schemas/*` (mirror; delete word/segment/transcript/translation/artifact)

**Tasks**
1. Implement `JobStatus`, `JobResponse`, `JobCreateInput`, `RedetectInput`, `JobWarning`, `MediaMetadata` (ms, width/height/fps).
2. Implement `GlyphRun`, `AyahSegmentKind`, `AyahSegment`, `QuranDetectionResult` (schemaVersion `"2.0"`), `SurahMeta`.
3. Implement `VisualStyleSettings` + `DEFAULT_VISUAL_STYLE`, `Timeline`, `TimelineUpdateInput`.
4. Implement `ExportStatus`, `ExportJobInput`, `ExportJobResponse`, `ExportArtifact`, `AnalyzeRequest`, `RenderExportRequest`, `MlTaskStatus`.
5. Add error codes and warnings from Data_contract §14.
6. Pydantic v2 mirrors with camelCase aliases. Validators enforce invariants §17 (sorted, non-overlap, glyph concatenation, ranges).
7. One JSON fixture per contract, shared by the TS conformance test and the Python schema tests.

**Testing**: `bun run typecheck`; TS conformance tests; pytest loads every fixture, round-trips camelCase, and rejects invalid ones (overlap, `endMs <= startMs`, surah 115, opacity > 0.9).

**Acceptance**
- [x] No old-scope types remain in either language.
- [x] Fixtures validate identically in TS and Python.
- [x] `apps/api` / `apps/web` compile against the new types (stub-fix the call sites that break).

**Depends on:** 1–5.

---

### Phase 7 — Local Quran Data Setup

**Branch:** `farooq/quran-data-setup`

**Read before implementing**
- `Quran_data.md`: **all**
- `Recitation_detection.md`: §6 (normalizer spec; it is implemented here and shared)
- `Folder_structure.md`: §2 (`scripts/`, `data/`), §8

**Objective**
Download, verify and build `data/quran/` (6,236 ayah records with glyph runs, normalized text, Saheeh International; 604 woff2 fonts; surahs) with a reproducible script.

**Files / Modules**
- `scripts/quran-data/manifest.json`, `scripts/setup-quran-data.ps1`
- `services/ml-service/scripts/build_quran_data.py`
- `services/ml-service/app/normalization/arabic.py` (`normalize_arabic`)
- `.gitignore` (add `data/quran/`)

**Tasks**
1. Write the manifest (URLs, filenames, sha256, licence). Support "already in `raw/`" for manual downloads.
2. Implement `normalize_arabic` exactly as in Recitation_detection §6, with thorough unit tests.
3. Parse the QPC v2 ayah-by-ayah glyphs and the word→page data, and build `glyphRuns`. Cross-check them against the ayah string.
4. Build `normalizedArabic` from the Imlaei/Uthmani Unicode script (never from the glyphs).
5. Clean the Saheeh English (Quran_data §5).
6. Convert fonts to woff2 (fontTools) into `fonts/qpc-v2/`.
7. Run the build validation in Quran_data §7. Write `build/ayahs.json`, `surahs.json`, `build-info.json`.

**Testing**: normalizer unit tests; a build-validation test on a small synthetic raw set; one manual full build. Check counts (114/6,236) and the spot checks (1:1 → p1, 114:6 → p604).

**Acceptance**
- [ ] One command builds `data/quran/` idempotently and offline once `raw/` exists.
- [ ] Every validation rule passes. Page-crossing ayahs are reported.
- [ ] `data/quran/` is gitignored. The manifest and scripts are committed.

**Depends on:** 6 (record shapes). Can run in parallel with 8–10.

---

### Phase 8 — Job Model Port: Upload with Surah Hint & DB Schema

**Branch:** `farooq/job-model-port`

**Read before implementing**
- `Backend.md`: §3 (states), §5 (create job), §14 (database)
- `Data_contract.md`: §3, §4, §6
- `Frontend.md`: §4 (upload page; Surah selector UI only, fed from a static stub until Phase 18)

**Objective**
Bring the merged upload slice and the DB in line with the new job model.

**Files / Modules**
- `apps/api/src/database/schema/{jobs,timelines,exports,index}.ts` (drop `artifacts.ts`), new migration
- `apps/api/src/modules/jobs/{jobs.service,jobs.controller,jobs.transitions,jobs.repository}.ts`
- `apps/api/src/middleware/upload.middleware.ts` (video containers only: mp4, mov, mkv, webm)
- `apps/web/src/features/upload/*` (+ `SurahSelect.tsx`), `apps/web/src/lib/api/jobs.ts`

**Tasks**
1. Migration: new `jobs` columns (`surah_hint`, `media_metadata`, `detection_reference`, `warnings`), drop `result_reference` / `completed_at`, create `timelines` and `exports`, drop `artifacts`.
2. New state machine with `ready_for_review` and the redetect edge, plus unit tests. **Done early (with Phase 6):** `jobs.transitions.ts` + tests already use the new states. `jobs.service.ts` still writes `result_reference` on `ready_for_review` until this migration adds `detection_reference`. The legacy `artifacts` table/schema is untyped and kept only until this migration drops it.
3. Parse and validate `surahHint` (1..114) from multipart.
4. Restrict uploads to video containers.
5. `SurahSelect` (searchable; "Detect automatically" by default).

**Testing**: transition-table unit tests; upload integration tests (with/without hint, invalid hint → 400, audio-only extension → 400); migration on a clean DB.

**Acceptance**
- [x] `POST /api/jobs` stores `surahHint` and returns `201 {jobId, status:"queued"}`.
- [x] The DB matches Backend §14. The old tables and columns are gone.

**Depends on:** 6.

---

### Phase 9 — Queue Infrastructure & Analysis Worker Shell

**Branch:** `farooq/analysis-queue`

**Read before implementing**
- `Backend.md`: §6 (analysis consumer), §12 (queue)
- `Architecture.md`: §4, §5

**Objective**
BullMQ `analysis` queue + consumer that walks the states with a **mock** ML client and ends in `ready_for_review`.

**Files / Modules**: `apps/api/src/queue/{queues.ts,producers/,consumers/analysis.consumer.ts}`, `jobs.service.ts`

**Tasks**
1. Create `analysis` (and an empty `export`) queues. The payload is `{jobId}`.
2. Enqueue after job creation.
3. Consumer: load the job, verify `queued`, drive the mock stages, persist each transition, end in `ready_for_review`.
4. Idempotency: duplicate delivery for a non-queued job is a no-op.
5. Bounded retries for transient errors only.

**Testing**: integration test with Redis: create → consumer → `ready_for_review`; duplicate-delivery test.

**Acceptance**
- [x] `POST /api/jobs` returns immediately. The worker progresses the job asynchronously.
- [x] No inconsistent state on duplicate delivery.

**Depends on:** 8.

---

### Phase 10 — Analysis Progress Polling UI ✅

**Branch:** `farooq/analysis-progress-ui`

**Read before implementing**
- `Frontend.md`: §3, §5, §13, §15
- `Data_contract.md`: §3, §14

**Objective**
`/jobs/:jobId` page polling `GET /api/jobs/:jobId` with a stage stepper. On `ready_for_review` it shows the "Editor" placeholder.

**Files / Modules**: `apps/web/src/app/` (router + TanStack Query), `features/jobs/{JobProgress,jobStageLabels}.tsx`, `lib/api/jobs.ts`; API `GET /api/jobs/:jobId` returns the new `JobResponse`.

**Tasks**
1. Return `JobResponse` (with `surahHint`, `media`, `warnings`, `error`).
2. Non-overlapping 3 s polling that stops on `ready_for_review` / `failed` / unmount.
3. Centralized stage labels (Frontend §5). Safe failed-state card.

**Testing**: polling-stop unit tests; mocked API integration (progress → ready, progress → failed).

**Acceptance**
- [x] The stepper reflects backend stages exactly, with no percentages.
- [x] Polling stops on terminal or review state.

**Depends on:** 9.

---

### Phase 11 — ML Service Foundation & Node↔Python Bridge ✅

**Branch:** `farooq/ml-bridge`

**Read before implementing**
- `Data_contract.md`: §13 (ML contracts), §14
- `Backend.md`: §13 (ML client)
- `Architecture.md`: §4 (start + poll pattern), §12 (model lifecycle)
- `Folder_structure.md`: §7 (`api/`, `tasks/`, `pipeline/`, `media/workspace.py`)

**Objective**
FastAPI `POST /v1/analysis` (202) + `GET /v1/analysis/{jobId}` backed by an in-process task registry running a stub pipeline, and the Node `MlServiceClient` replacing the mock.

**Files / Modules**: `services/ml-service/app/{api/analysis.py,api/health.py,tasks/,pipeline/analysis_pipeline.py,config/settings.py}`; `apps/api/src/clients/ml-service/*`, `analysis.consumer.ts`

**Tasks**
1. Task registry: start a background task per jobId, expose its stage, result or error. Reject a duplicate start.
2. Ref resolution: workspace-relative refs only (reject absolute paths and `..`).
3. Stub pipeline: emit each stage, return an empty valid `QuranDetectionResult`.
4. `MlServiceClient` (zod-validated), and a consumer that starts, polls and persists stages.
5. `/health` reports readiness (model/index flags are filled in by later phases).

**Testing**: pytest for the API and registry; Node client tests with a mocked HTTP server; one integration run Node→Python.

**Acceptance**
- [ ] Stages flow Python → Node → PostgreSQL → UI.
- [ ] No ML detail leaks into Node.

**Depends on:** 10.

---

### Phase 12 — Media Validation & Audio Extraction

**Branch:** `farooq/media-extraction`

**Read before implementing**
- `Recitation_detection.md`: §3
- `Data_contract.md`: §6 (MediaMetadata), §14 (error codes)
- `Export.md`: §5, last paragraph only (rotation/SAR: the probe must capture them now)

**Objective**
ffprobe validation and metadata (incl. displayed width/height after rotation, fps), then 16 kHz mono WAV extraction.

**Files / Modules**: `app/media/{ffprobe.py,ffmpeg.py,validator.py}`, `app/rendering/frame_size.py`, pipeline stages `validating_media`, `extracting_audio`

**Tasks**
1. Probe: video and audio streams, duration, codecs, fps, rotation side-data, SAR → displayed `width`/`height`.
2. Validate: has video, has audio (`MEDIA_HAS_NO_AUDIO`), duration > 0 and ≤ limit.
3. Extract the WAV asynchronously (subprocess, no shell).
4. Return `MediaMetadata` with the result.

**Testing**: fixtures for portrait phone video (rotated), landscape, no-audio, corrupt; WAV properties assert.

**Acceptance**
- [ ] Correct displayed dimensions for rotated videos.
- [ ] Bad media fails in `validating_media` with a safe code.

**Depends on:** 11.

---

### Phase 13 — VAD Speech Regions

**Branch:** `farooq/vad-regions`

**Read before implementing**
- `Recitation_detection.md`: §4, §10 (deps), §12 (testing)

**Objective**
silero-vad → `SpeechRegion[]` split on recitation pauses, with a max-length split.

**Files / Modules**: `app/vad/{interfaces.py,silero.py,regions.py}`, settings (VAD_* env), stage `detecting_speech`

**Tasks**
1. `VoiceActivityDetector` interface + silero implementation (loaded once).
2. Region building: min silence, min speech, padding, `REGION_MAX_MS` split at the deepest energy dip.
3. Pure region-building logic separated from the model, so it can be unit-tested with synthetic probabilities.

**Testing**: unit tests on synthetic speech-probability arrays; one opt-in real-audio test.

**Acceptance**
- [ ] No region exceeds `REGION_MAX_MS`. Thresholds come from config.

**Depends on:** 12.

---

### Phase 14 — Quranic ASR & Timestamps

**Branch:** `farooq/quran-asr`

**Read before implementing**
- `Recitation_detection.md`: §5 (incl. Timestamps), §9, §10

**Objective**
`QuranTranscriber` using `QURAN_ASR_MODEL` (default `tarteel-ai/whisper-base-ar-quran`) per region, with word timestamps (DTW) or the proportional fallback.

**Files / Modules**: `app/asr/{interfaces.py,transformers_whisper.py,timestamps.py}`, `requirements.txt` (torch CPU, transformers), stage `transcribing`

**Tasks**
1. Load the model once (`ML_DEVICE`). Transcribe each region independently with no prompt carry-over.
2. Word timestamps via `return_timestamps="word"`. Verify the alignment heads, and fall back to base-model heads or proportional timing.
3. Map to project-owned `AsrRegionResult`.
4. Record the model name for `QuranDetectionResult.asrModel`.

**Testing**: mapping tests with recorded outputs; proportional-fallback unit tests; opt-in slow test on a ~10 s clip (both base and tiny).

**Acceptance**
- [ ] The model can be switched via env without code changes.
- [ ] Every region yields text, plus word timings or an explicit null that the fallback handles.

**Depends on:** 13.

---

### Phase 15 — Non-Linear Ayah Matching

**Branch:** `farooq/ayah-matching`

**Read before implementing**
- `Recitation_detection.md`: §7 (all subsections), §8, §12, §13
- `Quran_data.md`: §8 (ML service: `QuranRepository` only)
- `Data_contract.md`: §8, §9

**Objective**
Turn `AsrRegionResult[]` into ordered `AyahSegment[]`, handling repeats, partial repeats, going back, multi-ayah regions, the Basmala and the Isti'adha.

**Files / Modules**: `app/quran/{repository.py,ngram_index.py,special_phrases.py}`, `app/matching/{retrieval.py,scoring.py,context_prior.py,window_split.py,merge.py,service.py}`, stage `matching_ayahs`

**Tasks**
1. `QuranRepository` loads `build/ayahs.json` once (`QURAN_INDEX_UNAVAILABLE` if missing), plus `basmala()`.
2. Special phrases first (the Isti'adha is checked before Quran matching).
3. 3-gram candidate retrieval (+ neighbours of the previous segment; `surahHint` filter).
4. RapidFuzz scoring + soft context prior (config weights). Thresholds → unmatched / low-confidence.
5. Multi-ayah window split with timestamp mapping.
6. Continuation merge vs. repeat detection. Timing bridging (`HOLD_GAP_MS`).
7. Attach glyphRuns and English from the repository. Fill diagnostics.

**Testing** (all with recorded ASR text fixtures, no model): linear; single repeat; partial repeat; jump back 2–3; Isti'adha not matched to 16:98; Basmala before a surah vs 1:1; 56:47 / 37:16 / 23:82 disambiguation with context; long ayah over 3 regions merges; unmatched noise skipped; output satisfies invariants.

**Acceptance**
- [ ] No monotonic assumption anywhere in the code.
- [ ] All scenario fixtures pass. The output validates as `QuranDetectionResult`.

**Depends on:** 7, 14.

---

### Phase 16 — Detection Persistence, Timeline API & Re-detect

**Branch:** `farooq/timeline-api`

**Read before implementing**
- `Backend.md`: §6, §7, §8, §11
- `Data_contract.md`: §5, §9, §11, §17

**Objective**
Persist the detection result into an editable timeline, expose `GET/PUT /timeline` with full validation, and `POST /redetect`.

**Files / Modules**: `apps/api/src/modules/timeline/*`, `analysis.consumer.ts`, `jobs.service.ts` (redetect), storage (`detection.json`)

**Tasks**
1. On result: validate, save `detection.json`, replace the timeline (`revision += 1`; `style.outputTarget` defaults from the media orientation: portrait → `instagram`, otherwise `youtube`), set warnings, → `ready_for_review`.
2. `GET /timeline`.
3. `PUT /timeline`: every rule in Data_contract §11 (revision, identity immutability, deletion by omission, bounds, ≥200 ms, no overlap, English text, `style.brandLogo` and `style.backgroundImage` validation), applied in one transaction with optimistic concurrency.
4. `POST /redetect`: allowed states, set the hint, → `queued`, enqueue.

**Testing**: one unit test per validation rule; 409 conflict; identity-tampering ignored or rejected; redetect replaces segments and bumps the revision; zero-segment result → warning.

**Acceptance**
- [ ] The client can only change timing, English, deletions and style.
- [ ] Concurrent saves never silently overwrite each other.

**Depends on:** 15 (or a fixture result), 8.

---

### Phase 17 — `packages/ayah-overlay` Shared Renderer

**Branch:** `farooq/ayah-overlay`

**Read before implementing**
- `Export.md`: §2, §3 (all subsections), §9 (package tests), §10
- `Data_contract.md`: §7, §8, §10
- `Quran_data.md`: §3 (why glyph runs / page fonts)
- `Folder_structure.md`: §4

**Objective**
Framework-free `renderAyahOverlay(root, payload)` built on an ordered `OverlayLayer` registry + CSS + auto-fit + font/image readiness, `BrandLogoSettings` contract delta in `@kaol/shared-types` + Pydantic, and a `dist/render.html` host for export.

**Files / Modules**: `packages/ayah-overlay/**`, `packages/shared-types/src/timeline.ts`, `services/ml-service/app/schemas/timeline.py`, root `package.json` workspace build

**Tasks**
1. Add `BrandLogoSettings` / `BrandLogoPosition` (default `{ enabled: false, logoRef: null, position: "top-right" }`) and `BackgroundImageSettings` (default `{ enabled: false, imageRef: null }`, Data_contract §10) to `VisualStyleSettings` in TS and Pydantic, with fixtures. Also add `OutputFormat`, `OutputTarget`, `OUTPUT_FRAMES` (instagram 1080×1920, youtube 1920×1080) and `VisualStyleSettings.outputTarget`, plus `TextPosition` / `VisualStyleSettings.textPosition` (`"middle" | "bottom"`, default `"middle"`), and change the export contracts to multi-artifact (`ExportJobResponse.formats/artifacts`, `ExportArtifact.format`, `RenderExportRequest.outputs`; Data_contract §10, §12, §13). The background image is **not** an `OverlayLayer` (it is a video-level stage, Export §6), so the package only carries the contract here.
2. Implement ordered `OverlayLayer` registry: `darkOverlayLayer`, `vignetteLayer`, `textBlockLayer` (Arabic glyph-run spans per page font, English uppercase/small-caps; placed in the middle or at the bottom per `style.textPosition`, with per-aspect bottom safe margins and clearance for a bottom-corner logo), and `brandLogoLayer` (4-corner positioning + `img.decode()` readiness).
3. Container-unit sizing (`cqmin` / `cqw`) including brand logo padding and max size, so the layout is resolution-independent.
4. Deterministic auto-fit for long ayahs.
5. `FontFace` registration from `fontBaseUrl`. Await readiness. `FONT_MISSING` on failure.
6. Bundle and select the English OFL font (with its licence).
7. Build `dist/render.html` exposing `window.kaolOverlay.render(payload)`.

**Testing**: Playwright screenshot snapshots at both output frames (1080×1920 and 1920×1080) and both text positions: short ayah, 2:282 at the bottom (grows upward, stays inside the frame), bottom text with a bottom-corner logo (no overlap), 2:282, a page-crossing ayah, basmala, all style combos, brand logo in all 4 corners.

**Acceptance**
- [ ] The same payload gives identical layout at 360 px and 1080 px (scaled).
- [ ] No React dependency. Missing fonts fail loudly.

**Depends on:** 6, 7 (fonts for tests).

---

### Phase 18 — Media Streaming, Fonts, Surahs & Brand Logo Assets

**Branch:** `farooq/media-font-delivery`

**Read before implementing**
- `Backend.md`: §4 (endpoint list), §10, §11, §17
- `Quran_data.md`: §8 (API + Web subsections)
- `Data_contract.md`: §10, §14, §15

**Objective**
`GET /api/jobs/:id/media` (HTTP Range), static QPC v2 fonts (whitelisted, immutable cache), `GET /api/quran/surahs`, `POST`/`GET /api/assets/brand-logo` (stored in `data/assets/logos/`), and `POST`/`GET /api/assets/background-image` (JPEG/PNG/WebP by magic bytes, ≤ `MAX_BACKGROUND_IMAGE_MB`, stored in `data/assets/backgrounds/`). Wire `SurahSelect` to the real endpoint.

**Files / Modules**: `apps/api/src/modules/{media,quran,assets}/*`, `main.ts`, `apps/web/src/lib/api/{quran,assets}.ts`

**Testing**: Range requests (206, bounds, invalid range); font whitelist rejects traversal and unknown names; logo and background-image upload/serve validation (MIME, magic bytes, size, traversal; SVG rejected for backgrounds); correct MIME types; surahs count 114.

**Acceptance**
- [ ] A `<video>` can seek the source. Fonts load in the browser with long caching.

**Depends on:** 7, 8.

---

### Phase 19 — Editor: Synced Preview & Style Panel

**Branch:** `farooq/editor-preview`

**Read before implementing**
- `Frontend.md`: §6, §7, §8, §16
- `Export.md`: §4 (preview rules)
- `Data_contract.md`: §10, §11 (Timeline shape only)

**Objective**
Editor page with a preview canvas in the chosen output frame (9:16 / 16:9, video centre-cropped with `object-fit: cover`), the overlay mounted via `ayah-overlay` over that canvas, active-segment sync, on-demand fonts, and the style panel (output format Instagram / YouTube / Both, text position Middle / Bottom, dark toggle + slider, vignette, blur, brand logo upload/toggle/4-corner position, and optional background image upload/toggle/remove).

**Files / Modules**: `apps/web/src/features/editor/{EditorPage.tsx,preview/*,style/*}`, `lib/api/timeline.ts`

**Tasks**
1. `usePreviewCanvasRect` (output-frame aspect box), `useVideoTime` (rVFC → timeupdate fallback), binary-search active segment. With `outputTarget: "both"`, a `9:16 | 16:9` preview switch (UI state only).
2. `<AyahOverlay>` thin wrapper (passes `brandLogoUrl` when enabled). **No layout or style logic in React.**
3. `useQpcFonts`: register the pages in the timeline, prioritizing current and next.
4. Style panel bound to the local draft style (incl. brand logo upload, toggle, and corner selector). CSS blur on the base element.
5. `<PreviewBackground>`: when `style.backgroundImage.enabled`, an `<img>` with `object-fit: cover` over the video content rect, under the overlay. The `<video>` keeps playing for audio and time sync; blur moves to the image (Frontend §7).

**Testing**: unit tests for the content-rect math and active-segment lookup; component test for the style panel; visual check in Chromium.

**Acceptance**
- [ ] The overlay changes exactly at segment boundaries and stays aligned when resizing.
- [ ] Switching Instagram / YouTube re-frames the preview immediately and is saved with the timeline.
- [ ] Style changes apply live.
- [ ] With a background image, the video picture is hidden but audio and sync keep working; the crop matches on portrait and landscape.

**Depends on:** 16, 17, 18.

---

### Phase 20 — Timeline Editing & Saving

**Branch:** `farooq/timeline-editor`

**Read before implementing**
- `Frontend.md`: §9, §10, §11
- `Data_contract.md`: §11 (server rules, to mirror client-side)
- `Backend.md`: §7 (error responses only)

**Objective**
Timeline track (zoom, playhead, seek), draggable segment edges with clamping and snapping, inspector (nudges ±100/±250 ms, set-to-playhead, English edit / reset, delete), keyboard shortcuts, undo/redo, debounced autosave with conflict handling, and the re-detect dialog.

**Files / Modules**: `apps/web/src/features/editor/{timeline/*,inspector/*}`, `features/jobs/RedetectDialog.tsx`

**Testing**: reducer unit tests (nudge, clamp, no-overlap, min duration, delete, undo/redo); autosave and 409 flow with a mocked API; redetect confirm → progress view.

**Acceptance**
- [ ] The client can't produce a timeline the server would reject (overlap, <200 ms).
- [ ] Edits survive reload. Conflicts are resolved explicitly.
- [ ] Ayah identity is not editable. Re-detect is available.

**Depends on:** 19.

---

### Phase 21 — Export Rendering (Playwright PNGs)

**Branch:** `farooq/export-render`

**Read before implementing**
- `Export.md`: §5, §8
- `Data_contract.md`: §13 (`RenderExportRequest`)
- `Quran_data.md`: §8 (Export renderer subsection)

**Objective**
`OverlayRenderer` in the ML service: lazily launched Chromium loads `ayah-overlay/dist/render.html` at the frame size, resolves `style.brandLogo.logoRef` (if enabled) to a workspace-safe `file://` URL, and writes `background.png` + one `seg_XXXX.png` per segment, **once per output format** (`overlays/{format}/`, frame = `OUTPUT_FRAMES[format]`).

**Files / Modules**: `services/ml-service/app/rendering/overlay_renderer.py`, `requirements.txt` (playwright), `scripts/check-env.ps1` (Chromium check), health (overlay bundle present)

**Testing**: render a 3-segment fixture for `"both"`; assert two PNG sets at 1080×1920 and 1920×1080 with alpha; compare against the Phase 17 snapshots.

**Acceptance**
- [ ] The PNGs are pixel-identical to the package snapshots for the same payload.
- [ ] A missing bundle or font fails with a safe code.

**Depends on:** 17, 12.

---

### Phase 22 — FFmpeg Composition, Export API & Export UI

**Branch:** `farooq/mp4-export`

**Read before implementing**
- `Export.md`: §6, §7
- `Backend.md`: §9
- `Frontend.md`: §12
- `Data_contract.md`: §12

**Objective**
The full export flow: API snapshot + `export` queue → ML `/v1/exports` (render → `ExportContext` + extensible `VideoFilterStage` pipeline [`CanvasFitStage` | `BackgroundImageStage`, `BlurFilterStage`, `OverlayCompositeStage`] → ffconcat → libx264, audio copy/AAC fallback), run once per output format → one artifact per format → per-format download. Plus the export panel in the editor.

**Output format** (Data_contract §10, §12): `CanvasFitStage` cover-crops the source to `OUTPUT_FRAMES[format]`. `"both"` = one export, two encodes, two artifacts (`output-instagram.mp4`, `output-youtube.mp4`); failure of either fails the export and removes partial outputs. Migrate the `exports` table (`output_reference` → `outputs`, `artifact` → `artifacts`, add `output_target`; Backend §14). `GET …/download/:format`. The export panel shows only the download button(s) for the produced format(s).

**Files / Modules**: `app/compositing/{context.py,ffconcat.py,filter_graph.py,encoder.py,stages/*}`, `app/api/exports.py`, `pipeline/export_pipeline.py`; `apps/api/src/modules/exports/*`, `queue/consumers/export.consumer.ts`; `apps/web/src/features/export/*`

**Background image** (Export §6, stage 0): `prepare_background_image()` with Pillow (EXIF orientation, RGB, pixel limit) → `background_source.png`; `BackgroundImageStage` adds a looped image input cut to the source duration, scales/centre-crops it to the source frame, and drops the source video stream from the graph (audio still mapped from the source). The source video file is never modified or deleted. Add `Pillow` to `requirements.txt`.

**Testing**: pure unit tests for the ffconcat builder, `FilterGraphBuilder`, and `VideoFilterStage` registration/chaining (blur on/off, background image on/off, image + blur, custom mock stage extensibility, gaps); background preparation (EXIF-rotated JPEG, portrait image on landscape video, oversized image → `INVALID_BACKGROUND_IMAGE`, missing file → `BACKGROUND_IMAGE_NOT_FOUND`); a background-image export keeps source dimensions, fps, duration and audio; cover-crop for portrait/landscape/rotated sources into both frames; a 5 s fixture export for each target (instagram → one 1080×1920 file, youtube → one 1920×1080 file, both → two files; fps, duration, audio stream present, frame vs PNG within tolerance); download of a format not in the export → 404; UI shows exactly one button for a single target and two for "both"; API preconditions (stale revision 409, in-progress 409, empty timeline 422); download headers.

**Acceptance**
- [ ] Each MP4 is exactly its platform frame (1080×1920 or 1920×1080), keeps the source fps and audio, and matches the preview for that format.
- [ ] Instagram or YouTube → one download; Both → two separate downloads.
- [ ] Exports snapshot the timeline. Later edits don't affect running exports.

**Depends on:** 20, 21.

---

### Phase 23 — Error Boundaries, Cleanup & Job Deletion

**Branch:** `farooq/errors-cleanup`

**Read before implementing**
- `Architecture.md`: §14, §15
- `Backend.md`: §12 (retries), §16, §17, §18
- `Data_contract.md`: §14
- `Frontend.md`: §15

**Objective**
Consistent error mapping (Python → Node → UI), bounded retries, `audio.wav` and `overlays/` cleanup, `DELETE /api/jobs/:id` (DB cascade + workspace), and structured logs.

**Testing**: every stage failure → `failed` with a safe code; no tracebacks or paths in responses; deletion removes the DB rows and the folder; temp files are gone after success.

**Acceptance**
- [ ] No hanging jobs or exports. All errors are safe and identify the stage and whether a retry is possible.

**Depends on:** 22.

---

### Phase 24 — Detection Evaluation & Threshold Tuning

**Branch:** `farooq/detection-eval`

**Read before implementing**
- `Recitation_detection.md`: §7.3 (weights/thresholds), §9, §11

**Objective**
Labelled clip set + runner + metrics (ayah-instance P/R, boundary error, wrong-surah rate with and without a hint, real-time factor) for whisper-base vs whisper-tiny. Set the default thresholds and weights via config.

**Files / Modules**: `services/ml-service/evaluation/detection/*`, `.env.example` defaults

**Acceptance**
- [ ] Results are recorded. Defaults are justified by the numbers and live in config only.

**Depends on:** 15 (can start once matching works; independent of the UI phases).

---

### Phase 25 — End-to-End Verification

**Branch:** `farooq/e2e-verification`

**Read before implementing**
- `Context.md`: "What 'Done' Looks Like"
- `Architecture.md`: §17
- `Export.md`: §9 (parity check)

**Objective**
Real recitation videos (portrait and landscape; with repeats and going back; with and without a hint; with and without a background image; each output target: Instagram, YouTube, Both) → detect → edit → export → visual review of the MP4 on a phone.

**Tasks**
1. Automated E2E: upload a short clip → `ready_for_review` → PUT an edit → export → download → ffprobe asserts.
2. Preview-vs-export parity screenshot check.
3. Manual review against the reference visual style.
4. README startup steps verified on a clean machine (incl. `setup-quran-data`).

**Acceptance**
- [ ] Every item of Context.md "What Done Looks Like" holds.

**Depends on:** 23, 24.

---

## 6. Dependency Map

```mermaid
flowchart TD
    P15d["Phases 1–5 (merged)"] --> P6["6 Contracts port"]
    P6 --> P7["7 Quran data setup"]
    P6 --> P8["8 Job model port"]
    P8 --> P9["9 Analysis queue"]
    P9 --> P10["10 Progress UI"]
    P10 --> P11["11 ML bridge"]
    P11 --> P12["12 Media + audio"]
    P12 --> P13["13 VAD"]
    P13 --> P14["14 Quran ASR"]
    P7 & P14 --> P15["15 Ayah matching"]
    P15 & P8 --> P16["16 Timeline API + redetect"]
    P6 & P7 --> P17["17 ayah-overlay package"]
    P7 & P8 --> P18["18 Media/fonts/surahs"]
    P16 & P17 & P18 --> P19["19 Editor preview + style"]
    P19 --> P20["20 Timeline editing"]
    P17 & P12 --> P21["21 Export rendering"]
    P20 & P21 --> P22["22 FFmpeg export + UI"]
    P22 --> P23["23 Errors + cleanup"]
    P15 --> P24["24 Detection evaluation"]
    P23 & P24 --> P25["25 E2E verification"]
```

Parallel tracks: **7** and **17** (data/rendering) can proceed alongside **8–14** (pipeline). **24** can run alongside the UI phases.

---

## 7. MVP Completion Definition

The MVP is complete when the user can:

1. upload a recitation video, optionally choosing a Surah
2. watch truthful stage progress through `ready_for_review`
3. get ayahs detected across all 6,236 ayahs, including repeats, partial repeats and going back, with the Basmala shown and the Isti'adha hidden
4. preview QPC v2 Arabic + Saheeh International over the video, in sync, placed in the middle or at the bottom, with the dark overlay (slider), vignette, blur toggles, optional brand logo in a chosen corner, and an optional background photo replacing the video picture (audio kept)
5. nudge or drag timings, edit English, delete false positives, re-detect with a Surah hint, and have edits saved safely
6. choose Instagram (9:16), YouTube (16:9) or Both, export MP4(s) at that platform frame with the original fps and audio, matching the preview, and download each produced version separately
7. do all of this locally, with no external Quran API or LLM at runtime

---

## 8. Deferred / Post-MVP

- fade in/out transitions between ayahs
- "fit with blurred fill" (instead of centre crop) when the source shape differs from the output shape; a manual crop position; more platform presets (1:1, 4:5)
- additional `VideoFilterStage` / `OverlayLayer` pipeline stages (e.g. `BorderFilterStage` for a frame/border around the video, color grading)
- user-adjustable typography (sizes, free positioning beyond middle/bottom, fonts), vignette/blur strength
- manual ayah reassignment in the timeline
- word-by-word highlighting
- additional translations or languages (another QUL translation keyed by `ayahKey`)
- CTC/phoneme forced alignment for tighter boundaries
- faster-whisper/CTranslate2 conversion of the Quran model
- GPU workers, remote object storage, auth / multi-user

---

## 9. Open Questions & Decisions

1. **Node↔Python progress**: *Resolved.* The ML service exposes `202` start + status polling (`Data_contract.md` §13). There are no callbacks.
2. **Queue**: *Resolved.* BullMQ + Redis. PostgreSQL holds state.
3. **Export text rendering**: *Resolved.* Headless Chromium renders `packages/ayah-overlay` to PNGs, and FFmpeg overlays them.
4. **Page-crossing ayahs**: *Resolved.* `glyphRuns` per page.
5. **Basmala / Isti'adha**: *Resolved.* Basmala shown as `kind:"basmala"`. Isti'adha, takbeer and unmatched audio are hidden.
6. **Upload file name**: *Resolved.* `data/jobs/{jobId}/input.<ext>` (as built in Phase 5). It is kept until the job is deleted.
7. **QUL download access**: *Open (Phase 7).* If downloads need sign-in, place the files in `data/quran/raw/` by hand. The script verifies them by checksum.
8. **Word timestamps from the Tarteel checkpoint**: *Open (Phase 14).* Verify the DTW alignment heads, otherwise fall back to proportional timing.
9. **English display font**: *Open (Phase 17).* Pick a self-hosted OFL font that suits uppercase/small-caps tracking.
10. **Background image**: *Resolved (2026-12-12).* An optional `style.backgroundImage` replaces the video picture at export with a `BackgroundImageStage` (looped still, cover-cropped to the source frame, source audio kept). The source video is kept, not replaced by "audio + image": it is still needed for preview playback, re-detect and later exports, and the user can switch back to the video background at any time. It is chosen in the editor style panel (live preview, changeable) rather than on the upload form, because it does not affect detection. Contract: Data_contract §10. Touches Phases 16, 17, 18, 19, 22, 25.
11. **Output format (Instagram / YouTube / Both)**: *Resolved (2026-12-12).* `style.outputTarget` (saved with the timeline, defaulted from the source orientation) sets a fixed frame: Instagram 1080×1920, YouTube 1920×1080. The video or background image is centre-cropped to cover it, in the preview (`object-fit: cover`) and in the export (`CanvasFitStage`). "Both" is one export with two artifacts and two download buttons; a single target shows one button. This replaces the old "keep the source resolution" rule; fps and audio are still preserved. Contract: Data_contract §10, §12, §13. Touches Phases 16, 17, 19, 21, 22, 25.
12. **Text position (Middle / Bottom)**: *Resolved (2026-12-12).* `style.textPosition`, default `"middle"`. Handled entirely inside `textBlockLayer` in `packages/ayah-overlay`, so the preview and export match without any FFmpeg change. `"bottom"` uses a fixed safe margin per frame shape (larger on 9:16 to clear Instagram's caption area) and moves up to clear a bottom-corner logo. Contract: Data_contract §10. Touches Phases 16 (validation), 17, 19.
