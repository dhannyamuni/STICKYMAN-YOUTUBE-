import fs from 'fs';
import path from 'path';

export const ROOT_DIR = process.cwd();
export const DATA_DIR = path.resolve(ROOT_DIR, 'data');
export const CHARACTERS_FILE = path.resolve(DATA_DIR, 'characters.json');
export const ASSETS_BGM_DIR = path.resolve(ROOT_DIR, 'assets', 'bgm');
export const ASSETS_SFX_DIR = path.resolve(ROOT_DIR, 'assets', 'sfx');
export const ASSETS_CHARACTERS_DIR = path.resolve(ROOT_DIR, 'assets', 'characters');
export const ASSETS_BACKGROUNDS_DIR = path.resolve(ROOT_DIR, 'assets', 'backgrounds');
export const OUTPUTS_DIR = path.resolve(ROOT_DIR, 'outputs');
export const TEMP_RENDER_DIR = path.resolve(ROOT_DIR, 'tmp-renders');
export const TEMP_TTS_DIR = path.resolve(TEMP_RENDER_DIR, 'tts');
export const SCRIPTS_DIR = path.resolve(ROOT_DIR, 'scripts');
export const SCHEMAS_DIR = path.resolve(ROOT_DIR, 'schemas');
export const TEMPLATES_DIR = path.resolve(ROOT_DIR, 'templates');

export function ensureStudioDirectories(): void {
  for (const dir of [
    DATA_DIR,
    ASSETS_BGM_DIR,
    ASSETS_SFX_DIR,
    ASSETS_CHARACTERS_DIR,
    ASSETS_BACKGROUNDS_DIR,
    OUTPUTS_DIR,
    TEMP_RENDER_DIR,
    TEMP_TTS_DIR,
  ]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function sanitizeFilename(raw: string): string {
  const base = path.basename(raw || '');
  return base.replace(/[^a-zA-Z0-9._-]/g, '_');
}

export function safeResolveInside(baseDir: string, filename: string): string | null {
  if (!filename || typeof filename !== 'string') return null;
  if (filename.includes('\0') || filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
    return null;
  }
  const resolvedBase = path.resolve(baseDir);
  const resolved = path.resolve(resolvedBase, filename);
  if (!resolved.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return resolved;
}

export const ALLOWED_AUDIO_EXTENSIONS = new Set(['.mp3', '.wav', '.ogg', '.m4a', '.aac']);
export const ALLOWED_IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
