import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Clapperboard,
  Download,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Mic,
  Play,
  RefreshCw,
  Square,
  Upload,
} from 'lucide-react';
import type {
  AssetsListing,
  CaptionConfig,
  CaptionPosition,
  CaptionStyle,
  ExportQuality,
  Project,
  RenderJobStatus,
} from '../shared/types.ts';
import type { VideoProviderMeta } from './ScriptPanel.tsx';
import {
  DEFAULT_CAPTION_CONFIG,
  EDGE_TTS_VOICES,
  EXPORT_QUALITY_PRESETS,
  SPEECH_RATES,
  VOICE_LOCALE_FILTERS,
} from '../shared/presets.ts';
import { downloadVerifiedMp4 } from '../utils/exportClient.ts';
import { showErrorToast } from './ErrorToast.tsx';
import {
  selectPeakEmotionScene,
  type TrendingThumbnailPreset,
} from '../engine/renderer.ts';
import { sanitizeHeadlineText } from '../shared/subtitles.ts';

const THUMB_PRESETS: { id: TrendingThumbnailPreset; label: string }[] = [
  { id: 'shock-comic', label: 'Shock Comic' },
  { id: 'vs-debate', label: 'Vs. Debate' },
  { id: 'clean-bold', label: 'Clean Bold' },
];

interface VoiceOption {
  id: string;
  label: string;
  locale: string;
}

interface AudioExportPanelProps {
  project: Project;
  assets: AssetsListing;
  availableVoices: VoiceOption[];
  isSynthesizing: boolean;
  isPreviewingVoice: boolean;
  ttsError: string | null;
  ttsNotice: string | null;
  renderJob: RenderJobStatus | null;
  renderError: string | null;
  videoProvider: VideoProviderMeta | null;
  isGeneratingClips: boolean;
  isAssemblingVideo: boolean;
  aiVideoNotice: string | null;
  aiVideoError: string | null;
  onUpdateProject: (patch: Partial<Project>) => void;
  onChangeVoiceLocale: (locale: string) => void;
  onPreviewVoice: () => void;
  onGenerateVoiceover: () => void;
  onDownloadSrt: () => void;
  onDownloadVtt: () => void;
  onRefreshAssets: () => void;
  onUploadAsset: (bucket: 'bgm' | 'sfx' | 'backgrounds', file: File) => void;
  onStartRender: (mode: 'preview20' | 'full') => void;
  onGenerateAllClips: () => void;
  onAssembleAiVideo: () => void;
  onExportThumbnail: (preset: TrendingThumbnailPreset, hookText: string) => void;
  onCancelRender: () => void;
  onOpenRenders: () => void;
}

function parsePitchHz(pitch?: string): number {
  if (!pitch) return 0;
  const num = Number(pitch.replace(/Hz$/i, ''));
  return Number.isFinite(num) ? Math.max(-25, Math.min(25, Math.round(num))) : 0;
}

export function AudioExportPanel({
  project,
  assets,
  availableVoices,
  isSynthesizing,
  isPreviewingVoice,
  ttsError,
  ttsNotice,
  renderJob,
  renderError,
  videoProvider,
  isGeneratingClips,
  isAssemblingVideo,
  aiVideoNotice,
  aiVideoError,
  onUpdateProject,
  onChangeVoiceLocale,
  onPreviewVoice,
  onGenerateVoiceover,
  onDownloadSrt,
  onDownloadVtt,
  onRefreshAssets,
  onUploadAsset,
  onStartRender,
  onGenerateAllClips,
  onAssembleAiVideo,
  onExportThumbnail,
  onCancelRender,
  onOpenRenders,
}: AudioExportPanelProps) {
  const bgmInputRef = useRef<HTMLInputElement>(null);
  const sfxInputRef = useRef<HTMLInputElement>(null);
  const bgInputRef = useRef<HTMLInputElement>(null);
  const [downloadingMp4, setDownloadingMp4] = useState(false);
  const [downloadMp4Error, setDownloadMp4Error] = useState<string | null>(null);
  const [filesOpen, setFilesOpen] = useState(false);
  const [thumbPreset, setThumbPreset] = useState<TrendingThumbnailPreset>('shock-comic');
  const [thumbHook, setThumbHook] = useState('');
  const [thumbHookEdited, setThumbHookEdited] = useState(false);

  const peakScene = project.scenes.length > 0 ? selectPeakEmotionScene(project.scenes) : null;
  const autoThumbHook = peakScene
    ? sanitizeHeadlineText(peakScene.headlineOverlay || peakScene.narration || project.title, 36)
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 4)
        .join(' ')
    : sanitizeHeadlineText(project.title, 36)
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 4)
        .join(' ');

  useEffect(() => {
    if (!thumbHookEdited) {
      setThumbHook(autoThumbHook);
    }
  }, [autoThumbHook, thumbHookEdited]);

  const isRendering = renderJob?.phase === 'uploading' || renderJob?.phase === 'encoding';
  const isAiVideo = project.renderMode === 'ai-video';
  const voicedCount = project.scenes.filter((s) => Boolean(s.audioUrl)).length;
  const readyClipsCount = project.scenes.filter((s) => Boolean(s.clipFilename)).length;
  const baseVoices = availableVoices.length > 0 ? availableVoices : EDGE_TTS_VOICES;
  const activeVoiceFallback =
    !baseVoices.some((v) => v.id === project.voice)
      ? EDGE_TTS_VOICES.find((v) => v.id === project.voice)
      : undefined;
  const voices = activeVoiceFallback ? [activeVoiceFallback, ...baseVoices] : baseVoices;
  const captionConfig: CaptionConfig = project.captionConfig || DEFAULT_CAPTION_CONFIG;
  const pitchHz = parsePitchHz(project.speechPitch);
  const exportQuality: ExportQuality = project.exportQuality || 'standard';
  const activeQualityMeta =
    EXPORT_QUALITY_PRESETS.find((q) => q.id === exportQuality) || EXPORT_QUALITY_PRESETS[1];
  const outputResLabel =
    exportQuality === 'draft'
      ? project.aspectRatio === '9:16' ? '720×1280' : '1280×720'
      : project.aspectRatio === '9:16' ? '1080×1920' : '1920×1080';

  const updateCaptionConfig = (patch: Partial<CaptionConfig>) => {
    onUpdateProject({ captionConfig: { ...captionConfig, ...patch } });
  };

  return (
    <aside className="w-full lg:w-[296px] xl:w-[316px] shrink-0 bg-[#14171C] border-t lg:border-t-0 lg:border-l border-[#262B34] flex flex-col min-h-0">
      <div className="p-4 studio-scroll overflow-y-auto flex-1 space-y-5">
        {/* Voiceover Section */}
        <section className="space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-[#ECEFF4]">Voiceover &amp; Captions</h2>
            <p className="text-xs text-[#949DA9] mt-0.5 font-mono tabular-nums">
              {voicedCount}/{project.scenes.length} scenes voiced · Microsoft Edge TTS
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="tts-locale" className="block text-xs font-medium text-[#949DA9]">
              Language Filter
            </label>
            <select
              id="tts-locale"
              value={project.voiceLocaleFilter || 'en'}
              onChange={(e) => onChangeVoiceLocale(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs bg-[#0E1013] border border-[#262B34] rounded-md text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D]"
            >
              {VOICE_LOCALE_FILTERS.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="tts-voice" className="block text-xs font-medium text-[#949DA9]">
              Neural Voice ({voices.length})
            </label>
            <select
              id="tts-voice"
              value={project.voice}
              onChange={(e) => onUpdateProject({ voice: e.target.value })}
              className="w-full px-2.5 py-2 text-xs bg-[#0E1013] border border-[#262B34] rounded-md text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D]"
            >
              {voices.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label} · {v.locale}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="tts-rate" className="font-medium text-[#949DA9]">
                Speed
              </label>
              <span className="font-mono text-[#ECEFF4] tabular-nums">{project.speechRate}</span>
            </div>
            <div className="grid grid-cols-6 gap-1 p-1 bg-[#0E1013] border border-[#262B34] rounded-md">
              {SPEECH_RATES.map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => onUpdateProject({ speechRate: rate })}
                  className={`py-1 text-[10px] font-mono rounded transition-colors cursor-pointer ${
                    project.speechRate === rate
                      ? 'bg-[#262B34] text-[#ECEFF4]'
                      : 'text-[#949DA9] hover:text-[#ECEFF4]'
                  }`}
                >
                  {rate}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="tts-pitch" className="font-medium text-[#949DA9]">
                Pitch
              </label>
              <span className="font-mono text-[#ECEFF4] tabular-nums">
                {pitchHz > 0 ? `+${pitchHz}Hz` : `${pitchHz}Hz`}
              </span>
            </div>
            <input
              id="tts-pitch"
              type="range"
              min={-25}
              max={25}
              step={5}
              value={pitchHz}
              onChange={(e) => {
                const v = Number(e.target.value);
                onUpdateProject({ speechPitch: `${v > 0 ? '+' : ''}${v}Hz` });
              }}
              className="w-full studio-slider cursor-pointer"
            />
          </div>

          <div className="grid grid-cols-[auto_1fr] gap-2">
            <button
              type="button"
              onClick={onPreviewVoice}
              disabled={isSynthesizing}
              title="Audition selected voice, speed, and pitch"
              className="px-2.5 py-2 flex items-center justify-center gap-1.5 text-xs font-medium bg-[#0E1013] hover:bg-[#1C2027] border border-[#262B34] text-[#ECEFF4] rounded-md transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {isPreviewingVoice ? (
                <Square className="w-3 h-3 text-[#E5A00D]" />
              ) : (
                <Play className="w-3 h-3 text-[#E5A00D]" />
              )}
              {isPreviewingVoice ? 'Stop' : 'Sample'}
            </button>
            <button
              type="button"
              onClick={onGenerateVoiceover}
              disabled={isSynthesizing}
              className="w-full py-2 px-3 flex items-center justify-center gap-2 text-xs font-semibold bg-[#0E1013] hover:bg-[#1C2027] border border-[#38404D] text-[#ECEFF4] rounded-md transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Mic className="w-3.5 h-3.5 text-[#E5A00D]" />
              {isSynthesizing ? 'Synthesizing...' : 'Generate Voiceover'}
            </button>
          </div>

          {ttsNotice && (
            <p className="text-xs text-[#22C55E] bg-[#22C55E]/10 border border-[#22C55E]/25 rounded-md px-2.5 py-2 leading-snug">
              {ttsNotice}
            </p>
          )}
          {ttsError && (
            <p className="text-xs text-[#F59E0B] bg-[#F59E0B]/10 border border-[#F59E0B]/25 rounded-md px-2.5 py-2 leading-snug">
              {ttsError}
            </p>
          )}
        </section>

        {/* Captions Section */}
        <section className="space-y-3 pt-4 border-t border-[#262B34]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#ECEFF4]">Captions</span>
            <label className="flex items-center gap-2 text-xs text-[#949DA9] cursor-pointer">
              <input
                type="checkbox"
                checked={project.captionsEnabled}
                onChange={(e) => onUpdateProject({ captionsEnabled: e.target.checked })}
                className="accent-[#E5A00D] w-3.5 h-3.5"
              />
              Burn in
            </label>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 bg-[#0E1013] border border-[#262B34] rounded-md">
            {(
              [
                { id: 'word-highlight', label: 'Word Sync' },
                { id: 'phrase', label: 'Phrase' },
              ] as Array<{ id: CaptionStyle; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdateProject({ captionStyle: opt.id })}
                className={`py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  project.captionStyle === opt.id
                    ? 'bg-[#262B34] text-[#ECEFF4]'
                    : 'text-[#949DA9] hover:text-[#ECEFF4]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Position */}
          <div className="space-y-1">
            <span className="block text-[11px] text-[#949DA9]">Position</span>
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#0E1013] border border-[#262B34] rounded-md">
              {(['top', 'center', 'bottom'] as CaptionPosition[]).map((pos) => (
                <button
                  key={pos}
                  type="button"
                  onClick={() => updateCaptionConfig({ position: pos })}
                  className={`py-1 text-[11px] font-medium capitalize rounded transition-colors cursor-pointer ${
                    captionConfig.position === pos
                      ? 'bg-[#262B34] text-[#ECEFF4]'
                      : 'text-[#949DA9] hover:text-[#ECEFF4]'
                  }`}
                >
                  {pos}
                </button>
              ))}
            </div>
          </div>

          {/* Size & Opacity */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <label htmlFor="cap-size" className="text-[#949DA9]">
                  Size
                </label>
                <span className="font-mono text-[#ECEFF4] tabular-nums">
                  {Math.round(captionConfig.sizeScale * 100)}%
                </span>
              </div>
              <input
                id="cap-size"
                type="range"
                min={0.75}
                max={1.4}
                step={0.05}
                value={captionConfig.sizeScale}
                onChange={(e) => updateCaptionConfig({ sizeScale: Number(e.target.value) })}
                className="w-full studio-slider cursor-pointer"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <label htmlFor="cap-bg" className="text-[#949DA9]">
                  Backdrop
                </label>
                <span className="font-mono text-[#ECEFF4] tabular-nums">
                  {Math.round(captionConfig.bgOpacity * 100)}%
                </span>
              </div>
              <input
                id="cap-bg"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={captionConfig.bgOpacity}
                onChange={(e) => updateCaptionConfig({ bgOpacity: Number(e.target.value) })}
                className="w-full studio-slider cursor-pointer"
              />
            </div>
          </div>

          {/* Colors */}
          <div className="grid grid-cols-2 gap-2">
            <label className="flex items-center justify-between gap-2 px-2 py-1.5 bg-[#0E1013] border border-[#262B34] rounded-md text-[11px] text-[#949DA9] cursor-pointer">
              <span>Text</span>
              <input
                type="color"
                value={captionConfig.textColor || '#ECEFF4'}
                onChange={(e) => updateCaptionConfig({ textColor: e.target.value })}
                className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer"
                aria-label="Caption text color"
              />
            </label>
            <label className="flex items-center justify-between gap-2 px-2 py-1.5 bg-[#0E1013] border border-[#262B34] rounded-md text-[11px] text-[#949DA9] cursor-pointer">
              <span>Active</span>
              <input
                type="color"
                value={captionConfig.highlightColor || '#E5A00D'}
                onChange={(e) => updateCaptionConfig({ highlightColor: e.target.value })}
                className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer"
                aria-label="Caption active word highlight color"
              />
            </label>
          </div>
        </section>

        {/* Local Audio Assets */}
        <section className="space-y-3 pt-4 border-t border-[#262B34]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#ECEFF4]">Audio Mix</span>
            <button
              type="button"
              onClick={onRefreshAssets}
              aria-label="Refresh local audio assets"
              className="p-1 text-[#949DA9] hover:text-[#ECEFF4] transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="bgm-track" className="block text-xs font-medium text-[#949DA9]">
              Background Music (/assets/bgm)
            </label>
            <select
              id="bgm-track"
              value={project.bgmTrack || ''}
              onChange={(e) => onUpdateProject({ bgmTrack: e.target.value || null })}
              className="w-full px-2.5 py-2 text-xs bg-[#0E1013] border border-[#262B34] rounded-md text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D]"
            >
              <option value="">None (voice + SFX only)</option>
              {assets.bgm.map((item) => (
                <option key={item.filename} value={item.filename}>
                  {item.filename}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="bgm-vol" className="text-[#949DA9]">
                BGM Level
              </label>
              <span className="font-mono text-[#ECEFF4] tabular-nums">
                {Math.round(project.bgmVolume * 100)}%
              </span>
            </div>
            <input
              id="bgm-vol"
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={project.bgmVolume}
              onChange={(e) => onUpdateProject({ bgmVolume: Number(e.target.value) })}
              className="w-full studio-slider cursor-pointer"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-[#949DA9] cursor-pointer">
            <input
              type="checkbox"
              checked={project.autoDucking}
              onChange={(e) => onUpdateProject({ autoDucking: e.target.checked })}
              className="accent-[#E5A00D] w-3.5 h-3.5"
            />
            Auto-duck music behind narration
          </label>

          <p className="text-[11px] text-[#68707D] leading-snug">
            Local files: {(assets.backgrounds || []).length} BG · {assets.bgm.length} BGM · {assets.sfx.length} SFX
          </p>
        </section>

        {/* Collapsible Files & Assets (Subtitle Downloads + Uploads) */}
        <section className="pt-3 border-t border-[#262B34] space-y-2.5">
          <button
            type="button"
            onClick={() => setFilesOpen((prev) => !prev)}
            aria-expanded={filesOpen}
            className="w-full flex items-center justify-between py-1 text-xs font-medium text-[#949DA9] hover:text-[#ECEFF4] transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <FolderOpen className="w-3.5 h-3.5" />
              Files &amp; Assets
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${filesOpen ? 'rotate-180' : ''}`}
            />
          </button>

          {filesOpen && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={onDownloadSrt}
                  className="py-1.5 px-2.5 flex items-center justify-center gap-1.5 text-[11px] font-medium text-[#ECEFF4] bg-[#0E1013] hover:bg-[#1C2027] border border-[#262B34] rounded-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3 h-3 text-[#949DA9]" />
                  .SRT
                </button>
                <button
                  type="button"
                  onClick={onDownloadVtt}
                  className="py-1.5 px-2.5 flex items-center justify-center gap-1.5 text-[11px] font-medium text-[#ECEFF4] bg-[#0E1013] hover:bg-[#1C2027] border border-[#262B34] rounded-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3 h-3 text-[#949DA9]" />
                  .VTT
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => bgInputRef.current?.click()}
                  title="Upload custom 1920x1080 or 1080x1920 background (.png, .jpg, .webp)"
                  className="py-1.5 px-1.5 flex items-center justify-center gap-1 text-[11px] font-medium text-[#949DA9] hover:text-[#ECEFF4] bg-[#0E1013] border border-[#262B34] rounded-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-3 h-3" />
                  BG
                </button>
                <button
                  type="button"
                  onClick={() => bgmInputRef.current?.click()}
                  title="Upload background music (.mp3, .wav)"
                  className="py-1.5 px-1.5 flex items-center justify-center gap-1 text-[11px] font-medium text-[#949DA9] hover:text-[#ECEFF4] bg-[#0E1013] border border-[#262B34] rounded-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-3 h-3" />
                  BGM
                </button>
                <button
                  type="button"
                  onClick={() => sfxInputRef.current?.click()}
                  title="Upload sound effect (.mp3, .wav)"
                  className="py-1.5 px-1.5 flex items-center justify-center gap-1 text-[11px] font-medium text-[#949DA9] hover:text-[#ECEFF4] bg-[#0E1013] border border-[#262B34] rounded-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-3 h-3" />
                  SFX
                </button>
              </div>
            </div>
          )}

          <input
            ref={bgInputRef}
            type="file"
            accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadAsset('backgrounds', f);
              e.target.value = '';
            }}
          />
          <input
            ref={bgmInputRef}
            type="file"
            accept=".mp3,.wav,.ogg,.m4a,.aac,audio/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadAsset('bgm', f);
              e.target.value = '';
            }}
          />
          <input
            ref={sfxInputRef}
            type="file"
            accept=".mp3,.wav,.ogg,.m4a,.aac,audio/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadAsset('sfx', f);
              e.target.value = '';
            }}
          />
        </section>

        {/* Export Section */}
        <section id="export-panel" className="space-y-2.5 pt-4 border-t border-[#262B34]">
          <div>
            <h2 className="text-xs font-semibold text-[#ECEFF4]">Local Export (/outputs)</h2>
            <p className="text-[11px] text-[#949DA9] mt-0.5 font-mono tabular-nums">
              {outputResLabel} · {project.fps} fps · {activeQualityMeta.detail}
            </p>
          </div>

          {/* Quality Preset Selector */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-[#0E1013] border border-[#262B34] rounded-md">
            {EXPORT_QUALITY_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onUpdateProject({ exportQuality: preset.id })}
                title={preset.detail}
                className={`py-1.5 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  exportQuality === preset.id
                    ? 'bg-[#262B34] text-[#ECEFF4]'
                    : 'text-[#949DA9] hover:text-[#ECEFF4]'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <label className="flex items-center gap-2 text-xs text-[#949DA9] cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(project.allowSilent)}
              onChange={(e) => onUpdateProject({ allowSilent: e.target.checked })}
              className="accent-[#E5A00D] w-3.5 h-3.5"
            />
            Silent / No Voice
          </label>

          {project.scenes.length > 0 && voicedCount === 0 && !project.allowSilent && (
            <p className="text-[11px] text-[#949DA9] bg-[#0E1013] border border-[#262B34] rounded-md px-2.5 py-1.5 leading-snug">
              0/{project.scenes.length} scenes voiced · Render MP4 will auto-generate voiceover first (or check &quot;Silent / No Voice&quot;).
            </p>
          )}

          <div className="space-y-2 p-2.5 bg-[#0E1013] border border-[#262B34] rounded-md">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#ECEFF4]">
                Trending Thumbnail
              </span>
              <span className="text-[10px] font-mono text-[#949DA9]">
                {project.aspectRatio === '9:16' ? '1080×1920' : '1280×720'}
              </span>
            </div>
            <input
              type="text"
              value={thumbHook}
              onChange={(e) => {
                setThumbHookEdited(true);
                setThumbHook(e.target.value);
              }}
              placeholder="2–4 word hook..."
              maxLength={42}
              aria-label="Thumbnail hook text"
              className="w-full px-2 py-1 text-xs bg-[#14171C] border border-[#262B34] rounded text-[#ECEFF4] placeholder-[#5B6472] focus:outline-none focus:border-[#E5A00D]"
            />
            <div className="grid grid-cols-3 gap-1">
              {THUMB_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setThumbPreset(preset.id)}
                  className={`py-1 px-1 text-[10px] font-medium rounded border transition-colors cursor-pointer whitespace-nowrap ${
                    thumbPreset === preset.id
                      ? 'bg-[#E5A00D]/15 border-[#E5A00D] text-[#E5A00D]'
                      : 'bg-[#14171C] border-[#262B34] text-[#949DA9] hover:text-[#ECEFF4]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                onExportThumbnail(
                  thumbPreset,
                  (thumbHook.trim() || autoThumbHook || 'WAIT FOR IT').slice(0, 42),
                )
              }
              disabled={project.scenes.length === 0}
              className="w-full py-1.5 px-3 flex items-center justify-center gap-2 text-xs font-medium bg-[#1C2027] hover:bg-[#262B34] border border-[#38404D] text-[#ECEFF4] rounded-md transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <ImageIcon className="w-3.5 h-3.5 text-[#E5A00D]" />
              Generate Trending Thumbnail
            </button>
          </div>

          {isAiVideo ? (
            <div className="space-y-2">
              <p className="text-[11px] font-mono tabular-nums text-[#949DA9]">
                {readyClipsCount}/{project.scenes.length} clips ready ·{' '}
                {videoProvider?.isMock !== false ? 'Mode B ($0 Motion)' : `Mode A (${videoProvider.provider})`}
              </p>
              <button
                type="button"
                onClick={onGenerateAllClips}
                disabled={isGeneratingClips || isAssemblingVideo || project.scenes.length === 0}
                className="w-full py-2 px-3 flex items-center justify-center gap-2 text-xs font-semibold bg-[#0E1013] hover:bg-[#1C2027] border border-[#38404D] text-[#ECEFF4] rounded-md transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Clapperboard className="w-3.5 h-3.5 text-[#E5A00D]" />
                {isGeneratingClips ? 'Generating Clips...' : 'Generate All 5s Clips'}
              </button>
              <button
                type="button"
                onClick={onAssembleAiVideo}
                disabled={isGeneratingClips || isAssemblingVideo || readyClipsCount === 0}
                className="w-full py-2.5 px-3 flex items-center justify-center gap-2 text-xs font-semibold bg-[#E5A00D] hover:bg-[#F2B632] text-[#0E1013] rounded-md transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Film className="w-3.5 h-3.5" />
                {isAssemblingVideo ? 'Stitching MP4...' : 'Assemble 1080p MP4'}
              </button>
              {aiVideoNotice && (
                <p className="text-xs text-[#22C55E] bg-[#22C55E]/10 border border-[#22C55E]/25 rounded-md px-2.5 py-2 leading-snug">
                  {aiVideoNotice}
                </p>
              )}
              {aiVideoError && (
                <p className="text-xs text-[#F59E0B] bg-[#F59E0B]/10 border border-[#F59E0B]/25 rounded-md px-2.5 py-2 leading-snug">
                  {aiVideoError}
                </p>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onStartRender('preview20')}
              disabled={isRendering || project.scenes.length === 0}
              className="w-full py-2 px-3 flex items-center justify-center gap-2 text-xs font-semibold bg-[#0E1013] hover:bg-[#1C2027] border border-[#38404D] text-[#ECEFF4] rounded-md transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Film className="w-3.5 h-3.5 text-[#949DA9]" />
              Render 20s Preview
            </button>
          )}

          {renderJob && (
            <div className="p-3 bg-[#0E1013] border border-[#262B34] rounded-md space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-[#ECEFF4] truncate">{renderJob.message}</span>
                <span className="font-mono tabular-nums text-[#E5A00D] shrink-0">
                  {renderJob.percent}%
                </span>
              </div>
              <div className="w-full h-1.5 bg-[#262B34] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#E5A00D] transition-all duration-150"
                  style={{ width: `${Math.max(2, Math.min(100, renderJob.percent))}%` }}
                />
              </div>

              {isRendering && (
                <button
                  type="button"
                  onClick={onCancelRender}
                  className="w-full py-1.5 flex items-center justify-center gap-1.5 text-[11px] font-medium text-[#949DA9] hover:text-[#EF4444] border border-[#262B34] rounded cursor-pointer"
                >
                  <Square className="w-3 h-3" />
                  Cancel Render
                </button>
              )}

              {renderJob.phase === 'done' && renderJob.outputUrl && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={downloadingMp4}
                      onClick={async () => {
                        if (!renderJob.outputUrl || !renderJob.outputFilename) return;
                        setDownloadMp4Error(null);
                        setDownloadingMp4(true);
                        try {
                          await downloadVerifiedMp4(renderJob.outputUrl, renderJob.outputFilename);
                        } catch (err) {
                          const msg =
                            err instanceof Error ? err.message : 'Failed to verify and download MP4.';
                          setDownloadMp4Error(msg);
                          showErrorToast(msg);
                        } finally {
                          setDownloadingMp4(false);
                        }
                      }}
                      className="flex-1 py-1.5 text-center text-xs font-semibold text-[#0E1013] bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-60 rounded transition-colors cursor-pointer"
                    >
                      {downloadingMp4 ? 'Verifying MP4...' : 'Download MP4'}
                    </button>
                    <button
                      type="button"
                      onClick={onOpenRenders}
                      className="px-2.5 py-1.5 text-xs font-medium text-[#ECEFF4] bg-[#1C2027] rounded hover:bg-[#262B34] cursor-pointer whitespace-nowrap"
                    >
                      View Library
                    </button>
                  </div>
                  {downloadMp4Error && (
                    <p className="text-[11px] text-[#EF4444] leading-snug">{downloadMp4Error}</p>
                  )}
                </div>
              )}

              {renderJob.phase === 'error' && renderJob.error && (
                <p className="text-[11px] text-[#EF4444] leading-snug">{renderJob.error}</p>
              )}
            </div>
          )}

          {renderError && !renderJob && (
            <p className="text-xs text-[#EF4444] bg-[#EF4444]/10 border border-[#EF4444]/25 rounded-md px-2.5 py-2 leading-snug">
              {renderError}
            </p>
          )}
        </section>
      </div>
    </aside>
  );
}
