import type { ComicVfxId, StickmanExpression, StickmanPose } from './types.ts';

export type MouthState = 'closed' | 'smile' | 'talk_o' | 'talk_wide';

export type SkitTemplateId = 'exchange' | 'interview' | 'me-vs-me' | 'pov-monologue' | 'text-slam';
export type SkitCastMark = 'left' | 'center-left' | 'center' | 'center-right' | 'right';
export type SkitCameraShot = 'wide' | 'two_shot' | 'medium' | 'punch_in' | 'close_up' | 'ots';
export type SkitTextCueKind = 'slam' | 'label' | 'stamp' | 'counter';
export type SkitExpression = StickmanExpression;
export type SkitPose = StickmanPose;
export type SkitVfxId = ComicVfxId;
export type SkitListenerReaction =
  | 'neutral'
  | 'happy'
  | 'surprised'
  | 'focused'
  | 'concerned'
  | 'nod'
  | 'laugh'
  | 'eyebrow_raise'
  | 'shrug'
  | 'hit_recoil'
  | 'shocked'
  | 'cry'
  | 'angry'
  | 'slap'
  | 'punch';

export interface SkitTextCue {
  kind: SkitTextCueKind;
  value: string;
  atWord?: string;
  offsetMs?: number;
  durationMs?: number;
  y?: number;
  x?: number;
  color?: string;
}

export interface SkitCastVoice {
  provider: 'edge-tts' | 'gemini-tts';
  voiceId: string;
  rate?: string;
  pitch?: string;
  actingStyle?: string;
}

export interface SkitCastMember {
  id: string;
  characterId: string;
  label?: string;
  mark: SkitCastMark;
  flipX: boolean;
  voice: SkitCastVoice;
}

export interface SkitCameraSpec {
  shot?: SkitCameraShot;
  focus?: string;
  shake?: boolean;
}

export interface SkitBeat {
  id: string;
  speaker: string;
  line: string;
  captionText?: string;
  actingNote?: string;
  expression: SkitExpression;
  pose: SkitPose;
  vfx?: ComicVfxId[];
  listenerReaction?: SkitListenerReaction;
  camera?: SkitCameraSpec;
  pauseBeforeMs?: number;
  pauseAfterMs?: number;
  sfx?: string;
  text?: SkitTextCue[];
}

export interface SkitDocument {
  schemaVersion: 1;
  meta: {
    id: string;
    title: string;
    template: SkitTemplateId;
    language: string;
    dialect: string;
    tags: string[];
    description?: string;
  };
  format: {
    aspectRatio: '9:16' | '16:9';
    fps: 24 | 30;
    maxDurationSec: number;
    captionStyle: 'dark-pill' | 'gradient-scrim' | 'ink-outline' | 'word-highlight';
    harfbuzzFont: string;
  };
  stage: {
    background: string;
    renderMode: 'village-cast' | 'stickman-bw' | 'chalkboard' | 'ai-video';
    bgm?: {
      track?: string | null;
      volume?: number;
      duckingDb?: number;
    };
    overlay?: {
      pov?: string;
      hookBanner?: string;
      positionY?: number;
      captionY?: number;
      rightEdgeX?: number;
    };
  };
  cast: SkitCastMember[];
  beats: SkitBeat[];
}

export interface VoiceWord {
  word: string;
  startMs: number;
  endMs: number;
}

export interface MouthEnvelopeSample {
  tMs: number;
  state: MouthState;
  amp: number;
}

export interface VoiceLine {
  beatId: string;
  speaker: string;
  provider?: 'edge-tts' | 'gemini-tts';
  voiceId?: string;
  cacheKey: string;
  audioPath: string;
  cached?: boolean;
  durationMs: number;
  leadTrimMs: number;
  tailTrimMs: number;
  words: VoiceWord[];
  mouthEnvelope: MouthEnvelopeSample[];
}

export interface VoiceDocument {
  schemaVersion: 1;
  skitId: string;
  sampleRate: number;
  channels: number;
  generatedAt?: string;
  lines: VoiceLine[];
}

export interface ResolvedTextCue extends SkitTextCue {
  startMs: number;
  endMs: number;
}

export interface DirectorBeatTimeline {
  beatId: string;
  index: number;
  speaker: string;
  line: string;
  captionText: string;
  startMs: number;
  endMs: number;
  audioStartMs: number;
  audioEndMs: number;
  startFrame: number;
  endFrame: number;
  camera: {
    shot: SkitCameraShot;
    focus: string;
    shake: boolean;
  };
  speakerPose: SkitPose;
  speakerExpression: SkitExpression;
  vfx: ComicVfxId[];
  reactions: Record<string, SkitListenerReaction>;
  sfx?: string;
  textCues: ResolvedTextCue[];
  audioPath?: string;
}

export interface DirectorTimeline {
  skitId: string;
  fps: 24 | 30;
  width: number;
  height: number;
  totalDurationMs: number;
  totalFrames: number;
  peakEmotionBeatId: string;
  beats: DirectorBeatTimeline[];
}

export interface SkitValidationIssue {
  level: 'error' | 'warning';
  code: string;
  message: string;
  path?: string;
}

export interface SkitCheckReport {
  ok: boolean;
  skitId: string;
  estimatedDurationSec: number;
  maxDurationSec: number;
  errors: SkitValidationIssue[];
  warnings: SkitValidationIssue[];
  linesNeedingTts: string[];
}

export interface YouTubeSeoMetadata {
  title: string;
  description: string;
  chapters: Array<{ timeLabel: string; startSec: number; title: string }>;
  hashtags: string[];
  tags: string[];
  totalTagChars: number;
}

export const SAFE_AREA_9_16 = {
  width: 1080,
  height: 1920,
  topMinY: 220,
  bottomMaxY: 1520,
  rightMaxX: 920,
  leftMinX: 40,
} as const;

export const VALID_TEMPLATES = new Set<SkitTemplateId>([
  'exchange',
  'interview',
  'me-vs-me',
  'pov-monologue',
  'text-slam',
]);

export const VALID_EXPRESSIONS = new Set<SkitExpression>([
  'neutral',
  'happy',
  'surprised',
  'focused',
  'concerned',
  'angry',
  'sad',
  'laughing',
  'crying',
  'terrified',
  'smirk',
  'confused',
  'blush',
  'sleepy',
  'proud',
  'evil',
  'dizzy',
]);

export const VALID_POSES = new Set<SkitPose>([
  'idle',
  'happy',
  'thinking',
  'shocked',
  'pointing',
  'running',
  'explaining',
  'celebrating',
  'walking',
  'sitting',
  'sad',
  'angry',
  'dance',
  'kuthu_dance',
  'laugh',
  'facepalm',
  'shrug',
  'applause',
  'fight_stance',
  'punch',
  'kick',
  'slap',
  'dodge',
  'hit_recoil',
  'fall_down',
  'knockout',
  'jump',
  'sneak',
  'sleep',
  'bow',
  'cry',
  'wave',
  'call_phone',
  'sip_tea',
  'type_work',
]);

export const VALID_VFX = new Set<ComicVfxId>([
  'anger_vein',
  'sweat_drop',
  'tears',
  'hearts',
  'spark',
  'impact_star',
  'speed_lines',
  'dust_puff',
  'music_notes',
  'zzz',
  'question_marks',
  'stars_orbit',
]);

export const VALID_SHOTS = new Set<SkitCameraShot>([
  'wide',
  'two_shot',
  'medium',
  'punch_in',
  'close_up',
  'ots',
]);

export const VALID_MARKS = new Set<SkitCastMark>([
  'left',
  'center-left',
  'center',
  'center-right',
  'right',
]);

/**
 * Maps a normalized RMS amplitude (0..1) into one of the 4 SVG mouth states.
 */
export function mapAmplitudeToMouthState(amp: number): MouthState {
  const clamped = Number.isFinite(amp) ? Math.max(0, Math.min(1, amp)) : 0;
  if (clamped < 0.06) return 'closed';
  if (clamped < 0.18) return 'smile';
  if (clamped < 0.42) return 'talk_o';
  return 'talk_wide';
}

/**
 * Builds a deterministic lip-sync mouth envelope from signed 16-bit little-endian PCM samples.
 */
export function buildMouthEnvelopeFromPcm(
  pcm16: Int16Array,
  sampleRate: number,
  windowMs = 40,
): MouthEnvelopeSample[] {
  if (pcm16.length === 0 || !Number.isFinite(sampleRate) || sampleRate <= 0) {
    return [{ tMs: 0, state: 'closed', amp: 0 }];
  }
  const safeWindowMs = Math.max(10, Math.round(windowMs));
  const samplesPerWindow = Math.max(1, Math.round((sampleRate * safeWindowMs) / 1000));
  const rmsValues: number[] = [];

  for (let i = 0; i < pcm16.length; i += samplesPerWindow) {
    const end = Math.min(pcm16.length, i + samplesPerWindow);
    let sumSq = 0;
    const count = end - i;
    for (let j = i; j < end; j++) {
      const normalized = pcm16[j] / 32768;
      sumSq += normalized * normalized;
    }
    rmsValues.push(Math.sqrt(sumSq / count));
  }

  const peak = Math.max(0.05, ...rmsValues);
  return rmsValues.map((rms, idx) => {
    // Normalize relative to clip peak so quiet speakers still animate expressively
    const amp = Number(Math.max(0, Math.min(1, rms / peak)).toFixed(3));
    return {
      tMs: idx * safeWindowMs,
      state: mapAmplitudeToMouthState(amp),
      amp,
    };
  });
}

function cleanWordForMatch(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[.,!?;:'"()[\]{}—–\-।]/g, '')
    .trim();
}

/**
 * Finds the active word timing entry at a given millisecond offset within a voice line.
 */
export function findActiveWordAtMs(words: VoiceWord[], tMs: number): VoiceWord | null {
  for (const w of words) {
    if (tMs >= w.startMs && tMs <= w.endMs) {
      return w;
    }
  }
  return null;
}

/**
 * Resolves word-timed text cue start/end offsets relative to the beat timeline.
 */
export function resolveTextCueTimings(
  beat: SkitBeat,
  beatStartMs: number,
  audioStartMs: number,
  audioDurationMs: number,
  words: VoiceWord[],
): ResolvedTextCue[] {
  const cues = beat.text || [];
  return cues.map((cue, idx) => {
    const durationMs = Math.max(200, Math.min(8000, Number(cue.durationMs) || 900));
    let relStartMs = Number.isFinite(cue.offsetMs) ? Math.max(0, Number(cue.offsetMs)) : idx * 350;

    if (cue.atWord && words.length > 0) {
      const target = cleanWordForMatch(cue.atWord);
      const match = words.find((w) => {
        const cleaned = cleanWordForMatch(w.word);
        return cleaned === target || cleaned.includes(target) || (target.length >= 2 && target.includes(cleaned));
      });
      if (match) {
        relStartMs = Math.max(0, match.startMs);
      }
    } else if (cue.atWord && beat.line) {
      const approxIdx = beat.line.toLowerCase().indexOf(cue.atWord.toLowerCase());
      if (approxIdx >= 0) {
        const ratio = approxIdx / Math.max(1, beat.line.length);
        relStartMs = Math.round(ratio * audioDurationMs);
      }
    }

    const startMs = Math.max(beatStartMs, audioStartMs + relStartMs);
    return {
      ...cue,
      startMs,
      endMs: startMs + durationMs,
    };
  });
}

/**
 * Chooses a camera shot/focus/shake deterministically from beat cues and prior shot state.
 */
export function resolveCameraCut(
  beat: SkitBeat,
  prevShot: SkitCameraShot | null,
  beatIndex: number,
  cast: SkitCastMember[],
): { shot: SkitCameraShot; focus: string; shake: boolean } {
  const focusCandidate = beat.camera?.focus || beat.speaker;
  const focus = cast.some((c) => c.id === focusCandidate) ? focusCandidate : beat.speaker;
  const shake =
    typeof beat.camera?.shake === 'boolean'
      ? beat.camera.shake
      : beat.pose === 'shocked' || (beat.text?.some((t) => t.kind === 'slam') ?? false);

  if (beat.camera?.shot && VALID_SHOTS.has(beat.camera.shot)) {
    return { shot: beat.camera.shot, focus, shake };
  }

  // Deterministic director rules when shot is omitted
  if (beatIndex === 0) {
    return { shot: cast.length >= 2 ? 'wide' : 'medium', focus, shake };
  }
  if (beat.text?.some((t) => t.kind === 'slam') || beat.expression === 'surprised') {
    return { shot: 'punch_in', focus, shake: true };
  }
  if (cast.length >= 2 && prevShot === 'wide') {
    return { shot: 'two_shot', focus, shake };
  }
  if (cast.length >= 2 && prevShot !== 'ots') {
    return { shot: 'ots', focus, shake };
  }
  return { shot: prevShot === 'medium' ? 'close_up' : 'medium', focus, shake };
}

/**
 * Checks whether a caption fits cleanly within 2 rendered lines for HarfBuzz shaping.
 * Tamil script glyphs are wider than ASCII, so we use conservative visual column limits.
 */
export function estimateCaptionLineCount(text: string, aspectRatio: '9:16' | '16:9'): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const explicitLines = trimmed.split(/\r?\n/);
  const hasTamil = /[\u0B80-\u0BFF]/.test(trimmed);
  const maxVisualUnits = aspectRatio === '9:16' ? (hasTamil ? 26 : 32) : hasTamil ? 48 : 62;

  let lines = 0;
  for (const rawLine of explicitLines) {
    // Strip combining Tamil vowel signs (virama/matras) when estimating glyph count
    const baseChars = rawLine.replace(/[\u0B82\u0BBE-\u0BCD\u0BD7]/g, '').length;
    lines += Math.max(1, Math.ceil(baseChars / maxVisualUnits));
  }
  return lines;
}

/**
 * Estimates spoken duration in milliseconds from line length and rate.
 */
export function estimateLineDurationMs(line: string, rate = '+0%'): number {
  const words = line.trim().split(/\s+/).filter(Boolean).length;
  const hasTamil = /[\u0B80-\u0BFF]/.test(line);
  const baseMsPerWord = hasTamil ? 440 : 360;
  const pct = Number(String(rate).replace('%', '')) || 0;
  const speedMultiplier = Math.max(0.65, Math.min(1.5, 1 + pct / 100));
  return Math.max(1400, Math.round((words * baseMsPerWord) / speedMultiplier));
}

/**
 * Validates a skit document against schema rules, character registry, safe areas,
 * Tamil caption line length, and total duration budget.
 */
export function validateSkitDocument(
  raw: unknown,
  validCharacterIds: ReadonlySet<string>,
  options?: { cachedKeys?: ReadonlySet<string>; voice?: VoiceDocument | null },
): SkitCheckReport {
  const errors: SkitValidationIssue[] = [];
  const warnings: SkitValidationIssue[] = [];
  const linesNeedingTts: string[] = [];

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      skitId: 'unknown',
      estimatedDurationSec: 0,
      maxDurationSec: 60,
      errors: [{ level: 'error', code: 'INVALID_ROOT', message: 'Skit JSON must be an object.' }],
      warnings,
      linesNeedingTts,
    };
  }

  const doc = raw as Partial<SkitDocument>;
  const skitId = typeof doc.meta?.id === 'string' && doc.meta.id.trim() ? doc.meta.id.trim() : 'unknown';

  if (doc.schemaVersion !== 1) {
    errors.push({ level: 'error', code: 'SCHEMA_VERSION', message: 'schemaVersion must be 1.', path: 'schemaVersion' });
  }
  if (!doc.meta?.id || !/^[a-zA-Z0-9_-]{2,64}$/.test(doc.meta.id)) {
    errors.push({ level: 'error', code: 'META_ID', message: 'meta.id must be 2-64 chars (alphanumeric, _ or -).', path: 'meta.id' });
  }
  if (!doc.meta?.title || doc.meta.title.trim().length < 2) {
    errors.push({ level: 'error', code: 'META_TITLE', message: 'meta.title is required.', path: 'meta.title' });
  }
  if (!doc.meta?.template || !VALID_TEMPLATES.has(doc.meta.template)) {
    errors.push({
      level: 'error',
      code: 'META_TEMPLATE',
      message: `meta.template must be one of: ${Array.from(VALID_TEMPLATES).join(', ')}.`,
      path: 'meta.template',
    });
  }

  const aspectRatio = doc.format?.aspectRatio;
  if (aspectRatio !== '9:16' && aspectRatio !== '16:9') {
    errors.push({ level: 'error', code: 'FORMAT_ASPECT', message: 'format.aspectRatio must be "9:16" or "16:9".', path: 'format.aspectRatio' });
  }
  if (doc.format?.fps !== 24 && doc.format?.fps !== 30) {
    errors.push({ level: 'error', code: 'FORMAT_FPS', message: 'format.fps must be 24 or 30.', path: 'format.fps' });
  }
  const maxDurationSec = Number(doc.format?.maxDurationSec || 0);
  if (!Number.isFinite(maxDurationSec) || maxDurationSec < 5 || maxDurationSec > 180) {
    errors.push({ level: 'error', code: 'FORMAT_DURATION', message: 'format.maxDurationSec must be between 5 and 180.', path: 'format.maxDurationSec' });
  }

  // 9:16 YouTube Shorts safe-area checks for stage overlays
  if (aspectRatio === '9:16' && doc.stage?.overlay) {
    const ov = doc.stage.overlay;
    if (typeof ov.positionY === 'number' && ov.positionY < SAFE_AREA_9_16.topMinY) {
      errors.push({
        level: 'error',
        code: 'SAFE_AREA_TOP',
        message: `stage.overlay.positionY (${ov.positionY}px) violates 9:16 safe area (top >= ${SAFE_AREA_9_16.topMinY}px).`,
        path: 'stage.overlay.positionY',
      });
    }
    if (typeof ov.captionY === 'number' && ov.captionY > SAFE_AREA_9_16.bottomMaxY) {
      errors.push({
        level: 'error',
        code: 'SAFE_AREA_BOTTOM',
        message: `stage.overlay.captionY (${ov.captionY}px) violates 9:16 safe area (bottom <= ${SAFE_AREA_9_16.bottomMaxY}px).`,
        path: 'stage.overlay.captionY',
      });
    }
    if (typeof ov.rightEdgeX === 'number' && ov.rightEdgeX > SAFE_AREA_9_16.rightMaxX) {
      errors.push({
        level: 'error',
        code: 'SAFE_AREA_RIGHT',
        message: `stage.overlay.rightEdgeX (${ov.rightEdgeX}px) violates 9:16 safe area (right <= ${SAFE_AREA_9_16.rightMaxX}px).`,
        path: 'stage.overlay.rightEdgeX',
      });
    }
  }

  // Cast validation
  const cast = Array.isArray(doc.cast) ? doc.cast : [];
  const castMap = new Map<string, SkitCastMember>();
  if (cast.length === 0) {
    errors.push({ level: 'error', code: 'CAST_EMPTY', message: 'cast must contain at least 1 character.', path: 'cast' });
  } else {
    cast.forEach((member, idx) => {
      const p = `cast[${idx}]`;
      if (!member?.id || typeof member.id !== 'string') {
        errors.push({ level: 'error', code: 'CAST_ID', message: `${p}.id is required.`, path: `${p}.id` });
        return;
      }
      if (castMap.has(member.id)) {
        errors.push({ level: 'error', code: 'CAST_DUP', message: `Duplicate cast id "${member.id}".`, path: `${p}.id` });
      }
      castMap.set(member.id, member);

      if (!member.characterId || !validCharacterIds.has(member.characterId)) {
        errors.push({
          level: 'error',
          code: 'CHARACTER_NOT_FOUND',
          message: `${p}.characterId "${member.characterId}" does not exist in data/characters.json.`,
          path: `${p}.characterId`,
        });
      }
      if (!VALID_MARKS.has(member.mark)) {
        errors.push({ level: 'error', code: 'CAST_MARK', message: `${p}.mark "${member.mark}" is invalid.`, path: `${p}.mark` });
      }
      if (!member.voice?.voiceId) {
        errors.push({ level: 'error', code: 'CAST_VOICE', message: `${p}.voice.voiceId is required.`, path: `${p}.voice.voiceId` });
      }
    });
  }

  // Beats validation
  const beats = Array.isArray(doc.beats) ? doc.beats : [];
  const voiceByBeat = new Map((options?.voice?.lines || []).map((l) => [l.beatId, l]));
  let totalDurationMs = 0;

  if (beats.length === 0) {
    errors.push({ level: 'error', code: 'BEATS_EMPTY', message: 'beats must contain at least 1 beat.', path: 'beats' });
  } else {
    const seenBeatIds = new Set<string>();
    beats.forEach((beat, idx) => {
      const p = `beats[${idx}]`;
      if (!beat?.id) {
        errors.push({ level: 'error', code: 'BEAT_ID', message: `${p}.id is required.`, path: `${p}.id` });
      } else if (seenBeatIds.has(beat.id)) {
        errors.push({ level: 'error', code: 'BEAT_DUP', message: `Duplicate beat id "${beat.id}".`, path: `${p}.id` });
      } else {
        seenBeatIds.add(beat.id);
      }

      const speakerMember = castMap.get(beat.speaker);
      if (!speakerMember) {
        errors.push({
          level: 'error',
          code: 'SPEAKER_NOT_IN_CAST',
          message: `${p}.speaker "${beat.speaker}" is not defined in cast.`,
          path: `${p}.speaker`,
        });
      }

      if (beat.camera?.focus && !castMap.has(beat.camera.focus)) {
        errors.push({
          level: 'error',
          code: 'CAMERA_FOCUS_NOT_IN_CAST',
          message: `${p}.camera.focus "${beat.camera.focus}" is not defined in cast.`,
          path: `${p}.camera.focus`,
        });
      }
      if (beat.camera?.shot && !VALID_SHOTS.has(beat.camera.shot)) {
        errors.push({
          level: 'error',
          code: 'CAMERA_SHOT_INVALID',
          message: `${p}.camera.shot "${beat.camera.shot}" is invalid.`,
          path: `${p}.camera.shot`,
        });
      }
      if (!VALID_EXPRESSIONS.has(beat.expression)) {
        errors.push({ level: 'error', code: 'BEAT_EXPRESSION', message: `${p}.expression "${beat.expression}" is invalid.`, path: `${p}.expression` });
      }
      if (!VALID_POSES.has(beat.pose)) {
        errors.push({ level: 'error', code: 'BEAT_POSE', message: `${p}.pose "${beat.pose}" is invalid.`, path: `${p}.pose` });
      }
      if (beat.vfx !== undefined) {
        if (!Array.isArray(beat.vfx)) {
          errors.push({ level: 'error', code: 'BEAT_VFX_INVALID', message: `${p}.vfx must be an array of VFX IDs.`, path: `${p}.vfx` });
        } else {
          beat.vfx.forEach((fx, fxIdx) => {
            if (!VALID_VFX.has(fx)) {
              errors.push({
                level: 'error',
                code: 'BEAT_VFX_INVALID',
                message: `${p}.vfx[${fxIdx}] "${fx}" is invalid.`,
                path: `${p}.vfx[${fxIdx}]`,
              });
            }
          });
        }
      }

      if (!beat.line || !beat.line.trim()) {
        errors.push({ level: 'error', code: 'BEAT_LINE_EMPTY', message: `${p}.line is required.`, path: `${p}.line` });
      } else {
        const captionCandidate = (beat.captionText || beat.line).trim();
        const estimatedLines = estimateCaptionLineCount(captionCandidate, aspectRatio === '16:9' ? '16:9' : '9:16');
        if (estimatedLines > 2) {
          warnings.push({
            level: 'warning',
            code: 'CAPTION_TOO_LONG',
            message: `${p} caption wraps to ~${estimatedLines} lines (keep <= 2 lines for HarfBuzz Tamil shaping).`,
            path: beat.captionText ? `${p}.captionText` : `${p}.line`,
          });
        }
      }

      // 9:16 safe-area checks for word-timed text cues
      if (aspectRatio === '9:16' && Array.isArray(beat.text)) {
        beat.text.forEach((cue, cIdx) => {
          const cp = `${p}.text[${cIdx}]`;
          if (typeof cue.y === 'number') {
            if (cue.y < SAFE_AREA_9_16.topMinY) {
              errors.push({
                level: 'error',
                code: 'SAFE_AREA_TOP',
                message: `${cp}.y (${cue.y}px) violates 9:16 safe area (top >= ${SAFE_AREA_9_16.topMinY}px).`,
                path: `${cp}.y`,
              });
            }
            if (cue.y > SAFE_AREA_9_16.bottomMaxY) {
              errors.push({
                level: 'error',
                code: 'SAFE_AREA_BOTTOM',
                message: `${cp}.y (${cue.y}px) violates 9:16 safe area (bottom <= ${SAFE_AREA_9_16.bottomMaxY}px).`,
                path: `${cp}.y`,
              });
            }
          }
          if (typeof cue.x === 'number' && cue.x > SAFE_AREA_9_16.rightMaxX) {
            errors.push({
              level: 'error',
              code: 'SAFE_AREA_RIGHT',
              message: `${cp}.x (${cue.x}px) violates 9:16 safe area (right <= ${SAFE_AREA_9_16.rightMaxX}px).`,
              path: `${cp}.x`,
            });
          }
        });
      }

      const existingVoice = beat.id ? voiceByBeat.get(beat.id) : undefined;
      if (beat.id && (!existingVoice || (options?.cachedKeys && !options.cachedKeys.has(existingVoice.cacheKey)))) {
        linesNeedingTts.push(beat.id);
      }

      const pauseBefore = Math.max(0, Number(beat.pauseBeforeMs) || 0);
      const pauseAfter = Math.max(0, Number(beat.pauseAfterMs) || 0);
      const lineMs = existingVoice
        ? existingVoice.durationMs
        : estimateLineDurationMs(beat.line || '', speakerMember?.voice.rate);
      totalDurationMs += pauseBefore + lineMs + pauseAfter;
    });
  }

  const estimatedDurationSec = Number((totalDurationMs / 1000).toFixed(2));
  if (maxDurationSec > 0 && estimatedDurationSec > maxDurationSec) {
    errors.push({
      level: 'error',
      code: 'DURATION_EXCEEDED',
      message: `Estimated duration (${estimatedDurationSec}s) exceeds format.maxDurationSec (${maxDurationSec}s).`,
      path: 'format.maxDurationSec',
    });
  }

  return {
    ok: errors.length === 0,
    skitId,
    estimatedDurationSec,
    maxDurationSec,
    errors,
    warnings,
    linesNeedingTts,
  };
}

/**
 * Generates YouTube-ready SEO metadata with tags strictly sanitized within 500 characters.
 */
export function buildSeoMetadata(skit: SkitDocument, timeline: DirectorTimeline): YouTubeSeoMetadata {
  const formatTimestamp = (sec: number): string => {
    const whole = Math.max(0, Math.floor(sec));
    const m = Math.floor(whole / 60);
    const s = whole % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const chapters = timeline.beats.map((b) => ({
    timeLabel: formatTimestamp(b.startMs / 1000),
    startSec: Number((b.startMs / 1000).toFixed(2)),
    title: (b.captionText || b.line).slice(0, 48),
  }));

  const rawTags = [
    ...skit.meta.tags,
    skit.meta.dialect,
    skit.meta.template,
    'Stickman',
    skit.format.aspectRatio === '9:16' ? 'Shorts' : 'Comedy',
  ];

  const tags: string[] = [];
  const seen = new Set<string>();
  let totalTagChars = 0;

  for (const t of rawTags) {
    const cleaned = t.replace(/[#,"<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    const added = cleaned.length + (tags.length > 0 ? 1 : 0);
    if (totalTagChars + added > 500) break;
    seen.add(key);
    tags.push(cleaned);
    totalTagChars += added;
  }

  const hashtags = tags
    .slice(0, 5)
    .map((t) => `#${t.replace(/\s+/g, '')}`)
    .filter((h) => h.length > 1);

  const chapterBlock = chapters.map((c) => `${c.timeLabel} ${c.title}`).join('\n');
  const description = [
    skit.meta.description?.trim() || `${skit.meta.title} — ${skit.meta.dialect} stickman comedy skit.`,
    '',
    'Chapters:',
    chapterBlock,
    '',
    hashtags.join(' '),
  ]
    .join('\n')
    .trim();

  return {
    title: skit.meta.title.slice(0, 100),
    description,
    chapters,
    hashtags,
    tags,
    totalTagChars,
  };
}
