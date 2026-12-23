import dotenv from 'dotenv';
dotenv.config({ path: '.env.local', override: true });
dotenv.config();

import express from 'express';
import fs from 'fs';
import path from 'path';
import {
  ALLOWED_AUDIO_EXTENSIONS,
  ALLOWED_IMAGE_EXTENSIONS,
  ASSETS_BACKGROUNDS_DIR,
  ASSETS_BGM_DIR,
  ASSETS_CHARACTERS_DIR,
  ASSETS_SFX_DIR,
  ensureStudioDirectories,
  OUTPUTS_DIR,
  safeResolveInside,
  sanitizeFilename,
  TEMP_TTS_DIR,
} from './server/paths.ts';
import {
  deleteCharacter,
  duplicateCharacter,
  getCharacterLibrary,
  saveCharacterReferenceImage,
  upsertCharacter,
} from './server/characters.ts';
import { runDoctorChecks } from './server/doctor.ts';
import { discoverAllModels, pingSelectedModels } from './server/llm/router.ts';
import { generateSkitFromPremise, generateStoryboard, regenerateSingleScene } from './server/storyboard.ts';
import { getHeadlessJob, queueHeadlessRenderJob } from './server/jobs.ts';
import {
  computeVoiceCacheKey,
  getAvailableEdgeVoices,
  synthesizeScenesWithEdgeTts,
  synthesizeVoicePreview,
} from './server/tts.ts';
import {
  appendRenderFrames,
  cancelRenderSession,
  cleanupStaleTempRenders,
  deleteOutput,
  finalizeRenderSession,
  getRenderStatus,
  listOutputs,
  startRenderSession,
} from './server/render.ts';
import {
  assembleAiVideoProject,
  generateSceneAiClip,
  getProjectClipsDir,
  getVideoProviderInfo,
} from './server/videoProviders.ts';
import {
  type SkitDocument,
  type SkitTemplateId,
  type VoiceDocument,
  validateSkitDocument,
} from './src/shared/skit.ts';
import type { LocalAudioAsset } from './src/shared/types.ts';

ensureStudioDirectories();
cleanupStaleTempRenders(24);

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

// Higher body limit specifically for batched 1080x1920 lossless PNG frame uploads
app.use('/api/render/:id/frames', express.json({ limit: '80mb' }));
app.use(express.json({ limit: '35mb' }));

// ── Health check endpoint (for production readiness probes) ──────────────────
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    env: process.env.NODE_ENV === 'production' ? 'production' : 'development',
    uptimeSec: Math.round(process.uptime()),
  });
});

function listAudioBucket(dir: string, bucket: 'bgm' | 'sfx'): LocalAudioAsset[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => ALLOWED_AUDIO_EXTENSIONS.has(path.extname(f).toLowerCase()))
    .sort()
    .map((filename) => {
      const full = path.join(dir, filename);
      const stat = fs.statSync(full);
      return {
        filename,
        sizeBytes: stat.size,
        url: `/api/assets/${bucket}/${encodeURIComponent(filename)}`,
      };
    });
}

function listBackgroundBucket(): LocalAudioAsset[] {
  if (!fs.existsSync(ASSETS_BACKGROUNDS_DIR)) return [];
  return fs
    .readdirSync(ASSETS_BACKGROUNDS_DIR)
    .filter((f) => ALLOWED_IMAGE_EXTENSIONS.has(path.extname(f).toLowerCase()))
    .sort()
    .map((filename) => {
      const full = path.join(ASSETS_BACKGROUNDS_DIR, filename);
      const stat = fs.statSync(full);
      return {
        filename,
        sizeBytes: stat.size,
        url: `/api/assets/backgrounds/${encodeURIComponent(filename)}`,
      };
    });
}

function sendFileWithRange(
  req: express.Request,
  res: express.Response,
  filePath: string,
  contentType: string,
  opts?: { downloadFilename?: string; cacheControl?: string },
): void {
  const stat = fs.statSync(filePath);
  const total = stat.size;
  const range = req.headers.range;
  const commonHeaders: Record<string, string | number> = {
    'Accept-Ranges': 'bytes',
    'Content-Type': contentType,
  };
  if (opts?.cacheControl) {
    commonHeaders['Cache-Control'] = opts.cacheControl;
  }
  if (opts?.downloadFilename) {
    const safeDownload = sanitizeFilename(opts.downloadFilename);
    commonHeaders['Content-Disposition'] =
      range && req.query.download !== '1'
        ? `inline; filename="${safeDownload}"`
        : `attachment; filename="${safeDownload}"`;
  }

  const pipeStream = (stream: fs.ReadStream) => {
    req.on('close', () => {
      if (!stream.destroyed) stream.destroy();
    });
    stream.on('error', (err) => {
      console.error(`[stream] Error streaming ${filePath}:`, err.message);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Failed to read output file.' });
      } else {
        res.destroy(err);
      }
    });
    stream.pipe(res);
  };

  if (range) {
    const match = range.match(/bytes=(\d+)-(\d*)/);
    if (!match) {
      res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
      return;
    }
    const start = Number(match[1]);
    const end = match[2] ? Math.min(total - 1, Number(match[2])) : total - 1;
    if (!Number.isFinite(start) || !Number.isFinite(end) || start >= total || start > end) {
      res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
      return;
    }
    res.writeHead(206, {
      ...commonHeaders,
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'Content-Length': end - start + 1,
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    pipeStream(fs.createReadStream(filePath, { start, end }));
  } else {
    res.writeHead(200, {
      ...commonHeaders,
      'Content-Length': total,
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    pipeStream(fs.createReadStream(filePath));
  }
}

// ── Doctor / environment status ──────────────────────────────────────────────
app.get('/api/doctor', async (_req, res) => {
  try {
    const report = await runDoctorChecks();
    res.json(report);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Doctor check failed.' });
  }
});

// ── AI Model Router (Ollama local/cloud + Google Gemini API) ─────────────────
app.post('/api/llm/models', async (req, res) => {
  try {
    const { ollamaBaseUrl, useOllamaCloud = false } = req.body || {};
    const report = await discoverAllModels({
      ollamaBaseUrl: typeof ollamaBaseUrl === 'string' ? ollamaBaseUrl : undefined,
      useOllamaCloud: Boolean(useOllamaCloud),
    });
    res.json(report);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Model discovery failed.' });
  }
});

app.post('/api/llm/ping', async (req, res) => {
  try {
    const report = await pingSelectedModels(req.body?.routerSettings);
    res.json(report);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Health check failed.' });
  }
});

app.post('/api/llm/regenerate-scene', async (req, res) => {
  try {
    const {
      topic = '',
      aspectRatio = '16:9',
      targetScene,
      sceneIndex = 0,
      totalScenes = 1,
      prevNarration,
      nextNarration,
      instruction,
      selectedCastIds,
      routerSettings,
    } = req.body || {};
    if (!targetScene || typeof targetScene !== 'object') {
      res.status(400).json({ error: 'Missing targetScene payload.' });
      return;
    }
    const result = await regenerateSingleScene({
      topic: String(topic),
      aspectRatio: aspectRatio === '9:16' ? '9:16' : '16:9',
      targetScene,
      sceneIndex: Math.max(0, Number(sceneIndex) || 0),
      totalScenes: Math.max(1, Number(totalScenes) || 1),
      prevNarration: typeof prevNarration === 'string' ? prevNarration : undefined,
      nextNarration: typeof nextNarration === 'string' ? nextNarration : undefined,
      instruction: typeof instruction === 'string' ? instruction : undefined,
      selectedCastIds: Array.isArray(selectedCastIds) ? selectedCastIds.map(String) : undefined,
      routerSettings: routerSettings && typeof routerSettings === 'object' ? routerSettings : undefined,
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Scene regeneration failed.' });
  }
});

// ── Storyboard generation (Unified Ollama + Gemini Router) ───────────────────
app.post('/api/storyboard', async (req, res) => {
  try {
    const {
      topic = '',
      script = '',
      aspectRatio = '16:9',
      targetDurationSec = 30,
      ollamaModel,
      selectedCastIds,
      routerSettings,
    } = req.body || {};
    const result = await generateStoryboard({
      topic: String(topic),
      script: String(script),
      aspectRatio: aspectRatio === '9:16' ? '9:16' : '16:9',
      targetDurationSec: Number(targetDurationSec) || 30,
      ollamaModel: typeof ollamaModel === 'string' ? ollamaModel : undefined,
      selectedCastIds: Array.isArray(selectedCastIds) ? selectedCastIds.map(String) : undefined,
      routerSettings: routerSettings && typeof routerSettings === 'object' ? routerSettings : undefined,
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Storyboard generation failed.' });
  }
});

// ── Village Cast Character Library (/data/characters.json) ───────────────────
app.get('/api/characters', (_req, res) => {
  try {
    res.json(getCharacterLibrary());
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load characters.' });
  }
});

app.post('/api/characters', (req, res) => {
  try {
    const created = upsertCharacter(req.body || {});
    res.json({ ok: true, character: created, library: getCharacterLibrary() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create character.' });
  }
});

app.put('/api/characters/:id', (req, res) => {
  try {
    const updated = upsertCharacter(req.body || {}, req.params.id);
    res.json({ ok: true, character: updated, library: getCharacterLibrary() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update character.' });
  }
});

app.post('/api/characters/:id/duplicate', (req, res) => {
  try {
    const copy = duplicateCharacter(req.params.id);
    res.json({ ok: true, character: copy, library: getCharacterLibrary() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to duplicate character.' });
  }
});

app.delete('/api/characters/:id', (req, res) => {
  try {
    const deleted = deleteCharacter(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Character not found.' });
      return;
    }
    res.json({ ok: true, library: getCharacterLibrary() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to delete character.' });
  }
});

app.post('/api/characters/:id/reference', (req, res) => {
  try {
    const { filename, base64Data } = req.body || {};
    if (typeof filename !== 'string' || typeof base64Data !== 'string') {
      res.status(400).json({ error: 'Missing filename or image data.' });
      return;
    }
    const updated = saveCharacterReferenceImage(req.params.id, filename, base64Data);
    res.json({ ok: true, character: updated, library: getCharacterLibrary() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Reference upload failed.' });
  }
});

app.get('/api/assets/characters/:filename', (req, res) => {
  const filePath = safeResolveInside(ASSETS_CHARACTERS_DIR, req.params.filename);
  if (!filePath || !fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Character reference image not found.' });
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const mime =
    ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.webp' ? 'image/webp' : 'image/png';
  res.setHeader('Cache-Control', 'public, max-age=3600');
  sendFileWithRange(req, res, filePath, mime);
});

app.get('/api/assets/backgrounds/:filename', (req, res) => {
  const filePath = safeResolveInside(ASSETS_BACKGROUNDS_DIR, req.params.filename);
  if (!filePath || !fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Background image not found.' });
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const mime =
    ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.webp' ? 'image/webp' : 'image/png';
  res.setHeader('Cache-Control', 'public, max-age=3600');
  sendFileWithRange(req, res, filePath, mime);
});

app.post('/api/assets/backgrounds/upload', (req, res) => {
  const { filename, base64Data } = req.body || {};
  if (typeof filename !== 'string' || typeof base64Data !== 'string') {
    res.status(400).json({ error: 'Missing filename or image data.' });
    return;
  }
  const safeName = sanitizeFilename(filename);
  const ext = path.extname(safeName).toLowerCase();
  if (!ALLOWED_IMAGE_EXTENSIONS.has(ext)) {
    res.status(400).json({ error: 'Supported background formats: .png, .jpg, .jpeg, .webp' });
    return;
  }
  const target = safeResolveInside(ASSETS_BACKGROUNDS_DIR, safeName);
  if (!target) {
    res.status(400).json({ error: 'Invalid filename.' });
    return;
  }
  const cleaned = base64Data.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
  const buf = Buffer.from(cleaned, 'base64');
  if (buf.length === 0) {
    res.status(400).json({ error: 'Empty image payload.' });
    return;
  }
  if (buf.length > 15 * 1024 * 1024) {
    res.status(400).json({ error: 'Background image exceeds 15 MB upload limit.' });
    return;
  }
  fs.mkdirSync(ASSETS_BACKGROUNDS_DIR, { recursive: true });
  fs.writeFileSync(target, buf);
  res.json({
    ok: true,
    asset: {
      filename: safeName,
      sizeBytes: buf.length,
      url: `/api/assets/backgrounds/${encodeURIComponent(safeName)}`,
    },
  });
});

// ── Microsoft Edge TTS synthesis with word timestamps ────────────────────────
app.get('/api/tts/voices', async (req, res) => {
  try {
    const locale = typeof req.query.locale === 'string' ? req.query.locale : 'en';
    const voices = await getAvailableEdgeVoices(locale);
    res.json({ voices });
  } catch {
    res.json({ voices: [] });
  }
});

app.post('/api/tts/preview', async (req, res) => {
  try {
    const { voice = 'en-US-AndrewNeural', rate = '+0%', pitch = '+0Hz', text } = req.body || {};
    const preview = await synthesizeVoicePreview({
      voice: String(voice),
      rate: String(rate),
      pitch: String(pitch),
      text: typeof text === 'string' ? text : undefined,
    });
    res.json(preview);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Voice preview failed.' });
  }
});

app.post('/api/tts', async (req, res) => {
  try {
    const { scenes, voice = 'en-US-AndrewNeural', rate = '+0%', pitch = '+0Hz' } = req.body || {};
    if (!Array.isArray(scenes) || scenes.length === 0) {
      res.status(400).json({ error: 'No scenes provided for voiceover generation.' });
      return;
    }
    const output = await synthesizeScenesWithEdgeTts({
      scenes,
      voice: String(voice),
      rate: String(rate),
      pitch: String(pitch),
    });
    res.json(output);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Voiceover generation failed.' });
  }
});

app.get('/api/tts/audio/:filename', (req, res) => {
  const filePath = safeResolveInside(TEMP_TTS_DIR, req.params.filename);
  if (!filePath || !fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Audio file not found.' });
    return;
  }
  sendFileWithRange(req, res, filePath, 'audio/mpeg');
});

// ── Local /assets/bgm and /assets/sfx management ─────────────────────────────
app.get('/api/assets', (_req, res) => {
  res.json({
    bgm: listAudioBucket(ASSETS_BGM_DIR, 'bgm'),
    sfx: listAudioBucket(ASSETS_SFX_DIR, 'sfx'),
    backgrounds: listBackgroundBucket(),
  });
});

app.get('/api/assets/:bucket/:filename', (req, res) => {
  const bucket = req.params.bucket;
  const baseDir = bucket === 'bgm' ? ASSETS_BGM_DIR : bucket === 'sfx' ? ASSETS_SFX_DIR : null;
  if (!baseDir) {
    res.status(400).json({ error: 'Invalid asset bucket.' });
    return;
  }
  const filePath = safeResolveInside(baseDir, req.params.filename);
  if (!filePath || !fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Asset not found.' });
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const mime =
    ext === '.wav' ? 'audio/wav' : ext === '.ogg' ? 'audio/ogg' : ext === '.m4a' ? 'audio/mp4' : 'audio/mpeg';
  sendFileWithRange(req, res, filePath, mime);
});

app.post('/api/assets/:bucket/upload', (req, res) => {
  const bucket = req.params.bucket;
  const baseDir = bucket === 'bgm' ? ASSETS_BGM_DIR : bucket === 'sfx' ? ASSETS_SFX_DIR : null;
  if (!baseDir) {
    res.status(400).json({ error: 'Invalid asset bucket.' });
    return;
  }
  const { filename, base64Data } = req.body || {};
  if (typeof filename !== 'string' || typeof base64Data !== 'string') {
    res.status(400).json({ error: 'Missing filename or audio data.' });
    return;
  }
  const safeName = sanitizeFilename(filename);
  const ext = path.extname(safeName).toLowerCase();
  if (!ALLOWED_AUDIO_EXTENSIONS.has(ext)) {
    res.status(400).json({ error: 'Supported formats: .mp3, .wav, .ogg, .m4a, .aac' });
    return;
  }
  const target = safeResolveInside(baseDir, safeName);
  if (!target) {
    res.status(400).json({ error: 'Invalid filename.' });
    return;
  }
  const cleaned = base64Data.replace(/^data:audio\/[a-zA-Z0-9.+-]+;base64,/, '');
  const buf = Buffer.from(cleaned, 'base64');
  if (buf.length === 0) {
    res.status(400).json({ error: 'Empty audio payload.' });
    return;
  }
  if (buf.length > 25 * 1024 * 1024) {
    res.status(400).json({ error: 'Audio file exceeds 25 MB upload limit.' });
    return;
  }
  fs.mkdirSync(baseDir, { recursive: true });
  fs.writeFileSync(target, buf);
  res.json({
    ok: true,
    asset: {
      filename: safeName,
      sizeBytes: buf.length,
      url: `/api/assets/${bucket}/${encodeURIComponent(safeName)}`,
    },
  });
});

// ── FFmpeg Render Pipeline ───────────────────────────────────────────────────
app.post('/api/render/start', (req, res) => {
  try {
    const status = startRenderSession(req.body || {});
    res.json(status);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to start render.' });
  }
});

app.post('/api/render/:id/frames', (req, res) => {
  try {
    const frames = req.body?.frames;
    if (!Array.isArray(frames)) {
      res.status(400).json({ error: 'Invalid frames payload.' });
      return;
    }
    const status = appendRenderFrames(req.params.id, frames);
    res.json(status);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to append frames.' });
  }
});

app.post('/api/render/:id/finish', async (req, res) => {
  try {
    const status = await finalizeRenderSession(req.params.id);
    res.json(status);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Render encoding failed.' });
  }
});

app.post('/api/render/:id/cancel', (req, res) => {
  cancelRenderSession(req.params.id);
  res.json({ ok: true });
});

app.get('/api/render/:id/status', (req, res) => {
  const status = getRenderStatus(req.params.id);
  if (!status) {
    res.status(404).json({ error: 'Render job not found.' });
    return;
  }
  res.json(status);
});

// ── Cinematic Anime-Stickman (AI Video) Pipeline ─────────────────────────────
app.get('/api/ai-video/provider', (_req, res) => {
  res.json(getVideoProviderInfo());
});

app.post('/api/ai-video/generate-clip', async (req, res) => {
  try {
    const {
      projectTitle = 'anime-stickman',
      sceneIndex = 0,
      sceneId = 'scene-1',
      prompt = '',
      aspectRatio = '16:9',
      durationSec = 5,
      cameraShot,
      storyboardPngDataUrl,
    } = req.body || {};

    if (!String(prompt).trim() && !storyboardPngDataUrl) {
      res.status(400).json({ error: 'Missing scene visual prompt or storyboard preview frame.' });
      return;
    }

    const result = await generateSceneAiClip({
      projectTitle: String(projectTitle),
      sceneIndex: Math.max(0, Number(sceneIndex) || 0),
      sceneId: String(sceneId),
      prompt: String(prompt),
      aspectRatio: aspectRatio === '9:16' ? '9:16' : '16:9',
      durationSec: Math.max(1.5, Math.min(12, Number(durationSec) || 5)),
      cameraShot: typeof cameraShot === 'string' ? cameraShot : undefined,
      storyboardPngDataUrl: typeof storyboardPngDataUrl === 'string' ? storyboardPngDataUrl : undefined,
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to generate scene clip.' });
  }
});

app.post('/api/ai-video/assemble', async (req, res) => {
  try {
    const {
      title = 'anime-stickman',
      aspectRatio = '16:9',
      scenes,
      captionsEnabled = true,
      captionConfig,
      bgmTrack = null,
      bgmVolume = 0.22,
      autoDucking = true,
      overlayPngs,
    } = req.body || {};

    if (!Array.isArray(scenes) || scenes.length === 0) {
      res.status(400).json({ error: 'No scenes provided for assembly.' });
      return;
    }

    const result = await assembleAiVideoProject({
      title: String(title),
      aspectRatio: aspectRatio === '9:16' ? '9:16' : '16:9',
      scenes,
      captionsEnabled: Boolean(captionsEnabled),
      captionConfig: captionConfig && typeof captionConfig === 'object' ? captionConfig : undefined,
      bgmTrack: typeof bgmTrack === 'string' && bgmTrack.trim() ? bgmTrack.trim() : null,
      bgmVolume: Number.isFinite(Number(bgmVolume)) ? Number(bgmVolume) : 0.22,
      autoDucking: Boolean(autoDucking),
      overlayPngs: Array.isArray(overlayPngs) ? overlayPngs : undefined,
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'FFmpeg assembly failed.' });
  }
});

// ── /outputs Library ─────────────────────────────────────────────────────────
// ── Headless Skit & Job Queue API (n8n) ──────────────────────────────────────
app.post('/api/skits/validate', async (req, res) => {
  try {
    const body = (req.body || {}) as {
      skit?: unknown;
      premise?: string;
      template?: SkitTemplateId;
      aspectRatio?: '9:16' | '16:9';
      language?: string;
      dialect?: string;
      voice?: VoiceDocument | null;
      routerSettings?: Record<string, unknown>;
    };

    const validCharacterIds = new Set(getCharacterLibrary().characters.map((c) => c.id));

    if (body.skit !== undefined) {
      const candidate = body.skit as Partial<SkitDocument>;
      const cachedKeys = new Set<string>();
      const skitId = candidate?.meta?.id ? sanitizeFilename(candidate.meta.id) : '';
      const voiceDir = skitId ? path.join(OUTPUTS_DIR, skitId, 'voice') : '';
      if (candidate?.cast && candidate?.beats && voiceDir && fs.existsSync(voiceDir)) {
        const castMap = new Map(candidate.cast.map((c) => [c.id, c]));
        for (const beat of candidate.beats) {
          const m = castMap.get(beat.speaker);
          const key = computeVoiceCacheKey({
            provider: m?.voice?.provider === 'gemini-tts' ? 'gemini-tts' : 'edge-tts',
            voiceId: m?.voice?.voiceId || 'ta-IN-ValluvarNeural',
            rate: m?.voice?.rate || '+0%',
            pitch: m?.voice?.pitch || '+0Hz',
            actingNote: beat.actingNote || m?.voice?.actingStyle || '',
            line: beat.line || '',
          });
          if (fs.existsSync(path.join(voiceDir, `${key}.wav`))) cachedKeys.add(key);
        }
      }

      const voiceJsonPath = skitId ? path.join(OUTPUTS_DIR, skitId, 'voice.json') : '';
      let existingVoicePack: VoiceDocument | null = body.voice || null;
      if (!existingVoicePack && voiceJsonPath && fs.existsSync(voiceJsonPath)) {
        try {
          existingVoicePack = JSON.parse(fs.readFileSync(voiceJsonPath, 'utf8')) as VoiceDocument;
        } catch {
          existingVoicePack = null;
        }
      }

      const report = validateSkitDocument(body.skit, validCharacterIds, {
        voice: existingVoicePack,
        cachedKeys,
      });
      res.status(report.ok ? 200 : 422).json({
        ok: report.ok,
        skit: body.skit,
        report,
        errors: report.errors,
        warnings: report.warnings,
        linesNeedingTts: report.linesNeedingTts,
      });
      return;
    }

    if (typeof body.premise === 'string' && body.premise.trim()) {
      const generated = await generateSkitFromPremise({
        premise: body.premise.trim(),
        template: body.template,
        aspectRatio: body.aspectRatio,
        language: body.language,
        dialect: body.dialect,
        routerSettings: body.routerSettings,
      });
      res.status(generated.report.ok ? 200 : 422).json({
        ok: generated.report.ok,
        skit: generated.skit,
        report: generated.report,
        errors: generated.report.errors,
        warnings: generated.report.warnings,
        linesNeedingTts: generated.report.linesNeedingTts,
        provider: generated.provider,
        model: generated.model,
        repaired: generated.repaired,
      });
      return;
    }

    res.status(400).json({ error: 'Provide either "skit" JSON or "premise" text.' });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Skit validation failed.' });
  }
});

app.post('/api/jobs/render', (req, res) => {
  try {
    const body = (req.body || {}) as { skit?: SkitDocument; voice?: VoiceDocument | null };
    if (!body.skit || typeof body.skit !== 'object') {
      res.status(400).json({ error: 'Missing "skit" object in request body.' });
      return;
    }
    const job = queueHeadlessRenderJob({ skit: body.skit, voice: body.voice || null });
    res.status(202).json({ jobId: job.jobId, status: job.status });
  } catch (err) {
    res.status(422).json({ error: err instanceof Error ? err.message : 'Unable to queue render job.' });
  }
});

app.get('/api/jobs/:id', (req, res) => {
  const job = getHeadlessJob(req.params.id);
  if (!job) {
    res.status(404).json({ error: 'Render job not found.' });
    return;
  }
  res.json({
    jobId: job.jobId,
    status: job.status,
    progress: job.progress,
    message: job.message,
    outputs: job.outputs,
    ...(job.error ? { error: job.error } : {}),
  });
});

app.get('/api/outputs', (_req, res) => {
  res.json({ outputs: listOutputs() });
});

app.post('/api/thumbnail/save', (req, res) => {
  try {
    const body = req.body as { dataUrl?: unknown; filename?: unknown };
    const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl : '';
    if (!/^data:image\/png;base64,/i.test(dataUrl)) {
      res.status(400).json({ error: 'Expected a valid PNG data URL.' });
      return;
    }
    const base64 = dataUrl.replace(/^data:image\/png;base64,/i, '');
    const buf = Buffer.from(base64, 'base64');
    if (buf.length < 128 || buf.length > 12 * 1024 * 1024) {
      res.status(400).json({ error: 'Thumbnail PNG payload size is out of bounds.' });
      return;
    }
    const rawName = typeof body.filename === 'string' ? body.filename : `thumbnail-${Date.now()}.png`;
    const baseName = sanitizeFilename(rawName.replace(/\.png$/i, '')).slice(0, 72) || 'thumbnail';
    const filename = `${baseName}-${Date.now()}.png`;
    fs.mkdirSync(OUTPUTS_DIR, { recursive: true });
    const targetPath = safeResolveInside(OUTPUTS_DIR, filename);
    if (!targetPath) {
      res.status(400).json({ error: 'Invalid thumbnail filename.' });
      return;
    }
    const tmpPath = `${targetPath}.tmp`;
    fs.writeFileSync(tmpPath, buf);
    fs.renameSync(tmpPath, targetPath);
    res.json({
      ok: true,
      filename,
      url: `/api/outputs/${encodeURIComponent(filename)}`,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save thumbnail.' });
  }
});

app.get('/api/outputs/:skitId/files/:filename', (req, res) => {
  const safeSkitId = sanitizeFilename(req.params.skitId);
  const skitDir = safeResolveInside(OUTPUTS_DIR, safeSkitId);
  if (!skitDir) {
    res.status(400).json({ error: 'Invalid skit id.' });
    return;
  }
  const filePath = safeResolveInside(skitDir, req.params.filename);
  if (!filePath || !fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Skit output file not found.' });
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const mime =
    ext === '.mp4'
      ? 'video/mp4'
      : ext === '.png'
        ? 'image/png'
        : ext === '.srt'
          ? 'application/x-subrip; charset=utf-8'
          : ext === '.json'
            ? 'application/json; charset=utf-8'
            : 'text/vtt; charset=utf-8';
  if (ext === '.mp4') {
    const stat = fs.statSync(filePath);
    if (stat.size <= 0) {
      res.status(500).json({ error: 'Output MP4 file is empty or corrupted.' });
      return;
    }
    sendFileWithRange(req, res, filePath, mime, {
      downloadFilename: req.params.filename,
      cacheControl: 'no-store',
    });
    return;
  }
  const stat = fs.statSync(filePath);
  res.setHeader('Content-Type', mime);
  res.setHeader('Content-Length', String(stat.size));
  res.setHeader('Cache-Control', 'no-store');
  if (ext === '.srt' || ext === '.vtt') {
    res.setHeader('Content-Disposition', `attachment; filename="${sanitizeFilename(req.params.filename)}"`);
  }
  const stream = fs.createReadStream(filePath);
  stream.on('error', (err) => {
    if (!res.headersSent) res.status(500).json({ error: 'Failed to read file.' });
    else res.destroy(err);
  });
  stream.pipe(res);
});

app.get('/api/outputs/:projectSlug/clips/:filename', (req, res) => {
  const clipsDir = getProjectClipsDir(req.params.projectSlug);
  if (!clipsDir) {
    res.status(400).json({ error: 'Invalid project slug.' });
    return;
  }
  const filePath = safeResolveInside(clipsDir, req.params.filename);
  if (!filePath || !fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Clip file not found.' });
    return;
  }
  sendFileWithRange(req, res, filePath, 'video/mp4');
});

app.get('/api/outputs/:filename', (req, res) => {
  const filePath = safeResolveInside(OUTPUTS_DIR, req.params.filename);
  if (!filePath || !fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Output file not found.' });
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const mime =
    ext === '.mp4'
      ? 'video/mp4'
      : ext === '.srt'
        ? 'application/x-subrip; charset=utf-8'
        : ext === '.json'
          ? 'application/json; charset=utf-8'
          : 'text/vtt; charset=utf-8';
  const stat = fs.statSync(filePath);
  if (ext === '.mp4') {
    if (stat.size <= 0) {
      res.status(500).json({ error: 'Output MP4 file is empty or corrupted.' });
      return;
    }
    sendFileWithRange(req, res, filePath, mime, {
      downloadFilename: req.params.filename,
      cacheControl: 'no-store',
    });
  } else {
    res.setHeader('Content-Type', mime);
    res.setHeader('Content-Length', String(stat.size));
    res.setHeader('Cache-Control', 'no-store');
    if (ext !== '.json') {
      res.setHeader('Content-Disposition', `attachment; filename="${sanitizeFilename(req.params.filename)}"`);
    }
    const stream = fs.createReadStream(filePath);
    stream.on('error', (err) => {
      if (!res.headersSent) res.status(500).json({ error: 'Failed to read file.' });
      else res.destroy(err);
    });
    stream.pipe(res);
  }
});

app.delete('/api/outputs/:filename', (req, res) => {
  const deleted = deleteOutput(req.params.filename);
  if (!deleted) {
    res.status(404).json({ error: 'Output not found.' });
    return;
  }
  res.json({ ok: true });
});

// ── Vite Dev Middleware / Production Static Serve ────────────────────────────
async function startServer() {
  // Clean JSON 404 for unknown /api routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Clean JSON error handler (prevents HTML stack traces in production)
  app.use((err: Error & { status?: number; type?: string }, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const status = err.type === 'entity.too.large' ? 413 : Number(err.status) || 500;
    const message =
      err.type === 'entity.too.large'
        ? 'Request payload exceeds size limit.'
        : err.type === 'entity.parse.failed'
          ? 'Malformed JSON request body.'
          : status >= 500 && process.env.NODE_ENV === 'production'
            ? 'Internal server error.'
            : err.message || 'Server error.';
    res.status(status).json({ error: message });
  });

  const distDir = path.resolve(process.cwd(), 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.join(distDir, 'index.html'));

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: '1y',
        immutable: true,
      }),
    );
    app.use(
      express.static(distDir, {
        index: false,
        maxAge: '1h',
      }),
    );
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Stickman Video Director (${isProd ? 'production' : 'development'}) running at http://localhost:${PORT}`);
  });
  // Allow long 60s 1080x1920 Shorts FFmpeg encodes without premature request timeouts
  server.requestTimeout = 10 * 60 * 1000;
  server.headersTimeout = 10 * 60 * 1000 + 10000;

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 8000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
