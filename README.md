# Stickman Video Director

A self-hosted web studio that turns any script or topic into a finished 1080p MP4 stickman, whiteboard, retro CRT, or coastal anime-stickman explainer video—with free local rendering, Microsoft Edge neural voiceover, rigged Village Cast SVG characters, and optional cloud AI integrations.

## Key Features

- **Procedural Canvas & Coastal Anime-Stickman Modes**:
  1. **Whiteboard Animation** — stroke-by-stroke hand-drawn black ink on textured paper with an animated marker nib.
  2. **Classic Stickman B&W** — high-contrast articulated rig with smooth limb interpolation, blinking eyes, and lip-sync mouth states.
  3. **Retro CRT / Minimal Line Art** — phosphor charcoal stage with scanlines, radial vignette, film grain, and animated stickman layers.
  4. **Cinematic Anime-Stickman (AI Video)** — pairs 6 clean `1920×1080` painted Mediterranean coastal backgrounds (`/assets/backgrounds/`) with deterministic SVG rigs and optional AI video providers (`mock`, `veo`, `fal`, `replicate`, `kling`).
- **Dual LLM Storyboard Router**:
  - Routes storyboard, script, and visual-prompt tasks across **Ollama** (local `http://127.0.0.1:11434` or Ollama Cloud via `OLLAMA_API_KEY`) and **Google Gemini API** (via `GEMINI_API_KEY` using `@google/genai`), with automatic fallback to a deterministic offline rule-based parser.
  - Default local Ollama model: `qwen2.5:3b-instruct` (lightweight and fast for structured JSON on CPU).
- **Character Library & Rigged Village Cast**:
  - 10 built-in coastal Village Cast inline SVG rigs (`src/characters/cast/`) backed by `data/characters.json` and `/api/characters` CRUD/reference-image endpoints (plus reference sheets in `public/assets/aistudio/`).
  - Locked baseline alignment (`y=320` rig viewBox), deterministic motion across timestamps, `flipX` facing support, and 4 lip-sync mouth states (`closed`, `smile`, `talk_o`, `talk_wide`).
- **Fountain Square Comedy Roundtable**:
  - Built-in real-time multi-character animated comedy roundtable (`Roundtable` tab) staged in Fountain Square with 6 Village Cast rigs, timed dialogue beats, and live lip-sync/reaction states.
- **Free Voiceover & Tamil/HarfBuzz Captions**:
  - Uses Node.js `node-edge-tts` as the primary Microsoft Edge TTS engine (with word-level timestamps and `.srt`/`.vtt` export), plus optional Python `scripts/edge_tts_helper.py` fallback.
  - Supports **HarfBuzz/Pango Tamil caption shaping** via both browser Canvas PNG overlays (`overlayPngs`) and server-side `scripts/render-harfbuzz-overlay.py` (`libcairo`, `libpango-1.0`, `libpangocairo-1.0`, `libgobject-2.0`, and `Noto Sans Tamil`), with **Dark Pill**, **Gradient Scrim**, and **Ink Outline** backdrop styles.
- **Atomic 1080p MP4 Rendering**:
  - Writes to `.part.mp4` and renames to `.mp4` only on FFmpeg success so interrupted renders never corrupt `/outputs`.
  - Mixes optional background music (`/assets/bgm/`) with sidechain auto-ducking and SFX cues (`/assets/sfx/`).
- **Built-in Diagnostics & QA**:
  - `bun run doctor` verifies Node.js, `edge-tts`, Python (optional), FFmpeg, and Ollama connectivity.
  - `bun run qa:check` validates backgrounds, EN/TA TTS, captions & UTF-8 Tamil shaping, all 10 SVG rigs, determinism, lip-sync, runtime fetch safety, and an end-to-end 1080p FFmpeg smoke render.

## Prerequisites

- **Bun** 1.2+ (recommended; lockfile is `bun.lock`) — or **Node.js** 18+ with `npm`
- **FFmpeg** & **ffprobe** (available on your `PATH`)
- **Ollama** (optional, for local AI storyboarding; pull `qwen2.5:3b-instruct`)
- **Python 3.9+** (optional, only needed for `scripts/edge_tts_helper.py` fallback or server-side `scripts/render-harfbuzz-overlay.py` — see [`requirements.txt`](./requirements.txt))

## Quick Setup

1. **Install dependencies** (uses `bun.lock`):
   ```bash
   bun install
   ```
   *(If you prefer npm, `npm install` also works.)*

2. **Configure environment variables**:
   ```bash
   cp .env.example .env.local
   ```
   Key variables in `.env.example`:
   - `PORT` — Express/Vite server port (default `3000`).
   - `APP_URL` — App runtime URL (default `http://localhost:3000`).
   - `OLLAMA_BASE_URL` — Local Ollama endpoint (default `http://127.0.0.1:11434`).
   - `OLLAMA_MODEL` — Default local model (default `qwen2.5:3b-instruct`).
   - `OLLAMA_API_KEY` — Optional key for Ollama Cloud (`https://ollama.com/api`).
   - `GEMINI_API_KEY` — Optional Google Gemini API key for dual LLM routing and Veo video generation.
   - `EDGE_TTS_VOICE` — Optional default Edge TTS neural voice (default `en-US-AndrewNeural`).
   - `VIDEO_PROVIDER` — AI video mode backend: `mock` (default, $0 local Ken Burns) | `veo` | `fal` | `replicate` | `kling`.
   - `FAL_KEY`, `FAL_VIDEO_MODEL` — Optional fal.ai credentials and model ID.
   - `REPLICATE_API_TOKEN`, `REPLICATE_VIDEO_MODEL` — Optional Replicate credentials and model ID.
   - `KLING_API_KEY`, `KLING_API_BASE` — Optional Kling credentials and API base URL.

3. **Run the environment doctor**:
   ```bash
   bun run doctor
   ```

4. **Optional: pull the default local Ollama model**:
   ```bash
   ollama pull qwen2.5:3b-instruct
   ```

5. **Optional: install Python fallback & HarfBuzz/Tamil system libraries**:
   ```bash
   python3 -m pip install -r requirements.txt
   ```
   See comments in [`requirements.txt`](./requirements.txt) for Cairo/Pango/GLib and `Noto Sans Tamil` installation commands on Linux, macOS, and Windows.

6. **Optional: add custom audio or background assets**:
   - Background music (`.mp3`, `.wav`, `.ogg`, `.m4a`, `.aac`) → `/assets/bgm/`
   - Sound effects → `/assets/sfx/`
   - Coastal backgrounds (`.png`, `.jpg`, `.jpeg`, `.webp`) → `/assets/backgrounds/`

7. **Start the studio**:
   ```bash
   bun run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

## Directory Highlights

- `server.ts` & `server/` — Express API server, LLM router (`server/llm/`), Edge TTS (`server/tts.ts`), Character Library (`server/characters.ts`), video provider assembly (`server/videoProviders.ts`), and FFmpeg rendering (`server/render.ts`).
- `scripts/` — `doctor.ts`, `qa-check.mjs`, `edge_tts_helper.py`, and `render-harfbuzz-overlay.py`.
- `data/characters.json` — Persistent Village Cast & custom character definitions served at `/api/characters`.
- `public/assets/aistudio/` — Bundled character sheet and storyboard reference images referenced by `data/characters.json` and `src/shared/village.ts`:
  - `Gemini_Generated_Image_1268a5cb515425c9_79b034ec.png` (character reference sheet)
  - `Gemini_Generated_Image_0fdc079dd8c2f029_7e9ee7ef.png` (storyboard reference frame)
- `src/characters/` — 10 deterministic inline SVG Village Cast rigs.
- `src/engine/` — Procedural Canvas renderer, poses, props, and Web Audio preview.
- `src/lib/llm/` — Shared LLM presets, JSON schemas, offline parser, and token/cost estimator.

## Scripts

- `bun run dev` — Start the Vite + Express studio server on `http://localhost:3000`
- `bun run start` — Run the studio server (`tsx server.ts`)
- `bun run build` — Build the production frontend bundle (`vite build`)
- `bun run lint` — Type-check client, server, and scripts (`tsc --noEmit`)
- `bun run doctor` — Check Node.js, Edge TTS, Python (optional), FFmpeg, and Ollama status
- `bun run qa:check` — Run the automated end-to-end QA suite and write `/outputs/qa-check-test.mp4`
- `bun run clean` — Remove `dist`, `server.js`, and `tmp-renders`

## Production Checklist

For reliable daily YouTube Shorts generation and downstream automation (e.g., an **n8n** YouTube upload workflow):

1. **Recommended Environment Variables (`.env.local` or runtime secrets)**:
   - `PORT=3000` and `NODE_ENV=production`
   - `OLLAMA_BASE_URL=http://127.0.0.1:11434` and `OLLAMA_MODEL=qwen2.5:3b-instruct`
   - `GEMINI_API_KEY=...` (recommended backup so malformed/truncated local JSON or offline Ollama falls back cleanly to Gemini)
   - `EDGE_TTS_VOICE=en-US-AndrewNeural` (or a Tamil voice such as `ta-IN-ValluvarNeural`)
   - `VIDEO_PROVIDER=mock` for $0 local rendering (or set `FAL_KEY` / `REPLICATE_API_TOKEN` / `KLING_API_KEY` for cloud video clips)
2. **System Libraries & Tamil Fonts**:
   - Ensure `ffmpeg` and `ffprobe` are on `PATH`.
   - For Tamil Shorts captions, install Cairo/Pango/GLib + `Noto Sans Tamil`:
     - Debian/Ubuntu: `sudo apt-get install -y ffmpeg libcairo2 libpango-1.0-0 libpangocairo-1.0-0 libglib2.0-0 fonts-noto-core fontconfig && fc-cache -fv`
     - macOS: `brew install ffmpeg cairo pango glib font-noto-sans-tamil`
   - Run `bun run doctor` before scheduling automated runs; verify `ffmpeg`, `ffprobe`, `edge-tts`, and writable `outputs/` & `tmp-renders/` all report `[PASS]`.
3. **Temp Disk Hygiene & Export Limits**:
   - Stale `tmp-renders/render-*` folders and old TTS temp clips older than 24 hours are automatically pruned on server startup and before each new render session, as well as immediately on cancelled/failed exports.
   - `/api/render/:id/frames` accepts up to `80mb` per batch, and the client dynamically chunks lossless PNG frames (max 3 frames or ~16 MB per request) so 60s `1080×1920` Shorts upload reliably without HTTP 413 or timeout errors.
4. **Output Artifacts for Automation (`outputs/` & `/api/render/:id/finish`)**:
   - Every completed export writes four atomic companion files inside `outputs/`:
     - `<slug>-<quality>-<ts>.mp4` — H.264/AAC video with `+faststart`
     - `<slug>-<quality>-<ts>.srt` and `.vtt` — synced subtitle tracks
     - `<slug>-<quality>-<ts>.json` — structured manifest containing `outputPath`, `srtPath`, `vttPath`, `metaPath`, `durationSec`, `width`, `height`, `resolution`, `fps`, `sizeBytes`, and `warnings`
   - The `POST /api/render/:id/finish` response returns the same structured fields directly for immediate consumption by n8n or webhook pipelines.

## License

MIT — see [LICENSE](./LICENSE).
