import type {
  GeminiModelPreset,
  LlmProviderId,
  OllamaModelPreset,
  OptimizationPreset,
  RouterSettings,
  TokenCostEstimate,
} from './types.ts';

export const DEFAULT_OLLAMA_BASE_URL = 'http://127.0.0.1:11434';
export const OLLAMA_CLOUD_BASE_URL = 'https://ollama.com/api';

export const VALID_MODEL_ID_RE = /^[a-zA-Z0-9._:/-]{1,80}$/;

export const GEMINI_MODEL_PRESETS: GeminiModelPreset[] = [
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    badge: 'Fastest / Lowest Cost',
    tier: 'free',
    bestFor: 'Structured JSON, character casting & fast routing',
    approxInputPer1M: 0.1,
    approxOutputPer1M: 0.4,
    omitSamplingParams: false,
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    badge: 'Everyday Fast',
    tier: 'free',
    bestFor: 'Free-tier friendly scripts, dialogue & multimodal prompts',
    approxInputPer1M: 0.15,
    approxOutputPer1M: 0.6,
    omitSamplingParams: true,
  },
  {
    id: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash',
    badge: 'Balanced Flash',
    tier: 'free',
    bestFor: 'Balanced speed and creative scene direction',
    approxInputPer1M: 0.25,
    approxOutputPer1M: 1.0,
    omitSamplingParams: false,
  },
  {
    id: 'gemini-helium',
    label: 'Gemini Helium',
    badge: 'Default Intelligence',
    tier: 'free',
    bestFor: 'General-purpose scripts, rich dialogue & continuity',
    approxInputPer1M: 0.5,
    approxOutputPer1M: 2.0,
    omitSamplingParams: true,
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon',
    badge: 'Paid · High-Volume',
    tier: 'paid',
    paidOnly: true,
    bestFor: 'Complex multi-scene scripts & high-throughput storytelling',
    approxInputPer1M: 1.25,
    approxOutputPer1M: 5.0,
    omitSamplingParams: true,
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon',
    badge: 'Paid · Deep Reasoning',
    tier: 'paid',
    paidOnly: true,
    bestFor: 'Deep multi-character arcs & complex story planning',
    approxInputPer1M: 2.5,
    approxOutputPer1M: 10.0,
    omitSamplingParams: true,
  },
];

export const OLLAMA_MODEL_PRESETS: OllamaModelPreset[] = [
  {
    id: 'qwen2.5:3b-instruct',
    label: 'qwen2.5:3b-instruct',
    parameterSize: '3B',
    heavyOnCpu: false,
    bestFor: 'Fast CPU JSON & storyboard casting',
  },
  {
    id: 'llama3.2:3b',
    label: 'llama3.2:3b',
    parameterSize: '3B',
    heavyOnCpu: false,
    bestFor: 'Balanced local dialogue & script drafts',
  },
  {
    id: 'llama3.2:1b',
    label: 'llama3.2:1b',
    parameterSize: '1B',
    heavyOnCpu: false,
    bestFor: 'Ultra-light low-RAM laptops',
  },
  {
    id: 'qwen2.5-coder:7b',
    label: 'qwen2.5-coder:7b',
    parameterSize: '7B',
    heavyOnCpu: true,
    bestFor: 'Strict JSON formatting & visual prompts',
  },
  {
    id: 'gemma4:latest',
    label: 'gemma4:latest',
    parameterSize: '9B',
    heavyOnCpu: true,
    bestFor: 'Rich local character dialogue & narration',
  },
];

export const DEFAULT_ROUTER_SETTINGS: RouterSettings = {
  mode: 'auto',
  routingMode: 'per-task',
  singleModel: { provider: 'gemini', model: 'gemini-4-hydrogen' },
  fallbackModel: { provider: 'ollama', model: 'qwen2.5:3b-instruct' },
  tasks: {
    script: { provider: 'gemini', model: 'gemini-4-hydrogen' },
    storyboard: { provider: 'gemini', model: 'gemini-3.5-flash-lite' },
    visual: { provider: 'ollama', model: 'qwen2.5:3b-instruct' },
  },
  taskParams: {
    script: { temperature: 0.7, maxTokens: 1400 },
    storyboard: { temperature: 0.25, maxTokens: 1600 },
    visual: { temperature: 0.5, maxTokens: 900 },
  },
  ollamaBaseUrl: DEFAULT_OLLAMA_BASE_URL,
  useOllamaCloud: false,
  keepAlive: '5m',
  timeoutSec: 60,
  autoFallbackToOffline: true,
  enableCache: true,
};

export const OPTIMIZATION_PRESETS: OptimizationPreset[] = [
  {
    id: 'low-ram-cpu',
    label: 'Low-RAM / Fast CPU Local',
    description: '100% local & lightweight: qwen2.5:3b-instruct for JSON, llama3.2:3b for scripts.',
    settingsPatch: {
      mode: 'ollama',
      routingMode: 'per-task',
      singleModel: { provider: 'ollama', model: 'qwen2.5:3b-instruct' },
      fallbackModel: { provider: 'ollama', model: 'llama3.2:1b' },
      tasks: {
        script: { provider: 'ollama', model: 'llama3.2:3b' },
        storyboard: { provider: 'ollama', model: 'qwen2.5:3b-instruct' },
        visual: { provider: 'ollama', model: 'llama3.2:1b' },
      },
      keepAlive: '5m',
      timeoutSec: 90,
    },
  },
  {
    id: 'free-first-hybrid',
    label: 'Free-First Hybrid',
    description: 'Gemini 4 Hydrogen / 3.5 Flash-Lite primary with local Ollama fallback.',
    settingsPatch: {
      mode: 'auto',
      routingMode: 'per-task',
      singleModel: { provider: 'gemini', model: 'gemini-4-hydrogen' },
      fallbackModel: { provider: 'ollama', model: 'qwen2.5:3b-instruct' },
      tasks: {
        script: { provider: 'gemini', model: 'gemini-4-hydrogen' },
        storyboard: { provider: 'gemini', model: 'gemini-3.5-flash-lite' },
        visual: { provider: 'gemini', model: 'gemini-3.5-flash-lite' },
      },
      keepAlive: '5m',
      timeoutSec: 60,
    },
  },
  {
    id: 'best-quality',
    label: 'Best Quality Storyboard',
    description: 'Gemini Helium for scripts & dialogue, 3.5 Flash-Lite for crisp JSON formatting.',
    settingsPatch: {
      mode: 'gemini',
      routingMode: 'per-task',
      singleModel: { provider: 'gemini', model: 'gemini-helium' },
      fallbackModel: { provider: 'ollama', model: 'qwen2.5:3b-instruct' },
      tasks: {
        script: { provider: 'gemini', model: 'gemini-helium' },
        storyboard: { provider: 'gemini', model: 'gemini-3.5-flash-lite' },
        visual: { provider: 'gemini', model: 'gemini-4-hydrogen' },
      },
      timeoutSec: 60,
    },
  },
  {
    id: 'local-power',
    label: 'Local Power',
    description: 'Heavier local models: gemma4:latest for dialogue, qwen2.5-coder:7b for strict JSON.',
    settingsPatch: {
      mode: 'ollama',
      routingMode: 'per-task',
      singleModel: { provider: 'ollama', model: 'qwen2.5-coder:7b' },
      fallbackModel: { provider: 'ollama', model: 'qwen2.5:3b-instruct' },
      tasks: {
        script: { provider: 'ollama', model: 'gemma4:latest' },
        storyboard: { provider: 'ollama', model: 'qwen2.5-coder:7b' },
        visual: { provider: 'ollama', model: 'qwen2.5-coder:7b' },
      },
      keepAlive: '10m',
      timeoutSec: 120,
    },
  },
];

export function isGeminiSamplingRestricted(modelId: string): boolean {
  const lower = modelId.trim().toLowerCase();
  return lower.startsWith('gemini-4') || lower.includes('helium');
}

export function isHeavyLocalModel(modelName: string, parameterSize?: string): boolean {
  if (parameterSize) {
    const match = parameterSize.match(/(\d+(?:\.\d+)?)\s*([BMK])/i);
    if (match) {
      const value = Number(match[1]);
      const unit = match[2].toUpperCase();
      if (unit === 'B') return value > 4;
      if (unit === 'M' || unit === 'K') return false;
    }
  }
  const lower = modelName.toLowerCase();
  const sizeHint = lower.match(/(?::|-|_)(\d+(?:\.\d+)?)b(?:\b|[-_])/);
  if (sizeHint) {
    return Number(sizeHint[1]) > 4;
  }
  if (lower.includes('gemma4') || lower.includes('70b') || lower.includes('32b') || lower.includes('14b') || lower.includes('8b') || lower.includes('7b')) {
    return true;
  }
  return false;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  const mb = bytes / (1024 * 1024);
  return `${Math.round(mb)} MB`;
}

export function estimateTokensAndCost(
  promptText: string,
  provider: LlmProviderId,
  modelId: string,
  targetDurationSec = 30,
): TokenCostEstimate {
  const sceneCount = targetDurationSec <= 30 ? 5 : targetDurationSec <= 60 ? 8 : 14;
  const inputTokens = Math.max(280, Math.ceil((promptText.length + 1400) / 4));
  const outputTokens = sceneCount * 165;

  if (provider === 'ollama' || provider === 'offline') {
    return {
      inputTokens,
      outputTokens,
      estimatedUsd: 0,
      isFreeLocal: true,
      label: provider === 'offline' ? 'Offline · $0' : `Local $0 · ~${inputTokens + outputTokens} tok`,
    };
  }

  if (provider === 'ollama-cloud') {
    return {
      inputTokens,
      outputTokens,
      estimatedUsd: 0,
      isFreeLocal: false,
      label: `Cloud Ollama · ~${inputTokens + outputTokens} tok`,
    };
  }

  const preset = GEMINI_MODEL_PRESETS.find((p) => p.id === modelId);
  const inRate = preset?.approxInputPer1M ?? 0.3;
  const outRate = preset?.approxOutputPer1M ?? 1.2;
  const estimatedUsd =
    (inputTokens / 1_000_000) * inRate + (outputTokens / 1_000_000) * outRate;

  const usdLabel =
    estimatedUsd < 0.001 ? '<$0.001' : `~$${estimatedUsd.toFixed(4)}`;

  return {
    inputTokens,
    outputTokens,
    estimatedUsd,
    isFreeLocal: false,
    label: `~${inputTokens} in / ~${outputTokens} out tok (${usdLabel})`,
  };
}
