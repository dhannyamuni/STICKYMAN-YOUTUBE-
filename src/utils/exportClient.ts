import type { Project, RenderJobStatus } from '../shared/types.ts';
import { ensureSceneAssetsReady, renderFrame } from '../engine/renderer.ts';

export interface RunRenderOptions {
  project: Project;
  mode: 'preview20' | 'full';
  totalDurationSec: number;
  signal: AbortSignal;
  onProgress: (status: RenderJobStatus) => void;
}

export async function downloadVerifiedMp4(url: string, filename: string): Promise<void> {
  const safeUrl = url.includes('?') ? `${url}&download=1` : `${url}?download=1`;
  const res = await fetch(safeUrl, { credentials: 'include', cache: 'no-store' });
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const displayName = filename.toLowerCase().endsWith('.mp4') ? filename : `${filename}.mp4`;

  if (!res.ok) {
    let message = `Download failed (HTTP ${res.status}).`;
    if (contentType.includes('application/json')) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (body.error) message = `${body.error}`;
      message = `${message} Open the app in a full tab or download "${displayName}" directly from outputs/.`;
    } else if (contentType.includes('text/html')) {
      message = `Received an HTML page instead of the MP4 (HTTP ${res.status}, possibly a session or __cookie_check redirect). Open the app in a full tab or download "${displayName}" directly from outputs/.`;
    } else {
      message = `${message} Open the app in a full tab or download "${displayName}" directly from outputs/.`;
    }
    throw new Error(message);
  }

  if (!contentType.includes('video/mp4')) {
    if (contentType.includes('text/html')) {
      throw new Error(
        `Received an HTML page (e.g., an AI Studio __cookie_check page) instead of video/mp4. Open the app in a full tab or download "${displayName}" directly from outputs/.`,
      );
    }
    if (contentType.includes('application/json')) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      const detail = body.error ? ` (${body.error})` : '';
      throw new Error(
        `Received a JSON response instead of video/mp4${detail}. Open the app in a full tab or download "${displayName}" directly from outputs/.`,
      );
    }
    throw new Error(
      `Server returned unexpected Content-Type "${contentType || 'unknown'}" instead of video/mp4. Open the app in a full tab or download "${displayName}" directly from outputs/.`,
    );
  }

  const blob = await res.blob();
  if (blob.size < 64) {
    throw new Error(`Downloaded MP4 is unexpectedly small (${blob.size} bytes).`);
  }

  const headerBytes = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  const boxType = String.fromCharCode(
    headerBytes[4] || 0,
    headerBytes[5] || 0,
    headerBytes[6] || 0,
    headerBytes[7] || 0,
  );
  if (boxType !== 'ftyp') {
    throw new Error('Downloaded file is missing the MP4 "ftyp" header and may be corrupted or an HTML error page.');
  }

  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename.toLowerCase().endsWith('.mp4') ? filename : `${filename}.mp4`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 10000);
}

export async function runLocalRender(options: RunRenderOptions): Promise<RenderJobStatus> {
  const { project, mode, totalDurationSec, signal, onProgress } = options;
  const voicedCount = project.scenes.filter((s) => Boolean(s.audioFilename || s.audioUrl)).length;
  if (project.scenes.length > 0 && voicedCount === 0 && !project.allowSilent) {
    throw new Error(
      `No voiceover audio generated (0/${project.scenes.length} scenes voiced). Click "Generate Voiceover" first, or check "Silent / No Voice" to export without narration.`,
    );
  }
  const durationSec = Math.max(
    1,
    mode === 'preview20' ? Math.min(20, totalDurationSec) : totalDurationSec,
  );
  const fps = Math.max(12, Math.min(60, project.fps || 30));
  const totalFrames = Math.max(1, Math.round(durationSec * fps));
  const exportQuality = project.exportQuality || 'standard';
  const width =
    exportQuality === 'draft'
      ? project.aspectRatio === '9:16' ? 720 : 1280
      : project.aspectRatio === '9:16' ? 1080 : 1920;
  const height =
    exportQuality === 'draft'
      ? project.aspectRatio === '9:16' ? 1280 : 720
      : project.aspectRatio === '9:16' ? 1920 : 1080;
  const usePng = exportQuality === 'high';
  const jpegQuality = exportQuality === 'draft' ? 0.88 : 0.95;

  const startRes = await fetch('/api/render/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode,
      title: project.title,
      style: project.style,
      aspectRatio: project.aspectRatio,
      fps,
      exportQuality,
      totalFrames,
      targetDurationSec: durationSec,
      bgmTrack: project.bgmTrack,
      bgmVolume: project.bgmVolume,
      autoDucking: project.autoDucking,
      allowSilent: Boolean(project.allowSilent),
      scenes: project.scenes,
    }),
  });

  if (!startRes.ok) {
    const err = (await startRes.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Could not start render session.');
  }

  const job = (await startRes.json()) as RenderJobStatus;
  onProgress(job);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to initialize offscreen Canvas context.');

  const batchSize = usePng ? 3 : 10;
  const maxBatchBytes = 16 * 1024 * 1024;
  let batch: Array<{ index: number; dataUrl: string }> = [];
  let batchBytes = 0;

  const uploadBatch = async (payload: Array<{ index: number; dataUrl: string }>): Promise<RenderJobStatus> => {
    let lastErr: Error | null = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const upRes = await fetch(`/api/render/${encodeURIComponent(job.id)}/frames`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ frames: payload }),
        });
        if (upRes.ok) {
          return (await upRes.json()) as RenderJobStatus;
        }
        const err = (await upRes.json().catch(() => ({}))) as { error?: string };
        lastErr = new Error(err.error || `Frame upload failed (HTTP ${upRes.status}).`);
        if (upRes.status === 413 || upRes.status === 400 || upRes.status === 404) {
          throw lastErr;
        }
      } catch (err) {
        lastErr = err instanceof Error ? err : new Error('Frame upload failed.');
        if (attempt >= 2) throw lastErr;
        await new Promise((r) => setTimeout(r, 400 * attempt));
      }
    }
    throw lastErr || new Error('Frame upload failed.');
  };

  try {
    for (let i = 0; i < totalFrames; i++) {
      if (signal.aborted) {
        await fetch(`/api/render/${encodeURIComponent(job.id)}/cancel`, { method: 'POST' }).catch(() => {});
        const cancelled: RenderJobStatus = {
          ...job,
          phase: 'cancelled',
          message: 'Render cancelled.',
        };
        onProgress(cancelled);
        return cancelled;
      }

      const timeSec = i / fps;
      await ensureSceneAssetsReady(project, timeSec);
      renderFrame(ctx, project, timeSec, width, height, { isExport: true, showDebugLabels: false });
      const dataUrl = usePng
        ? canvas.toDataURL('image/png')
        : canvas.toDataURL('image/jpeg', jpegQuality);
      batch.push({ index: i, dataUrl });
      batchBytes += dataUrl.length;

      if (batch.length >= batchSize || batchBytes >= maxBatchBytes || i === totalFrames - 1) {
        const status = await uploadBatch(batch);
        batch = [];
        batchBytes = 0;
        onProgress(status);
        // Yield briefly so progress bar paints smoothly
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    onProgress({
      ...job,
      phase: 'encoding',
      currentFrame: totalFrames,
      percent: 78,
      message: 'Mixing audio & encoding H.264 MP4 with FFmpeg...',
    });

    const finRes = await fetch(`/api/render/${encodeURIComponent(job.id)}/finish`, {
      method: 'POST',
    });
    if (!finRes.ok) {
      const err = (await finRes.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error || 'FFmpeg encoding failed.');
    }
    const finalStatus = (await finRes.json()) as RenderJobStatus;
    onProgress(finalStatus);
    return finalStatus;
  } catch (err) {
    await fetch(`/api/render/${encodeURIComponent(job.id)}/cancel`, { method: 'POST' }).catch(() => {});
    throw err;
  }
}
