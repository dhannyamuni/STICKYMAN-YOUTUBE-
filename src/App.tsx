import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AssetsListing,
  DoctorReport,
  OutputRecord,
  Project,
  RenderJobStatus,
  Scene,
  VillageCharacter,
} from './shared/types.ts';
import {
  buildProjectFromTemplate,
  createDefaultProject,
  createScene,
  DEFAULT_TAMIL_VOICE,
  detectRequestedAspectRatio,
  detectTamilContent,
  shouldUseTamilVoice,
  splitScriptToScenes,
  type NicheTemplate,
} from './shared/presets.ts';
import { compileVillageVisualPrompt } from './shared/village.ts';
import {
  estimateWordTimings,
  formatSrt,
  formatVtt,
  getTotalDuration,
} from './shared/subtitles.ts';
import { AlertTriangle, X } from 'lucide-react';
import {
  findSceneAtTime,
  preloadVillageSceneAssets,
  renderAnimeStoryboardCard,
  renderSceneOverlayLayer,
  renderTrendingThumbnail,
  setRendererVillageLibrary,
  type TrendingThumbnailPreset,
} from './engine/renderer.ts';
import { playBuiltinSfxPreview } from './engine/previewAudio.ts';
import { runLocalRender } from './utils/exportClient.ts';
import { TopBar, type StudioTab } from './components/TopBar.tsx';
import { ScriptPanel, type VideoProviderMeta } from './components/ScriptPanel.tsx';
import { StageAndTimeline } from './components/StageAndTimeline.tsx';
import { AudioExportPanel } from './components/AudioExportPanel.tsx';
import { CharactersGalleryView } from './components/CharactersGalleryView.tsx';
import { RoundtableStageView } from './components/RoundtableStageView.tsx';
import { RendersView } from './components/RendersView.tsx';
import { SetupView } from './components/SetupView.tsx';
import { CharacterLibraryDrawer } from './components/CharacterLibraryDrawer.tsx';
import { ModelOptimizerDrawer } from './components/ModelOptimizerDrawer.tsx';
import { ErrorToast, showErrorToast, showNoticeToast } from './components/ErrorToast.tsx';
import {
  buildStoryboardCacheKey,
  clearStoryboardCache,
  getCachedStoryboard,
  loadRouterSettings,
  saveRouterSettings,
  setCachedStoryboard,
} from './lib/llm/storage.ts';
import type {
  LlmDiscoveryResponse,
  RouterSettings,
} from './lib/llm/types.ts';

const STORAGE_KEY = 'stickman_video_director_project_v1';

function loadInitialProject(): Project {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Project;
      if (parsed && Array.isArray(parsed.scenes) && parsed.scenes.length > 0) {
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  return createDefaultProject();
}

function downloadTextFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>(() => {
    if (typeof window === 'undefined') return 'studio';
    const p = window.location.pathname.replace(/\/+$/, '');
    if (p === '/characters') return 'characters';
    if (p === '/roundtable') return 'roundtable';
    return 'studio';
  });
  const [project, setProject] = useState<Project>(loadInitialProject);
  const [selectedSceneId, setSelectedSceneId] = useState<string | null>(
    () => loadInitialProject().scenes[0]?.id || null,
  );
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [loopSelectedScene, setLoopSelectedScene] = useState(false);
  const [browserSpeechPreview, setBrowserSpeechPreview] = useState(true);

  const [doctor, setDoctor] = useState<DoctorReport | null>(null);
  const [doctorLoading, setDoctorLoading] = useState(false);
  const [assets, setAssets] = useState<AssetsListing>({ bgm: [], sfx: [], backgrounds: [] });
  const [extensionFetchWarning, setExtensionFetchWarning] = useState<string | null>(null);
  const [outputs, setOutputs] = useState<OutputRecord[]>([]);
  const [outputsLoading, setOutputsLoading] = useState(false);

  const [isGeneratingStoryboard, setIsGeneratingStoryboard] = useState(false);
  const [storyboardError, setStoryboardError] = useState<string | null>(null);

  const [isSynthesizingTts, setIsSynthesizingTts] = useState(false);
  const [isPreviewingVoice, setIsPreviewingVoice] = useState(false);
  const [synthesizingSceneId, setSynthesizingSceneId] = useState<string | null>(null);
  const [availableVoices, setAvailableVoices] = useState<Array<{ id: string; label: string; locale: string }>>([]);
  const [ttsError, setTtsError] = useState<string | null>(null);
  const [ttsNotice, setTtsNotice] = useState<string | null>(null);

  const [historyPast, setHistoryPast] = useState<Project[]>([]);
  const [historyFuture, setHistoryFuture] = useState<Project[]>([]);
  const lastHistoryPushRef = useRef<number>(0);

  const [renderJob, setRenderJob] = useState<RenderJobStatus | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const renderAbortRef = useRef<AbortController | null>(null);

  const [videoProvider, setVideoProvider] = useState<VideoProviderMeta | null>(null);
  const [generatingClipSceneId, setGeneratingClipSceneId] = useState<string | null>(null);
  const [isGeneratingClips, setIsGeneratingClips] = useState(false);
  const [isAssemblingVideo, setIsAssemblingVideo] = useState(false);
  const [aiVideoNotice, setAiVideoNotice] = useState<string | null>(null);
  const [aiVideoError, setAiVideoError] = useState<string | null>(null);

  const [villageCharacters, setVillageCharacters] = useState<VillageCharacter[]>([]);
  const [charactersDrawerOpen, setCharactersDrawerOpen] = useState(false);

  const [routerSettings, setRouterSettings] = useState<RouterSettings>(loadRouterSettings);
  const [llmDiscovery, setLlmDiscovery] = useState<LlmDiscoveryResponse | null>(null);
  const [llmDiscovering, setLlmDiscovering] = useState(false);
  const [modelRouterOpen, setModelRouterOpen] = useState(false);
  const [regeneratingSceneId, setRegeneratingSceneId] = useState<string | null>(null);

  const lastSceneTriggerRef = useRef<string | null>(null);
  const sceneAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewVoiceAudioRef = useRef<HTMLAudioElement | null>(null);
  const bgmAudioRef = useRef<HTMLAudioElement | null>(null);
  const sfxAudioRef = useRef<HTMLAudioElement | null>(null);

  const totalDuration = useMemo(() => getTotalDuration(project.scenes), [project.scenes]);

  const commitProject = useCallback((updater: (prev: Project) => Project, forcePush = false) => {
    setProject((prev) => {
      const next = updater(prev);
      if (next === prev) return prev;
      const now = Date.now();
      if (forcePush || now - lastHistoryPushRef.current > 450) {
        setHistoryPast((p) => [...p.slice(-39), prev]);
        setHistoryFuture([]);
        lastHistoryPushRef.current = now;
      }
      return next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    if (historyPast.length === 0) return;
    const previous = historyPast[historyPast.length - 1];
    setHistoryPast((past) => past.slice(0, -1));
    setHistoryFuture((future) => [project, ...future.slice(0, 39)]);
    setProject(previous);
    if (!previous.scenes.some((s) => s.id === selectedSceneId)) {
      setSelectedSceneId(previous.scenes[0]?.id || null);
    }
    lastHistoryPushRef.current = 0;
  }, [historyPast, project, selectedSceneId]);

  const handleRedo = useCallback(() => {
    if (historyFuture.length === 0) return;
    const next = historyFuture[0];
    setHistoryFuture((future) => future.slice(1));
    setHistoryPast((past) => [...past.slice(-39), project]);
    setProject(next);
    if (!next.scenes.some((s) => s.id === selectedSceneId)) {
      setSelectedSceneId(next.scenes[0]?.id || null);
    }
    lastHistoryPushRef.current = 0;
  }, [historyFuture, project, selectedSceneId]);

  // Persist project draft locally
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
    } catch {
      // ignore quota errors
    }
  }, [project]);

  const fetchDoctor = useCallback(async () => {
    setDoctorLoading(true);
    try {
      const res = await fetch('/api/doctor');
      if (res.ok) setDoctor((await res.json()) as DoctorReport);
    } catch {
      // ignore network failure
    } finally {
      setDoctorLoading(false);
    }
  }, []);

  const fetchAssets = useCallback(async () => {
    try {
      const res = await fetch('/api/assets');
      if (res.ok) setAssets((await res.json()) as AssetsListing);
    } catch {
      // ignore
    }
  }, []);

  const fetchOutputs = useCallback(async () => {
    setOutputsLoading(true);
    try {
      const res = await fetch('/api/outputs');
      if (res.ok) {
        const data = (await res.json()) as { outputs?: OutputRecord[] };
        setOutputs(data.outputs || []);
      }
    } catch {
      // ignore
    } finally {
      setOutputsLoading(false);
    }
  }, []);

  const fetchVoices = useCallback(async (locale = 'en') => {
    try {
      const res = await fetch(`/api/tts/voices?locale=${encodeURIComponent(locale)}`);
      if (res.ok) {
        const data = (await res.json()) as {
          voices?: Array<{ id: string; label: string; locale: string }>;
        };
        if (data.voices && data.voices.length > 0) setAvailableVoices(data.voices);
      }
    } catch {
      // keep curated defaults
    }
  }, []);

  const fetchVideoProvider = useCallback(async () => {
    try {
      const res = await fetch('/api/ai-video/provider');
      if (res.ok) setVideoProvider((await res.json()) as VideoProviderMeta);
    } catch {
      // ignore
    }
  }, []);

  const fetchCharacters = useCallback(async () => {
    try {
      const res = await fetch('/api/characters');
      if (res.ok) {
        const data = (await res.json()) as { characters?: VillageCharacter[] };
        const chars = data.characters || [];
        setVillageCharacters(chars);
        setRendererVillageLibrary(chars);
      }
    } catch {
      // ignore
    }
  }, []);

  const fetchLlmDiscovery = useCallback(
    async (baseUrl?: string, useCloud?: boolean) => {
      const targetBaseUrl = baseUrl ?? routerSettings.ollamaBaseUrl;
      setLlmDiscovering(true);
      try {
        const res = await fetch('/api/llm/models', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ollamaBaseUrl: targetBaseUrl,
            useOllamaCloud: useCloud ?? routerSettings.useOllamaCloud,
          }),
        });
        if (res.ok) {
          setLlmDiscovery((await res.json()) as LlmDiscoveryResponse);
        } else {
          setLlmDiscovery((prev) => ({
            checkedAt: new Date().toISOString(),
            ollamaBaseUrl: targetBaseUrl,
            ollamaReachable: false,
            ollamaError: 'Offline',
            ollamaModels: [],
            ollamaCloudConfigured: prev?.ollamaCloudConfigured ?? false,
            ollamaCloudReachable: false,
            ollamaCloudModels: [],
            geminiConfigured: prev?.geminiConfigured ?? false,
          }));
        }
      } catch {
        // Quietly mark local Ollama unreachable so Gemini Only / Offline modes keep running cleanly
        setLlmDiscovery((prev) => ({
          checkedAt: new Date().toISOString(),
          ollamaBaseUrl: targetBaseUrl,
          ollamaReachable: false,
          ollamaError: 'Offline',
          ollamaModels: [],
          ollamaCloudConfigured: prev?.ollamaCloudConfigured ?? false,
          ollamaCloudReachable: false,
          ollamaCloudModels: [],
          geminiConfigured: prev?.geminiConfigured ?? false,
        }));
      } finally {
        setLlmDiscovering(false);
      }
    },
    [routerSettings.ollamaBaseUrl, routerSettings.useOllamaCloud],
  );

  // Detect external browser extension fetch interference without crashing the app
  useEffect(() => {
    const isExtFetchConflict = (msg: string, src = ''): boolean => {
      const combined = `${msg} ${src}`;
      return /cannot set property fetch|chrome-extension:\/\/.*fetch|moz-extension:\/\/.*fetch/i.test(combined);
    };
    const onError = (event: ErrorEvent) => {
      if (isExtFetchConflict(event.message || '', event.filename || '')) {
        setExtensionFetchWarning(
          'A browser extension attempted to override window.fetch. Stickman Director is unaffected—if network calls fail, pause ad/request-blocker extensions on localhost.',
        );
      }
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      const reasonText =
        event.reason instanceof Error
          ? `${event.reason.message} ${event.reason.stack || ''}`
          : String(event.reason || '');
      if (isExtFetchConflict(reasonText)) {
        event.preventDefault();
        setExtensionFetchWarning(
          'A browser extension attempted to override window.fetch. Stickman Director is unaffected—if network calls fail, pause ad/request-blocker extensions on localhost.',
        );
      } else if (/ECONNREFUSED|127\.0\.0\.1:11434|Failed to fetch/i.test(reasonText)) {
        // Quietly handle unreachable local Ollama rejections
        event.preventDefault();
      }
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);

  const handleChangeRouterSettings = useCallback((next: RouterSettings) => {
    setRouterSettings(next);
    saveRouterSettings(next);
  }, []);

  const handleClearStoryboardCache = useCallback(() => {
    clearStoryboardCache();
    showNoticeToast('Cleared local storyboard cache.');
  }, []);

  useEffect(() => {
    fetchDoctor();
    fetchAssets();
    fetchOutputs();
    fetchVideoProvider();
    fetchCharacters();
    fetchLlmDiscovery();
    fetchVoices(project.voiceLocaleFilter || 'en');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchDoctor, fetchAssets, fetchOutputs, fetchVideoProvider, fetchCharacters, fetchVoices]);

  // Clean up audio & speech synthesis helper
  const stopPreviewAudio = useCallback(() => {
    if (sceneAudioRef.current) {
      sceneAudioRef.current.pause();
      sceneAudioRef.current = null;
    }
    if (bgmAudioRef.current) {
      bgmAudioRef.current.pause();
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  // Trigger scene audio / SFX when entering a new scene during playback
  const triggerSceneAudio = useCallback(
    (scene: Scene, localTimeSec: number) => {
      // Stop prior voice audio
      if (sceneAudioRef.current) {
        sceneAudioRef.current.pause();
        sceneAudioRef.current = null;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }

      // SFX cue at scene start
      if (localTimeSec < 0.35 && scene.sfxCue && scene.sfxCue !== 'none') {
        if (scene.sfxCue.startsWith('sfx:')) {
          const fname = scene.sfxCue.slice(4);
          const sfxItem = assets.sfx.find((a) => a.filename === fname);
          if (sfxItem) {
            const audio = new Audio(sfxItem.url);
            audio.volume = 0.6;
            sfxAudioRef.current = audio;
            audio.play().catch(() => {});
          }
        } else {
          playBuiltinSfxPreview(scene.sfxCue);
        }
      }

      // Real edge-tts MP3 takes precedence over browser speech synthesis
      if (scene.audioUrl) {
        const audio = new Audio(scene.audioUrl);
        audio.currentTime = Math.max(0, localTimeSec);
        sceneAudioRef.current = audio;
        audio.play().catch(() => {});
      } else if (
        browserSpeechPreview &&
        localTimeSec < 0.4 &&
        scene.narration.trim() &&
        typeof window !== 'undefined' &&
        'speechSynthesis' in window
      ) {
        const utter = new SpeechSynthesisUtterance(scene.narration);
        const rateMatch = project.speechRate.match(/^([+-]?\d+)%$/);
        const pct = rateMatch ? Number(rateMatch[1]) : 0;
        utter.rate = Math.max(0.75, Math.min(1.4, 1 + pct / 100));
        window.speechSynthesis.speak(utter);
      }
    },
    [assets.sfx, browserSpeechPreview, project.speechRate],
  );

  // Selected scene bounds for "Preview Scene" loop mode
  const selectedBounds = useMemo(() => {
    let cursor = 0;
    for (const s of project.scenes) {
      const dur = Math.max(0.5, s.durationSec);
      if (s.id === selectedSceneId) return { start: cursor, end: cursor + dur, scene: s };
      cursor += dur;
    }
    return null;
  }, [project.scenes, selectedSceneId]);

  // Playback loop via requestAnimationFrame
  useEffect(() => {
    if (!isPlaying) {
      stopPreviewAudio();
      lastSceneTriggerRef.current = null;
      return;
    }

    // Start BGM preview if selected
    if (project.bgmTrack) {
      const bgmItem = assets.bgm.find((a) => a.filename === project.bgmTrack);
      if (bgmItem) {
        if (!bgmAudioRef.current || bgmAudioRef.current.dataset.src !== bgmItem.url) {
          const el = new Audio(bgmItem.url);
          el.loop = true;
          el.dataset.src = bgmItem.url;
          bgmAudioRef.current = el;
        }
        bgmAudioRef.current.volume = project.autoDucking
          ? Math.max(0.05, project.bgmVolume * 0.45)
          : project.bgmVolume;
        bgmAudioRef.current.play().catch(() => {});
      }
    }

    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;

      setCurrentTimeSec((prev) => {
        let next = prev + dt;
        if (loopSelectedScene && selectedBounds) {
          if (next >= selectedBounds.end || next < selectedBounds.start) {
            next = selectedBounds.start;
            lastSceneTriggerRef.current = null;
          }
        } else if (next >= totalDuration) {
          setIsPlaying(false);
          return 0;
        }

        const active = findSceneAtTime(project.scenes, next);
        if (active && lastSceneTriggerRef.current !== active.scene.id) {
          lastSceneTriggerRef.current = active.scene.id;
          triggerSceneAudio(active.scene, active.localTime);
        }
        return next;
      });

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(rafId);
      stopPreviewAudio();
    };
  }, [
    isPlaying,
    loopSelectedScene,
    selectedBounds,
    totalDuration,
    project.scenes,
    project.bgmTrack,
    project.bgmVolume,
    project.autoDucking,
    assets.bgm,
    triggerSceneAudio,
    stopPreviewAudio,
  ]);

  const handleUpdateProject = useCallback(
    (patch: Partial<Project>) => {
      let switchedToTamil = false;
      commitProject((prev) => {
        const next: Project = { ...prev, ...patch };
        if (
          patch.voice === undefined &&
          patch.voiceLocaleFilter === undefined &&
          (patch.rawScript !== undefined || patch.topic !== undefined)
        ) {
          const prevHasTamil = detectTamilContent(`${prev.topic || ''}\n${prev.rawScript || ''}`);
          const nextHasTamil = detectTamilContent(`${next.topic || ''}\n${next.rawScript || ''}`);
          if (!prevHasTamil && nextHasTamil && !next.voice.startsWith('ta-')) {
            next.voiceLocaleFilter = 'ta';
            next.voice = DEFAULT_TAMIL_VOICE;
            switchedToTamil = true;
          }
        }
        return next;
      });
      if (switchedToTamil) {
        void fetchVoices('ta');
      }
    },
    [commitProject, fetchVoices],
  );

  const handleUpdateScene = useCallback(
    (sceneId: string, patch: Partial<Scene>) => {
      let switchedToTamil = false;
      commitProject((prev) => {
        const nextScenes = prev.scenes.map((s) => {
          if (s.id !== sceneId) return s;
          const updated: Scene = { ...s, ...patch };
          if (patch.narration !== undefined && patch.narration !== s.narration) {
            updated.audioUrl = undefined;
            updated.audioFilename = undefined;
            updated.wordTimings = estimateWordTimings(updated.narration, updated.durationSec);
          } else if (patch.durationSec !== undefined && !updated.audioUrl) {
            updated.wordTimings = estimateWordTimings(updated.narration, updated.durationSec);
          }
          return updated;
        });
        const next: Project = { ...prev, scenes: nextScenes };
        if (
          patch.narration !== undefined &&
          detectTamilContent(patch.narration) &&
          !prev.voice.startsWith('ta-')
        ) {
          next.voiceLocaleFilter = 'ta';
          next.voice = DEFAULT_TAMIL_VOICE;
          switchedToTamil = true;
        }
        return next;
      });
      if (switchedToTamil) {
        void fetchVoices('ta');
      }
    },
    [commitProject, fetchVoices],
  );

  const handleAddScene = useCallback(() => {
    const newScene = createScene({
      id: `scene-${Date.now()}`,
      narration: 'Explain your next key point clearly in one crisp sentence.',
      headlineOverlay: 'Next Key Point',
      durationSec: 5.5,
      pose: 'explaining',
      expression: 'neutral',
      prop: 'lightbulb',
      camera: 'static',
      sfxCue: 'pop',
    });
    commitProject((prev) => ({ ...prev, scenes: [...prev.scenes, newScene] }), true);
    setSelectedSceneId(newScene.id);
  }, [commitProject]);

  const handleDeleteScene = useCallback(
    (sceneId: string) => {
      commitProject((prev) => {
        if (prev.scenes.length <= 1) return prev;
        const filtered = prev.scenes.filter((s) => s.id !== sceneId);
        if (selectedSceneId === sceneId) setSelectedSceneId(filtered[0]?.id || null);
        return { ...prev, scenes: filtered };
      }, true);
    },
    [selectedSceneId, commitProject],
  );

  const handleMoveScene = useCallback(
    (sceneId: string, dir: -1 | 1) => {
      commitProject((prev) => {
        const idx = prev.scenes.findIndex((s) => s.id === sceneId);
        if (idx < 0) return prev;
        const target = idx + dir;
        if (target < 0 || target >= prev.scenes.length) return prev;
        const next = [...prev.scenes];
        const [item] = next.splice(idx, 1);
        next.splice(target, 0, item);
        return { ...prev, scenes: next };
      }, true);
    },
    [commitProject],
  );

  const handleReorderScene = useCallback(
    (fromIndex: number, toIndex: number) => {
      commitProject((prev) => {
        if (
          fromIndex < 0 ||
          toIndex < 0 ||
          fromIndex >= prev.scenes.length ||
          toIndex >= prev.scenes.length ||
          fromIndex === toIndex
        ) {
          return prev;
        }
        const next = [...prev.scenes];
        const [moved] = next.splice(fromIndex, 1);
        next.splice(toIndex, 0, moved);
        return { ...prev, scenes: next };
      }, true);
    },
    [commitProject],
  );

  const handleDuplicateScene = useCallback(
    (sceneId: string) => {
      commitProject((prev) => {
        const idx = prev.scenes.findIndex((s) => s.id === sceneId);
        if (idx < 0) return prev;
        const src = prev.scenes[idx];
        const copy: Scene = {
          ...src,
          id: `scene-${Date.now()}-copy`,
          audioUrl: undefined,
          audioFilename: undefined,
          wordTimings: estimateWordTimings(src.narration, src.durationSec),
        };
        const next = [...prev.scenes];
        next.splice(idx + 1, 0, copy);
        setSelectedSceneId(copy.id);
        return { ...prev, scenes: next };
      }, true);
    },
    [commitProject],
  );

  const handleSplitScene = useCallback(
    (sceneId: string) => {
      setIsPlaying(false);
      setProject((prev) => {
        const idx = prev.scenes.findIndex((s) => s.id === sceneId);
        if (idx < 0) return prev;
        const src = prev.scenes[idx];
        // Locate scene start time to split near playhead if inside this scene
        let sceneStart = 0;
        for (let i = 0; i < idx; i++) sceneStart += Math.max(0.5, prev.scenes[i].durationSec);
        const inside = currentTimeSec > sceneStart + 0.8 && currentTimeSec < sceneStart + src.durationSec - 0.8;
        const ratio = inside ? (currentTimeSec - sceneStart) / Math.max(1, src.durationSec) : 0.5;

        const durA = Number(Math.max(1.5, Math.round(src.durationSec * ratio * 10) / 10).toFixed(1));
        const durB = Number(Math.max(1.5, Math.round((src.durationSec - durA) * 10) / 10).toFixed(1));

        const words = src.narration.trim().split(/\s+/).filter(Boolean);
        const cutWord = Math.max(1, Math.min(words.length - 1, Math.round(words.length * ratio)));
        const textA = words.length > 1 ? words.slice(0, cutWord).join(' ') : src.narration;
        const textB = words.length > 1 ? words.slice(cutWord).join(' ') : 'Continue the thought clearly here.';

        const partA: Scene = {
          ...src,
          narration: textA,
          durationSec: durA,
          audioUrl: undefined,
          audioFilename: undefined,
          wordTimings: estimateWordTimings(textA, durA),
        };
        const partB: Scene = {
          ...src,
          id: `scene-${Date.now()}-split`,
          narration: textB,
          headlineOverlay: `${src.headlineOverlay} (2)`,
          durationSec: durB,
          transition: 'fade',
          audioUrl: undefined,
          audioFilename: undefined,
          wordTimings: estimateWordTimings(textB, durB),
        };

        const next = [...prev.scenes];
        next.splice(idx, 1, partA, partB);
        setSelectedSceneId(partB.id);
        return { ...prev, scenes: next };
      });
    },
    [currentTimeSec],
  );

  const handleLoadTemplate = useCallback((template: NicheTemplate) => {
    setIsPlaying(false);
    setStoryboardError(null);
    setTtsError(null);
    const fresh = buildProjectFromTemplate(template);
    setProject((prev) => ({
      ...fresh,
      aspectRatio: prev.aspectRatio,
      voice: prev.voice,
      speechRate: prev.speechRate,
      captionConfig: prev.captionConfig || fresh.captionConfig,
    }));
    setSelectedSceneId(fresh.scenes[0]?.id || null);
    setCurrentTimeSec(0);
    showNoticeToast(`Loaded "${template.title}" (${template.niche}) template.`);
  }, []);

  const handleGenerateStoryboard = useCallback(async () => {
    setStoryboardError(null);
    setIsGeneratingStoryboard(true);
    setIsPlaying(false);
    try {
      const castIds = project.selectedCastIds || ['messenger', 'baker', 'village-elder'];
      const detectedAspectRatio = detectRequestedAspectRatio(`${project.topic}\n${project.rawScript}`);
      const effectiveAspectRatio = detectedAspectRatio || project.aspectRatio;
      const modelSignature =
        routerSettings.mode === 'offline'
          ? 'offline'
          : `${routerSettings.mode}:${routerSettings.routingMode}:${routerSettings.singleModel.provider}/${routerSettings.singleModel.model}:${routerSettings.tasks.storyboard.provider}/${routerSettings.tasks.storyboard.model}:${routerSettings.tasks.script.provider}/${routerSettings.tasks.script.model}`;

      const cacheKey = buildStoryboardCacheKey({
        topic: project.topic,
        script: project.rawScript,
        aspectRatio: effectiveAspectRatio,
        targetDurationSec: project.targetDurationSec,
        selectedCastIds: castIds,
        modelSignature,
      });

      if (routerSettings.enableCache && (project.topic.trim() || project.rawScript.trim())) {
        const cached = getCachedStoryboard(cacheKey);
        if (cached && Array.isArray(cached.scenes) && cached.scenes.length > 0) {
          const cachedScenes = cached.scenes as Scene[];
          const needsTamil = shouldUseTamilVoice({
            topic: project.topic,
            rawScript: project.rawScript,
            scenes: cachedScenes,
          });
          setProject((prev) => ({
            ...prev,
            title: cached.title || prev.title,
            aspectRatio: effectiveAspectRatio,
            ...(needsTamil && !prev.voice.startsWith('ta-')
              ? { voiceLocaleFilter: 'ta', voice: DEFAULT_TAMIL_VOICE }
              : {}),
            scenes: cachedScenes,
          }));
          if (needsTamil) void fetchVoices('ta');
          setSelectedSceneId(cachedScenes[0].id);
          setCurrentTimeSec(0);
          showNoticeToast(
            `Loaded ${cachedScenes.length} scenes from local cache (${cached.provider}: ${cached.model})${detectedAspectRatio ? ` · ${effectiveAspectRatio}` : ''}.`,
          );
          return;
        }
      }

      const res = await fetch('/api/storyboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: project.topic,
          script: project.rawScript,
          aspectRatio: effectiveAspectRatio,
          targetDurationSec: project.targetDurationSec,
          selectedCastIds: castIds,
          routerSettings,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        title?: string;
        aspectRatio?: '16:9' | '9:16';
        detectedLanguage?: 'ta' | 'en';
        recommendedVoice?: string;
        provider?: 'ollama' | 'ollama-cloud' | 'gemini' | 'offline';
        model?: string;
        usedFallback?: boolean;
        repairedJson?: boolean;
        latencyMs?: number;
        scenes?: Scene[];
      };
      if (!res.ok) throw new Error(data.error || 'Storyboard generation failed.');
      if (!data.scenes || data.scenes.length === 0) throw new Error('No scenes returned.');

      const resolvedAspectRatio = data.aspectRatio || effectiveAspectRatio;
      const needsTamil =
        data.detectedLanguage === 'ta' ||
        shouldUseTamilVoice({
          topic: project.topic,
          rawScript: project.rawScript,
          scenes: data.scenes,
        });

      if (routerSettings.enableCache && data.provider && data.model) {
        setCachedStoryboard({
          cacheKey,
          title: data.title,
          provider: data.provider,
          model: data.model,
          latencyMs: data.latencyMs || 0,
          createdAt: new Date().toISOString(),
          scenes: data.scenes,
        });
      }

      setProject((prev) => ({
        ...prev,
        title: data.title || prev.title,
        aspectRatio: resolvedAspectRatio,
        ...(needsTamil && !prev.voice.startsWith('ta-')
          ? {
              voiceLocaleFilter: 'ta',
              voice: data.recommendedVoice || DEFAULT_TAMIL_VOICE,
            }
          : {}),
        scenes: data.scenes!,
      }));
      if (needsTamil) void fetchVoices('ta');
      setSelectedSceneId(data.scenes[0].id);
      setCurrentTimeSec(0);

      const extras = [
        resolvedAspectRatio !== project.aspectRatio ? `switched to ${resolvedAspectRatio}` : '',
        needsTamil ? 'Tamil voice selected' : '',
        data.latencyMs ? `${(data.latencyMs / 1000).toFixed(1)}s` : '',
        data.usedFallback ? 'fallback used' : '',
        data.repairedJson ? 'JSON repaired' : '',
      ]
        .filter(Boolean)
        .join(' · ');
      showNoticeToast(
        `Generated ${data.scenes.length} scenes via ${data.provider} (${data.model})${extras ? ` · ${extras}` : ''}.`,
      );
    } catch (err) {
      setStoryboardError(err instanceof Error ? err.message : 'Storyboard generation failed.');
    } finally {
      setIsGeneratingStoryboard(false);
    }
  }, [project.topic, project.rawScript, project.aspectRatio, project.targetDurationSec, project.selectedCastIds, routerSettings, fetchVoices]);

  const handleRegenerateScene = useCallback(
    async (sceneId: string) => {
      const idx = project.scenes.findIndex((s) => s.id === sceneId);
      if (idx < 0) return;
      const targetScene = project.scenes[idx];
      setStoryboardError(null);
      setRegeneratingSceneId(sceneId);
      try {
        const res = await fetch('/api/llm/regenerate-scene', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            topic: project.topic,
            aspectRatio: project.aspectRatio,
            targetScene,
            sceneIndex: idx,
            totalScenes: project.scenes.length,
            prevNarration: project.scenes[idx - 1]?.narration,
            nextNarration: project.scenes[idx + 1]?.narration,
            selectedCastIds: project.selectedCastIds || ['messenger', 'baker', 'village-elder'],
            routerSettings,
          }),
        });
        const data = (await res.json()) as {
          error?: string;
          provider?: string;
          model?: string;
          usedFallback?: boolean;
          latencyMs?: number;
          scene?: Scene;
        };
        if (!res.ok || !data.scene) throw new Error(data.error || 'Scene regeneration failed.');
        commitProject(
          (prev) => ({
            ...prev,
            scenes: prev.scenes.map((s) => (s.id === sceneId ? data.scene! : s)),
          }),
          true,
        );
        showNoticeToast(
          `Rewrote Scene ${idx + 1} via ${data.provider} (${data.model})${data.usedFallback ? ' · fallback' : ''}.`,
        );
      } catch (err) {
        setStoryboardError(err instanceof Error ? err.message : 'Scene regeneration failed.');
      } finally {
        setRegeneratingSceneId(null);
      }
    },
    [project.scenes, project.topic, project.aspectRatio, project.selectedCastIds, routerSettings, commitProject],
  );

  const handleSplitManually = useCallback(() => {
    setStoryboardError(null);
    const source = project.rawScript.trim() || project.topic.trim();
    if (!source) {
      setStoryboardError('Paste a script or enter a topic first.');
      return;
    }
    const scenes = splitScriptToScenes(source, project.targetDurationSec);
    if (scenes.length === 0) {
      setStoryboardError('Could not split text into scenes.');
      return;
    }
    setIsPlaying(false);
    setProject((prev) => ({ ...prev, scenes }));
    setSelectedSceneId(scenes[0].id);
    setCurrentTimeSec(0);
    showNoticeToast(`Split script into ${scenes.length} timed scenes locally.`);
  }, [project.rawScript, project.topic, project.targetDurationSec]);

  const handleExportJson = useCallback(() => {
    const safeName = (project.title || 'stickman-project').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadTextFile(`${safeName}.json`, JSON.stringify(project, null, 2), 'application/json');
  }, [project]);

  const handleImportJson = useCallback(async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Project;
      if (!parsed || !Array.isArray(parsed.scenes) || parsed.scenes.length === 0) {
        throw new Error('Invalid project JSON: missing scenes array.');
      }
      setIsPlaying(false);
      setProject(parsed);
      setSelectedSceneId(parsed.scenes[0].id);
      setCurrentTimeSec(0);
      setStoryboardError(null);
      showNoticeToast(`Imported "${parsed.title || file.name}".`);
    } catch (err) {
      setStoryboardError(err instanceof Error ? err.message : 'Could not import project JSON.');
    }
  }, []);

  const handleChangeVoiceLocale = useCallback(
    async (locale: string) => {
      handleUpdateProject({ voiceLocaleFilter: locale });
      try {
        const res = await fetch(`/api/tts/voices?locale=${encodeURIComponent(locale)}`);
        if (res.ok) {
          const data = (await res.json()) as {
            voices?: Array<{ id: string; label: string; locale: string }>;
          };
          const list = data.voices || [];
          setAvailableVoices(list);
          if (list.length > 0 && !list.some((v) => v.id === project.voice)) {
            handleUpdateProject({ voice: list[0].id });
          }
        }
      } catch {
        setTtsError('Could not load voices for that language.');
      }
    },
    [handleUpdateProject, project.voice],
  );

  const handlePreviewVoice = useCallback(async () => {
    if (previewVoiceAudioRef.current) {
      previewVoiceAudioRef.current.pause();
      previewVoiceAudioRef.current = null;
      if (isPreviewingVoice) {
        setIsPreviewingVoice(false);
        return;
      }
    }
    setTtsError(null);
    setIsPreviewingVoice(true);
    try {
      const res = await fetch('/api/tts/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          voice: project.voice,
          rate: project.speechRate,
          pitch: project.speechPitch || '+0Hz',
        }),
      });
      const data = (await res.json()) as { audioDataUrl?: string; error?: string };
      if (!res.ok || !data.audioDataUrl) throw new Error(data.error || 'Voice sample failed.');
      const audio = new Audio(data.audioDataUrl);
      previewVoiceAudioRef.current = audio;
      audio.onended = () => {
        setIsPreviewingVoice(false);
        previewVoiceAudioRef.current = null;
      };
      audio.onerror = () => {
        setIsPreviewingVoice(false);
        previewVoiceAudioRef.current = null;
      };
      await audio.play();
    } catch (err) {
      setIsPreviewingVoice(false);
      setTtsError(err instanceof Error ? err.message : 'Voice sample preview failed.');
    }
  }, [isPreviewingVoice, project.voice, project.speechRate, project.speechPitch]);

  const handleGenerateVoiceover = useCallback(async () => {
    setTtsError(null);
    setTtsNotice(null);
    setIsSynthesizingTts(true);
    setIsPlaying(false);
    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scenes: project.scenes,
          voice: project.voice,
          rate: project.speechRate,
          pitch: project.speechPitch || '+0Hz',
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        engine?: string;
        results?: Array<{
          sceneId: string;
          audioUrl: string;
          audioFilename: string;
          durationSec: number;
          wordTimings: Scene['wordTimings'];
        }>;
      };
      if (!res.ok) throw new Error(data.error || 'Voiceover generation failed.');
      const byId = new Map((data.results || []).map((r) => [r.sceneId, r]));
      setProject((prev) => ({
        ...prev,
        scenes: prev.scenes.map((s) => {
          const r = byId.get(s.id);
          if (!r) return s;
          return {
            ...s,
            audioUrl: r.audioUrl,
            audioFilename: r.audioFilename,
            durationSec: r.durationSec,
            wordTimings: r.wordTimings,
          };
        }),
      }));
      setTtsNotice(
        `Synthesized ${data.results?.length || 0} scene(s) via Microsoft Edge TTS with synced word timings.`,
      );
    } catch (err) {
      setTtsError(err instanceof Error ? err.message : 'Voiceover synthesis failed.');
    } finally {
      setIsSynthesizingTts(false);
    }
  }, [project.scenes, project.voice, project.speechRate, project.speechPitch]);

  const handleRegenerateSceneVoice = useCallback(
    async (sceneId: string) => {
      const target = project.scenes.find((s) => s.id === sceneId);
      if (!target) return;
      setTtsError(null);
      setTtsNotice(null);
      setSynthesizingSceneId(sceneId);
      setIsPlaying(false);
      try {
        const res = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            scenes: [target],
            voice: project.voice,
            rate: project.speechRate,
            pitch: project.speechPitch || '+0Hz',
          }),
        });
        const data = (await res.json()) as {
          error?: string;
          results?: Array<{
            sceneId: string;
            audioUrl: string;
            audioFilename: string;
            durationSec: number;
            wordTimings: Scene['wordTimings'];
          }>;
        };
        if (!res.ok) throw new Error(data.error || 'Scene voice generation failed.');
        const r = data.results?.[0];
        if (!r) throw new Error('No audio returned for scene.');
        setProject((prev) => ({
          ...prev,
          scenes: prev.scenes.map((s) =>
            s.id === sceneId
              ? {
                  ...s,
                  audioUrl: r.audioUrl,
                  audioFilename: r.audioFilename,
                  durationSec: r.durationSec,
                  wordTimings: r.wordTimings,
                }
              : s,
          ),
        }));
        setTtsNotice(`Updated voiceover for "${target.headlineOverlay || 'scene'}" (${r.durationSec.toFixed(1)}s).`);
      } catch (err) {
        setTtsError(err instanceof Error ? err.message : 'Scene voice synthesis failed.');
      } finally {
        setSynthesizingSceneId(null);
      }
    },
    [project.scenes, project.voice, project.speechRate, project.speechPitch],
  );

  const handleExportThumbnail = useCallback(
    async (preset: TrendingThumbnailPreset = 'shock-comic', hookText?: string) => {
      if (project.scenes.length === 0) return;
      const isVertical = project.aspectRatio === '9:16';
      const w = isVertical ? 1080 : 1280;
      const h = isVertical ? 1920 : 720;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      renderTrendingThumbnail(ctx, project, w, h, { preset, hookText });

      const safeName = (project.title || 'stickman-thumbnail')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'stickman-thumbnail';
      const filename = `${safeName}-thumb-${isVertical ? '9x16' : '16x9'}-${Date.now()}.png`;
      const dataUrl = canvas.toDataURL('image/png');

      // Save alongside MP4s in /outputs
      let savedNote = `Exported ${w}×${h} trending thumbnail.`;
      try {
        const res = await fetch('/api/thumbnail/save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dataUrl, filename }),
        });
        if (res.ok) {
          savedNote = `Saved ${w}×${h} trending thumbnail to /outputs.`;
          fetchOutputs();
        }
      } catch {
        // Still allow browser download if server save fails
      }

      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTtsNotice(savedNote);
    },
    [project, fetchOutputs],
  );

  // Global keyboard shortcuts (Space, ArrowLeft/Right, Undo/Redo, S split, Delete)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (activeTab !== 'studio' || isEditable) return;

      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => !p);
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        const step = e.shiftKey ? 2 : 0.5;
        lastSceneTriggerRef.current = null;
        setCurrentTimeSec((t) => Math.min(totalDuration, Number((t + step).toFixed(2))));
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const step = e.shiftKey ? 2 : 0.5;
        lastSceneTriggerRef.current = null;
        setCurrentTimeSec((t) => Math.max(0, Number((t - step).toFixed(2))));
        return;
      }
      if (e.key.toLowerCase() === 's' && !mod && selectedSceneId) {
        e.preventDefault();
        handleSplitScene(selectedSceneId);
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedSceneId && project.scenes.length > 1) {
        e.preventDefault();
        handleDeleteScene(selectedSceneId);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTab,
    totalDuration,
    selectedSceneId,
    project.scenes.length,
    handleUndo,
    handleRedo,
    handleSplitScene,
    handleDeleteScene,
  ]);

  const handleDownloadSrt = useCallback(() => {
    const safeName = (project.title || 'captions').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadTextFile(`${safeName}.srt`, formatSrt(project.scenes), 'application/x-subrip');
  }, [project.title, project.scenes]);

  const handleDownloadVtt = useCallback(() => {
    const safeName = (project.title || 'captions').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadTextFile(`${safeName}.vtt`, formatVtt(project.scenes), 'text/vtt');
  }, [project.title, project.scenes]);

  const handleUploadAsset = useCallback(
    async (bucket: 'bgm' | 'sfx' | 'backgrounds', file: File) => {
      try {
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let binary = '';
        for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
        const base64Data = btoa(binary);
        const res = await fetch(`/api/assets/${bucket}/upload`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename: file.name, base64Data }),
        });
        const data = (await res.json()) as { error?: string; asset?: { filename: string } };
        if (!res.ok) throw new Error(data.error || 'Upload failed.');
        await fetchAssets();
        if (bucket === 'bgm' && data.asset?.filename) {
          handleUpdateProject({ bgmTrack: data.asset.filename });
        } else if (bucket === 'backgrounds' && data.asset?.filename && selectedSceneId) {
          handleUpdateScene(selectedSceneId, { customBackground: data.asset.filename });
        }
        setTtsNotice(`Added ${file.name} to /assets/${bucket}.`);
      } catch (err) {
        setTtsError(err instanceof Error ? err.message : 'Asset upload failed.');
      }
    },
    [fetchAssets, handleUpdateProject, handleUpdateScene, selectedSceneId],
  );

  const handleStartRender = useCallback(
    async (mode: 'preview20' | 'full') => {
      setActiveTab('studio');
      setIsPlaying(false);
      setRenderError(null);
      setTtsError(null);

      const controller = new AbortController();
      renderAbortRef.current = controller;

      let projectForRender: Project = project;
      const unvoicedScenes = project.scenes.filter(
        (s) => s.narration.trim().length > 0 && !s.audioFilename && !s.audioUrl,
      );

      try {
        // Automatically generate missing voiceover before rendering unless Silent / No Voice is checked
        if (!project.allowSilent && unvoicedScenes.length > 0) {
          const needsTamil = shouldUseTamilVoice(project);
          const effectiveVoice =
            needsTamil && !project.voice.startsWith('ta-') ? DEFAULT_TAMIL_VOICE : project.voice;
          const effectiveLocale = needsTamil ? 'ta' : project.voiceLocaleFilter;
          if (needsTamil && !project.voice.startsWith('ta-')) {
            setProject((prev) => ({
              ...prev,
              voiceLocaleFilter: 'ta',
              voice: effectiveVoice,
            }));
            void fetchVoices('ta');
          }

          setIsSynthesizingTts(true);
          const updatedScenes = [...project.scenes];
          const totalToVoice = unvoicedScenes.length;

          try {
            for (let i = 0; i < totalToVoice; i++) {
              if (controller.signal.aborted) {
                setRenderJob({
                  id: `tts-cancel-${Date.now()}`,
                  mode,
                  phase: 'cancelled',
                  currentFrame: 0,
                  totalFrames: Math.max(1, project.scenes.length),
                  percent: 0,
                  message: 'Render cancelled.',
                });
                return;
              }

              const targetScene = unvoicedScenes[i];
              const progressMsg = `Generating voiceover ${i + 1}/${totalToVoice}...`;
              const pct = Math.max(2, Math.round((i / totalToVoice) * 14));
              setTtsNotice(progressMsg);
              setRenderJob({
                id: `tts-prep-${Date.now()}`,
                mode,
                phase: 'uploading',
                currentFrame: i,
                totalFrames: totalToVoice,
                percent: pct,
                message: progressMsg,
              });

              const ttsRes = await fetch('/api/tts', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                signal: controller.signal,
                body: JSON.stringify({
                  scenes: [targetScene],
                  voice: effectiveVoice,
                  rate: project.speechRate,
                  pitch: project.speechPitch || '+0Hz',
                }),
              });
              const ttsData = (await ttsRes.json().catch(() => ({}))) as {
                error?: string;
                results?: Array<{
                  sceneId: string;
                  audioUrl: string;
                  audioFilename: string;
                  durationSec: number;
                  wordTimings: Scene['wordTimings'];
                }>;
              };
              if (!ttsRes.ok || !ttsData.results?.[0]) {
                throw new Error(
                  ttsData.error || `Voiceover failed on scene ${i + 1}/${totalToVoice}.`,
                );
              }

              const synthesized = ttsData.results[0];
              const idx = updatedScenes.findIndex((s) => s.id === targetScene.id);
              if (idx >= 0) {
                updatedScenes[idx] = {
                  ...updatedScenes[idx],
                  audioUrl: synthesized.audioUrl,
                  audioFilename: synthesized.audioFilename,
                  durationSec: synthesized.durationSec,
                  wordTimings: synthesized.wordTimings,
                };
              }
              setProject((prev) => ({
                ...prev,
                voice: effectiveVoice,
                ...(effectiveLocale ? { voiceLocaleFilter: effectiveLocale } : {}),
                scenes: prev.scenes.map((s) =>
                  s.id === targetScene.id
                    ? {
                        ...s,
                        audioUrl: synthesized.audioUrl,
                        audioFilename: synthesized.audioFilename,
                        durationSec: synthesized.durationSec,
                        wordTimings: synthesized.wordTimings,
                      }
                    : s,
                ),
              }));
            }
          } catch (ttsErr) {
            if (controller.signal.aborted) {
              setRenderJob({
                id: `tts-cancel-${Date.now()}`,
                mode,
                phase: 'cancelled',
                currentFrame: 0,
                totalFrames: 1,
                percent: 0,
                message: 'Render cancelled.',
              });
              return;
            }
            const rawReason = ttsErr instanceof Error ? ttsErr.message : 'Voiceover synthesis failed.';
            const fullMsg = `Auto-voiceover failed: ${rawReason} Retry in a few seconds or check your voice/network settings.`;
            setTtsError(fullMsg);
            setRenderError(fullMsg);
            showErrorToast(fullMsg);
            setRenderJob({
              id: `tts-err-${Date.now()}`,
              mode,
              phase: 'error',
              currentFrame: 0,
              totalFrames: totalToVoice,
              percent: 0,
              error: fullMsg,
              message: 'Voiceover failed.',
            });
            return;
          } finally {
            setIsSynthesizingTts(false);
          }

          setTtsNotice(`Generated voiceover for ${totalToVoice}/${totalToVoice} scene(s) (${effectiveVoice}).`);
          projectForRender = {
            ...project,
            voice: effectiveVoice,
            ...(effectiveLocale ? { voiceLocaleFilter: effectiveLocale } : {}),
            scenes: updatedScenes,
          };
        }

        const renderTotalDuration = getTotalDuration(projectForRender.scenes);
        const finalStatus = await runLocalRender({
          project: projectForRender,
          mode,
          totalDurationSec: renderTotalDuration,
          signal: controller.signal,
          onProgress: (status) => setRenderJob(status),
        });
        if (finalStatus.phase === 'done') {
          await fetchOutputs();
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Render failed.';
        setRenderError(msg);
        showErrorToast(msg);
        setRenderJob((prev) =>
          prev ? { ...prev, phase: 'error', error: msg, message: 'Render failed.' } : null,
        );
      } finally {
        renderAbortRef.current = null;
      }
    },
    [project, fetchOutputs, fetchVoices],
  );

  const handleCancelRender = useCallback(() => {
    renderAbortRef.current?.abort();
  }, []);

  const captureStoryboardPng = useCallback(
    async (scene: Scene): Promise<string> => {
      await preloadVillageSceneAssets(scene);
      const isVertical = project.aspectRatio === '9:16';
      const w = isVertical ? 1080 : 1920;
      const h = isVertical ? 1920 : 1080;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return '';
      renderAnimeStoryboardCard(ctx, project, scene, w, h, 0, { omitHeadline: true });
      return canvas.toDataURL('image/png');
    },
    [project],
  );

  const generateClipForScene = useCallback(
    async (scene: Scene, sceneIndex: number) => {
      const prompt = compileVillageVisualPrompt(project, scene, villageCharacters);
      const storyboardPngDataUrl = await captureStoryboardPng(scene);
      const res = await fetch('/api/ai-video/generate-clip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectTitle: project.title,
          sceneIndex,
          sceneId: scene.id,
          prompt,
          aspectRatio: project.aspectRatio,
          durationSec: scene.durationSec,
          cameraShot: scene.cameraShot || 'medium shot',
          storyboardPngDataUrl,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        provider?: VideoProviderMeta['provider'];
        clipFilename?: string;
        clipUrl?: string;
      };
      if (!res.ok || !data.clipUrl || !data.clipFilename) {
        throw new Error(data.error || 'Clip generation failed.');
      }
      setProject((prev) => ({
        ...prev,
        scenes: prev.scenes.map((s) =>
          s.id === scene.id
            ? {
                ...s,
                clipUrl: data.clipUrl,
                clipFilename: data.clipFilename,
                clipProvider: data.provider || 'mock',
                clipStatus: 'ready',
                clipError: undefined,
              }
            : s,
        ),
      }));
      return data;
    },
    [project, villageCharacters, captureStoryboardPng],
  );

  const handleGenerateSceneClip = useCallback(
    async (sceneId: string) => {
      const idx = project.scenes.findIndex((s) => s.id === sceneId);
      if (idx < 0) return;
      const scene = project.scenes[idx];
      setAiVideoError(null);
      setAiVideoNotice(null);
      setGeneratingClipSceneId(sceneId);
      setProject((prev) => ({
        ...prev,
        scenes: prev.scenes.map((s) =>
          s.id === sceneId ? { ...s, clipStatus: 'generating', clipError: undefined } : s,
        ),
      }));
      try {
        const res = await generateClipForScene(scene, idx);
        setAiVideoNotice(`Generated clip for Scene ${idx + 1} (${res.provider || 'mock'}).`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Clip generation failed.';
        setAiVideoError(msg);
        setProject((prev) => ({
          ...prev,
          scenes: prev.scenes.map((s) =>
            s.id === sceneId ? { ...s, clipStatus: 'error', clipError: msg } : s,
          ),
        }));
      } finally {
        setGeneratingClipSceneId(null);
      }
    },
    [project.scenes, generateClipForScene],
  );

  const handleGenerateAllClips = useCallback(async () => {
    setAiVideoError(null);
    setAiVideoNotice(null);
    setIsGeneratingClips(true);
    try {
      let count = 0;
      for (let i = 0; i < project.scenes.length; i++) {
        setGeneratingClipSceneId(project.scenes[i].id);
        await generateClipForScene(project.scenes[i], i);
        count++;
      }
      setAiVideoNotice(`Generated ${count} clip(s) into /outputs/${(project.title || 'anime-stickman').toLowerCase().replace(/[^a-z0-9-]+/g, '-')}/clips/.`);
    } catch (err) {
      setAiVideoError(err instanceof Error ? err.message : 'Batch clip generation failed.');
    } finally {
      setGeneratingClipSceneId(null);
      setIsGeneratingClips(false);
    }
  }, [project.scenes, project.title, generateClipForScene]);

  const handleAssembleAiVideo = useCallback(async () => {
    setAiVideoError(null);
    setAiVideoNotice(null);
    setIsAssemblingVideo(true);
    try {
      // Ensure Noto Sans Tamil & display fonts finish loading before baking HarfBuzz PNG overlays
      if (typeof document !== 'undefined' && 'fonts' in document) {
        await document.fonts.ready;
      }

      const clipScenes = project.scenes.filter((s) => Boolean(s.clipFilename));
      const isVertical = project.aspectRatio === '9:16';
      const ovW = isVertical ? 1080 : 1920;
      const ovH = isVertical ? 1920 : 1080;
      const wordsPerLine = isVertical ? 5 : 7;

      const xfadeDurFor = (t?: Scene['transition']): number => {
        switch (t) {
          case 'slide-left':
          case 'slide-up':
            return 0.45;
          case 'ink-wipe':
            return 0.48;
          case 'cut':
            return 0.05;
          case 'fade':
          default:
            return 0.4;
        }
      };

      const overlayPngs: Array<{ startSec: number; endSec: number; pngDataUrl: string }> = [];
      const ovCanvas = document.createElement('canvas');
      ovCanvas.width = ovW;
      ovCanvas.height = ovH;
      const ovCtx = ovCanvas.getContext('2d');

      if (ovCtx && clipScenes.length > 0 && (project.captionsEnabled || clipScenes.some((s) => s.headlineOverlay.trim()))) {
        const durs = clipScenes.map((s) => Math.max(0.8, Number(s.durationSec) || 5));
        const starts: number[] = [0];
        let cursor = durs[0];
        for (let i = 1; i < clipScenes.length; i++) {
          const maxSafe = Math.max(0.05, Math.min(durs[i - 1], durs[i]) * 0.35);
          const transDur = Number(Math.min(xfadeDurFor(clipScenes[i].transition), maxSafe).toFixed(2));
          const offset = Number(Math.max(0, cursor - transDur).toFixed(3));
          starts.push(offset);
          cursor = offset + durs[i];
        }
        const totalDur = Math.max(0.8, cursor);

        for (let i = 0; i < clipScenes.length && overlayPngs.length < 55; i++) {
          const scene = clipScenes[i];
          const scStart = starts[i];
          const scEnd = i < clipScenes.length - 1 ? starts[i + 1] : totalDur;
          const scSpan = Math.max(0.5, scEnd - scStart);

          if (!project.captionsEnabled) {
            if (scene.headlineOverlay.trim()) {
              renderSceneOverlayLayer(ovCtx, project, scene, 0, ovW, ovH);
              overlayPngs.push({
                startSec: Number(scStart.toFixed(3)),
                endSec: Number(scEnd.toFixed(3)),
                pngDataUrl: ovCanvas.toDataURL('image/png'),
              });
            }
            continue;
          }

          const timings =
            scene.wordTimings && scene.wordTimings.length > 0
              ? scene.wordTimings
              : estimateWordTimings(scene.narration, scSpan);

          if (timings.length === 0) {
            if (scene.headlineOverlay.trim()) {
              renderSceneOverlayLayer(ovCtx, project, scene, 0, ovW, ovH);
              overlayPngs.push({
                startSec: Number(scStart.toFixed(3)),
                endSec: Number(scEnd.toFixed(3)),
                pngDataUrl: ovCanvas.toDataURL('image/png'),
              });
            }
            continue;
          }

          const numChunks = Math.ceil(timings.length / wordsPerLine);
          for (let c = 0; c < numChunks && overlayPngs.length < 55; c++) {
            const slice = timings.slice(c * wordsPerLine, (c + 1) * wordsPerLine);
            if (slice.length === 0) continue;
            const cStartLocal = c === 0 ? 0 : Math.max(0, Number(slice[0].startSec) || 0);
            const nextSlice = c < numChunks - 1 ? timings.slice((c + 1) * wordsPerLine, (c + 2) * wordsPerLine) : [];
            const lastWordEnd = Math.max(cStartLocal + 0.1, Number(slice[slice.length - 1].endSec) || scSpan);
            const cEndLocal =
              nextSlice.length > 0
                ? Math.min(scSpan, Math.max(lastWordEnd, Number(nextSlice[0].startSec) || lastWordEnd))
                : Math.min(scSpan, lastWordEnd + 0.65);

            const midLocal = cStartLocal + Math.min(0.2, Math.max(0, (cEndLocal - cStartLocal) * 0.5));
            renderSceneOverlayLayer(ovCtx, project, scene, midLocal, ovW, ovH);
            overlayPngs.push({
              startSec: Number((scStart + cStartLocal).toFixed(3)),
              endSec: Number((scStart + cEndLocal).toFixed(3)),
              pngDataUrl: ovCanvas.toDataURL('image/png'),
            });

            // Keep headline visible cleanly after speech ends (without lingering captions)
            if (c === numChunks - 1 && cEndLocal + 0.1 < scSpan && scene.headlineOverlay.trim() && overlayPngs.length < 55) {
              renderSceneOverlayLayer(ovCtx, project, scene, scSpan + 2, ovW, ovH);
              overlayPngs.push({
                startSec: Number((scStart + cEndLocal).toFixed(3)),
                endSec: Number(scEnd.toFixed(3)),
                pngDataUrl: ovCanvas.toDataURL('image/png'),
              });
            }
          }
        }
      }

      const res = await fetch('/api/ai-video/assemble', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: project.title,
          aspectRatio: project.aspectRatio,
          scenes: project.scenes,
          captionsEnabled: project.captionsEnabled,
          captionConfig: project.captionConfig,
          bgmTrack: project.bgmTrack,
          bgmVolume: project.bgmVolume,
          autoDucking: project.autoDucking,
          overlayPngs: overlayPngs.length > 0 ? overlayPngs : undefined,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        filename?: string;
        videoUrl?: string;
        srtUrl?: string;
        vttUrl?: string;
      };
      if (!res.ok || !data.filename) {
        throw new Error(data.error || 'FFmpeg assembly failed.');
      }
      await fetchOutputs();
      setAiVideoNotice(`Stitched final 1080p MP4: ${data.filename}`);
      setRenderJob({
        id: `ai-${Date.now()}`,
        mode: 'full',
        phase: 'done',
        currentFrame: 1,
        totalFrames: 1,
        percent: 100,
        message: 'Assembled Anime-Stickman MP4',
        outputFilename: data.filename,
        outputUrl: data.videoUrl,
        srtUrl: data.srtUrl,
        vttUrl: data.vttUrl,
      });
    } catch (err) {
      setAiVideoError(err instanceof Error ? err.message : 'FFmpeg assembly failed.');
    } finally {
      setIsAssemblingVideo(false);
    }
  }, [project, fetchOutputs]);

  const handleDeleteOutput = useCallback(
    async (filename: string) => {
      try {
        const res = await fetch(`/api/outputs/${encodeURIComponent(filename)}`, {
          method: 'DELETE',
        });
        if (res.ok) await fetchOutputs();
      } catch {
        // ignore
      }
    },
    [fetchOutputs],
  );

  const handleToggleCastId = useCallback(
    (charId: string) => {
      commitProject((prev) => {
        const cur = prev.selectedCastIds || ['messenger', 'baker', 'village-elder'];
        const next = cur.includes(charId) ? cur.filter((id) => id !== charId) : [...cur, charId];
        return { ...prev, selectedCastIds: next };
      }, true);
    },
    [commitProject],
  );

  const handleCreateCharacter = useCallback(async (payload: Partial<VillageCharacter>) => {
    const res = await fetch('/api/characters', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { error?: string; library?: { characters: VillageCharacter[] } };
    if (!res.ok) throw new Error(data.error || 'Could not create character.');
    const chars = data.library?.characters || [];
    setVillageCharacters(chars);
    setRendererVillageLibrary(chars);
  }, []);

  const handleUpdateCharacter = useCallback(async (id: string, payload: Partial<VillageCharacter>) => {
    const res = await fetch(`/api/characters/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { error?: string; library?: { characters: VillageCharacter[] } };
    if (!res.ok) throw new Error(data.error || 'Could not update character.');
    const chars = data.library?.characters || [];
    setVillageCharacters(chars);
    setRendererVillageLibrary(chars);
  }, []);

  const handleDuplicateCharacter = useCallback(async (id: string) => {
    const res = await fetch(`/api/characters/${encodeURIComponent(id)}/duplicate`, { method: 'POST' });
    const data = (await res.json()) as { error?: string; library?: { characters: VillageCharacter[] } };
    if (!res.ok) throw new Error(data.error || 'Could not duplicate character.');
    const chars = data.library?.characters || [];
    setVillageCharacters(chars);
    setRendererVillageLibrary(chars);
  }, []);

  const handleDeleteCharacter = useCallback(async (id: string) => {
    const res = await fetch(`/api/characters/${encodeURIComponent(id)}`, { method: 'DELETE' });
    const data = (await res.json()) as { error?: string; library?: { characters: VillageCharacter[] } };
    if (!res.ok) throw new Error(data.error || 'Could not delete character.');
    const chars = data.library?.characters || [];
    setVillageCharacters(chars);
    setRendererVillageLibrary(chars);
  }, []);

  const handleUploadCharacterRef = useCallback(async (id: string, file: File) => {
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
    const base64Data = btoa(binary);
    const res = await fetch(`/api/characters/${encodeURIComponent(id)}/reference`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: file.name, base64Data }),
    });
    const data = (await res.json()) as { error?: string; library?: { characters: VillageCharacter[] } };
    if (!res.ok) throw new Error(data.error || 'Could not upload reference image.');
    const chars = data.library?.characters || [];
    setVillageCharacters(chars);
    setRendererVillageLibrary(chars);
  }, []);

  const isRendering = renderJob?.phase === 'uploading' || renderJob?.phase === 'encoding';
  const activeCastCount = (project.selectedCastIds || ['messenger', 'baker', 'village-elder']).length;
  const activeModelLabel =
    routerSettings.mode === 'offline'
      ? 'Offline'
      : routerSettings.routingMode === 'single'
        ? routerSettings.singleModel.model
        : `${routerSettings.mode.toUpperCase()} · ${routerSettings.tasks.storyboard.model}`;

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[#0E1013] text-[#ECEFF4] overflow-x-hidden lg:overflow-hidden">
      <TopBar
        activeTab={activeTab}
        castCount={activeCastCount}
        showVillageCast={project.renderMode === 'ai-video' || activeTab === 'characters' || activeTab === 'roundtable'}
        activeModelLabel={activeModelLabel}
        onTabChange={setActiveTab}
        onOpenCharacters={() => setCharactersDrawerOpen(true)}
        onOpenModelRouter={() => {
          fetchLlmDiscovery();
          setModelRouterOpen(true);
        }}
        onPrimaryRender={() => handleStartRender('full')}
        isRendering={isRendering}
      />

      {extensionFetchWarning && (
        <div
          role="alert"
          className="px-4 py-2 bg-amber-950/80 border-b border-amber-500/40 text-amber-100 text-xs flex items-center justify-between gap-3 shrink-0"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>{extensionFetchWarning}</span>
          </div>
          <button
            type="button"
            onClick={() => setExtensionFetchWarning(null)}
            aria-label="Dismiss extension warning"
            className="p-1 rounded hover:bg-amber-500/20 text-amber-200 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {activeTab === 'studio' && (
        <div className="flex-1 flex flex-col lg:flex-row min-h-0">
          <ScriptPanel
            project={project}
            doctor={doctor}
            videoProvider={videoProvider}
            villageCharacters={villageCharacters}
            isGenerating={isGeneratingStoryboard}
            storyboardError={storyboardError}
            onUpdateProject={handleUpdateProject}
            onOpenCharacters={() => setCharactersDrawerOpen(true)}
            onLoadTemplate={handleLoadTemplate}
            onGenerateStoryboard={handleGenerateStoryboard}
            onSplitManually={handleSplitManually}
            onExportJson={handleExportJson}
            onImportJson={handleImportJson}
          />

          <StageAndTimeline
            project={project}
            villageCharacters={villageCharacters}
            currentTimeSec={currentTimeSec}
            selectedSceneId={selectedSceneId}
            isPlaying={isPlaying}
            loopSelectedScene={loopSelectedScene}
            browserSpeechPreview={browserSpeechPreview}
            sfxAssets={assets.sfx}
            backgroundAssets={assets.backgrounds || []}
            onUpdateProject={handleUpdateProject}
            availableVoices={availableVoices}
            synthesizingSceneId={synthesizingSceneId}
            regeneratingSceneId={regeneratingSceneId}
            generatingClipSceneId={generatingClipSceneId}
            canUndo={historyPast.length > 0}
            canRedo={historyFuture.length > 0}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onSeek={(t) => {
              lastSceneTriggerRef.current = null;
              setCurrentTimeSec(t);
            }}
            onTogglePlay={() => {
              if (!isPlaying && loopSelectedScene && selectedBounds) {
                if (currentTimeSec < selectedBounds.start || currentTimeSec >= selectedBounds.end) {
                  setCurrentTimeSec(selectedBounds.start);
                }
              }
              setIsPlaying((p) => !p);
            }}
            onToggleLoopScene={() => setLoopSelectedScene((v) => !v)}
            onToggleBrowserSpeech={() => setBrowserSpeechPreview((v) => !v)}
            onSelectScene={setSelectedSceneId}
            onUpdateScene={handleUpdateScene}
            onAddScene={handleAddScene}
            onDuplicateScene={handleDuplicateScene}
            onSplitScene={handleSplitScene}
            onRegenerateScene={handleRegenerateScene}
            onRegenerateSceneVoice={handleRegenerateSceneVoice}
            onGenerateSceneClip={handleGenerateSceneClip}
            onDeleteScene={handleDeleteScene}
            onMoveScene={handleMoveScene}
            onReorderScene={handleReorderScene}
          />

          <AudioExportPanel
            project={project}
            assets={assets}
            availableVoices={availableVoices}
            isSynthesizing={isSynthesizingTts}
            isPreviewingVoice={isPreviewingVoice}
            ttsError={ttsError}
            ttsNotice={ttsNotice}
            renderJob={renderJob}
            renderError={renderError}
            videoProvider={videoProvider}
            isGeneratingClips={isGeneratingClips}
            isAssemblingVideo={isAssemblingVideo}
            aiVideoNotice={aiVideoNotice}
            aiVideoError={aiVideoError}
            onUpdateProject={handleUpdateProject}
            onChangeVoiceLocale={handleChangeVoiceLocale}
            onPreviewVoice={handlePreviewVoice}
            onGenerateVoiceover={handleGenerateVoiceover}
            onDownloadSrt={handleDownloadSrt}
            onDownloadVtt={handleDownloadVtt}
            onRefreshAssets={fetchAssets}
            onUploadAsset={handleUploadAsset}
            onStartRender={handleStartRender}
            onGenerateAllClips={handleGenerateAllClips}
            onAssembleAiVideo={handleAssembleAiVideo}
            onExportThumbnail={handleExportThumbnail}
            onCancelRender={handleCancelRender}
            onOpenRenders={() => {
              fetchOutputs();
              setActiveTab('renders');
            }}
          />
        </div>
      )}

      {activeTab === 'roundtable' && <RoundtableStageView />}

      {activeTab === 'characters' && <CharactersGalleryView />}

      {activeTab === 'renders' && (
        <RendersView
          outputs={outputs}
          isLoading={outputsLoading}
          onRefresh={fetchOutputs}
          onDelete={handleDeleteOutput}
          onBackToStudio={() => setActiveTab('studio')}
        />
      )}

      {activeTab === 'setup' && (
        <SetupView
          doctor={doctor}
          isLoading={doctorLoading}
          onRefresh={fetchDoctor}
          routerSettings={routerSettings}
          llmDiscovery={llmDiscovery}
          llmDiscovering={llmDiscovering}
          promptPreviewText={`${project.topic}\n${project.rawScript}`}
          targetDurationSec={project.targetDurationSec}
          onChangeRouterSettings={handleChangeRouterSettings}
          onRefreshLlmDiscovery={fetchLlmDiscovery}
          onClearStoryboardCache={handleClearStoryboardCache}
          assets={assets}
          onUploadAsset={handleUploadAsset}
          onRefreshAssets={fetchAssets}
        />
      )}

      <ModelOptimizerDrawer
        open={modelRouterOpen}
        settings={routerSettings}
        discovery={llmDiscovery}
        discovering={llmDiscovering}
        promptPreviewText={`${project.topic}\n${project.rawScript}`}
        targetDurationSec={project.targetDurationSec}
        onClose={() => setModelRouterOpen(false)}
        onChange={handleChangeRouterSettings}
        onRefreshDiscovery={fetchLlmDiscovery}
        onClearCache={handleClearStoryboardCache}
      />

      <CharacterLibraryDrawer
        open={charactersDrawerOpen}
        characters={villageCharacters}
        selectedCastIds={project.selectedCastIds || ['messenger', 'baker', 'village-elder']}
        onClose={() => setCharactersDrawerOpen(false)}
        onToggleCastId={handleToggleCastId}
        onCreateCharacter={handleCreateCharacter}
        onUpdateCharacter={handleUpdateCharacter}
        onDuplicateCharacter={handleDuplicateCharacter}
        onDeleteCharacter={handleDeleteCharacter}
        onUploadReference={handleUploadCharacterRef}
      />
      <ErrorToast />
    </div>
  );
}
