import dotenv from 'dotenv';
dotenv.config({ path: '.env.local', override: true });
dotenv.config();

import express from 'express';
import fs from 'fs';
import path from 'path';
import {
  ALLOWED_AUDIO_EXTENSIONS,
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
import { generateStoryboard } from './server/storyboard.ts';
import {
  getAvailableEdgeVoices,
  synthesizeScenesWithEdgeTts,
  synthesizeVoicePreview,
} from './server/tts.ts';
import {
  appendRenderFrames,
  cancelRenderSession,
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
import type { LocalAudioAsset } from './src/shared/types.ts';

ensureStudioDirectories();

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json({ limit: '35mb' }));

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

function sendFileWithRange(req: express.Request, res: express.Response, filePath: string, contentType: string): void {
  const stat = fs.statSync(filePath);
  const total = stat.size;
  const range = req.headers.range;

  if (range) {
    const match = range.match(/bytes=(\d+)-(\d*)/);
    if (!match) {
      res.status(416).end();
      return;
    }
    const start = Number(match[1]);
    const end = match[2] ? Math.min(total - 1, Number(match[2])) : total - 1;
    if (start >= total || start > end) {
      res.status(416).end();
      return;
    }
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': end - start + 1,
      'Content-Type': contentType,
    });
    fs.createReadStream(filePath, { start, end }).pipe(res);
  } else {
    res.writeHead(200, {
      'Content-Length': total,
      'Accept-Ranges': 'bytes',
      'Content-Type': contentType,
    });
    fs.createReadStream(filePath).pipe(res);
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

// ── Storyboard generation (Ollama local model ONLY) ──────────────────────────
app.post('/api/storyboard', async (req, res) => {
  try {
    const {
      topic = '',
      script = '',
      aspectRatio = '16:9',
      targetDurationSec = 30,
      ollamaModel,
      selectedCastIds,
    } = req.body || {};
    const result = await generateStoryboard({
      topic: String(topic),
      script: String(script),
      aspectRatio: aspectRatio === '9:16' ? '9:16' : '16:9',
      targetDurationSec: Number(targetDurationSec) || 30,
      ollamaModel: typeof ollamaModel === 'string' ? ollamaModel : undefined,
      selectedCastIds: Array.isArray(selectedCastIds) ? selectedCastIds.map(String) : undefined,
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
  res.setHeader('Cache-Control', 'public, max-age=3600');
  sendFileWithRange(req, res, filePath, 'image/png');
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
  if (buf.length > 25 * 1024 * 1024) {
    res.status(400).json({ error: 'Audio file exceeds 25 MB upload limit.' });
    return;
  }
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
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'FFmpeg assembly failed.' });
  }
});

// ── /outputs Library ─────────────────────────────────────────────────────────
app.get('/api/outputs', (_req, res) => {
  res.json({ outputs: listOutputs() });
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
    ext === '.mp4' ? 'video/mp4' : ext === '.srt' ? 'application/x-subrip; charset=utf-8' : 'text/vtt; charset=utf-8';
  if (ext === '.mp4') {
    sendFileWithRange(req, res, filePath, mime);
  } else {
    res.setHeader('Content-Type', mime);
    res.setHeader('Content-Disposition', `attachment; filename="${sanitizeFilename(req.params.filename)}"`);
    fs.createReadStream(filePath).pipe(res);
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
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(process.cwd(), 'dist'));

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Stickman Video Director running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
