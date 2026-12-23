import type {
  CameraMove,
  Scene,
  SceneProp,
  SceneTransition,
  StickmanExpression,
  StickmanPose,
  VillageCameraShot,
  VillageCharacter,
  VillageSettingId,
} from '../../shared/types.ts';
import {
  estimateWordTimings,
  sanitizeHeadlineText,
  sanitizeSpokenAndCaptionText,
} from '../../shared/subtitles.ts';

export const VALID_SETTINGS = new Set<VillageSettingId>([
  'coastal_alley',
  'fountain_square',
  'seaside_cliff_road',
  'harbour',
  'cottage_gate',
  'sunset_cliff',
]);

export const VALID_VILLAGE_CAMERAS = new Set<VillageCameraShot>([
  'wide_establishing',
  'medium_tracking',
  'closeup_prop',
  'sunset_pan',
]);

export const VALID_POSES = new Set<StickmanPose>([
  'idle',
  'walking',
  'sitting',
  'happy',
  'sad',
  'angry',
  'thinking',
  'shocked',
  'pointing',
  'running',
  'explaining',
  'celebrating',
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

export const VALID_EXPRESSIONS = new Set<StickmanExpression>([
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

export const VALID_PROPS = new Set<SceneProp>([
  'none',
  'lightbulb',
  'chart',
  'laptop',
  'clock',
  'book',
  'rocket',
  'speech-bubble',
  'gear',
  'coin-stack',
]);

export const VALID_CAMERAS = new Set<CameraMove>([
  'static',
  'zoom-in',
  'zoom-out',
  'pan-left',
  'pan-right',
  'shake',
]);

export const VALID_SFX = new Set(['none', 'whoosh', 'pop', 'chime', 'typing']);
export const VALID_TRANSITIONS = new Set<SceneTransition>(['cut', 'fade', 'slide-left', 'slide-up', 'ink-wipe']);

export const STORYBOARD_JSON_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    scenes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          narration: { type: 'string' },
          headlineOverlay: { type: 'string' },
          durationSec: { type: 'number' },
          characters: { type: 'array', items: { type: 'string' } },
          dialogue: {
            type: 'object',
            properties: {
              speakerId: { type: 'string' },
              line: { type: 'string' },
            },
          },
          setting: { type: 'string' },
          camera: { type: 'string' },
          pose: { type: 'string' },
          expression: { type: 'string' },
          prop: { type: 'string' },
          transition: { type: 'string' },
          sfxCue: { type: 'string' },
          visual_prompt: { type: 'string' },
          sfx: { type: 'string' },
        },
        required: ['narration'],
      },
    },
  },
  required: ['scenes'],
};

export const SINGLE_SCENE_JSON_SCHEMA = {
  type: 'object',
  properties: {
    narration: { type: 'string' },
    headlineOverlay: { type: 'string' },
    durationSec: { type: 'number' },
    characters: { type: 'array', items: { type: 'string' } },
    dialogue: {
      type: 'object',
      properties: {
        speakerId: { type: 'string' },
        line: { type: 'string' },
      },
    },
    setting: { type: 'string' },
    camera: { type: 'string' },
    pose: { type: 'string' },
    expression: { type: 'string' },
    prop: { type: 'string' },
    transition: { type: 'string' },
    sfxCue: { type: 'string' },
    visual_prompt: { type: 'string' },
    sfx: { type: 'string' },
  },
  required: ['narration'],
};

function repairCommonJsonIssues(raw: string): string {
  // Remove trailing commas before closing } or ]
  let text = raw.replace(/,\s*([}\]])/g, '$1');

  // If truncated inside an open string or missing closing brackets/braces, balance them
  let inString = false;
  let escape = false;
  const stack: string[] = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (ch === '\\') {
      escape = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (ch === '{') stack.push('}');
    else if (ch === '[') stack.push(']');
    else if ((ch === '}' || ch === ']') && stack.length > 0 && stack[stack.length - 1] === ch) {
      stack.pop();
    }
  }
  if (inString) text += '"';
  // Strip any trailing dangling key/colon/comma before closing
  if (stack.length > 0) {
    text = text.replace(/,\s*$/, '').replace(/:\s*$/, ': ""');
    while (stack.length > 0) {
      text += stack.pop();
    }
    text = text.replace(/,\s*([}\]])/g, '$1');
  }
  return text;
}

export function extractJsonObject(raw: string): unknown {
  const trimmed = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const candidates: string[] = [trimmed];
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start >= 0 && end > start) {
    candidates.push(trimmed.slice(start, end + 1));
  } else if (start >= 0) {
    // Truncated JSON with no closing brace yet
    candidates.push(trimmed.slice(start));
  }

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch {
      // try repaired variant
    }
    try {
      return JSON.parse(repairCommonJsonIssues(candidate));
    } catch {
      // continue to next candidate
    }
  }
  throw new Error('Model response did not contain valid JSON.');
}

export function validateSingleSceneShape(parsed: unknown): { ok: true } | { ok: false; error: string } {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Scene value is not a JSON object.' };
  }
  const item = parsed as Record<string, unknown>;
  const dlg = item.dialogue && typeof item.dialogue === 'object' ? (item.dialogue as Record<string, unknown>) : null;
  const hasLine =
    (typeof item.narration === 'string' && item.narration.trim().length > 0) ||
    (dlg !== null && typeof dlg.line === 'string' && dlg.line.trim().length > 0);
  if (!hasLine) {
    return { ok: false, error: 'Scene is missing a non-empty "narration" or "dialogue.line".' };
  }
  return { ok: true };
}

export function validateStoryboardShape(parsed: unknown): { ok: true } | { ok: false; error: string } {
  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Root value is not a JSON object.' };
  }
  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.scenes) || obj.scenes.length === 0) {
    return { ok: false, error: 'Missing non-empty "scenes" array.' };
  }
  const validItems = obj.scenes.filter((s) => {
    if (!s || typeof s !== 'object') return false;
    const item = s as Record<string, unknown>;
    const dlg = item.dialogue && typeof item.dialogue === 'object' ? (item.dialogue as Record<string, unknown>) : null;
    return (
      (typeof item.narration === 'string' && item.narration.trim().length > 0) ||
      (dlg !== null && typeof dlg.line === 'string' && dlg.line.trim().length > 0)
    );
  });
  if (validItems.length === 0) {
    return { ok: false, error: 'No scene had a valid narration or dialogue line.' };
  }
  return { ok: true };
}

export function buildJsonRepairPrompt(
  rawBrokenOutput: string,
  validationError: string,
  preserveTamil = false,
): string {
  const tamilRule = preserveTamil
    ? '\nCRITICAL: Keep every "narration" and "dialogue.line" STRICTLY in Tamil Unicode script (தமிழ், U+0B80–U+0BFF). Do NOT translate Tamil lines into English.'
    : '';
  return `The following draft failed JSON storyboard validation (${validationError}).
Repair it and return STRICT valid JSON ONLY matching {"title": string, "scenes": [{"narration": string, "headlineOverlay": string, "durationSec": number, "characters": string[], "dialogue": {"speakerId": string, "line": string}, "setting": string, "camera": string, "pose": string, "expression": string, "prop": string, "transition": string, "sfxCue": string, "visual_prompt": string, "sfx": string}]}.${tamilRule}
No markdown fences, no commentary.

Draft:
${rawBrokenOutput.slice(0, 4000)}`;
}

export function normalizeSingleScene(
  rawItem: unknown,
  idx: number,
  totalCount: number,
  targetDurationSec: number,
  activeCast: VillageCharacter[],
  existingId?: string,
): Scene {
  const item = (rawItem && typeof rawItem === 'object' ? rawItem : {}) as Record<string, unknown>;
  const dlg = (item.dialogue && typeof item.dialogue === 'object' ? item.dialogue : {}) as Record<string, unknown>;
  const dlgLine = typeof dlg.line === 'string' && dlg.line.trim() ? dlg.line.trim() : '';
  const rawNarration =
    typeof item.narration === 'string' && item.narration.trim()
      ? item.narration.trim()
      : dlgLine || `Scene ${idx + 1} narration.`;
  const narration = sanitizeSpokenAndCaptionText(rawNarration) || sanitizeSpokenAndCaptionText(dlgLine) || rawNarration;
  const durationRaw = Number(item.durationSec);
  const durationSec = Number.isFinite(durationRaw)
    ? Number(Math.max(2.5, Math.min(18, durationRaw)).toFixed(1))
    : Number(Math.max(3, Math.min(10, targetDurationSec / Math.max(1, totalCount))).toFixed(1));
  const rawHeadline =
    typeof item.headlineOverlay === 'string' && item.headlineOverlay.trim()
      ? item.headlineOverlay.trim()
      : narration.split(/\s+/).slice(0, 4).join(' ').replace(/[.,!?;:]+$/, '');
  const headlineOverlay = sanitizeHeadlineText(rawHeadline, 48);
  const poseRaw = String(item.pose || 'explaining') as StickmanPose;
  const exprRaw = String(item.expression || 'neutral') as StickmanExpression;
  const propRaw = String(item.prop || 'none') as SceneProp;
  const camRaw = String(item.camera || 'static') as CameraMove;
  const transRaw = String(item.transition || (idx === 0 ? 'cut' : 'fade')) as SceneTransition;
  const sfxRaw = String(item.sfxCue || 'none');

  const validCastSet = new Set(activeCast.map((c) => c.id));
  const settingOrder: VillageSettingId[] = [
    'coastal_alley',
    'fountain_square',
    'seaside_cliff_road',
    'harbour',
    'cottage_gate',
    'sunset_cliff',
  ];

  const rawCast = Array.isArray(item.characters)
    ? item.characters.map((v) => String(v)).filter((id) => validCastSet.has(id))
    : [];
  const castIds =
    rawCast.length > 0
      ? Array.from(new Set(rawCast)).slice(0, 4)
      : activeCast.length > 0
        ? [activeCast[idx % activeCast.length].id]
        : ['messenger'];

  const rawSpeaker = typeof dlg.speakerId === 'string' ? dlg.speakerId.trim() : '';
  const speakerId =
    rawSpeaker === 'narrator' || validCastSet.has(rawSpeaker)
      ? rawSpeaker
      : castIds[0] || 'narrator';

  const settingRaw = String(item.setting || '') as VillageSettingId;
  const setting: VillageSettingId = VALID_SETTINGS.has(settingRaw)
    ? settingRaw
    : settingOrder[idx % settingOrder.length];

  const vCamRaw = String(item.camera || item.cameraShot || '') as VillageCameraShot;
  const villageCamera: VillageCameraShot = VALID_VILLAGE_CAMERAS.has(vCamRaw)
    ? vCamRaw
    : idx === totalCount - 1
      ? 'sunset_pan'
      : idx === 0
        ? 'wide_establishing'
        : 'medium_tracking';

  const visualPrompt =
    typeof item.visual_prompt === 'string' && item.visual_prompt.trim()
      ? item.visual_prompt.trim().slice(0, 320)
      : typeof item.visualPrompt === 'string' && item.visualPrompt.trim()
        ? item.visualPrompt.trim().slice(0, 320)
        : narration;
  const sfxPrompt =
    typeof item.sfx === 'string' && item.sfx.trim()
      ? item.sfx.trim().slice(0, 180)
      : typeof item.sfxPrompt === 'string' && item.sfxPrompt.trim()
        ? item.sfxPrompt.trim().slice(0, 180)
        : 'footsteps on cobblestone, warm breeze, distant birds';

  return {
    id: existingId || `scene-${Date.now()}-${idx + 1}`,
    narration,
    headlineOverlay,
    durationSec,
    pose: VALID_POSES.has(poseRaw) ? poseRaw : 'explaining',
    expression: VALID_EXPRESSIONS.has(exprRaw) ? exprRaw : 'neutral',
    prop: VALID_PROPS.has(propRaw) ? propRaw : 'none',
    camera: VALID_CAMERAS.has(camRaw) ? camRaw : 'zoom-in',
    castIds,
    speakerId,
    setting,
    villageCamera,
    cameraShot: villageCamera.replace(/_/g, ' '),
    transition: VALID_TRANSITIONS.has(transRaw) ? transRaw : 'fade',
    sfxCue: VALID_SFX.has(sfxRaw) ? sfxRaw : 'none',
    visualPrompt,
    sfxPrompt,
    wordTimings: estimateWordTimings(narration, durationSec),
  };
}

export function normalizeStoryboardObject(
  parsed: unknown,
  targetDurationSec: number,
  activeCast: VillageCharacter[],
): { title?: string; scenes: Scene[] } {
  const check = validateStoryboardShape(parsed);
  if (!check.ok) {
    throw new Error(check.error);
  }
  const obj = parsed as { title?: unknown; scenes: unknown[] };
  const rawScenes = obj.scenes.slice(0, 24);
  const scenes = rawScenes.map((item, idx) =>
    normalizeSingleScene(item, idx, rawScenes.length, targetDurationSec, activeCast),
  );
  const title =
    typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim().slice(0, 80) : undefined;
  return { title, scenes };
}
