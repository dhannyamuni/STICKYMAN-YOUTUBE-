# Architecture Decisions

## 1. Pure MIT Canvas/SVG + FFmpeg + HarfBuzz Stack
- We keep our pure MIT Canvas/SVG + FFmpeg + Python Pango/Cairo/HarfBuzz (`scripts/render-harfbuzz-overlay.py` + `Noto Sans Tamil`) rendering pipeline rather than introducing Remotion.
- This preserves zero-license-restriction commercial exports, true Tamil conjunct shaping, and fast local rendering on CPU machines.

## 2. `skit.json` Contract (`schemas/skit.schema.json`, `schemaVersion: 1`)
- Canonical input specification for Shorts comedy skits (`exchange`, `interview`, `me-vs-me`, `pov-monologue`, `text-slam`).
- Cast members map directly to `data/characters.json` via `characterId`, keeping character rigs, props, and default voices decoupled from scripts.
- Every `beat.speaker` and `camera.focus` must reference a valid cast member ID; camera cuts (`wide`, `two_shot`, `medium`, `punch_in`, `close_up`, `ots`), listener reactions, and word-timed text cues (`slam`, `label`, `stamp`, `counter`) are compiled deterministically in `server/director.ts`.

## 3. `voice.json` Contract (`schemas/voice.schema.json`, `schemaVersion: 1`)
- Decouples TTS synthesis from video rendering by persisting per-line trimmed WAV audio under `outputs/<skitId>/voice/` and metadata in `outputs/<skitId>/voice.json`.
- Cache key is `SHA-256(provider | voiceId | rate | pitch | actingNote | line)`. Re-rendering or editing camera cuts/captions skips TTS synthesis when the cached audio file already exists.
- Each line stores `leadTrimMs`, `tailTrimMs`, `words[]`, and a deterministic `mouthEnvelope[]` extracted from 24 kHz mono s16le PCM RMS amplitude mapped to our 4 SVG mouth states (`closed`, `smile`, `talk_o`, `talk_wide`).
- `edge-tts` (`ta-IN-ValluvarNeural` default for Tamil) remains the primary free engine with 4-attempt backoff retry and Python fallback; `gemini-tts` (`gemini-3.8-flash-lite-tts` on `v1beta`) is available as an optional per-cast-member slot using `actingNote`.

## 4. 9:16 YouTube Shorts Safe-Area Bounds (1080×1920)
- `top >= 220px` (clears YouTube Shorts status bar and title chrome)
- `bottom <= 1520px` (clears channel handle, title, description, and sound ticker)
- `right <= 920px` (clears Like/Comment/Share/Remix action rail)
- Tamil captions should wrap to `<= 2` lines (estimated after stripping combining Tamil vowel marks) to keep HarfBuzz dark-pill backdrops compact inside the safe area.

## 5. Strict Export Integrity
- Both browser-driven (`server/render.ts`) and headless (`server/jobs.ts`, `server/videoProviders.ts`) MP4 renders write to `.tmp.mp4`, enforce YouTube H.264 High@L4.1 (`yuv420p`, `tv`/`bt709`, `SAR 1:1`, CFR) + 48 kHz stereo AAC (`alimiter=limit=0.95`), run `validateYoutubeMp4`, and atomically rename to `.mp4`.
- Client downloads verify `res.ok`, `Content-Type: video/mp4`, and `ftyp` magic bytes with `credentials: 'include'`.
