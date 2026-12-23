import type {
  Project,
  Scene,
  VillageCameraShot,
  VillageCharacter,
  VillageSettingId,
} from './types.ts';

export const VILLAGE_BASE_STYLE =
  'crisp black ink stickman limbs, white pill-shaped torso, round beige hand-drawn head with expressive dot eyes, rendered in a warm Studio Ghibli-inspired hand-painted 2D anime coastal Mediterranean village aesthetic, sunlit pastel walls, cobblestone alleys, terracotta roofs, cinematic warm lighting, smooth 2D animation';

export const VILLAGE_REFERENCE_SHEET_URL =
  '/assets/aistudio/Gemini_Generated_Image_1268a5cb515425c9_79b034ec.png';

export const VILLAGE_STORYBOARD_SHEET_URL =
  '/assets/aistudio/Gemini_Generated_Image_0fdc079dd8c2f029_7e9ee7ef.png';

export interface VillageSettingMeta {
  id: VillageSettingId;
  label: string;
  promptDescription: string;
  backgroundUrl: string;
  defaultSfx: string;
  /** Vertical ground-plane baseline (0..1) where character feet & shadows rest cleanly above bottom captions. */
  groundYRatio: {
    '16:9': number;
    '9:16': number;
  };
}

export const VILLAGE_SETTINGS: VillageSettingMeta[] = [
  {
    id: 'coastal_alley',
    label: 'Coastal Village Alley',
    promptDescription:
      'sunlit narrow coastal Italian village alley with cream plaster walls, green wooden shutters, hanging white laundry lines, and flower pots along warm cobblestones',
    backgroundUrl: '/api/assets/backgrounds/coastal_alley.png',
    defaultSfx: 'bicycle bell, footsteps on cobblestone, birds',
    groundYRatio: { '16:9': 0.79, '9:16': 0.8 },
  },
  {
    id: 'fountain_square',
    label: 'Fountain Square',
    promptDescription:
      'charming cobblestone Mediterranean village square centered around a carved stone fountain with trickling water and fluttering white doves',
    backgroundUrl: '/api/assets/backgrounds/fountain_square.png',
    defaultSfx: 'fountain water, fluttering doves, distant accordion music',
    groundYRatio: { '16:9': 0.79, '9:16': 0.79 },
  },
  {
    id: 'seaside_cliff_road',
    label: 'Seaside Cliff Road',
    promptDescription:
      'winding stone-walled coastal cliff road overlooking terracotta village rooftops, cypress trees, turquoise sea, sailboats, and puffy cumulus clouds',
    backgroundUrl: '/api/assets/backgrounds/seaside_cliff_road.png',
    defaultSfx: 'ocean waves, warm sea breeze, bicycle bell',
    groundYRatio: { '16:9': 0.79, '9:16': 0.78 },
  },
  {
    id: 'harbour',
    label: 'Village Harbour',
    promptDescription:
      'sunny Mediterranean village lane leading toward blue harbour waters with terracotta eaves, blooming pink bougainvillea, and gentle sailboats',
    backgroundUrl: '/api/assets/backgrounds/harbour.png',
    defaultSfx: 'ocean waves, gulls, wooden boat creaks',
    groundYRatio: { '16:9': 0.78, '9:16': 0.79 },
  },
  {
    id: 'cottage_gate',
    label: 'Cottage Gate',
    promptDescription:
      'cozy stone village cottage doorway with blue wooden shutters, wooden garden gate, blooming potted flowers, and warm afternoon shade',
    backgroundUrl: '/api/assets/backgrounds/cottage_gate.png',
    defaultSfx: 'wooden gate latch, birdsong, footsteps on cobblestone',
    groundYRatio: { '16:9': 0.79, '9:16': 0.8 },
  },
  {
    id: 'sunset_cliff',
    label: 'Sunset Cliff Overlook',
    promptDescription:
      'golden-hour sunset coastal cliff road glowing amber and peach above the shimmering Mediterranean bay and warmly lit hillside town',
    backgroundUrl: '/api/assets/backgrounds/sunset_cliff.png',
    defaultSfx: 'gentle ocean waves, warm evening breeze, soft accordion music',
    groundYRatio: { '16:9': 0.78, '9:16': 0.78 },
  },
];

export const VILLAGE_CAMERA_SHOTS: Array<{
  id: VillageCameraShot;
  label: string;
  promptHint: string;
}> = [
  {
    id: 'wide_establishing',
    label: 'Wide Establishing',
    promptHint: 'wide establishing cinematic shot capturing the full scenic coastal backdrop',
  },
  {
    id: 'medium_tracking',
    label: 'Medium Tracking',
    promptHint: 'smooth medium tracking camera gliding alongside the characters',
  },
  {
    id: 'closeup_prop',
    label: 'Close-Up Prop',
    promptHint: 'expressive close-up focusing on hands and signature prop with shallow painted depth',
  },
  {
    id: 'sunset_pan',
    label: 'Sunset Pan',
    promptHint: 'slow golden-hour panoramic camera pan drenched in warm sunset rim light',
  },
];

export const VILLAGE_SFX_PRESETS = [
  'bicycle bell',
  'ocean waves',
  'accordion music',
  'footsteps on cobblestone',
  'birds',
  'fountain water',
  'paper whoosh',
  'wooden gate latch',
];

export const RECOMMENDED_CHARACTER_VOICES: Array<{ id: string; label: string }> = [
  { id: 'en-US-AndrewNeural', label: 'Andrew · Male (EN-US)' },
  { id: 'en-GB-RyanNeural', label: 'Ryan · Warm Male (EN-GB)' },
  { id: 'en-GB-ThomasNeural', label: 'Thomas · Mature Male (EN-GB)' },
  { id: 'en-US-RogerNeural', label: 'Roger · Elder Male (EN-US)' },
  { id: 'en-US-GuyNeural', label: 'Guy · Steady Male (EN-US)' },
  { id: 'en-US-BrianNeural', label: 'Brian · Cheerful Male (EN-US)' },
  { id: 'en-US-AriaNeural', label: 'Aria · Warm Female (EN-US)' },
  { id: 'en-US-EmmaNeural', label: 'Emma · Expressive Female (EN-US)' },
  { id: 'en-IN-NeerjaNeural', label: 'Neerja · Bright Female (EN-IN)' },
  { id: 'en-US-AnaNeural', label: 'Ana · Kid Voice (EN-US)' },
  { id: 'ta-IN-ValluvarNeural', label: 'Valluvar · Male (Tamil)' },
  { id: 'ta-IN-PallaviNeural', label: 'Pallavi · Female (Tamil)' },
];

export function getVillageSetting(id?: VillageSettingId): VillageSettingMeta {
  return VILLAGE_SETTINGS.find((s) => s.id === id) || VILLAGE_SETTINGS[0];
}

export function getVillageGroundYRatio(
  id: VillageSettingId | undefined,
  aspectRatio: '16:9' | '9:16',
): number {
  const setting = getVillageSetting(id);
  const raw = setting.groundYRatio[aspectRatio];
  // Always keep feet and contact shadows safely above the bottom 2-line caption pill
  const maxSafe = aspectRatio === '9:16' ? 0.81 : 0.83;
  return Math.min(maxSafe, Math.max(0.68, raw));
}

export function getVillageCameraMeta(id?: string) {
  return VILLAGE_CAMERA_SHOTS.find((c) => c.id === id) || VILLAGE_CAMERA_SHOTS[0];
}

export function compileVillageVisualPrompt(
  project: Project,
  scene: Scene,
  library: VillageCharacter[],
): string {
  const setting = getVillageSetting(scene.setting);
  const cam = getVillageCameraMeta(scene.villageCamera || scene.cameraShot);
  const castIds =
    scene.castIds && scene.castIds.length > 0
      ? scene.castIds
      : project.selectedCastIds && project.selectedCastIds.length > 0
        ? project.selectedCastIds.slice(0, 3)
        : ['messenger'];

  const castDescriptions = castIds
    .map((cid) => library.find((c) => c.id === cid))
    .filter((c): c is VillageCharacter => Boolean(c))
    .map((c) => `${c.name} (${c.description})`);

  const actionText = (scene.visualPrompt || scene.narration || scene.headlineOverlay || '').trim();
  const baseStyle = (project.artStyleLock || VILLAGE_BASE_STYLE).trim();
  const sheetNote = (project.characterSheet || '').trim();

  const parts = [
    `${cam.promptHint}.`,
    `Setting: ${setting.promptDescription}.`,
    castDescriptions.length > 0
      ? `Characters in scene (STRICT visual consistency lock): ${castDescriptions.join('; ')}.`
      : sheetNote
        ? `Character: ${sheetNote}.`
        : '',
    actionText ? `Action: ${actionText}.` : '',
    `Style: ${baseStyle}.`,
    scene.sfxPrompt ? `Atmosphere cues: ${scene.sfxPrompt}.` : '',
  ].filter(Boolean);

  return parts.join(' ');
}
