import { DEFAULT_ROUTER_SETTINGS } from './presets.ts';
import type { CachedStoryboardEntry, RouterSettings } from './types.ts';

const ROUTER_SETTINGS_KEY = 'stickman_llm_router_settings_v1';
const STORYBOARD_CACHE_KEY = 'stickman_storyboard_cache_v1';
const MAX_CACHE_ENTRIES = 16;

export function loadRouterSettings(): RouterSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_ROUTER_SETTINGS };
  try {
    const raw = localStorage.getItem(ROUTER_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_ROUTER_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<RouterSettings>;
    return {
      ...DEFAULT_ROUTER_SETTINGS,
      ...parsed,
      singleModel: {
        ...DEFAULT_ROUTER_SETTINGS.singleModel,
        ...(parsed.singleModel || {}),
      },
      fallbackModel: {
        ...DEFAULT_ROUTER_SETTINGS.fallbackModel,
        ...(parsed.fallbackModel || {}),
      },
      tasks: {
        script: { ...DEFAULT_ROUTER_SETTINGS.tasks.script, ...(parsed.tasks?.script || {}) },
        storyboard: { ...DEFAULT_ROUTER_SETTINGS.tasks.storyboard, ...(parsed.tasks?.storyboard || {}) },
        visual: { ...DEFAULT_ROUTER_SETTINGS.tasks.visual, ...(parsed.tasks?.visual || {}) },
      },
      taskParams: {
        script: { ...DEFAULT_ROUTER_SETTINGS.taskParams.script, ...(parsed.taskParams?.script || {}) },
        storyboard: { ...DEFAULT_ROUTER_SETTINGS.taskParams.storyboard, ...(parsed.taskParams?.storyboard || {}) },
        visual: { ...DEFAULT_ROUTER_SETTINGS.taskParams.visual, ...(parsed.taskParams?.visual || {}) },
      },
    };
  } catch {
    return { ...DEFAULT_ROUTER_SETTINGS };
  }
}

export function saveRouterSettings(settings: RouterSettings): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ROUTER_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota errors
  }
}

export function computeSimpleHash(input: string): string {
  let hash = 5381;
  for (let i = 0; i < input.length; i++) {
    hash = ((hash << 5) + hash) ^ input.charCodeAt(i);
  }
  return (hash >>> 0).toString(36);
}

export function buildStoryboardCacheKey(params: {
  topic: string;
  script: string;
  aspectRatio: string;
  targetDurationSec: number;
  selectedCastIds: string[];
  modelSignature: string;
}): string {
  const payload = JSON.stringify({
    t: params.topic.trim(),
    s: params.script.trim(),
    a: params.aspectRatio,
    d: params.targetDurationSec,
    c: [...params.selectedCastIds].sort(),
    m: params.modelSignature,
  });
  return `sb_${computeSimpleHash(payload)}`;
}

function readCacheMap(): Record<string, CachedStoryboardEntry> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(STORYBOARD_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, CachedStoryboardEntry>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function getCachedStoryboard(cacheKey: string): CachedStoryboardEntry | null {
  const map = readCacheMap();
  return map[cacheKey] || null;
}

export function setCachedStoryboard(entry: CachedStoryboardEntry): void {
  if (typeof window === 'undefined') return;
  try {
    const map = readCacheMap();
    map[entry.cacheKey] = entry;
    const keys = Object.keys(map).sort((a, b) =>
      String(map[b].createdAt).localeCompare(String(map[a].createdAt)),
    );
    const trimmed: Record<string, CachedStoryboardEntry> = {};
    for (const k of keys.slice(0, MAX_CACHE_ENTRIES)) {
      trimmed[k] = map[k];
    }
    localStorage.setItem(STORYBOARD_CACHE_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
}

export function clearStoryboardCache(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(STORYBOARD_CACHE_KEY);
  } catch {
    // ignore
  }
}
