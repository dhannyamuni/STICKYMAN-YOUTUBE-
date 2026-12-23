import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Copy,
  Maximize2,
  Mic,
  Pause,
  Play,
  Plus,
  Redo2,
  Repeat,
  Scissors,
  SkipBack,
  SkipForward,
  Trash2,
  Undo2,
  Users,
  Volume2,
  VolumeX,
  Wand2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  ActiveSpeaker,
  CameraMove,
  LocalAudioAsset,
  Project,
  Scene,
  SceneCharacter,
  SceneLayout,
  SceneProp,
  SceneTransition,
  StickmanExpression,
  StickmanPose,
  VillageCameraShot,
  VillageCharacter,
  VillageSettingId,
} from '../shared/types.ts';
import {
  BUILTIN_SFX_CUES,
  CAMERA_MOVES,
  CAPTION_BACKDROP_STYLES,
  CHARACTER_COLORS,
  createEvenlySpacedCharacters,
  DEFAULT_CAPTION_CONFIG,
  EDGE_TTS_VOICES,
  SCENE_PROPS,
  SCENE_TRANSITIONS,
  STICKMAN_EXPRESSIONS,
  STICKMAN_POSES,
} from '../shared/presets.ts';
import {
  compileVillageVisualPrompt,
  VILLAGE_CAMERA_SHOTS,
  VILLAGE_SETTINGS,
} from '../shared/village.ts';
import { formatClock, getTotalDuration } from '../shared/subtitles.ts';
import { findSceneAtTime, renderFrame } from '../engine/renderer.ts';

interface StageAndTimelineProps {
  project: Project;
  villageCharacters: VillageCharacter[];
  currentTimeSec: number;
  selectedSceneId: string | null;
  isPlaying: boolean;
  loopSelectedScene: boolean;
  browserSpeechPreview: boolean;
  sfxAssets: LocalAudioAsset[];
  backgroundAssets?: LocalAudioAsset[];
  availableVoices: Array<{ id: string; label: string; locale: string }>;
  onUpdateProject?: (patch: Partial<Project>) => void;
  synthesizingSceneId: string | null;
  regeneratingSceneId: string | null;
  generatingClipSceneId: string | null;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onSeek: (timeSec: number) => void;
  onTogglePlay: () => void;
  onToggleLoopScene: () => void;
  onToggleBrowserSpeech: () => void;
  onSelectScene: (sceneId: string) => void;
  onUpdateScene: (sceneId: string, patch: Partial<Scene>) => void;
  onAddScene: () => void;
  onDuplicateScene: (sceneId: string) => void;
  onSplitScene: (sceneId: string) => void;
  onRegenerateScene: (sceneId: string) => void;
  onRegenerateSceneVoice: (sceneId: string) => void;
  onGenerateSceneClip: (sceneId: string) => void;
  onDeleteScene: (sceneId: string) => void;
  onMoveScene: (sceneId: string, dir: -1 | 1) => void;
  onReorderScene: (fromIndex: number, toIndex: number) => void;
}

export function StageAndTimeline({
  project,
  villageCharacters,
  currentTimeSec,
  selectedSceneId,
  isPlaying,
  loopSelectedScene,
  browserSpeechPreview,
  sfxAssets,
  backgroundAssets = [],
  availableVoices,
  onUpdateProject,
  synthesizingSceneId,
  regeneratingSceneId,
  generatingClipSceneId,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onSeek,
  onTogglePlay,
  onToggleLoopScene,
  onToggleBrowserSpeech,
  onSelectScene,
  onUpdateScene,
  onAddScene,
  onDuplicateScene,
  onSplitScene,
  onRegenerateScene,
  onRegenerateSceneVoice,
  onGenerateSceneClip,
  onDeleteScene,
  onMoveScene,
  onReorderScene,
}: StageAndTimelineProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const timelineViewportRef = useRef<HTMLDivElement>(null);
  const [timelineZoom, setTimelineZoom] = useState(1);
  const [viewportWidth, setViewportWidth] = useState(720);
  const [resizingSceneId, setResizingSceneId] = useState<string | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const resizeStartRef = useRef<{ sceneId: string; startX: number; startDur: number } | null>(null);
  const voiceChoices = availableVoices.length > 0 ? availableVoices : EDGE_TTS_VOICES;

  const totalDuration = useMemo(() => getTotalDuration(project.scenes), [project.scenes]);

  const isVertical = project.aspectRatio === '9:16';
  const canvasW = isVertical ? 540 : 960;
  const canvasH = isVertical ? 960 : 540;

  useEffect(() => {
    const el = timelineViewportRef.current;
    if (!el) return;
    const measure = () => setViewportWidth(Math.max(320, el.clientWidth));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderFrame(ctx, project, currentTimeSec, canvasW, canvasH);
  }, [project, currentTimeSec, canvasW, canvasH]);

  const sceneOffsets = useMemo(() => {
    let cursor = 0;
    return project.scenes.map((scene) => {
      const start = cursor;
      const dur = Math.max(0.5, scene.durationSec);
      cursor += dur;
      return { scene, start, end: cursor, dur };
    });
  }, [project.scenes]);

  const selectedIndex = project.scenes.findIndex((s) => s.id === selectedSceneId);
  const selectedScene = selectedIndex >= 0 ? project.scenes[selectedIndex] : project.scenes[0] || null;
  const activeAtPlayhead = findSceneAtTime(project.scenes, currentTimeSec);

  const jumpScene = (delta: -1 | 1) => {
    if (sceneOffsets.length === 0) return;
    const idx = Math.max(0, Math.min(sceneOffsets.length - 1, (activeAtPlayhead?.index ?? 0) + delta));
    onSelectScene(sceneOffsets[idx].scene.id);
    onSeek(sceneOffsets[idx].start);
  };

  // Compute exact zoomed timeline pixel geometry
  const trackWidthPx = useMemo(() => {
    const safeTotal = Math.max(1, totalDuration);
    const baseWidth = Math.max(viewportWidth, project.scenes.length * 96);
    const scaled = Math.round(baseWidth * timelineZoom);
    // Guarantee minimum space per second at high zoom so sub-second ticks stay legible
    return Math.max(viewportWidth, scaled, Math.round(safeTotal * 12 * timelineZoom));
  }, [viewportWidth, project.scenes.length, totalDuration, timelineZoom]);

  const pxPerSec = trackWidthPx / Math.max(0.5, totalDuration);
  const playheadLeftPx = Math.min(trackWidthPx, Math.max(0, currentTimeSec * pxPerSec));

  const rulerStepSec = useMemo(() => {
    if (pxPerSec >= 120) return 0.5;
    if (pxPerSec >= 60) return 1;
    if (pxPerSec >= 28) return 2;
    if (pxPerSec >= 12) return 5;
    if (pxPerSec >= 6) return 10;
    return 15;
  }, [pxPerSec]);

  const rulerTicks = useMemo(() => {
    const ticks: number[] = [];
    const safeTotal = Math.max(0.5, totalDuration);
    for (let t = 0; t <= safeTotal + 0.001; t += rulerStepSec) {
      ticks.push(Number(t.toFixed(2)));
    }
    return ticks;
  }, [totalDuration, rulerStepSec]);

  const clampZoom = (val: number) => Number(Math.max(0.5, Math.min(4, val)).toFixed(2));

  const applyZoom = useCallback(
    (nextZoom: number) => {
      const clamped = clampZoom(nextZoom);
      setTimelineZoom(clamped);
      const viewport = timelineViewportRef.current;
      if (viewport) {
        requestAnimationFrame(() => {
          const safeTotal = Math.max(0.5, totalDuration);
          const nextBase = Math.max(viewport.clientWidth, project.scenes.length * 96);
          const nextTrackW = Math.max(viewport.clientWidth, Math.round(nextBase * clamped), Math.round(safeTotal * 12 * clamped));
          const targetX = (currentTimeSec / safeTotal) * nextTrackW;
          viewport.scrollLeft = Math.max(0, targetX - viewport.clientWidth / 2);
        });
      }
    },
    [currentTimeSec, project.scenes.length, totalDuration],
  );

  const handleRulerSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    onSeek(Number((ratio * totalDuration).toFixed(2)));
  };

  const handleTimelineWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.25 : -0.25;
      applyZoom(timelineZoom + delta);
    }
  };

  const handleResizePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    sceneId: string,
    startDur: number,
  ) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    resizeStartRef.current = { sceneId, startX: e.clientX, startDur };
    setResizingSceneId(sceneId);
    onSelectScene(sceneId);
  };

  const handleResizePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = resizeStartRef.current;
    if (!state) return;
    const dx = e.clientX - state.startX;
    const deltaSec = dx / Math.max(8, pxPerSec);
    const nextDur = Number(Math.max(1.0, Math.min(30.0, Math.round((state.startDur + deltaSec) * 10) / 10)).toFixed(1));
    onUpdateScene(state.sceneId, { durationSec: nextDur });
  };

  const handleResizePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (resizeStartRef.current) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
    resizeStartRef.current = null;
    setResizingSceneId(null);
  };

  return (
    <main className="flex-1 min-w-0 flex flex-col bg-[#0E1013] min-h-0">
      {/* Monitor Stage */}
      <div className="flex-1 min-h-[280px] bg-[#08090B] border-b border-[#262B34] p-4 flex flex-col items-center justify-center relative overflow-hidden">
        <div
          className={`relative border border-[#262B34] bg-black flex items-center justify-center overflow-hidden ${
            isVertical ? 'h-full max-h-[500px] aspect-[9/16]' : 'w-full max-w-[820px] aspect-video'
          }`}
        >
          <canvas
            ref={canvasRef}
            width={canvasW}
            height={canvasH}
            className="w-full h-full block"
          />
        </div>

        {/* Transport Bar */}
        <div className="w-full max-w-[820px] mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => jumpScene(-1)}
              aria-label="Previous scene"
              className="p-2 rounded-md text-[#949DA9] hover:text-[#ECEFF4] hover:bg-[#1C2027] transition-colors cursor-pointer"
            >
              <SkipBack className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onTogglePlay}
              className="px-3.5 py-1.5 flex items-center gap-1.5 rounded-md bg-[#ECEFF4] hover:bg-white text-[#0E1013] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {isPlaying ? 'Pause' : 'Play'}
            </button>
            <button
              type="button"
              onClick={() => jumpScene(1)}
              aria-label="Next scene"
              className="p-2 rounded-md text-[#949DA9] hover:text-[#ECEFF4] hover:bg-[#1C2027] transition-colors cursor-pointer"
            >
              <SkipForward className="w-4 h-4" />
            </button>

            <span className="ml-2 font-mono text-xs tabular-nums text-[#ECEFF4]">
              {formatClock(currentTimeSec)}
              <span className="text-[#68707D]"> / {formatClock(totalDuration)}</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onUpdateProject && (
              <div
                className="flex items-center gap-0.5 p-0.5 bg-[#14171C] border border-[#262B34] rounded-md"
                role="group"
                aria-label="Caption backdrop style"
              >
                {CAPTION_BACKDROP_STYLES.map((opt) => {
                  const current = project.captionConfig?.backdropStyle || 'dark-pill';
                  const active = current === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      title={opt.description}
                      onClick={() =>
                        onUpdateProject({
                          captionConfig: {
                            ...(project.captionConfig || DEFAULT_CAPTION_CONFIG),
                            backdropStyle: opt.id,
                          },
                        })
                      }
                      className={`px-2 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#E5A00D]/20 text-[#F2B632]'
                          : 'text-[#949DA9] hover:text-[#ECEFF4]'
                      }`}
                    >
                      {opt.id === 'gradient-scrim' ? 'Scrim' : opt.id === 'ink-outline' ? 'Outline' : 'Dark Pill'}
                    </button>
                  );
                })}
              </div>
            )}
            <button
              type="button"
              onClick={onToggleLoopScene}
              className={`px-2.5 py-1.5 flex items-center gap-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                loopSelectedScene
                  ? 'bg-[#E5A00D]/15 border-[#E5A00D]/60 text-[#F2B632]'
                  : 'bg-[#14171C] border-[#262B34] text-[#949DA9] hover:text-[#ECEFF4]'
              }`}
            >
              <Repeat className="w-3.5 h-3.5" />
              Preview Scene
            </button>
            <button
              type="button"
              onClick={onToggleBrowserSpeech}
              title="Use browser speech preview when edge-tts audio is not yet generated"
              className={`px-2.5 py-1.5 flex items-center gap-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                browserSpeechPreview
                  ? 'bg-[#1C2027] border-[#38404D] text-[#ECEFF4]'
                  : 'bg-[#14171C] border-[#262B34] text-[#949DA9] hover:text-[#ECEFF4]'
              }`}
            >
              {browserSpeechPreview ? (
                <Volume2 className="w-3.5 h-3.5" />
              ) : (
                <VolumeX className="w-3.5 h-3.5" />
              )}
              Voice Preview
            </button>
          </div>
        </div>
      </div>

      {/* Horizontal Timeline */}
      <div className="px-4 py-3 bg-[#14171C] border-b border-[#262B34] space-y-2.5 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-[#949DA9]">
            <span className="font-semibold text-[#ECEFF4]">Timeline</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{project.scenes.length} scenes</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{totalDuration.toFixed(1)}s total</span>
          </div>

          <div className="flex items-center gap-2">
            {/* Undo / Redo */}
            <div
              className="flex items-center gap-0.5 p-0.5 bg-[#0E1013] border border-[#262B34] rounded-md"
              role="group"
              aria-label="History controls"
            >
              <button
                type="button"
                onClick={onUndo}
                disabled={!canUndo}
                aria-label="Undo"
                title="Undo (Ctrl/Cmd + Z)"
                className="p-1 text-[#949DA9] hover:text-[#ECEFF4] disabled:opacity-30 transition-colors cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onRedo}
                disabled={!canRedo}
                aria-label="Redo"
                title="Redo (Ctrl/Cmd + Shift + Z)"
                className="p-1 text-[#949DA9] hover:text-[#ECEFF4] disabled:opacity-30 transition-colors cursor-pointer"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Zoom Controls */}
            <div
              className="flex items-center gap-1 px-1.5 py-0.5 bg-[#0E1013] border border-[#262B34] rounded-md"
              role="group"
              aria-label="Timeline zoom controls"
            >
              <button
                type="button"
                onClick={() => applyZoom(timelineZoom - 0.25)}
                disabled={timelineZoom <= 0.5}
                aria-label="Zoom out timeline"
                title="Zoom out (Ctrl/Cmd + Scroll)"
                className="p-1 text-[#949DA9] hover:text-[#ECEFF4] disabled:opacity-35 transition-colors cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <input
                type="range"
                min={0.5}
                max={4}
                step={0.1}
                value={timelineZoom}
                onChange={(e) => applyZoom(Number(e.target.value))}
                aria-label="Timeline zoom level"
                className="w-16 sm:w-20 studio-slider cursor-pointer"
              />
              <button
                type="button"
                onClick={() => applyZoom(timelineZoom + 0.25)}
                disabled={timelineZoom >= 4}
                aria-label="Zoom in timeline"
                title="Zoom in (Ctrl/Cmd + Scroll)"
                className="p-1 text-[#949DA9] hover:text-[#ECEFF4] disabled:opacity-35 transition-colors cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <span className="w-9 text-right font-mono text-[11px] tabular-nums text-[#ECEFF4] select-none">
                {Math.round(timelineZoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => {
                  setTimelineZoom(1);
                  if (timelineViewportRef.current) timelineViewportRef.current.scrollLeft = 0;
                }}
                aria-label="Fit timeline to view"
                title="Fit full timeline"
                className="ml-0.5 px-1.5 py-0.5 flex items-center gap-1 text-[11px] font-medium text-[#949DA9] hover:text-[#ECEFF4] rounded hover:bg-[#1C2027] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Maximize2 className="w-3 h-3" />
                Fit
              </button>
            </div>

            <button
              type="button"
              onClick={onAddScene}
              className="px-2.5 py-1 flex items-center gap-1 text-xs font-medium text-[#ECEFF4] bg-[#0E1013] hover:bg-[#1C2027] border border-[#262B34] rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Scene
            </button>
          </div>
        </div>

        {/* Zoomable Time Ruler + Scene Track */}
        <div
          ref={timelineViewportRef}
          onWheel={handleTimelineWheel}
          className="overflow-x-auto pb-1 studio-scroll"
        >
          <div className="relative" style={{ width: `${trackWidthPx}px` }}>
            {/* Time Ruler */}
            <div
              onClick={handleRulerSeek}
              role="slider"
              aria-label="Timeline ruler scrubber"
              aria-valuemin={0}
              aria-valuemax={Number(totalDuration.toFixed(1))}
              aria-valuenow={Number(currentTimeSec.toFixed(1))}
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight') onSeek(Math.min(totalDuration, currentTimeSec + 0.5));
                if (e.key === 'ArrowLeft') onSeek(Math.max(0, currentTimeSec - 0.5));
              }}
              className="relative h-6 mb-1.5 bg-[#0E1013] border border-[#262B34] rounded-sm cursor-ew-resize select-none"
            >
              {rulerTicks.map((t) => {
                const leftPx = Math.min(trackWidthPx - 1, t * pxPerSec);
                const label = rulerStepSec < 1 ? `${t.toFixed(1)}s` : `${Math.round(t)}s`;
                return (
                  <div
                    key={t}
                    style={{ left: `${leftPx}px` }}
                    className="absolute top-0 bottom-0 flex flex-col justify-between pointer-events-none"
                  >
                    <span className="text-[10px] font-mono tabular-nums text-[#68707D] pl-1 pt-0.5 leading-none whitespace-nowrap">
                      {label}
                    </span>
                    <span className="w-px h-2 bg-[#38404D]" />
                  </div>
                );
              })}
            </div>

            {/* Scene Blocks (with transition connectors & draggable right-edge duration handle) */}
            <div className="relative flex items-stretch gap-1">
              {sceneOffsets.map(({ scene, start, dur }, idx) => {
                const isSelected = scene.id === selectedScene?.id;
                const isResizing = resizingSceneId === scene.id;
                const isDragTarget = dragOverIndex === idx && dragIndex !== null && dragIndex !== idx;
                const hasConnector = idx > 0;
                const connectorW = hasConnector ? 22 : 0;
                const blockWidth = Math.max(44, dur * pxPerSec - 4 - connectorW);
                const transOrder: SceneTransition[] = ['fade', 'slide-left', 'slide-up', 'ink-wipe', 'cut'];
                const curTrans: SceneTransition = scene.transition || (idx === 0 ? 'cut' : 'fade');
                const transShort =
                  curTrans === 'fade'
                    ? 'F'
                    : curTrans === 'slide-left'
                      ? '←'
                      : curTrans === 'slide-up'
                        ? '↑'
                        : curTrans === 'ink-wipe'
                          ? 'W'
                          : 'C';
                const nextTrans = transOrder[(transOrder.indexOf(curTrans) + 1) % transOrder.length];
                const charCount = scene.characters?.length || 0;
                const layoutBadge =
                  scene.layout === 'group' && charCount >= 2
                    ? `cast ${charCount} · `
                    : scene.layout === 'duo'
                      ? 'duo · '
                      : '';
                return (
                  <div key={scene.id} className="flex items-stretch shrink-0">
                    {hasConnector && (
                      <button
                        type="button"
                        onClick={() => onUpdateScene(scene.id, { transition: nextTrans })}
                        title={`Transition into S${idx + 1}: ${curTrans} (click to switch to ${nextTrans})`}
                        aria-label={`Change transition before Scene ${idx + 1}`}
                        className="w-[18px] mr-1 my-2 flex items-center justify-center rounded bg-[#0E1013] hover:bg-[#E5A00D]/20 border border-[#262B34] hover:border-[#E5A00D] text-[10px] font-mono font-semibold text-[#949DA9] hover:text-[#F2B632] transition-colors cursor-pointer shrink-0"
                      >
                        {transShort}
                      </button>
                    )}
                    <div
                      draggable={!isResizing}
                      onDragStart={(e) => {
                        setDragIndex(idx);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', String(idx));
                      }}
                      onDragOver={(e) => {
                        if (dragIndex === null) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        if (dragOverIndex !== idx) setDragOverIndex(idx);
                      }}
                      onDragLeave={() => {
                        if (dragOverIndex === idx) setDragOverIndex(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const from = dragIndex ?? Number(e.dataTransfer.getData('text/plain'));
                        if (Number.isInteger(from) && from >= 0 && from !== idx) {
                          onReorderScene(from, idx);
                        }
                        setDragIndex(null);
                        setDragOverIndex(null);
                      }}
                      onDragEnd={() => {
                        setDragIndex(null);
                        setDragOverIndex(null);
                      }}
                      style={{ width: `${blockWidth}px`, flexShrink: 0 }}
                      className={`relative rounded-md border transition-colors overflow-hidden ${
                        isDragTarget
                          ? 'bg-[#E5A00D]/15 border-[#E5A00D] text-[#ECEFF4]'
                          : isSelected || isResizing
                            ? 'bg-[#1C2027] border-[#E5A00D] text-[#ECEFF4]'
                            : 'bg-[#0E1013] border-[#262B34] text-[#949DA9] hover:border-[#38404D] hover:text-[#ECEFF4]'
                      } ${dragIndex === idx ? 'opacity-55' : ''}`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectScene(scene.id);
                          onSeek(start);
                        }}
                        title="Click to edit or drag to reorder"
                        className="w-full text-left pl-2.5 pr-4 py-2 cursor-grab active:cursor-grabbing"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                          <span className={isSelected ? 'text-[#E5A00D] font-semibold' : 'text-[#949DA9]'}>
                            S{idx + 1}
                          </span>
                          <span className="text-[#68707D]">{dur.toFixed(1)}s</span>
                        </div>
                        <p className="text-xs font-medium text-[#ECEFF4] truncate mt-0.5">
                          {scene.headlineOverlay || scene.narration || 'Untitled scene'}
                        </p>
                        <p className="text-[11px] text-[#68707D] truncate mt-0.5">
                          {layoutBadge}
                          {project.renderMode === 'ai-video'
                            ? `${scene.cameraShot || 'medium shot'}${scene.clipUrl ? ' · clip' : ''}`
                            : `${scene.pose} · ${curTrans}`}
                          {scene.audioUrl ? ' · voiced' : ''}
                        </p>
                      </button>

                      {/* Right-edge resize drag handle */}
                      <div
                        onPointerDown={(e) => handleResizePointerDown(e, scene.id, dur)}
                        onPointerMove={handleResizePointerMove}
                        onPointerUp={handleResizePointerUp}
                        onPointerCancel={handleResizePointerUp}
                        title="Drag edge to resize scene duration"
                        aria-label={`Resize Scene ${idx + 1} duration`}
                        className={`absolute top-0 right-0 bottom-0 w-2.5 cursor-col-resize flex items-center justify-center group ${
                          isResizing ? 'bg-[#E5A00D]/30' : 'hover:bg-[#E5A00D]/20'
                        }`}
                      >
                        <span
                          className={`w-0.5 h-5 rounded-full transition-colors ${
                            isResizing ? 'bg-[#E5A00D]' : 'bg-[#38404D] group-hover:bg-[#E5A00D]'
                          }`}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Vertical Playhead Line */}
            <div
              style={{ left: `${playheadLeftPx}px` }}
              className="absolute top-0 bottom-0 w-px bg-[#E5A00D] pointer-events-none z-10"
              aria-hidden="true"
            >
              <div className="w-2.5 h-2.5 -ml-[4.5px] -mt-[1px] bg-[#E5A00D] rounded-b-sm" />
            </div>
          </div>
        </div>
      </div>

      {/* Scene Inspector */}
      {selectedScene && (
        <div className="px-4 py-3.5 bg-[#0E1013] studio-scroll overflow-y-auto shrink-0 max-h-[320px]">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-semibold text-[#ECEFF4]">
                Scene {selectedIndex >= 0 ? selectedIndex + 1 : 1} Inspector
              </h3>
              <span aria-hidden="true" className="text-[#68707D]">
                ·
              </span>
              <span className="text-xs font-mono text-[#949DA9]">
                {selectedScene.wordTimings.length} synced words
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => onRegenerateScene(selectedScene.id)}
                disabled={regeneratingSceneId === selectedScene.id}
                title="Rewrite only this scene using the selected AI model"
                className="px-2 py-1 mr-1 flex items-center gap-1 rounded bg-[#14171C] hover:bg-[#1C2027] border border-[#E5A00D]/40 text-[11px] font-medium text-[#F2B632] disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Wand2 className="w-3 h-3 text-[#E5A00D]" />
                {regeneratingSceneId === selectedScene.id ? 'Rewriting...' : 'Regenerate This Scene Only'}
              </button>
              <button
                type="button"
                onClick={() => onRegenerateSceneVoice(selectedScene.id)}
                disabled={synthesizingSceneId === selectedScene.id}
                className="px-2 py-1 mr-1 flex items-center gap-1 rounded bg-[#14171C] hover:bg-[#1C2027] border border-[#262B34] text-[11px] font-medium text-[#ECEFF4] disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Mic className="w-3 h-3 text-[#E5A00D]" />
                {synthesizingSceneId === selectedScene.id ? 'Voicing...' : 'Regen Voice'}
              </button>
              <button
                type="button"
                onClick={() => onSplitScene(selectedScene.id)}
                title="Split scene in two near playhead"
                className="px-2 py-1 flex items-center gap-1 rounded bg-[#14171C] hover:bg-[#1C2027] border border-[#262B34] text-[11px] font-medium text-[#949DA9] hover:text-[#ECEFF4] cursor-pointer whitespace-nowrap"
              >
                <Scissors className="w-3 h-3" />
                Split
              </button>
              <button
                type="button"
                onClick={() => onDuplicateScene(selectedScene.id)}
                title="Duplicate scene"
                className="px-2 py-1 flex items-center gap-1 rounded bg-[#14171C] hover:bg-[#1C2027] border border-[#262B34] text-[11px] font-medium text-[#949DA9] hover:text-[#ECEFF4] cursor-pointer whitespace-nowrap"
              >
                <Copy className="w-3 h-3" />
                Duplicate
              </button>
              <button
                type="button"
                onClick={() => onMoveScene(selectedScene.id, -1)}
                disabled={selectedIndex <= 0}
                aria-label="Move scene earlier"
                className="p-1.5 ml-1 rounded bg-[#14171C] border border-[#262B34] text-[#949DA9] hover:text-[#ECEFF4] disabled:opacity-35 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onMoveScene(selectedScene.id, 1)}
                disabled={selectedIndex < 0 || selectedIndex >= project.scenes.length - 1}
                aria-label="Move scene later"
                className="p-1.5 rounded bg-[#14171C] border border-[#262B34] text-[#949DA9] hover:text-[#ECEFF4] disabled:opacity-35 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onDeleteScene(selectedScene.id)}
                disabled={project.scenes.length <= 1}
                aria-label="Delete scene"
                className="p-1.5 rounded bg-[#14171C] border border-[#262B34] text-[#949DA9] hover:text-[#EF4444] disabled:opacity-35 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-6 space-y-1">
              <label htmlFor="scene-narration" className="block text-[11px] font-medium text-[#949DA9]">
                Narration Line
              </label>
              <textarea
                id="scene-narration"
                rows={2}
                value={selectedScene.narration}
                onChange={(e) => onUpdateScene(selectedScene.id, { narration: e.target.value })}
                className="w-full px-2.5 py-1.5 text-xs bg-[#14171C] border border-[#262B34] rounded-md text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D] resize-none"
              />
            </div>

            <div className="md:col-span-4 space-y-1">
              <label htmlFor="scene-headline" className="block text-[11px] font-medium text-[#949DA9]">
                Headline Overlay
              </label>
              <input
                id="scene-headline"
                type="text"
                value={selectedScene.headlineOverlay}
                onChange={(e) => onUpdateScene(selectedScene.id, { headlineOverlay: e.target.value })}
                className="w-full px-2.5 py-1.5 text-xs bg-[#14171C] border border-[#262B34] rounded-md text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D]"
              />
            </div>

            <div className="md:col-span-2 space-y-1">
              <label htmlFor="scene-duration" className="block text-[11px] font-medium text-[#949DA9]">
                Duration (s)
              </label>
              <input
                id="scene-duration"
                type="number"
                min={1.5}
                max={30}
                step={0.5}
                value={selectedScene.durationSec}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val) && val >= 1 && val <= 30) {
                    onUpdateScene(selectedScene.id, { durationSec: val });
                  }
                }}
                className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-[#14171C] border border-[#262B34] rounded-md text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D]"
              />
            </div>

            {(!selectedScene.layout || selectedScene.layout === 'single') && (
              <>
                <div className="md:col-span-2 space-y-1">
                  <label htmlFor="scene-pose" className="block text-[11px] font-medium text-[#949DA9]">
                    Pose
                  </label>
                  <select
                    id="scene-pose"
                    value={selectedScene.pose}
                    onChange={(e) =>
                      onUpdateScene(selectedScene.id, { pose: e.target.value as StickmanPose })
                    }
                    className="w-full px-2 py-1.5 text-xs bg-[#14171C] border border-[#262B34] rounded-md text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D]"
                  >
                    {STICKMAN_POSES.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2 space-y-1">
                  <label htmlFor="scene-expression" className="block text-[11px] font-medium text-[#949DA9]">
                    Expression
                  </label>
                  <select
                    id="scene-expression"
                    value={selectedScene.expression}
                    onChange={(e) =>
                      onUpdateScene(selectedScene.id, { expression: e.target.value as StickmanExpression })
                    }
                    className="w-full px-2 py-1.5 text-xs bg-[#14171C] border border-[#262B34] rounded-md text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D]"
                  >
                    {STICKMAN_EXPRESSIONS.map((ex) => (
                      <option key={ex.id} value={ex.id}>
                        {ex.label}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            <div className={`${!selectedScene.layout || selectedScene.layout === 'single' ? 'md:col-span-2' : 'md:col-span-3'} space-y-1`}>
              <label htmlFor="scene-prop" className="block text-[11px] font-medium text-[#949DA9]">
                Prop
              </label>
              <select
                id="scene-prop"
                value={selectedScene.prop}
                onChange={(e) =>
                  onUpdateScene(selectedScene.id, { prop: e.target.value as SceneProp })
                }
                className="w-full px-2 py-1.5 text-xs bg-[#14171C] border border-[#262B34] rounded-md text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D]"
              >
                {SCENE_PROPS.map((pr) => (
                  <option key={pr.id} value={pr.id}>
                    {pr.label}
                  </option>
                ))}
              </select>
            </div>

            <div className={`${!selectedScene.layout || selectedScene.layout === 'single' ? 'md:col-span-2' : 'md:col-span-3'} space-y-1`}>
              <label htmlFor="scene-camera" className="block text-[11px] font-medium text-[#949DA9]">
                Camera
              </label>
              <select
                id="scene-camera"
                value={selectedScene.camera}
                onChange={(e) =>
                  onUpdateScene(selectedScene.id, { camera: e.target.value as CameraMove })
                }
                className="w-full px-2 py-1.5 text-xs bg-[#14171C] border border-[#262B34] rounded-md text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D]"
              >
                {CAMERA_MOVES.map((cm) => (
                  <option key={cm.id} value={cm.id}>
                    {cm.label}
                  </option>
                ))}
              </select>
            </div>

            <div className={`${!selectedScene.layout || selectedScene.layout === 'single' ? 'md:col-span-2' : 'md:col-span-3'} space-y-1`}>
              <label htmlFor="scene-transition" className="block text-[11px] font-medium text-[#949DA9]">
                Transition
              </label>
              <select
                id="scene-transition"
                value={selectedScene.transition || (selectedIndex === 0 ? 'cut' : 'fade')}
                onChange={(e) =>
                  onUpdateScene(selectedScene.id, { transition: e.target.value as SceneTransition })
                }
                className="w-full px-2 py-1.5 text-xs bg-[#14171C] border border-[#262B34] rounded-md text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D]"
              >
                {SCENE_TRANSITIONS.map((tr) => (
                  <option key={tr.id} value={tr.id}>
                    {tr.label}
                  </option>
                ))}
              </select>
            </div>

            <div className={`${!selectedScene.layout || selectedScene.layout === 'single' ? 'md:col-span-2' : 'md:col-span-3'} space-y-1`}>
              <label htmlFor="scene-sfx" className="block text-[11px] font-medium text-[#949DA9]">
                SFX Cue
              </label>
              <select
                id="scene-sfx"
                value={selectedScene.sfxCue}
                onChange={(e) => onUpdateScene(selectedScene.id, { sfxCue: e.target.value })}
                className="w-full px-2 py-1.5 text-xs bg-[#14171C] border border-[#262B34] rounded-md text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D]"
              >
                {BUILTIN_SFX_CUES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
                {sfxAssets.length > 0 && (
                  <optgroup label="Local /assets/sfx">
                    {sfxAssets.map((a) => (
                      <option key={a.filename} value={`sfx:${a.filename}`}>
                        {a.filename}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>
          </div>

          {/* Multi-Character Dialogue Controls (Single / Duo / Group up to 4) */}
          <div className="mt-3 pt-3 border-t border-[#1E232B] space-y-3">
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1">
                <span className="flex items-center gap-1 text-[11px] font-medium text-[#949DA9]">
                  <Users className="w-3 h-3" />
                  Layout
                </span>
                <div className="grid grid-cols-3 gap-1 p-0.5 bg-[#14171C] border border-[#262B34] rounded-md w-[186px]">
                  {(['single', 'duo', 'group'] as SceneLayout[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        if (mode === 'group') {
                          const existing =
                            selectedScene.characters && selectedScene.characters.length >= 2
                              ? selectedScene.characters
                              : createEvenlySpacedCharacters(3);
                          onUpdateScene(selectedScene.id, {
                            layout: 'group',
                            characters: existing,
                          });
                        } else {
                          onUpdateScene(selectedScene.id, {
                            layout: mode,
                            secondPose: selectedScene.secondPose || 'thinking',
                            secondExpression: selectedScene.secondExpression || 'neutral',
                            activeSpeaker: selectedScene.activeSpeaker || 'left',
                          });
                        }
                      }}
                      className={`py-1 text-[11px] font-medium capitalize rounded transition-colors cursor-pointer ${
                        (selectedScene.layout || 'single') === mode
                          ? 'bg-[#262B34] text-[#ECEFF4]'
                          : 'text-[#949DA9] hover:text-[#ECEFF4]'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              {selectedScene.layout === 'duo' && (
                <>
                  <div className="space-y-1">
                    <span className="block text-[11px] font-medium text-[#949DA9]">Speaker</span>
                    <div className="grid grid-cols-3 gap-1 p-0.5 bg-[#14171C] border border-[#262B34] rounded-md">
                      {(['left', 'right', 'both'] as ActiveSpeaker[]).map((sp) => (
                        <button
                          key={sp}
                          type="button"
                          onClick={() => onUpdateScene(selectedScene.id, { activeSpeaker: sp })}
                          className={`px-2 py-1 text-[11px] font-medium capitalize rounded transition-colors cursor-pointer ${
                            (selectedScene.activeSpeaker || 'left') === sp
                              ? 'bg-[#E5A00D]/20 text-[#F2B632]'
                              : 'text-[#949DA9] hover:text-[#ECEFF4]'
                          }`}
                        >
                          {sp}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1 min-w-[116px]">
                    <label htmlFor="scene-pose-a" className="block text-[11px] font-medium text-[#949DA9]">
                      Char A Pose
                    </label>
                    <select
                      id="scene-pose-a"
                      value={selectedScene.pose}
                      onChange={(e) =>
                        onUpdateScene(selectedScene.id, { pose: e.target.value as StickmanPose })
                      }
                      className="w-full px-2 py-1.5 text-xs bg-[#14171C] border border-[#262B34] rounded-md text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D]"
                    >
                      {STICKMAN_POSES.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1 min-w-[116px]">
                    <label htmlFor="scene-expr-a" className="block text-[11px] font-medium text-[#949DA9]">
                      Char A Mood
                    </label>
                    <select
                      id="scene-expr-a"
                      value={selectedScene.expression}
                      onChange={(e) =>
                        onUpdateScene(selectedScene.id, {
                          expression: e.target.value as StickmanExpression,
                        })
                      }
                      className="w-full px-2 py-1.5 text-xs bg-[#14171C] border border-[#262B34] rounded-md text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D]"
                    >
                      {STICKMAN_EXPRESSIONS.map((ex) => (
                        <option key={ex.id} value={ex.id}>
                          {ex.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1 min-w-[116px]">
                    <label htmlFor="scene-pose-b" className="block text-[11px] font-medium text-[#949DA9]">
                      Char B Pose
                    </label>
                    <select
                      id="scene-pose-b"
                      value={selectedScene.secondPose || 'thinking'}
                      onChange={(e) =>
                        onUpdateScene(selectedScene.id, { secondPose: e.target.value as StickmanPose })
                      }
                      className="w-full px-2 py-1.5 text-xs bg-[#14171C] border border-[#262B34] rounded-md text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D]"
                    >
                      {STICKMAN_POSES.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1 min-w-[116px]">
                    <label htmlFor="scene-expr-b" className="block text-[11px] font-medium text-[#949DA9]">
                      Char B Mood
                    </label>
                    <select
                      id="scene-expr-b"
                      value={selectedScene.secondExpression || 'neutral'}
                      onChange={(e) =>
                        onUpdateScene(selectedScene.id, {
                          secondExpression: e.target.value as StickmanExpression,
                        })
                      }
                      className="w-full px-2 py-1.5 text-xs bg-[#14171C] border border-[#262B34] rounded-md text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D]"
                    >
                      {STICKMAN_EXPRESSIONS.map((ex) => (
                        <option key={ex.id} value={ex.id}>
                          {ex.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1 min-w-[155px] flex-1">
                    <label htmlFor="scene-voice-b" className="block text-[11px] font-medium text-[#949DA9]">
                      Char B Voice (when Right speaks)
                    </label>
                    <select
                      id="scene-voice-b"
                      value={selectedScene.secondVoice || ''}
                      onChange={(e) =>
                        onUpdateScene(selectedScene.id, { secondVoice: e.target.value || undefined })
                      }
                      className="w-full px-2 py-1.5 text-xs bg-[#14171C] border border-[#262B34] rounded-md text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D]"
                    >
                      <option value="">Same as project voice</option>
                      {voiceChoices.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label} · {v.locale}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}

              {selectedScene.layout === 'group' && (
                <button
                  type="button"
                  disabled={(selectedScene.characters?.length || 0) >= 4}
                  onClick={() => {
                    const current = selectedScene.characters || createEvenlySpacedCharacters(2);
                    if (current.length >= 4) return;
                    const idx = current.length;
                    const names = ['Alex', 'Maya', 'Sam', 'Kai'];
                    const added: SceneCharacter = {
                      id: `char-${Date.now()}-${idx + 1}`,
                      name: names[idx] || `Char ${idx + 1}`,
                      positionX: Number(Math.min(0.86, 0.2 + idx * 0.22).toFixed(2)),
                      facing: idx % 2 === 0 ? 'right' : 'left',
                      pose: 'explaining',
                      expression: 'neutral',
                      color: CHARACTER_COLORS[idx % CHARACTER_COLORS.length],
                      isSpeaking: false,
                    };
                    onUpdateScene(selectedScene.id, { characters: [...current, added] });
                  }}
                  className="px-2.5 py-1.5 flex items-center gap-1 rounded-md bg-[#14171C] hover:bg-[#1C2027] border border-[#262B34] text-[11px] font-medium text-[#ECEFF4] disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3 h-3" />
                  Add Character ({selectedScene.characters?.length || 0}/4)
                </button>
              )}
            </div>

            {selectedScene.layout === 'group' && (selectedScene.characters?.length || 0) > 0 && (
              <div className="space-y-2">
                {(selectedScene.characters || []).map((ch, ci) => {
                  const updateChar = (patch: Partial<SceneCharacter>) => {
                    const next = (selectedScene.characters || []).map((item) =>
                      item.id === ch.id ? { ...item, ...patch } : item,
                    );
                    onUpdateScene(selectedScene.id, { characters: next });
                  };
                  const removeChar = () => {
                    const cur = selectedScene.characters || [];
                    if (cur.length <= 2) return;
                    onUpdateScene(selectedScene.id, {
                      characters: cur.filter((item) => item.id !== ch.id),
                    });
                  };
                  return (
                    <div
                      key={ch.id}
                      className="p-2 bg-[#14171C] border border-[#262B34] rounded-md flex flex-wrap items-center gap-2"
                    >
                      <input
                        type="text"
                        value={ch.name}
                        onChange={(e) => updateChar({ name: e.target.value })}
                        placeholder={`Char ${ci + 1}`}
                        className="w-20 px-2 py-1 text-xs bg-[#0E1013] border border-[#262B34] rounded text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D]"
                      />
                      <button
                        type="button"
                        onClick={() => updateChar({ isSpeaking: !ch.isSpeaking })}
                        className={`px-2 py-1 text-[10px] font-medium rounded border cursor-pointer whitespace-nowrap ${
                          ch.isSpeaking
                            ? 'bg-[#E5A00D]/20 border-[#E5A00D]/50 text-[#F2B632]'
                            : 'bg-[#0E1013] border-[#262B34] text-[#949DA9]'
                        }`}
                      >
                        {ch.isSpeaking ? 'Speaking' : 'Listening'}
                      </button>
                      <button
                        type="button"
                        onClick={() => updateChar({ facing: ch.facing === 'left' ? 'right' : 'left' })}
                        className="px-2 py-1 text-[10px] font-mono bg-[#0E1013] border border-[#262B34] rounded text-[#949DA9] hover:text-[#ECEFF4] cursor-pointer"
                        title="Toggle facing direction"
                      >
                        {ch.facing === 'left' ? '← Face' : 'Face →'}
                      </button>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-mono text-[#68707D]">
                          X {Math.round(ch.positionX * 100)}%
                        </span>
                        <input
                          type="range"
                          min={0.14}
                          max={0.86}
                          step={0.02}
                          value={ch.positionX}
                          onChange={(e) => updateChar({ positionX: Number(e.target.value) })}
                          aria-label={`${ch.name} horizontal position`}
                          className="w-16 studio-slider cursor-pointer"
                        />
                      </div>
                      <select
                        value={ch.pose}
                        onChange={(e) => updateChar({ pose: e.target.value as StickmanPose })}
                        className="px-1.5 py-1 text-[11px] bg-[#0E1013] border border-[#262B34] rounded text-[#ECEFF4]"
                      >
                        {STICKMAN_POSES.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                      <select
                        value={ch.expression}
                        onChange={(e) => updateChar({ expression: e.target.value as StickmanExpression })}
                        className="px-1.5 py-1 text-[11px] bg-[#0E1013] border border-[#262B34] rounded text-[#ECEFF4]"
                      >
                        {STICKMAN_EXPRESSIONS.map((ex) => (
                          <option key={ex.id} value={ex.id}>
                            {ex.label}
                          </option>
                        ))}
                      </select>
                      <div className="flex items-center gap-1">
                        {CHARACTER_COLORS.slice(0, 5).map((col) => (
                          <button
                            key={col}
                            type="button"
                            onClick={() => updateChar({ color: col })}
                            aria-label={`Set ${ch.name} color ${col}`}
                            className={`w-3.5 h-3.5 rounded-full border cursor-pointer ${
                              (ch.color || '#F5F7FA') === col ? 'border-white scale-110' : 'border-transparent'
                            }`}
                            style={{ backgroundColor: col }}
                          />
                        ))}
                      </div>
                      <select
                        value={ch.voice || ''}
                        onChange={(e) => updateChar({ voice: e.target.value || undefined })}
                        className="px-1.5 py-1 text-[11px] bg-[#0E1013] border border-[#262B34] rounded text-[#ECEFF4] max-w-[140px]"
                      >
                        <option value="">Default voice</option>
                        {voiceChoices.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label}
                          </option>
                        ))}
                      </select>
                      {(selectedScene.characters?.length || 0) > 2 && (
                        <button
                          type="button"
                          onClick={removeChar}
                          aria-label={`Remove ${ch.name}`}
                          className="p-1 text-[#949DA9] hover:text-[#EF4444] cursor-pointer ml-auto"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Cinematic Anime-Stickman (AI Video) Storyboard & Clip Controls */}
          {project.renderMode === 'ai-video' && (
            <div className="mt-3 pt-3 border-t border-[#1E232B] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-[#ECEFF4]">
                  <Clapperboard className="w-3.5 h-3.5 text-[#E5A00D]" />
                  AI Video Shot &amp; 5s Clip
                </span>
                <button
                  type="button"
                  onClick={() => onGenerateSceneClip(selectedScene.id)}
                  disabled={generatingClipSceneId === selectedScene.id}
                  className="px-2.5 py-1 flex items-center gap-1.5 rounded bg-[#E5A00D] hover:bg-[#F2B632] text-[#0E1013] text-[11px] font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <Clapperboard className="w-3 h-3" />
                  {generatingClipSceneId === selectedScene.id
                    ? 'Generating Clip...'
                    : selectedScene.clipUrl
                      ? 'Regenerate 5s Clip'
                      : 'Generate 5s Clip'}
                </button>
              </div>

              {/* Village Cast Scene Casting & Speaker Voice Router */}
              {villageCharacters.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[#949DA9]">
                      Characters in Scene (click to toggle)
                    </span>
                    <div className="flex items-center gap-1.5">
                      <label htmlFor="scene-speaker-id" className="text-[10px] text-[#68707D]">
                        Dialogue Voice:
                      </label>
                      <select
                        id="scene-speaker-id"
                        value={selectedScene.speakerId || 'narrator'}
                        onChange={(e) => onUpdateScene(selectedScene.id, { speakerId: e.target.value })}
                        className="px-2 py-0.5 text-[11px] bg-[#14171C] border border-[#262B34] rounded text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D]"
                      >
                        <option value="narrator">Narrator (project voice)</option>
                        {villageCharacters.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({c.voice.replace(/^[a-z]{2}-[A-Z]{2}-/, '').replace(/Neural$/, '')})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {villageCharacters.map((ch) => {
                      const active = (selectedScene.castIds || []).includes(ch.id);
                      return (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() => {
                            const cur = selectedScene.castIds || [];
                            const next = active
                              ? cur.filter((id) => id !== ch.id)
                              : [...cur.slice(-3), ch.id];
                            onUpdateScene(selectedScene.id, { castIds: next });
                          }}
                          className={`flex items-center gap-1.5 pr-2 pl-1 py-0.5 rounded border text-[10px] font-medium cursor-pointer transition-colors ${
                            active
                              ? 'bg-[#E5A00D]/20 border-[#E5A00D]/70 text-[#F2B632]'
                              : 'bg-[#14171C] border-[#262B34] text-[#949DA9] hover:text-[#ECEFF4]'
                          }`}
                        >
                          {ch.referenceImageUrl && (
                            <img
                              src={ch.referenceImageUrl}
                              alt={ch.name}
                              className="w-4 h-5 rounded-sm object-cover shrink-0"
                            />
                          )}
                          <span>{ch.name.replace(/^The\s+/, '')}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                <div className="md:col-span-3 space-y-1">
                  <label htmlFor="scene-setting" className="block text-[11px] font-medium text-[#949DA9]">
                    Background / Setting
                  </label>
                  <select
                    id="scene-setting"
                    value={selectedScene.customBackground ? `bg:${selectedScene.customBackground}` : (selectedScene.setting || 'coastal_alley')}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val.startsWith('bg:')) {
                        onUpdateScene(selectedScene.id, { customBackground: val.slice(3) });
                      } else {
                        const nextSetting = val as VillageSettingId;
                        const meta = VILLAGE_SETTINGS.find((s) => s.id === nextSetting);
                        onUpdateScene(selectedScene.id, {
                          setting: nextSetting,
                          customBackground: undefined,
                          sfxPrompt: selectedScene.sfxPrompt || meta?.defaultSfx || '',
                        });
                      }
                    }}
                    className="w-full px-2 py-1.5 text-xs bg-[#14171C] border border-[#262B34] rounded-md text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D]"
                  >
                    <optgroup label="Built-in Village Settings">
                      {VILLAGE_SETTINGS.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.label}
                        </option>
                      ))}
                    </optgroup>
                    {backgroundAssets.length > 0 && (
                      <optgroup label="Uploaded /assets/backgrounds">
                        {backgroundAssets.map((bg) => (
                          <option key={bg.filename} value={`bg:${bg.filename}`}>
                            {bg.filename}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>

                <div className="md:col-span-3 space-y-1">
                  <label htmlFor="scene-camera-shot" className="block text-[11px] font-medium text-[#949DA9]">
                    Camera Shot
                  </label>
                  <select
                    id="scene-camera-shot"
                    value={selectedScene.villageCamera || 'medium_tracking'}
                    onChange={(e) => {
                      const vCam = e.target.value as VillageCameraShot;
                      onUpdateScene(selectedScene.id, {
                        villageCamera: vCam,
                        cameraShot: vCam.replace(/_/g, ' '),
                      });
                    }}
                    className="w-full px-2 py-1.5 text-xs bg-[#14171C] border border-[#262B34] rounded-md text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D]"
                  >
                    {VILLAGE_CAMERA_SHOTS.map((shot) => (
                      <option key={shot.id} value={shot.id}>
                        {shot.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-3 space-y-1">
                  <label htmlFor="scene-visual-prompt" className="block text-[11px] font-medium text-[#949DA9]">
                    Action Note
                  </label>
                  <textarea
                    id="scene-visual-prompt"
                    rows={1}
                    value={selectedScene.visualPrompt || ''}
                    onChange={(e) => onUpdateScene(selectedScene.id, { visualPrompt: e.target.value })}
                    placeholder="Riding past green shutters with envelope..."
                    className="w-full px-2 py-1.5 text-[11px] bg-[#14171C] border border-[#262B34] rounded-md text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D] resize-none"
                  />
                </div>

                <div className="md:col-span-3 space-y-1">
                  <label htmlFor="scene-sfx-prompt" className="block text-[11px] font-medium text-[#949DA9]">
                    Ambient SFX Cues
                  </label>
                  <input
                    id="scene-sfx-prompt"
                    type="text"
                    value={selectedScene.sfxPrompt || ''}
                    onChange={(e) => onUpdateScene(selectedScene.id, { sfxPrompt: e.target.value })}
                    placeholder="bicycle bell, ocean waves, birds"
                    className="w-full px-2 py-1.5 text-[11px] bg-[#14171C] border border-[#262B34] rounded-md text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D]"
                  />
                </div>
              </div>

              <div className="px-2.5 py-1.5 bg-[#14171C] border border-[#262B34] rounded-md">
                <span className="block text-[10px] font-mono uppercase tracking-wider text-[#68707D]">
                  Auto-Compiled Locked Visual Prompt (every cast character + Ghibli continuity)
                </span>
                <p className="text-[11px] text-[#949DA9] leading-snug mt-0.5 line-clamp-3">
                  {compileVillageVisualPrompt(project, selectedScene, villageCharacters)}
                </p>
              </div>

              {selectedScene.clipError && (
                <p className="text-[11px] text-[#F59E0B] bg-[#F59E0B]/10 border border-[#F59E0B]/25 rounded px-2.5 py-1.5">
                  {selectedScene.clipError}
                </p>
              )}

              {selectedScene.clipUrl && (
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 p-2 bg-[#14171C] border border-[#262B34] rounded-md">
                  <video
                    src={selectedScene.clipUrl}
                    controls
                    muted
                    playsInline
                    className="w-44 aspect-video rounded bg-black border border-[#262B34] shrink-0"
                  />
                  <div className="text-[11px] text-[#949DA9] space-y-0.5 min-w-0">
                    <p className="font-semibold text-[#22C55E]">Clip ready</p>
                    <p className="font-mono text-[#68707D] truncate">{selectedScene.clipFilename}</p>
                    <p className="text-[#68707D]">Provider: {selectedScene.clipProvider || 'mock'}</p>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </main>
  );
}
