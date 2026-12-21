# Stickman Video Director

A 100% self-hosted, localhost web studio inspired by `doorlessai/stickman-video-director` that turns any script or topic into a finished 1080p MP4 stickman, whiteboard, or retro CRT explainer video—with **$0 mandatory image or video API costs**.

## What You Get

- **3 Pure-Code Procedural Canvas Styles**:
  1. **Whiteboard Animation** — stroke-by-stroke hand-drawn black ink on textured paper with an animated marker nib.
  2. **Classic Stickman B&W** — high-contrast white articulated rig on obsidian canvas with smooth limb interpolation, blinking eyes, and 3-state mouth sync (`closed` / `half` / `open`).
  3. **Retro CRT / Minimal Line Art** — phosphor charcoal stage with subtle scanlines, radial glass vignette, film grain, and animated stickman layers.
- **Local Storyboard Generation**: Uses **Ollama local models only** (100% local, zero cloud LLM calls).
- **Free Voiceover & Word-Level Timestamps**: Uses local `edge-tts` with selectable neural voices and speaking speeds to generate synced MP3 narration and downloadable `.srt` / `.vtt` subtitle files.
- **Deterministic 1080p MP4 Rendering**: Captures frames directly from the exact browser HTML5 Canvas preview engine (`1920x1080` for `16:9` or `1080x1920` for `9:16`) and encodes them locally with **FFmpeg**, mixing auto-ducked background music from `/assets/bgm` and SFX cues from `/assets/sfx` into `/outputs`.
- **Local Setup Doctor**: Run `npm run doctor` to verify Node.js, Python, `edge-tts`, `ffmpeg`, and Ollama with exact install commands for anything missing.

## Prerequisites

Install these free tools on your local machine:

- **Node.js** 18+
- **Python** 3.9+
- **edge-tts** (`pip install edge-tts`)
- **FFmpeg** (available on your `PATH`)
- **Ollama** (optional, required for automatic local AI storyboarding; you can always split scripts manually without it)

## Step-by-Step Localhost Setup

1. **Install JavaScript dependencies**:
   ```bash
   npm install
   ```

2. **Create your local environment file**:
   ```bash
   cp .env.example .env.local
   ```
   Defaults use local Ollama only (`OLLAMA_BASE_URL=http://127.0.0.1:11434`, `OLLAMA_MODEL=llama3.1`) with **no cloud LLM providers**.

3. **Run the environment check**:
   ```bash
   npm run doctor
   ```
   Follow any install commands shown if `edge-tts`, `ffmpeg`, Python, or Ollama are missing.

4. **Pull a local Ollama model (optional, for AI storyboarding)**:
   ```bash
   ollama pull llama3.1
   ```

5. **Drop in your own audio (optional)**:
   - Background music (`.mp3`, `.wav`, `.ogg`, `.m4a`) -> `/assets/bgm/`
   - Sound effects (`.mp3`, `.wav`, `.ogg`, `.m4a`) -> `/assets/sfx/`

6. **Start the studio**:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

## Quick Workflow

1. Paste a script or enter a topic in the **Left Panel**, pick `16:9` or `9:16`, target duration (`30s` / `60s` / `180s`), and visual style.
2. Click **Generate Storyboard** (Ollama local) or **Split Script Manually** to build timed scenes.
3. Click any scene block on the **Timeline** to tweak narration, stickman pose/expression, prop, camera motion, and SFX cue. Use **Preview Scene** to loop a single 5–10s block.
4. In the **Right Panel**, choose an `edge-tts` voice and speed and click **Generate Voiceover**. Download `.srt` / `.vtt` anytime.
5. Select a BGM track with **Auto-ducking** enabled, then click **Render 20s Preview** or **Render Full 1080p MP4**. Finished videos save to `/outputs` and appear in the **Renders** tab.

## Scripts

- `npm run dev` — Start the Vite + Express studio server on `http://localhost:3000`
- `npm run doctor` — Check Node.js, Python, `edge-tts`, `ffmpeg`, and Ollama status
- `npm run build` — Build the production frontend bundle
- `npm run lint` — Type-check TypeScript files

## License

MIT — see [LICENSE](./LICENSE).
