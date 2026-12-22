import type { Project, RenderJobStatus } from '../shared/types.ts';
import { ensureSceneAssetsReady, renderFrame } from '../engine/renderer.ts';

export interface RunRenderOptions {
  project: Project;
  mode: 'preview20' | 'full';
  totalDurationSec: number;
  signal: AbortSignal;
  onProgress: (status: RenderJobStatus) => void;
}

export async function runLocalRender(options: RunRenderOptions): Promise<RenderJobStatus> {
  const { project, mode, totalDurationSec, signal, onProgress } = options;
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

  const batchSize = 10;
  let batch: Array<{ index: number; dataUrl: string }> = [];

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
      renderFrame(ctx, project, timeSec, width, height);
      const dataUrl = usePng
        ? canvas.toDataURL('image/png')
        : canvas.toDataURL('image/jpeg', jpegQuality);
      batch.push({ index: i, dataUrl });

      if (batch.length >= batchSize || i === totalFrames - 1) {
        const upRes = await fetch(`/api/render/${encodeURIComponent(job.id)}/frames`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ frames: batch }),
        });
        batch = [];
        if (!upRes.ok) {
          const err = (await upRes.json().catch(() => ({}))) as { error?: string };
          throw new Error(err.error || 'Frame upload failed.');
        }
        const status = (await upRes.json()) as RenderJobStatus;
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
    if (signal.aborted) {
      await fetch(`/api/render/${encodeURIComponent(job.id)}/cancel`, { method: 'POST' }).catch(() => {});
    }
    throw err;
  }
}
