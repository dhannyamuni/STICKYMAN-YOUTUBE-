import type {
  AspectRatio,
  CameraMove,
  Scene,
  SceneProp,
  SceneTransition,
  StickmanExpression,
  StickmanPose,
  VillageCameraShot,
  VillageCharacter,
  VillageSettingId,
} from '../src/shared/types.ts';
import { estimateWordTimings } from '../src/shared/subtitles.ts';
import { getOllamaConfig } from './doctor.ts';
import { getCharacterLibrary } from './characters.ts';

const VALID_OLLAMA_MODEL_RE = /^[a-zA-Z0-9._:/-]{1,80}$/;
const VALID_SETTINGS = new Set<VillageSettingId>([
  'coastal_alley',
  'fountain_square',
  'seaside_cliff_road',
  'harbour',
  'cottage_gate',
  'sunset_cliff',
]);
const VALID_VILLAGE_CAMERAS = new Set<VillageCameraShot>([
  'wide_establishing',
  'medium_tracking',
  'closeup_prop',
  'sunset_pan',
]);

const VALID_POSES = new Set<StickmanPose>([
  'idle',
  'happy',
  'thinking',
  'shocked',
  'pointing',
  'running',
  'explaining',
  'celebrating',
]);

const VALID_EXPRESSIONS = new Set<StickmanExpression>([
  'neutral',
  'happy',
  'surprised',
  'focused',
  'concerned',
]);

const VALID_PROPS = new Set<SceneProp>([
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

const VALID_CAMERAS = new Set<CameraMove>([
  'static',
  'zoom-in',
  'zoom-out',
  'pan-left',
  'pan-right',
  'shake',
]);

const VALID_SFX = new Set(['none', 'whoosh', 'pop', 'chime', 'typing']);
const VALID_TRANSITIONS = new Set<SceneTransition>(['cut', 'fade', 'slide-left', 'slide-up', 'ink-wipe']);

function buildSystemPrompt(
  aspectRatio: AspectRatio,
  targetDurationSec: number,
  activeCast: VillageCharacter[],
): string {
  const idealScenes = targetDurationSec <= 30 ? '4 to 6' : targetDurationSec <= 60 ? '7 to 10' : '12 to 18';
  const castBlock =
    activeCast.length > 0
      ? `\nAvailable story cast (use exact IDs in "characters" and "dialogue.speakerId"):\n${activeCast
          .map((c) => `- ${c.id}: ${c.name} — ${c.description}`)
          .join('\n')}\n`
      : '';
  return `You are a storyboard director for a Studio Ghibli-inspired coastal Mediterranean village stickman video engine.
Break the user's topic or script into ${idealScenes} timed scenes (~5 seconds each) totaling approximately ${targetDurationSec} seconds for a ${aspectRatio} video.
${castBlock}
Return STRICT JSON matching this exact shape (no markdown fences, no extra commentary):
{
  "title": "Short video title",
  "scenes": [
    {
      "narration": "1 concise spoken line (8-22 words).",
      "headlineOverlay": "2-4 word visual title",
      "durationSec": 5.0,
      "characters": ["messenger", "baker"],
      "dialogue": { "speakerId": "messenger", "line": "Fresh letter for the square!" },
      "setting": "coastal_alley",
      "camera": "medium_tracking",
      "pose": "explaining",
      "expression": "happy",
      "prop": "speech-bubble",
      "transition": "fade",
      "sfxCue": "whoosh",
      "visual_prompt": "Action, pose, expression, and sunlit coastal village continuity detail.",
      "sfx": "bicycle bell, footsteps on cobblestone, birds"
    }
  ]
}

Allowed setting values: coastal_alley, fountain_square, seaside_cliff_road, harbour, cottage_gate, sunset_cliff
Allowed camera values: wide_establishing, medium_tracking, closeup_prop, sunset_pan
Allowed pose values: idle, happy, thinking, shocked, pointing, running, explaining, celebrating
Allowed expression values: neutral, happy, surprised, focused, concerned
Allowed prop values: none, lightbulb, chart, laptop, clock, book, rocket, speech-bubble, gear, coin-stack
Allowed transition values: cut, fade, slide-left, slide-up, ink-wipe
Allowed sfxCue values: none, whoosh, pop, chime, typing`;
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
    throw new Error('Model response did not contain valid JSON.');
  }
}

function normalizeScenes(
  parsed: unknown,
  targetDurationSec: number,
  activeCast: VillageCharacter[],
): { title?: string; scenes: Scene[] } {
  const obj = (parsed && typeof parsed === 'object' ? parsed : {}) as {
    title?: unknown;
    scenes?: unknown;
  };

  if (!Array.isArray(obj.scenes) || obj.scenes.length === 0) {
    throw new Error('Storyboard response did not include any scenes.');
  }

  const validCastSet = new Set(activeCast.map((c) => c.id));
  const rawScenes = obj.scenes as unknown[];
  const sceneCount = Math.max(1, rawScenes.length);
  const stamp = Date.now();
  const settingOrder: VillageSettingId[] = [
    'coastal_alley',
    'fountain_square',
    'seaside_cliff_road',
    'harbour',
    'cottage_gate',
    'sunset_cliff',
  ];

  const scenes: Scene[] = rawScenes.slice(0, 24).map((rawItem, idx) => {
    const item = (rawItem && typeof rawItem === 'object' ? rawItem : {}) as Record<string, unknown>;
    const dlg = (item.dialogue && typeof item.dialogue === 'object' ? item.dialogue : {}) as Record<string, unknown>;
    const dlgLine = typeof dlg.line === 'string' && dlg.line.trim() ? dlg.line.trim() : '';
    const narration =
      typeof item.narration === 'string' && item.narration.trim()
        ? item.narration.trim()
        : dlgLine || `Scene ${idx + 1} narration.`;
    const durationRaw = Number(item.durationSec);
    const durationSec = Number.isFinite(durationRaw)
      ? Number(Math.max(2.5, Math.min(18, durationRaw)).toFixed(1))
      : Number(Math.max(3, Math.min(10, targetDurationSec / sceneCount)).toFixed(1));
    const headlineOverlay =
      typeof item.headlineOverlay === 'string' && item.headlineOverlay.trim()
        ? item.headlineOverlay.trim().slice(0, 48)
        : narration.split(/\s+/).slice(0, 4).join(' ').replace(/[.,!?;:]+$/, '');
    const poseRaw = String(item.pose || 'explaining') as StickmanPose;
    const exprRaw = String(item.expression || 'neutral') as StickmanExpression;
    const propRaw = String(item.prop || 'none') as SceneProp;
    const camRaw = String(item.camera || 'static') as CameraMove;
    const transRaw = String(item.transition || (idx === 0 ? 'cut' : 'fade')) as SceneTransition;
    const sfxRaw = String(item.sfxCue || 'none');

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
      : idx === rawScenes.length - 1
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
      id: `scene-${stamp}-${idx + 1}`,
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
  });

  const title = typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim().slice(0, 80) : undefined;
  return { title, scenes };
}

export async function generateStoryboard(params: {
  topic: string;
  script: string;
  aspectRatio: AspectRatio;
  targetDurationSec: number;
  ollamaModel?: string;
  selectedCastIds?: string[];
}): Promise<{ provider: 'ollama'; model: string; title?: string; scenes: Scene[] }> {
  const library = getCharacterLibrary().characters;
  const activeCast =
    Array.isArray(params.selectedCastIds) && params.selectedCastIds.length > 0
      ? library.filter((c) => params.selectedCastIds!.includes(c.id))
      : library.slice(0, 4);

  const systemPrompt = buildSystemPrompt(params.aspectRatio, params.targetDurationSec, activeCast);
  const userPrompt = params.script.trim()
    ? `Topic: ${params.topic || 'Coastal Village Story'}\n\nScript to convert into scenes:\n${params.script.trim()}`
    : `Topic: ${params.topic.trim()}`;

  if (!params.topic.trim() && !params.script.trim()) {
    throw new Error('Enter a topic or paste a script before generating a storyboard.');
  }

  // Strictly local Ollama only — NO cloud LLM providers.
  const { baseUrl, model: envModel } = getOllamaConfig();
  const requestedModel = (params.ollamaModel || '').trim();
  const model =
    requestedModel && VALID_OLLAMA_MODEL_RE.test(requestedModel) ? requestedModel : envModel;

  let resp: Response;
  try {
    resp = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: false,
        format: 'json',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
  } catch {
    throw new Error(
      `Local Ollama is not reachable at ${baseUrl}. Start Ollama ("ollama serve") and pull "${model}", or use "Split Script Manually" below.`,
    );
  }

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(
      `Ollama returned HTTP ${resp.status} for model "${model}". Check that the model is pulled ("ollama pull ${model}"). ${errText.slice(0, 160)}`.trim(),
    );
  }

  const data = (await resp.json()) as { message?: { content?: string } };
  const content = data.message?.content || '';
  const normalized = normalizeScenes(extractJsonObject(content), params.targetDurationSec, activeCast);
  return { provider: 'ollama', model, ...normalized };
}
