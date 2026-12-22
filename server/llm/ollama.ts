import {
  DEFAULT_OLLAMA_BASE_URL,
  formatBytes,
  isHeavyLocalModel,
  OLLAMA_CLOUD_BASE_URL,
  VALID_MODEL_ID_RE,
} from '../../src/lib/llm/presets.ts';
import type { HealthStatus, OllamaModelInfo } from '../../src/lib/llm/types.ts';

const ALLOWED_LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

export function validateLocalOllamaUrl(rawUrl?: string): { ok: true; url: string } | { ok: false; error: string } {
  const candidate = (rawUrl || process.env.OLLAMA_BASE_URL || DEFAULT_OLLAMA_BASE_URL).trim();
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, error: 'Invalid Ollama URL format. Use http://127.0.0.1:11434.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Ollama URL must start with http:// or https://.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (host === '169.254.169.254' || host.endsWith('.internal')) {
    return { ok: false, error: 'Blocked internal metadata host.' };
  }

  if (!ALLOWED_LOCAL_HOSTS.has(host)) {
    return {
      ok: false,
      error: 'Custom local Ollama URL must point to localhost / 127.0.0.1 / [::1]. Use Ollama Cloud mode for ollama.com.',
    };
  }

  // Strip trailing slashes and any accidental /api suffix
  const cleanPath = parsed.pathname.replace(/\/+$/, '').replace(/\/api$/, '');
  const normalized = `${parsed.protocol}//${parsed.host}${cleanPath}`;
  return { ok: true, url: normalized };
}

export function isOllamaCloudConfigured(): boolean {
  return Boolean((process.env.OLLAMA_API_KEY || '').trim());
}

export interface OllamaCallResult {
  text: string;
  latencyMs: number;
  model: string;
  truncated?: boolean;
}

export class LlmAdapterError extends Error {
  status: HealthStatus;
  retryable: boolean;

  constructor(message: string, status: HealthStatus, retryable = false) {
    super(message);
    this.name = 'LlmAdapterError';
    this.status = status;
    this.retryable = retryable;
  }
}

interface RawOllamaTag {
  name?: string;
  size?: number;
  details?: {
    parameter_size?: string;
    family?: string;
    quantization_level?: string;
  };
}

interface RawOllamaPsModel {
  name?: string;
  model?: string;
}

export async function discoverOllamaModels(opts: {
  source: 'local' | 'cloud';
  baseUrl?: string;
  timeoutMs?: number;
}): Promise<{
  reachable: boolean;
  baseUrl: string;
  models: OllamaModelInfo[];
  error?: string;
}> {
  const timeoutMs = opts.timeoutMs ?? 2500;

  let baseUrl = OLLAMA_CLOUD_BASE_URL;
  const headers: Record<string, string> = {};

  if (opts.source === 'local') {
    const validated = validateLocalOllamaUrl(opts.baseUrl);
    if (!validated.ok) {
      return { reachable: false, baseUrl: DEFAULT_OLLAMA_BASE_URL, models: [], error: validated.error };
    }
    baseUrl = `${validated.url}/api`;
  } else {
    const apiKey = (process.env.OLLAMA_API_KEY || '').trim();
    if (!apiKey) {
      return {
        reachable: false,
        baseUrl: OLLAMA_CLOUD_BASE_URL,
        models: [],
        error: 'OLLAMA_API_KEY is not configured in .env.local.',
      };
    }
    headers['Authorization'] = `Bearer ${apiKey}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const [tagsRes, psRes] = await Promise.all([
      fetch(`${baseUrl}/tags`, { headers, signal: controller.signal }),
      opts.source === 'local'
        ? fetch(`${baseUrl}/ps`, { headers, signal: controller.signal }).catch(() => null)
        : Promise.resolve(null),
    ]);
    clearTimeout(timer);

    if (!tagsRes.ok) {
      const statusMsg =
        tagsRes.status === 401 || tagsRes.status === 403
          ? 'Invalid OLLAMA_API_KEY for Ollama Cloud.'
          : `Ollama returned HTTP ${tagsRes.status}.`;
      return { reachable: false, baseUrl, models: [], error: statusMsg };
    }

    const tagsData = (await tagsRes.json()) as { models?: RawOllamaTag[] };
    const loadedNames = new Set<string>();
    if (psRes && psRes.ok) {
      try {
        const psData = (await psRes.json()) as { models?: RawOllamaPsModel[] };
        for (const item of psData.models || []) {
          if (item.name) loadedNames.add(item.name);
          if (item.model) loadedNames.add(item.model);
        }
      } catch {
        // ignore /api/ps parse issues
      }
    }

    const models: OllamaModelInfo[] = (tagsData.models || [])
      .map((m) => {
        const name = (m.name || '').trim();
        if (!name) return null;
        const paramSize = m.details?.parameter_size || '';
        const sizeBytes = Number(m.size || 0);
        return {
          name,
          parameterSize: paramSize || '—',
          family: m.details?.family || '—',
          quantization: m.details?.quantization_level || '—',
          sizeBytes,
          sizeLabel: formatBytes(sizeBytes),
          loaded: loadedNames.has(name),
          heavyOnCpu: opts.source === 'local' ? isHeavyLocalModel(name, paramSize) : false,
          source: opts.source,
        } satisfies OllamaModelInfo;
      })
      .filter((m): m is OllamaModelInfo => m !== null)
      .sort((a, b) => Number(b.loaded) - Number(a.loaded) || a.name.localeCompare(b.name));

    return { reachable: true, baseUrl, models };
  } catch (err) {
    clearTimeout(timer);
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      reachable: false,
      baseUrl,
      models: [],
      error: isAbort
        ? `Connection timed out reaching ${baseUrl}.`
        : opts.source === 'local'
          ? `Ollama is offline at ${baseUrl.replace(/\/api$/, '')}. Start "ollama serve" locally.`
          : 'Could not reach Ollama Cloud (https://ollama.com/api).',
    };
  }
}

export async function callOllamaChat(params: {
  source: 'local' | 'cloud';
  baseUrl?: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  jsonMode?: boolean;
  temperature?: number;
  maxTokens?: number;
  keepAlive?: string;
  timeoutSec?: number;
}): Promise<OllamaCallResult> {
  const model = params.model.trim();
  if (!VALID_MODEL_ID_RE.test(model)) {
    throw new LlmAdapterError(`Invalid Ollama model ID "${model}".`, 'error', false);
  }

  let endpoint = `${OLLAMA_CLOUD_BASE_URL}/chat`;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };

  if (params.source === 'local') {
    const validated = validateLocalOllamaUrl(params.baseUrl);
    if (!validated.ok) {
      throw new LlmAdapterError(validated.error, 'offline', false);
    }
    endpoint = `${validated.url}/api/chat`;
  } else {
    const apiKey = (process.env.OLLAMA_API_KEY || '').trim();
    if (!apiKey) {
      throw new LlmAdapterError(
        'OLLAMA_API_KEY is missing in .env.local for Ollama Cloud.',
        'invalid-key',
        false,
      );
    }
    headers['Authorization'] = `Bearer ${apiKey}`;
  }

  const timeoutMs = Math.max(5, Math.min(240, Number(params.timeoutSec) || 60)) * 1000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startTs = Date.now();

  const body: Record<string, unknown> = {
    model,
    stream: false,
    messages: [
      { role: 'system', content: params.systemPrompt },
      { role: 'user', content: params.userPrompt },
    ],
    options: {
      ...(Number.isFinite(params.temperature) ? { temperature: Math.max(0, Math.min(1.5, params.temperature!)) } : {}),
      num_predict: Number.isFinite(params.maxTokens)
        ? Math.max(64, Math.min(4096, Math.round(params.maxTokens!)))
        : params.jsonMode
          ? 2048
          : 1024,
    },
  };
  if (params.jsonMode) {
    body.format = 'json';
  }
  if (params.source === 'local' && params.keepAlive && /^[0-9]+[smhd]$/.test(params.keepAlive.trim())) {
    body.keep_alive = params.keepAlive.trim();
  }

  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      if (resp.status === 401 || resp.status === 403) {
        throw new LlmAdapterError(
          `Ollama authentication failed (HTTP ${resp.status}). Check OLLAMA_API_KEY.`,
          'invalid-key',
          false,
        );
      }
      if (resp.status === 429) {
        throw new LlmAdapterError('Ollama rate limit reached (HTTP 429).', 'rate-limited', true);
      }
      if (resp.status === 404) {
        throw new LlmAdapterError(
          `Ollama model "${model}" is not installed. Run "ollama pull ${model}".`,
          'error',
          false,
        );
      }
      throw new LlmAdapterError(
        `Ollama HTTP ${resp.status} for "${model}": ${errText.slice(0, 140)}`.trim(),
        'error',
        resp.status >= 500,
      );
    }

    const data = (await resp.json()) as { message?: { content?: string }; done_reason?: string };
    const text = (data.message?.content || '').trim();
    const truncated = data.done_reason === 'length';
    if (!text) {
      throw new LlmAdapterError(`Ollama model "${model}" returned an empty response.`, 'error', true);
    }
    if (truncated) {
      console.warn(`[ollama] Response from "${model}" hit token limit (done_reason=length).`);
    }
    return { text, latencyMs: Date.now() - startTs, model, truncated };
  } catch (err) {
    clearTimeout(timer);
    if (err instanceof LlmAdapterError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new LlmAdapterError(
        `Ollama "${model}" timed out after ${Math.round(timeoutMs / 1000)}s.`,
        'offline',
        true,
      );
    }
    throw new LlmAdapterError(
      `Local Ollama is not reachable for "${model}". Ensure "ollama serve" is running.`,
      'offline',
      false,
    );
  }
}
