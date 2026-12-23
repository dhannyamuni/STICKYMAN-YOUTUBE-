import { execFile, spawn } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import type {
  AspectRatio,
  ExportQuality,
  OutputRecord,
  RenderJobStatus,
  Scene,
  VisualStyle,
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

interface InternalRenderSession {
  id: string;
  mode: 'preview20' | 'full';
  title: string;
  style: VisualStyle;
  aspectRatio: AspectRatio;
  fps: number;
  exportQuality: ExportQuality;
  width: number;
  height: number;
  totalFrames: number;
  targetDurationSec: number;
  bgmTrack: string | null;
  bgmVolume: number;
  autoDucking: boolean;
  allowSilent: boolean;
  scenes: Scene[];
  framesDir: string;
  frameFormat: 'jpg' | 'png' | null;
  receivedFrames: number;
  receivedFrameIndices: Set<number>;
  status: RenderJobStatus;
  createdAt: string;
}

const execFileAsync = promisify(execFile);

const sessions = new Map<string, InternalRenderSession>();
const TERMINAL_SESSION_TTL_MS = 2 * 60 * 60 * 1000;
const FFMPEG_TIMEOUT_MS = 8 * 60 * 1000;

function toPublicStatus(s: InternalRenderSession): RenderJobStatus {
  return { ...s.status };
}

function pruneFinishedSessions(): void {
  const cutoff = Date.now() - TERMINAL_SESSION_TTL_MS;
  for (const [id, session] of sessions.entries()) {
    const isTerminal =
      session.status.phase === 'done' ||
      session.status.phase === 'error' ||
      session.status.phase === 'cancelled';
    if (isTerminal && new Date(session.createdAt).getTime() < cutoff) {
      sessions.delete(id);
    }
  }
}

export function cleanupStaleTempRenders(maxAgeHours = 24): {
  removedDirs: number;
  removedTtsFiles: number;
} {
  let removedDirs = 0;
  let removedTtsFiles = 0;
  const maxAgeMs = Math.max(1, maxAgeHours) * 60 * 60 * 1000;
  const cutoff = Date.now() - maxAgeMs;

  if (fs.existsSync(TEMP_RENDER_DIR)) {
    for (const entry of fs.readdirSync(TEMP_RENDER_DIR)) {
      if (entry === 'tts' || entry.startsWith('.')) continue;
      if (sessions.has(entry)) continue;
      const fullPath = path.join(TEMP_RENDER_DIR, entry);
      try {
        const stat = fs.statSync(fullPath);
        if (stat.isDirectory() && entry.startsWith('render-') && stat.mtimeMs < cutoff) {
          fs.rmSync(fullPath, { recursive: true, force: true });
          removedDirs++;
        }
      } catch {
        // ignore individual cleanup errors
      }
    }
  }

  if (fs.existsSync(TEMP_TTS_DIR)) {
    for (const entry of fs.readdirSync(TEMP_TTS_DIR)) {
      if (entry.startsWith('.')) continue;
      const fullPath = path.join(TEMP_TTS_DIR, entry);
      try {
        const stat = fs.statSync(fullPath);
        if (stat.isFile() && stat.mtimeMs < cutoff && !/^custom_/i.test(entry)) {
          fs.unlinkSync(fullPath);
          removedTtsFiles++;
        }
      } catch {
        // ignore individual cleanup errors
      }
    }
  }

  pruneFinishedSessions();
  if (removedDirs > 0 || removedTtsFiles > 0) {
    console.log(
      `[render-cleanup] Removed ${removedDirs} stale temp render folder(s) and ${removedTtsFiles} old TTS file(s) (>${maxAgeHours}h).`,
    );
  }
  return { removedDirs, removedTtsFiles };
}

interface FfprobeStream {
  codec_type?: string;
  codec_name?: string;
  pix_fmt?: string;
  width?: number;
  height?: number;
  nb_frames?: string | number;
  r_frame_rate?: string;
  sample_rate?: string | number;
  channels?: number;
  duration?: string;
}

interface FfprobeResult {
  format?: { format_name?: string; duration?: string; size?: string };
  streams?: FfprobeStream[];
}

function hasValidFtypBox(filePath: string): boolean {
  let fd: number | null = null;
  try {
    fd = fs.openSync(filePath, 'r');
    const header = Buffer.alloc(12);
    const bytesRead = fs.readSync(fd, header, 0, 12, 0);
    if (bytesRead < 12) return false;
    return header.subarray(4, 8).toString('ascii') === 'ftyp';
  } catch {
    return false;
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore
      }
    }
  }
}

export async function validateYoutubeMp4(
  filePath: string,
  expected: { durationSec: number; width: number; height: number; fps: number },
): Promise<{ durationSec: number; width: number; height: number; fps: number; nbFrames: number }> {
  const { stdout } = await execFileAsync(
    'ffprobe',
    [
      '-v',
      'error',
      '-print_format',
      'json',
      '-show_format',
      '-show_streams',
      filePath,
    ],
    { timeout: 15000, windowsHide: true },
  );

  const parsed = JSON.parse(stdout) as FfprobeResult;
  const streams = parsed.streams || [];
  const video = streams.find((s) => s.codec_type === 'video');
  const audio = streams.find((s) => s.codec_type === 'audio');
  const errors: string[] = [];

  if (!hasValidFtypBox(filePath)) {
    errors.push('Missing MP4 ftyp header box in first 12 bytes.');
  }

  const formatName = String(parsed.format?.format_name || '');
  if (!formatName.toLowerCase().includes('mp4')) {
    errors.push(`Container format_name must include "mp4", got "${formatName || 'missing'}".`);
  }

  if (!video) {
    errors.push('Missing video stream.');
  } else {
    if (video.codec_name !== 'h264') {
      errors.push(`Video codec must be h264, got "${video.codec_name || 'unknown'}".`);
    }
    if (video.pix_fmt !== 'yuv420p') {
      errors.push(`Video pix_fmt must be yuv420p, got "${video.pix_fmt || 'unknown'}".`);
    }
    const w = Number(video.width || 0);
    const h = Number(video.height || 0);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
      errors.push(`Invalid video dimensions: ${w}x${h}.`);
    } else if (w % 2 !== 0 || h % 2 !== 0) {
      errors.push(`Video dimensions must be even for YouTube H.264, got ${w}x${h}.`);
    }
    const nbFrames = Number(video.nb_frames || 0);
    if (!Number.isFinite(nbFrames) || nbFrames <= 0) {
      errors.push(`Video nb_frames must be > 0, got "${video.nb_frames ?? 'missing'}".`);
    }
  }

  if (!audio) {
    errors.push('Missing audio stream.');
  } else {
    if (audio.codec_name !== 'aac') {
      errors.push(`Audio codec must be aac, got "${audio.codec_name || 'unknown'}".`);
    }
    if (String(audio.sample_rate) !== '48000') {
      errors.push(`Audio sample_rate must be 48000, got "${audio.sample_rate ?? 'missing'}".`);
    }
    if (Number(audio.channels) !== 2) {
      errors.push(`Audio channels must be 2 (stereo), got "${audio.channels ?? 'missing'}".`);
    }
    const audioFrames = Number(audio.nb_frames || 0);
    if (!Number.isFinite(audioFrames) || audioFrames <= 0) {
      errors.push(`Audio nb_frames must be > 0, got "${audio.nb_frames ?? 'missing'}".`);
    }
  }

  const durationSec = Number(parsed.format?.duration);
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    errors.push(`Format duration must be finite and > 0, got "${parsed.format?.duration ?? 'missing'}".`);
  }

  if (video && audio && Number.isFinite(durationSec) && durationSec > 0) {
    const rawVideoDur = Number(video.duration);
    const rawAudioDur = Number(audio.duration);
    const videoDuration = Number.isFinite(rawVideoDur) && rawVideoDur > 0 ? rawVideoDur : durationSec;
    const audioDuration = Number.isFinite(rawAudioDur) && rawAudioDur > 0 ? rawAudioDur : durationSec;
    const avDelta = Math.abs(videoDuration - audioDuration);
    if (avDelta >= 0.5) {
      errors.push(
        `Video/audio duration mismatch: video=${videoDuration.toFixed(3)}s vs audio=${audioDuration.toFixed(3)}s (Δ${avDelta.toFixed(3)}s >= 0.5s).`,
      );
    }
  }

  if (errors.length > 0) {
    throw new Error(`YouTube MP4 validation gate failed: ${errors.join(' ')}`);
  }

  // Fast decode check on the first 5 seconds to catch bitstream/container corruption
  try {
    const { stderr: decodeStderr } = await execFileAsync(
      'ffmpeg',
      ['-v', 'error', '-i', filePath, '-t', '5', '-f', 'null', '-'],
      { timeout: 20000, maxBuffer: 2 * 1024 * 1024, windowsHide: true },
    );
    if (decodeStderr.trim()) {
      throw new Error(`Decode errors detected: ${decodeStderr.trim().slice(0, 300)}`);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`YouTube MP4 decode check failed: ${msg}`, { cause: err });
  }

  let parsedFps = expected.fps;
  if (video?.r_frame_rate && video.r_frame_rate.includes('/')) {
    const [num, den] = video.r_frame_rate.split('/').map(Number);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) {
      parsedFps = Number((num / den).toFixed(2));
    }
  }

  return {
    durationSec: Number(durationSec.toFixed(2)),
    width: Number(video?.width || expected.width),
    height: Number(video?.height || expected.height),
    fps: parsedFps || expected.fps,
    nbFrames: Number(video?.nb_frames || 0),
  };
}

export function evaluateVoiceoverReadiness(
  scenes: Scene[],
  allowSilent = false,
): { ok: boolean; voicedCount: number; totalScenes: number; error?: string } {
  const totalScenes = scenes.length;
  const voicedCount = scenes.filter((s) => Boolean(s.audioFilename || s.audioUrl)).length;
  if (totalScenes > 0 && voicedCount === 0 && !allowSilent) {
    return {
      ok: false,
      voicedCount,
      totalScenes,
      error: `No voiceover audio generated (0/${totalScenes} scenes voiced). Click "Generate Voiceover" first, or check "Silent / No Voice" to export without narration.`,
    };
  }
  return { ok: true, voicedCount, totalScenes };
}

export function startRenderSession(params: {
  mode: 'preview20' | 'full';
  title: string;
  style: VisualStyle;
  aspectRatio: AspectRatio;
  fps: number;
  exportQuality?: ExportQuality;
  totalFrames: number;
  targetDurationSec: number;
  bgmTrack: string | null;
  bgmVolume: number;
  autoDucking: boolean;
  allowSilent?: boolean;
  scenes: Scene[];
}): RenderJobStatus {
  const scenes = params.scenes || [];
  const allowSilent = Boolean(params.allowSilent);
  const voiceCheck = evaluateVoiceoverReadiness(scenes, allowSilent);
  if (!voiceCheck.ok) {
    throw new Error(voiceCheck.error);
  }
  cleanupStaleTempRenders(24);
  const id = `render-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const fps = Math.max(12, Math.min(60, Math.round(params.fps || 30)));
  const totalFrames = Math.max(1, Math.min(18000, Math.round(params.totalFrames)));
  const quality: ExportQuality =
    params.exportQuality === 'draft' || params.exportQuality === 'high' ? params.exportQuality : 'standard';
  const width =
    quality === 'draft'
      ? params.aspectRatio === '9:16' ? 720 : 1280
      : params.aspectRatio === '9:16' ? 1080 : 1920;
  const height =
    quality === 'draft'
      ? params.aspectRatio === '9:16' ? 1280 : 720
      : params.aspectRatio === '9:16' ? 1920 : 1080;

  const framesDir = path.join(TEMP_RENDER_DIR, id);
  fs.mkdirSync(framesDir, { recursive: true });

  const session: InternalRenderSession = {
    id,
    mode: params.mode === 'preview20' ? 'preview20' : 'full',
    title: (params.title || 'Stickman Explainer').slice(0, 80),
    style: params.style,
    aspectRatio: params.aspectRatio,
    fps,
    exportQuality: quality,
    width,
    height,
    totalFrames,
    targetDurationSec: Math.max(0.5, Number(params.targetDurationSec) || totalFrames / fps),
    bgmTrack: params.bgmTrack || null,
    bgmVolume: Math.max(0, Math.min(1, Number(params.bgmVolume ?? 0.22))),
    autoDucking: Boolean(params.autoDucking),
    allowSilent,
    scenes,
    framesDir,
    frameFormat: null,
    receivedFrames: 0,
    receivedFrameIndices: new Set<number>(),
    createdAt: new Date().toISOString(),
    status: {
      id,
      mode: params.mode === 'preview20' ? 'preview20' : 'full',
      phase: 'uploading',
      currentFrame: 0,
      totalFrames,
      percent: 0,
      message: `Preparing ${width}x${height} frame buffer...`,
    },
  };

  sessions.set(id, session);
  return toPublicStatus(session);
}

export function appendRenderFrames(
  jobId: string,
  frames: Array<{ index: number; dataUrl: string }>,
): RenderJobStatus {
  const session = sessions.get(jobId);
  if (!session) throw new Error('Render job not found.');
  if (session.status.phase === 'cancelled') throw new Error('Render job was cancelled.');

  for (const frame of frames) {
    const idx = Number(frame.index);
    if (!Number.isInteger(idx) || idx < 0 || idx >= session.totalFrames + 10) {
      console.warn(`[render:${session.id}] Ignored out-of-range frame index: ${frame.index}`);
      continue;
    }
    const isPng = /^data:image\/png;base64,/i.test(frame.dataUrl);
    const fmt: 'jpg' | 'png' = isPng ? 'png' : 'jpg';
    if (session.frameFormat === null) {
      session.frameFormat = fmt;
    } else if (session.frameFormat !== fmt) {
      throw new Error(`Mixed frame formats received (${session.frameFormat} vs ${fmt}) in render job ${session.id}.`);
    }
    const base64 = frame.dataUrl.replace(/^data:image\/(jpeg|jpg|png);base64,/i, '');
    const buf = Buffer.from(base64, 'base64');
    if (buf.length === 0) {
      throw new Error(`Received empty image payload for frame index ${idx}.`);
    }
    const filename = `frame_${String(idx + 1).padStart(6, '0')}.${fmt}`;
    fs.writeFileSync(path.join(session.framesDir, filename), buf);
    session.receivedFrameIndices.add(idx);
    session.receivedFrames = session.receivedFrameIndices.size;
  }

  const pct = Math.min(72, Math.round((session.receivedFrames / session.totalFrames) * 72));
  session.status = {
    ...session.status,
    phase: 'uploading',
    currentFrame: session.receivedFrames,
    percent: pct,
    message: `Captured frame ${session.receivedFrames} / ${session.totalFrames}`,
  };
  return toPublicStatus(session);
}

export function cancelRenderSession(jobId: string): void {
  const session = sessions.get(jobId);
  if (!session) return;
  session.status = {
    ...session.status,
    phase: 'cancelled',
    message: 'Render cancelled.',
  };
  try {
    fs.rmSync(session.framesDir, { recursive: true, force: true });
  } catch {
    // ignore cleanup errors
  }
}

export function getRenderStatus(jobId: string): RenderJobStatus | null {
  const session = sessions.get(jobId);
  return session ? toPublicStatus(session) : null;
}

let cachedCfrFlag: '-fps_mode' | '-vsync' | null = null;

export async function getFfmpegCfrFlag(): Promise<'-fps_mode' | '-vsync'> {
  if (cachedCfrFlag) return cachedCfrFlag;
  try {
    const { stdout, stderr } = await execFileAsync(
      'ffmpeg',
      ['-hide_banner', '-h', 'full'],
      { timeout: 5000, maxBuffer: 8 * 1024 * 1024, windowsHide: true },
    );
    cachedCfrFlag = /(?:^|\n)-fps_mode\b/.test(`${stdout}\n${stderr}`) ? '-fps_mode' : '-vsync';
  } catch {
    cachedCfrFlag = '-vsync';
  }
  return cachedCfrFlag;
}

function runFfmpeg(args: string[], timeoutMs = FFMPEG_TIMEOUT_MS): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', args, { windowsHide: true });
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      proc.kill('SIGKILL');
    }, timeoutMs);

    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      if (stderr.length > 8000) stderr = stderr.slice(-8000);
    });
    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(new Error(`Unable to start ffmpeg: ${err.message}. Run \`bun run doctor\` to verify FFmpeg installation.`));
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      if (timedOut) {
        reject(new Error(`FFmpeg encoding timed out after ${Math.round(timeoutMs / 1000)}s.`));
      } else if (code === 0) {
        resolve();
      } else {
        reject(new Error(`FFmpeg exited with code ${code}: ${stderr.slice(-400)}`));
      }
    });
  });
}

function getBuiltinSfxLavfi(cue: string): string | null {
  switch (cue) {
    case 'pop':
      return 'sine=frequency=620:duration=0.09:sample_rate=48000,afade=t=out:st=0.02:d=0.07,volume=0.28';
    case 'chime':
      return 'sine=frequency=880:duration=0.35:sample_rate=48000,afade=t=out:st=0.06:d=0.29,volume=0.18';
    case 'whoosh':
      return 'anoisesrc=d=0.24:c=pink:r=48000:a=0.18,bandpass=f=700:width_type=h:w=900,afade=t=in:st=0:d=0.05,afade=t=out:st=0.08:d=0.16';
    case 'typing':
      return 'anoisesrc=d=0.06:c=white:r=48000:a=0.16,highpass=f=1800,afade=t=out:st=0.01:d=0.05';
    default:
      return null;
  }
}

export async function finalizeRenderSession(jobId: string): Promise<RenderJobStatus> {
  const session = sessions.get(jobId);
  if (!session) throw new Error('Render job not found.');

  session.status = {
    ...session.status,
    phase: 'encoding',
    percent: 76,
    message: 'Mixing audio & encoding H.264 1080p MP4 via FFmpeg...',
  };

  const warnings: string[] = [];
  let mp4Path = '';
  let partMp4Path = '';
  let srtPath = '';
  let vttPath = '';
  let metaPath = '';

  try {
    fs.mkdirSync(OUTPUTS_DIR, { recursive: true });
    const slug = sanitizeFilename(session.title.toLowerCase().replace(/\s+/g, '-')).slice(0, 32) || 'stickman';
    const qualityTag = session.exportQuality === 'draft' ? '720p' : session.exportQuality === 'high' ? '1080p-master' : '1080p';
    const baseName = `${slug}-${session.mode === 'preview20' ? 'preview20s' : qualityTag}-${Date.now()}`;
    const mp4Filename = `${baseName}.mp4`;
    const srtFilename = `${baseName}.srt`;
    const vttFilename = `${baseName}.vtt`;
    const metaFilename = `${baseName}.json`;

    mp4Path = path.join(OUTPUTS_DIR, mp4Filename);
    partMp4Path = path.join(OUTPUTS_DIR, `${baseName}.tmp.mp4`);
    srtPath = path.join(OUTPUTS_DIR, srtFilename);
    vttPath = path.join(OUTPUTS_DIR, vttFilename);
    metaPath = path.join(OUTPUTS_DIR, metaFilename);

    // Save companion subtitles capped to rendered duration
    let acc = 0;
    const trimmedScenes: Scene[] = [];
    for (const s of session.scenes) {
      if (acc >= session.targetDurationSec) break;
      const takeDur = Math.min(s.durationSec, session.targetDurationSec - acc);
      trimmedScenes.push({
        ...s,
        durationSec: takeDur,
        wordTimings: (s.wordTimings || []).filter((w) => w.startSec < takeDur),
      });
      acc += takeDur;
    }
    fs.writeFileSync(srtPath, formatSrt(trimmedScenes), 'utf-8');
    fs.writeFileSync(vttPath, formatVtt(trimmedScenes), 'utf-8');

    // Contiguous frame gap check before invoking FFmpeg
    const missingIndices: number[] = [];
    for (let i = 0; i < session.totalFrames; i++) {
      if (!session.receivedFrameIndices.has(i)) {
        missingIndices.push(i);
      }
    }
    if (missingIndices.length > 0) {
      const sample = missingIndices.slice(0, 8).join(', ');
      throw new Error(
        `Render aborted: ${missingIndices.length} missing frame(s) out of ${session.totalFrames} (indices: ${sample}${missingIndices.length > 8 ? ', ...' : ''}).`,
      );
    }

    const ext = session.frameFormat === 'png' ? 'png' : 'jpg';
    const args: string[] = [
      '-y',
      '-framerate',
      String(session.fps),
      '-i',
      path.join(session.framesDir, `frame_%06d.${ext}`),
    ];

    // Collect audio inputs safely
    let nextInputIdx = 1;
    const filterParts: string[] = [];
    const voiceMixLabels: string[] = [];
    const sfxMixLabels: string[] = [];

    let sceneCursorMs = 0;
    for (let si = 0; si < trimmedScenes.length; si++) {
      const scene = trimmedScenes[si];
      if (scene.audioFilename) {
        const voicePath = safeResolveInside(TEMP_TTS_DIR, scene.audioFilename);
        if (voicePath && fs.existsSync(voicePath)) {
          args.push('-i', voicePath);
          const lbl = `v${nextInputIdx}`;
          filterParts.push(
            `[${nextInputIdx}:a]aresample=48000,aformat=sample_rates=48000:channel_layouts=stereo,adelay=${sceneCursorMs}|${sceneCursorMs}[${lbl}]`,
          );
          voiceMixLabels.push(`[${lbl}]`);
          nextInputIdx++;
        } else {
          const msg = `Missing voiceover file "${scene.audioFilename}" for scene ${si + 1} (${scene.id}).`;
          warnings.push(msg);
          console.warn(`[render:${session.id}] ${msg}`);
        }
      }

      if (scene.sfxCue && scene.sfxCue !== 'none') {
        if (scene.sfxCue.startsWith('sfx:')) {
          const sfxName = scene.sfxCue.slice(4);
          const sfxFile = safeResolveInside(ASSETS_SFX_DIR, sfxName);
          if (sfxFile && fs.existsSync(sfxFile)) {
            args.push('-i', sfxFile);
            const lbl = `s${nextInputIdx}`;
            filterParts.push(
              `[${nextInputIdx}:a]aresample=48000,aformat=sample_rates=48000:channel_layouts=stereo,volume=0.55,adelay=${sceneCursorMs}|${sceneCursorMs}[${lbl}]`,
            );
            sfxMixLabels.push(`[${lbl}]`);
            nextInputIdx++;
          } else {
            const msg = `Missing custom SFX file "${sfxName}" for scene ${si + 1} (${scene.id}).`;
            warnings.push(msg);
            console.warn(`[render:${session.id}] ${msg}`);
          }
        } else {
          const lavfi = getBuiltinSfxLavfi(scene.sfxCue);
          if (lavfi) {
            args.push('-f', 'lavfi', '-i', lavfi);
            const lbl = `s${nextInputIdx}`;
            filterParts.push(
              `[${nextInputIdx}:a]aresample=48000,aformat=sample_rates=48000:channel_layouts=stereo,adelay=${sceneCursorMs}|${sceneCursorMs}[${lbl}]`,
            );
            sfxMixLabels.push(`[${lbl}]`);
            nextInputIdx++;
          } else {
            const msg = `Unknown built-in sfxCue "${scene.sfxCue}" for scene ${si + 1} (${scene.id}).`;
            warnings.push(msg);
            console.warn(`[render:${session.id}] ${msg}`);
          }
        }
      }

      sceneCursorMs += Math.round(scene.durationSec * 1000);
    }

    // Optional BGM track from /assets/bgm
    let bgmInputIdx: number | null = null;
    if (session.bgmTrack) {
      const bgmPath = safeResolveInside(ASSETS_BGM_DIR, session.bgmTrack);
      if (bgmPath && fs.existsSync(bgmPath)) {
        args.push('-stream_loop', '-1', '-i', bgmPath);
        bgmInputIdx = nextInputIdx++;
      } else {
        const msg = `Missing BGM track "${session.bgmTrack}" in /assets/bgm/.`;
        warnings.push(msg);
        console.warn(`[render:${session.id}] ${msg}`);
      }
    }

    if (trimmedScenes.length > 0 && voiceMixLabels.length === 0) {
      if (!session.allowSilent) {
        throw new Error(
          `Render aborted: 0/${trimmedScenes.length} scenes have valid voiceover audio on disk. Click "Generate Voiceover" first, or enable "Silent / No Voice" to export without narration.`,
        );
      }
      const silentMsg = `Exported without voiceover (0/${trimmedScenes.length} scenes voiced; Silent / No Voice enabled).`;
      warnings.push(silentMsg);
      console.warn(`[render:${session.id}] ${silentMsg}`);
    }

    // Ensure at least a silent 48kHz stereo audio bed exists so MP4 always carries clean AAC track
    const hasAnyAudio = voiceMixLabels.length > 0 || sfxMixLabels.length > 0 || bgmInputIdx !== null;
    const durStr = session.targetDurationSec.toFixed(2);
    // Guarantee even output dimensions, TV color range, and SAR 1:1 (required for YouTube H.264)
    const evenScaleFilter = 'scale=trunc(iw/2)*2:trunc(ih/2)*2:out_range=tv,setsar=1';

    if (!hasAnyAudio) {
      args.push('-f', 'lavfi', '-t', durStr, '-i', 'anullsrc=r=48000:cl=stereo');
      args.push('-vf', evenScaleFilter);
      args.push('-map', '0:v:0', '-map', `${nextInputIdx}:a:0`);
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
        const vol = session.bgmVolume.toFixed(2);
        filterParts.push(
          `[${bgmInputIdx}:a]aresample=48000,aformat=sample_rates=48000:channel_layouts=stereo,atrim=0:${durStr},asetpts=PTS-STARTPTS,volume=${vol}[bgmraw]`,
        );
        if (voiceBusLabel && session.autoDucking) {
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
        filterParts.push(
          `${finalLayers[0]}aresample=48000,aformat=sample_rates=48000:channel_layouts=stereo,loudnorm=I=-14:TP=-1.5:LRA=11,alimiter=limit=0.95,apad=whole_dur=${durStr},atrim=0:${durStr},asetpts=PTS-STARTPTS[aout]`,
        );
      } else {
        filterParts.push(
          `${finalLayers.join('')}amix=inputs=${finalLayers.length}:duration=longest:normalize=0,aresample=48000,aformat=sample_rates=48000:channel_layouts=stereo,loudnorm=I=-14:TP=-1.5:LRA=11,alimiter=limit=0.95,apad=whole_dur=${durStr},atrim=0:${durStr},asetpts=PTS-STARTPTS[aout]`,
        );
      }

      args.push('-filter_complex', filterParts.join(';'));
      args.push('-vf', evenScaleFilter);
      args.push('-map', '0:v:0', '-map', '[aout]');
    }

    const crf = session.exportQuality === 'draft' ? '26' : session.exportQuality === 'high' ? '16' : '21';
    const gopSize = String(session.fps * 2);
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
      session.exportQuality === 'high' ? 'medium' : 'fast',
      '-crf',
      crf,
      '-maxrate',
      '12M',
      '-bufsize',
      '24M',
      '-g',
      gopSize,
      '-keyint_min',
      gopSize,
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
      String(session.fps),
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

    await runFfmpeg(args);

    const tmpSizeBytes = fs.statSync(partMp4Path).size;
    if (tmpSizeBytes === 0) {
      throw new Error('FFmpeg produced an empty MP4 output file.');
    }

    // Strict post-render ffprobe gate BEFORE promoting .tmp.mp4 -> .mp4
    const probed = await validateYoutubeMp4(partMp4Path, {
      durationSec: Number(session.targetDurationSec.toFixed(2)),
      width: session.width,
      height: session.height,
      fps: session.fps,
    });

    fs.renameSync(partMp4Path, mp4Path);
    const sizeBytes = fs.statSync(mp4Path).size;
    const resolution = `${probed.width}x${probed.height}`;
    const relMp4Path = `outputs/${mp4Filename}`;
    const relSrtPath = `outputs/${srtFilename}`;
    const relVttPath = `outputs/${vttFilename}`;
    const relMetaPath = `outputs/${metaFilename}`;

    const record: OutputRecord = {
      filename: mp4Filename,
      title: session.title,
      mode: session.mode,
      style: session.style,
      aspectRatio: session.aspectRatio,
      durationSec: probed.durationSec,
      fps: probed.fps,
      width: probed.width,
      height: probed.height,
      resolution,
      sizeBytes,
      createdAt: new Date().toISOString(),
      videoUrl: `/api/outputs/${encodeURIComponent(mp4Filename)}`,
      srtUrl: `/api/outputs/${encodeURIComponent(srtFilename)}`,
      vttUrl: `/api/outputs/${encodeURIComponent(vttFilename)}`,
      metaUrl: `/api/outputs/${encodeURIComponent(metaFilename)}`,
      outputPath: relMp4Path,
      srtPath: relSrtPath,
      vttPath: relVttPath,
      metaPath: relMetaPath,
      warnings,
    };
    fs.writeFileSync(metaPath, JSON.stringify(record, null, 2), 'utf-8');

    session.status = {
      ...session.status,
      phase: 'done',
      currentFrame: session.totalFrames,
      percent: 100,
      outputFilename: mp4Filename,
      outputUrl: record.videoUrl,
      srtUrl: record.srtUrl,
      vttUrl: record.vttUrl,
      metaUrl: record.metaUrl,
      outputPath: relMp4Path,
      srtPath: relSrtPath,
      vttPath: relVttPath,
      metaPath: relMetaPath,
      durationSec: probed.durationSec,
      width: probed.width,
      height: probed.height,
      resolution,
      fps: probed.fps,
      sizeBytes,
      warnings,
      message: `Saved to /${relMp4Path}`,
    };

    try {
      fs.rmSync(session.framesDir, { recursive: true, force: true });
    } catch {
      // ignore
    }

    return toPublicStatus(session);
  } catch (err) {
    for (const partial of [partMp4Path, mp4Path, srtPath, vttPath, metaPath]) {
      try {
        if (partial && fs.existsSync(partial)) fs.unlinkSync(partial);
      } catch {
        // ignore
      }
    }
    const errMsg = err instanceof Error ? err.message : String(err);
    console.error(`[render:${session.id}] Export failed & cleaned up: ${errMsg}`);
    session.status = {
      ...session.status,
      phase: 'error',
      error: errMsg,
      message: `Export failed: ${errMsg}`,
    };
    try {
      fs.rmSync(session.framesDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
    return toPublicStatus(session);
  }
}

export function listOutputs(): OutputRecord[] {
  if (!fs.existsSync(OUTPUTS_DIR)) return [];
  const entries = fs.readdirSync(OUTPUTS_DIR);
  const mp4s = entries.filter((f) => {
    const low = f.toLowerCase();
    return low.endsWith('.mp4') && !low.endsWith('.part.mp4') && !low.endsWith('.tmp.mp4');
  });

  const records: OutputRecord[] = mp4s.map((mp4) => {
    const mp4Path = path.join(OUTPUTS_DIR, mp4);
    const stat = fs.statSync(mp4Path);
    const base = mp4.replace(/\.mp4$/i, '');
    const metaPath = path.join(OUTPUTS_DIR, `${base}.json`);
    const srtExists = fs.existsSync(path.join(OUTPUTS_DIR, `${base}.srt`));
    const vttExists = fs.existsSync(path.join(OUTPUTS_DIR, `${base}.vtt`));

    let meta: Partial<OutputRecord> = {};
    if (fs.existsSync(metaPath)) {
      try {
        meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8')) as Partial<OutputRecord>;
      } catch {
        meta = {};
      }
    }

    const jsonExists = fs.existsSync(metaPath);
    return {
      filename: mp4,
      title: meta.title || base,
      mode: meta.mode || 'full',
      style: meta.style || 'stickman-bw',
      aspectRatio: meta.aspectRatio || '16:9',
      durationSec: meta.durationSec || 0,
      fps: meta.fps || 30,
      width: meta.width,
      height: meta.height,
      resolution: meta.resolution,
      sizeBytes: stat.size,
      createdAt: meta.createdAt || stat.mtime.toISOString(),
      videoUrl: `/api/outputs/${encodeURIComponent(mp4)}`,
      srtUrl: srtExists ? `/api/outputs/${encodeURIComponent(`${base}.srt`)}` : undefined,
      vttUrl: vttExists ? `/api/outputs/${encodeURIComponent(`${base}.vtt`)}` : undefined,
      metaUrl: jsonExists ? `/api/outputs/${encodeURIComponent(`${base}.json`)}` : undefined,
      outputPath: meta.outputPath || `outputs/${mp4}`,
      srtPath: srtExists ? meta.srtPath || `outputs/${base}.srt` : undefined,
      vttPath: vttExists ? meta.vttPath || `outputs/${base}.vtt` : undefined,
      metaPath: jsonExists ? meta.metaPath || `outputs/${base}.json` : undefined,
      warnings: Array.isArray(meta.warnings) ? meta.warnings : undefined,
    };
  });

  return records.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function deleteOutput(filename: string): boolean {
  const mp4Path = safeResolveInside(OUTPUTS_DIR, filename);
  if (!mp4Path || !fs.existsSync(mp4Path) || !filename.toLowerCase().endsWith('.mp4')) {
    return false;
  }
  const base = filename.replace(/\.mp4$/i, '');
  for (const ext of ['.mp4', '.srt', '.vtt', '.json']) {
    const p = safeResolveInside(OUTPUTS_DIR, `${base}${ext}`);
    if (p && fs.existsSync(p)) {
      fs.unlinkSync(p);
    }
  }
  return true;
}
