#!/usr/bin/env bun
import fs from 'fs';
import path from 'path';
import { getCharacterLibrary } from '../server/characters.ts';
import { OUTPUTS_DIR, sanitizeFilename } from '../server/paths.ts';
import { computeVoiceCacheKey } from '../server/tts.ts';
import {
  type SkitDocument,
  type VoiceDocument,
  validateSkitDocument,
} from '../src/shared/skit.ts';

function main(): void {
  const targetArg = process.argv[2];
  if (!targetArg) {
    console.error('Usage: bun run check <path/to/skit.json>');
    process.exit(2);
  }

  const resolved = path.resolve(process.cwd(), targetArg);
  if (!fs.existsSync(resolved)) {
    console.error(`[FAIL] File not found: ${resolved}`);
    process.exit(1);
  }

  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(resolved, 'utf-8'));
  } catch (err) {
    console.error(`[FAIL] Invalid JSON: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }

  const validCharacterIds = new Set(getCharacterLibrary().characters.map((c) => c.id));
  const partialSkit = raw as Partial<SkitDocument>;
  const skitId = partialSkit?.meta?.id ? sanitizeFilename(partialSkit.meta.id) : '';
  const voiceDir = skitId ? path.join(OUTPUTS_DIR, skitId, 'voice') : '';
  const voiceJsonPath = skitId ? path.join(OUTPUTS_DIR, skitId, 'voice.json') : '';

  const voice: VoiceDocument | null =
    voiceJsonPath && fs.existsSync(voiceJsonPath)
      ? (JSON.parse(fs.readFileSync(voiceJsonPath, 'utf-8')) as VoiceDocument)
      : null;

  const cachedKeys = new Set<string>();
  if (partialSkit?.cast && partialSkit?.beats && voiceDir && fs.existsSync(voiceDir)) {
    const castMap = new Map(partialSkit.cast.map((c) => [c.id, c]));
    for (const beat of partialSkit.beats) {
      const m = castMap.get(beat.speaker);
      const key = computeVoiceCacheKey({
        provider: m?.voice?.provider === 'gemini-tts' ? 'gemini-tts' : 'edge-tts',
        voiceId: m?.voice?.voiceId || 'ta-IN-ValluvarNeural',
        rate: m?.voice?.rate || '+0%',
        pitch: m?.voice?.pitch || '+0Hz',
        actingNote: beat.actingNote || m?.voice?.actingStyle || '',
        line: beat.line || '',
      });
      if (fs.existsSync(path.join(voiceDir, `${key}.wav`))) {
        cachedKeys.add(key);
      }
    }
  }

  const report = validateSkitDocument(raw, validCharacterIds, { voice, cachedKeys });

  const vfxCount = Array.isArray(partialSkit?.beats)
    ? partialSkit.beats.reduce((sum, b) => sum + (Array.isArray(b.vfx) ? b.vfx.length : 0), 0)
    : 0;
  console.log(`\n=== Skit QA Check: ${report.skitId} ===`);
  console.log(`Estimated duration: ${report.estimatedDurationSec}s / max ${report.maxDurationSec}s`);
  console.log(`Lines needing TTS: ${report.linesNeedingTts.length} · Comic VFX cues: ${vfxCount}`);

  for (const w of report.warnings) {
    console.warn(`[WARN] ${w.code}: ${w.message}`);
  }
  for (const e of report.errors) {
    console.error(`[FAIL] ${e.code}: ${e.message}`);
  }

  if (!report.ok) {
    console.error(`\n[FAIL] ${report.errors.length} error(s) found.`);
    process.exit(1);
  }
  console.log('\n[PASS] Skit passed schema, cast, safe-area, caption, and duration checks.');
}

main();
