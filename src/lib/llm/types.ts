export type LlmProviderId = 'ollama' | 'ollama-cloud' | 'gemini' | 'offline';

export type RouterMode = 'auto' | 'ollama' | 'gemini' | 'offline';

export type TaskKey = 'script' | 'storyboard' | 'visual';

export interface ModelConfig {
  provider: LlmProviderId;
  model: string;
}

export interface TaskSettings {
  temperature: number;
  maxTokens: number;
}

export interface RouterSettings {
  mode: RouterMode;
  routingMode: 'single' | 'per-task';
  singleModel: ModelConfig;
  fallbackModel: ModelConfig;
  tasks: Record<TaskKey, ModelConfig>;
  taskParams: Record<TaskKey, TaskSettings>;
  ollamaBaseUrl: string;
  useOllamaCloud: boolean;
  keepAlive: string;
  timeoutSec: number;
  autoFallbackToOffline: boolean;
  enableCache: boolean;
}

export interface GeminiModelPreset {
  id: string;
  label: string;
  badge: string;
  tier: 'free' | 'paid';
  paidOnly?: boolean;
  bestFor: string;
  approxInputPer1M: number; // USD estimate for UI estimator
  approxOutputPer1M: number; // USD estimate for UI estimator
  omitSamplingParams: boolean;
}

export interface OllamaModelPreset {
  id: string;
  label: string;
  parameterSize: string;
  heavyOnCpu: boolean;
  bestFor: string;
}

export interface OllamaModelInfo {
  name: string;
  parameterSize: string;
  family: string;
  quantization: string;
  sizeBytes: number;
  sizeLabel: string;
  loaded: boolean;
  heavyOnCpu: boolean;
  source: 'local' | 'cloud';
}

export interface OptimizationPreset {
  id: string;
  label: string;
  description: string;
  settingsPatch: Partial<RouterSettings>;
}

export interface LlmDiscoveryResponse {
  checkedAt: string;
  ollamaBaseUrl: string;
  ollamaReachable: boolean;
  ollamaError?: string;
  ollamaModels: OllamaModelInfo[];
  ollamaCloudConfigured: boolean;
  ollamaCloudReachable: boolean;
  ollamaCloudModels: OllamaModelInfo[];
  geminiConfigured: boolean;
}

export type HealthStatus = 'ready' | 'offline' | 'invalid-key' | 'rate-limited' | 'error';

export interface HealthCheckResult {
  key: string;
  label: string;
  provider: LlmProviderId;
  model: string;
  status: HealthStatus;
  latencyMs: number;
  warm: boolean;
  message: string;
}

export interface TokenCostEstimate {
  inputTokens: number;
  outputTokens: number;
  estimatedUsd: number;
  isFreeLocal: boolean;
  label: string;
}

export interface CachedStoryboardEntry {
  cacheKey: string;
  title?: string;
  provider: LlmProviderId;
  model: string;
  latencyMs: number;
  createdAt: string;
  scenes: unknown[];
}

export interface StoryboardRouterResult {
  provider: LlmProviderId;
  model: string;
  usedFallback: boolean;
  fallbackReason?: string;
  repairedJson?: boolean;
  latencyMs: number;
  cacheKey?: string;
  fromCache?: boolean;
  estimatedTokens?: TokenCostEstimate;
  title?: string;
  scenes: unknown[];
}
