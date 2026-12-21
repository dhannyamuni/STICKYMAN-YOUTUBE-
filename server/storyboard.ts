import type {
  AspectRatio,
  Scene,
  VillageCharacter,
} from '../src/shared/types.ts';
import { getCharacterLibrary } from './characters.ts';
import {
  buildJsonRepairPrompt,
  estimateTokensAndCost,
  extractJsonObject,
  normalizeSingleScene,
  normalizeStoryboardObject,
  parseScriptOffline,
  SINGLE_SCENE_JSON_SCHEMA,
  STORYBOARD_JSON_SCHEMA,
  validateStoryboardShape,
} from '../src/lib/llm/index.ts';
import type { LlmProviderId, RouterSettings } from '../src/lib/llm/types.ts';
import { resolveTaskModel, runWithFallback, sanitizeRouterSettings } from './llm/router.ts';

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

function buildSingleSceneSystemPrompt(
  aspectRatio: AspectRatio,
  activeCast: VillageCharacter[],
): string {
  const castBlock =
    activeCast.length > 0
      ? `\nAvailable story cast (use exact IDs in "characters" and "dialogue.speakerId"):\n${activeCast
          .map((c) => `- ${c.id}: ${c.name} — ${c.description}`)
          .join('\n')}\n`
      : '';
  return `You are a storyboard director rewriting ONE scene for a ${aspectRatio} Studio Ghibli-inspired coastal Mediterranean village stickman video.
Keep continuity with surrounding scenes and make the line vivid, concise (8-22 words), and easy to animate.
${castBlock}
Return STRICT JSON for ONE scene object (no markdown fences, no commentary):
{
  "narration": "1 concise spoken line (8-22 words).",
  "headlineOverlay": "2-4 word visual title",
  "durationSec": 5.0,
  "characters": ["messenger"],
  "dialogue": { "speakerId": "messenger", "line": "Character line here." },
  "setting": "coastal_alley",
  "camera": "medium_tracking",
  "pose": "explaining",
  "expression": "happy",
  "prop": "speech-bubble",
  "transition": "fade",
  "sfxCue": "whoosh",
  "visual_prompt": "Action, pose, expression, and coastal village detail.",
  "sfx": "footsteps on cobblestone, ocean breeze"
}`;
}

export async function generateStoryboard(params: {
  topic: string;
  script: string;
  aspectRatio: AspectRatio;
  targetDurationSec: number;
  ollamaModel?: string;
  selectedCastIds?: string[];
  routerSettings?: Partial<RouterSettings>;
}): Promise<{
  provider: LlmProviderId;
  model: string;
  usedFallback: boolean;
  fallbackReason?: string;
  repairedJson?: boolean;
  latencyMs: number;
  estimatedTokens: ReturnType<typeof estimateTokensAndCost>;
  title?: string;
  scenes: Scene[];
}> {
  if (!params.topic.trim() && !params.script.trim()) {
    throw new Error('Enter a topic or paste a script before generating a storyboard.');
  }

  const library = getCharacterLibrary().characters;
  const activeCast =
    Array.isArray(params.selectedCastIds) && params.selectedCastIds.length > 0
      ? library.filter((c) => params.selectedCastIds!.includes(c.id))
      : library.slice(0, 4);

  const settings = sanitizeRouterSettings(params.routerSettings);
  if (params.ollamaModel && params.ollamaModel.trim() && !params.routerSettings) {
    settings.mode = 'ollama';
    settings.routingMode = 'single';
    settings.singleModel = { provider: 'ollama', model: params.ollamaModel.trim() };
  }

  const primaryResolved = resolveTaskModel(settings, 'storyboard');
  const promptText = `${params.topic}\n${params.script}`;
  const estimatedTokens = estimateTokensAndCost(
    promptText,
    primaryResolved.provider,
    primaryResolved.model,
    params.targetDurationSec,
  );

  // Explicit Offline Rule-Based mode
  if (settings.mode === 'offline') {
    const startTs = Date.now();
    const offline = parseScriptOffline({
      topic: params.topic,
      script: params.script,
      targetDurationSec: params.targetDurationSec,
      activeCast,
    });
    return {
      provider: 'offline',
      model: 'rule-based-parser',
      usedFallback: false,
      latencyMs: Date.now() - startTs,
      estimatedTokens,
      ...offline,
    };
  }

  const systemPrompt = buildSystemPrompt(params.aspectRatio, params.targetDurationSec, activeCast);
  const userPrompt = params.script.trim()
    ? `Topic: ${params.topic || 'Coastal Village Story'}\n\nScript to convert into scenes:\n${params.script.trim()}`
    : `Topic: ${params.topic.trim()}`;

  // Use 'storyboard' task model for structured JSON output (or 'script' when script is absent and per-task is on)
  const taskKey = !params.script.trim() && settings.routingMode === 'per-task' ? 'script' : 'storyboard';

  const overallStart = Date.now();
  try {
    const call = await runWithFallback({
      settings,
      task: taskKey,
      systemPrompt,
      userPrompt,
      jsonMode: true,
      jsonSchema: STORYBOARD_JSON_SCHEMA,
    });

    let repairedJson = false;
    let parsed: unknown;
    let validationError = '';

    try {
      parsed = extractJsonObject(call.text);
      const check = validateStoryboardShape(parsed);
      if (!check.ok) validationError = check.error;
    } catch (err) {
      validationError = err instanceof Error ? err.message : 'Invalid JSON syntax.';
    }

    // One compact repair pass using the fast JSON storyboard model if parsing/validation failed
    if (validationError) {
      try {
        const repairCall = await runWithFallback({
          settings,
          task: 'storyboard',
          systemPrompt: 'You are a strict JSON repair tool. Return only valid JSON.',
          userPrompt: buildJsonRepairPrompt(call.text, validationError),
          jsonMode: true,
          jsonSchema: STORYBOARD_JSON_SCHEMA,
        });
        parsed = extractJsonObject(repairCall.text);
        repairedJson = true;
      } catch (repairErr) {
        const msg = repairErr instanceof Error ? repairErr.message : validationError;
        throw new Error(`Storyboard JSON validation failed after repair attempt: ${msg}`);
      }
    }

    const normalized = normalizeStoryboardObject(parsed, params.targetDurationSec, activeCast);
    return {
      provider: call.provider,
      model: call.model,
      usedFallback: call.usedFallback,
      fallbackReason: call.fallbackReason,
      repairedJson,
      latencyMs: Date.now() - overallStart,
      estimatedTokens: estimateTokensAndCost(
        promptText,
        call.provider,
        call.model,
        params.targetDurationSec,
      ),
      ...normalized,
    };
  } catch (err) {
    if (settings.autoFallbackToOffline) {
      const offline = parseScriptOffline({
        topic: params.topic,
        script: params.script,
        targetDurationSec: params.targetDurationSec,
        activeCast,
      });
      return {
        provider: 'offline',
        model: 'rule-based-parser',
        usedFallback: true,
        fallbackReason: err instanceof Error ? err.message : 'All AI models unavailable.',
        latencyMs: Date.now() - overallStart,
        estimatedTokens,
        ...offline,
      };
    }
    throw err;
  }
}

export async function regenerateSingleScene(params: {
  topic: string;
  aspectRatio: AspectRatio;
  targetScene: Scene;
  sceneIndex: number;
  totalScenes: number;
  prevNarration?: string;
  nextNarration?: string;
  instruction?: string;
  selectedCastIds?: string[];
  routerSettings?: Partial<RouterSettings>;
}): Promise<{
  provider: LlmProviderId;
  model: string;
  usedFallback: boolean;
  fallbackReason?: string;
  latencyMs: number;
  scene: Scene;
}> {
  const library = getCharacterLibrary().characters;
  const activeCast =
    Array.isArray(params.selectedCastIds) && params.selectedCastIds.length > 0
      ? library.filter((c) => params.selectedCastIds!.includes(c.id))
      : library.slice(0, 4);

  const settings = sanitizeRouterSettings(params.routerSettings);
  const startTs = Date.now();

  if (settings.mode === 'offline') {
    const offline = parseScriptOffline({
      topic: params.topic,
      script: params.targetScene.narration,
      targetDurationSec: params.targetScene.durationSec,
      activeCast,
    });
    const nextScene = {
      ...offline.scenes[0],
      id: params.targetScene.id,
      durationSec: params.targetScene.durationSec,
    };
    return {
      provider: 'offline',
      model: 'rule-based-parser',
      usedFallback: false,
      latencyMs: Date.now() - startTs,
      scene: nextScene,
    };
  }

  const systemPrompt = buildSingleSceneSystemPrompt(params.aspectRatio, activeCast);
  const userPrompt = [
    `Story topic: ${params.topic || 'Coastal Village Story'}`,
    `Scene position: ${params.sceneIndex + 1} of ${params.totalScenes}`,
    params.prevNarration ? `Previous scene narration: "${params.prevNarration}"` : '',
    `Current scene to rewrite: "${params.targetScene.narration}" (headline: "${params.targetScene.headlineOverlay}")`,
    params.nextNarration ? `Next scene narration: "${params.nextNarration}"` : '',
    params.instruction?.trim()
      ? `Director note: ${params.instruction.trim()}`
      : 'Make the dialogue livelier and enrich visual continuity with the Village Cast.',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const call = await runWithFallback({
      settings,
      task: 'visual',
      systemPrompt,
      userPrompt,
      jsonMode: true,
      jsonSchema: SINGLE_SCENE_JSON_SCHEMA,
    });
    const parsed = extractJsonObject(call.text);
    const scene = normalizeSingleScene(
      parsed,
      params.sceneIndex,
      params.totalScenes,
      params.targetScene.durationSec * Math.max(1, params.totalScenes),
      activeCast,
      params.targetScene.id,
    );
    return {
      provider: call.provider,
      model: call.model,
      usedFallback: call.usedFallback,
      fallbackReason: call.fallbackReason,
      latencyMs: Date.now() - startTs,
      scene,
    };
  } catch (err) {
    if (settings.autoFallbackToOffline) {
      return {
        provider: 'offline',
        model: 'rule-based-parser',
        usedFallback: true,
        fallbackReason: err instanceof Error ? err.message : 'Model unreachable.',
        latencyMs: Date.now() - startTs,
        scene: params.targetScene,
      };
    }
    throw err;
  }
}
