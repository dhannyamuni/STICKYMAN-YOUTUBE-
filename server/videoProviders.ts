import { GoogleGenAI } from '@google/genai';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import type {
  AspectRatio,
  CaptionConfig,
  OutputRecord,
  Scene,
  SceneTransition,
  VideoProviderId,
} from '../src/shared/types.ts';
import { formatSrt, formatVtt } from '../src/shared/subtitles.ts';
import {
  ASSETS_BGM_DIR,
  ASSETS_SFX_DIR,
  OUTPUTS_DIR,
  safeResolveInside,
  sanitizeFilename,
  TEMP_RENDER_DIR,
  TEMP_TTS_DIR,
} from './paths.ts';
import { getFfmpegCfrFlag, validateYoutubeMp4 } from './render.ts';

export interface VideoProviderInfo {
  provider: VideoProviderId;
  label: string;
  isMock: boolean;
  configured: boolean;
  details: string;
}

const ALLOWED_DOWNLOAD_HOSTS = [
  'generativelanguage.googleapis.com',
  'fal.media',
  'v3.fal.media',
  'fal.run',
  'replicate.delivery',
  'pbxt.replicate.delivery',
  'api.klingai.com',
];

function isAllowedDownloadHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return ALLOWED_DOWNLOAD_HOSTS.some((h) => lower === h || lower.endsWith(`.${h}`));
}

export function getConfiguredVideoProvider(): VideoProviderId {
  const raw = (process.env.VIDEO_PROVIDER || 'mock').trim().toLowerCase();
  if (raw === 'veo' || raw === 'fal' || raw === 'replicate' || raw === 'kling') {
    return raw;
  }
  return 'mock';
}

export function getVideoProviderInfo(): VideoProviderInfo {
  const provider = getConfiguredVideoProvider();
  if (provider === 'veo') {
    const ok = Boolean(process.env.GEMINI_API_KEY);
    return {
      provider: 'veo',
      label: 'Google Veo (gemini-omni-1.2-flash)',
      isMock: false,
      configured: ok,
      details: ok ? 'Configured via GEMINI_API_KEY' : 'Set GEMINI_API_KEY in .env.local or switch VIDEO_PROVIDER=mock',
    };
  }
  if (provider === 'fal') {
    const ok = Boolean(process.env.FAL_KEY);
    return {
      provider: 'fal',
      label: 'fal.ai Video',
      isMock: false,
      configured: ok,
      details: ok ? `Model: ${process.env.FAL_VIDEO_MODEL || 'fal-ai/kling-video/v2/master/text-to-video'}` : 'Set FAL_KEY in .env.local or switch VIDEO_PROVIDER=mock',
    };
  }
  if (provider === 'replicate') {
    const ok = Boolean(process.env.REPLICATE_API_TOKEN);
    return {
      provider: 'replicate',
      label: 'Replicate Video',
      isMock: false,
      configured: ok,
      details: ok ? `Model: ${process.env.REPLICATE_VIDEO_MODEL || 'kwaivgi/kling-v1.6-standard'}` : 'Set REPLICATE_API_TOKEN in .env.local or switch VIDEO_PROVIDER=mock',
    };
  }
  if (provider === 'kling') {
    const ok = Boolean(process.env.KLING_API_KEY);
    return {
      provider: 'kling',
      label: 'Kling AI Video',
      isMock: false,
      configured: ok,
      details: ok ? 'Configured via KLING_API_KEY' : 'Set KLING_API_KEY in .env.local or switch VIDEO_PROVIDER=mock',
    };
  }
  return {
    provider: 'mock',
    label: 'Mock / Free Preview ($0 Ken Burns)',
    isMock: true,
    configured: true,
    details: 'Generates local 1080p Ken Burns zoom MP4 clips via FFmpeg at $0 cost.',
  };
}

export function getProjectSlug(projectTitle: string): string {
  return sanitizeFilename((projectTitle || 'anime-stickman').toLowerCase().replace(/\s+/g, '-')).slice(0, 36) || 'anime-stickman';
}

export function getProjectClipsDir(projectSlug: string): string | null {
  const safeSlug = sanitizeFilename(projectSlug);
  const projectDir = safeResolveInside(OUTPUTS_DIR, safeSlug);
  if (!projectDir) return null;
  const clipsDir = path.join(projectDir, 'clips');
  if (!clipsDir.startsWith(path.resolve(OUTPUTS_DIR) + path.sep)) return null;
  return clipsDir;
}

function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', args, { windowsHide: true });
    let stderr = '';
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      if (stderr.length > 8000) stderr = stderr.slice(-8000);
    });
    proc.on('error', (err) => {
      reject(new Error(`Unable to start ffmpeg: ${err.message}`));
    });
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg exited with code ${code}: ${stderr.slice(-400)}`));
    });
  });
}

async function downloadVideoFromAllowlistedUrl(rawUrl: string, headers: Record<string, string> = {}): Promise<Buffer> {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:' || !isAllowedDownloadHost(parsed.hostname)) {
    throw new Error(`Blocked video download from disallowed host: ${parsed.origin}`);
  }
  const resp = await fetch(parsed, { headers });
  if (!resp.ok) {
    throw new Error(`Video clip download failed: HTTP ${resp.status}`);
  }
  return Buffer.from(await resp.arrayBuffer());
}

/**
 * Generates a $0 local 1080p MP4 clip with smooth Ken Burns zoompan via FFmpeg.
 */
async function generateMockKenBurnsClip(params: {
  outMp4: string;
  storyboardPngDataUrl?: string;
  aspectRatio: AspectRatio;
  durationSec: number;
  sceneIndex: number;
  cameraShot?: string;
}): Promise<void> {
  const width = params.aspectRatio === '9:16' ? 1080 : 1920;
  const height = params.aspectRatio === '9:16' ? 1920 : 1080;
  const fps = 30;
  const dur = Math.max(2, Math.min(15, params.durationSec || 5));
  const frames = Math.round(dur * fps);

  // Subtle camera motion pattern by shot / camera move (always zoomed >=1.0 so no blank edges show)
  const shot = (params.cameraShot || 'medium shot').toLowerCase().replace(/-/g, '_');
  let zExpr = `min(zoom+0.0012,1.18)`;
  let xExpr = `iw/2-(iw/zoom/2)`;
  let yExpr = `ih/2-(ih/zoom/2)`;
  if (shot === 'static') {
    zExpr = `1.0`;
    xExpr = `0`;
    yExpr = `0`;
  } else if (shot.includes('pan_left')) {
    zExpr = `1.14`;
    xExpr = `(iw-iw/zoom)*(1-on/${Math.max(1, frames)})`;
  } else if (shot.includes('pan_right') || shot.includes('tracking')) {
    zExpr = `1.14`;
    xExpr = `(iw-iw/zoom)*on/${Math.max(1, frames)}`;
  } else if (shot.includes('wide') || shot.includes('zoom_out')) {
    zExpr = `if(lte(zoom,1.0),1.16,max(1.0,zoom-0.0011))`;
  } else if (shot.includes('close') || shot.includes('zoom_in')) {
    zExpr = `min(zoom+0.0016,1.22)`;
  }

  const tmpPng = params.outMp4.replace(/\.mp4$/i, '_card.png');
  const args: string[] = ['-y'];

  if (params.storyboardPngDataUrl && params.storyboardPngDataUrl.startsWith('data:image/')) {
    const base64 = params.storyboardPngDataUrl.replace(/^data:image\/(png|jpeg|jpg);base64,/, '');
    fs.writeFileSync(tmpPng, Buffer.from(base64, 'base64'));
    args.push('-loop', '1', '-i', tmpPng);
  } else {
    // Fallback warm Ghibli-inspired sunlit gradient frame generated purely via FFmpeg
    args.push('-f', 'lavfi', '-i', `color=c=#F4D58D:s=${width}x${height}:r=${fps}`);
  }

  const vf = [
    `scale=${width * 2}:${height * 2}:force_original_aspect_ratio=increase`,
    `crop=${width * 2}:${height * 2}`,
    `zoompan=z='${zExpr}':x='${xExpr}':y='${yExpr}':d=${frames}:s=${width}x${height}:fps=${fps}`,
    `format=yuv420p`,
  ].join(',');

  args.push(
    '-vf',
    vf,
    '-t',
    dur.toFixed(2),
    '-c:v',
    'libx264',
    '-preset',
    'fast',
    '-crf',
    '21',
    '-movflags',
    '+faststart',
    params.outMp4,
  );

  try {
    await runFfmpeg(args);
  } finally {
    if (fs.existsSync(tmpPng)) {
      try {
        fs.unlinkSync(tmpPng);
      } catch {
        // ignore cleanup
      }
    }
  }
}

async function generateViaVeo(prompt: string, aspectRatio: AspectRatio, durationSec: number): Promise<Buffer> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('VIDEO_PROVIDER="veo" requires GEMINI_API_KEY in .env.local (or set VIDEO_PROVIDER="mock").');
  }
  const mediaBetaAi = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: { timeout: 300_000, headers: { 'User-Agent': 'aistudio-build' } },
  });
  const dur = `${Math.max(3, Math.min(15, Math.round(durationSec || 5)))}s`;
  const interaction = await mediaBetaAi.interactions.create(
    {
      model: 'gemini-omni-1.2-flash',
      input: prompt,
      background: false,
      store: false,
      stream: false,
      response_format: {
        type: 'video',
        aspect_ratio: aspectRatio,
        duration: dur,
        resolution: '1080p',
      },
    },
    { timeout: 300_000 },
  );
  const videoPart = interaction.output_video;
  if (videoPart?.data) {
    return Buffer.from(videoPart.data, 'base64');
  }
  if (videoPart?.uri) {
    return downloadVideoFromAllowlistedUrl(videoPart.uri, { 'x-goog-api-key': apiKey });
  }
  throw new Error(`Veo did not return a video clip (status: ${interaction.status ?? 'unknown'}).`);
}

async function generateViaFal(prompt: string, aspectRatio: AspectRatio): Promise<Buffer> {
  const falKey = process.env.FAL_KEY;
  if (!falKey) {
    throw new Error('VIDEO_PROVIDER="fal" requires FAL_KEY in .env.local (or set VIDEO_PROVIDER="mock").');
  }
  const model = (process.env.FAL_VIDEO_MODEL || 'fal-ai/kling-video/v2/master/text-to-video').replace(/^\/+/, '');
  const submit = await fetch(`https://fal.run/${model}`, {
    method: 'POST',
    headers: {
      Authorization: `Key ${falKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      prompt,
      aspect_ratio: aspectRatio,
      duration: '5',
    }),
  });
  if (!submit.ok) {
    throw new Error(`fal.ai request failed with HTTP ${submit.status}.`);
  }
  const data = (await submit.json()) as { video?: { url?: string } };
  const videoUrl = data.video?.url;
  if (!videoUrl) {
    throw new Error('fal.ai response did not include video.url.');
  }
  return downloadVideoFromAllowlistedUrl(videoUrl);
}

async function generateViaReplicate(prompt: string, aspectRatio: AspectRatio): Promise<Buffer> {
  const token = process.env.REPLICATE_API_TOKEN;
  if (!token) {
    throw new Error('VIDEO_PROVIDER="replicate" requires REPLICATE_API_TOKEN in .env.local (or set VIDEO_PROVIDER="mock").');
  }
  const model = (process.env.REPLICATE_VIDEO_MODEL || 'kwaivgi/kling-v1.6-standard').trim();
  const resp = await fetch(`https://api.replicate.com/v1/models/${model}/predictions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Prefer: 'wait=60',
    },
    body: JSON.stringify({
      input: {
        prompt,
        aspect_ratio: aspectRatio,
        duration: 5,
      },
    }),
  });
  if (!resp.ok) {
    throw new Error(`Replicate request failed with HTTP ${resp.status}.`);
  }
  let prediction = (await resp.json()) as { status?: string; output?: string | string[]; urls?: { get?: string }; error?: string };
  for (let i = 0; i < 36 && prediction.status && !['succeeded', 'failed', 'canceled'].includes(prediction.status); i++) {
    await new Promise((r) => setTimeout(r, 4000));
    if (!prediction.urls?.get) break;
    const poll = await fetch(prediction.urls.get, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!poll.ok) break;
    prediction = (await poll.json()) as typeof prediction;
  }
  if (prediction.status !== 'succeeded') {
    throw new Error(`Replicate generation did not succeed (${prediction.error || prediction.status || 'unknown'}).`);
  }
  const outUrl = Array.isArray(prediction.output) ? prediction.output[0] : prediction.output;
  if (!outUrl || typeof outUrl !== 'string') {
    throw new Error('Replicate response did not return a video URL.');
  }
  return downloadVideoFromAllowlistedUrl(outUrl);
}

async function generateViaKling(prompt: string, aspectRatio: AspectRatio): Promise<Buffer> {
  const apiKey = process.env.KLING_API_KEY;
  if (!apiKey) {
    throw new Error('VIDEO_PROVIDER="kling" requires KLING_API_KEY in .env.local (or set VIDEO_PROVIDER="mock").');
  }
  const rawBase = (process.env.KLING_API_BASE || 'https://api.klingai.com').replace(/\/+$/, '');
  const baseUrl = new URL(rawBase);
  if (baseUrl.protocol !== 'https:' || !isAllowedDownloadHost(baseUrl.hostname)) {
    throw new Error('KLING_API_BASE must be an HTTPS Kling endpoint.');
  }
  const submit = await fetch(`${baseUrl.origin}/v1/videos/text2video`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      prompt,
      aspect_ratio: aspectRatio,
      duration: '5',
      mode: 'pro',
    }),
  });
  if (!submit.ok) {
    throw new Error(`Kling API request failed with HTTP ${submit.status}.`);
  }
  const body = (await submit.json()) as { data?: { task_id?: string; task_result?: { videos?: Array<{ url?: string }> } } };
  const immediateUrl = body.data?.task_result?.videos?.[0]?.url;
  if (immediateUrl) {
    return downloadVideoFromAllowlistedUrl(immediateUrl);
  }
  const taskId = body.data?.task_id;
  if (!taskId) throw new Error('Kling API response missing task_id.');
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 4000));
    const poll = await fetch(`${baseUrl.origin}/v1/videos/text2video/${encodeURIComponent(taskId)}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!poll.ok) continue;
    const pData = (await poll.json()) as { data?: { task_status?: string; task_result?: { videos?: Array<{ url?: string }> }; task_status_msg?: string } };
    if (pData.data?.task_status === 'succeed') {
      const url = pData.data.task_result?.videos?.[0]?.url;
      if (!url) throw new Error('Kling completed without a video URL.');
      return downloadVideoFromAllowlistedUrl(url);
    }
    if (pData.data?.task_status === 'failed') {
      throw new Error(`Kling task failed: ${pData.data.task_status_msg || 'unknown error'}`);
    }
  }
  throw new Error('Kling task timed out waiting for completion.');
}

export async function generateSceneAiClip(params: {
  projectTitle: string;
  sceneIndex: number;
  sceneId: string;
  prompt: string;
  aspectRatio: AspectRatio;
  durationSec: number;
  cameraShot?: string;
  storyboardPngDataUrl?: string;
}): Promise<{
  provider: VideoProviderId;
  projectSlug: string;
  clipFilename: string;
  clipUrl: string;
  clipPath: string;
}> {
  const provider = getConfiguredVideoProvider();
  const projectSlug = getProjectSlug(params.projectTitle);
  const clipsDir = getProjectClipsDir(projectSlug);
  if (!clipsDir) {
    throw new Error('Invalid project output directory.');
  }
  fs.mkdirSync(clipsDir, { recursive: true });

  const clipFilename = sanitizeFilename(`scene_${String(params.sceneIndex + 1).padStart(2, '0')}_${params.sceneId.slice(-6)}.mp4`);
  const clipPath = safeResolveInside(clipsDir, clipFilename);
  if (!clipPath) {
    throw new Error('Invalid clip filename.');
  }

  if (provider === 'mock') {
    await generateMockKenBurnsClip({
      outMp4: clipPath,
      storyboardPngDataUrl: params.storyboardPngDataUrl,
      aspectRatio: params.aspectRatio,
      durationSec: params.durationSec,
      sceneIndex: params.sceneIndex,
      cameraShot: params.cameraShot,
    });
  } else {
    let buf: Buffer;
    if (provider === 'veo') {
      buf = await generateViaVeo(params.prompt, params.aspectRatio, params.durationSec);
    } else if (provider === 'fal') {
      buf = await generateViaFal(params.prompt, params.aspectRatio);
    } else if (provider === 'replicate') {
      buf = await generateViaReplicate(params.prompt, params.aspectRatio);
    } else {
      buf = await generateViaKling(params.prompt, params.aspectRatio);
    }
    fs.writeFileSync(clipPath, buf);
  }

  return {
    provider,
    projectSlug,
    clipFilename,
    clipUrl: `/api/outputs/${encodeURIComponent(projectSlug)}/clips/${encodeURIComponent(clipFilename)}`,
    clipPath,
  };
}

function getBuiltinSfxLavfi(cue: string): string | null {
  switch (cue) {
    case 'pop':
      return 'sine=frequency=620:duration=0.09,afade=t=out:st=0.02:d=0.07,volume=0.28';
    case 'chime':
      return 'sine=frequency=880:duration=0.35,afade=t=out:st=0.06:d=0.29,volume=0.18';
    case 'whoosh':
      return 'anoisesrc=d=0.24:c=pink:r=44100:a=0.18,bandpass=f=700:width_type=h:w=900,afade=t=in:st=0:d=0.05,afade=t=out:st=0.08:d=0.16';
    case 'typing':
      return 'anoisesrc=d=0.06:c=white:r=44100:a=0.16,highpass=f=1800,afade=t=out:st=0.01:d=0.05';
    default:
      return null;
  }
}

function mapTransitionToXfade(t?: SceneTransition): { name: string; durationSec: number } {
  switch (t) {
    case 'slide-left':
      return { name: 'slideleft', durationSec: 0.45 };
    case 'slide-up':
      return { name: 'slideup', durationSec: 0.45 };
    case 'ink-wipe':
      return { name: 'wipeleft', durationSec: 0.48 };
    case 'cut':
      return { name: 'fade', durationSec: 0.05 };
    case 'fade':
    default:
      return { name: 'fade', durationSec: 0.4 };
  }
}

function hexToAssColor(hex?: string, fallback = '&H00FFFFFF'): string {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex.trim())) return fallback;
  const h = hex.trim().slice(1).toUpperCase();
  const rr = h.slice(0, 2);
  const gg = h.slice(2, 4);
  const bb = h.slice(4, 6);
  return `&H00${bb}${gg}${rr}`;
}

export interface OverlayPngFrame {
  startSec: number;
  endSec: number;
  pngDataUrl: string;
}

export async function assembleAiVideoProject(params: {
  title: string;
  aspectRatio: AspectRatio;
  scenes: Scene[];
  captionsEnabled: boolean;
  captionConfig?: CaptionConfig;
  bgmTrack: string | null;
  bgmVolume: number;
  autoDucking: boolean;
  overlayPngs?: OverlayPngFrame[];
}): Promise<{
  filename: string;
  videoUrl: string;
  srtUrl: string;
  vttUrl: string;
}> {
  const projectSlug = getProjectSlug(params.title);
  const clipsDir = getProjectClipsDir(projectSlug);
  if (!clipsDir || !fs.existsSync(clipsDir)) {
    throw new Error('No generated clips found yet. Generate scene clips first.');
  }

  const clipInputs: Array<{ scene: Scene; clipPath: string }> = [];
  for (const scene of params.scenes) {
    if (!scene.clipFilename) continue;
    const resolved = safeResolveInside(clipsDir, scene.clipFilename);
    if (resolved && fs.existsSync(resolved)) {
      clipInputs.push({ scene, clipPath: resolved });
    }
  }
  if (clipInputs.length === 0) {
    throw new Error('No scene MP4 clips are ready yet. Generate clips before assembling.');
  }

  fs.mkdirSync(OUTPUTS_DIR, { recursive: true });
  const baseName = `${projectSlug}-anime-${Date.now()}`;
  const mp4Filename = `${baseName}.mp4`;
  const srtFilename = `${baseName}.srt`;
  const vttFilename = `${baseName}.vtt`;
  const metaFilename = `${baseName}.json`;

  const mp4Path = path.join(OUTPUTS_DIR, mp4Filename);
  const partMp4Path = path.join(OUTPUTS_DIR, `${baseName}.part.mp4`);
  const srtPath = path.join(OUTPUTS_DIR, srtFilename);
  const vttPath = path.join(OUTPUTS_DIR, vttFilename);
  const metaPath = path.join(OUTPUTS_DIR, metaFilename);

  const width = params.aspectRatio === '9:16' ? 1080 : 1920;
  const height = params.aspectRatio === '9:16' ? 1920 : 1080;

  const args: string[] = ['-y'];
  const filterParts: string[] = [];
  const videoLabels: string[] = [];
  const clipDurations: number[] = [];
  let nextInputIdx = 0;

  // Video clips normalized to exact target resolution & fps
  for (let i = 0; i < clipInputs.length; i++) {
    const { clipPath, scene } = clipInputs[i];
    const clipDur = Math.max(0.8, Number(scene.durationSec) || 5);
    clipDurations.push(clipDur);
    args.push('-i', clipPath);
    const vLbl = `vc${i}`;
    filterParts.push(
      `[${nextInputIdx}:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},fps=30,setsar=1,format=yuv420p,trim=0:${clipDur.toFixed(2)},setpts=PTS-STARTPTS[${vLbl}]`,
    );
    videoLabels.push(`[${vLbl}]`);
    nextInputIdx++;
  }

  // Chain FFmpeg xfade transitions between adjacent clips and compute exact scene start offsets
  const sceneStartOffsetsSec: number[] = [0];
  let currentOutputLabel = videoLabels[0];
  let timelineCursorSec = clipDurations[0];

  for (let i = 1; i < videoLabels.length; i++) {
    const rawTrans = mapTransitionToXfade(clipInputs[i].scene.transition);
    const maxSafeDur = Math.max(0.05, Math.min(clipDurations[i - 1], clipDurations[i]) * 0.35);
    const transDur = Number(Math.min(rawTrans.durationSec, maxSafeDur).toFixed(2));
    const offset = Number(Math.max(0, timelineCursorSec - transDur).toFixed(3));
    sceneStartOffsetsSec.push(offset);

    const outLbl = `vx${i}`;
    filterParts.push(
      `${currentOutputLabel}${videoLabels[i]}xfade=transition=${rawTrans.name}:duration=${transDur}:offset=${offset}[${outLbl}]`,
    );
    currentOutputLabel = `[${outLbl}]`;
    timelineCursorSec = offset + clipDurations[i];
  }

  const totalDurationSec = Math.max(0.8, timelineCursorSec);
  const durStr = totalDurationSec.toFixed(2);
  let finalVideoLabel = currentOutputLabel;

  // Adjust subtitle scene durations to match xfade timeline offsets so captions stay in sync
  const assembledScenes: Scene[] = clipInputs.map(({ scene }, idx) => {
    const start = sceneStartOffsetsSec[idx];
    const nextStart = idx < sceneStartOffsetsSec.length - 1 ? sceneStartOffsetsSec[idx + 1] : totalDurationSec;
    return {
      ...scene,
      durationSec: Math.max(0.5, Number((nextStart - start).toFixed(3))),
    };
  });
  fs.writeFileSync(srtPath, formatSrt(assembledScenes), 'utf-8');
  fs.writeFileSync(vttPath, formatVtt(assembledScenes), 'utf-8');

  const tempOverlayDir = path.join(TEMP_RENDER_DIR, `ov_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const tempOverlayFiles: string[] = [];

  const validOverlays = Array.isArray(params.overlayPngs)
    ? params.overlayPngs
        .filter(
          (ov) =>
            ov &&
            typeof ov.pngDataUrl === 'string' &&
            ov.pngDataUrl.startsWith('data:image/png;base64,') &&
            Number.isFinite(Number(ov.startSec)) &&
            Number.isFinite(Number(ov.endSec)) &&
            Number(ov.endSec) > Number(ov.startSec),
        )
        .slice(0, 60)
    : [];

  if (validOverlays.length > 0) {
    // Composite pre-rendered browser Canvas (HarfBuzz-shaped) headline & caption PNGs directly
    fs.mkdirSync(tempOverlayDir, { recursive: true });
    let prevLabel = currentOutputLabel;
    for (let i = 0; i < validOverlays.length; i++) {
      const ov = validOverlays[i];
      const base64 = ov.pngDataUrl.replace(/^data:image\/png;base64,/, '');
      const ovPath = path.join(tempOverlayDir, `ov_${String(i).padStart(3, '0')}.png`);
      fs.writeFileSync(ovPath, Buffer.from(base64, 'base64'));
      tempOverlayFiles.push(ovPath);
      args.push('-i', ovPath);
      const inIdx = nextInputIdx++;
      const outLbl = `vov${i}`;
      const start = Math.max(0, Number(ov.startSec)).toFixed(3);
      const end = Math.min(totalDurationSec + 0.05, Number(ov.endSec)).toFixed(3);
      filterParts.push(
        `[${inIdx}:v]scale=${width}:${height},format=rgba[ovimg${i}]`,
        `${prevLabel}[ovimg${i}]overlay=0:0:enable='between(t,${start},${end})'[${outLbl}]`,
      );
      prevLabel = `[${outLbl}]`;
    }
    finalVideoLabel = prevLabel;
  } else if (params.captionsEnabled) {
    const cfg = params.captionConfig;
    const align = cfg?.position === 'top' ? 8 : cfg?.position === 'center' ? 5 : 2;
    const scale = Math.max(0.75, Math.min(1.4, Number(cfg?.sizeScale || 1)));
    const fontSize = Math.round((params.aspectRatio === '9:16' ? 22 : 20) * scale);
    const primaryColour = hexToAssColor(cfg?.textColor, '&H00FFFFFF');
    const marginV = cfg?.position === 'center' ? 10 : params.aspectRatio === '9:16' ? 58 : 36;

    // Fallback when no browser-rendered PNG overlays are supplied: escape path safely & use Noto Sans Tamil if Tamil script present
    const srtContent = fs.readFileSync(srtPath, 'utf-8');
    const hasTamil = /[\u0B80-\u0BFF]/.test(srtContent);
    const fontName = hasTamil ? 'Noto Sans Tamil' : 'DM Sans';
    const escapedSrt = srtPath.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
    filterParts.push(
      `${currentOutputLabel}subtitles='${escapedSrt}':force_style='FontName=${fontName},FontSize=${fontSize},Alignment=${align},PrimaryColour=${primaryColour},OutlineColour=&H00141416,BorderStyle=3,Outline=2,MarginV=${marginV}'[vsub]`,
    );
    finalVideoLabel = '[vsub]';
  }

  // Narration + SFX cues aligned precisely to xfade start offsets
  const voiceMixLabels: string[] = [];
  const sfxMixLabels: string[] = [];
  for (let i = 0; i < clipInputs.length; i++) {
    const scene = clipInputs[i].scene;
    const sceneCursorMs = Math.round(sceneStartOffsetsSec[i] * 1000);
    if (scene.audioFilename) {
      const voicePath = safeResolveInside(TEMP_TTS_DIR, scene.audioFilename);
      if (voicePath && fs.existsSync(voicePath)) {
        args.push('-i', voicePath);
        const lbl = `av${nextInputIdx}`;
        filterParts.push(
          `[${nextInputIdx}:a]aresample=48000,aformat=sample_rates=48000:channel_layouts=stereo,adelay=${sceneCursorMs}|${sceneCursorMs}[${lbl}]`,
        );
        voiceMixLabels.push(`[${lbl}]`);
        nextInputIdx++;
      }
    }

    if (scene.sfxCue && scene.sfxCue !== 'none') {
      if (scene.sfxCue.startsWith('sfx:')) {
        const sfxFile = safeResolveInside(ASSETS_SFX_DIR, scene.sfxCue.slice(4));
        if (sfxFile && fs.existsSync(sfxFile)) {
          args.push('-i', sfxFile);
          const lbl = `as${nextInputIdx}`;
          filterParts.push(
            `[${nextInputIdx}:a]aresample=48000,aformat=sample_rates=48000:channel_layouts=stereo,volume=0.55,adelay=${sceneCursorMs}|${sceneCursorMs}[${lbl}]`,
          );
          sfxMixLabels.push(`[${lbl}]`);
          nextInputIdx++;
        }
      } else {
        const lavfi = getBuiltinSfxLavfi(scene.sfxCue);
        if (lavfi) {
          args.push('-f', 'lavfi', '-i', lavfi);
          const lbl = `as${nextInputIdx}`;
          filterParts.push(
            `[${nextInputIdx}:a]aresample=48000,aformat=sample_rates=48000:channel_layouts=stereo,adelay=${sceneCursorMs}|${sceneCursorMs}[${lbl}]`,
          );
          sfxMixLabels.push(`[${lbl}]`);
          nextInputIdx++;
        }
      }
    }
  }

  let bgmInputIdx: number | null = null;
  if (params.bgmTrack) {
    const bgmPath = safeResolveInside(ASSETS_BGM_DIR, params.bgmTrack);
    if (bgmPath && fs.existsSync(bgmPath)) {
      args.push('-stream_loop', '-1', '-i', bgmPath);
      bgmInputIdx = nextInputIdx++;
    }
  }

  const finalVideoFilterLabel = '[vfinal]';
  filterParts.push(
    `${finalVideoLabel}scale=trunc(iw/2)*2:trunc(ih/2)*2:out_range=tv,setsar=1,format=yuv420p${finalVideoFilterLabel}`,
  );

  const hasAnyAudio = voiceMixLabels.length > 0 || sfxMixLabels.length > 0 || bgmInputIdx !== null;
  if (!hasAnyAudio) {
    args.push('-f', 'lavfi', '-t', durStr, '-i', 'anullsrc=r=48000:cl=stereo');
    args.push('-filter_complex', filterParts.join(';'));
    args.push('-map', finalVideoFilterLabel, '-map', `${nextInputIdx}:a:0`);
  } else {
    let voiceBusLabel: string | null = null;
    if (voiceMixLabels.length === 1) {
      voiceBusLabel = voiceMixLabels[0];
    } else if (voiceMixLabels.length > 1) {
      filterParts.push(
        `${voiceMixLabels.join('')}amix=inputs=${voiceMixLabels.length}:duration=longest:normalize=0[voicebus]`,
      );
      voiceBusLabel = '[voicebus]';
    }

    const finalLayers: string[] = [];
    if (bgmInputIdx !== null) {
      const vol = Math.max(0, Math.min(1, Number(params.bgmVolume ?? 0.22))).toFixed(2);
      filterParts.push(
        `[${bgmInputIdx}:a]aresample=48000,aformat=sample_rates=48000:channel_layouts=stereo,atrim=0:${durStr},asetpts=PTS-STARTPTS,volume=${vol}[bgmraw]`,
      );
      if (voiceBusLabel && params.autoDucking) {
        filterParts.push(`${voiceBusLabel}asplit=2[vmain][vsc]`);
        filterParts.push(
          `[bgmraw][vsc]sidechaincompress=threshold=0.04:ratio=6:attack=40:release=350[bgmduck]`,
        );
        finalLayers.push('[vmain]', '[bgmduck]');
      } else {
        if (voiceBusLabel) finalLayers.push(voiceBusLabel);
        finalLayers.push('[bgmraw]');
      }
    } else if (voiceBusLabel) {
      finalLayers.push(voiceBusLabel);
    }
    finalLayers.push(...sfxMixLabels);

    if (finalLayers.length === 1) {
      filterParts.push(`${finalLayers[0]}alimiter=limit=0.95,apad=whole_dur=${durStr},atrim=0:${durStr}[aout]`);
    } else {
      filterParts.push(
        `${finalLayers.join('')}amix=inputs=${finalLayers.length}:duration=longest:normalize=0,alimiter=limit=0.95,apad=whole_dur=${durStr},atrim=0:${durStr}[aout]`,
      );
    }
    args.push('-filter_complex', filterParts.join(';'));
    args.push('-map', finalVideoFilterLabel, '-map', '[aout]');
  }

  const cfrFlag = await getFfmpegCfrFlag();
  args.push(
    '-t',
    durStr,
    '-c:v',
    'libx264',
    '-profile:v',
    'high',
    '-level',
    '4.1',
    '-preset',
    'fast',
    '-crf',
    '20',
    '-maxrate',
    '12M',
    '-bufsize',
    '24M',
    '-g',
    '60',
    '-keyint_min',
    '60',
    '-sc_threshold',
    '0',
    '-pix_fmt',
    'yuv420p',
    '-color_range',
    'tv',
    '-colorspace',
    'bt709',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    cfrFlag,
    'cfr',
    '-r',
    '30',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-movflags',
    '+faststart',
    partMp4Path,
  );

  try {
    await runFfmpeg(args);
    await validateYoutubeMp4(partMp4Path, {
      durationSec: totalDurationSec,
      width,
      height,
      fps: 30,
    });
    fs.renameSync(partMp4Path, mp4Path);
  } catch (err) {
    for (const partial of [partMp4Path, mp4Path, srtPath, vttPath, metaPath]) {
      try {
        if (fs.existsSync(partial)) fs.unlinkSync(partial);
      } catch {
        // ignore cleanup errors
      }
    }
    throw err;
  } finally {
    if (tempOverlayFiles.length > 0 && fs.existsSync(tempOverlayDir)) {
      fs.rmSync(tempOverlayDir, { recursive: true, force: true });
    }
  }

  const record: Omit<OutputRecord, 'sizeBytes'> = {
    filename: mp4Filename,
    title: `${params.title} (Anime AI)`,
    mode: 'full',
    style: 'stickman-bw',
    aspectRatio: params.aspectRatio,
    durationSec: Number(totalDurationSec.toFixed(1)),
    fps: 30,
    createdAt: new Date().toISOString(),
    videoUrl: `/api/outputs/${encodeURIComponent(mp4Filename)}`,
    srtUrl: `/api/outputs/${encodeURIComponent(srtFilename)}`,
    vttUrl: `/api/outputs/${encodeURIComponent(vttFilename)}`,
  };
  fs.writeFileSync(metaPath, JSON.stringify(record, null, 2), 'utf-8');

  return {
    filename: mp4Filename,
    videoUrl: record.videoUrl,
    srtUrl: record.srtUrl!,
    vttUrl: record.vttUrl!,
  };
}
