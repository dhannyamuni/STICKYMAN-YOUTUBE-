import type { Scene, WordTiming } from './types.ts';

const METADATA_LINE_RE =
  /^\s*(?:[#>*\-•]+\s*)?(?:title|topic|language|dialect|style|format|aspect\s*ratio|duration|resolution|fps|voice|characters|cast|template|note|notes|tags|setting|background|bg|cam|camera|prop|props|sfx|vfx|flipx|pose|expr|expression|hook|cta|thumbnail|description)\s*:/i;

const BEAT_OR_ACT_HEADER_ONLY_RE =
  /^\s*(?:[#>*\-•]+\s*)?(?:beat|scene|act|shot|panel)\s*(?:\d+[a-z]?|[ivxlcdm]+)?\s*[:\-–—]?\s*$/i;

const TIMESTAMP_RANGE_BRACKET_RE =
  /\[\s*\d{1,2}:\d{2}(?:\s*[-–—to]+\s*\d{1,2}:\d{2})?\s*\]|\(\s*\d{1,2}:\d{2}(?:\s*[-–—to]+\s*\d{1,2}:\d{2})?\s*\)|\(\s*\d+(?:\.\d+)?\s*[-–—to]+\s*\d+(?:\.\d+)?\s*s(?:ec(?:onds?)?)?\s*\)|\[\s*\d+(?:\.\d+)?\s*[-–—to]+\s*\d+(?:\.\d+)?\s*s(?:ec(?:onds?)?)?\s*\]/gi;

const INLINE_STAGE_BRACKET_RE =
  /\[\s*(?:cam|camera|prop|props|sfx|vfx|flipx|pose|expr|expression|setting|bg|background|cut|fade|zoom|pan|pause|beat|music|laugh|laughs|sigh|cries|slap|punch|dramatic\s+pause|stage|action)[^[\]]*\]/gi;

const INLINE_STAGE_CUE_TAIL_RE =
  /\s*(?:\||;|—|--)?\s*\b(?:cam|camera|prop|props|sfx|vfx|flipx|pose|expr|expression|setting|bg|background)\s*:\s*[^|\n;]+/gi;

const INLINE_BEAT_SCENE_PREFIX_RE =
  /^(?:[#>*\-•]+\s*)?(?:beat|scene|act|shot|panel)\s*(?:\d+[a-z]?|[ivxlcdm]+)?\s*[:\-–—]\s*/i;

const INLINE_METADATA_PREFIX_RE =
  /^(?:title|topic|language|dialect|style|format|characters|cast)\s*:\s*/i;

const SPEAKER_PREFIX_RE = /^([\p{L}\p{M}][\p{L}\p{M}\s.'-]{0,24}):\s+/u;

/**
 * Returns true when an entire line is pure pasted script metadata or a stage header
 * that must never be spoken by TTS or displayed in captions.
 */
export function isMetadataOnlyLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (METADATA_LINE_RE.test(trimmed)) return true;
  if (BEAT_OR_ACT_HEADER_ONLY_RE.test(trimmed)) return true;
  // Pure timestamp line like "00:00–00:05" or "[0:05]"
  const withoutTimestamps = trimmed
    .replace(TIMESTAMP_RANGE_BRACKET_RE, '')
    .replace(/\b\d{1,2}:\d{2}(?:\s*[-–—]\s*\d{1,2}:\d{2})?\b/g, '')
    .trim();
  if (!withoutTimestamps) return true;
  // Pure stage direction in asterisks like "*laughs loudly*"
  if (/^\*[^*]+\*$/.test(trimmed)) return true;
  return false;
}

/**
 * Strips pasted script metadata, timestamps, stage cues, speaker prefixes, markdown,
 * and *asterisk* stage directions while preserving clean spoken Tamil/English dialogue.
 */
export function sanitizeSpokenAndCaptionText(input: string): string {
  if (!input) return '';
  const cleanedLines = input
    .split(/\r?\n+/)
    .map((rawLine) => rawLine.trim())
    .filter((line) => line.length > 0 && !isMetadataOnlyLine(line))
    .map((line) => {
      let s = line;
      // Strip markdown heading / blockquote / bullet prefixes (and inline ### markers)
      s = s
        .replace(/^\s*#{1,6}\s+/, '')
        .replace(/\s+#{1,6}(?=\s|$)/g, ' ')
        .replace(/^\s*[-*•]+\s+/, '')
        .replace(/^\s*>\s+/, '');
      // Strip timestamp brackets & standalone ranges like [00:00–00:05], (0–6s), 0:05
      s = s.replace(TIMESTAMP_RANGE_BRACKET_RE, ' ');
      s = s.replace(/(?:^|\s)\d{1,2}:\d{2}(?:\s*[-–—]\s*\d{1,2}:\d{2})?(?=\s|$|[.,!?;:])/g, ' ');
      // Strip bracketed stage cues
      s = s.replace(INLINE_STAGE_BRACKET_RE, ' ');
      // Unwrap **bold** / ***bold*** BEFORE stripping single *stage direction* spans
      s = s.replace(/\*{2,3}([^*\n]+?)\*{2,3}/g, '$1');
      s = s.replace(/\*[^*\n]{1,80}\*/g, ' ');
      // Strip inline stage key-value pairs (Cam: ..., Prop: ..., SFX: ..., VFX: ..., flipX: ...)
      s = s.replace(INLINE_STAGE_CUE_TAIL_RE, ' ');
      // Strip leftover markdown characters (*, `, ~, _)
      s = s.replace(/[*`~_#]+/g, '');
      // Repeatedly strip leading Beat/Scene/Act/Title/Speaker prefixes
      s = s.trim();
      for (let pass = 0; pass < 3; pass++) {
        const before = s;
        s = s
          .replace(INLINE_BEAT_SCENE_PREFIX_RE, '')
          .replace(INLINE_METADATA_PREFIX_RE, '')
          .trim();
        // Strip speaker name prefix (e.g. "Senthil:", "Kathir:", "செந்தில்:")
        const spMatch = s.match(SPEAKER_PREFIX_RE);
        if (spMatch) {
          const rest = s.slice(spMatch[0].length).trim();
          if (rest.length >= 2) s = rest;
        }
        if (s === before) break;
      }
      // Clean leftover empty brackets/separators & whitespace
      s = s
        .replace(/\[\s*\]|\(\s*\)/g, ' ')
        .replace(/^[|\s;:\-–—]+|[|\s;]+$/g, '')
        .replace(/\s{2,}/g, ' ')
        .trim();
      return s;
    })
    .filter((line) => line.length > 0 && !isMetadataOnlyLine(line));

  return cleanedLines.join(' ').replace(/\s{2,}/g, ' ').trim();
}

/**
 * Sanitizes a short overlay headline or thumbnail hook, stripping metadata/markdown/timestamps.
 */
export function sanitizeHeadlineText(input: string, maxLen = 48): string {
  const cleaned = sanitizeSpokenAndCaptionText(input)
    .replace(/["'“”‘’]+$/g, '')
    .replace(/^["'“”‘’]+/g, '')
    .trim();
  return cleaned.slice(0, maxLen).trim();
}

export function estimateWordTimings(narration: string, durationSec: number): WordTiming[] {
  const words = sanitizeSpokenAndCaptionText(narration)
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return [];

  const usableDuration = Math.max(0.4, durationSec - 0.35);
  const startOffset = 0.15;

  // Weight word durations slightly by Unicode letter/digit count + punctuation pause (supports Tamil & non-Latin)
  const weights = words.map((w) => {
    const cleanLen = Math.max(2, Array.from(w.replace(/[^\p{L}\p{N}]/gu, '')).length);
    let weight = 0.65 + cleanLen * 0.14;
    if (/[.!?।]$/.test(w)) weight += 0.9;
    else if (/[,;:]$/.test(w)) weight += 0.45;
    return weight;
  });

  const totalWeight = weights.reduce((a, b) => a + b, 0);
  let cursor = startOffset;

  return words.map((word, idx) => {
    const seg = (weights[idx] / totalWeight) * usableDuration;
    const startSec = Number(cursor.toFixed(3));
    const endSec = Number(Math.min(durationSec, cursor + seg).toFixed(3));
    cursor += seg;
    return { word, startSec, endSec };
  });
}

export type LipSyncStyle =
  | 'default'
  | 'big-story'
  | 'rapid-banter'
  | 'deadpan'
  | 'laugh-talk'
  | 'curious'
  | 'punchline';

export type SharedMouthShape = 'closed' | 'smile' | 'talk_o' | 'talk_wide';

/** Shared deterministic lip-sync evaluator used by Canvas renderer & Fountain Square Roundtable. */
export function sampleWordLipSync(
  word: string,
  wordProgress: number,
  localTime: number,
  style: LipSyncStyle = 'default',
): { state: 0 | 1 | 2; mouth: SharedMouthShape } {
  const trimmed = word.trim();
  if (!trimmed) return { state: 0, mouth: 'smile' };

  const p = Math.max(0, Math.min(1, wordProgress));
  // Brief consonant closure at trailing punctuation
  if (p > 0.88 && /[,.!?—-]$/.test(trimmed)) return { state: 0, mouth: 'closed' };
  if (/[!—]$/.test(trimmed) && p > 0.24 && p < 0.72) return { state: 2, mouth: 'talk_wide' };

  const hasWideVowel = /[aeiouAEIOU\u0B85-\u0BB9]/.test(trimmed);
  const isRoundVowel = /[oOuUwW\u0B92-\u0B94\u0B89-\u0B8A]/.test(trimmed);
  const syllables = Math.max(1, Math.round(Array.from(trimmed).length / 3.2));

  const freq =
    style === 'rapid-banter' || style === 'curious'
      ? 24
      : style === 'deadpan'
        ? 14
        : style === 'big-story' || style === 'laugh-talk' || style === 'punchline'
          ? 19
          : 0;

  const cycle =
    freq > 0
      ? Math.sin(localTime * freq)
      : Math.sin(p * Math.PI * syllables * 2 - Math.PI / 2);

  if (style === 'deadpan') {
    if (cycle > 0.35) return isRoundVowel ? { state: 1, mouth: 'talk_o' } : { state: 2, mouth: 'talk_wide' };
    if (cycle < -0.55) return { state: 0, mouth: 'closed' };
    return { state: 1, mouth: 'talk_o' };
  }
  if (style === 'laugh-talk' || style === 'punchline') {
    if (cycle > 0.2) return { state: 2, mouth: 'talk_wide' };
    if (cycle < -0.6) return { state: 0, mouth: 'smile' };
    return { state: 1, mouth: 'talk_o' };
  }
  if (style === 'big-story') {
    if (cycle > 0.15) return hasWideVowel ? { state: 2, mouth: 'talk_wide' } : { state: 1, mouth: 'talk_o' };
    if (cycle < -0.55) return { state: 0, mouth: 'closed' };
    return isRoundVowel ? { state: 1, mouth: 'talk_o' } : { state: 2, mouth: 'talk_wide' };
  }
  if (cycle > 0.25) return { state: 2, mouth: 'talk_wide' };
  if (cycle < -0.45) return { state: 0, mouth: 'closed' };
  return { state: 1, mouth: 'talk_o' };
}

export interface TimedSubtitleCue {
  index: number;
  startSec: number;
  endSec: number;
  text: string;
}

/**
 * Splits a sequence of words into balanced chunks of at most `maxPerChunk`
 * so captions never leave a tiny 1-word orphan chunk at the end of a line.
 */
export function splitWordsIntoBalancedChunks<T>(items: T[], maxPerChunk: number): T[][] {
  if (items.length === 0) return [];
  const cap = Math.max(1, Math.floor(maxPerChunk));
  if (items.length <= cap) return [items];

  const chunkCount = Math.ceil(items.length / cap);
  const baseSize = Math.floor(items.length / chunkCount);
  const remainder = items.length % chunkCount;

  const chunks: T[][] = [];
  let cursor = 0;
  for (let i = 0; i < chunkCount; i++) {
    const size = baseSize + (i < remainder ? 1 : 0);
    chunks.push(items.slice(cursor, cursor + size));
    cursor += size;
  }
  return chunks;
}

/**
 * Keeps a caption chunk on 1 line when it fits within `maxWidth`; otherwise
 * splits it across 2 visually balanced lines minimizing the width difference.
 */
export function balanceWordsAcrossTwoLines<T extends { width: number }>(
  items: T[],
  gap: number,
  maxWidth: number,
): T[][] {
  if (items.length === 0) return [];
  if (items.length === 1) return [items];

  const measureSpan = (start: number, end: number): number => {
    let w = 0;
    for (let i = start; i < end; i++) {
      w += items[i].width;
    }
    return w + gap * Math.max(0, end - start - 1);
  };

  if (measureSpan(0, items.length) <= maxWidth) {
    return [items];
  }

  let bestSplit = Math.ceil(items.length / 2);
  let bestFitsBoth = false;
  let bestDiff = Number.POSITIVE_INFINITY;
  let bestOverflow = Number.POSITIVE_INFINITY;

  for (let k = 1; k < items.length; k++) {
    const leftW = measureSpan(0, k);
    const rightW = measureSpan(k, items.length);
    const fitsBoth = leftW <= maxWidth && rightW <= maxWidth;
    const diff = Math.abs(leftW - rightW);
    const overflow = Math.max(0, leftW - maxWidth) + Math.max(0, rightW - maxWidth);

    if (fitsBoth && !bestFitsBoth) {
      bestFitsBoth = true;
      bestDiff = diff;
      bestOverflow = 0;
      bestSplit = k;
    } else if (fitsBoth && bestFitsBoth) {
      if (diff < bestDiff) {
        bestDiff = diff;
        bestSplit = k;
      }
    } else if (!bestFitsBoth) {
      if (overflow < bestOverflow || (Math.abs(overflow - bestOverflow) < 1 && diff < bestDiff)) {
        bestOverflow = overflow;
        bestDiff = diff;
        bestSplit = k;
      }
    }
  }

  return [items.slice(0, bestSplit), items.slice(bestSplit)];
}

export function buildSubtitleCues(scenes: Scene[], maxWordsPerCue = 7): TimedSubtitleCue[] {
  const cues: TimedSubtitleCue[] = [];
  let sceneStart = 0;
  let cueIndex = 1;

  for (const scene of scenes) {
    const timings =
      scene.wordTimings && scene.wordTimings.length > 0
        ? scene.wordTimings
        : estimateWordTimings(scene.narration, scene.durationSec);

    if (timings.length === 0) {
      sceneStart += scene.durationSec;
      continue;
    }

    const sceneEnd = sceneStart + Math.max(0.5, scene.durationSec);
    const chunks = splitWordsIntoBalancedChunks(timings, maxWordsPerCue);
    for (const slice of chunks) {
      if (slice.length === 0) continue;
      const rawStart = Math.max(0, Number(slice[0].startSec) || 0);
      const rawEnd = Math.max(rawStart + 0.05, Number(slice[slice.length - 1].endSec) || rawStart + 0.25);
      const startSec = Math.min(Math.max(sceneStart, sceneEnd - 0.1), sceneStart + rawStart);
      const endSec = Math.min(sceneEnd, Math.max(startSec + 0.1, sceneStart + rawEnd));
      cues.push({
        index: cueIndex++,
        startSec: Number(startSec.toFixed(3)),
        endSec: Number(endSec.toFixed(3)),
        text: slice.map((t) => t.word).join(' '),
      });
    }

    sceneStart = sceneEnd;
  }

  return cues;
}

function formatTimestamp(totalSec: number, decimalSep: ',' | '.'): string {
  const safe = Math.max(0, totalSec);
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = Math.floor(safe % 60);
  const millis = Math.floor((safe - Math.floor(safe)) * 1000);
  return (
    String(hours).padStart(2, '0') +
    ':' +
    String(minutes).padStart(2, '0') +
    ':' +
    String(seconds).padStart(2, '0') +
    decimalSep +
    String(millis).padStart(3, '0')
  );
}

export function formatSrt(scenes: Scene[]): string {
  const cues = buildSubtitleCues(scenes, 7);
  return cues
    .map(
      (c) =>
        `${c.index}\n${formatTimestamp(c.startSec, ',')} --> ${formatTimestamp(c.endSec, ',')}\n${c.text}\n`,
    )
    .join('\n');
}

export function formatVtt(scenes: Scene[]): string {
  const cues = buildSubtitleCues(scenes, 7);
  const body = cues
    .map(
      (c) =>
        `${formatTimestamp(c.startSec, '.')} --> ${formatTimestamp(c.endSec, '.')}\n${c.text}\n`,
    )
    .join('\n');
  return `WEBVTT\n\n${body}`;
}

export function getTotalDuration(scenes: Scene[]): number {
  return scenes.reduce((sum, s) => sum + Math.max(0.5, s.durationSec), 0);
}

export function formatClock(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe - Math.floor(safe)) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}
