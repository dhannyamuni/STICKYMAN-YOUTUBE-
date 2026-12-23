import type {
  CaptionBackdropStyle,
  ComicVfxId,
  Project,
  Scene,
  StickmanExpression,
  VillageCharacter,
  VisualStyle,
} from '../shared/types.ts';
import { resolveSceneCharacters } from '../shared/presets.ts';
import { getVillageGroundYRatio, getVillageSetting } from '../shared/village.ts';
import {
  balanceWordsAcrossTwoLines,
  estimateWordTimings,
  sanitizeHeadlineText,
  sanitizeSpokenAndCaptionText,
  sampleWordLipSync,
  splitWordsIntoBalancedChunks,
} from '../shared/subtitles.ts';
import { getAnimatedSkeleton, type Skeleton } from './poses.ts';
import { drawProp } from './props.ts';
import { computeImpactShake, drawComicVfx, resolveAutoVfx } from './vfx.ts';
import {
  getRigGeometry,
  getVillageRig,
  serializeRigSvg,
  type MouthShape,
  type RigActionMode,
  type RigExpression,
  type VillageRigDef,
} from '../characters/index.ts';

const imageAssetCache = new Map<string, HTMLImageElement>();
let activeVillageLibrary: VillageCharacter[] = [];

export function setRendererVillageLibrary(chars: VillageCharacter[]): void {
  activeVillageLibrary = chars;
  // Preload all character reference images cleanly in the browser
  if (typeof Image === 'undefined') return;
  for (const ch of chars) {
    if (ch.referenceImageUrl && !imageAssetCache.has(ch.referenceImageUrl)) {
      const img = new Image();
      img.src = ch.referenceImageUrl;
      imageAssetCache.set(ch.referenceImageUrl, img);
    }
  }
}

function getCachedImage(url?: string): HTMLImageElement | null {
  if (!url || typeof Image === 'undefined') return null;
  let img = imageAssetCache.get(url);
  if (!img) {
    img = new Image();
    img.src = url;
    imageAssetCache.set(url, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

function loadSingleImage(url?: string, timeoutMs = 4500): Promise<void> {
  if (!url || typeof Image === 'undefined') return Promise.resolve();
  const existing = imageAssetCache.get(url);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const img = existing || new Image();
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const timer = setTimeout(done, timeoutMs);
    img.addEventListener(
      'load',
      () => {
        clearTimeout(timer);
        done();
      },
      { once: true },
    );
    img.addEventListener(
      'error',
      () => {
        clearTimeout(timer);
        done();
      },
      { once: true },
    );
    if (!existing) {
      img.src = url;
      imageAssetCache.set(url, img);
    }
    if (img.complete) {
      clearTimeout(timer);
      done();
    }
  });
}

const rigImageCache = new Map<string, HTMLImageElement>();
const MAX_RIG_CACHE_ENTRIES = 720;
const warnedMissingRigIds = new Set<string>();

function setRigCacheEntry(key: string, img: HTMLImageElement): void {
  if (rigImageCache.has(key)) {
    rigImageCache.delete(key);
  }
  rigImageCache.set(key, img);
  while (rigImageCache.size > MAX_RIG_CACHE_ENTRIES) {
    const oldest = rigImageCache.keys().next().value;
    if (!oldest) break;
    rigImageCache.delete(oldest);
  }
}

function mapMouthStateToRigMouth(state: 0 | 1 | 2, isSpeaking: boolean): MouthShape {
  if (!isSpeaking) return 'smile';
  if (state === 2) return 'talk_wide';
  if (state === 1) return 'talk_o';
  return 'closed';
}

export function mapSceneExpressionToRigExpression(expression?: StickmanExpression): RigExpression {
  switch (expression) {
    case 'happy':
    case 'focused':
    case 'surprised':
    case 'concerned':
    case 'angry':
    case 'sad':
    case 'laughing':
    case 'crying':
    case 'terrified':
    case 'smirk':
    case 'confused':
    case 'blush':
    case 'sleepy':
    case 'proud':
    case 'evil':
    case 'dizzy':
      return expression;
    default:
      return 'neutral';
  }
}

export function mapScenePoseToRigPose(pose?: Scene['pose']): RigActionMode {
  switch (pose) {
    case 'walking':
      return 'walk';
    case 'running':
      return 'run';
    case 'sitting':
      return 'sit';
    case 'pointing':
      return 'point';
    case 'celebrating':
      return 'celebrate';
    case 'happy':
      return 'happy';
    case 'explaining':
      return 'talk';
    case 'thinking':
      return 'thinking';
    case 'shocked':
      return 'shocked';
    case 'sad':
      return 'sad';
    case 'angry':
      return 'angry';
    case 'dance':
    case 'kuthu_dance':
    case 'laugh':
    case 'facepalm':
    case 'shrug':
    case 'applause':
    case 'fight_stance':
    case 'punch':
    case 'kick':
    case 'slap':
    case 'dodge':
    case 'hit_recoil':
    case 'fall_down':
    case 'knockout':
    case 'jump':
    case 'sneak':
    case 'sleep':
    case 'bow':
    case 'cry':
    case 'wave':
    case 'call_phone':
    case 'sip_tea':
    case 'type_work':
      return pose;
    case 'idle':
    default:
      return 'idle';
  }
}

const DIALOGUE_REPEAT_POSES = new Set<Scene['pose']>(['explaining', 'idle', 'happy', 'pointing']);

/**
 * Varies repeated generic dialogue poses across consecutive beats so back-to-back scenes
 * alternate between pointing, explaining, and smirk instead of looking static/identical.
 */
export function resolveVariedSpeakerAction(
  pose: Scene['pose'],
  expression: Scene['expression'],
  prevPose?: Scene['pose'],
  sceneIndex = 0,
): { pose: Scene['pose']; expression: Scene['expression'] } {
  if (!prevPose || pose !== prevPose || !DIALOGUE_REPEAT_POSES.has(pose)) {
    return { pose, expression };
  }
  const cycle: Array<{ pose: Scene['pose']; expression: Scene['expression'] }> = [
    { pose: 'pointing', expression: expression === 'neutral' ? 'focused' : expression },
    { pose: 'explaining', expression: expression === 'neutral' || expression === 'happy' ? 'smirk' : expression },
    { pose: 'explaining', expression: expression === 'neutral' ? 'happy' : expression },
  ];
  const pick = cycle[Math.abs(sceneIndex) % cycle.length];
  if (pick.pose === prevPose && pick.expression === expression) {
    return cycle[(Math.abs(sceneIndex) + 1) % cycle.length];
  }
  return pick;
}

/**
 * Resolves paired listener pose/expression/VFX for a non-speaking character on stage.
 * - hit_recoil / knockout / impact_star on speaker -> listener plays slap (or punch) during the impact window
 * - slap / punch / kick on speaker -> listener plays hit_recoil + impact_star
 * - kuthu_dance / celebrating in a comedy conflict beat -> losing character plays cry + tears
 */
export function resolvePairedListenerAction(params: {
  speakerPose: Scene['pose'];
  speakerExpression: Scene['expression'];
  speakerVfx?: ComicVfxId[];
  localTime?: number;
  isComedyConflict?: boolean;
}): { pose: RigActionMode; expression: RigExpression; vfx?: ComicVfxId[] } {
  const t = params.localTime ?? 0;
  const hasImpactVfx = Boolean(params.speakerVfx?.includes('impact_star'));
  const speakerIsReceivingHit =
    params.speakerPose === 'hit_recoil' ||
    params.speakerPose === 'knockout' ||
    params.speakerPose === 'fall_down' ||
    (hasImpactVfx &&
      params.speakerPose !== 'slap' &&
      params.speakerPose !== 'punch' &&
      params.speakerPose !== 'kick');

  if (speakerIsReceivingHit) {
    const attackPose: RigActionMode = params.speakerPose === 'knockout' ? 'punch' : 'slap';
    // Hold the attacker slap/punch pose through the primary impact window, then settle into proud/smirk
    if (t <= 1.25) {
      return {
        pose: attackPose,
        expression: 'angry',
        vfx: ['impact_star', 'speed_lines'],
      };
    }
    return {
      pose: 'fight_stance',
      expression: 'smirk',
      vfx: undefined,
    };
  }

  if (params.speakerPose === 'slap' || params.speakerPose === 'punch' || params.speakerPose === 'kick') {
    return {
      pose: 'hit_recoil',
      expression: params.speakerPose === 'slap' ? 'terrified' : 'dizzy',
      vfx: ['impact_star'],
    };
  }

  if (
    params.isComedyConflict &&
    (params.speakerPose === 'kuthu_dance' || params.speakerPose === 'celebrating')
  ) {
    return {
      pose: 'cry',
      expression: 'crying',
      vfx: ['tears'],
    };
  }

  if (params.speakerPose === 'laugh' || params.speakerExpression === 'laughing') {
    return {
      pose: params.isComedyConflict ? 'cry' : 'facepalm',
      expression: params.isComedyConflict ? 'crying' : 'confused',
      vfx: params.isComedyConflict ? ['tears'] : ['sweat_drop'],
    };
  }

  if (params.speakerExpression === 'angry' || params.speakerExpression === 'evil') {
    return {
      pose: 'shocked',
      expression: 'terrified',
      vfx: ['sweat_drop'],
    };
  }

  return {
    pose: 'idle',
    expression: 'neutral',
    vfx: undefined,
  };
}

function buildRigDataUrl(
  rig: VillageRigDef,
  timeSec: number,
  mouth: MouthShape,
  isSpeaking: boolean,
  flipX: boolean,
  pose: RigActionMode = 'action',
  expression: RigExpression = 'neutral',
  vfx?: ComicVfxId[],
): string {
  const xml = serializeRigSvg(
    rig,
    {
      timeSec,
      mode: pose,
      expression,
      mouth,
      vfx,
      isSpeaking,
      flipX,
      showShadow: true,
      showBaselineGuide: false,
    },
    `ren_${rig.id}`,
  );
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
}

function makeRigCacheKey(
  rigId: string,
  pose: RigActionMode,
  qTime: number,
  mouth: MouthShape,
  isSpeaking: boolean,
  flipX: boolean,
  expression: RigExpression,
  vfxKey = '',
): string {
  return `${rigId}|${pose}|${flipX ? 1 : 0}|${expression}|${mouth}|${isSpeaking ? 1 : 0}|${vfxKey}|${qTime.toFixed(3)}`;
}

function getRigFrameImage(
  rig: VillageRigDef,
  timeSec: number,
  mouth: MouthShape,
  isSpeaking: boolean,
  flipX: boolean,
  pose: RigActionMode = 'action',
  expression: RigExpression = 'neutral',
  vfx?: ComicVfxId[],
): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  // Deterministic 30fps timestamp matching headless FFmpeg MP4 export
  const qTime = Math.round(timeSec * 30) / 30;
  const vfxKey = vfx && vfx.length > 0 ? vfx.join(',') : '';
  const key = makeRigCacheKey(rig.id, pose, qTime, mouth, isSpeaking, flipX, expression, vfxKey);
  const existing = rigImageCache.get(key);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    // Refresh LRU order on cache hit
    setRigCacheEntry(key, existing);
    return existing;
  }
  if (!existing) {
    const img = new Image();
    img.src = buildRigDataUrl(rig, qTime, mouth, isSpeaking, flipX, pose, expression, vfx);
    setRigCacheEntry(key, img);
  }
  // Safe fallback: MUST match rig.id, pose, and flipX; prefer matching expression + mouth to prevent horizontal flicker
  const strictPrefix = `${rig.id}|${pose}|${flipX ? 1 : 0}|${expression}|${mouth}|`;
  const exprPrefix = `${rig.id}|${pose}|${flipX ? 1 : 0}|${expression}|`;
  const flipPrefix = `${rig.id}|${pose}|${flipX ? 1 : 0}|`;
  let exprMatch: HTMLImageElement | null = null;
  let flipMatch: HTMLImageElement | null = null;
  for (const [k, img] of rigImageCache.entries()) {
    if (!img.complete || img.naturalWidth <= 0) continue;
    if (k.startsWith(strictPrefix)) return img;
    if (!exprMatch && k.startsWith(exprPrefix)) exprMatch = img;
    if (!flipMatch && k.startsWith(flipPrefix)) flipMatch = img;
  }
  return exprMatch || flipMatch;
}

function loadRigFrameImage(
  rig: VillageRigDef,
  timeSec: number,
  mouth: MouthShape,
  isSpeaking: boolean,
  flipX: boolean,
  pose: RigActionMode = 'action',
  expression: RigExpression = 'neutral',
  timeoutMs = 2500,
  vfx?: ComicVfxId[],
): Promise<void> {
  if (typeof Image === 'undefined') return Promise.resolve();
  const qTime = Math.round(timeSec * 30) / 30;
  const vfxKey = vfx && vfx.length > 0 ? vfx.join(',') : '';
  const key = makeRigCacheKey(rig.id, pose, qTime, mouth, isSpeaking, flipX, expression, vfxKey);
  const existing = rigImageCache.get(key);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    setRigCacheEntry(key, existing);
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const img = existing || new Image();
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const timer = setTimeout(done, timeoutMs);
    img.addEventListener('load', () => { clearTimeout(timer); done(); }, { once: true });
    img.addEventListener('error', () => { clearTimeout(timer); done(); }, { once: true });
    if (!existing) {
      img.src = buildRigDataUrl(rig, qTime, mouth, isSpeaking, flipX, pose, expression, vfx);
      setRigCacheEntry(key, img);
    }
    if (img.complete) {
      clearTimeout(timer);
      done();
    }
  });
}

export function resolveSceneBackgroundUrl(scene: Scene): string {
  if (scene.customBackground && scene.customBackground.trim()) {
    return `/api/assets/backgrounds/${encodeURIComponent(scene.customBackground.trim())}`;
  }
  return getVillageSetting(scene.setting).backgroundUrl;
}

export async function preloadVillageSceneAssets(scene: Scene, localTime = 0): Promise<void> {
  const urls: Array<string | undefined> = [resolveSceneBackgroundUrl(scene)];
  const rigTasks: Array<Promise<void>> = [];
  if (Array.isArray(scene.castIds)) {
    const rigExpr = mapSceneExpressionToRigExpression(scene.expression);
    scene.castIds.forEach((id, i) => {
      const rig = getVillageRig(id);
      if (rig) {
        const isSpeaker = scene.speakerId === id || (!scene.speakerId && i === 0);
        const flipX = scene.castIds!.length >= 2 && i >= Math.ceil(scene.castIds!.length / 2);
        const rigPose: RigActionMode = isSpeaker ? mapScenePoseToRigPose(scene.pose) : 'idle';
        const rigVfx = isSpeaker ? resolveAutoVfx(scene.pose, scene.expression, scene.vfx) : undefined;
        const mouthsToWarm: MouthShape[] = isSpeaker
          ? ['closed', 'smile', 'talk_o', 'talk_wide']
          : ['smile'];
        for (const m of mouthsToWarm) {
          rigTasks.push(
            loadRigFrameImage(
              rig,
              localTime,
              m,
              isSpeaker && m !== 'smile',
              flipX,
              rigPose,
              isSpeaker ? rigExpr : 'neutral',
              2500,
              rigVfx,
            ),
          );
        }
      } else {
        const ch = activeVillageLibrary.find((c) => c.id === id);
        if (ch?.referenceImageUrl) {
          urls.push(ch.referenceImageUrl);
        } else if (!warnedMissingRigIds.has(id)) {
          warnedMissingRigIds.add(id);
          console.warn(`[renderer] Missing Village Rig and reference image for character id "${id}".`);
        }
      }
    });
  }
  await Promise.all([...urls.map((u) => loadSingleImage(u)), ...rigTasks]);
}

/** Ensure exact background & Village Rig SVG frames at `timeSec` are decoded before capturing an export frame. */
export async function ensureSceneAssetsReady(project: Project, timeSec: number): Promise<void> {
  if (project.renderMode !== 'ai-video') return;
  const found = findSceneAtTime(project.scenes, timeSec);
  if (!found) return;
  const { scene, localTime } = found;
  const bgUrl = resolveSceneBackgroundUrl(scene);
  const tasks: Array<Promise<void>> = [loadSingleImage(bgUrl)];
  const sceneCastIds = Array.isArray(scene.castIds) ? scene.castIds : [];
  if (sceneCastIds.length > 0) {
    const mouthInfo = getMouthState(scene, localTime);
    const rigExpr = mapSceneExpressionToRigExpression(scene.expression);
    sceneCastIds.forEach((id, i) => {
      const rig = getVillageRig(id);
      if (rig) {
        const isSpeaker = scene.speakerId === id || (!scene.speakerId && i === 0);
        const flipX = sceneCastIds.length >= 2 && i >= Math.ceil(sceneCastIds.length / 2);
        const rigPose: RigActionMode = isSpeaker ? mapScenePoseToRigPose(scene.pose) : 'idle';
        const rigVfx = isSpeaker ? resolveAutoVfx(scene.pose, scene.expression, scene.vfx) : undefined;
        const rigMouth = mapMouthStateToRigMouth(mouthInfo.state, isSpeaker && mouthInfo.isSpeaking);
        tasks.push(
          loadRigFrameImage(
            rig,
            localTime,
            rigMouth,
            isSpeaker && mouthInfo.isSpeaking,
            flipX,
            rigPose,
            isSpeaker ? rigExpr : 'neutral',
            2500,
            rigVfx,
          ),
        );
      } else {
        const ch = activeVillageLibrary.find((c) => c.id === id);
        if (ch?.referenceImageUrl) tasks.push(loadSingleImage(ch.referenceImageUrl));
      }
    });
  }
  await Promise.all(tasks);
}

interface StylePalette {
  bg: string;
  stroke: string;
  strokeSecondary: string;
  accent: string;
  captionBg: string;
  captionText: string;
  captionActiveBg: string;
  captionActiveText: string;
  fillSoft: string;
  headlineColor: string;
  groundColor: string;
  fontBody: string;
  fontDisplay: string;
}

const PALETTES: Record<VisualStyle, StylePalette> = {
  whiteboard: {
    bg: '#F7F4EC',
    stroke: '#161619',
    strokeSecondary: '#4A4952',
    accent: '#D97706',
    captionBg: 'rgba(22, 22, 25, 0.9)',
    captionText: '#F7F4EC',
    captionActiveBg: '#E5A00D',
    captionActiveText: '#141416',
    fillSoft: 'rgba(229, 160, 13, 0.16)',
    headlineColor: '#161619',
    groundColor: '#2B2B31',
    fontBody: '"DM Sans", "Noto Sans Tamil", system-ui, sans-serif',
    fontDisplay: '"Manrope", "Noto Sans Tamil", system-ui, sans-serif',
  },
  'stickman-bw': {
    bg: '#07080A',
    stroke: '#F5F7FA',
    strokeSecondary: '#949DA9',
    accent: '#E5A00D',
    captionBg: 'rgba(15, 23, 42, 0.72)',
    captionText: '#FFFFFF',
    captionActiveBg: '#E5A00D',
    captionActiveText: '#0D0E11',
    fillSoft: 'rgba(245, 247, 250, 0.10)',
    headlineColor: '#FFFFFF',
    groundColor: 'rgba(245, 247, 250, 0.25)',
    fontBody: '"DM Sans", "Noto Sans Tamil", system-ui, sans-serif',
    fontDisplay: '"Manrope", "Noto Sans Tamil", system-ui, sans-serif',
  },
  'retro-crt': {
    bg: '#060F0D',
    stroke: '#A7F3C2',
    strokeSecondary: '#4A966A',
    accent: '#F5B841',
    captionBg: 'rgba(4, 14, 11, 0.88)',
    captionText: '#B7F7CE',
    captionActiveBg: '#F5B841',
    captionActiveText: '#060F0D',
    fillSoft: 'rgba(167, 243, 194, 0.12)',
    headlineColor: '#D6FCE4',
    groundColor: 'rgba(167, 243, 194, 0.28)',
    fontBody: '"JetBrains Mono", "Noto Sans Tamil", monospace',
    fontDisplay: '"JetBrains Mono", "Noto Sans Tamil", monospace',
  },
};

let cachedPaperCanvas: HTMLCanvasElement | null = null;
function getPaperPattern(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (cachedPaperCanvas) return cachedPaperCanvas;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const pctx = c.getContext('2d');
  if (!pctx) return null;
  pctx.fillStyle = '#F7F4EC';
  pctx.fillRect(0, 0, 256, 256);
  // Subtle organic paper grain
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 2400; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const alpha = rand() * 0.035;
    pctx.fillStyle = rand() > 0.5 ? `rgba(120, 108, 86, ${alpha})` : `rgba(255, 255, 255, ${alpha * 1.4})`;
    pctx.fillRect(x, y, 1.5, 1.5);
  }
  cachedPaperCanvas = c;
  return c;
}

export interface SceneAtTime {
  scene: Scene;
  prevScene: Scene;
  index: number;
  localTime: number;
  globalTime: number;
}

export function findSceneAtTime(scenes: Scene[], timeSec: number): SceneAtTime | null {
  if (scenes.length === 0) return null;
  const safeTime = Math.max(0, timeSec);
  let cursor = 0;
  for (let i = 0; i < scenes.length; i++) {
    const s = scenes[i];
    const dur = Math.max(0.5, s.durationSec);
    if (safeTime < cursor + dur || i === scenes.length - 1) {
      return {
        scene: s,
        prevScene: i > 0 ? scenes[i - 1] : s,
        index: i,
        localTime: Math.max(0, Math.min(dur, safeTime - cursor)),
        globalTime: safeTime,
      };
    }
    cursor += dur;
  }
  return null;
}

/** Determine 3-state mouth sync using the shared lip-sync helper: 0 = closed, 1 = half, 2 = open */
function getMouthState(
  scene: Scene,
  localTime: number,
): { state: 0 | 1 | 2; isSpeaking: boolean } {
  const timings =
    scene.wordTimings && scene.wordTimings.length > 0
      ? scene.wordTimings
      : estimateWordTimings(scene.narration, scene.durationSec);

  const active = timings.find((w) => localTime >= w.startSec && localTime <= w.endSec);
  if (!active) return { state: 0, isSpeaking: false };

  const progress = (localTime - active.startSec) / Math.max(0.08, active.endSec - active.startSec);
  const { state } = sampleWordLipSync(active.word, progress, localTime, 'default');
  return { state, isSpeaking: true };
}

function drawFace(
  ctx: CanvasRenderingContext2D,
  headX: number,
  headY: number,
  headR: number,
  headTilt: number,
  expression: StickmanExpression,
  mouthState: 0 | 1 | 2,
  globalTime: number,
  strokeColor: string,
  lineWidth: number,
): void {
  ctx.save();
  ctx.translate(headX, headY);
  // Subtle emotional head tilt layered cleanly onto pose headTilt
  const exprTilt =
    expression === 'confused'
      ? 0.14
      : expression === 'smirk' || expression === 'proud'
        ? -0.06
        : expression === 'sad' || expression === 'crying'
          ? 0.1
          : expression === 'sleepy'
            ? 0.18
            : expression === 'dizzy'
              ? Math.sin(globalTime * 7) * 0.12
              : 0;
  ctx.rotate(headTilt + exprTilt);
  ctx.strokeStyle = strokeColor;
  ctx.fillStyle = strokeColor;
  ctx.lineWidth = Math.max(1.5, lineWidth * 0.58);
  ctx.lineCap = 'round';

  // Blink every ~3.4s for 140ms
  const blinkCycle = globalTime % 3.4;
  const isBlinking =
    expression !== 'dizzy' &&
    expression !== 'terrified' &&
    blinkCycle > 3.22 &&
    blinkCycle < 3.36;

  const eyeY = -headR * 0.14;
  const eyeOffsetX = headR * 0.3;

  // Blush rosy cheeks for blush & laughing
  if (expression === 'blush' || expression === 'laughing') {
    ctx.save();
    ctx.fillStyle = expression === 'blush' ? 'rgba(244, 63, 94, 0.45)' : 'rgba(251, 113, 133, 0.28)';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * headR * 0.46, headR * 0.12, headR * 0.16, headR * 0.09, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Eyes
  for (const side of [-1, 1]) {
    const ex = side * eyeOffsetX;
    if (expression === 'dizzy') {
      // Spiral / X comic eyes
      const r = headR * 0.12;
      ctx.beginPath();
      ctx.moveTo(ex - r, eyeY - r);
      ctx.lineTo(ex + r, eyeY + r);
      ctx.moveTo(ex + r, eyeY - r);
      ctx.lineTo(ex - r, eyeY + r);
      ctx.stroke();
    } else if (expression === 'sleepy' || isBlinking) {
      ctx.beginPath();
      ctx.moveTo(ex - headR * 0.12, eyeY);
      ctx.quadraticCurveTo(ex, eyeY + (expression === 'sleepy' ? headR * 0.1 : 0), ex + headR * 0.12, eyeY);
      ctx.stroke();
    } else if (expression === 'laughing') {
      // Crescent happy squinted eyes
      ctx.beginPath();
      ctx.moveTo(ex - headR * 0.12, eyeY + headR * 0.04);
      ctx.quadraticCurveTo(ex, eyeY - headR * 0.14, ex + headR * 0.12, eyeY + headR * 0.04);
      ctx.stroke();
    } else if (expression === 'surprised' || expression === 'terrified') {
      ctx.beginPath();
      ctx.arc(ex, eyeY, headR * 0.13, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(ex, eyeY, headR * (expression === 'terrified' ? 0.038 : 0.055), 0, Math.PI * 2);
      ctx.fill();
    } else if (expression === 'crying') {
      ctx.beginPath();
      ctx.arc(ex, eyeY, headR * 0.095, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.fillStyle = '#E0F2FE';
      ctx.beginPath();
      ctx.arc(ex - headR * 0.03, eyeY - headR * 0.03, headR * 0.038, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.ellipse(ex + side * headR * 0.04, eyeY + headR * 0.17, headR * 0.045, headR * 0.08, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (expression === 'angry' || expression === 'evil') {
      // Narrowed fierce eye
      ctx.save();
      ctx.fillStyle = expression === 'evil' ? '#DC2626' : strokeColor;
      ctx.beginPath();
      ctx.moveTo(ex - side * headR * 0.12, eyeY - headR * 0.05);
      ctx.lineTo(ex + side * headR * 0.12, eyeY + headR * 0.04);
      ctx.lineTo(ex - side * headR * 0.04, eyeY + headR * 0.09);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(ex, eyeY, headR * 0.085, 0, Math.PI * 2);
      ctx.fill();
    }

    // Eyebrows
    ctx.beginPath();
    if (expression === 'focused') {
      ctx.moveTo(ex - side * headR * 0.14, eyeY - headR * 0.25);
      ctx.lineTo(ex + side * headR * 0.14, eyeY - headR * 0.17);
    } else if (expression === 'angry' || expression === 'evil') {
      ctx.moveTo(ex - side * headR * 0.16, eyeY - headR * 0.31);
      ctx.lineTo(ex + side * headR * 0.14, eyeY - headR * 0.12);
    } else if (expression === 'surprised' || expression === 'terrified') {
      ctx.moveTo(ex - headR * 0.14, eyeY - headR * 0.34);
      ctx.quadraticCurveTo(ex, eyeY - headR * 0.46, ex + headR * 0.14, eyeY - headR * 0.34);
    } else if (expression === 'concerned' || expression === 'sad' || expression === 'crying') {
      ctx.moveTo(ex - side * headR * 0.14, eyeY - headR * 0.18);
      ctx.lineTo(ex + side * headR * 0.14, eyeY - headR * 0.32);
    } else if (expression === 'happy' || expression === 'laughing' || expression === 'blush' || expression === 'proud') {
      ctx.moveTo(ex - headR * 0.13, eyeY - headR * 0.26);
      ctx.quadraticCurveTo(ex, eyeY - headR * 0.36, ex + headR * 0.13, eyeY - headR * 0.26);
    } else if (expression === 'confused') {
      if (side === -1) {
        ctx.moveTo(ex - headR * 0.13, eyeY - headR * 0.18);
        ctx.lineTo(ex + headR * 0.13, eyeY - headR * 0.24);
      } else {
        ctx.moveTo(ex - headR * 0.13, eyeY - headR * 0.34);
        ctx.quadraticCurveTo(ex, eyeY - headR * 0.44, ex + headR * 0.13, eyeY - headR * 0.28);
      }
    } else if (expression === 'smirk') {
      if (side === 1) {
        ctx.moveTo(ex - headR * 0.13, eyeY - headR * 0.31);
        ctx.lineTo(ex + headR * 0.13, eyeY - headR * 0.22);
      } else {
        ctx.moveTo(ex - headR * 0.13, eyeY - headR * 0.21);
        ctx.lineTo(ex + headR * 0.13, eyeY - headR * 0.21);
      }
    } else if (expression === 'sleepy') {
      ctx.moveTo(ex - headR * 0.12, eyeY - headR * 0.18);
      ctx.lineTo(ex + headR * 0.12, eyeY - headR * 0.18);
    }
    ctx.stroke();
  }

  // 3-state mouth sync (closed / half / open) with rich emotion overrides when idle
  const my = headR * 0.34;
  if (mouthState === 0) {
    ctx.beginPath();
    if (expression === 'happy' || expression === 'proud' || expression === 'blush') {
      ctx.arc(0, my - headR * 0.08, headR * 0.24, Math.PI * 0.18, Math.PI * 0.82);
    } else if (expression === 'laughing') {
      ctx.arc(0, my - headR * 0.08, headR * 0.26, 0, Math.PI);
      ctx.closePath();
    } else if (expression === 'evil') {
      ctx.moveTo(-headR * 0.25, my - headR * 0.04);
      ctx.quadraticCurveTo(0, my + headR * 0.22, headR * 0.25, my - headR * 0.08);
    } else if (expression === 'smirk') {
      ctx.moveTo(-headR * 0.16, my + headR * 0.02);
      ctx.quadraticCurveTo(headR * 0.08, my + headR * 0.08, headR * 0.22, my - headR * 0.08);
    } else if (expression === 'concerned' || expression === 'sad' || expression === 'angry' || expression === 'crying') {
      ctx.arc(0, my + headR * 0.2, headR * 0.22, Math.PI * 1.18, Math.PI * 1.82);
    } else if (expression === 'surprised' || expression === 'terrified') {
      ctx.arc(0, my, headR * (expression === 'terrified' ? 0.13 : 0.1), 0, Math.PI * 2);
    } else if (expression === 'dizzy' || expression === 'confused') {
      ctx.moveTo(-headR * 0.2, my);
      ctx.quadraticCurveTo(-headR * 0.1, my - headR * 0.08, 0, my);
      ctx.quadraticCurveTo(headR * 0.1, my + headR * 0.08, headR * 0.2, my);
    } else {
      ctx.moveTo(-headR * 0.2, my);
      ctx.lineTo(headR * 0.2, my);
    }
    ctx.stroke();
  } else if (mouthState === 1) {
    ctx.beginPath();
    ctx.ellipse(0, my, headR * 0.18, headR * 0.09, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.ellipse(0, my + headR * 0.02, headR * 0.22, headR * 0.16, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

function drawStickman(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  skel: Skeleton,
  drawProgress: number,
  expression: StickmanExpression,
  mouthState: 0 | 1 | 2,
  globalTime: number,
  colors: StylePalette,
  lineWidth: number,
  isWhiteboard: boolean,
  strokeOverride?: string,
): { x: number; y: number } | null {
  const px = (v: { x: number; y: number }) => ({ x: x + v.x * scale, y: y + v.y * scale });
  const hip = px(skel.hip);
  const sh = px(skel.shoulder);
  const head = px(skel.head);
  const eL = px(skel.elbowL);
  const hL = px(skel.handL);
  const eR = px(skel.elbowR);
  const hR = px(skel.handR);
  const kL = px(skel.kneeL);
  const fL = px(skel.footL);
  const kR = px(skel.kneeR);
  const fR = px(skel.footR);
  const headR = scale * 0.155;

  const segments: Array<[{ x: number; y: number }, { x: number; y: number }]> = [
    [sh, hip],
    [sh, eL],
    [eL, hL],
    [sh, eR],
    [eR, hR],
    [hip, kL],
    [kL, fL],
    [hip, kR],
    [kR, fR],
  ];

  const activeStroke = strokeOverride || colors.stroke;
  ctx.save();
  ctx.strokeStyle = activeStroke;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const prog = Math.max(0, Math.min(1, drawProgress));
  let nib: { x: number; y: number } | null = null;

  // Head drawn first (0..0.28)
  const headProg = Math.min(1, prog / 0.28);
  if (headProg > 0) {
    ctx.beginPath();
    ctx.arc(head.x, head.y, headR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * headProg);
    if (isWhiteboard && headProg > 0.96) {
      ctx.fillStyle = '#F7F4EC';
      ctx.fill();
    }
    ctx.stroke();
    if (isWhiteboard && headProg < 1) {
      const ang = -Math.PI / 2 + Math.PI * 2 * headProg;
      nib = { x: head.x + Math.cos(ang) * headR, y: head.y + Math.sin(ang) * headR };
    }
  }

  // Body & limbs (0.28..0.95)
  const bodyProg = Math.max(0, Math.min(1, (prog - 0.25) / 0.68));
  if (bodyProg > 0) {
    const segTotal = segments.length;
    for (let i = 0; i < segTotal; i++) {
      const startFrac = i / segTotal;
      const endFrac = (i + 1) / segTotal;
      const segP = Math.max(0, Math.min(1, (bodyProg - startFrac) / (endFrac - startFrac)));
      if (segP <= 0) continue;
      const [p1, p2] = segments[i];
      const tx = p1.x + (p2.x - p1.x) * segP;
      const ty = p1.y + (p2.y - p1.y) * segP;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      if (isWhiteboard && segP < 1) {
        nib = { x: tx, y: ty };
      }
    }
  }

  // Subtle hand-drawn emphasis circle joints in Classic/CRT omitted for clean linework
  if (prog > 0.85) {
    drawFace(
      ctx,
      head.x,
      head.y,
      headR,
      skel.headTilt,
      expression,
      mouthState,
      globalTime,
      activeStroke,
      lineWidth,
    );
  }

  ctx.restore();
  return nib;
}

function drawWhiteboardPen(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.62);
  const w = scale * 0.045;
  const len = scale * 0.42;
  // Marker tip
  ctx.fillStyle = '#18181B';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-w * 0.5, -w * 1.4);
  ctx.lineTo(w * 0.5, -w * 1.4);
  ctx.closePath();
  ctx.fill();
  // Barrel
  ctx.fillStyle = '#27272A';
  ctx.fillRect(-w * 0.72, -len, w * 1.44, len - w * 1.4);
  // Amber cap
  ctx.fillStyle = '#E5A00D';
  ctx.fillRect(-w * 0.72, -len - w * 1.1, w * 1.44, w * 1.1);
  // Subtle cast shadow
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  ctx.restore();
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = Number.parseInt(full, 16);
  if (!Number.isFinite(num)) return `rgba(14, 16, 19, ${alpha})`;
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

function getContrastText(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#0D0E11';
  const num = Number.parseInt(clean, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.58 ? '#0E1013' : '#FFFFFF';
}

function wrapWordsToLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else if (lines.length + 1 < maxLines) {
      lines.push(current);
      current = words[i];
    } else {
      current = candidate;
    }
  }
  lines.push(current);
  return lines;
}

function drawStyledHeadline(
  ctx: CanvasRenderingContext2D,
  text: string,
  width: number,
  height: number,
  titleY: number,
  titleSize: number,
  backdropStyle: CaptionBackdropStyle,
  fontFamily: string,
  textColor: string,
  accentColor: string,
  alpha = 1,
  showAccentUnderline = false,
  bgOpacity = 0.72,
): void {
  const trimmed = sanitizeHeadlineText(text, 64);
  if (!trimmed) return;
  const maxTextW = width * 0.82;
  const lineHeight = titleSize * 1.24;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.font = `700 ${titleSize}px ${fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const lines = wrapWordsToLines(ctx, trimmed, maxTextW, 2);
  const measuredW = Math.max(...lines.map((l) => ctx.measureText(l).width));
  const blockH = lines.length * lineHeight;
  const padX = Math.round(titleSize * 0.65);
  const padY = Math.round(titleSize * 0.28);
  const pillW = Math.min(width * 0.9, measuredW + padX * 2);
  const pillH = blockH + padY * 2;
  const pillX = (width - pillW) / 2;
  const pillY = Math.max(height * 0.025, titleY - pillH / 2);
  const centerY = pillY + pillH / 2;

  if (backdropStyle === 'gradient-scrim') {
    const scrimH = Math.min(height * 0.3, pillY + pillH + titleSize * 1.1);
    const scrim = ctx.createLinearGradient(0, 0, 0, scrimH);
    scrim.addColorStop(0, `rgba(15, 23, 42, ${Math.max(0.68, bgOpacity)})`);
    scrim.addColorStop(0.65, `rgba(15, 23, 42, ${Math.max(0.32, bgOpacity * 0.45)})`);
    scrim.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, width, scrimH);
  } else if (backdropStyle === 'dark-pill') {
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.36)';
    ctx.shadowBlur = Math.max(12, Math.round(titleSize * 0.45));
    ctx.shadowOffsetY = Math.max(3, Math.round(titleSize * 0.1));
    ctx.fillStyle = `rgba(15, 23, 42, ${Math.max(0.55, Math.min(0.92, bgOpacity))})`;
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, Math.round(titleSize * 0.42));
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = Math.max(1, titleSize * 0.03);
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, Math.round(titleSize * 0.42));
    ctx.stroke();
  }

  for (let i = 0; i < lines.length; i++) {
    const ly = centerY - ((lines.length - 1) * lineHeight) / 2 + i * lineHeight;
    if (backdropStyle === 'ink-outline') {
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#1c1c1c';
      ctx.lineWidth = Math.max(5, titleSize * 0.16);
      ctx.strokeText(lines[i], width / 2, ly, maxTextW);
    } else if (backdropStyle === 'gradient-scrim') {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.52)';
      ctx.shadowBlur = Math.max(6, Math.round(titleSize * 0.22));
      ctx.shadowOffsetY = 2;
    }
    ctx.fillStyle = textColor;
    ctx.fillText(lines[i], width / 2, ly, maxTextW);
  }

  if (showAccentUnderline) {
    ctx.shadowBlur = 0;
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = Math.max(2.5, titleSize * 0.075);
    ctx.lineCap = 'round';
    const ulW = Math.min(pillW * 0.55, measuredW * 0.72) * alpha;
    const ulY = pillY + pillH - (backdropStyle === 'dark-pill' ? padY * 0.35 : 0);
    ctx.beginPath();
    ctx.moveTo(width / 2 - ulW / 2, ulY);
    ctx.lineTo(width / 2 + ulW / 2, ulY);
    ctx.stroke();
  }

  ctx.restore();
}

function drawCaptions(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  localTime: number,
  width: number,
  height: number,
  captionStyle: Project['captionStyle'],
  captionConfig: Project['captionConfig'],
  palette: StylePalette,
  isVertical: boolean,
): void {
  const cleanNarration = sanitizeSpokenAndCaptionText(scene.narration);
  const rawTimings =
    scene.wordTimings && scene.wordTimings.length > 0
      ? scene.wordTimings
      : estimateWordTimings(cleanNarration, scene.durationSec);
  const timings = rawTimings
    .map((t) => ({ ...t, word: t.word.replace(/[*`~_]+/g, '').trim() }))
    .filter((t) => t.word.length > 0 && !/^(?:title|topic|language|style|characters|beat|scene|act|cam|camera|prop|sfx|vfx|flipx):$/i.test(t.word));
  if (timings.length === 0) return;

  const wordsPerChunk = isVertical ? 5 : 7;
  let activeWordIdx = timings.findIndex((w) => localTime >= w.startSec && localTime <= w.endSec);
  if (activeWordIdx === -1) {
    // Only linger briefly right after the last word; clear caption after speech finishes
    const lastEnd = timings[timings.length - 1]?.endSec ?? 0;
    if (localTime > lastEnd + 0.65) return;
    for (let i = timings.length - 1; i >= 0; i--) {
      if (localTime >= timings[i].startSec) {
        activeWordIdx = i;
        break;
      }
    }
    if (activeWordIdx === -1) activeWordIdx = 0;
  }

  const balancedChunks = splitWordsIntoBalancedChunks(timings, wordsPerChunk);
  let chunkStart = 0;
  let chunk = balancedChunks[0] || [];
  for (const candidate of balancedChunks) {
    if (activeWordIdx < chunkStart + candidate.length) {
      chunk = candidate;
      break;
    }
    chunkStart += candidate.length;
  }
  if (chunk.length === 0) return;

  const backdropStyle: CaptionBackdropStyle = captionConfig?.backdropStyle || 'dark-pill';
  const sizeScale = Math.max(0.75, Math.min(1.4, captionConfig?.sizeScale ?? 1));
  const position = captionConfig?.position || 'bottom';
  const bgOpacity = Math.max(0, Math.min(1, captionConfig?.bgOpacity ?? 0.72));
  const highlightHex = captionConfig?.highlightColor || palette.captionActiveBg;
  const textColor = captionConfig?.textColor || '#FFFFFF';
  const activeTextColor = captionConfig?.highlightColor
    ? getContrastText(highlightHex)
    : palette.captionActiveText;

  const baseFontSize = isVertical ? width * 0.044 : height * 0.042;
  const fontSize = Math.round(baseFontSize * sizeScale);
  const maxInnerW = width * (isVertical ? 0.82 : 0.80);

  ctx.save();
  ctx.font = `700 ${fontSize}px ${palette.fontBody}`;
  ctx.textBaseline = 'middle';

  const gap = fontSize * 0.34;
  const padX = Math.round(fontSize * 0.62);
  const padY = Math.round(fontSize * 0.36);
  const lineHeight = fontSize * 1.38;

  // Balance words evenly across 1 or 2 lines so Tamil & English captions avoid orphan trailing words
  const measuredWords = chunk.map((item, i) => ({
    word: item.word,
    idx: chunkStart + i,
    width: ctx.measureText(item.word).width,
  }));
  const lines = balanceWordsAcrossTwoLines(measuredWords, gap, maxInnerW);

  const lineWidths = lines.map((ln) =>
    ln.reduce((sum, item) => sum + item.width, 0) + gap * Math.max(0, ln.length - 1),
  );
  const maxLineW = Math.max(...lineWidths);
  const boxW = Math.min(width * 0.92, maxLineW + padX * 2);
  const boxH = lines.length * lineHeight + padY * 2 - fontSize * 0.16;
  const boxX = (width - boxW) / 2;
  // Safe top/bottom margins: keep clear of hats/heads and bottom mobile UI chrome in 9:16
  const boxY =
    position === 'top'
      ? height * (isVertical ? 0.045 : 0.04)
      : position === 'center'
        ? height * 0.5 - boxH / 2
        : isVertical
          ? Math.min(height * 0.84, height - boxH - height * 0.085)
          : Math.min(height * 0.84, height - boxH - height * 0.045);

  if (backdropStyle === 'gradient-scrim') {
    const scrimTop = position === 'top' ? 0 : Math.max(0, boxY - height * 0.12);
    const scrimBottom = position === 'top' ? Math.min(height, boxY + boxH + height * 0.10) : height;
    const scrim = ctx.createLinearGradient(
      0,
      position === 'top' ? scrimTop : scrimBottom,
      0,
      position === 'top' ? scrimBottom : scrimTop,
    );
    scrim.addColorStop(0, `rgba(15, 23, 42, ${Math.max(0.76, bgOpacity)})`);
    scrim.addColorStop(0.55, `rgba(15, 23, 42, ${Math.max(0.42, bgOpacity * 0.52)})`);
    scrim.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, scrimTop, width, scrimBottom - scrimTop);
  } else if (backdropStyle === 'dark-pill' && bgOpacity > 0.01) {
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.38)';
    ctx.shadowBlur = Math.max(12, Math.round(fontSize * 0.5));
    ctx.shadowOffsetY = Math.max(3, Math.round(fontSize * 0.12));
    ctx.fillStyle = `rgba(15, 23, 42, ${Math.max(0.60, Math.min(0.95, bgOpacity))})`;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, Math.round(fontSize * 0.38));
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = Math.max(1, fontSize * 0.03);
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, Math.round(fontSize * 0.38));
    ctx.stroke();
  }

  for (let li = 0; li < lines.length; li++) {
    const ln = lines[li];
    const lw = lineWidths[li];
    const scaleX = lw > boxW - padX * 2 ? (boxW - padX * 2) / lw : 1;
    let cursorX = boxX + (boxW - lw * scaleX) / 2;
    const textY = boxY + padY + fontSize * 0.58 + li * lineHeight;

    for (let i = 0; i < ln.length; i++) {
      const item = ln[i];
      const isCurrent = item.idx === activeWordIdx;
      const wWidth = item.width * scaleX;

      if (captionStyle === 'word-highlight' && isCurrent) {
        ctx.fillStyle = highlightHex;
        ctx.beginPath();
        ctx.roundRect(
          cursorX - fontSize * 0.16,
          textY - fontSize * 0.62,
          wWidth + fontSize * 0.32,
          fontSize * 1.24,
          fontSize * 0.2,
        );
        ctx.fill();
        ctx.fillStyle = activeTextColor;
        ctx.fillText(item.word, cursorX, textY, wWidth);
      } else {
        if (backdropStyle === 'ink-outline') {
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';
          ctx.strokeStyle = '#1c1c1c';
          ctx.lineWidth = Math.max(4, fontSize * 0.18);
          ctx.strokeText(item.word, cursorX, textY, wWidth);
        } else if (backdropStyle === 'gradient-scrim') {
          ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
          ctx.shadowBlur = Math.max(5, Math.round(fontSize * 0.18));
          ctx.shadowOffsetY = 2;
        }
        ctx.fillStyle = textColor;
        ctx.fillText(item.word, cursorX, textY, wWidth);
        ctx.shadowBlur = 0;
      }

      cursorX += wWidth + gap * scaleX;
    }
  }

  ctx.restore();
}

/**
 * Renders ONLY the headline + synced captions onto a transparent canvas layer
 * using browser HarfBuzz text shaping (with Noto Sans Tamil fallback).
 * Used to produce crisp PNG overlays composited by FFmpeg so stock FFmpeg 4.4
 * never misshapes Tamil conjuncts or vowel signs.
 */
export function renderSceneOverlayLayer(
  ctx: CanvasRenderingContext2D,
  project: Project,
  scene: Scene,
  localTime: number,
  width: number,
  height: number,
): void {
  ctx.clearRect(0, 0, width, height);
  const palette = PALETTES[project.style];
  const isVertical = height > width;
  const minDim = Math.min(width, height);
  const backdropStyle: CaptionBackdropStyle = project.captionConfig?.backdropStyle || 'dark-pill';
  const bgOpacity = project.captionConfig?.bgOpacity ?? 0.72;

  if (scene.headlineOverlay.trim()) {
    const titleSize = Math.round(isVertical ? width * 0.056 : minDim * 0.05);
    const captionAtTop = project.captionsEnabled && project.captionConfig?.position === 'top';
    const titleY = captionAtTop
      ? isVertical ? height * 0.18 : height * 0.19
      : isVertical ? height * 0.075 : height * 0.085;
    drawStyledHeadline(
      ctx,
      scene.headlineOverlay,
      width,
      height,
      titleY,
      titleSize,
      backdropStyle,
      palette.fontDisplay,
      '#FFFFFF',
      palette.accent,
      1,
      false,
      bgOpacity,
    );
  }

  if (project.captionsEnabled) {
    drawCaptions(
      ctx,
      scene,
      localTime,
      width,
      height,
      project.captionStyle,
      project.captionConfig,
      palette,
      isVertical,
    );
  }
}

let cachedBufA: HTMLCanvasElement | null = null;
let cachedBufB: HTMLCanvasElement | null = null;

function getTransitionBuffers(width: number, height: number): [HTMLCanvasElement, HTMLCanvasElement] | null {
  if (typeof document === 'undefined') return null;
  if (!cachedBufA) cachedBufA = document.createElement('canvas');
  if (!cachedBufB) cachedBufB = document.createElement('canvas');
  if (cachedBufA.width !== width || cachedBufA.height !== height) {
    cachedBufA.width = width;
    cachedBufA.height = height;
  }
  if (cachedBufB.width !== width || cachedBufB.height !== height) {
    cachedBufB.width = width;
    cachedBufB.height = height;
  }
  return [cachedBufA, cachedBufB];
}

function drawAmbientMotes(
  ctx: CanvasRenderingContext2D,
  style: VisualStyle,
  globalTime: number,
  width: number,
  height: number,
): void {
  const count = style === 'whiteboard' ? 10 : 14;
  ctx.save();
  for (let i = 0; i < count; i++) {
    const seed = (i + 1) * 73.13;
    const x = (((Math.sin(seed * 1.7) * 0.5 + 0.5) * width + globalTime * (6 + (i % 4) * 3)) % width);
    const y = (((Math.cos(seed * 2.3) * 0.5 + 0.5) * height + Math.sin(globalTime * 0.9 + seed) * 14) + height) % height;
    const radius = Math.max(1.2, (Math.min(width, height) / 720) * (1.4 + (i % 3) * 0.7));
    const alpha = (style === 'whiteboard' ? 0.05 : 0.09) + Math.sin(globalTime * 1.6 + seed) * 0.025;
    ctx.fillStyle =
      style === 'whiteboard'
        ? `rgba(110, 96, 74, ${alpha})`
        : style === 'retro-crt'
          ? `rgba(167, 243, 194, ${alpha * 1.15})`
          : `rgba(245, 247, 250, ${alpha})`;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export interface RenderFrameOptions {
  isExport?: boolean;
  showDebugLabels?: boolean;
}

/**
 * Locks left-to-right stage marks for recurring characters across cuts so
 * speaker changes never swap character sides mid-scene.
 */
export function resolveCanonicalCastMarks(
  projectCastOrder: readonly string[] | undefined,
  allScenes: readonly Scene[],
  sceneCastIds: readonly string[],
): string[] {
  const uniqueSceneIds = Array.from(new Set(sceneCastIds));
  if (uniqueSceneIds.length <= 1) return uniqueSceneIds;

  const orderIndex = new Map<string, number>();
  const register = (id: string) => {
    if (id && !orderIndex.has(id)) {
      orderIndex.set(id, orderIndex.size);
    }
  };

  if (projectCastOrder) {
    for (const id of projectCastOrder) register(id);
  }
  for (const sc of allScenes) {
    if (sc.castIds) {
      for (const id of sc.castIds) register(id);
    }
  }
  for (const id of uniqueSceneIds) register(id);

  return uniqueSceneIds.sort((a, b) => (orderIndex.get(a) ?? 999) - (orderIndex.get(b) ?? 999));
}

function drawSceneCanvas(
  ctx: CanvasRenderingContext2D,
  project: Project,
  scene: Scene,
  prevScene: Scene,
  localTime: number,
  globalTime: number,
  width: number,
  height: number,
  totalDuration: number,
  opts?: RenderFrameOptions,
): void {
  const palette = PALETTES[project.style];
  const isVertical = height > width;
  const minDim = Math.min(width, height);
  const dur = Math.max(0.5, scene.durationSec);
  const norm = localTime / dur;

  if (project.renderMode === 'ai-video') {
    ctx.save();
    // 2.5D Ken Burns move driven by villageCamera, falling back to scene.camera (and layering shake)
    let kbScale = 1.02 + norm * 0.06;
    let kbPanX = 0;
    let kbPanY = 0;
    if (scene.villageCamera) {
      kbScale =
        scene.villageCamera === 'closeup_prop'
          ? 1.08 + norm * 0.08
          : scene.villageCamera === 'sunset_pan'
            ? 1.06 + norm * 0.04
            : scene.villageCamera === 'wide_establishing'
              ? 1.0 + norm * 0.04
              : 1.02 + norm * 0.06;
      kbPanX =
        scene.villageCamera === 'sunset_pan'
          ? (0.5 - norm) * width * 0.055
          : scene.villageCamera === 'medium_tracking'
            ? (norm - 0.5) * width * 0.035
            : (norm - 0.5) * width * 0.015;
    } else {
      switch (scene.camera) {
        case 'zoom-in':
          kbScale = 1.0 + norm * 0.1;
          break;
        case 'zoom-out':
          kbScale = 1.1 - norm * 0.1;
          break;
        case 'pan-left':
          kbScale = 1.08;
          kbPanX = (0.5 - norm) * width * 0.055;
          break;
        case 'pan-right':
          kbScale = 1.08;
          kbPanX = (norm - 0.5) * width * 0.055;
          break;
        case 'static':
          kbScale = 1.0;
          kbPanX = 0;
          break;
      }
    }
    if (scene.camera === 'shake') {
      kbScale = Math.max(kbScale, 1.04);
      kbPanX += Math.sin(globalTime * 42) * minDim * 0.0045;
      kbPanY += Math.cos(globalTime * 37) * minDim * 0.0035;
    }
    ctx.translate(width / 2 + kbPanX, height / 2 + kbPanY);
    ctx.scale(kbScale, kbScale);
    ctx.translate(-width / 2, -height / 2);
    renderAnimeStoryboardCard(ctx, project, scene, width, height, localTime, {
      omitHeadline: true,
      prevScene,
      isExport: opts?.isExport,
      showDebugLabels: opts?.showDebugLabels,
    });
    ctx.restore();

    // Render crisp un-zoomed headline with dark pill / scrim / ink outline backdrop
    if (scene.headlineOverlay.trim()) {
      const titleSize = Math.round(isVertical ? width * 0.056 : minDim * 0.05);
      const captionAtTop = project.captionsEnabled && project.captionConfig?.position === 'top';
      const titleY = captionAtTop
        ? isVertical ? height * 0.18 : height * 0.19
        : isVertical ? height * 0.075 : height * 0.085;
      drawStyledHeadline(
        ctx,
        scene.headlineOverlay,
        width,
        height,
        titleY,
        titleSize,
        project.captionConfig?.backdropStyle || 'dark-pill',
        palette.fontDisplay,
        '#FFFFFF',
        palette.accent,
        1,
        false,
        project.captionConfig?.bgOpacity ?? 0.72,
      );
    }

    if (totalDuration > 0) {
      const pct = Math.max(0, Math.min(1, globalTime / totalDuration));
      const barH = Math.max(2, Math.round(height * 0.005));
      ctx.fillStyle = hexToRgba('#E5A00D', 0.85);
      ctx.fillRect(0, height - barH, width * pct, barH);
    }
    return;
  }

  ctx.save();
  // 1. Background pass
  if (project.style === 'whiteboard') {
    const paper = getPaperPattern();
    if (paper) {
      const pattern = ctx.createPattern(paper, 'repeat');
      ctx.fillStyle = pattern || palette.bg;
      ctx.fillRect(0, 0, width, height);
    } else {
      ctx.fillStyle = palette.bg;
      ctx.fillRect(0, 0, width, height);
    }
    const grad = ctx.createRadialGradient(
      width / 2,
      height / 2,
      minDim * 0.32,
      width / 2,
      height / 2,
      Math.max(width, height) * 0.72,
    );
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(65,55,40,0.13)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  } else if (project.style === 'stickman-bw') {
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, width, height);
    const grad = ctx.createRadialGradient(
      width / 2,
      height * 0.44,
      minDim * 0.06,
      width / 2,
      height * 0.48,
      Math.max(width, height) * 0.62,
    );
    grad.addColorStop(0, 'rgba(255,255,255,0.075)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  } else {
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(167, 243, 194, 0.07)';
    ctx.lineWidth = Math.max(1, minDim * 0.0018);
    const gridStep = Math.round(minDim * 0.09);
    for (let x = 0; x <= width; x += gridStep) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y <= height; y += gridStep) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  }

  // Subtle ambient stage dust/motes
  drawAmbientMotes(ctx, project.style, globalTime, width, height);

  // 2. Camera transform
  ctx.save();
  let camScale = 1;
  let camX = 0;
  let camY = 0;
  switch (scene.camera) {
    case 'zoom-in':
      camScale = 1 + norm * 0.08;
      break;
    case 'zoom-out':
      camScale = 1.09 - norm * 0.08;
      break;
    case 'pan-left':
      camScale = 1.06;
      camX = (0.5 - norm) * width * 0.045;
      break;
    case 'pan-right':
      camScale = 1.06;
      camX = (norm - 0.5) * width * 0.045;
      break;
    case 'shake':
      camScale = 1.03;
      camX = Math.sin(globalTime * 42) * minDim * 0.0045;
      camY = Math.cos(globalTime * 37) * minDim * 0.0035;
      break;
  }
  const activeVfx = resolveAutoVfx(scene.pose, scene.expression, scene.vfx);
  const impactShake = computeImpactShake(scene.pose, activeVfx, localTime, minDim);
  camX += impactShake.x;
  camY += impactShake.y;
  ctx.translate(width / 2 + camX, height / 2 + camY);
  ctx.scale(camScale, camScale);
  ctx.translate(-width / 2, -height / 2);

  const isWhiteboard = project.style === 'whiteboard';
  const strokeReveal = isWhiteboard ? Math.min(1, localTime / Math.min(2.1, dur * 0.45)) : 1;
  const lineWidth = Math.max(2.2, minDim * (isWhiteboard ? 0.0068 : 0.0072));

  // Ground line
  const groundY = isVertical ? height * 0.64 : height * 0.69;
  ctx.save();
  ctx.strokeStyle = palette.groundColor;
  ctx.lineWidth = Math.max(1.8, lineWidth * 0.48);
  const gEndX = width * 0.12 + width * 0.76 * Math.min(1, strokeReveal * 1.4);
  ctx.beginPath();
  ctx.moveTo(width * 0.12, groundY);
  ctx.lineTo(gEndX, groundY);
  ctx.stroke();
  ctx.restore();

  // Headline overlay at top (nudge slightly lower if captions are pinned to top)
  if (scene.headlineOverlay.trim()) {
    const titleSize = Math.round(isVertical ? width * 0.062 : height * 0.056);
    const captionAtTop = project.captionsEnabled && project.captionConfig?.position === 'top';
    const titleY = captionAtTop
      ? isVertical ? height * 0.21 : height * 0.22
      : isVertical ? height * 0.105 : height * 0.11;
    const titleReveal = isWhiteboard ? Math.min(1, localTime / 0.55) : Math.min(1, localTime / 0.25);

    if (project.style === 'whiteboard') {
      // Whiteboard keeps crisp ink-on-paper look with subtle accent underline
      ctx.save();
      ctx.globalAlpha = titleReveal;
      ctx.font = `700 ${titleSize}px ${palette.fontDisplay}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = palette.headlineColor;
      const textW = ctx.measureText(scene.headlineOverlay).width;
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = Math.max(2.5, titleSize * 0.08);
      ctx.lineCap = 'round';
      const ulW = Math.min(width * 0.72, textW * 0.92) * titleReveal;
      ctx.beginPath();
      ctx.moveTo(width / 2 - ulW / 2, titleY + titleSize * 0.68);
      ctx.lineTo(width / 2 + ulW / 2, titleY + titleSize * 0.68);
      ctx.stroke();
      ctx.fillText(scene.headlineOverlay, width / 2, titleY, width * 0.84);
      ctx.restore();
    } else {
      drawStyledHeadline(
        ctx,
        scene.headlineOverlay,
        width,
        height,
        titleY,
        titleSize,
        project.captionConfig?.backdropStyle || 'dark-pill',
        palette.fontDisplay,
        palette.headlineColor,
        palette.accent,
        titleReveal,
        true,
        project.captionConfig?.bgOpacity ?? 0.72,
      );
    }
  }

  // Stickman & Prop spatial layout (single, duo, or multi-character group dialogue)
  const groupChars = resolveSceneCharacters(scene);
  const hasGroup = groupChars.length >= 2;
  const hasProp = scene.prop !== 'none';
  const { state: mouthState, isSpeaking } = getMouthState(scene, localTime);

  const shadowColor =
    project.style === 'whiteboard'
      ? 'rgba(22, 22, 25, 0.10)'
      : project.style === 'retro-crt'
        ? 'rgba(167, 243, 194, 0.12)'
        : 'rgba(255, 255, 255, 0.08)';

  if (project.style === 'retro-crt') {
    ctx.shadowColor = 'rgba(167, 243, 194, 0.35)';
    ctx.shadowBlur = Math.max(4, minDim * 0.01);
  }

  let stickmanNib: { x: number; y: number } | null = null;
  let propNib: { x: number; y: number } | null = null;
  const count = groupChars.length;
  const charScale = hasGroup
    ? count >= 4
      ? isVertical ? width * 0.25 : height * 0.30
      : count === 3
        ? isVertical ? width * 0.29 : height * 0.34
        : isVertical ? width * 0.36 : height * 0.38
    : isVertical ? width * 0.42 : height * 0.42;

  if (hasGroup) {
    const hipY = groundY - charScale * 0.5;
    const prevChars = resolveSceneCharacters(prevScene);

    // Centered elevated prop above/between characters when present
    if (hasProp) {
      const propX = width * 0.5;
      const propY = isVertical ? height * 0.31 : height * 0.34;
      const propRadius = isVertical ? width * 0.12 : height * 0.125;
      ctx.save();
      ctx.translate(propX, propY);
      const propProg = isWhiteboard ? Math.max(0, Math.min(1, (strokeReveal - 0.25) / 0.75)) : Math.min(1, localTime / 0.35);
      propNib = drawProp(ctx, scene.prop, propRadius, globalTime, propProg, {
        stroke: palette.stroke,
        accent: palette.accent,
        fillSoft: palette.fillSoft,
        lineWidth: Math.max(2, lineWidth * 0.75),
      });
      if (propNib) propNib = { x: propX + propNib.x, y: propY + propNib.y };
      ctx.restore();
    }

    for (let i = 0; i < groupChars.length; i++) {
      const ch = groupChars[i];
      const cx = width * Math.max(0.12, Math.min(0.88, ch.positionX));
      const speakingNow = ch.isSpeaking;
      const charStroke = ch.color || (i === 0 ? palette.stroke : palette.accent);

      // Ground contact shadow
      ctx.save();
      ctx.fillStyle = shadowColor;
      ctx.globalAlpha = Math.min(1, strokeReveal * 1.4);
      ctx.beginPath();
      ctx.ellipse(cx, groundY + lineWidth * 0.45, charScale * 0.2, lineWidth * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Active speaker floor indicator tick
      if (speakingNow) {
        ctx.save();
        ctx.strokeStyle = ch.color || palette.accent;
        ctx.lineWidth = Math.max(2.5, lineWidth * 0.7);
        ctx.lineCap = 'round';
        ctx.globalAlpha = Math.min(1, strokeReveal * 1.2) * (isSpeaking ? 0.95 : 0.45);
        ctx.beginPath();
        ctx.moveTo(cx - charScale * 0.22, groundY + lineWidth * 1.35);
        ctx.lineTo(cx + charScale * 0.22, groundY + lineWidth * 1.35);
        ctx.stroke();
        ctx.restore();
      }

      const prevMatch = prevChars.find((p) => p.id === ch.id);
      const skel = getAnimatedSkeleton(
        prevMatch?.pose || ch.pose,
        ch.pose,
        localTime,
        isSpeaking && speakingNow,
      );

      ctx.save();
      ctx.globalAlpha = speakingNow ? 1 : 0.56;
      const mirror = ch.facing === 'left';
      if (mirror) {
        ctx.translate(cx, 0);
        ctx.scale(-1, 1);
      }
      const nib = drawStickman(
        ctx,
        mirror ? 0 : cx,
        hipY,
        charScale,
        skel,
        isWhiteboard ? Math.min(1, Math.max(0, (strokeReveal - i * 0.08) * 1.2)) : 1,
        ch.expression,
        speakingNow ? mouthState : 0,
        globalTime + i * 1.13,
        palette,
        lineWidth * (count >= 3 ? 0.88 : 1),
        isWhiteboard,
        charStroke,
      );
      ctx.restore();

      if (nib) {
        stickmanNib = mirror ? { x: cx - nib.x, y: nib.y } : nib;
      }

      if (strokeReveal > 0.85) {
        const charVfx = speakingNow
          ? resolveAutoVfx(ch.pose, ch.expression, scene.vfx)
          : resolveAutoVfx(ch.pose, ch.expression);
        drawComicVfx({
          ctx,
          headX: cx + (mirror ? -skel.head.x : skel.head.x) * charScale,
          headY: hipY + skel.head.y * charScale,
          headR: charScale * 0.155,
          hipX: cx + (mirror ? -skel.hip.x : skel.hip.x) * charScale,
          hipY: hipY + skel.hip.y * charScale,
          groundY,
          scale: charScale,
          facingLeft: mirror,
          timeSec: globalTime + i * 0.7,
          localTime,
          vfx: charVfx,
          canvasWidth: width,
          canvasHeight: height,
        });
      }

      // Subtle character name label beneath ground line in multi-character scenes
      if (ch.name.trim()) {
        ctx.save();
        const labelSize = Math.max(11, Math.round(minDim * (count >= 4 ? 0.021 : 0.024)));
        ctx.font = `${speakingNow ? 700 : 500} ${labelSize}px ${palette.fontBody}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.globalAlpha = speakingNow ? 0.95 : 0.55;
        ctx.fillStyle = ch.color || palette.stroke;
        ctx.fillText(ch.name.trim().slice(0, 14), cx, groundY + lineWidth * 2.1);
        ctx.restore();
      }
    }
  } else {
    const charX = hasProp ? (isVertical ? width * 0.5 : width * 0.34) : width * 0.5;
    const charHipY = groundY - charScale * 0.5;
    const propX = isVertical ? width * 0.5 : width * 0.67;
    const propY = isVertical ? height * 0.34 : height * 0.46;
    const propRadius = isVertical ? width * 0.17 : height * 0.19;

    // Grounded contact shadow beneath stickman feet
    ctx.save();
    const shadowScale = 1 + (scene.pose === 'celebrating' ? Math.sin(localTime * 5.2) * -0.14 : 0);
    ctx.fillStyle = shadowColor;
    ctx.globalAlpha = Math.min(1, strokeReveal * 1.4);
    ctx.beginPath();
    ctx.ellipse(charX, groundY + lineWidth * 0.45, charScale * 0.2 * shadowScale, lineWidth * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const skel = getAnimatedSkeleton(prevScene.pose, scene.pose, localTime, isSpeaking);
    stickmanNib = drawStickman(
      ctx,
      charX,
      charHipY,
      charScale,
      skel,
      isWhiteboard ? Math.min(1, strokeReveal * 1.15) : 1,
      scene.expression,
      mouthState,
      globalTime,
      palette,
      lineWidth,
      isWhiteboard,
    );

    if (strokeReveal > 0.85) {
      drawComicVfx({
        ctx,
        headX: charX + skel.head.x * charScale,
        headY: charHipY + skel.head.y * charScale,
        headR: charScale * 0.155,
        hipX: charX + skel.hip.x * charScale,
        hipY: charHipY + skel.hip.y * charScale,
        groundY,
        scale: charScale,
        facingLeft: false,
        timeSec: globalTime,
        localTime,
        vfx: activeVfx,
        canvasWidth: width,
        canvasHeight: height,
      });
    }

    if (hasProp) {
      ctx.save();
      ctx.translate(propX, propY);
      const propProg = isWhiteboard ? Math.max(0, Math.min(1, (strokeReveal - 0.25) / 0.75)) : Math.min(1, localTime / 0.35);
      propNib = drawProp(ctx, scene.prop, propRadius, globalTime, propProg, {
        stroke: palette.stroke,
        accent: palette.accent,
        fillSoft: palette.fillSoft,
        lineWidth: Math.max(2, lineWidth * 0.85),
      });
      if (propNib) {
        propNib = { x: propX + propNib.x, y: propY + propNib.y };
      }
      ctx.restore();
    }
  }

  ctx.shadowBlur = 0;

  if (isWhiteboard && strokeReveal < 0.99) {
    const activeNib = propNib || stickmanNib;
    if (activeNib) {
      drawWhiteboardPen(ctx, activeNib.x, activeNib.y, charScale);
    }
  }

  ctx.restore(); // End camera transform

  // 3. Retro CRT scanlines + radial curved-glass vignette
  if (project.style === 'retro-crt') {
    ctx.save();
    const scanGap = Math.max(3, Math.round(height / 240));
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    for (let y = 0; y < height; y += scanGap * 2) {
      ctx.fillRect(0, y, width, scanGap);
    }
    const m = minDim * 0.045;
    const len = minDim * 0.04;
    ctx.strokeStyle = 'rgba(167, 243, 194, 0.35)';
    ctx.lineWidth = Math.max(1.5, minDim * 0.0028);
    ctx.beginPath();
    ctx.moveTo(m, m + len); ctx.lineTo(m, m); ctx.lineTo(m + len, m);
    ctx.moveTo(width - m - len, m); ctx.lineTo(width - m, m); ctx.lineTo(width - m, m + len);
    ctx.moveTo(m, height - m - len); ctx.lineTo(m, height - m); ctx.lineTo(m + len, height - m);
    ctx.moveTo(width - m - len, height - m); ctx.lineTo(width - m, height - m); ctx.lineTo(width - m, height - m - len);
    ctx.stroke();

    const vig = ctx.createRadialGradient(
      width / 2,
      height / 2,
      minDim * 0.35,
      width / 2,
      height / 2,
      Math.max(width, height) * 0.72,
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.48)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // Subtle bottom video progress bar accent
  if (totalDuration > 0) {
    const pct = Math.max(0, Math.min(1, globalTime / totalDuration));
    const barH = Math.max(2, Math.round(height * 0.005));
    ctx.fillStyle = hexToRgba(palette.accent, 0.75);
    ctx.fillRect(0, height - barH, width * pct, barH);
  }

  ctx.restore();
}

export function renderFrame(
  ctx: CanvasRenderingContext2D,
  project: Project,
  timeSec: number,
  width: number,
  height: number,
  opts?: RenderFrameOptions,
): void {
  const palette = PALETTES[project.style];
  const isVertical = height > width;
  const minDim = Math.min(width, height);
  const found = findSceneAtTime(project.scenes, timeSec);
  const totalDuration = project.scenes.reduce((s, sc) => s + Math.max(0.5, sc.durationSec), 0);

  if (!found) {
    ctx.save();
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = palette.stroke;
    ctx.font = `600 ${Math.round(minDim * 0.04)}px ${palette.fontDisplay}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Add a scene to start previewing', width / 2, height / 2);
    ctx.restore();
    return;
  }

  const { scene, prevScene, index, localTime, globalTime } = found;
  const transition = scene.transition || (index === 0 ? 'cut' : 'fade');
  const transDur = 0.48;
  const shouldTransition = index > 0 && transition !== 'cut' && localTime < transDur;

  if (shouldTransition) {
    const buffers = getTransitionBuffers(width, height);
    if (buffers) {
      const [bufA, bufB] = buffers;
      const ctxA = bufA.getContext('2d');
      const ctxB = bufB.getContext('2d');
      if (ctxA && ctxB) {
        const prevPrev = index > 1 ? project.scenes[index - 2] : prevScene;
        drawSceneCanvas(
          ctxA,
          project,
          prevScene,
          prevPrev,
          Math.max(0.5, prevScene.durationSec),
          Math.max(0, globalTime - localTime),
          width,
          height,
          totalDuration,
          opts,
        );
        drawSceneCanvas(
          ctxB,
          project,
          scene,
          prevScene,
          localTime,
          globalTime,
          width,
          height,
          totalDuration,
          opts,
        );

        const rawT = Math.max(0, Math.min(1, localTime / transDur));
        const t = 1 - Math.pow(1 - rawT, 3); // easeOutCubic

        ctx.save();
        if (transition === 'fade') {
          ctx.drawImage(bufA, 0, 0);
          ctx.globalAlpha = t;
          ctx.drawImage(bufB, 0, 0);
        } else if (transition === 'slide-left') {
          const offset = Math.round(t * width);
          ctx.drawImage(bufA, -offset, 0);
          ctx.drawImage(bufB, width - offset, 0);
        } else if (transition === 'slide-up') {
          const offset = Math.round(t * height);
          ctx.drawImage(bufA, 0, -offset);
          ctx.drawImage(bufB, 0, height - offset);
        } else if (transition === 'ink-wipe') {
          ctx.drawImage(bufA, 0, 0);
          ctx.save();
          ctx.beginPath();
          const sweepX = t * (width + width * 0.14);
          ctx.moveTo(0, 0);
          ctx.lineTo(sweepX, 0);
          ctx.lineTo(sweepX - width * 0.12, height);
          ctx.lineTo(0, height);
          ctx.closePath();
          ctx.clip();
          ctx.drawImage(bufB, 0, 0);
          ctx.restore();
          // Crisp ink brush leading edge
          ctx.strokeStyle = palette.accent;
          ctx.lineWidth = Math.max(4, width * 0.008);
          ctx.beginPath();
          ctx.moveTo(sweepX, 0);
          ctx.lineTo(sweepX - width * 0.12, height);
          ctx.stroke();
        }
        ctx.restore();
      }
    } else {
      drawSceneCanvas(ctx, project, scene, prevScene, localTime, globalTime, width, height, totalDuration, opts);
    }
  } else {
    drawSceneCanvas(ctx, project, scene, prevScene, localTime, globalTime, width, height, totalDuration, opts);
  }

  // 4. Burned-in synced captions
  if (project.captionsEnabled) {
    drawCaptions(
      ctx,
      scene,
      localTime,
      width,
      height,
      project.captionStyle,
      project.captionConfig,
      palette,
      isVertical,
    );
  }
}

/**
 * Renders a Ghibli-inspired sunlit 2D anime-stickman storyboard frame.
 * Used for live AI Video stage previews and as the high-resolution source card
 * animated with FFmpeg Ken Burns zoompan in Mock / Free Preview Mode ($0).
 */
export function renderAnimeStoryboardCard(
  ctx: CanvasRenderingContext2D,
  project: Project,
  scene: Scene,
  width: number,
  height: number,
  localTime = 0,
  opts?: { omitHeadline?: boolean; prevScene?: Scene; isExport?: boolean; showDebugLabels?: boolean },
): void {
  const isVertical = height > width;
  const minDim = Math.min(width, height);
  const seedHash = scene.id.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  const prevPose = opts?.prevScene?.pose || scene.pose;

  // If the painted Mediterranean coastal village background (or custom uploaded background) is loaded, render 2.5D storyboard mode!
  const settingMeta = getVillageSetting(scene.setting);
  const bgImg = getCachedImage(resolveSceneBackgroundUrl(scene));
  if (bgImg) {
    ctx.save();
    // Cover-crop background cleanly
    const imgRatio = bgImg.naturalWidth / Math.max(1, bgImg.naturalHeight);
    const canvasRatio = width / Math.max(1, height);
    let drawW = width;
    let drawH = height;
    let drawX = 0;
    let drawY = 0;
    if (imgRatio > canvasRatio) {
      drawW = height * imgRatio;
      drawX = (width - drawW) / 2;
    } else {
      drawH = width / imgRatio;
      drawY = (height - drawH) / 2;
    }
    ctx.drawImage(bgImg, drawX, drawY, drawW, drawH);

    // Subtle warm golden atmospheric glaze for sunset_pan
    if (scene.villageCamera === 'sunset_pan' || scene.setting === 'sunset_cliff') {
      const glow = ctx.createLinearGradient(0, 0, width, height);
      glow.addColorStop(0, 'rgba(255, 180, 90, 0.16)');
      glow.addColorStop(1, 'rgba(220, 110, 60, 0.14)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);
    }

    // Soft bottom vignette for crisp caption legibility
    const botGrad = ctx.createLinearGradient(0, height * 0.62, 0, height);
    botGrad.addColorStop(0, 'rgba(10, 12, 16, 0)');
    botGrad.addColorStop(1, 'rgba(10, 12, 16, 0.62)');
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, height * 0.62, width, height * 0.38);

    // Draw articulated pure-code rigged SVG Village Cast characters locked to canonical marks
    const rawCastIds = scene.castIds && scene.castIds.length > 0 ? scene.castIds : [];
    const sceneCastIds = resolveCanonicalCastMarks(project.selectedCastIds, project.scenes, rawCastIds);
    const mouthInfo = getMouthState(scene, localTime);
    const hideExportLabels = Boolean(opts?.isExport);

    if (sceneCastIds.length > 0) {
      const count = sceneCastIds.length;
      const baseRigH = Math.round(height * (isVertical ? 0.30 : 0.42));
      const spacing = Math.min(width * 0.27, (width * 0.78) / Math.max(1, count));
      const totalSpan = spacing * (count - 1);
      const startX = width / 2 - totalSpan / 2;
      // Per-background ground-plane Y so feet and shadows sit on the painted street/ledge above bottom captions
      const groundYRatio = getVillageGroundYRatio(scene.setting, isVertical ? '9:16' : '16:9');
      const streetGroundY = height * groundYRatio;

      const sceneIndex = Math.max(0, project.scenes.findIndex((s) => s.id === scene.id));
      const prevScene = opts?.prevScene || (sceneIndex > 0 ? project.scenes[sceneIndex - 1] : undefined);
      const variedSpeaker = resolveVariedSpeakerAction(
        scene.pose,
        scene.expression,
        prevScene?.pose,
        sceneIndex,
      );
      const speakerVfx = resolveAutoVfx(variedSpeaker.pose, variedSpeaker.expression, scene.vfx);
      const isComedyConflict = project.scenes.some(
        (s) =>
          s.pose === 'slap' ||
          s.pose === 'punch' ||
          s.pose === 'kick' ||
          s.pose === 'hit_recoil' ||
          s.pose === 'knockout' ||
          s.pose === 'fall_down' ||
          s.pose === 'fight_stance' ||
          s.pose === 'angry' ||
          s.expression === 'angry' ||
          s.expression === 'crying' ||
          s.expression === 'terrified' ||
          Boolean(s.vfx?.includes('impact_star')),
      );
      const pairedListener = resolvePairedListenerAction({
        speakerPose: variedSpeaker.pose,
        speakerExpression: variedSpeaker.expression,
        speakerVfx,
        localTime,
        isComedyConflict,
      });

      for (let i = 0; i < count; i++) {
        const id = sceneCastIds[i];
        const rig = getVillageRig(id);
        const ch = activeVillageLibrary.find((c) => c.id === id);
        const sceneChar = scene.characters?.find((c) => c.id === id);
        const isSpeaker = scene.speakerId === id || (!scene.speakerId && i === 0);
        const flipX = count >= 2 && i >= Math.ceil(count / 2);
        const cx = startX + i * spacing;

        if (rig) {
          const rigPose: RigActionMode = isSpeaker
            ? mapScenePoseToRigPose(variedSpeaker.pose)
            : pairedListener.pose;
          const rigExpr: RigExpression = isSpeaker
            ? mapSceneExpressionToRigExpression(variedSpeaker.expression)
            : pairedListener.expression;
          const rigVfx = isSpeaker ? speakerVfx : pairedListener.vfx;
          const rigMouth = mapMouthStateToRigMouth(mouthInfo.state, isSpeaker && mouthInfo.isSpeaking);
          const rigImg = getRigFrameImage(
            rig,
            localTime,
            rigMouth,
            isSpeaker && mouthInfo.isSpeaking,
            flipX,
            rigPose,
            rigExpr,
            rigVfx,
          );
          if (!rigImg) continue;
          const geom = getRigGeometry(rig);
          const drawH = baseRigH * (isSpeaker ? 1.03 : 0.96);
          const drawW = drawH * (geom.viewBoxWidth / geom.viewBoxHeight);
          const baselineRatio = geom.baselineY / geom.viewBoxHeight;
          const topY = streetGroundY - drawH * baselineRatio;

          ctx.save();
          ctx.globalAlpha = isSpeaker ? 1 : 0.94;
          ctx.drawImage(rigImg, cx - drawW / 2, topY, drawW, drawH);

          // Compact speaker nameplate tucked cleanly beneath baseline (hidden during MP4 export)
          if (!hideExportLabels) {
            const label = sceneChar?.name || ch?.name || rig.name;
            const labelSize = Math.max(11, Math.round(minDim * 0.02));
            const labelY = Math.min(height - labelSize - 14, streetGroundY + 6);
            ctx.font = `${isSpeaker ? 700 : 500} ${labelSize}px "DM Sans", system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            ctx.fillStyle = isSpeaker ? 'rgba(14, 16, 19, 0.72)' : 'rgba(14, 16, 19, 0.42)';
            const tw = ctx.measureText(label).width;
            ctx.beginPath();
            ctx.roundRect(cx - tw / 2 - 8, labelY, tw + 16, labelSize + 8, 6);
            ctx.fill();
            ctx.fillStyle = isSpeaker ? '#FFF9EC' : 'rgba(255,250,235,0.82)';
            ctx.fillText(label, cx, labelY + 4);
          }
          ctx.restore();
          continue;
        }

        // Custom uploaded PNG fallback for user-created characters without a built-in rig
        const chImg = getCachedImage(ch?.referenceImageUrl);
        if (!chImg || !ch) {
          if (!warnedMissingRigIds.has(id)) {
            warnedMissingRigIds.add(id);
            console.warn(`[renderer] Missing Village Rig and reference image for character id "${id}".`);
          }
          continue;
        }
        const bob = isSpeaker ? Math.sin(localTime * 7.5 + i) * (height * 0.008) : Math.sin(localTime * 2.2 + i) * (height * 0.003);
        const targetH = Math.round(height * (isVertical ? 0.30 : 0.39)) * (ch.heightScale || 1) * (isSpeaker ? 1.04 : 0.94);
        const ratio = chImg.naturalWidth / Math.max(1, chImg.naturalHeight);
        const targetW = targetH * ratio;
        const topY = streetGroundY - targetH + bob;

        ctx.save();
        ctx.globalAlpha = isSpeaker ? 1 : 0.86;
        ctx.shadowColor = 'rgba(0, 0, 0, 0.38)';
        ctx.shadowBlur = Math.max(10, minDim * 0.025);
        ctx.shadowOffsetY = 6;
        ctx.beginPath();
        ctx.roundRect(cx - targetW / 2, topY, targetW, targetH, Math.max(8, minDim * 0.015));
        ctx.save();
        ctx.clip();
        ctx.drawImage(chImg, cx - targetW / 2, topY, targetW, targetH);
        ctx.restore();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = isSpeaker ? ch.color || '#E5A00D' : 'rgba(255, 250, 235, 0.65)';
        ctx.lineWidth = isSpeaker ? Math.max(3, minDim * 0.006) : Math.max(1.5, minDim * 0.003);
        ctx.stroke();

        if (!hideExportLabels) {
          const label = sceneChar?.name || ch.name;
          const labelSize = Math.max(11, Math.round(minDim * 0.02));
          ctx.font = `${isSpeaker ? 700 : 500} ${labelSize}px "DM Sans", system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillStyle = isSpeaker ? '#FFF9EC' : 'rgba(255,250,235,0.82)';
          ctx.fillText(label, cx, topY + targetH + 5);
        }
        ctx.restore();
      }
    }

    // Headline at top (skipped when rendered as a separate un-zoomed HarfBuzz PNG overlay)
    const pad = minDim * 0.04;
    if (!opts?.omitHeadline && scene.headlineOverlay.trim()) {
      const titleSize = Math.round(isVertical ? width * 0.056 : minDim * 0.05);
      const titleY = isVertical ? height * 0.075 : height * 0.085;
      drawStyledHeadline(
        ctx,
        scene.headlineOverlay,
        width,
        height,
        titleY,
        titleSize,
        project.captionConfig?.backdropStyle || 'dark-pill',
        '"Manrope", "Noto Sans Tamil", system-ui, sans-serif',
        '#FFFFFF',
        '#E5A00D',
        1,
        false,
        project.captionConfig?.bgOpacity ?? 0.72,
      );
    }

    // Debug setting + shot label only when explicitly enabled (never burned into MP4 exports)
    if (opts?.showDebugLabels) {
      const shotText = `${(scene.customBackground ? scene.customBackground.replace(/\.[^.]+$/, '') : settingMeta.label).toUpperCase()}  ·  ${(scene.villageCamera || scene.cameraShot || 'medium tracking').replace(/_/g, ' ').toUpperCase()}`;
      ctx.font = `600 ${Math.max(10, Math.round(minDim * 0.017))}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = 'rgba(255, 250, 235, 0.84)';
      ctx.fillText(shotText.slice(0, 62), pad + 8, height - (isVertical ? height * 0.025 : pad * 0.6));
    }
    ctx.restore();
    return;
  }

  ctx.save();

  // Warm painted sky gradient (Studio Ghibli afternoon palette)
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  if (seedHash % 3 === 0) {
    sky.addColorStop(0, '#4E89AE');
    sky.addColorStop(0.5, '#A9D6E5');
    sky.addColorStop(0.76, '#FBE6C2');
    sky.addColorStop(1, '#E6B89C');
  } else if (seedHash % 3 === 1) {
    sky.addColorStop(0, '#3D6B82');
    sky.addColorStop(0.48, '#8CC0DE');
    sky.addColorStop(0.78, '#FAF0CA');
    sky.addColorStop(1, '#F4D58D');
  } else {
    sky.addColorStop(0, '#5C6F8C');
    sky.addColorStop(0.46, '#E8A87C');
    sky.addColorStop(0.76, '#FDE2B8');
    sky.addColorStop(1, '#D1A084');
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  // Warm sun bloom
  const sunX = width * (0.28 + ((seedHash % 5) * 0.11));
  const sunY = height * 0.28;
  const sunGrad = ctx.createRadialGradient(sunX, sunY, minDim * 0.02, sunX, sunY, minDim * 0.45);
  sunGrad.addColorStop(0, 'rgba(255, 249, 224, 0.92)');
  sunGrad.addColorStop(0.28, 'rgba(255, 232, 168, 0.42)');
  sunGrad.addColorStop(1, 'rgba(255, 232, 168, 0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(0, 0, width, height);

  // Soft painterly cumulus clouds
  ctx.fillStyle = 'rgba(255, 250, 240, 0.72)';
  const drawCloud = (cx: number, cy: number, r: number) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.85, cy - r * 0.25, r * 0.85, 0, Math.PI * 2);
    ctx.arc(cx + r * 1.7, cy, r * 0.72, 0, Math.PI * 2);
    ctx.arc(cx - r * 0.7, cy + r * 0.1, r * 0.65, 0, Math.PI * 2);
    ctx.fill();
  };
  drawCloud(width * 0.2, height * 0.22, minDim * 0.065);
  drawCloud(width * 0.72, height * 0.18, minDim * 0.055);
  drawCloud(width * 0.55, height * 0.34, minDim * 0.045);

  // Layered rolling green anime hills
  const horizonY = isVertical ? height * 0.66 : height * 0.68;
  ctx.fillStyle = '#6B9080';
  ctx.beginPath();
  ctx.moveTo(0, height);
  ctx.lineTo(0, horizonY - height * 0.08);
  ctx.quadraticCurveTo(width * 0.32, horizonY - height * 0.18, width * 0.62, horizonY - height * 0.06);
  ctx.quadraticCurveTo(width * 0.85, horizonY - height * 0.14, width, horizonY - height * 0.04);
  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#4A7C59';
  ctx.beginPath();
  ctx.moveTo(0, height);
  ctx.lineTo(0, horizonY);
  ctx.quadraticCurveTo(width * 0.28, horizonY - height * 0.06, width * 0.55, horizonY + height * 0.02);
  ctx.quadraticCurveTo(width * 0.82, horizonY - height * 0.05, width, horizonY + height * 0.01);
  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fill();

  // Warm sunlit meadow path
  ctx.fillStyle = '#C9B38C';
  ctx.beginPath();
  ctx.moveTo(width * 0.44, horizonY + height * 0.01);
  ctx.lineTo(width * 0.56, horizonY + height * 0.01);
  ctx.lineTo(width * 0.78, height);
  ctx.lineTo(width * 0.22, height);
  ctx.closePath();
  ctx.fill();

  // Draw stickman hero(es) with round beige head, flat cap, red scarf & messenger bag (live animated!)
  const cast = resolveSceneCharacters(scene);
  const fallbackMouth = getMouthState(scene, localTime);
  const drawAnimeStickman = (
    cx: number,
    hipY: number,
    scale: number,
    poseName: Scene['pose'],
    charPrevPose: Scene['pose'],
    expression: StickmanExpression,
    isSpeakingNow: boolean,
    charMouthState: 0 | 1 | 2,
    facingLeft: boolean,
    blinkOffset = 0,
  ) => {
    const skel = getAnimatedSkeleton(charPrevPose, poseName, localTime, isSpeakingNow);
    const px = (v: { x: number; y: number }) => ({ x: v.x * scale, y: v.y * scale });
    const head = px(skel.head);
    const sh = px(skel.shoulder);
    const hip = px(skel.hip);
    const eL = px(skel.elbowL);
    const hL = px(skel.handL);
    const eR = px(skel.elbowR);
    const hR = px(skel.handR);
    const kL = px(skel.kneeL);
    const fL = px(skel.footL);
    const kR = px(skel.kneeR);
    const fR = px(skel.footR);
    const headR = scale * 0.16;

    ctx.save();
    ctx.translate(cx, hipY);
    if (facingLeft) ctx.scale(-1, 1);

    // Contact shadow
    ctx.fillStyle = 'rgba(28, 38, 30, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, scale * 0.51, scale * 0.22, scale * 0.036, 0, 0, Math.PI * 2);
    ctx.fill();

    // Ink body & limbs
    ctx.strokeStyle = '#14151A';
    ctx.lineWidth = Math.max(3, scale * 0.032);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(sh.x, sh.y); ctx.lineTo(hip.x, hip.y);
    ctx.moveTo(sh.x, sh.y); ctx.lineTo(eL.x, eL.y); ctx.lineTo(hL.x, hL.y);
    ctx.moveTo(sh.x, sh.y); ctx.lineTo(eR.x, eR.y); ctx.lineTo(hR.x, hR.y);
    ctx.moveTo(hip.x, hip.y); ctx.lineTo(kL.x, kL.y); ctx.lineTo(fL.x, fL.y);
    ctx.moveTo(hip.x, hip.y); ctx.lineTo(kR.x, kR.y); ctx.lineTo(fR.x, fR.y);
    ctx.stroke();

    // Leather messenger bag strap & pouch
    ctx.strokeStyle = '#6C462F';
    ctx.lineWidth = Math.max(2, scale * 0.018);
    ctx.beginPath();
    ctx.moveTo(sh.x - scale * 0.05, sh.y);
    ctx.lineTo(hip.x + scale * 0.08, hip.y + scale * 0.02);
    ctx.stroke();
    ctx.fillStyle = '#8B5A2B';
    ctx.beginPath();
    ctx.roundRect(hip.x + scale * 0.02, hip.y - scale * 0.04, scale * 0.14, scale * 0.12, scale * 0.02);
    ctx.fill();
    ctx.strokeStyle = '#14151A';
    ctx.lineWidth = Math.max(1.5, scale * 0.01);
    ctx.stroke();

    // Flowing red scarf (subtle wind wave driven by localTime)
    const scarfWave = Math.sin(localTime * 4.5 + blinkOffset) * scale * 0.025;
    ctx.fillStyle = '#C0392B';
    ctx.beginPath();
    ctx.ellipse(sh.x, sh.y - scale * 0.01, scale * 0.11, scale * 0.042, -0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(sh.x - scale * 0.07, sh.y);
    ctx.quadraticCurveTo(sh.x - scale * 0.28, sh.y + scale * 0.05 + scarfWave * 0.5, sh.x - scale * 0.36, sh.y + scale * 0.15 + scarfWave);
    ctx.lineTo(sh.x - scale * 0.28, sh.y + scale * 0.19 + scarfWave);
    ctx.quadraticCurveTo(sh.x - scale * 0.18, sh.y + scale * 0.10 + scarfWave * 0.4, sh.x - scale * 0.02, sh.y + scale * 0.03);
    ctx.closePath();
    ctx.fill();

    // Round beige head
    ctx.fillStyle = '#F0DCC0';
    ctx.strokeStyle = '#14151A';
    ctx.lineWidth = Math.max(2.5, scale * 0.022);
    ctx.beginPath();
    ctx.arc(head.x, head.y, headR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Live animated eyes, blink, eyebrows & lip-sync mouth
    drawFace(
      ctx,
      head.x,
      head.y,
      headR,
      skel.headTilt,
      expression,
      isSpeakingNow ? charMouthState : 0,
      localTime + blinkOffset,
      '#14151A',
      Math.max(2.2, scale * 0.024),
    );

    // Flat cap
    ctx.fillStyle = '#3B4252';
    ctx.beginPath();
    ctx.ellipse(head.x, head.y - headR * 0.72, headR * 1.12, headR * 0.42, -0.06, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(head.x - headR * 0.9, head.y - headR * 0.68);
    ctx.quadraticCurveTo(head.x + headR * 0.6, head.y - headR * 0.85, head.x + headR * 1.38, head.y - headR * 0.6);
    ctx.lineTo(head.x - headR * 0.9, head.y - headR * 0.62);
    ctx.closePath();
    ctx.fill();

    ctx.restore();

    // Draw comic VFX overlay in world space (un-mirrored text glyphs like ?, Z, notes)
    const fallbackVfx = resolveAutoVfx(poseName, expression, isSpeakingNow ? scene.vfx : undefined);
    drawComicVfx({
      ctx,
      headX: cx + (facingLeft ? -skel.head.x : skel.head.x) * scale,
      headY: hipY + skel.head.y * scale,
      headR,
      hipX: cx + (facingLeft ? -skel.hip.x : skel.hip.x) * scale,
      hipY: hipY + skel.hip.y * scale,
      groundY: hipY + scale * 0.5,
      scale,
      facingLeft,
      timeSec: localTime + blinkOffset,
      localTime,
      vfx: fallbackVfx,
      canvasWidth: width,
      canvasHeight: height,
    });
  };

  if (cast.length >= 2) {
    const scale = isVertical ? width * 0.28 : height * 0.34;
    const hipY = horizonY + height * 0.06 - scale * 0.5;
    const prevCast = opts?.prevScene ? resolveSceneCharacters(opts.prevScene) : [];
    cast.forEach((ch, idx) => {
      const prevMatch = prevCast.find((p) => p.id === ch.id);
      drawAnimeStickman(
        width * ch.positionX,
        hipY,
        scale,
        ch.pose,
        prevMatch?.pose || ch.pose,
        ch.expression,
        ch.isSpeaking && fallbackMouth.isSpeaking,
        ch.isSpeaking ? fallbackMouth.state : 0,
        ch.facing === 'left',
        idx * 1.13,
      );
    });
  } else {
    const scale = isVertical ? width * 0.40 : height * 0.42;
    drawAnimeStickman(
      width * 0.5,
      horizonY + height * 0.06 - scale * 0.5,
      scale,
      scene.pose,
      prevPose,
      scene.expression,
      fallbackMouth.isSpeaking,
      fallbackMouth.state,
      false,
      0,
    );
  }

  // Cinematic storyboard frame ticks only when debug labels requested (never burned into MP4 exports)
  const pad = minDim * 0.04;
  if (opts?.showDebugLabels) {
    ctx.strokeStyle = 'rgba(255, 250, 235, 0.55)';
    ctx.lineWidth = Math.max(1.5, minDim * 0.0025);
    const corner = minDim * 0.04;
    ctx.beginPath();
    ctx.moveTo(pad, pad + corner); ctx.lineTo(pad, pad); ctx.lineTo(pad + corner, pad);
    ctx.moveTo(width - pad - corner, pad); ctx.lineTo(width - pad, pad); ctx.lineTo(width - pad, pad + corner);
    ctx.moveTo(pad, height - pad - corner); ctx.lineTo(pad, height - pad); ctx.lineTo(pad + corner, height - pad);
    ctx.moveTo(width - pad - corner, height - pad); ctx.lineTo(width - pad, height - pad); ctx.lineTo(width - pad, height - pad - corner);
    ctx.stroke();
  }

  // Headline at top (skipped when rendered as a separate un-zoomed HarfBuzz PNG overlay)
  if (!opts?.omitHeadline && scene.headlineOverlay.trim()) {
    const titleSize = Math.round(isVertical ? width * 0.056 : minDim * 0.05);
    const titleY = isVertical ? height * 0.075 : height * 0.085;
    drawStyledHeadline(
      ctx,
      scene.headlineOverlay,
      width,
      height,
      titleY,
      titleSize,
      project.captionConfig?.backdropStyle || 'dark-pill',
      '"Manrope", "Noto Sans Tamil", system-ui, sans-serif',
      '#FFFFFF',
      '#E5A00D',
      1,
      false,
      project.captionConfig?.bgOpacity ?? 0.72,
    );
  }

  // Debug storyboard camera-shot strip only when explicitly enabled
  if (opts?.showDebugLabels) {
    const shotText = `${(scene.cameraShot || 'medium shot').toUpperCase()}  ·  ${project.title}`;
    ctx.font = `600 ${Math.max(11, Math.round(minDim * 0.018))}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = 'rgba(255, 250, 235, 0.85)';
    ctx.fillText(shotText.slice(0, 56), pad + 10, height - (isVertical ? height * 0.025 : pad * 0.6));
  }

  ctx.restore();
}

export type TrendingThumbnailPreset = 'shock-comic' | 'vs-debate' | 'clean-bold';

const PEAK_POSE_SCORES: Partial<Record<Scene['pose'], number>> = {
  slap: 10,
  knockout: 10,
  punch: 9,
  kick: 9,
  hit_recoil: 9,
  shocked: 8,
  kuthu_dance: 8,
  angry: 8,
  celebrating: 7,
  cry: 7,
  laugh: 6,
  pointing: 5,
  explaining: 4,
};

const PEAK_EXPR_SCORES: Partial<Record<Scene['expression'], number>> = {
  terrified: 6,
  angry: 6,
  surprised: 5,
  crying: 5,
  laughing: 5,
  dizzy: 5,
  evil: 4,
  smirk: 4,
  happy: 3,
};

/**
 * Picks the highest-emotion scene for a high-CTR YouTube thumbnail.
 */
export function selectPeakEmotionScene(scenes: Scene[]): Scene | undefined {
  if (scenes.length === 0) return undefined;
  let best = scenes[0];
  let bestScore = -1;
  for (const s of scenes) {
    let score = 0;
    score += PEAK_POSE_SCORES[s.pose] ?? 1;
    score += PEAK_EXPR_SCORES[s.expression] ?? 1;
    if (s.vfx?.includes('impact_star')) score += 4;
    if (s.vfx?.includes('anger_vein') || s.vfx?.includes('speed_lines')) score += 2;
    if (s.vfx?.includes('tears') || s.vfx?.includes('stars_orbit')) score += 2;
    if (score >= bestScore) {
      bestScore = score;
      best = s;
    }
  }
  return best;
}

function drawRadialSpeedBurst(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  maxR: number,
  rays: number,
  colorA: string,
  colorB: string,
): void {
  ctx.save();
  for (let i = 0; i < rays; i++) {
    const a0 = (i / rays) * Math.PI * 2;
    const a1 = a0 + (Math.PI * 2) / rays;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a0) * maxR, cy + Math.sin(a0) * maxR);
    ctx.lineTo(cx + Math.cos(a1) * maxR, cy + Math.sin(a1) * maxR);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
    ctx.fill();
  }
  ctx.restore();
}

function drawThumbImpactStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  points: number,
  fill: string,
  stroke: string,
): void {
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const ang = (i * Math.PI) / points - Math.PI / 2;
    const px = cx + Math.cos(ang) * r;
    const py = cy + Math.sin(ang) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = Math.max(4, outerR * 0.08);
  ctx.strokeStyle = stroke;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

function drawThumbHookText(
  ctx: CanvasRenderingContext2D,
  text: string,
  width: number,
  height: number,
  preset: TrendingThumbnailPreset,
  isVertical: boolean,
): void {
  const clean = sanitizeHeadlineText(text, 44);
  if (!clean) return;
  const isTamil = /[\u0B80-\u0BFF]/.test(clean);
  const displayHook = isTamil ? clean : clean.toUpperCase();
  const words = displayHook.split(/\s+/).filter(Boolean).slice(0, 4);
  const compact = words.join(' ');
  const fontFamily = isTamil
    ? '"Noto Sans Tamil", "DM Sans", sans-serif'
    : '"Bricolage Grotesque", "DM Sans", Impact, sans-serif';

  const maxW = width * (isVertical ? 0.88 : 0.86);
  let fontSize = Math.round(isVertical ? width * 0.115 : height * 0.15);
  const minFontSize = Math.round(isVertical ? width * 0.058 : height * 0.072);
  let lines: string[] = [compact];

  while (fontSize >= minFontSize) {
    ctx.font = `900 ${fontSize}px ${fontFamily}`;
    if (ctx.measureText(compact).width <= maxW) {
      lines = [compact];
      break;
    }
    if (words.length >= 2) {
      const mid = Math.ceil(words.length / 2);
      const l1 = words.slice(0, mid).join(' ');
      const l2 = words.slice(mid).join(' ');
      if (Math.max(ctx.measureText(l1).width, ctx.measureText(l2).width) <= maxW) {
        lines = [l1, l2];
        break;
      }
    }
    fontSize -= 4;
  }

  const lineH = fontSize * 1.12;
  const anchorY = isVertical
    ? height * (preset === 'clean-bold' ? 0.16 : 0.15)
    : height * (preset === 'clean-bold' ? 0.18 : 0.17);
  const tilt = preset === 'shock-comic' ? -0.05 : preset === 'vs-debate' ? -0.02 : 0;

  ctx.save();
  ctx.translate(width / 2, anchorY);
  if (tilt !== 0) ctx.rotate(tilt);
  ctx.font = `900 ${fontSize}px ${fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const strokeW = Math.max(10, Math.round(fontSize * 0.22));
  const shadowOff = Math.max(6, Math.round(fontSize * 0.085));

  for (let i = 0; i < lines.length; i++) {
    const ly = (i - (lines.length - 1) / 2) * lineH;
    const fillCol = i === 0 ? '#FFE033' : preset === 'shock-comic' ? '#FF3B30' : '#FFFFFF';

    ctx.strokeStyle = 'rgba(0, 0, 0, 0.92)';
    ctx.lineWidth = strokeW;
    ctx.strokeText(lines[i], shadowOff, ly + shadowOff, maxW);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.92)';
    ctx.fillText(lines[i], shadowOff, ly + shadowOff, maxW);

    ctx.strokeStyle = '#09090B';
    ctx.lineWidth = strokeW;
    ctx.strokeText(lines[i], 0, ly, maxW);

    ctx.fillStyle = fillCol;
    ctx.fillText(lines[i], 0, ly, maxW);
  }
  ctx.restore();
}

/**
 * Renders a high-CTR YouTube thumbnail in 16:9 (1280x720) or 9:16 (1080x1920)
 * with zoomed peak-emotion characters, bold outlined hook text, comic accents,
 * and zero clutter, timestamps, or debug labels.
 */
export function renderTrendingThumbnail(
  ctx: CanvasRenderingContext2D,
  project: Project,
  width: number,
  height: number,
  opts?: {
    preset?: TrendingThumbnailPreset;
    hookText?: string;
    scene?: Scene;
  },
): void {
  const isVertical = height > width;
  const preset: TrendingThumbnailPreset = opts?.preset || 'shock-comic';
  const scene = opts?.scene || selectPeakEmotionScene(project.scenes) || project.scenes[0];
  if (!scene) return;

  const fallbackHook =
    sanitizeHeadlineText(scene.headlineOverlay || project.title || '', 36) ||
    sanitizeSpokenAndCaptionText(scene.narration).split(/\s+/).slice(0, 3).join(' ');
  const hookText = sanitizeHeadlineText(opts?.hookText || fallbackHook, 44);

  ctx.save();
  const bgImg = getCachedImage(resolveSceneBackgroundUrl(scene));
  ctx.filter =
    preset === 'clean-bold'
      ? 'contrast(1.18) saturate(1.26) brightness(0.82)'
      : 'contrast(1.28) saturate(1.42) brightness(0.86)';
  if (bgImg) {
    const imgRatio = bgImg.naturalWidth / Math.max(1, bgImg.naturalHeight);
    const canvasRatio = width / Math.max(1, height);
    let drawW = width;
    let drawH = height;
    let drawX = 0;
    let drawY = 0;
    if (imgRatio > canvasRatio) {
      drawW = height * imgRatio;
      drawX = (width - drawW) / 2;
    } else {
      drawH = width / imgRatio;
      drawY = (height - drawH) / 2;
    }
    ctx.drawImage(bgImg, drawX, drawY, drawW, drawH);
  } else {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#1E293B');
    grad.addColorStop(1, '#0F172A');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.filter = 'none';

  if (preset === 'shock-comic') {
    ctx.save();
    ctx.globalAlpha = 0.56;
    drawRadialSpeedBurst(
      ctx,
      width * 0.5,
      height * 0.58,
      Math.hypot(width, height) * 0.72,
      20,
      'rgba(255, 200, 30, 0.78)',
      'rgba(220, 38, 38, 0.52)',
    );
    ctx.restore();
  } else if (preset === 'vs-debate') {
    ctx.save();
    ctx.globalAlpha = 0.62;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(width * 0.54, 0);
    ctx.lineTo(width * 0.44, height);
    ctx.lineTo(0, height);
    ctx.closePath();
    ctx.fillStyle = '#DC2626';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(width * 0.54, 0);
    ctx.lineTo(width, 0);
    ctx.lineTo(width, height);
    ctx.lineTo(width * 0.44, height);
    ctx.closePath();
    ctx.fillStyle = '#0284C7';
    ctx.fill();

    ctx.strokeStyle = '#FFE033';
    ctx.lineWidth = Math.max(8, width * 0.01);
    ctx.beginPath();
    ctx.moveTo(width * 0.54, 0);
    ctx.lineTo(width * 0.46, height * 0.48);
    ctx.lineTo(width * 0.53, height * 0.52);
    ctx.lineTo(width * 0.44, height);
    ctx.stroke();
    ctx.restore();
  }

  const vig = ctx.createRadialGradient(
    width * 0.5,
    height * 0.56,
    Math.min(width, height) * 0.25,
    width * 0.5,
    height * 0.56,
    Math.hypot(width, height) * 0.62,
  );
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, preset === 'clean-bold' ? 'rgba(0,0,0,0.68)' : 'rgba(0,0,0,0.52)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  const rawCastIds =
    scene.castIds && scene.castIds.length > 0
      ? scene.castIds
      : project.selectedCastIds || ['baker', 'messenger'];
  const castIds = resolveCanonicalCastMarks(project.selectedCastIds, project.scenes, rawCastIds).slice(0, 2);
  const zoomScale = isVertical ? 1.48 : 1.62;
  const drawH = Math.round(height * (isVertical ? 0.34 : 0.44) * zoomScale);
  const paired = resolvePairedListenerAction({
    speakerPose: scene.pose,
    speakerExpression: scene.expression,
    speakerVfx: resolveAutoVfx(scene.pose, scene.expression, scene.vfx),
    localTime: 0.4,
    isComedyConflict: true,
  });

  const rigCenterY = isVertical ? height * 0.99 : height * 1.12;
  for (let i = 0; i < castIds.length; i++) {
    const id = castIds[i];
    const rig = getVillageRig(id);
    if (!rig) continue;
    const isSpeaker = scene.speakerId === id || (!scene.speakerId && i === 0);
    const rigPose = isSpeaker ? mapScenePoseToRigPose(scene.pose) : paired.pose;
    const rigExpr = isSpeaker ? mapSceneExpressionToRigExpression(scene.expression) : paired.expression;
    const rigVfx = isSpeaker
      ? resolveAutoVfx(scene.pose, scene.expression, scene.vfx)
      : paired.vfx;
    const flipX = castIds.length >= 2 && i === 1;
    const rigImg = getRigFrameImage(
      rig,
      0.42,
      isSpeaker ? 'talk_wide' : 'talk_o',
      isSpeaker,
      flipX,
      rigPose,
      rigExpr,
      rigVfx,
    );
    if (!rigImg) continue;
    const geom = getRigGeometry(rig);
    const drawW = drawH * (geom.viewBoxWidth / geom.viewBoxHeight);
    const cx =
      castIds.length === 1
        ? width * 0.5
        : i === 0
          ? width * (isVertical ? 0.27 : 0.29)
          : width * (isVertical ? 0.73 : 0.71);
    const topY = rigCenterY - drawH * (geom.baselineY / geom.viewBoxHeight);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.48)';
    ctx.shadowBlur = Math.round(Math.min(width, height) * 0.03);
    ctx.drawImage(rigImg, cx - drawW / 2, topY, drawW, drawH);
    ctx.restore();
  }

  if (preset === 'shock-comic') {
    drawThumbImpactStar(
      ctx,
      width * 0.5,
      height * (isVertical ? 0.54 : 0.56),
      Math.min(width, height) * 0.13,
      Math.min(width, height) * 0.065,
      10,
      '#FFE033',
      '#DC2626',
    );
  } else if (preset === 'vs-debate') {
    drawThumbImpactStar(
      ctx,
      width * 0.5,
      height * (isVertical ? 0.55 : 0.56),
      Math.min(width, height) * 0.135,
      Math.min(width, height) * 0.095,
      8,
      '#FFE033',
      '#09090B',
    );
    ctx.save();
    ctx.font = `900 ${Math.round(Math.min(width, height) * 0.095)}px "Bricolage Grotesque", Impact, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#09090B';
    ctx.lineWidth = Math.max(8, Math.round(Math.min(width, height) * 0.02));
    ctx.strokeText('VS', width * 0.5, height * (isVertical ? 0.55 : 0.56));
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('VS', width * 0.5, height * (isVertical ? 0.55 : 0.56));
    ctx.restore();
  }

  const topGrad = ctx.createLinearGradient(0, 0, 0, height * 0.36);
  topGrad.addColorStop(0, 'rgba(0,0,0,0.68)');
  topGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, width, height * 0.36);

  drawThumbHookText(ctx, hookText, width, height, preset, isVertical);

  ctx.restore();
}
