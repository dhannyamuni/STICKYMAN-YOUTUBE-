import fs from 'fs';
import path from 'path';
import type { VillageCharacter } from '../src/shared/types.ts';
import {
  ALLOWED_IMAGE_EXTENSIONS,
  ASSETS_CHARACTERS_DIR,
  CHARACTERS_FILE,
  DATA_DIR,
  safeResolveInside,
  sanitizeFilename,
} from './paths.ts';

interface CharacterLibraryFile {
  baseStyle: string;
  referenceSheetUrl?: string;
  storyboardReferenceUrl?: string;
  characters: VillageCharacter[];
}

const VALID_ID_RE = /^[a-z0-9][a-z0-9_-]{0,48}$/;

function readLibrary(): CharacterLibraryFile {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(CHARACTERS_FILE)) {
    return { baseStyle: '', characters: [] };
  }
  const raw = fs.readFileSync(CHARACTERS_FILE, 'utf-8');
  const parsed = JSON.parse(raw) as Partial<CharacterLibraryFile>;
  return {
    baseStyle: typeof parsed.baseStyle === 'string' ? parsed.baseStyle : '',
    referenceSheetUrl: parsed.referenceSheetUrl,
    storyboardReferenceUrl: parsed.storyboardReferenceUrl,
    characters: Array.isArray(parsed.characters) ? parsed.characters : [],
  };
}

function writeLibrary(lib: CharacterLibraryFile): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(CHARACTERS_FILE, JSON.stringify(lib, null, 2), 'utf-8');
}

function slugifyId(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return base || `char-${Date.now()}`;
}

export function getCharacterLibrary(): CharacterLibraryFile {
  return readLibrary();
}

export function upsertCharacter(input: Partial<VillageCharacter>, existingId?: string): VillageCharacter {
  const lib = readLibrary();
  const name = String(input.name || '').trim().slice(0, 60);
  if (!name) throw new Error('Character name is required.');

  const description = String(input.description || '').trim().slice(0, 360);
  if (!description) throw new Error('Character visual description is required.');

  if (existingId) {
    const idx = lib.characters.findIndex((c) => c.id === existingId);
    if (idx < 0) throw new Error('Character not found.');
    const prev = lib.characters[idx];
    const updated: VillageCharacter = {
      ...prev,
      name,
      role: typeof input.role === 'string' ? input.role.trim().slice(0, 60) : prev.role,
      description,
      props: typeof input.props === 'string' ? input.props.trim().slice(0, 200) : prev.props,
      voice: typeof input.voice === 'string' && input.voice.trim() ? input.voice.trim() : prev.voice,
      voiceLabel: typeof input.voiceLabel === 'string' ? input.voiceLabel.trim().slice(0, 60) : prev.voiceLabel,
      color: typeof input.color === 'string' && input.color.trim() ? input.color.trim() : prev.color,
      heightScale: Number.isFinite(Number(input.heightScale))
        ? Math.max(0.65, Math.min(1.25, Number(input.heightScale)))
        : prev.heightScale,
      defaultPose: input.defaultPose || prev.defaultPose,
    };
    lib.characters[idx] = updated;
    writeLibrary(lib);
    return updated;
  }

  let newId = slugifyId(name);
  let suffix = 2;
  while (lib.characters.some((c) => c.id === newId)) {
    newId = `${slugifyId(name)}-${suffix++}`;
  }

  const created: VillageCharacter = {
    id: newId,
    number: String(lib.characters.length + 1).padStart(2, '0'),
    name,
    role: String(input.role || 'Custom Villager').trim().slice(0, 60),
    description,
    props: String(input.props || '').trim().slice(0, 200),
    voice: String(input.voice || 'en-US-AndrewNeural').trim(),
    voiceLabel: String(input.voiceLabel || '').trim().slice(0, 60),
    color: String(input.color || '#E5A00D').trim(),
    heightScale: Number.isFinite(Number(input.heightScale))
      ? Math.max(0.65, Math.min(1.25, Number(input.heightScale)))
      : 1.0,
    defaultPose: input.defaultPose || 'explaining',
    isBuiltin: false,
  };
  lib.characters.push(created);
  writeLibrary(lib);
  return created;
}

export function duplicateCharacter(sourceId: string): VillageCharacter {
  const lib = readLibrary();
  const src = lib.characters.find((c) => c.id === sourceId);
  if (!src) throw new Error('Character not found.');

  let newId = `${src.id}-copy`;
  let n = 2;
  while (lib.characters.some((c) => c.id === newId)) {
    newId = `${src.id}-copy-${n++}`;
  }

  const copy: VillageCharacter = {
    ...src,
    id: newId,
    number: String(lib.characters.length + 1).padStart(2, '0'),
    name: `${src.name} (Copy)`,
    isBuiltin: false,
  };
  lib.characters.push(copy);
  writeLibrary(lib);
  return copy;
}

export function deleteCharacter(id: string): boolean {
  const lib = readLibrary();
  const target = lib.characters.find((c) => c.id === id);
  if (!target) return false;
  if (target.isBuiltin) {
    throw new Error('Built-in Village Cast characters cannot be deleted. Duplicate to customize instead.');
  }
  lib.characters = lib.characters.filter((c) => c.id !== id);
  writeLibrary(lib);
  return true;
}

export function saveCharacterReferenceImage(
  id: string,
  filename: string,
  base64Data: string,
): VillageCharacter {
  if (!VALID_ID_RE.test(id)) throw new Error('Invalid character ID.');
  const lib = readLibrary();
  const idx = lib.characters.findIndex((c) => c.id === id);
  if (idx < 0) throw new Error('Character not found.');

  const safeOrig = sanitizeFilename(filename);
  const ext = path.extname(safeOrig).toLowerCase();
  if (!ALLOWED_IMAGE_EXTENSIONS.has(ext)) {
    throw new Error('Supported reference image formats: .png, .jpg, .jpeg, .webp');
  }

  const targetName = sanitizeFilename(`${id}_ref_${Date.now()}${ext}`);
  const targetPath = safeResolveInside(ASSETS_CHARACTERS_DIR, targetName);
  if (!targetPath) throw new Error('Invalid reference image path.');

  const cleaned = base64Data.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
  const buf = Buffer.from(cleaned, 'base64');
  if (buf.length === 0) throw new Error('Uploaded image file is empty.');
  if (buf.length > 10 * 1024 * 1024) {
    throw new Error('Reference image exceeds 10 MB limit.');
  }

  fs.mkdirSync(ASSETS_CHARACTERS_DIR, { recursive: true });
  fs.writeFileSync(targetPath, buf);

  const updated: VillageCharacter = {
    ...lib.characters[idx],
    referenceImageFilename: targetName,
    referenceImageUrl: `/api/assets/characters/${encodeURIComponent(targetName)}`,
  };
  lib.characters[idx] = updated;
  writeLibrary(lib);
  return updated;
}
