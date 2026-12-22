import { execFile } from 'child_process';
import { promisify } from 'util';
import type { DoctorCheck, DoctorReport, LlmProvider } from '../src/shared/types.ts';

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

export async function runDoctorChecks(): Promise<DoctorReport> {
  const nodeVersion = process.version;
  const nodeMajor = Number(nodeVersion.replace(/^v/, '').split('.')[0] || 0);
  const nodeReady = nodeMajor >= 18;

  const pythonFound = await findPythonBinary();

  let nodeEdgeTtsReady = false;
  try {
    await import('node-edge-tts');
    nodeEdgeTtsReady = true;
  } catch {
    nodeEdgeTtsReady = false;
  }

  let edgeTtsReady = nodeEdgeTtsReady;
  let edgeTtsVersion: string | undefined = nodeEdgeTtsReady ? 'Node.js (built-in)' : undefined;
  if (!edgeTtsReady && pythonFound) {
    const modCheck = await probeBinary(pythonFound.cmd, [
      '-c',
      'import importlib.metadata, edge_tts; print(importlib.metadata.version("edge-tts"))',
    ]);
    if (modCheck.ok) {
      edgeTtsReady = true;
      edgeTtsVersion = modCheck.output.split('\n')[0].trim();
    }
  }
  if (!edgeTtsReady) {
    const cliCheck = await probeBinary('edge-tts', ['--version']);
    if (cliCheck.ok) {
      edgeTtsReady = true;
      edgeTtsVersion = cliCheck.output.split('\n')[0].trim() || 'installed';
    }
  }

  const ffmpegProbe = await probeBinary('ffmpeg', ['-version']);
  const ffmpegVersion = ffmpegProbe.ok
    ? ffmpegProbe.output.match(/ffmpeg version\s+([^\s]+)/i)?.[1] || 'installed'
    : undefined;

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
      id: 'edge-tts',
      label: 'Microsoft Edge TTS',
      required: true,
      status: edgeTtsReady ? 'ready' : 'missing',
      version: edgeTtsVersion,
      details: nodeEdgeTtsReady
        ? 'Built-in Node.js Microsoft Edge TTS with word-level timestamp extraction is ready (no Python required).'
        : edgeTtsReady
          ? 'Python edge-tts package detected with word-level timestamp support.'
          : 'Missing edge-tts package; run npm install or pip3 install edge-tts.',
      fixCommands: {
        macOS: 'pip3 install edge-tts',
        linux: 'pip3 install --user edge-tts',
        windows: 'pip install edge-tts',
      },
    },
    {
      id: 'python',
      label: 'Python 3 (Optional Fallback)',
      required: false,
      status: pythonFound ? 'ready' : 'missing',
      version: pythonFound?.version,
      details: pythonFound
        ? `Found ${pythonFound.cmd} (${pythonFound.version}) available as optional fallback for Python edge-tts.`
        : 'Optional when using built-in Node.js Microsoft Edge TTS.',
      fixCommands: {
        macOS: 'brew install python',
        linux: 'sudo apt-get update && sudo apt-get install -y python3 python3-pip',
        windows: 'winget install Python.Python.3.12',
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
