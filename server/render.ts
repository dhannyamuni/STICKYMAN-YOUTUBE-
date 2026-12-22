import { spawn } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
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
  scenes: Scene[];
  framesDir: string;
  frameFormat: 'jpg' | 'png' | null;
  receivedFrames: number;
  receivedFrameIndices: Set<number>;
  status: RenderJobStatus;
  createdAt: string;
}

const sessions = new Map<string, InternalRenderSession>();

function toPublicStatus(s: InternalRenderSession): RenderJobStatus {
  return { ...s.status };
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
  scenes: Scene[];
}): RenderJobStatus {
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
    scenes: params.scenes || [],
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

function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', args, { windowsHide: true });
    let stderr = '';
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      if (stderr.length > 8000) stderr = stderr.slice(-8000);
    });
    proc.on('error', (err) => {
      reject(new Error(`Unable to start ffmpeg: ${err.message}. Run \`npm run doctor\` to verify FFmpeg installation.`));
    });
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg exited with code ${code}: ${stderr.slice(-400)}`));
    });
  });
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

export async function finalizeRenderSession(jobId: string): Promise<RenderJobStatus> {
  const session = sessions.get(jobId);
  if (!session) throw new Error('Render job not found.');

  session.status = {
    ...session.status,
    phase: 'encoding',
    percent: 76,
    message: 'Mixing audio & encoding H.264 1080p MP4 via FFmpeg...',
  };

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
    partMp4Path = path.join(OUTPUTS_DIR, `${baseName}.part.mp4`);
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
        wordTimings: s.wordTimings.filter((w) => w.startSec < takeDur),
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
            `[${nextInputIdx}:a]aresample=44100,aformat=channel_layouts=stereo,adelay=${sceneCursorMs}|${sceneCursorMs}[${lbl}]`,
          );
          voiceMixLabels.push(`[${lbl}]`);
          nextInputIdx++;
        } else {
          console.warn(
            `[render:${session.id}] Missing voiceover file "${scene.audioFilename}" for scene ${si + 1} (${scene.id}).`,
          );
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
              `[${nextInputIdx}:a]aresample=44100,aformat=channel_layouts=stereo,volume=0.55,adelay=${sceneCursorMs}|${sceneCursorMs}[${lbl}]`,
            );
            sfxMixLabels.push(`[${lbl}]`);
            nextInputIdx++;
          } else {
            console.warn(
              `[render:${session.id}] Missing custom SFX file "${sfxName}" for scene ${si + 1} (${scene.id}).`,
            );
          }
        } else {
          const lavfi = getBuiltinSfxLavfi(scene.sfxCue);
          if (lavfi) {
            args.push('-f', 'lavfi', '-i', lavfi);
            const lbl = `s${nextInputIdx}`;
            filterParts.push(
              `[${nextInputIdx}:a]aresample=44100,aformat=channel_layouts=stereo,adelay=${sceneCursorMs}|${sceneCursorMs}[${lbl}]`,
            );
            sfxMixLabels.push(`[${lbl}]`);
            nextInputIdx++;
          } else {
            console.warn(
              `[render:${session.id}] Unknown built-in sfxCue "${scene.sfxCue}" for scene ${si + 1} (${scene.id}).`,
            );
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
        console.warn(`[render:${session.id}] Missing BGM track "${session.bgmTrack}" in /assets/bgm/.`);
      }
    }

    // Ensure at least a silent audio bed exists so MP4 always carries clean AAC track
    const hasAnyAudio = voiceMixLabels.length > 0 || sfxMixLabels.length > 0 || bgmInputIdx !== null;
    const durStr = session.targetDurationSec.toFixed(2);

    if (!hasAnyAudio) {
      args.push('-f', 'lavfi', '-t', durStr, '-i', 'anullsrc=r=44100:cl=stereo');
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
          `[${bgmInputIdx}:a]aresample=44100,aformat=channel_layouts=stereo,atrim=0:${durStr},asetpts=PTS-STARTPTS,volume=${vol}[bgmraw]`,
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
        filterParts.push(`${finalLayers[0]}apad=whole_dur=${durStr}[aout]`);
      } else {
        filterParts.push(
          `${finalLayers.join('')}amix=inputs=${finalLayers.length}:duration=longest:normalize=0,apad=whole_dur=${durStr},atrim=0:${durStr}[aout]`,
        );
      }

      args.push('-filter_complex', filterParts.join(';'));
      args.push('-map', '0:v:0', '-map', '[aout]');
    }

    const crf = session.exportQuality === 'draft' ? '26' : session.exportQuality === 'high' ? '16' : '21';
    args.push(
      '-t',
      durStr,
      '-c:v',
      'libx264',
      '-preset',
      session.exportQuality === 'high' ? 'medium' : 'fast',
      '-crf',
      crf,
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '160k',
      '-movflags',
      '+faststart',
      partMp4Path,
    );

    await runFfmpeg(args);
    fs.renameSync(partMp4Path, mp4Path);

    const record: Omit<OutputRecord, 'sizeBytes'> = {
      filename: mp4Filename,
      title: session.title,
      mode: session.mode,
      style: session.style,
      aspectRatio: session.aspectRatio,
      durationSec: Number(session.targetDurationSec.toFixed(1)),
      fps: session.fps,
      createdAt: new Date().toISOString(),
      videoUrl: `/api/outputs/${encodeURIComponent(mp4Filename)}`,
      srtUrl: `/api/outputs/${encodeURIComponent(srtFilename)}`,
      vttUrl: `/api/outputs/${encodeURIComponent(vttFilename)}`,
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
      message: `Saved to /outputs/${mp4Filename}`,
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
    session.status = {
      ...session.status,
      phase: 'error',
      error: err instanceof Error ? err.message : String(err),
      message: 'Encoding failed.',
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
    return low.endsWith('.mp4') && !low.endsWith('.part.mp4');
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

    return {
      filename: mp4,
      title: meta.title || base,
      mode: meta.mode || 'full',
      style: meta.style || 'stickman-bw',
      aspectRatio: meta.aspectRatio || '16:9',
      durationSec: meta.durationSec || 0,
      fps: meta.fps || 30,
      sizeBytes: stat.size,
      createdAt: meta.createdAt || stat.mtime.toISOString(),
      videoUrl: `/api/outputs/${encodeURIComponent(mp4)}`,
      srtUrl: srtExists ? `/api/outputs/${encodeURIComponent(`${base}.srt`)}` : undefined,
      vttUrl: vttExists ? `/api/outputs/${encodeURIComponent(`${base}.vtt`)}` : undefined,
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
