import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import type { SkitDocument, VoiceDocument } from '../src/shared/skit.ts';
import { validateSkitDocument } from '../src/shared/skit.ts';
import { getCharacterLibrary } from './characters.ts';
import {
  buildAndWriteManifest,
  buildSubtitlesFromTimeline,
  compileSkitTimeline,
  renderContactSheetPng,
  renderThumbnailPng,
} from './director.ts';
import {
  ASSETS_BACKGROUNDS_DIR,
  ASSETS_BGM_DIR,
  OUTPUTS_DIR,
  safeResolveInside,
  sanitizeFilename,
  SCRIPTS_DIR,
  TEMP_RENDER_DIR,
} from './paths.ts';
import { findPythonBinary } from './doctor.ts';
import { getFfmpegCfrFlag, validateYoutubeMp4 } from './render.ts';
import { synthesizeSkitVoicePack } from './tts.ts';

const execFileAsync = promisify(execFile);

export type HeadlessJobStatus = 'queued' | 'running' | 'done' | 'error';

export interface HeadlessJobRecord {
  jobId: string;
  skitId: string;
  status: HeadlessJobStatus;
  progress: number;
  message: string;
  outputs: {
    mp4?: string;
    srt?: string;
    vtt?: string;
    manifest?: string;
    sheet?: string;
    thumbnail?: string;
  };
  error?: string;
  createdAt: string;
  updatedAt: string;
}

const jobStore = new Map<string, HeadlessJobRecord>();

export function getHeadlessJob(jobId: string): HeadlessJobRecord | null {
  return jobStore.get(jobId) || null;
}

async function renderSkitMp4(params: {
  skit: SkitDocument;
  voice: VoiceDocument;
  mp4Path: string;
  onProgress: (pct: number, msg: string) => void;
}): Promise<{ width: number; height: number; durationSec: number }> {
  const { skit, voice, mp4Path } = params;
  const timeline = compileSkitTimeline(skit, voice);
  const fps = timeline.fps;
  const width = timeline.width;
  const height = timeline.height;
  const durSec = Math.max(1, Number((timeline.totalDurationMs / 1000).toFixed(3)));
  const durStr = durSec.toFixed(3);

  const bgCandidate = safeResolveInside(ASSETS_BACKGROUNDS_DIR, path.basename(skit.stage.background || ''));
  const bgPath =
    bgCandidate && fs.existsSync(bgCandidate)
      ? bgCandidate
      : path.join(ASSETS_BACKGROUNDS_DIR, 'fountain_square.png');

  const tmpDir = path.join(TEMP_RENDER_DIR, `job_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`);
  fs.mkdirSync(tmpDir, { recursive: true });
  const partMp4Path = `${mp4Path}.tmp.mp4`;
  const py = await findPythonBinary();
  const overlayScript = path.join(SCRIPTS_DIR, 'render-harfbuzz-overlay.py');

  try {
    const args: string[] = ['-y', '-v', 'error'];
    if (fs.existsSync(bgPath)) {
      args.push('-loop', '1', '-t', durStr, '-i', bgPath);
    } else {
      args.push('-f', 'lavfi', '-t', durStr, '-i', `color=c=0x1e293b:s=${width}x${height}:r=${fps}`);
    }

    let nextInputIdx = 1;
    const filterParts: string[] = [
      `[0:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},fps=${fps}[vbase]`,
    ];
    let currentVideoLabel = '[vbase]';

    // Burn HarfBuzz-shaped Tamil caption + hook overlays per beat
    if (py && fs.existsSync(overlayScript)) {
      params.onProgress(55, 'Shaping HarfBuzz Tamil caption overlays...');
      for (let i = 0; i < timeline.beats.length; i++) {
        const beat = timeline.beats[i];
        const ovPath = path.join(tmpDir, `ov_${i}.png`);
        try {
          await execFileAsync(
            py.cmd,
            [
              overlayScript,
              '--json',
              JSON.stringify({
                out: ovPath,
                width,
                height,
                headline: skit.stage.overlay?.hookBanner || '',
                caption: beat.captionText,
                vertical: skit.format.aspectRatio === '9:16',
              }),
            ],
            { timeout: 15000, windowsHide: true },
          );
          if (fs.existsSync(ovPath)) {
            args.push('-i', ovPath);
            const inIdx = nextInputIdx++;
            const startSec = (beat.startMs / 1000).toFixed(3);
            const endSec = (beat.endMs / 1000).toFixed(3);
            const outLbl = `[vov${i}]`;
            filterParts.push(
              `${currentVideoLabel}[${inIdx}:v]overlay=0:0:enable='between(t,${startSec},${endSec})'${outLbl}`,
            );
            currentVideoLabel = outLbl;
          }
        } catch {
          // Non-fatal overlay failure: continue with video
        }
      }
    }

    filterParts.push(
      `${currentVideoLabel}scale=trunc(iw/2)*2:trunc(ih/2)*2:out_range=tv,setsar=1,format=yuv420p[vfinal]`,
    );

    // Mix per-beat voice audio aligned to timeline offsets
    const voiceLabels: string[] = [];
    for (const beat of timeline.beats) {
      if (!beat.audioPath) continue;
      const absAudio = path.resolve(process.cwd(), beat.audioPath);
      if (!absAudio.startsWith(OUTPUTS_DIR + path.sep) || !fs.existsSync(absAudio)) continue;
      args.push('-i', absAudio);
      const inIdx = nextInputIdx++;
      const delayMs = Math.max(0, Math.round(beat.audioStartMs));
      const lbl = `[va${inIdx}]`;
      filterParts.push(
        `[${inIdx}:a]aresample=48000,aformat=sample_rates=48000:channel_layouts=stereo,adelay=${delayMs}|${delayMs}${lbl}`,
      );
      voiceLabels.push(lbl);
    }

    let bgmLabel: string | null = null;
    if (skit.stage.bgm?.track) {
      const bgmPath = safeResolveInside(ASSETS_BGM_DIR, skit.stage.bgm.track);
      if (bgmPath && fs.existsSync(bgmPath)) {
        args.push('-stream_loop', '-1', '-i', bgmPath);
        const bgmIdx = nextInputIdx++;
        const vol = Math.max(0, Math.min(1, Number(skit.stage.bgm.volume ?? 0.16))).toFixed(2);
        filterParts.push(
          `[${bgmIdx}:a]aresample=48000,aformat=sample_rates=48000:channel_layouts=stereo,atrim=0:${durStr},asetpts=PTS-STARTPTS,volume=${vol}[bgmraw]`,
        );
        bgmLabel = '[bgmraw]';
      }
    }

    let audioOutLabel: string;
    if (voiceLabels.length === 0 && !bgmLabel) {
      args.push('-f', 'lavfi', '-t', durStr, '-i', 'anullsrc=r=48000:cl=stereo');
      audioOutLabel = `${nextInputIdx}:a:0`;
    } else if (bgmLabel && voiceLabels.length > 0) {
      filterParts.push(
        `${voiceLabels.join('')}amix=inputs=${voiceLabels.length}:duration=longest:normalize=0,asplit=2[vmain][vsc]`,
        `${bgmLabel}[vsc]sidechaincompress=threshold=0.04:ratio=6:attack=40:release=350[bgmduck]`,
        `[vmain][bgmduck]amix=inputs=2:duration=longest:normalize=0,alimiter=limit=0.95,apad=whole_dur=${durStr},atrim=0:${durStr}[aout]`,
      );
      audioOutLabel = '[aout]';
    } else if (voiceLabels.length === 1) {
      filterParts.push(`${voiceLabels[0]}alimiter=limit=0.95,apad=whole_dur=${durStr},atrim=0:${durStr}[aout]`);
      audioOutLabel = '[aout]';
    } else if (voiceLabels.length > 1) {
      filterParts.push(
        `${voiceLabels.join('')}amix=inputs=${voiceLabels.length}:duration=longest:normalize=0,alimiter=limit=0.95,apad=whole_dur=${durStr},atrim=0:${durStr}[aout]`,
      );
      audioOutLabel = '[aout]';
    } else {
      filterParts.push(`${bgmLabel!}alimiter=limit=0.95,apad=whole_dur=${durStr},atrim=0:${durStr}[aout]`);
      audioOutLabel = '[aout]';
    }

    const cfrFlag = await getFfmpegCfrFlag();
    params.onProgress(72, 'Encoding YouTube-compliant H.264/AAC MP4...');
    args.push(
      '-filter_complex',
      filterParts.join(';'),
      '-map',
      '[vfinal]',
      '-map',
      audioOutLabel,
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
      String(fps * 2),
      '-keyint_min',
      String(fps * 2),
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
      String(fps),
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

    await execFileAsync('ffmpeg', args, { timeout: 180000, maxBuffer: 8 * 1024 * 1024, windowsHide: true });
    params.onProgress(90, 'Running ffprobe YouTube compliance gate...');
    await validateYoutubeMp4(partMp4Path, {
      durationSec: durSec,
      width,
      height,
      fps,
    });
    fs.renameSync(partMp4Path, mp4Path);
    return { width, height, durationSec: durSec };
  } catch (err) {
    try {
      if (fs.existsSync(partMp4Path)) fs.unlinkSync(partMp4Path);
    } catch {
      // ignore
    }
    throw err;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export function queueHeadlessRenderJob(params: {
  skit: SkitDocument;
  voice?: VoiceDocument | null;
}): HeadlessJobRecord {
  const validCharacterIds = new Set(getCharacterLibrary().characters.map((c) => c.id));
  const check = validateSkitDocument(params.skit, validCharacterIds, { voice: params.voice });
  if (!check.ok) {
    const errSummary = check.errors.map((e) => `${e.code}: ${e.message}`).join('; ');
    throw new Error(`Invalid skit.json: ${errSummary}`);
  }

  const jobId = `job-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const now = new Date().toISOString();
  const record: HeadlessJobRecord = {
    jobId,
    skitId: params.skit.meta.id,
    status: 'queued',
    progress: 0,
    message: 'Queued for headless render.',
    outputs: {},
    createdAt: now,
    updatedAt: now,
  };
  jobStore.set(jobId, record);

  const update = (patch: Partial<HeadlessJobRecord>) => {
    Object.assign(record, patch, { updatedAt: new Date().toISOString() });
  };

  setImmediate(() => {
    void (async () => {
      try {
        update({ status: 'running', progress: 10, message: 'Preparing skit workspace...' });
        const safeSkitId = sanitizeFilename(params.skit.meta.id);
        const skitDir = path.join(OUTPUTS_DIR, safeSkitId);
        fs.mkdirSync(skitDir, { recursive: true });
        fs.writeFileSync(path.join(skitDir, 'skit.json'), JSON.stringify(params.skit, null, 2), 'utf-8');

        let activeVoice: VoiceDocument;
        if (params.voice && params.voice.schemaVersion === 1 && Array.isArray(params.voice.lines)) {
          activeVoice = params.voice;
        } else {
          update({ progress: 22, message: 'Synthesizing / loading cached TTS voice pack...' });
          const pack = await synthesizeSkitVoicePack(params.skit);
          activeVoice = pack.voice;
        }

        const timeline = compileSkitTimeline(params.skit, activeVoice);
        const subs = buildSubtitlesFromTimeline(params.skit, timeline);
        const srtPath = path.join(skitDir, 'captions.srt');
        const vttPath = path.join(skitDir, 'captions.vtt');
        fs.writeFileSync(srtPath, subs.srt, 'utf-8');
        fs.writeFileSync(vttPath, subs.vtt, 'utf-8');

        update({ progress: 38, message: 'Rendering contact sheet PNG grid...' });
        await renderContactSheetPng(params.skit, activeVoice);

        update({ progress: 46, message: 'Rendering peak-emotion thumbnail PNG...' });
        await renderThumbnailPng(params.skit, timeline);

        const mp4Path = path.join(skitDir, 'final.mp4');
        await renderSkitMp4({
          skit: params.skit,
          voice: activeVoice,
          mp4Path,
          onProgress: (pct, msg) => update({ progress: pct, message: msg }),
        });

        const baseRel = `/api/outputs/${encodeURIComponent(safeSkitId)}/files`;
        const outputs = {
          mp4: `${baseRel}/final.mp4`,
          srt: `${baseRel}/captions.srt`,
          vtt: `${baseRel}/captions.vtt`,
          manifest: `${baseRel}/manifest.json`,
          sheet: `${baseRel}/sheet.png`,
          thumbnail: `${baseRel}/thumbnail.png`,
        };
        buildAndWriteManifest(params.skit, timeline, outputs);

        update({
          status: 'done',
          progress: 100,
          message: 'Headless render complete and validated.',
          outputs,
        });
      } catch (err) {
        update({
          status: 'error',
          error: err instanceof Error ? err.message : 'Headless render failed.',
          message: 'Render failed.',
        });
      }
    })();
  });

  return record;
}
