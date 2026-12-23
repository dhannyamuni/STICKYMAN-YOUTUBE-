import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import type { DoctorCheck, DoctorReport, LlmProvider } from '../src/shared/types.ts';
import {
  ALLOWED_AUDIO_EXTENSIONS,
  ASSETS_BGM_DIR,
  ASSETS_SFX_DIR,
  OUTPUTS_DIR,
  TEMP_RENDER_DIR,
} from './paths.ts';

const execFileAsync = promisify(execFile);

async function probeBinary(
  cmd: string,
  args: string[],
  timeoutMs = 3500,
): Promise<{ ok: boolean; output: string }> {
  try {
    const { stdout, stderr } = await execFileAsync(cmd, args, {
      timeout: timeoutMs,
      windowsHide: true,
    });
    return { ok: true, output: `${stdout}\n${stderr}`.trim() };
  } catch {
    return { ok: false, output: '' };
  }
}

function checkDirectoryWritable(dir: string): { ok: boolean; error?: string } {
  const probeFile = path.join(dir, `.doctor-write-test-${process.pid}-${Date.now()}`);
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(probeFile, 'ok', 'utf-8');
    fs.unlinkSync(probeFile);
    return { ok: true };
  } catch (err) {
    try {
      if (fs.existsSync(probeFile)) fs.unlinkSync(probeFile);
    } catch {
      // ignore cleanup
    }
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

function countAudioAssets(dir: string): number {
  if (!fs.existsSync(dir)) return 0;
  try {
    return fs
      .readdirSync(dir)
      .filter((f) => ALLOWED_AUDIO_EXTENSIONS.has(path.extname(f).toLowerCase())).length;
  } catch {
    return 0;
  }
}

export function getConfiguredLlmProvider(): LlmProvider {
  const hasGemini = Boolean((process.env.GEMINI_API_KEY || '').trim());
  return hasGemini ? 'auto' : 'ollama';
}

export function getOllamaConfig(): { baseUrl: string; model: string } {
  const rawUrl = (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').trim().replace(/\/+$/, '');
  const model = (process.env.OLLAMA_MODEL || 'qwen2.5:3b-instruct').trim();
  return { baseUrl: rawUrl, model };
}

export async function findPythonBinary(): Promise<{ cmd: string; version?: string } | null> {
  for (const candidate of ['python3', 'python']) {
    const res = await probeBinary(candidate, ['--version']);
    if (res.ok && /python/i.test(res.output)) {
      const match = res.output.match(/Python\s+([0-9.]+)/i);
      return { cmd: candidate, version: match?.[1] || res.output.split('\n')[0] };
    }
  }
  return null;
}

export async function probeHarfBuzzLibs(pythonCmd: string): Promise<{ ok: boolean; missing: string[] }> {
  const script = [
    'import ctypes, ctypes.util, json',
    'libs = [',
    '  ("cairo", ["libcairo.so.2", "/usr/lib/x86_64-linux-gnu/libcairo.so.2", "/usr/lib/aarch64-linux-gnu/libcairo.so.2", "/opt/homebrew/lib/libcairo.2.dylib", "/usr/local/lib/libcairo.2.dylib"]),',
    '  ("pango-1.0", ["libpango-1.0.so.0", "/usr/lib/x86_64-linux-gnu/libpango-1.0.so.0", "/usr/lib/aarch64-linux-gnu/libpango-1.0.so.0", "/opt/homebrew/lib/libpango-1.0.0.dylib", "/usr/local/lib/libpango-1.0.0.dylib"]),',
    '  ("pangocairo-1.0", ["libpangocairo-1.0.so.0", "/usr/lib/x86_64-linux-gnu/libpangocairo-1.0.so.0", "/usr/lib/aarch64-linux-gnu/libpangocairo-1.0.so.0", "/opt/homebrew/lib/libpangocairo-1.0.0.dylib", "/usr/local/lib/libpangocairo-1.0.0.dylib"]),',
    '  ("gobject-2.0", ["libgobject-2.0.so.0", "/usr/lib/x86_64-linux-gnu/libgobject-2.0.so.0", "/usr/lib/aarch64-linux-gnu/libgobject-2.0.so.0", "/opt/homebrew/lib/libgobject-2.0.0.dylib", "/usr/local/lib/libgobject-2.0.0.dylib"]),',
    ']',
    'missing = []',
    'for name, fbs in libs:',
    '  cands = ([ctypes.util.find_library(name)] if ctypes.util.find_library(name) else []) + fbs',
    '  loaded = False',
    '  for c in cands:',
    '    try:',
    '      ctypes.CDLL(c)',
    '      loaded = True',
    '      break',
    '    except OSError:',
    '      pass',
    '  if not loaded:',
    '    missing.append(name)',
    'print(json.dumps({"missing": missing}))',
  ].join('\n');

  const res = await probeBinary(pythonCmd, ['-c', script], 5000);
  if (!res.ok) {
    return { ok: false, missing: ['cairo', 'pango-1.0', 'pangocairo-1.0', 'gobject-2.0'] };
  }
  try {
    const parsed = JSON.parse(res.output) as { missing?: string[] };
    const missing = Array.isArray(parsed.missing) ? parsed.missing : [];
    return { ok: missing.length === 0, missing };
  } catch {
    return { ok: false, missing: ['cairo', 'pango-1.0', 'pangocairo-1.0', 'gobject-2.0'] };
  }
}

export async function runDoctorChecks(): Promise<DoctorReport> {
  const nodeVersion = process.version;
  const nodeMajor = Number(nodeVersion.replace(/^v/, '').split('.')[0] || 0);
  const nodeReady = nodeMajor >= 18;

  const pythonFound = await findPythonBinary();
  let pythonEdgeTtsVersion: string | undefined;
  if (pythonFound) {
    const modCheck = await probeBinary(pythonFound.cmd, [
      '-c',
      'import importlib.metadata, edge_tts; print(importlib.metadata.version("edge-tts"))',
    ]);
    if (modCheck.ok) {
      pythonEdgeTtsVersion = modCheck.output.split('\n')[0].trim() || 'installed';
    }
  }

  let nodeEdgeTtsReady: boolean;
  try {
    await import('node-edge-tts');
    nodeEdgeTtsReady = true;
  } catch {
    nodeEdgeTtsReady = false;
  }

  let edgeTtsReady = nodeEdgeTtsReady || Boolean(pythonEdgeTtsVersion);
  let edgeTtsVersion: string | undefined = nodeEdgeTtsReady
    ? pythonEdgeTtsVersion
      ? `node-edge-tts + python edge-tts ${pythonEdgeTtsVersion}`
      : 'Node.js (built-in)'
    : pythonEdgeTtsVersion;
  if (!edgeTtsReady) {
    const cliCheck = await probeBinary('edge-tts', ['--version']);
    if (cliCheck.ok) {
      edgeTtsReady = true;
      edgeTtsVersion = cliCheck.output.split('\n')[0].trim() || 'installed';
    }
  }

  const [ffmpegProbe, ffprobeProbe, fcTamilProbe] = await Promise.all([
    probeBinary('ffmpeg', ['-version']),
    probeBinary('ffprobe', ['-version']),
    probeBinary('fc-list', [':lang=ta']),
  ]);

  const ffmpegVersion = ffmpegProbe.ok
    ? ffmpegProbe.output.match(/ffmpeg version\s+([^\s]+)/i)?.[1] || 'installed'
    : undefined;
  const ffprobeVersion = ffprobeProbe.ok
    ? ffprobeProbe.output.match(/ffprobe version\s+([^\s]+)/i)?.[1] || 'installed'
    : undefined;

  const harfBuzzResult = pythonFound
    ? await probeHarfBuzzLibs(pythonFound.cmd)
    : { ok: false, missing: ['python3'] };

  const hasNotoTamil = fcTamilProbe.ok && /Noto\s*Sans\s*Tamil/i.test(fcTamilProbe.output);
  const anyTamilFont = fcTamilProbe.ok && fcTamilProbe.output.trim().length > 0;
  const detectedTamilFont = hasNotoTamil
    ? 'Noto Sans Tamil'
    : anyTamilFont
      ? fcTamilProbe.output.split('\n')[0]?.split(':')[1]?.trim() || 'Installed Tamil font'
      : undefined;

  const geminiConfigured = Boolean((process.env.GEMINI_API_KEY || '').trim());
  const { baseUrl: ollamaBaseUrl, model: ollamaModel } = getOllamaConfig();
  let ollamaStatus: 'ready' | 'offline' = 'offline';
  let ollamaModels: string[] = [];
  let ollamaDetails = `Not reachable at ${ollamaBaseUrl}`;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1800);
    const resp = await fetch(`${ollamaBaseUrl}/api/tags`, { signal: controller.signal });
    clearTimeout(timer);
    if (resp.ok) {
      const data = (await resp.json()) as { models?: Array<{ name?: string }> };
      ollamaModels = (data.models || []).map((m) => m.name || '').filter(Boolean);
      ollamaStatus = 'ready';
      ollamaDetails =
        ollamaModels.length > 0
          ? `Connected (${ollamaModels.length} model${ollamaModels.length === 1 ? '' : 's'} available)`
          : `Connected at ${ollamaBaseUrl} (no models pulled yet)`;
    }
  } catch {
    ollamaStatus = 'offline';
  }

  const llmReady = geminiConfigured || ollamaStatus === 'ready';
  const llmDetails = geminiConfigured && ollamaStatus === 'ready'
    ? `Dual routing ready: Gemini API (GEMINI_API_KEY set) + Ollama (${ollamaModel}).`
    : geminiConfigured
      ? `Gemini API configured (GEMINI_API_KEY set); Ollama offline (${ollamaModel}).`
      : ollamaStatus === 'ready'
        ? `Ollama reachable at ${ollamaBaseUrl} (model: ${ollamaModel}); GEMINI_API_KEY not set.`
        : 'Neither Ollama nor GEMINI_API_KEY is available. Offline rule-based parser will be used.';

  const outputsWritable = checkDirectoryWritable(OUTPUTS_DIR);
  const tmpWritable = checkDirectoryWritable(TEMP_RENDER_DIR);
  const storageReady = outputsWritable.ok && tmpWritable.ok;

  const bgmCount = countAudioAssets(ASSETS_BGM_DIR);
  const sfxCount = countAudioAssets(ASSETS_SFX_DIR);

  const checks: DoctorCheck[] = [
    {
      id: 'node',
      label: 'Node.js (v18+)',
      required: true,
      status: nodeReady ? 'ready' : 'missing',
      version: nodeVersion,
      details: nodeReady ? 'Runtime ready for Vite + Express studio server.' : `Detected ${nodeVersion}; upgrade to v18+.`,
      fixCommands: {
        macOS: 'brew install node',
        linux: 'curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt-get install -y nodejs',
        windows: 'winget install OpenJS.NodeJS.LTS',
      },
    },
    {
      id: 'ffmpeg',
      label: 'FFmpeg (MP4 Encoder)',
      required: true,
      status: ffmpegProbe.ok ? 'ready' : 'missing',
      version: ffmpegVersion,
      details: ffmpegProbe.ok
        ? 'Local H.264/AAC encoding and BGM auto-ducking are ready.'
        : 'FFmpeg is required to encode 1080p MP4 videos locally.',
      fixCommands: {
        macOS: 'brew install ffmpeg',
        linux: 'sudo apt-get update && sudo apt-get install -y ffmpeg',
        windows: 'winget install Gyan.FFmpeg',
      },
    },
    {
      id: 'ffprobe',
      label: 'FFprobe (Media Probe)',
      required: true,
      status: ffprobeProbe.ok ? 'ready' : 'missing',
      version: ffprobeVersion,
      details: ffprobeProbe.ok
        ? 'Audio/video duration and stream metadata verification are ready.'
        : 'ffprobe is required to validate TTS audio and rendered MP4 durations.',
      fixCommands: {
        macOS: 'brew install ffmpeg',
        linux: 'sudo apt-get update && sudo apt-get install -y ffmpeg',
        windows: 'winget install Gyan.FFmpeg',
      },
    },
    {
      id: 'edge-tts',
      label: 'Microsoft Edge TTS',
      required: true,
      status: edgeTtsReady ? 'ready' : 'missing',
      version: edgeTtsVersion,
      details: nodeEdgeTtsReady
        ? pythonEdgeTtsVersion
          ? `Built-in Node.js node-edge-tts ready with Python edge-tts (${pythonEdgeTtsVersion}) fallback.`
          : 'Built-in Node.js node-edge-tts with word-level timestamps is ready (Python fallback not installed).'
        : pythonEdgeTtsVersion
          ? 'Python edge-tts package detected with word-level timestamp support.'
          : 'Missing edge-tts package; run bun install or pip3 install -r requirements.txt.',
      fixCommands: {
        macOS: 'pip3 install -r requirements.txt',
        linux: 'python3 -m pip install -r requirements.txt',
        windows: 'pip install -r requirements.txt',
      },
    },
    {
      id: 'python',
      label: 'Python 3 + edge-tts Fallback',
      required: false,
      status: pythonFound && pythonEdgeTtsVersion ? 'ready' : 'offline',
      version: pythonFound
        ? pythonEdgeTtsVersion
          ? `Python ${pythonFound.version} · edge-tts ${pythonEdgeTtsVersion}`
          : `Python ${pythonFound.version} · edge-tts missing`
        : undefined,
      details:
        pythonFound && pythonEdgeTtsVersion
          ? `Fallback script scripts/edge_tts_helper.py is ready (${pythonFound.cmd}).`
          : pythonFound
            ? `Python ${pythonFound.version} found, but Python edge-tts module is not installed (optional; Node.js node-edge-tts is primary).`
            : 'Optional when using built-in Node.js Microsoft Edge TTS.',
      fixCommands: {
        macOS: 'pip3 install -r requirements.txt',
        linux: 'sudo apt-get install -y python3-pip && python3 -m pip install -r requirements.txt',
        windows: 'pip install -r requirements.txt',
      },
    },
    {
      id: 'harfbuzz',
      label: 'HarfBuzz / Cairo / Pango / GLib',
      required: false,
      status: harfBuzzResult.ok ? 'ready' : 'offline',
      version: harfBuzzResult.ok ? 'native libs loaded' : undefined,
      details: harfBuzzResult.ok
        ? 'Server-side PangoCairo + HarfBuzz shaping is ready for Tamil caption overlays.'
        : `Missing native library/runtime for scripts/render-harfbuzz-overlay.py: ${harfBuzzResult.missing.join(', ')}.`,
      fixCommands: {
        macOS: 'brew install cairo pango glib',
        linux: 'sudo apt-get update && sudo apt-get install -y libcairo2 libpango-1.0-0 libpangocairo-1.0-0 libglib2.0-0',
        windows: 'Install GTK/Pango runtime (or use browser Canvas overlay export)',
      },
    },
    {
      id: 'tamil-font',
      label: 'Noto Sans Tamil Font',
      required: false,
      status: hasNotoTamil ? 'ready' : anyTamilFont ? 'ready' : 'offline',
      version: detectedTamilFont,
      details: hasNotoTamil
        ? 'Noto Sans Tamil detected via fontconfig for Tamil YouTube Shorts captions.'
        : anyTamilFont
          ? `Tamil font detected (${detectedTamilFont}); installing Noto Sans Tamil is recommended for best shaping.`
          : 'No Tamil font detected via fc-list :lang=ta (optional for English-only videos).',
      fixCommands: {
        macOS: 'brew install font-noto-sans-tamil',
        linux: 'sudo apt-get update && sudo apt-get install -y fonts-noto-core fontconfig && fc-cache -fv',
        windows: 'Download & install Noto Sans Tamil from Google Fonts',
      },
    },
    {
      id: 'llm',
      label: 'Storyboard LLM Provider',
      required: false,
      status: llmReady ? 'ready' : 'offline',
      version: geminiConfigured && ollamaStatus === 'ready' ? 'Gemini + Ollama' : geminiConfigured ? 'Gemini API' : ollamaStatus === 'ready' ? ollamaModel : 'offline-parser',
      details: llmDetails,
      fixCommands: {
        macOS: `ollama serve && ollama pull ${ollamaModel} (or set GEMINI_API_KEY in .env.local)`,
        linux: `ollama serve && ollama pull ${ollamaModel} (or set GEMINI_API_KEY in .env.local)`,
        windows: `ollama serve && ollama pull ${ollamaModel} (or set GEMINI_API_KEY in .env.local)`,
      },
    },
    {
      id: 'ollama',
      label: 'Ollama (Local LLM)',
      required: false,
      status: ollamaStatus,
      version: ollamaModels.includes(ollamaModel) ? ollamaModel : ollamaModels[0],
      details: ollamaDetails,
      fixCommands: {
        macOS: `brew install ollama && ollama serve && ollama pull ${ollamaModel}`,
        linux: `curl -fsSL https://ollama.com/install.sh | sh && ollama pull ${ollamaModel}`,
        windows: `winget install Ollama.Ollama && ollama pull ${ollamaModel}`,
      },
    },
    {
      id: 'storage',
      label: 'Writable outputs/ & tmp-renders/',
      required: true,
      status: storageReady ? 'ready' : 'missing',
      details: storageReady
        ? 'Both outputs/ and tmp-renders/ directories are writable.'
        : `Write check failed — outputs/: ${outputsWritable.ok ? 'ok' : outputsWritable.error}; tmp-renders/: ${tmpWritable.ok ? 'ok' : tmpWritable.error}.`,
      fixCommands: {
        macOS: 'mkdir -p outputs tmp-renders && chmod u+w outputs tmp-renders',
        linux: 'mkdir -p outputs tmp-renders && chmod u+w outputs tmp-renders',
        windows: 'Ensure outputs and tmp-renders folders exist and are writable',
      },
    },
    {
      id: 'audio-assets',
      label: 'Audio Assets (BGM / SFX)',
      required: false,
      status: 'ready',
      version: `${bgmCount} BGM · ${sfxCount} SFX`,
      details:
        bgmCount === 0 && sfxCount === 0
          ? 'assets/bgm/ and assets/sfx/ are empty (info only — exports use clean narration + built-in SFX cues).'
          : `Detected ${bgmCount} BGM track(s) and ${sfxCount} custom SFX clip(s).`,
      fixCommands: {
        macOS: 'Drop optional .mp3/.wav files into assets/bgm/ and assets/sfx/',
        linux: 'Drop optional .mp3/.wav files into assets/bgm/ and assets/sfx/',
        windows: 'Drop optional .mp3/.wav files into assets/bgm/ and assets/sfx/',
      },
    },
  ];

  const allRequiredReady = checks.filter((c) => c.required).every((c) => c.status === 'ready');

  return {
    checkedAt: new Date().toISOString(),
    allRequiredReady,
    llmProvider: getConfiguredLlmProvider(),
    ollamaBaseUrl,
    ollamaModel,
    ollamaModels,
    checks,
  };
}
