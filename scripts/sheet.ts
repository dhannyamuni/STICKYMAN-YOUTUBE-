#!/usr/bin/env bun
import fs from 'fs';
import path from 'path';
import { renderContactSheetPng } from '../server/director.ts';
import { OUTPUTS_DIR, sanitizeFilename, TEMPLATES_DIR } from '../server/paths.ts';
import type { SkitDocument, VoiceDocument } from '../src/shared/skit.ts';

async function main(): Promise<void> {
  const rawArg = process.argv[2];
  if (!rawArg) {
    console.error('Usage: bun run sheet <skitId>');
    process.exit(2);
  }

  const safeId = sanitizeFilename(rawArg.replace(/\.json$/i, ''));
  const candidates = [
    path.join(OUTPUTS_DIR, safeId, 'skit.json'),
    path.join(TEMPLATES_DIR, `${safeId}.json`),
    path.resolve(process.cwd(), rawArg),
  ];

  // Also allow matching by meta.id across templates/*.json
  if (fs.existsSync(TEMPLATES_DIR)) {
    for (const file of fs.readdirSync(TEMPLATES_DIR)) {
      if (file.endsWith('.json')) {
        candidates.push(path.join(TEMPLATES_DIR, file));
      }
    }
  }

  let skit: SkitDocument | null = null;
  for (const candidate of candidates) {
    if (!fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(candidate, 'utf-8')) as SkitDocument;
      if (
        candidate.includes(path.join(TEMPLATES_DIR)) &&
        candidate !== path.join(TEMPLATES_DIR, `${safeId}.json`) &&
        parsed?.meta?.id !== rawArg
      ) {
        continue;
      }
      if (parsed?.schemaVersion === 1 && parsed?.meta?.id) {
        skit = parsed;
        break;
      }
    } catch {
      continue;
    }
  }

  if (!skit) {
    console.error(`[FAIL] Could not locate skit.json for "${rawArg}". Checked outputs/${safeId}/skit.json and templates/.`);
    process.exit(1);
  }

  const voicePath = path.join(OUTPUTS_DIR, sanitizeFilename(skit.meta.id), 'voice.json');
  const voice: VoiceDocument | null = fs.existsSync(voicePath)
    ? (JSON.parse(fs.readFileSync(voicePath, 'utf-8')) as VoiceDocument)
    : null;

  const sheetPath = await renderContactSheetPng(skit, voice);
  console.log(`[PASS] Contact sheet exported: ${path.relative(process.cwd(), sheetPath)}`);
}

main().catch((err) => {
  console.error(`[FAIL] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
