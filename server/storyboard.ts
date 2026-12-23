import fs from 'fs';
import path from 'path';
import type {
  AspectRatio,
  Scene,
  VillageCharacter,
} from '../src/shared/types.ts';
import {
  DEFAULT_TAMIL_VOICE,
  detectRequestedAspectRatio,
  detectTamilContent,
} from '../src/shared/presets.ts';
import {
  type SkitCheckReport,
  type SkitDocument,
  type SkitTemplateId,
  VALID_TEMPLATES,
  validateSkitDocument,
} from '../src/shared/skit.ts';
import { getCharacterLibrary } from './characters.ts';
import { TEMPLATES_DIR } from './paths.ts';
import {
  buildJsonRepairPrompt,
  estimateTokensAndCost,
  extractJsonObject,
  normalizeSingleScene,
  normalizeStoryboardObject,
  parseScriptOffline,
  SINGLE_SCENE_JSON_SCHEMA,
  STORYBOARD_JSON_SCHEMA,
  validateSingleSceneShape,
  validateStoryboardShape,
} from '../src/lib/llm/index.ts';
import type { LlmProviderId, RouterSettings } from '../src/lib/llm/types.ts';
import { callGeminiInteraction, isGeminiConfigured } from './llm/gemini.ts';
import {
  getGeminiStoryboardModel,
  resolveTaskModel,
  runWithFallback,
  sanitizeRouterSettings,
} from './llm/router.ts';

export function buildTamilPreservationInstruction(preserveTamil: boolean): string {
  if (!preserveTamil) return '';
  return `\nCRITICAL LANGUAGE RULE: The input contains Tamil script (தமிழ்) or requests Tamil / Kongu Tamil dialogue.
- Every scene's "narration", "dialogue.line", and "headlineOverlay" / caption MUST be written STRICTLY in Tamil Unicode script (U+0B80–U+0BFF).
- NEVER translate Tamil dialogue into English, and NEVER romanize Tamil into Latin letters (Tanglish).
- Preserve spoken Tamil / Kongu Tamil humor and wording faithfully.
- Keep "visual_prompt", "setting", "camera", "pose", "expression", "prop", "transition", "sfxCue", and "sfx" in English for the animation engine.\n`;
}

export function buildSystemPrompt(
  aspectRatio: AspectRatio,
  targetDurationSec: number,
  activeCast: VillageCharacter[],
  template?: SkitTemplateId,
  preserveTamil = false,
): string {
  const idealScenes = targetDurationSec <= 30 ? '4 to 6' : targetDurationSec <= 60 ? '7 to 10' : '12 to 18';
  const templateHint = template
    ? `\nUse the "${template}" comedy skit structure for pacing, beat rhythm, and punchline timing.\n`
    : '';
  const tamilRule = buildTamilPreservationInstruction(preserveTamil);
  const castBlock =
    activeCast.length > 0
      ? `\nAvailable story cast (use exact IDs in "characters" and "dialogue.speakerId"):\n${activeCast
          .map((c) => `- ${c.id}: ${c.name} — ${c.description}`)
          .join('\n')}\n`
      : '';
  return `You are a storyboard director for a Studio Ghibli-inspired coastal Mediterranean village stickman video engine.
Break the user's topic or script into ${idealScenes} timed scenes (~5 seconds each) totaling approximately ${targetDurationSec} seconds for a ${aspectRatio} video.
${templateHint}${tamilRule}${castBlock}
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
Allowed pose values: idle, walking, sitting, happy, sad, angry, thinking, shocked, pointing, running, explaining, celebrating, dance, kuthu_dance, laugh, facepalm, shrug, applause, fight_stance, punch, kick, slap, dodge, hit_recoil, fall_down, knockout, jump, sneak, sleep, bow, cry, wave, call_phone, sip_tea, type_work
Allowed expression values: neutral, happy, surprised, focused, concerned, angry, sad, laughing, crying, terrified, smirk, confused, blush, sleepy, proud, evil, dizzy
Allowed vfx values (optional array): anger_vein, sweat_drop, tears, hearts, spark, impact_star, speed_lines, dust_puff, music_notes, zzz, question_marks, stars_orbit
Allowed prop values: none, lightbulb, chart, laptop, clock, book, rocket, speech-bubble, gear, coin-stack
Allowed transition values: cut, fade, slide-left, slide-up, ink-wipe
Allowed sfxCue values: none, whoosh, pop, chime, typing
- Vary speaker poses across consecutive dialogue beats (rotate between pointing, explaining, smirk, shrug) so back-to-back scenes feel lively and distinct.
- If including a call-to-action on the final beat, keep it natural — prefer "Comment below and subscribe!" (never awkward phrasing like "subscribe in the comments").`;
}

export function buildSingleSceneSystemPrompt(
  aspectRatio: AspectRatio,
  activeCast: VillageCharacter[],
  preserveTamil = false,
): string {
  const tamilRule = buildTamilPreservationInstruction(preserveTamil);
  const castBlock =
    activeCast.length > 0
      ? `\nAvailable story cast (use exact IDs in "characters" and "dialogue.speakerId"):\n${activeCast
          .map((c) => `- ${c.id}: ${c.name} — ${c.description}`)
          .join('\n')}\n`
      : '';
  return `You are a storyboard director rewriting ONE scene for a ${aspectRatio} Studio Ghibli-inspired coastal Mediterranean village stickman video.
Keep continuity with surrounding scenes and make the line vivid, concise (8-22 words), and easy to animate.
${tamilRule}${castBlock}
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
  template?: SkitTemplateId;
  routerSettings?: Partial<RouterSettings>;
}): Promise<{
  provider: LlmProviderId;
  model: string;
  usedFallback: boolean;
  fallbackReason?: string;
  repairedJson?: boolean;
  latencyMs: number;
  estimatedTokens: ReturnType<typeof estimateTokensAndCost>;
  aspectRatio: AspectRatio;
  detectedLanguage?: 'ta' | 'en';
  recommendedVoice?: string;
  title?: string;
  scenes: Scene[];
}> {
  if (!params.topic.trim() && !params.script.trim()) {
    throw new Error('Enter a topic or paste a script before generating a storyboard.');
  }
  const combinedInput = `${params.topic}\n${params.script}`;
  const detectedAspectRatio = detectRequestedAspectRatio(combinedInput);
  const effectiveAspectRatio: AspectRatio = detectedAspectRatio || params.aspectRatio;
  const preserveTamil = detectTamilContent(combinedInput);
  const detectedLanguage: 'ta' | 'en' = preserveTamil ? 'ta' : 'en';
  const recommendedVoice = preserveTamil ? DEFAULT_TAMIL_VOICE : undefined;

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
      aspectRatio: effectiveAspectRatio,
      detectedLanguage,
      recommendedVoice,
      ...offline,
    };
  }

  const systemPrompt = buildSystemPrompt(
    effectiveAspectRatio,
    params.targetDurationSec,
    activeCast,
    params.template,
    preserveTamil,
  );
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

    let finalProvider: LlmProviderId = call.provider;
    let finalModel = call.model;
    let usedFallback = call.usedFallback;
    let fallbackReason = call.fallbackReason;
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

    // One compact repair pass with strict validation if parsing/validation failed
    if (validationError) {
      console.warn(`[storyboard] Primary output from ${call.provider}:${call.model} failed validation (${validationError}). Attempting JSON repair...`);
      try {
        const repairCall = await runWithFallback({
          settings,
          task: 'storyboard',
          systemPrompt: 'You are a strict JSON repair tool. Return only valid JSON.',
          userPrompt: buildJsonRepairPrompt(call.text, validationError, preserveTamil),
          jsonMode: true,
          jsonSchema: STORYBOARD_JSON_SCHEMA,
        });
        const repairedCandidate = extractJsonObject(repairCall.text);
        const repairCheck = validateStoryboardShape(repairedCandidate);
        if (!repairCheck.ok) {
          throw new Error(repairCheck.error);
        }
        parsed = repairedCandidate;
        finalProvider = repairCall.provider;
        finalModel = repairCall.model;
        repairedJson = true;
        validationError = '';
      } catch (repairErr) {
        const msg = repairErr instanceof Error ? repairErr.message : validationError;
        validationError = `Storyboard JSON validation failed after repair attempt: ${msg}`;
      }
    }

    // Clean cross-provider fallback to Gemini when Ollama returns unrecoverable malformed/truncated JSON
    if (validationError && call.provider !== 'gemini' && isGeminiConfigured()) {
      console.warn(`[storyboard] Repair failed (${validationError}). Falling back to Gemini API...`);
      const geminiModel = settings.fallbackModel.provider === 'gemini'
        ? settings.fallbackModel.model
        : getGeminiStoryboardModel();
      try {
        const gemRes = await callGeminiInteraction({
          model: geminiModel,
          systemPrompt,
          userPrompt,
          jsonSchema: STORYBOARD_JSON_SCHEMA,
          temperature: settings.taskParams.storyboard.temperature,
          maxTokens: Math.max(1024, settings.taskParams.storyboard.maxTokens),
          timeoutSec: settings.timeoutSec,
        });
        const gemParsed = extractJsonObject(gemRes.text);
        const gemCheck = validateStoryboardShape(gemParsed);
        if (!gemCheck.ok) {
          throw new Error(gemCheck.error);
        }
        parsed = gemParsed;
        finalProvider = 'gemini';
        finalModel = gemRes.model;
        usedFallback = true;
        fallbackReason = `${call.provider}:${call.model} returned malformed JSON (${validationError})`;
        validationError = '';
      } catch (gemErr) {
        const gemMsg = gemErr instanceof Error ? gemErr.message : String(gemErr);
        throw new Error(`${validationError}; Gemini fallback failed: ${gemMsg}`, { cause: gemErr });
      }
    }

    if (validationError) {
      throw new Error(validationError);
    }

    const normalized = normalizeStoryboardObject(parsed, params.targetDurationSec, activeCast);
    return {
      provider: finalProvider,
      model: finalModel,
      usedFallback,
      fallbackReason,
      repairedJson,
      latencyMs: Date.now() - overallStart,
      estimatedTokens: estimateTokensAndCost(
        promptText,
        finalProvider,
        finalModel,
        params.targetDurationSec,
      ),
      aspectRatio: effectiveAspectRatio,
      detectedLanguage,
      recommendedVoice,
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
        aspectRatio: effectiveAspectRatio,
        detectedLanguage,
        recommendedVoice,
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

  const preserveTamil = detectTamilContent(
    [
      params.topic,
      params.targetScene.narration,
      params.prevNarration || '',
      params.nextNarration || '',
      params.instruction || '',
    ].join('\n'),
  );
  const systemPrompt = buildSingleSceneSystemPrompt(params.aspectRatio, activeCast, preserveTamil);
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
    let parsed: unknown;
    let finalProvider: LlmProviderId = call.provider;
    let finalModel = call.model;
    let usedFallback = call.usedFallback;
    let fallbackReason = call.fallbackReason;
    let sceneErr = '';

    try {
      parsed = extractJsonObject(call.text);
      const check = validateSingleSceneShape(parsed);
      if (!check.ok) sceneErr = check.error;
    } catch (err) {
      sceneErr = err instanceof Error ? err.message : 'Invalid scene JSON.';
    }

    if (sceneErr && call.provider !== 'gemini' && isGeminiConfigured()) {
      const geminiModel = settings.fallbackModel.provider === 'gemini'
        ? settings.fallbackModel.model
        : getGeminiStoryboardModel();
      const gemRes = await callGeminiInteraction({
        model: geminiModel,
        systemPrompt,
        userPrompt,
        jsonSchema: SINGLE_SCENE_JSON_SCHEMA,
        temperature: settings.taskParams.visual.temperature,
        maxTokens: Math.max(512, settings.taskParams.visual.maxTokens),
        timeoutSec: settings.timeoutSec,
      });
      const gemParsed = extractJsonObject(gemRes.text);
      const gemCheck = validateSingleSceneShape(gemParsed);
      if (!gemCheck.ok) throw new Error(`Gemini fallback scene invalid: ${gemCheck.error}`);
      parsed = gemParsed;
      finalProvider = 'gemini';
      finalModel = gemRes.model;
      usedFallback = true;
      fallbackReason = `${call.provider}:${call.model} returned invalid JSON (${sceneErr})`;
      sceneErr = '';
    }

    if (sceneErr) {
      throw new Error(`Scene JSON validation failed: ${sceneErr}`);
    }

    const scene = normalizeSingleScene(
      parsed,
      params.sceneIndex,
      params.totalScenes,
      params.targetScene.durationSec * Math.max(1, params.totalScenes),
      activeCast,
      params.targetScene.id,
    );
    return {
      provider: finalProvider,
      model: finalModel,
      usedFallback,
      fallbackReason,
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

export function loadSkitTemplate(templateId: SkitTemplateId): SkitDocument {
  const safeId: SkitTemplateId = VALID_TEMPLATES.has(templateId) ? templateId : 'exchange';
  const filePath = path.join(TEMPLATES_DIR, `${safeId}.json`);
  return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as SkitDocument;
}

export async function generateSkitFromPremise(params: {
  premise: string;
  template?: SkitTemplateId;
  aspectRatio?: AspectRatio;
  language?: string;
  dialect?: string;
  routerSettings?: Partial<RouterSettings>;
}): Promise<{
  skit: SkitDocument;
  report: SkitCheckReport;
  provider: LlmProviderId;
  model: string;
  repaired: boolean;
}> {
  const templateId: SkitTemplateId =
    params.template && VALID_TEMPLATES.has(params.template) ? params.template : 'exchange';
  const baseTemplate = loadSkitTemplate(templateId);
  const library = getCharacterLibrary().characters;
  const validCharacterIds = new Set(library.map((c) => c.id));
  const settings = sanitizeRouterSettings(params.routerSettings);

  const fallbackSkit: SkitDocument = {
    ...baseTemplate,
    meta: {
      ...baseTemplate.meta,
      id: `${templateId}-${Date.now().toString(36)}`,
      title: params.premise.trim().slice(0, 60) || baseTemplate.meta.title,
      language: params.language || baseTemplate.meta.language,
      dialect: params.dialect || baseTemplate.meta.dialect,
    },
    format: {
      ...baseTemplate.format,
      aspectRatio: params.aspectRatio || baseTemplate.format.aspectRatio,
    },
  };

  if (settings.mode === 'offline') {
    return {
      skit: fallbackSkit,
      report: validateSkitDocument(fallbackSkit, validCharacterIds),
      provider: 'offline',
      model: 'template-fallback',
      repaired: false,
    };
  }

  const systemPrompt = `You are a comedy writer creating a validated skit.json (schemaVersion 1) for a ${fallbackSkit.format.aspectRatio} ${fallbackSkit.meta.dialect} (${fallbackSkit.meta.language}) YouTube Short.
Use the "${templateId}" comedy template structure. Keep each captionText within 2 short lines for HarfBuzz Tamil rendering.
Allowed characterId values: ${Array.from(validCharacterIds).join(', ')}.
Pick expressive poses (idle, walking, sitting, happy, sad, angry, thinking, shocked, pointing, running, explaining, celebrating, dance, kuthu_dance, laugh, facepalm, shrug, applause, fight_stance, punch, kick, slap, dodge, hit_recoil, fall_down, knockout, jump, sneak, sleep, bow, cry, wave, call_phone, sip_tea, type_work).
Pick vivid expressions (neutral, happy, surprised, focused, concerned, angry, sad, laughing, crying, terrified, smirk, confused, blush, sleepy, proud, evil, dizzy).
Attach matching comic vfx[] arrays automatically for comedy/fights/dances/emotions (anger_vein, sweat_drop, tears, hearts, spark, impact_star, speed_lines, dust_puff, music_notes, zzz, question_marks, stars_orbit). For example, pair slap/punch/kick with impact_star + camera.shake: true and listenerReaction: "hit_recoil".
Use 9:16 safe areas: overlay.positionY >= 220, overlay.captionY <= 1520, overlay.rightEdgeX <= 920.
Return STRICT JSON matching the exact schemaVersion 1 shape of the reference template (no markdown fences).`;

  const userPrompt = `Premise: ${params.premise.trim()}\n\nReference template JSON:\n${JSON.stringify(fallbackSkit, null, 2)}`;

  let candidate: unknown;
  let provider: LlmProviderId;
  let model: string;
  let repaired = false;

  try {
    const call = await runWithFallback({
      settings,
      task: 'storyboard',
      systemPrompt,
      userPrompt,
      jsonMode: true,
    });
    provider = call.provider;
    model = call.model;
    let check: SkitCheckReport;
    try {
      candidate = extractJsonObject(call.text);
      check = validateSkitDocument(candidate, validCharacterIds);
    } catch (err) {
      check = {
        ok: false,
        skitId: fallbackSkit.meta.id,
        estimatedDurationSec: 0,
        maxDurationSec: fallbackSkit.format.maxDurationSec,
        errors: [
          {
            level: 'error',
            code: 'JSON_PARSE',
            message: err instanceof Error ? err.message : 'Invalid JSON syntax.',
          },
        ],
        warnings: [],
        linesNeedingTts: [],
      };
    }

    if (!check.ok) {
      const errorList = check.errors.map((e) => `${e.code}: ${e.message}`).join('; ');
      const repairCall = await runWithFallback({
        settings,
        task: 'storyboard',
        systemPrompt: 'Repair the skit.json so it passes every validation rule. Return ONLY valid JSON.',
        userPrompt: `Validation errors:\n${errorList}\n\nOriginal JSON:\n${call.text}`,
        jsonMode: true,
      });
      candidate = extractJsonObject(repairCall.text);
      check = validateSkitDocument(candidate, validCharacterIds);
      provider = repairCall.provider;
      model = repairCall.model;
      repaired = true;
    }

    if (check.ok) {
      return {
        skit: candidate as SkitDocument,
        report: check,
        provider,
        model,
        repaired,
      };
    }
  } catch {
    // Fall through to validated starter template
  }

  return {
    skit: fallbackSkit,
    report: validateSkitDocument(fallbackSkit, validCharacterIds),
    provider: 'offline',
    model: 'template-fallback',
    repaired,
  };
}
