import {
  DEFAULT_OLLAMA_BASE_URL,
  DEFAULT_ROUTER_SETTINGS,
  VALID_MODEL_ID_RE,
} from '../../src/lib/llm/presets.ts';
import type {
  HealthCheckResult,
  LlmDiscoveryResponse,
  LlmProviderId,
  ModelConfig,
  RouterSettings,
  TaskKey,
} from '../../src/lib/llm/types.ts';
import { callGeminiInteraction, isGeminiConfigured } from './gemini.ts';
import {
  callOllamaChat,
  discoverOllamaModels,
  isOllamaCloudConfigured,
  LlmAdapterError,
} from './ollama.ts';

function sanitizeModelConfig(raw: unknown, fallback: ModelConfig): ModelConfig {
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Record<string, unknown>;
  const providerRaw = String(obj.provider || fallback.provider);
  const provider: LlmProviderId =
    providerRaw === 'ollama' ||
    providerRaw === 'ollama-cloud' ||
    providerRaw === 'gemini' ||
    providerRaw === 'offline'
      ? providerRaw
      : fallback.provider;
  const modelRaw = String(obj.model || fallback.model).trim();
  const model = VALID_MODEL_ID_RE.test(modelRaw) ? modelRaw : fallback.model;
  return { provider, model };
}

export function sanitizeRouterSettings(raw: unknown): RouterSettings {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Partial<RouterSettings>;
  const modeRaw = String(input.mode || DEFAULT_ROUTER_SETTINGS.mode);
  const mode: RouterSettings['mode'] =
    modeRaw === 'auto' || modeRaw === 'ollama' || modeRaw === 'gemini' || modeRaw === 'offline'
      ? modeRaw
      : DEFAULT_ROUTER_SETTINGS.mode;
  const routingMode: RouterSettings['routingMode'] =
    input.routingMode === 'single' ? 'single' : 'per-task';

  const clampTemp = (v: unknown, def: number) =>
    Number.isFinite(Number(v)) ? Math.max(0, Math.min(1.5, Number(v))) : def;
  const clampMax = (v: unknown, def: number) =>
    Number.isFinite(Number(v)) ? Math.max(128, Math.min(4096, Math.round(Number(v)))) : def;

  return {
    mode,
    routingMode,
    singleModel: sanitizeModelConfig(input.singleModel, DEFAULT_ROUTER_SETTINGS.singleModel),
    fallbackModel: sanitizeModelConfig(input.fallbackModel, DEFAULT_ROUTER_SETTINGS.fallbackModel),
    tasks: {
      script: sanitizeModelConfig(input.tasks?.script, DEFAULT_ROUTER_SETTINGS.tasks.script),
      storyboard: sanitizeModelConfig(input.tasks?.storyboard, DEFAULT_ROUTER_SETTINGS.tasks.storyboard),
      visual: sanitizeModelConfig(input.tasks?.visual, DEFAULT_ROUTER_SETTINGS.tasks.visual),
    },
    taskParams: {
      script: {
        temperature: clampTemp(input.taskParams?.script?.temperature, DEFAULT_ROUTER_SETTINGS.taskParams.script.temperature),
        maxTokens: clampMax(input.taskParams?.script?.maxTokens, DEFAULT_ROUTER_SETTINGS.taskParams.script.maxTokens),
      },
      storyboard: {
        temperature: clampTemp(input.taskParams?.storyboard?.temperature, DEFAULT_ROUTER_SETTINGS.taskParams.storyboard.temperature),
        maxTokens: clampMax(input.taskParams?.storyboard?.maxTokens, DEFAULT_ROUTER_SETTINGS.taskParams.storyboard.maxTokens),
      },
      visual: {
        temperature: clampTemp(input.taskParams?.visual?.temperature, DEFAULT_ROUTER_SETTINGS.taskParams.visual.temperature),
        maxTokens: clampMax(input.taskParams?.visual?.maxTokens, DEFAULT_ROUTER_SETTINGS.taskParams.visual.maxTokens),
      },
    },
    ollamaBaseUrl:
      typeof input.ollamaBaseUrl === 'string' && input.ollamaBaseUrl.trim()
        ? input.ollamaBaseUrl.trim()
        : process.env.OLLAMA_BASE_URL || DEFAULT_OLLAMA_BASE_URL,
    useOllamaCloud: Boolean(input.useOllamaCloud),
    keepAlive:
      typeof input.keepAlive === 'string' && /^[0-9]+[smhd]$/.test(input.keepAlive.trim())
        ? input.keepAlive.trim()
        : '5m',
    timeoutSec: Number.isFinite(Number(input.timeoutSec))
      ? Math.max(10, Math.min(240, Math.round(Number(input.timeoutSec))))
      : 60,
    autoFallbackToOffline:
      typeof input.autoFallbackToOffline === 'boolean' ? input.autoFallbackToOffline : true,
    enableCache: typeof input.enableCache === 'boolean' ? input.enableCache : true,
  };
}

export function getGeminiStoryboardModel(): string {
  const configured = (process.env.GEMINI_STORYBOARD_MODEL || '').trim();
  return configured && VALID_MODEL_ID_RE.test(configured) ? configured : 'gemini-3.5-flash-lite';
}

export function getGeminiFallbackModel(): string {
  const configured = (process.env.GEMINI_FALLBACK_MODEL || '').trim();
  return configured && VALID_MODEL_ID_RE.test(configured) ? configured : 'gemini-4-hydrogen';
}

export function resolveTaskModel(settings: RouterSettings, task: TaskKey): ModelConfig {
  if (settings.mode === 'offline') {
    return { provider: 'offline', model: 'rule-based-parser' };
  }
  const chosen =
    settings.routingMode === 'single' ? settings.singleModel : settings.tasks[task];

  if (settings.mode === 'ollama' && chosen.provider === 'gemini') {
    return settings.fallbackModel.provider === 'ollama' || settings.fallbackModel.provider === 'ollama-cloud'
      ? settings.fallbackModel
      : { provider: 'ollama', model: process.env.OLLAMA_MODEL || 'qwen2.5:3b-instruct' };
  }
  if (settings.mode === 'gemini' && (chosen.provider === 'ollama' || chosen.provider === 'ollama-cloud')) {
    return {
      provider: 'gemini',
      model: task === 'storyboard' ? getGeminiStoryboardModel() : getGeminiFallbackModel(),
    };
  }
  return chosen;
}

export function buildCandidateChain(settings: RouterSettings, task: TaskKey): ModelConfig[] {
  const primary = resolveTaskModel(settings, task);
  if (primary.provider === 'offline') return [primary];

  const candidates: ModelConfig[] = [primary];

  const pushUnique = (cfg: ModelConfig) => {
    if (cfg.provider === 'offline') return;
    if (settings.mode === 'ollama' && cfg.provider === 'gemini') return;
    if (settings.mode === 'gemini' && (cfg.provider === 'ollama' || cfg.provider === 'ollama-cloud')) return;
    if (cfg.provider === 'ollama-cloud' && !settings.useOllamaCloud && !isOllamaCloudConfigured()) return;
    if (!candidates.some((c) => c.provider === cfg.provider && c.model === cfg.model)) {
      candidates.push(cfg);
    }
  };

  pushUnique(settings.fallbackModel);

  if (settings.mode === 'auto') {
    // Ensure a cross-provider backup exists in hybrid auto mode
    if (primary.provider === 'gemini') {
      pushUnique({ provider: 'ollama', model: process.env.OLLAMA_MODEL || 'qwen2.5:3b-instruct' });
    } else if (isGeminiConfigured()) {
      pushUnique({ provider: 'gemini', model: getGeminiStoryboardModel() });
    }
  }

  return candidates;
}

async function invokeSingleModel(params: {
  config: ModelConfig;
  settings: RouterSettings;
  task: TaskKey;
  systemPrompt: string;
  userPrompt: string;
  jsonMode?: boolean;
  jsonSchema?: Record<string, unknown>;
}): Promise<{ text: string; latencyMs: number; provider: LlmProviderId; model: string }> {
  const taskParams = params.settings.taskParams[params.task];
  if (params.config.provider === 'gemini') {
    const res = await callGeminiInteraction({
      model: params.config.model,
      systemPrompt: params.systemPrompt,
      userPrompt: params.userPrompt,
      jsonSchema: params.jsonMode ? params.jsonSchema : undefined,
      temperature: taskParams.temperature,
      maxTokens: taskParams.maxTokens,
      timeoutSec: params.settings.timeoutSec,
    });
    return { ...res, provider: 'gemini' };
  }

  if (params.config.provider === 'ollama' || params.config.provider === 'ollama-cloud') {
    const res = await callOllamaChat({
      source: params.config.provider === 'ollama-cloud' ? 'cloud' : 'local',
      baseUrl: params.settings.ollamaBaseUrl,
      model: params.config.model,
      systemPrompt: params.systemPrompt,
      userPrompt: params.userPrompt,
      jsonMode: params.jsonMode,
      temperature: taskParams.temperature,
      maxTokens: taskParams.maxTokens,
      keepAlive: params.settings.keepAlive,
      timeoutSec: params.settings.timeoutSec,
    });
    return { ...res, provider: params.config.provider };
  }

  throw new LlmAdapterError('Offline mode selected.', 'offline', false);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runWithFallback(params: {
  settings: RouterSettings;
  task: TaskKey;
  systemPrompt: string;
  userPrompt: string;
  jsonMode?: boolean;
  jsonSchema?: Record<string, unknown>;
}): Promise<{
  text: string;
  provider: LlmProviderId;
  model: string;
  latencyMs: number;
  usedFallback: boolean;
  fallbackReason?: string;
}> {
  const chain = buildCandidateChain(params.settings, params.task);
  if (chain.length === 0 || chain[0].provider === 'offline') {
    throw new LlmAdapterError('Offline mode is active.', 'offline', false);
  }

  const reasons: string[] = [];

  for (let i = 0; i < chain.length; i++) {
    const candidate = chain[i];
    const maxAttempts = i === 0 ? 2 : 1; // Retry primary once with backoff

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const result = await invokeSingleModel({
          config: candidate,
          settings: params.settings,
          task: params.task,
          systemPrompt: params.systemPrompt,
          userPrompt: params.userPrompt,
          jsonMode: params.jsonMode,
          jsonSchema: params.jsonSchema,
        });
        return {
          ...result,
          usedFallback: i > 0,
          fallbackReason: i > 0 ? reasons.join(' | ') : undefined,
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Request failed.';
        const retryable = err instanceof LlmAdapterError ? err.retryable : false;

        if (attempt < maxAttempts && retryable) {
          await sleep(450 * attempt);
          continue;
        }
        reasons.push(`${candidate.provider}:${candidate.model} (${message})`);
        break;
      }
    }
  }

  throw new LlmAdapterError(
    `All configured models failed: ${reasons.join(' · ')}`,
    'offline',
    false,
  );
}

export async function discoverAllModels(params: {
  ollamaBaseUrl?: string;
  useOllamaCloud?: boolean;
}): Promise<LlmDiscoveryResponse> {
  const cloudConfigured = isOllamaCloudConfigured();
  const [local, cloud] = await Promise.all([
    discoverOllamaModels({ source: 'local', baseUrl: params.ollamaBaseUrl, timeoutMs: 2200 }),
    cloudConfigured && params.useOllamaCloud !== false
      ? discoverOllamaModels({ source: 'cloud', timeoutMs: 3000 })
      : Promise.resolve({ reachable: false, baseUrl: 'https://ollama.com/api', models: [] }),
  ]);

  return {
    checkedAt: new Date().toISOString(),
    ollamaBaseUrl: local.baseUrl.replace(/\/api$/, ''),
    ollamaReachable: local.reachable,
    ollamaError: local.error,
    ollamaModels: local.models,
    ollamaCloudConfigured: cloudConfigured,
    ollamaCloudReachable: cloud.reachable,
    ollamaCloudModels: cloud.models,
    geminiConfigured: isGeminiConfigured(),
  };
}

export async function pingSelectedModels(settingsRaw: unknown): Promise<{
  checkedAt: string;
  results: HealthCheckResult[];
}> {
  const settings = sanitizeRouterSettings(settingsRaw);
  const discovery = await discoverAllModels({
    ollamaBaseUrl: settings.ollamaBaseUrl,
    useOllamaCloud: settings.useOllamaCloud,
  });
  const warmLocalSet = new Set(
    discovery.ollamaModels.filter((m) => m.loaded).map((m) => m.name),
  );

  const targets: Array<{ key: string; label: string; config: ModelConfig }> = [];
  if (settings.routingMode === 'single') {
    targets.push({ key: 'single', label: 'Primary Model', config: settings.singleModel });
  } else {
    targets.push({ key: 'script', label: 'Script & Dialogue', config: settings.tasks.script });
    targets.push({ key: 'storyboard', label: 'Storyboard JSON', config: settings.tasks.storyboard });
    targets.push({ key: 'visual', label: 'Visual Prompts', config: settings.tasks.visual });
  }
  targets.push({ key: 'fallback', label: 'Fallback Model', config: settings.fallbackModel });

  // Deduplicate identical provider+model pings to save quota & time
  const cache = new Map<string, Omit<HealthCheckResult, 'key' | 'label'>>();

  const results: HealthCheckResult[] = [];
  for (const target of targets) {
    const cacheId = `${target.config.provider}:${target.config.model}`;
    const existing = cache.get(cacheId);
    if (existing) {
      results.push({ key: target.key, label: target.label, ...existing });
      continue;
    }

    if (target.config.provider === 'offline') {
      const entry: Omit<HealthCheckResult, 'key' | 'label'> = {
        provider: 'offline',
        model: 'rule-based-parser',
        status: 'ready',
        latencyMs: 0,
        warm: true,
        message: 'Deterministic local parser ready.',
      };
      cache.set(cacheId, entry);
      results.push({ key: target.key, label: target.label, ...entry });
      continue;
    }

    const startTs = Date.now();
    try {
      const res = await invokeSingleModel({
        config: target.config,
        settings: { ...settings, timeoutSec: Math.min(25, settings.timeoutSec) },
        task: 'storyboard',
        systemPrompt: 'Reply with a single word: OK',
        userPrompt: 'Ping',
        jsonMode: false,
      });
      const warm =
        target.config.provider === 'ollama' ? warmLocalSet.has(target.config.model) : true;
      const entry: Omit<HealthCheckResult, 'key' | 'label'> = {
        provider: target.config.provider,
        model: target.config.model,
        status: 'ready',
        latencyMs: res.latencyMs,
        warm,
        message:
          target.config.provider === 'ollama'
            ? warm
              ? 'Warm in RAM/VRAM'
              : 'Ready (loaded now)'
            : `OK (${res.text.slice(0, 18)})`,
      };
      cache.set(cacheId, entry);
      results.push({ key: target.key, label: target.label, ...entry });
    } catch (err) {
      const status = err instanceof LlmAdapterError ? err.status : 'error';
      const msg = err instanceof Error ? err.message : 'Ping failed.';
      const entry: Omit<HealthCheckResult, 'key' | 'label'> = {
        provider: target.config.provider,
        model: target.config.model,
        status,
        latencyMs: Date.now() - startTs,
        warm: target.config.provider === 'ollama' ? warmLocalSet.has(target.config.model) : false,
        message: msg,
      };
      cache.set(cacheId, entry);
      results.push({ key: target.key, label: target.label, ...entry });
    }
  }

  return { checkedAt: new Date().toISOString(), results };
}
