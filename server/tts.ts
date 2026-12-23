import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import { GoogleGenAI } from '@google/genai';
import { EdgeTTS } from 'node-edge-tts';
import type { Scene, WordTiming } from '../src/shared/types.ts';
import { estimateWordTimings, sanitizeSpokenAndCaptionText } from '../src/shared/subtitles.ts';
import {
  buildMouthEnvelopeFromPcm,
  type MouthEnvelopeSample,
  type SkitDocument,
  type VoiceDocument,
  type VoiceLine,
  type VoiceWord,
} from '../src/shared/skit.ts';
import { findPythonBinary } from './doctor.ts';
import { getCharacterLibrary } from './characters.ts';
import { OUTPUTS_DIR, sanitizeFilename, SCRIPTS_DIR, TEMP_TTS_DIR } from './paths.ts';

const execFileAsync = promisify(execFile);

const VALID_RATE_RE = /^[+-]?\d{1,2}%$/;
const VALID_PITCH_RE = /^[+-]?\d{1,2}Hz$/i;
const VALID_VOICE_RE = /^[a-zA-Z]{2,3}-[a-zA-Z0-9]{2,4}(?:-[a-zA-Z0-9]+)?Neural$/;
const EDGE_TRUSTED_TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4';
const EDGE_VOICES_URL = `https://speech.platform.bing.com/consumer/speech/synthesize/readaloud/voices/list?trustedclienttoken=${EDGE_TRUSTED_TOKEN}`;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function voiceLocale(voice: string): string {
  const parts = voice.split('-');
  return parts.length >= 2 ? `${parts[0]}-${parts[1]}` : 'en-US';
}

function normalizeRate(rate: string): string {
  const trimmed = rate.trim();
  if (!trimmed || trimmed === '0%' || trimmed === '+0%' || trimmed === '-0%') {
    return 'default';
  }
  return trimmed;
}

function normalizePitch(pitch?: string): string {
  const trimmed = (pitch || '').trim();
  if (!trimmed || !VALID_PITCH_RE.test(trimmed)) return 'default';
  const num = Number(trimmed.replace(/Hz$/i, ''));
  if (!Number.isFinite(num) || num === 0) return 'default';
  const clamped = Math.max(-50, Math.min(50, Math.round(num)));
  return `${clamped > 0 ? '+' : ''}${clamped}Hz`;
}

async function probeAudioDuration(filePath: string): Promise<number | null> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath],
      { timeout: 6000, windowsHide: true },
    );
    const val = Number(stdout.trim());
    return Number.isFinite(val) && val > 0 ? Number(val.toFixed(3)) : null;
  } catch {
    return null;
  }
}

const MIN_VALID_MP3_BYTES = 100;
const EDGE_TTS_ATTEMPT_TIMEOUT_MS = 25000;
const EDGE_TTS_MIN_INTERVAL_MS = 1200;
const EDGE_TTS_CACHE_MAX_ENTRIES = 120;
const RATE_LIMIT_ERROR_RE = /429|rate.?limit/i;
const TRANSIENT_TTS_ERROR_RE =
  /429|502|503|504|rate.?limit|timeout|timed out|ECONNRESET|ECONNREFUSED|EAI_AGAIN|ETIMEDOUT|ENOTFOUND|socket hang up|fetch failed|websocket|1006|1011|1013|closed before turn\.end|NoAudioReceived|empty audio/i;
const TAMIL_SCRIPT_RE = /[\u0B80-\u0BFF]/;

let edgeTtsQueue: Promise<unknown> = Promise.resolve();
let lastEdgeTtsCompletedAt = 0;
let edgeTtsCooldownUntil = 0;

interface CachedEdgeTtsResult {
  audioBuf: Buffer;
  wordTimings: WordTiming[];
  durationSec: number;
}

const edgeTtsMemoryCache = new Map<string, CachedEdgeTtsResult>();

function computeEdgeTtsCacheKey(params: {
  text: string;
  voice: string;
  rate: string;
  pitch: string;
}): string {
  return crypto
    .createHash('sha256')
    .update(
      [params.voice, normalizeRate(params.rate), normalizePitch(params.pitch), params.text.trim()].join('|'),
      'utf-8',
    )
    .digest('hex');
}

function getCachedEdgeTts(key: string): CachedEdgeTtsResult | undefined {
  const hit = edgeTtsMemoryCache.get(key);
  if (!hit) return undefined;
  // Refresh insertion order for simple LRU eviction
  edgeTtsMemoryCache.delete(key);
  edgeTtsMemoryCache.set(key, hit);
  return hit;
}

function setCachedEdgeTts(key: string, value: CachedEdgeTtsResult): void {
  if (edgeTtsMemoryCache.has(key)) {
    edgeTtsMemoryCache.delete(key);
  } else if (edgeTtsMemoryCache.size >= EDGE_TTS_CACHE_MAX_ENTRIES) {
    const oldestKey = edgeTtsMemoryCache.keys().next().value;
    if (oldestKey) edgeTtsMemoryCache.delete(oldestKey);
  }
  edgeTtsMemoryCache.set(key, value);
}

function writeBufferAtomically(outMp3: string, audioBuf: Buffer): void {
  const tmpPath = `${outMp3}.tmp`;
  try {
    fs.writeFileSync(tmpPath, audioBuf);
    const stat = fs.statSync(tmpPath);
    if (stat.size < MIN_VALID_MP3_BYTES) {
      throw new Error(`Written TTS audio file is empty (${stat.size} bytes).`);
    }
    fs.renameSync(tmpPath, outMp3);
  } catch (writeErr) {
    removeFileQuietly(tmpPath);
    throw writeErr;
  }
}

export function getEdgeTtsRetryDelayMs(attempt: number, isRateLimit: boolean, randomVal = Math.random()): number {
  const jitter = Math.floor(randomVal * 400);
  if (isRateLimit) {
    const baseMs = Math.min(12000, 2000 * Math.pow(2, Math.max(0, attempt - 1)));
    return baseMs + jitter;
  }
  const baseMs = Math.min(6000, 800 * Math.pow(2, Math.max(0, attempt - 1)));
  return baseMs + jitter;
}

function runSerializedEdgeTts<T>(fn: () => Promise<T>): Promise<T> {
  const next = edgeTtsQueue.then(async () => {
    const now = Date.now();
    const minIntervalWait = Math.max(0, lastEdgeTtsCompletedAt + EDGE_TTS_MIN_INTERVAL_MS - now);
    const cooldownWait = Math.max(0, edgeTtsCooldownUntil - now);
    const waitMs = Math.max(minIntervalWait, cooldownWait);
    if (waitMs > 0) {
      await sleep(waitMs);
    }
    try {
      return await fn();
    } finally {
      lastEdgeTtsCompletedAt = Date.now();
    }
  });
  // Keep queue chain alive even if a single call rejects
  edgeTtsQueue = next.catch(() => undefined);
  return next;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`${label} timed out after ${Math.round(timeoutMs / 1000)}s.`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function removeFileQuietly(filePath?: string): void {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // ignore cleanup failures
  }
}

function formatTtsErrorMessage(err: unknown, voice: string, attempts: number): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (/429|rate.?limit/i.test(raw)) {
    return `Microsoft Edge TTS rate limit reached for voice "${voice}" after ${attempts} attempt(s). Wait 15-30 seconds and retry. (${raw})`;
  }
  if (/timed out|timeout|ETIMEDOUT/i.test(raw)) {
    return `Microsoft Edge TTS timed out for voice "${voice}" after ${attempts} attempt(s). Check internet connectivity or retry with shorter narration. (${raw})`;
  }
  if (/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|fetch failed/i.test(raw)) {
    return `Network error connecting to Microsoft Edge TTS for voice "${voice}" after ${attempts} attempt(s). Check network/firewall settings. (${raw})`;
  }
  if (/NoAudioReceived|empty audio/i.test(raw)) {
    return `Microsoft Edge TTS returned empty audio for voice "${voice}". Verify the text contains speakable characters and retry.`;
  }
  return `Microsoft Edge TTS failed for voice "${voice}" after ${attempts} attempt(s): ${raw}`;
}

async function synthesizeViaNodeEdgeTtsOnce(params: {
  text: string;
  voice: string;
  rate: string;
  pitch: string;
  outMp3?: string;
}): Promise<{ audioBuf: Buffer; wordTimings: WordTiming[]; durationSec: number }> {
  const tts = new EdgeTTS({
    voice: params.voice,
    lang: voiceLocale(params.voice),
    rate: normalizeRate(params.rate),
    pitch: normalizePitch(params.pitch),
    outputFormat: 'audio-24khz-48kbitrate-mono-mp3',
    saveSubtitles: true,
    timeout: 20000,
  });

  const audioChunks: Buffer[] = [];
  const wordTimings: WordTiming[] = [];

  await withTimeout(
    (async () => {
      for await (const chunk of tts.streamAudio(params.text)) {
        if (Buffer.isBuffer(chunk)) {
          audioChunks.push(chunk);
        } else if (chunk && typeof chunk === 'object' && 'part' in chunk) {
          const word = String(chunk.part || '').trim();
          const startSec = Math.max(0, Number(chunk.start || 0) / 1000);
          const rawEndSec = Number(chunk.end || 0) / 1000;
          const endSec = Math.max(startSec + 0.05, rawEndSec);
          if (word) {
            wordTimings.push({
              word,
              startSec: Number(startSec.toFixed(3)),
              endSec: Number(endSec.toFixed(3)),
            });
          }
        }
      }
    })(),
    EDGE_TTS_ATTEMPT_TIMEOUT_MS,
    `Edge TTS (${params.voice})`,
  );

  if (audioChunks.length === 0) {
    throw new Error('Microsoft Edge TTS returned empty audio stream.');
  }

  const audioBuf = Buffer.concat(audioChunks);
  if (audioBuf.length < MIN_VALID_MP3_BYTES) {
    throw new Error(`Microsoft Edge TTS returned empty audio payload (${audioBuf.length} bytes).`);
  }

  if (params.outMp3) {
    const tmpPath = `${params.outMp3}.tmp`;
    try {
      fs.writeFileSync(tmpPath, audioBuf);
      const stat = fs.statSync(tmpPath);
      if (stat.size < MIN_VALID_MP3_BYTES) {
        throw new Error(`Written TTS audio file is empty (${stat.size} bytes).`);
      }
      fs.renameSync(tmpPath, params.outMp3);
    } catch (writeErr) {
      removeFileQuietly(tmpPath);
      throw writeErr;
    }
  }

  const durationSec =
    wordTimings.length > 0
      ? Number((Math.max(...wordTimings.map((w) => w.endSec)) + 0.35).toFixed(3))
      : 0;

  return { audioBuf, wordTimings, durationSec };
}

async function synthesizeViaNodeEdgeTts(params: {
  text: string;
  voice: string;
  rate: string;
  pitch: string;
  outMp3?: string;
}): Promise<{ audioBuf: Buffer; wordTimings: WordTiming[]; durationSec: number }> {
  const cacheKey = computeEdgeTtsCacheKey(params);
  const cached = getCachedEdgeTts(cacheKey);
  if (cached) {
    if (params.outMp3) {
      writeBufferAtomically(params.outMp3, cached.audioBuf);
    }
    return cached;
  }

  return runSerializedEdgeTts(async () => {
    // Re-check cache after waiting in queue in case an earlier identical request populated it
    const cachedAfterWait = getCachedEdgeTts(cacheKey);
    if (cachedAfterWait) {
      if (params.outMp3) {
        writeBufferAtomically(params.outMp3, cachedAfterWait.audioBuf);
      }
      return cachedAfterWait;
    }

    const maxAttempts = 4;
    let lastErr: unknown;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const res = await synthesizeViaNodeEdgeTtsOnce(params);
        edgeTtsCooldownUntil = 0;
        setCachedEdgeTts(cacheKey, res);
        return res;
      } catch (err) {
        lastErr = err;
        removeFileQuietly(params.outMp3);
        const msg = err instanceof Error ? err.message : String(err);
        const isTransient = TRANSIENT_TTS_ERROR_RE.test(msg);
        const isRateLimit = RATE_LIMIT_ERROR_RE.test(msg);
        if (isRateLimit) {
          const cooldownMs = getEdgeTtsRetryDelayMs(attempt, true);
          edgeTtsCooldownUntil = Math.max(edgeTtsCooldownUntil, Date.now() + cooldownMs);
        }
        if (!isTransient || attempt === maxAttempts) {
          throw new Error(formatTtsErrorMessage(err, params.voice, attempt), { cause: err });
        }
        const delayMs = getEdgeTtsRetryDelayMs(attempt, isRateLimit);
        await sleep(delayMs);
      }
    }
    throw new Error(formatTtsErrorMessage(lastErr, params.voice, maxAttempts));
  });
}

function runPythonHelper(
  payload: { text: string; voice: string; rate: string; outMp3: string },
  pythonCmd: string,
): Promise<{ ok: boolean; wordTimings?: WordTiming[]; durationSec?: number; error?: string }> {
  return new Promise((resolve) => {
    const helperPath = path.join(SCRIPTS_DIR, 'edge_tts_helper.py');
    const child = execFile(
      pythonCmd,
      [helperPath],
      { timeout: 30000, maxBuffer: 2 * 1024 * 1024, windowsHide: true },
      (err, stdout, stderr) => {
        if (err && !stdout.trim()) {
          resolve({ ok: false, error: stderr.trim() || err.message });
          return;
        }
        try {
          const parsed = JSON.parse(stdout.trim());
          resolve(parsed);
        } catch {
          resolve({ ok: false, error: stderr.trim() || stdout.trim() || 'edge-tts helper returned invalid JSON.' });
        }
      },
    );
    child.stdin?.write(JSON.stringify(payload));
    child.stdin?.end();
  });
}

let cachedAllVoices: Array<{ id: string; label: string; locale: string }> | null = null;
let voicesFetchedAt = 0;

interface RawEdgeVoice {
  ShortName?: string;
  Locale?: string;
  Gender?: string;
}

export async function getAvailableEdgeVoices(
  localeFilter = 'en',
): Promise<Array<{ id: string; label: string; locale: string }>> {
  const now = Date.now();
  if (!cachedAllVoices || now - voicesFetchedAt >= 1000 * 60 * 60) {
    const resp = await fetch(EDGE_VOICES_URL, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0',
      },
    });
    if (!resp.ok) {
      throw new Error(`Failed to fetch Microsoft Edge voices (HTTP ${resp.status}).`);
    }
    const voices = (await resp.json()) as RawEdgeVoice[];
    const formatted = voices
      .filter((v) => v.ShortName && v.Locale && VALID_VOICE_RE.test(v.ShortName))
      .map((v) => {
        const shortName = v.ShortName as string;
        const cleanName = shortName
          .replace(/^[a-z]{2,3}-[A-Z0-9]{2,4}-/, '')
          .replace(/Neural$/, '');
        return {
          id: shortName,
          label: `${cleanName} (${v.Gender || 'Neural'})`,
          locale: v.Locale as string,
        };
      })
      .sort((a, b) => a.locale.localeCompare(b.locale) || a.label.localeCompare(b.label));

    if (formatted.length > 0) {
      cachedAllVoices = formatted;
      voicesFetchedAt = now;
    }
  }

  const all = cachedAllVoices || [];
  const normalized = localeFilter.trim().toLowerCase();
  if (!normalized || normalized === 'all') {
    return all;
  }
  const prefix = normalized.includes('-') ? normalized : `${normalized}-`;
  return all.filter((v) => v.locale.toLowerCase().startsWith(prefix));
}

const SAMPLE_TEXT_BY_LANG: Record<string, string> = {
  en: 'Hello! This is how your explainer narration will sound.',
  es: '¡Hola! Así sonará la narración de tu video explicativo.',
  fr: 'Bonjour ! Voici comment sonnera votre narration.',
  de: 'Hallo! So klingt die Erzählstimme für dein Erklärvideo.',
  it: 'Ciao! Ecco come suonerà la voce del tuo video.',
  pt: 'Olá! É assim que a narração do seu vídeo vai soar.',
  hi: 'नमस्ते! आपके एक्सप्लेनर वीडियो की आवाज़ ऐसी सुनाई देगी।',
  ja: 'こんにちは！解説動画のナレーションはこのように聞こえます。',
  ko: '안녕하세요! 설명 영상의 내레이션이 이렇게 들립니다.',
  zh: '你好！这就是你的解说视频配音效果。',
  ar: 'مرحباً! هكذا سيبدو صوت التعليق في الفيديو الخاص بك.',
  ru: 'Привет! Так будет звучать озвучка вашего видео.',
  nl: 'Hallo! Zo klinkt de stem voor jouw uitlegvideo.',
  ta: 'வணக்கம்! இது உங்கள் தமிழ் குரல் மாதிரி.',
};

function getDefaultEdgeVoice(): string {
  const configured = (process.env.EDGE_TTS_VOICE || '').trim();
  return VALID_VOICE_RE.test(configured) ? configured : 'en-US-AndrewNeural';
}

export async function synthesizeVoicePreview(params: {
  voice: string;
  rate: string;
  pitch?: string;
  text?: string;
}): Promise<{ audioDataUrl: string; voice: string; pitch: string; rate: string }> {
  const safeVoice = VALID_VOICE_RE.test(params.voice) ? params.voice : getDefaultEdgeVoice();
  const safeRate = VALID_RATE_RE.test(params.rate) ? params.rate : '+0%';
  const safePitch = normalizePitch(params.pitch);
  const langPrefix = safeVoice.slice(0, 2).toLowerCase();
  const sampleText =
    params.text?.trim().slice(0, 140) ||
    SAMPLE_TEXT_BY_LANG[langPrefix] ||
    SAMPLE_TEXT_BY_LANG.en;

  const res = await synthesizeViaNodeEdgeTts({
    text: sampleText,
    voice: safeVoice,
    rate: safeRate,
    pitch: safePitch,
  });

  return {
    audioDataUrl: `data:audio/mpeg;base64,${res.audioBuf.toString('base64')}`,
    voice: safeVoice,
    rate: safeRate,
    pitch: safePitch === 'default' ? '+0Hz' : safePitch,
  };
}

export async function synthesizeScenesWithEdgeTts(params: {
  scenes: Scene[];
  voice: string;
  rate: string;
  pitch?: string;
}): Promise<{
  engine: 'node-edge-tts' | 'python-edge-tts';
  results: Array<{ sceneId: string; audioUrl: string; audioFilename: string; durationSec: number; wordTimings: WordTiming[] }>;
}> {
  fs.mkdirSync(TEMP_TTS_DIR, { recursive: true });
  const defaultVoice = VALID_VOICE_RE.test(params.voice) ? params.voice : getDefaultEdgeVoice();
  const safeRate = VALID_RATE_RE.test(params.rate) ? params.rate : '+0%';
  const safePitch = normalizePitch(params.pitch);

  let engineUsed: 'node-edge-tts' | 'python-edge-tts' = 'node-edge-tts';
  const results: Array<{
    sceneId: string;
    audioUrl: string;
    audioFilename: string;
    durationSec: number;
    wordTimings: WordTiming[];
  }> = [];

  for (let i = 0; i < params.scenes.length; i++) {
    const scene = params.scenes[i];
    const text = sanitizeSpokenAndCaptionText(scene.narration);

    // Bypass TTS when a custom uploaded audio file (.mp3 / .wav) is already attached
    if (
      scene.audioFilename &&
      /^custom_/i.test(scene.audioFilename) &&
      fs.existsSync(path.join(TEMP_TTS_DIR, scene.audioFilename))
    ) {
      const customPath = path.join(TEMP_TTS_DIR, scene.audioFilename);
      const probedCustom = await probeAudioDuration(customPath);
      const customDur = Number(Math.max(0.5, probedCustom ?? scene.durationSec).toFixed(2));
      results.push({
        sceneId: scene.id,
        audioUrl: scene.audioUrl || `/api/tts/audio/${encodeURIComponent(scene.audioFilename)}`,
        audioFilename: scene.audioFilename,
        durationSec: customDur,
        wordTimings:
          scene.wordTimings && scene.wordTimings.length > 0
            ? scene.wordTimings
            : estimateWordTimings(text || scene.headlineOverlay || 'Custom audio', customDur),
      });
      continue;
    }

    if (!text) continue;

    // Support Village Cast speakerId -> character's assigned Edge TTS voice
    const villageCast = getCharacterLibrary().characters;
    const villageSpeakerVoice =
      scene.speakerId && scene.speakerId !== 'narrator'
        ? villageCast.find((c) => c.id === scene.speakerId && c.voice && VALID_VOICE_RE.test(c.voice))?.voice
        : undefined;
    // Support per-character voice override for group or duo dialogue scenes
    const groupVoice =
      scene.layout === 'group' && Array.isArray(scene.characters)
        ? scene.characters.find((c) => c.isSpeaking && c.voice && VALID_VOICE_RE.test(c.voice))?.voice
        : undefined;
    const duoVoice =
      scene.layout === 'duo' &&
      scene.activeSpeaker === 'right' &&
      scene.secondVoice &&
      VALID_VOICE_RE.test(scene.secondVoice)
        ? scene.secondVoice
        : undefined;
    const resolvedCastVoice = villageSpeakerVoice || groupVoice || duoVoice;
    const textIsTamil = TAMIL_SCRIPT_RE.test(text);
    const defaultIsTamil = defaultVoice.toLowerCase().startsWith('ta-');
    const castVoiceIsTamil = Boolean(resolvedCastVoice?.toLowerCase().startsWith('ta-'));
    const sceneVoice =
      textIsTamil && !castVoiceIsTamil
        ? defaultIsTamil
          ? defaultVoice
          : 'ta-IN-ValluvarNeural'
        : resolvedCastVoice || defaultVoice;

    const filename = sanitizeFilename(`tts_${Date.now()}_${i + 1}_${scene.id.slice(-6)}.mp3`);
    const outMp3 = path.join(TEMP_TTS_DIR, filename);

    let wordTimings: WordTiming[];
    let rawDurationSec: number;

    try {
      const nodeRes = await synthesizeViaNodeEdgeTts({
        text,
        voice: sceneVoice,
        rate: safeRate,
        pitch: safePitch,
        outMp3,
      });
      wordTimings = nodeRes.wordTimings;
      rawDurationSec = nodeRes.durationSec;
      engineUsed = 'node-edge-tts';
    } catch (nodeErr) {
      // Optional fallback to local Python edge-tts CLI if installed
      const pythonFound = await findPythonBinary();
      if (!pythonFound) {
        const msg = nodeErr instanceof Error ? nodeErr.message : String(nodeErr);
        throw new Error(`Microsoft Edge TTS synthesis failed on scene ${i + 1}: ${msg}`, { cause: nodeErr });
      }
      const pyRes = await runPythonHelper(
        { text, voice: sceneVoice, rate: safeRate, outMp3 },
        pythonFound.cmd,
      );
      if (!pyRes.ok) {
        const nodeMsg = nodeErr instanceof Error ? nodeErr.message : String(nodeErr);
        throw new Error(
          `Microsoft Edge TTS failed on scene ${i + 1} (${nodeMsg}). Python fallback also unavailable: ${pyRes.error || 'not installed'}.`,
          { cause: nodeErr },
        );
      }
      wordTimings = pyRes.wordTimings || [];
      rawDurationSec = pyRes.durationSec || 0;
      engineUsed = 'python-edge-tts';
    }

    if (!fs.existsSync(outMp3) || fs.statSync(outMp3).size < MIN_VALID_MP3_BYTES) {
      removeFileQuietly(outMp3);
      throw new Error(
        `TTS synthesis produced empty or missing audio for scene ${i + 1} (${sceneVoice}). Refusing to proceed to FFmpeg.`,
      );
    }

    const probed = await probeAudioDuration(outMp3);
    const durationSec = Number(
      Math.max(1.5, probed ?? (rawDurationSec > 0 ? rawDurationSec : scene.durationSec)).toFixed(2),
    );
    const finalTimings =
      wordTimings.length > 0 ? wordTimings : estimateWordTimings(text, durationSec);

    results.push({
      sceneId: scene.id,
      audioUrl: `/api/tts/audio/${encodeURIComponent(filename)}`,
      audioFilename: filename,
      durationSec,
      wordTimings: finalTimings,
    });
  }

  return { engine: engineUsed, results };
}

// ── Decoupled Skit Voice Pack (SHA-256 Cache + Lip-Sync Envelope) ────────────

// Module-scope client for Gemini TTS (v1beta required for gemini-3.8-flash-lite-tts)
let cachedAudioAi: GoogleGenAI | null = null;
function getAudioAiClient(): GoogleGenAI | null {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key) return null;
  if (!cachedAudioAi) {
    cachedAudioAi = new GoogleGenAI({
      apiKey: key,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAudioAi;
}

export function computeVoiceCacheKey(params: {
  provider: 'edge-tts' | 'gemini-tts';
  voiceId: string;
  rate?: string;
  pitch?: string;
  actingNote?: string;
  line: string;
}): string {
  const payload = [
    params.provider,
    params.voiceId.trim(),
    (params.rate || '+0%').trim(),
    (params.pitch || '+0Hz').trim(),
    (params.actingNote || '').trim(),
    params.line.trim(),
  ].join('|');
  return crypto.createHash('sha256').update(payload, 'utf-8').digest('hex');
}

async function synthesizeViaGeminiTts(params: {
  text: string;
  voiceId: string;
  language: string;
  actingNote?: string;
  outWav: string;
}): Promise<{ durationSec: number; wordTimings: WordTiming[] }> {
  const client = getAudioAiClient();
  if (!client) {
    throw new Error('GEMINI_API_KEY is not configured for gemini-tts slot.');
  }

  const request = {
    model: 'gemini-3.8-flash-lite-tts',
    input: [
      {
        type: 'text',
        text: params.text,
        ...(params.actingNote
          ? {
              annotations: [
                {
                  type: 'speech_metadata',
                  style: params.actingNote,
                },
              ],
            }
          : {}),
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [
        {
          language: params.language || 'ta-IN',
          voice: params.voiceId || 'Kore',
        },
      ],
    },
    store: false,
  };

  const interaction = (await client.interactions.create(
    request as unknown as Parameters<typeof client.interactions.create>[0],
  )) as unknown as { output_audio?: { data?: string } };

  const b64 = interaction.output_audio?.data;
  if (!b64) {
    throw new Error('Gemini TTS returned empty audio data.');
  }
  const wavBuf = Buffer.from(b64, 'base64');
  if (wavBuf.length < MIN_VALID_MP3_BYTES) {
    throw new Error(`Gemini TTS returned unexpectedly small WAV payload (${wavBuf.length} bytes).`);
  }
  const tmpWav = `${params.outWav}.tmp`;
  fs.writeFileSync(tmpWav, wavBuf);
  fs.renameSync(tmpWav, params.outWav);

  const probed = await probeAudioDuration(params.outWav);
  const durationSec = probed ?? Math.max(1.2, params.text.split(/\s+/).length * 0.42);
  return {
    durationSec,
    wordTimings: estimateWordTimings(params.text, durationSec),
  };
}

async function trimSilenceAndMeasure(
  inputPath: string,
  outputPath: string,
): Promise<{ durationMs: number; leadTrimMs: number; tailTrimMs: number }> {
  const beforeSec = (await probeAudioDuration(inputPath)) ?? 0;
  const tmpTrim = `${outputPath}.trim.wav`;
  try {
    // Detect leading/trailing silence conservatively to avoid clipping soft Tamil consonants
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-v',
        'error',
        '-i',
        inputPath,
        '-af',
        'silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.04,areverse,silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.06,areverse',
        '-ar',
        '24000',
        '-ac',
        '1',
        '-c:a',
        'pcm_s16le',
        tmpTrim,
      ],
      { timeout: 15000, windowsHide: true },
    );

    const afterSec = (await probeAudioDuration(tmpTrim)) ?? 0;
    if (afterSec >= 0.35 && fs.existsSync(tmpTrim) && fs.statSync(tmpTrim).size > 256) {
      // Measure approximate lead trim by running start-only trim
      const tmpLead = `${outputPath}.lead.wav`;
      let leadTrimMs = 0;
      try {
        await execFileAsync(
          'ffmpeg',
          [
            '-y',
            '-v',
            'error',
            '-i',
            inputPath,
            '-af',
            'silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.04',
            '-ar',
            '24000',
            '-ac',
            '1',
            '-c:a',
            'pcm_s16le',
            tmpLead,
          ],
          { timeout: 10000, windowsHide: true },
        );
        const leadAfter = (await probeAudioDuration(tmpLead)) ?? beforeSec;
        leadTrimMs = Math.max(0, Math.round((beforeSec - leadAfter) * 1000));
      } catch {
        leadTrimMs = 0;
      } finally {
        removeFileQuietly(tmpLead);
      }

      fs.renameSync(tmpTrim, outputPath);
      const totalTrimMs = Math.max(0, Math.round((beforeSec - afterSec) * 1000));
      const tailTrimMs = Math.max(0, totalTrimMs - leadTrimMs);
      return {
        durationMs: Math.max(300, Math.round(afterSec * 1000)),
        leadTrimMs,
        tailTrimMs,
      };
    }
  } catch {
    // Fall back to keeping untrimmed audio if silenceremove fails
  } finally {
    removeFileQuietly(tmpTrim);
  }

  // Fallback: copy/transcode raw audio to 24kHz mono WAV
  await execFileAsync(
    'ffmpeg',
    ['-y', '-v', 'error', '-i', inputPath, '-ar', '24000', '-ac', '1', '-c:a', 'pcm_s16le', outputPath],
    { timeout: 15000, windowsHide: true },
  );
  const finalSec = (await probeAudioDuration(outputPath)) ?? beforeSec;
  return {
    durationMs: Math.max(300, Math.round(finalSec * 1000)),
    leadTrimMs: 0,
    tailTrimMs: 0,
  };
}

async function extractMouthEnvelope(audioPath: string): Promise<MouthEnvelopeSample[]> {
  const sampleRate = 24000;
  try {
    const { stdout } = await execFileAsync(
      'ffmpeg',
      ['-v', 'error', '-i', audioPath, '-f', 's16le', '-ac', '1', '-ar', String(sampleRate), 'pipe:1'],
      { encoding: 'buffer', maxBuffer: 20 * 1024 * 1024, timeout: 15000, windowsHide: true },
    );
    const buf = stdout as unknown as Buffer;
    const alignedLen = buf.length - (buf.length % 2);
    if (alignedLen <= 0) return [{ tMs: 0, state: 'closed', amp: 0 }];
    const pcm16 = new Int16Array(buf.buffer, buf.byteOffset, alignedLen / 2);
    return buildMouthEnvelopeFromPcm(pcm16, sampleRate, 40);
  } catch {
    return [{ tMs: 0, state: 'closed', amp: 0 }];
  }
}

export async function synthesizeSkitVoicePack(
  skit: SkitDocument,
  options?: { forceRefresh?: boolean; skipSynthesisIfMissing?: boolean },
): Promise<{ voice: VoiceDocument; voiceJsonPath: string; synthesizedCount: number; cachedCount: number }> {
  const safeSkitId = sanitizeFilename(skit.meta.id);
  const skitOutDir = path.join(OUTPUTS_DIR, safeSkitId);
  const voiceDir = path.join(skitOutDir, 'voice');
  fs.mkdirSync(voiceDir, { recursive: true });

  const voiceJsonPath = path.join(skitOutDir, 'voice.json');
  const existingVoice: VoiceDocument | null = fs.existsSync(voiceJsonPath)
    ? (JSON.parse(fs.readFileSync(voiceJsonPath, 'utf-8')) as VoiceDocument)
    : null;
  const existingByKey = new Map<string, VoiceLine>(
    (existingVoice?.lines || []).map((l) => [l.cacheKey, l]),
  );

  const castMap = new Map(skit.cast.map((c) => [c.id, c]));
  const lines: VoiceLine[] = [];
  let synthesizedCount = 0;
  let cachedCount = 0;

  for (let i = 0; i < skit.beats.length; i++) {
    const beat = skit.beats[i];
    const spokenLine = sanitizeSpokenAndCaptionText(beat.line) || beat.line.trim();
    const castMember = castMap.get(beat.speaker);
    const provider: 'edge-tts' | 'gemini-tts' =
      castMember?.voice.provider === 'gemini-tts' ? 'gemini-tts' : 'edge-tts';
    const voiceId =
      castMember?.voice.voiceId ||
      (skit.meta.language.toLowerCase().startsWith('ta') ? 'ta-IN-ValluvarNeural' : getDefaultEdgeVoice());
    const rate = castMember?.voice.rate || '+0%';
    const pitch = castMember?.voice.pitch || '+0Hz';
    const actingNote = beat.actingNote || castMember?.voice.actingStyle || '';

    const cacheKey = computeVoiceCacheKey({
      provider,
      voiceId,
      rate,
      pitch,
      actingNote,
      line: spokenLine,
    });

    const cachedWav = path.join(voiceDir, `${cacheKey}.wav`);
    const cachedRelPath = path.relative(process.cwd(), cachedWav).replace(/\\/g, '/');

    if (!options?.forceRefresh && fs.existsSync(cachedWav) && fs.statSync(cachedWav).size > 256) {
      const prior = existingByKey.get(cacheKey);
      const probed = await probeAudioDuration(cachedWav);
      const durationMs = prior?.durationMs ?? Math.max(300, Math.round((probed ?? 1.5) * 1000));
      const mouthEnvelope =
        prior?.mouthEnvelope && prior.mouthEnvelope.length > 0
          ? prior.mouthEnvelope
          : await extractMouthEnvelope(cachedWav);
      const words: VoiceWord[] =
        prior?.words && prior.words.length > 0
          ? prior.words
          : estimateWordTimings(spokenLine, durationMs / 1000).map((w) => ({
              word: w.word,
              startMs: Math.round(w.startSec * 1000),
              endMs: Math.round(w.endSec * 1000),
            }));

      lines.push({
        beatId: beat.id,
        speaker: beat.speaker,
        provider,
        voiceId,
        cacheKey,
        audioPath: cachedRelPath,
        cached: true,
        durationMs,
        leadTrimMs: prior?.leadTrimMs ?? 0,
        tailTrimMs: prior?.tailTrimMs ?? 0,
        words,
        mouthEnvelope,
      });
      cachedCount++;
      continue;
    }

    if (options?.skipSynthesisIfMissing) {
      continue;
    }

    if (i > 0 && synthesizedCount > 0) {
      await sleep(300);
    }

    const rawTempPath = path.join(voiceDir, `${cacheKey}.raw.${provider === 'gemini-tts' ? 'wav' : 'mp3'}`);
    let wordTimings: WordTiming[];
    const activeProvider: 'edge-tts' | 'gemini-tts' = provider;

    try {
      if (provider === 'gemini-tts') {
        const gemRes = await synthesizeViaGeminiTts({
          text: spokenLine,
          voiceId,
          language: skit.meta.language,
          actingNote,
          outWav: rawTempPath,
        });
        wordTimings = gemRes.wordTimings;
      } else {
        try {
          const nodeRes = await synthesizeViaNodeEdgeTts({
            text: spokenLine,
            voice: VALID_VOICE_RE.test(voiceId) ? voiceId : 'ta-IN-ValluvarNeural',
            rate: VALID_RATE_RE.test(rate) ? rate : '+0%',
            pitch: normalizePitch(pitch),
            outMp3: rawTempPath,
          });
          wordTimings = nodeRes.wordTimings;
        } catch (nodeErr) {
          const pythonFound = await findPythonBinary();
          if (!pythonFound) throw nodeErr;
          const pyRes = await runPythonHelper(
            {
              text: spokenLine,
              voice: VALID_VOICE_RE.test(voiceId) ? voiceId : 'ta-IN-ValluvarNeural',
              rate: VALID_RATE_RE.test(rate) ? rate : '+0%',
              outMp3: rawTempPath,
            },
            pythonFound.cmd,
          );
          if (!pyRes.ok) {
            throw new Error(
              `Edge TTS failed (${nodeErr instanceof Error ? nodeErr.message : String(nodeErr)}); Python fallback failed (${pyRes.error || 'unavailable'}).`,
              { cause: nodeErr },
            );
          }
          wordTimings = pyRes.wordTimings || [];
        }
      }

      const trimmed = await trimSilenceAndMeasure(rawTempPath, cachedWav);
      const mouthEnvelope = await extractMouthEnvelope(cachedWav);
      const finalTimings =
        wordTimings.length > 0 ? wordTimings : estimateWordTimings(spokenLine, trimmed.durationMs / 1000);
      const words: VoiceWord[] = finalTimings.map((w) => ({
        word: w.word,
        startMs: Math.max(0, Math.round(w.startSec * 1000) - trimmed.leadTrimMs),
        endMs: Math.max(40, Math.min(trimmed.durationMs, Math.round(w.endSec * 1000) - trimmed.leadTrimMs)),
      }));

      lines.push({
        beatId: beat.id,
        speaker: beat.speaker,
        provider: activeProvider,
        voiceId,
        cacheKey,
        audioPath: cachedRelPath,
        cached: false,
        durationMs: trimmed.durationMs,
        leadTrimMs: trimmed.leadTrimMs,
        tailTrimMs: trimmed.tailTrimMs,
        words,
        mouthEnvelope,
      });
      synthesizedCount++;
    } finally {
      removeFileQuietly(rawTempPath);
    }
  }

  const voiceDoc: VoiceDocument = {
    schemaVersion: 1,
    skitId: skit.meta.id,
    sampleRate: 24000,
    channels: 1,
    generatedAt: new Date().toISOString(),
    lines,
  };

  const tmpVoiceJson = `${voiceJsonPath}.tmp`;
  fs.writeFileSync(tmpVoiceJson, JSON.stringify(voiceDoc, null, 2), 'utf-8');
  fs.renameSync(tmpVoiceJson, voiceJsonPath);

  return { voice: voiceDoc, voiceJsonPath, synthesizedCount, cachedCount };
}
