import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import {
  buildSeoMetadata,
  estimateLineDurationMs,
  resolveCameraCut,
  resolveTextCueTimings,
  type DirectorBeatTimeline,
  type DirectorTimeline,
  type SkitDocument,
  type SkitListenerReaction,
  type VoiceDocument,
  type YouTubeSeoMetadata,
} from '../src/shared/skit.ts';
import {
  formatSrt,
  formatVtt,
  sanitizeHeadlineText,
  sanitizeSpokenAndCaptionText,
} from '../src/shared/subtitles.ts';
import type { Scene } from '../src/shared/types.ts';
import { resolveAutoVfx } from '../src/engine/vfx.ts';
import { resolveVariedSpeakerAction } from '../src/engine/renderer.ts';
import {
  ASSETS_BACKGROUNDS_DIR,
  OUTPUTS_DIR,
  safeResolveInside,
  sanitizeFilename,
  SCRIPTS_DIR,
  TEMP_RENDER_DIR,
} from './paths.ts';
import { findPythonBinary } from './doctor.ts';

const execFileAsync = promisify(execFile);

/**
 * Compiles a skit.json + optional voice.json into a frame-accurate director timeline
 * with camera cuts, listener reactions, word-timed text cues, and SFX triggers.
 */
export function compileSkitTimeline(
  skit: SkitDocument,
  voice?: VoiceDocument | null,
): DirectorTimeline {
  const fps = skit.format.fps;
  const width = skit.format.aspectRatio === '9:16' ? 1080 : 1920;
  const height = skit.format.aspectRatio === '9:16' ? 1920 : 1080;
  const castMap = new Map(skit.cast.map((c) => [c.id, c]));
  const voiceByBeat = new Map((voice?.lines || []).map((l) => [l.beatId, l]));

  let cursorMs = 0;
  let prevShot: DirectorBeatTimeline['camera']['shot'] | null = null;
  let prevSpeakerPose: Scene['pose'] | undefined;
  const isComedyConflict = skit.beats.some(
    (b) =>
      b.pose === 'slap' ||
      b.pose === 'punch' ||
      b.pose === 'kick' ||
      b.pose === 'hit_recoil' ||
      b.pose === 'knockout' ||
      b.pose === 'fall_down' ||
      b.pose === 'fight_stance' ||
      b.pose === 'angry' ||
      b.expression === 'angry' ||
      b.expression === 'crying' ||
      b.expression === 'terrified' ||
      Boolean(b.vfx?.includes('impact_star')),
  );
  const beats: DirectorBeatTimeline[] = [];

  for (let i = 0; i < skit.beats.length; i++) {
    const beat = skit.beats[i];
    const castMember = castMap.get(beat.speaker);
    const voiceLine = voiceByBeat.get(beat.id);
    const pauseBeforeMs = Math.max(0, Number(beat.pauseBeforeMs) || 0);
    const pauseAfterMs = Math.max(0, Number(beat.pauseAfterMs) || 0);
    const audioDurationMs = voiceLine
      ? voiceLine.durationMs
      : estimateLineDurationMs(beat.line, castMember?.voice.rate);

    const startMs = cursorMs;
    const audioStartMs = startMs + pauseBeforeMs;
    const audioEndMs = audioStartMs + audioDurationMs;
    const endMs = audioEndMs + pauseAfterMs;
    cursorMs = endMs;

    // Vary repeated generic dialogue poses across consecutive beats (pointing / explaining / smirk)
    const varied = resolveVariedSpeakerAction(beat.pose, beat.expression, prevSpeakerPose, i);
    const speakerPose = varied.pose;
    const speakerExpression = varied.expression;
    prevSpeakerPose = speakerPose;

    const rawCamera = resolveCameraCut(beat, prevShot, i, skit.cast);
    const isAttackerImpact = speakerPose === 'slap' || speakerPose === 'punch' || speakerPose === 'kick';
    const isVictimImpact =
      speakerPose === 'hit_recoil' || speakerPose === 'knockout' || speakerPose === 'fall_down';
    // Resolve comic VFX overlays automatically from pose + expression + explicit beat.vfx
    const vfx = resolveAutoVfx(speakerPose, speakerExpression, beat.vfx);
    const hasImpactStar = vfx.includes('impact_star');
    const isImpactBeat = isAttackerImpact || isVictimImpact || hasImpactStar;
    const camera = isImpactBeat && !rawCamera.shake ? { ...rawCamera, shake: true } : rawCamera;
    prevShot = camera.shot;

    // Assign paired listener reactions to every non-speaking cast member
    const reactions: Record<string, SkitListenerReaction> = {};
    for (const member of skit.cast) {
      if (member.id === beat.speaker) continue;
      reactions[member.id] =
        beat.listenerReaction ||
        (isVictimImpact || (hasImpactStar && !isAttackerImpact)
          ? speakerPose === 'knockout'
            ? 'punch'
            : 'slap'
          : isAttackerImpact
            ? 'hit_recoil'
            : isComedyConflict && (speakerPose === 'kuthu_dance' || speakerPose === 'celebrating')
              ? 'cry'
              : speakerPose === 'laugh' || speakerExpression === 'laughing'
                ? isComedyConflict
                  ? 'cry'
                  : 'laugh'
                : speakerPose === 'cry' || speakerExpression === 'crying'
                  ? 'cry'
                  : speakerExpression === 'angry' || speakerExpression === 'evil'
                    ? 'shocked'
                    : speakerExpression === 'surprised' || speakerExpression === 'terrified'
                      ? 'surprised'
                      : speakerExpression === 'happy'
                        ? 'laugh'
                        : 'nod');
    }

    const textCues = resolveTextCueTimings(
      beat,
      startMs,
      audioStartMs,
      audioDurationMs,
      voiceLine?.words || [],
    );

    const cleanLine = sanitizeSpokenAndCaptionText(beat.line) || beat.line.trim();
    const cleanCaption = sanitizeSpokenAndCaptionText(beat.captionText || cleanLine) || cleanLine;

    beats.push({
      beatId: beat.id,
      index: i,
      speaker: beat.speaker,
      line: cleanLine,
      captionText: cleanCaption,
      startMs,
      endMs,
      audioStartMs,
      audioEndMs,
      startFrame: Math.round((startMs / 1000) * fps),
      endFrame: Math.round((endMs / 1000) * fps),
      camera,
      speakerPose,
      speakerExpression,
      vfx,
      reactions,
      sfx: beat.sfx,
      textCues,
      audioPath: voiceLine?.audioPath,
    });
  }

  // Pick peak emotion beat for thumbnail generation
  const emotionScore = (b: DirectorBeatTimeline): number => {
    let score = 0;
    if (b.camera.shot === 'punch_in') score += 3;
    if (b.camera.shake) score += 2;
    if (b.textCues.some((t) => t.kind === 'slam' || t.kind === 'stamp')) score += 3;
    if (
      b.speakerExpression === 'surprised' ||
      b.speakerExpression === 'happy' ||
      b.speakerExpression === 'angry' ||
      b.speakerExpression === 'laughing' ||
      b.speakerExpression === 'terrified'
    ) {
      score += 2;
    }
    if (
      b.speakerPose === 'shocked' ||
      b.speakerPose === 'celebrating' ||
      b.speakerPose === 'kuthu_dance' ||
      b.speakerPose === 'punch' ||
      b.speakerPose === 'kick' ||
      b.speakerPose === 'slap' ||
      b.speakerPose === 'knockout'
    ) {
      score += 2;
    }
    if (b.vfx.includes('impact_star') || b.vfx.includes('stars_orbit')) score += 2;
    return score;
  };
  let peakBeat = beats[0];
  let bestScore = peakBeat ? emotionScore(peakBeat) : -1;
  for (const b of beats) {
    const s = emotionScore(b);
    if (s >= bestScore) {
      bestScore = s;
      peakBeat = b;
    }
  }

  return {
    skitId: skit.meta.id,
    fps,
    width,
    height,
    totalDurationMs: cursorMs,
    totalFrames: Math.max(1, Math.round((cursorMs / 1000) * fps)),
    peakEmotionBeatId: peakBeat?.beatId || '',
    beats,
  };
}

/**
 * Converts a DirectorTimeline into companion SRT and VTT subtitle strings.
 */
export function buildSubtitlesFromTimeline(skit: SkitDocument, timeline: DirectorTimeline): {
  srt: string;
  vtt: string;
} {
  const scenes: Scene[] = timeline.beats.map((b) => ({
    id: b.beatId,
    narration: b.captionText,
    headlineOverlay: skit.stage.overlay?.hookBanner || '',
    durationSec: Math.max(0.5, Number(((b.endMs - b.startMs) / 1000).toFixed(3))),
    pose: b.speakerPose,
    expression: b.speakerExpression,
    vfx: b.vfx,
    prop: 'none',
    camera: b.camera.shake ? 'shake' : 'static',
    transition: 'cut',
    sfxCue: 'none',
    wordTimings: [],
  }));
  return {
    srt: formatSrt(scenes),
    vtt: formatVtt(scenes),
  };
}

function resolveBackgroundImage(bgName: string): string | null {
  const candidate = safeResolveInside(ASSETS_BACKGROUNDS_DIR, path.basename(bgName || ''));
  if (candidate && fs.existsSync(candidate)) return candidate;
  const fallback = path.join(ASSETS_BACKGROUNDS_DIR, 'fountain_square.png');
  return fs.existsSync(fallback) ? fallback : null;
}

async function renderHarfBuzzOverlayPng(params: {
  outPath: string;
  width: number;
  height: number;
  headline: string;
  caption: string;
  vertical: boolean;
  thumbnail?: boolean;
}): Promise<boolean> {
  const py = await findPythonBinary();
  if (!py) return false;
  const scriptPath = path.join(SCRIPTS_DIR, 'render-harfbuzz-overlay.py');
  if (!fs.existsSync(scriptPath)) return false;
  try {
    await execFileAsync(
      py.cmd,
      [
        scriptPath,
        '--json',
        JSON.stringify({
          out: params.outPath,
          width: params.width,
          height: params.height,
          headline: params.headline,
          caption: params.caption,
          vertical: params.vertical,
          thumbnail: Boolean(params.thumbnail),
        }),
      ],
      { timeout: 15000, windowsHide: true },
    );
    return fs.existsSync(params.outPath);
  } catch {
    return false;
  }
}

/**
 * Renders a high-CTR trending thumbnail PNG (1280x720 for 16:9 or 1080x1920 for 9:16)
 * using the peak emotion beat, boosted contrast/saturation, vignette, and outlined HarfBuzz hook text.
 */
export async function renderThumbnailPng(
  skit: SkitDocument,
  timeline: DirectorTimeline,
  outPath?: string,
  options?: { hookText?: string; aspectRatio?: '16:9' | '9:16' },
): Promise<string> {
  const safeId = sanitizeFilename(skit.meta.id);
  const targetPath = outPath || path.join(OUTPUTS_DIR, safeId, 'thumbnail.png');
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });

  const aspectRatio = options?.aspectRatio || skit.format.aspectRatio;
  const isVertical = aspectRatio === '9:16';
  const tw = isVertical ? 1080 : 1280;
  const th = isVertical ? 1920 : 720;

  const bgPath = resolveBackgroundImage(skit.stage.background);
  const peakBeat =
    timeline.beats.find((b) => b.beatId === timeline.peakEmotionBeatId) || timeline.beats[0];
  const rawHook =
    options?.hookText ||
    skit.stage.overlay?.hookBanner ||
    peakBeat?.captionText?.split(/\s+/).slice(0, 4).join(' ') ||
    skit.meta.title;
  const hook = sanitizeHeadlineText(rawHook, 44);

  const tmpDir = path.join(TEMP_RENDER_DIR, `thumb_${Date.now()}`);
  fs.mkdirSync(tmpDir, { recursive: true });
  const ovPath = path.join(tmpDir, 'overlay.png');
  const tmpOut = `${targetPath}.tmp.png`;

  try {
    const hasOv = await renderHarfBuzzOverlayPng({
      outPath: ovPath,
      width: tw,
      height: th,
      headline: hook,
      caption: '',
      vertical: isVertical,
      thumbnail: true,
    });

    const args: string[] = ['-y', '-v', 'error'];
    if (bgPath) {
      args.push('-i', bgPath);
    } else {
      args.push('-f', 'lavfi', '-i', `color=c=0x1e293b:s=${tw}x${th}:d=1`);
    }

    const baseFilter = `scale=${tw}:${th}:force_original_aspect_ratio=increase,crop=${tw}:${th},eq=contrast=1.22:saturation=1.34:brightness=-0.04,vignette=PI/4.2`;
    if (hasOv) {
      args.push('-i', ovPath);
      args.push(
        '-filter_complex',
        `[0:v]${baseFilter}[bg];[bg][1:v]overlay=0:0[v]`,
        '-map',
        '[v]',
      );
    } else {
      args.push('-vf', baseFilter);
    }

    args.push('-frames:v', '1', tmpOut);
    await execFileAsync('ffmpeg', args, { timeout: 20000, windowsHide: true });
    fs.renameSync(tmpOut, targetPath);
    return targetPath;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    try {
      if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
    } catch {
      // ignore
    }
  }
}

/**
 * Generates a contact-sheet PNG grid at outputs/<skitId>/sheet.png for rapid visual review.
 */
export async function renderContactSheetPng(
  skit: SkitDocument,
  voice?: VoiceDocument | null,
  outPath?: string,
): Promise<string> {
  const safeId = sanitizeFilename(skit.meta.id);
  const targetPath = outPath || path.join(OUTPUTS_DIR, safeId, 'sheet.png');
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });

  const timeline = compileSkitTimeline(skit, voice);
  const bgPath = resolveBackgroundImage(skit.stage.background);
  const cellW = skit.format.aspectRatio === '9:16' ? 360 : 480;
  const cellH = skit.format.aspectRatio === '9:16' ? 640 : 270;
  const maxBeats = Math.min(9, timeline.beats.length);
  const cols = Math.min(3, Math.max(1, maxBeats));
  const rows = Math.max(1, Math.ceil(maxBeats / cols));

  const tmpDir = path.join(TEMP_RENDER_DIR, `sheet_${Date.now()}`);
  fs.mkdirSync(tmpDir, { recursive: true });
  const cellPaths: string[] = [];
  const tmpOut = `${targetPath}.tmp.png`;

  try {
    for (let i = 0; i < maxBeats; i++) {
      const beat = timeline.beats[i];
      const ovPath = path.join(tmpDir, `ov_${i}.png`);
      const cellPath = path.join(tmpDir, `cell_${i}.png`);
      const badge = `${i + 1}. ${beat.speaker} · ${beat.camera.shot}${beat.camera.shake ? '!' : ''}`;
      const hasOv = await renderHarfBuzzOverlayPng({
        outPath: ovPath,
        width: cellW,
        height: cellH,
        headline: badge,
        caption: beat.captionText,
        vertical: skit.format.aspectRatio === '9:16',
      });

      const args: string[] = ['-y', '-v', 'error'];
      if (bgPath) {
        args.push('-i', bgPath);
      } else {
        args.push('-f', 'lavfi', '-i', `color=c=0x1e293b:s=${cellW}x${cellH}:d=1`);
      }

      if (hasOv) {
        args.push('-i', ovPath);
        args.push(
          '-filter_complex',
          `[0:v]scale=${cellW}:${cellH}:force_original_aspect_ratio=increase,crop=${cellW}:${cellH}[bg];[bg][1:v]overlay=0:0[v]`,
          '-map',
          '[v]',
        );
      } else {
        args.push('-vf', `scale=${cellW}:${cellH}:force_original_aspect_ratio=increase,crop=${cellW}:${cellH}`);
      }
      args.push('-frames:v', '1', cellPath);
      await execFileAsync('ffmpeg', args, { timeout: 15000, windowsHide: true });
      cellPaths.push(cellPath);
    }

    // Assemble contact sheet grid with xstack / hstack
    const padCount = cols * rows - cellPaths.length;
    const args: string[] = ['-y', '-v', 'error'];
    for (const cp of cellPaths) args.push('-i', cp);
    for (let p = 0; p < padCount; p++) {
      args.push('-f', 'lavfi', '-i', `color=c=0x0f172a:s=${cellW}x${cellH}:d=1`);
    }

    const totalInputs = cols * rows;
    if (totalInputs === 1) {
      args.push('-frames:v', '1', tmpOut);
    } else {
      const layoutParts: string[] = [];
      for (let idx = 0; idx < totalInputs; idx++) {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        layoutParts.push(`${col * cellW}_${row * cellH}`);
      }
      const inLabels = Array.from({ length: totalInputs }, (_, idx) => `[${idx}:v]`).join('');
      args.push(
        '-filter_complex',
        `${inLabels}xstack=inputs=${totalInputs}:layout=${layoutParts.join('|')}[grid]`,
        '-map',
        '[grid]',
        '-frames:v',
        '1',
        tmpOut,
      );
    }

    await execFileAsync('ffmpeg', args, { timeout: 30000, windowsHide: true });
    fs.renameSync(tmpOut, targetPath);
    return targetPath;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    try {
      if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
    } catch {
      // ignore
    }
  }
}

export interface SkitManifest {
  schemaVersion: 1;
  skitId: string;
  title: string;
  generatedAt: string;
  timeline: DirectorTimeline;
  seo: YouTubeSeoMetadata;
  outputs: Record<string, string>;
}

/**
 * Writes companion manifest JSON with director timeline and sanitized YouTube SEO metadata.
 */
export function buildAndWriteManifest(
  skit: SkitDocument,
  timeline: DirectorTimeline,
  outputs: Record<string, string>,
  manifestPath?: string,
): { manifest: SkitManifest; manifestPath: string } {
  const safeId = sanitizeFilename(skit.meta.id);
  const targetPath = manifestPath || path.join(OUTPUTS_DIR, safeId, 'manifest.json');
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });

  const manifest: SkitManifest = {
    schemaVersion: 1,
    skitId: skit.meta.id,
    title: skit.meta.title,
    generatedAt: new Date().toISOString(),
    timeline,
    seo: buildSeoMetadata(skit, timeline),
    outputs,
  };

  const tmpPath = `${targetPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(manifest, null, 2), 'utf-8');
  fs.renameSync(tmpPath, targetPath);
  return { manifest, manifestPath: targetPath };
}
