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

export interface TimedSubtitleCue {
  index: number;
  startSec: number;
  endSec: number;
  text: string;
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
    for (let i = 0; i < timings.length; i += maxWordsPerCue) {
      const slice = timings.slice(i, i + maxWordsPerCue);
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
