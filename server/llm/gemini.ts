import { GoogleGenAI } from '@google/genai';
import {
  isGeminiSamplingRestricted,
  VALID_MODEL_ID_RE,
} from '../../src/lib/llm/presets.ts';
import { LlmAdapterError } from './ollama.ts';

export function isGeminiConfigured(): boolean {
  return Boolean((process.env.GEMINI_API_KEY || '').trim());
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new LlmAdapterError(
      'GEMINI_API_KEY is not configured in .env.local or Settings > Secrets.',
      'invalid-key',
      false,
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function classifyGeminiError(err: unknown, model: string): LlmAdapterError {
  const rawMsg = err instanceof Error ? err.message : String(err || 'Gemini request failed.');
  const lower = rawMsg.toLowerCase();

  if (
    lower.includes('api key') ||
    lower.includes('api_key') ||
    lower.includes('401') ||
    lower.includes('403') ||
    lower.includes('unauthenticated') ||
    lower.includes('permission denied')
  ) {
    return new LlmAdapterError(
      'Gemini API key was rejected or lacks access to this model.',
      'invalid-key',
      false,
    );
  }
  if (
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit') ||
    lower.includes('quota')
  ) {
    return new LlmAdapterError(
      `Gemini quota or rate limit hit for "${model}" (HTTP 429). Falling back if available.`,
      'rate-limited',
      true,
    );
  }
  if (lower.includes('402') || lower.includes('billing') || lower.includes('paid')) {
    return new LlmAdapterError(
      `"${model}" requires a billing-enabled Gemini API key.`,
      'invalid-key',
      false,
    );
  }
  if (lower.includes('timeout') || lower.includes('aborted') || lower.includes('enotfound') || lower.includes('econnreset')) {
    return new LlmAdapterError(`Network/timeout calling Gemini "${model}".`, 'offline', true);
  }
  return new LlmAdapterError(`Gemini "${model}" error: ${rawMsg.slice(0, 180)}`, 'error', false);
}

export async function callGeminiInteraction(params: {
  model: string;
  systemPrompt: string;
  userPrompt: string;
  jsonSchema?: Record<string, unknown>;
  temperature?: number;
  maxTokens?: number;
  timeoutSec?: number;
}): Promise<{ text: string; latencyMs: number; model: string }> {
  const model = params.model.trim();
  if (!VALID_MODEL_ID_RE.test(model)) {
    throw new LlmAdapterError(`Invalid Gemini model ID "${model}".`, 'error', false);
  }

  const ai = getGeminiClient();
  const startTs = Date.now();
  const timeoutMs = Math.max(5, Math.min(180, Number(params.timeoutSec) || 60)) * 1000;

  const generationConfig: Record<string, unknown> = {};
  if (!isGeminiSamplingRestricted(model) && Number.isFinite(params.temperature)) {
    generationConfig.temperature = Math.max(0, Math.min(2, params.temperature!));
  }
  if (Number.isFinite(params.maxTokens)) {
    generationConfig.max_output_tokens = Math.max(64, Math.min(8192, Math.round(params.maxTokens!)));
  }

  const request: Record<string, unknown> = {
    model,
    input: params.userPrompt,
    system_instruction: params.systemPrompt,
    store: false,
  };

  if (Object.keys(generationConfig).length > 0) {
    request.generation_config = generationConfig;
  }

  if (params.jsonSchema) {
    request.response_format = {
      type: 'text',
      mime_type: 'application/json',
      schema: params.jsonSchema,
    };
  }

  try {
    const interactionPromise = ai.interactions.create(
      request as unknown as Parameters<typeof ai.interactions.create>[0],
    );
    const timeoutPromise = new Promise<never>((_, reject) => {
      const id = setTimeout(() => {
        clearTimeout(id);
        reject(new Error(`Gemini request timeout after ${Math.round(timeoutMs / 1000)}s`));
      }, timeoutMs);
    });

    const interaction = await Promise.race([interactionPromise, timeoutPromise]);
    const typed = interaction as unknown as {
      output_text?: string;
      outputs?: Array<{ type?: string; text?: string }>;
    };
    const text = (
      typed.output_text ||
      (Array.isArray(typed.outputs)
        ? typed.outputs
            .filter((o) => o && typeof o.text === 'string')
            .map((o) => o.text)
            .join('\n')
        : '') ||
      ''
    ).trim();

    if (!text) {
      throw new LlmAdapterError(`Gemini "${model}" returned an empty response.`, 'error', true);
    }

    return { text, latencyMs: Date.now() - startTs, model };
  } catch (err) {
    if (err instanceof LlmAdapterError) throw err;
    throw classifyGeminiError(err, model);
  }
}
