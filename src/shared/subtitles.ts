import type { Scene, WordTiming } from './types.ts';

export function estimateWordTimings(narration: string, durationSec: number): WordTiming[] {
  const words = narration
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
