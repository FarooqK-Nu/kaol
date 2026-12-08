# KAOL — Quranic Recitation Video Editor

A personal web app that turns a Quran recitation video into a finished, styled video:

1. upload a recitation video (optionally choose the Surah)
2. KAOL detects every recited ayah, including repeats and going back, with a Quran-specific ASR model and a local 6,236-ayah index
3. each ayah is shown in authentic **QPC v2 Madinah Mushaf** script with the **Saheeh International** translation, over a darkened video (optional vignette and blur)
4. adjust timings and English wording in a timeline editor, or re-run detection with a Surah hint
5. export an **MP4** at the original resolution with the original audio. It looks exactly like the preview.

No translation model or LLM is involved. All Quran text comes from local QUL (Tarteel) data.

## Architecture

- **Frontend (`apps/web`)**: React + TypeScript + Vite + Tailwind CSS. Upload, synced preview, timeline editor, export.
- **Backend API (`apps/api`)**: Express + TypeScript + Bun + Drizzle ORM (PostgreSQL) + BullMQ (Redis).
- **ML Service (`services/ml-service`)**: Python 3.11 + FastAPI. FFmpeg, silero-vad, `tarteel-ai/whisper-base-ar-quran` (configurable via `QURAN_ASR_MODEL`), RapidFuzz ayah matching, Playwright/Chromium overlay rendering, FFmpeg MP4 export.
- **Shared packages**: `packages/shared-types` (TypeScript contracts), `packages/ayah-overlay` (the overlay renderer shared by preview and export).
- **Local data**: `data/quran/` (QPC v2 glyphs, 604 page fonts, Saheeh International, search index). Gitignored and built by a setup script.
- **Infrastructure**: PostgreSQL 16 and Redis 7 via Docker Compose.

See [Docs/](Docs) for the full specification.

---

## Prerequisites

1. **Bun** v1.4.0+
2. **Python** 3.11
3. **Docker Desktop** v29.0+ (WSL 2 backend)
4. **FFmpeg / ffprobe** on `PATH`
5. **Playwright Chromium** for export (`python -m playwright install chromium` in the ML-service venv)

---

## Getting Started

### 1. Verify Environment
```powershell
powershell -ExecutionPolicy Bypass -File scripts/check-env.ps1
```

### 2. Start Infrastructure
```powershell
docker compose up -d
```

### 3. Install Workspace Dependencies
```powershell
bun install
```

### 4. Build Local Quran Data (once)
```powershell
powershell -ExecutionPolicy Bypass -File scripts/setup-quran-data.ps1
```
This downloads or locates the QUL assets listed in `scripts/quran-data/manifest.json`, verifies them, and builds `data/quran/`. QUL downloads may need a sign-in: if a file is missing, the script names it; download it by hand into `data/quran/raw/` and re-run (add `-offline` to skip downloads).

### 5. Run Development Servers
- **Backend API**: `bun run dev:api` (http://localhost:3000)
- **Analysis Worker**: `bun run dev:worker` (separate BullMQ worker process)
- **Frontend Web**: `bun run dev:web` (http://localhost:5173)
- **ML Service**: `bun run dev:ml` (http://localhost:8000)

---

## Validation Commands

- Typecheck: `bun run typecheck`
- Lint: `bun run lint`
- Build: `bun run build`
- Tests: `bun run test`

---

## Attribution

Quran script (QPC v2 glyphs and fonts) and the Saheeh International translation come from [QUL by Tarteel](https://qul.tarteel.ai). ASR model: [`tarteel-ai/whisper-base-ar-quran`](https://huggingface.co/tarteel-ai/whisper-base-ar-quran).
