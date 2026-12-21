import { useRef, useState } from 'react';
import { Check, Copy, Image as ImageIcon, Music, RefreshCw, Upload, Volume2 } from 'lucide-react';
import type { AssetsListing, DoctorReport } from '../shared/types.ts';
import type { LlmDiscoveryResponse, RouterSettings } from '../lib/llm/types.ts';
import { ModelOptimizerDrawer } from './ModelOptimizerDrawer.tsx';

interface SetupViewProps {
  doctor: DoctorReport | null;
  isLoading: boolean;
  onRefresh: () => void;
  routerSettings: RouterSettings;
  llmDiscovery: LlmDiscoveryResponse | null;
  llmDiscovering: boolean;
  promptPreviewText: string;
  targetDurationSec: number;
  onChangeRouterSettings: (next: RouterSettings) => void;
  onRefreshLlmDiscovery: (baseUrl?: string, useCloud?: boolean) => void;
  onClearStoryboardCache: () => void;
  assets: AssetsListing;
  onUploadAsset: (bucket: 'bgm' | 'sfx' | 'backgrounds', file: File) => void;
  onRefreshAssets: () => void;
}

type OsKey = 'macOS' | 'linux' | 'windows';

export function SetupView({
  doctor,
  isLoading,
  onRefresh,
  routerSettings,
  llmDiscovery,
  llmDiscovering,
  promptPreviewText,
  targetDurationSec,
  onChangeRouterSettings,
  onRefreshLlmDiscovery,
  onClearStoryboardCache,
  assets,
  onUploadAsset,
  onRefreshAssets,
}: SetupViewProps) {
  const [os, setOs] = useState<OsKey>('macOS');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bgRef = useRef<HTMLInputElement>(null);
  const bgmRef = useRef<HTMLInputElement>(null);
  const sfxRef = useRef<HTMLInputElement>(null);

  const copyCommand = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="flex-1 overflow-y-auto studio-scroll p-6 lg:p-8 max-w-[1040px] w-full mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#262B34] pb-4">
        <div>
          <h1 className="text-xl font-bold text-[#ECEFF4] tracking-tight">Local Environment Setup</h1>
          <p className="text-xs text-[#949DA9] mt-1">
            Mirrors <code className="font-mono text-[#E5A00D]">npm run doctor</code> · checks Node.js, Python, edge-tts, FFmpeg, and Ollama
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#14171C] border border-[#262B34] rounded-md">
            {(['macOS', 'linux', 'windows'] as OsKey[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setOs(key)}
                className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer capitalize whitespace-nowrap ${
                  os === key ? 'bg-[#262B34] text-[#ECEFF4]' : 'text-[#949DA9] hover:text-[#ECEFF4]'
                }`}
              >
                {key}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="px-3 py-1.5 flex items-center gap-1.5 text-xs font-medium text-[#ECEFF4] bg-[#14171C] hover:bg-[#1C2027] border border-[#262B34] rounded-md cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Re-check
          </button>
        </div>
      </div>

      {/* Checks Table */}
      <div className="bg-[#14171C] border border-[#262B34] rounded-md divide-y divide-[#262B34]">
        {!doctor && isLoading && (
          <div className="p-6 text-sm text-[#949DA9]">Running local dependency checks...</div>
        )}
        {doctor?.checks.map((check) => {
          const cmd = check.fixCommands[os];
          const statusColor =
            check.status === 'ready'
              ? 'text-[#22C55E]'
              : check.required
                ? 'text-[#F59E0B]'
                : 'text-[#949DA9]';
          const statusLabel =
            check.status === 'ready'
              ? 'Ready'
              : check.required
                ? 'Missing'
                : 'Offline (Optional)';

          return (
            <div key={check.id} className="p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="text-sm font-semibold text-[#ECEFF4]">{check.label}</span>
                  {check.version && (
                    <span className="text-xs font-mono text-[#949DA9] tabular-nums">
                      {check.version}
                    </span>
                  )}
                </div>
                <span className={`text-xs font-mono font-semibold ${statusColor}`}>
                  {statusLabel}
                </span>
              </div>
              <p className="text-xs text-[#949DA9]">{check.details}</p>

              {check.status !== 'ready' && (
                <div className="flex items-center justify-between gap-3 px-3 py-2 bg-[#0E1013] border border-[#262B34] rounded-md">
                  <code className="text-xs font-mono text-[#ECEFF4] overflow-x-auto whitespace-nowrap">
                    {cmd}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyCommand(check.id, cmd)}
                    className="p-1.5 text-[#949DA9] hover:text-[#ECEFF4] cursor-pointer shrink-0"
                    aria-label={`Copy ${check.label} install command`}
                  >
                    {copiedId === check.id ? (
                      <Check className="w-3.5 h-3.5 text-[#22C55E]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Embedded AI Model Router & Optimizer */}
      <ModelOptimizerDrawer
        open
        embedded
        settings={routerSettings}
        discovery={llmDiscovery}
        discovering={llmDiscovering}
        promptPreviewText={promptPreviewText}
        targetDurationSec={targetDurationSec}
        onChange={onChangeRouterSettings}
        onRefreshDiscovery={onRefreshLlmDiscovery}
        onClearCache={onClearStoryboardCache}
      />

      {/* Upload Background / BGM / SFX Helper */}
      <div className="bg-[#14171C] border border-[#262B34] rounded-md p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#ECEFF4]">Upload Backgrounds, Music &amp; SFX</h2>
            <p className="text-xs text-[#949DA9] mt-0.5">
              Files save straight into <code className="font-mono text-[#ECEFF4]">/assets/</code> and refresh dropdowns immediately. Empty folders fall back gracefully to built-in painted coastal village scenes.
            </p>
          </div>
          <button
            type="button"
            onClick={onRefreshAssets}
            className="px-2.5 py-1.5 flex items-center gap-1.5 text-xs font-medium text-[#ECEFF4] bg-[#0E1013] hover:bg-[#1C2027] border border-[#262B34] rounded-md cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            Refresh
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
          <div className="p-3.5 bg-[#0E1013] border border-[#262B34] rounded-md space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-[#ECEFF4]">
                <ImageIcon className="w-3.5 h-3.5 text-[#E5A00D]" />
                Backgrounds
              </span>
              <span className="text-[11px] font-mono text-[#949DA9]">{(assets.backgrounds || []).length} files</span>
            </div>
            <p className="text-[11px] text-[#68707D]">.png, .jpg, .webp · ideal 1920×1080 or 1080×1920</p>
            <button
              type="button"
              onClick={() => bgRef.current?.click()}
              className="w-full py-1.5 flex items-center justify-center gap-1.5 text-xs font-medium text-[#ECEFF4] bg-[#14171C] hover:bg-[#1C2027] border border-[#262B34] rounded cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-[#E5A00D]" />
              Upload Background
            </button>
            <input
              ref={bgRef}
              type="file"
              accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUploadAsset('backgrounds', f);
                e.target.value = '';
              }}
            />
          </div>

          <div className="p-3.5 bg-[#0E1013] border border-[#262B34] rounded-md space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-[#ECEFF4]">
                <Music className="w-3.5 h-3.5 text-[#E5A00D]" />
                BGM Music
              </span>
              <span className="text-[11px] font-mono text-[#949DA9]">{assets.bgm.length} files</span>
            </div>
            <p className="text-[11px] text-[#68707D]">.mp3, .wav · auto-ducked behind narration</p>
            <button
              type="button"
              onClick={() => bgmRef.current?.click()}
              className="w-full py-1.5 flex items-center justify-center gap-1.5 text-xs font-medium text-[#ECEFF4] bg-[#14171C] hover:bg-[#1C2027] border border-[#262B34] rounded cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-[#E5A00D]" />
              Upload BGM
            </button>
            <input
              ref={bgmRef}
              type="file"
              accept=".mp3,.wav,.ogg,.m4a,.aac,audio/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUploadAsset('bgm', f);
                e.target.value = '';
              }}
            />
          </div>

          <div className="p-3.5 bg-[#0E1013] border border-[#262B34] rounded-md space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-[#ECEFF4]">
                <Volume2 className="w-3.5 h-3.5 text-[#E5A00D]" />
                Sound Effects
              </span>
              <span className="text-[11px] font-mono text-[#949DA9]">{assets.sfx.length} files</span>
            </div>
            <p className="text-[11px] text-[#68707D]">.mp3, .wav · triggered per scene cue</p>
            <button
              type="button"
              onClick={() => sfxRef.current?.click()}
              className="w-full py-1.5 flex items-center justify-center gap-1.5 text-xs font-medium text-[#ECEFF4] bg-[#14171C] hover:bg-[#1C2027] border border-[#262B34] rounded cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-[#E5A00D]" />
              Upload SFX
            </button>
            <input
              ref={sfxRef}
              type="file"
              accept=".mp3,.wav,.ogg,.m4a,.aac,audio/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUploadAsset('sfx', f);
                e.target.value = '';
              }}
            />
          </div>
        </div>
      </div>

      {/* Quick Checklist */}
      <div className="bg-[#14171C] border border-[#262B34] rounded-md p-5 space-y-3">
        <h2 className="text-sm font-semibold text-[#ECEFF4]">Environment Keys &amp; Local Folders</h2>
        <p className="text-xs text-[#949DA9] leading-relaxed">
          Configure <code className="font-mono text-[#ECEFF4]">OLLAMA_BASE_URL</code>, optional{' '}
          <code className="font-mono text-[#ECEFF4]">OLLAMA_API_KEY</code>, and optional{' '}
          <code className="font-mono text-[#ECEFF4]">GEMINI_API_KEY</code> in{' '}
          <code className="font-mono text-[#ECEFF4]">.env.local</code> or Settings &gt; Secrets. Active Gemini models
          like <code className="font-mono text-[#ECEFF4]">gemini-4-neon</code> and{' '}
          <code className="font-mono text-[#ECEFF4]">gemini-4-carbon</code> require a billing-enabled key;{' '}
          <code className="font-mono text-[#ECEFF4]">gemini-3.5-flash-lite</code>,{' '}
          <code className="font-mono text-[#ECEFF4]">gemini-4-hydrogen</code>, and local Ollama work out of the box.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 text-xs">
          <div className="p-3 bg-[#0E1013] border border-[#262B34] rounded-md">
            <p className="font-semibold text-[#ECEFF4]">1. Check Tools</p>
            <code className="block font-mono text-[#949DA9] mt-1">npm run doctor</code>
          </div>
          <div className="p-3 bg-[#0E1013] border border-[#262B34] rounded-md">
            <p className="font-semibold text-[#ECEFF4]">2. Add Assets</p>
            <code className="block font-mono text-[#949DA9] mt-1">/assets/backgrounds · bgm · sfx</code>
          </div>
          <div className="p-3 bg-[#0E1013] border border-[#262B34] rounded-md">
            <p className="font-semibold text-[#ECEFF4]">3. Export Outputs</p>
            <code className="block font-mono text-[#949DA9] mt-1">/outputs/*.mp4, .srt, .vtt</code>
          </div>
        </div>
      </div>
    </div>
  );
}
