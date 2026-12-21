import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Database,
  RefreshCw,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_OLLAMA_BASE_URL,
  estimateTokensAndCost,
  GEMINI_MODEL_PRESETS,
  isGeminiSamplingRestricted,
  isHeavyLocalModel,
  OLLAMA_MODEL_PRESETS,
  OPTIMIZATION_PRESETS,
} from '../lib/llm/presets.ts';
import type {
  HealthCheckResult,
  LlmDiscoveryResponse,
  LlmProviderId,
  ModelConfig,
  RouterMode,
  RouterSettings,
  TaskKey,
} from '../lib/llm/types.ts';

interface ModelOptimizerDrawerProps {
  open: boolean;
  embedded?: boolean;
  settings: RouterSettings;
  discovery: LlmDiscoveryResponse | null;
  discovering: boolean;
  promptPreviewText: string;
  targetDurationSec: number;
  onClose?: () => void;
  onChange: (next: RouterSettings) => void;
  onRefreshDiscovery: (baseUrl?: string, useCloud?: boolean) => void;
  onClearCache: () => void;
}

const MODE_OPTIONS: Array<{ id: RouterMode; label: string; hint: string }> = [
  { id: 'auto', label: 'Auto (Hybrid)', hint: 'Recommended · fallback across providers' },
  { id: 'ollama', label: 'Ollama Only', hint: 'Local / free · zero Gemini API calls' },
  { id: 'gemini', label: 'Gemini Only', hint: 'Cloud API · fast structured JSON' },
  { id: 'offline', label: 'Offline (Zero-AI)', hint: 'Rule-based line-by-line parser' },
];

const TASK_META: Array<{ key: TaskKey; label: string; hint: string }> = [
  { key: 'script', label: 'Script & Dialogue Writing', hint: 'Drafts narration & character lines' },
  { key: 'storyboard', label: 'Storyboard JSON & Casting', hint: 'Strict JSON formatting & repair pass' },
  { key: 'visual', label: 'Visual Prompt / Scene Regen', hint: 'Single-scene rewrites & enrichment' },
];

interface ModelPickerProps {
  label: string;
  hint?: string;
  value: ModelConfig;
  discovery: LlmDiscoveryResponse | null;
  onChange: (next: ModelConfig) => void;
}

function ModelPicker({ label, hint, value, discovery, onChange }: ModelPickerProps) {
  const [customOpen, setCustomOpen] = useState(false);

  const localModels = discovery?.ollamaModels || [];
  const localNames = new Set(localModels.map((m) => m.name));
  const cloudModels = discovery?.ollamaCloudModels || [];
  const presetOllamaFallback = OLLAMA_MODEL_PRESETS.filter((p) => !localNames.has(p.id));
  const isHeavy = value.provider === 'ollama' && isHeavyLocalModel(value.model, localModels.find((m) => m.name === value.model)?.parameterSize);
  const isLoaded = value.provider === 'ollama' && Boolean(localModels.find((m) => m.name === value.model)?.loaded);
  const selectedGeminiPreset =
    value.provider === 'gemini' ? GEMINI_MODEL_PRESETS.find((g) => g.id === value.model) : undefined;

  const encodedValue = `${value.provider}::${value.model}`;

  const handleSelect = (raw: string) => {
    if (raw === '__custom__') {
      setCustomOpen(true);
      return;
    }
    const [provider, ...rest] = raw.split('::');
    const model = rest.join('::');
    if (provider && model) {
      onChange({ provider: provider as LlmProviderId, model });
    }
  };

  return (
    <div className="space-y-1.5 p-2.5 bg-[#0E1013] border border-[#262B34] rounded-md">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-xs font-medium text-[#ECEFF4]">{label}</span>
          {hint && <span className="block text-[10px] text-[#68707D]">{hint}</span>}
        </div>
        <div className="flex items-center gap-1.5">
          {isLoaded && (
            <span className="px-1.5 py-0.5 text-[10px] font-mono bg-[#22C55E]/15 border border-[#22C55E]/40 text-[#22C55E] rounded">
              Loaded
            </span>
          )}
          {isHeavy && (
            <span className="px-1.5 py-0.5 text-[10px] font-mono bg-[#F59E0B]/15 border border-[#F59E0B]/40 text-[#F59E0B] rounded">
              Heavy on CPU (&gt;4B)
            </span>
          )}
          {selectedGeminiPreset?.paidOnly && (
            <span className="px-1.5 py-0.5 text-[10px] font-mono bg-[#E5A00D]/15 border border-[#E5A00D]/40 text-[#E5A00D] rounded">
              Paid Tier
            </span>
          )}
          <button
            type="button"
            onClick={() => setCustomOpen((v) => !v)}
            className="text-[10px] font-medium text-[#949DA9] hover:text-[#ECEFF4] cursor-pointer"
          >
            {customOpen ? 'Presets' : 'Custom ID'}
          </button>
        </div>
      </div>

      {customOpen ? (
        <div className="flex items-center gap-1.5">
          <select
            value={value.provider}
            onChange={(e) => onChange({ ...value, provider: e.target.value as LlmProviderId })}
            className="w-32 px-2 py-1.5 text-[11px] bg-[#14171C] border border-[#262B34] rounded text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D]"
          >
            <option value="gemini">Gemini API</option>
            <option value="ollama">Ollama Local</option>
            <option value="ollama-cloud">Ollama Cloud</option>
            <option value="offline">Offline</option>
          </select>
          <input
            type="text"
            value={value.model}
            onChange={(e) => onChange({ ...value, model: e.target.value })}
            placeholder="e.g. gemini-4-hydrogen or qwen2.5:3b-instruct"
            className="flex-1 px-2.5 py-1.5 text-[11px] font-mono bg-[#14171C] border border-[#262B34] rounded text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D]"
          />
        </div>
      ) : (
        <select
          value={encodedValue}
          onChange={(e) => handleSelect(e.target.value)}
          className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#14171C] border border-[#262B34] rounded text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D]"
        >
          {/* Ensure currently typed custom value stays selectable */}
          {!GEMINI_MODEL_PRESETS.some((g) => `gemini::${g.id}` === encodedValue) &&
            !localModels.some((m) => `ollama::${m.name}` === encodedValue) &&
            !cloudModels.some((m) => `ollama-cloud::${m.name}` === encodedValue) &&
            !OLLAMA_MODEL_PRESETS.some((p) => `ollama::${p.id}` === encodedValue) &&
            value.provider !== 'offline' && (
              <option value={encodedValue}>
                Custom ({value.provider}): {value.model}
              </option>
            )}

          <optgroup label="Google Gemini API (Active Models)">
            {GEMINI_MODEL_PRESETS.map((preset) => (
              <option key={preset.id} value={`gemini::${preset.id}`}>
                {preset.id} — {preset.badge}
              </option>
            ))}
          </optgroup>

          {localModels.length > 0 && (
            <optgroup label="Ollama Local (Installed on this Machine)">
              {localModels.map((m) => (
                <option key={`local-${m.name}`} value={`ollama::${m.name}`}>
                  {m.name} {m.loaded ? '[Loaded] ' : ''}({m.parameterSize !== '—' ? m.parameterSize : m.sizeLabel})
                  {m.heavyOnCpu ? ' · Heavy CPU' : ''}
                </option>
              ))}
            </optgroup>
          )}

          <optgroup label={localModels.length > 0 ? 'Ollama Presets (Pull if needed)' : 'Ollama Presets (Offline Fallback)'}>
            {presetOllamaFallback.map((p) => (
              <option key={`preset-${p.id}`} value={`ollama::${p.id}`}>
                {p.id} ({p.parameterSize}){p.heavyOnCpu ? ' · Heavy CPU' : ''} — {p.bestFor}
              </option>
            ))}
          </optgroup>

          {cloudModels.length > 0 && (
            <optgroup label="Ollama Cloud">
              {cloudModels.map((m) => (
                <option key={`cloud-${m.name}`} value={`ollama-cloud::${m.name}`}>
                  {m.name} (Cloud)
                </option>
              ))}
            </optgroup>
          )}

          <option value="offline::rule-based-parser">Offline Rule-Based Parser (Zero-AI)</option>
          <option value="__custom__">Type custom model ID...</option>
        </select>
      )}
    </div>
  );
}

export function ModelOptimizerDrawer({
  open,
  embedded = false,
  settings,
  discovery,
  discovering,
  promptPreviewText,
  targetDurationSec,
  onClose,
  onChange,
  onRefreshDiscovery,
  onClearCache,
}: ModelOptimizerDrawerProps) {
  const [pinging, setPinging] = useState(false);
  const [pingResults, setPingResults] = useState<HealthCheckResult[] | null>(null);
  const [pingError, setPingError] = useState<string | null>(null);
  const [cacheCleared, setCacheCleared] = useState(false);

  if (!open && !embedded) return null;

  const activePrimary: ModelConfig =
    settings.mode === 'offline'
      ? { provider: 'offline', model: 'rule-based-parser' }
      : settings.routingMode === 'single'
        ? settings.singleModel
        : settings.tasks.storyboard;

  const estimate = estimateTokensAndCost(
    promptPreviewText,
    activePrimary.provider,
    activePrimary.model,
    targetDurationSec,
  );

  const handlePing = async () => {
    setPinging(true);
    setPingError(null);
    try {
      const res = await fetch('/api/llm/ping', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ routerSettings: settings }),
      });
      const data = (await res.json()) as { results?: HealthCheckResult[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Health check failed.');
      setPingResults(data.results || []);
    } catch (err) {
      setPingError(err instanceof Error ? err.message : 'Ping failed.');
    } finally {
      setPinging(false);
    }
  };

  const applyPreset = (patch: Partial<RouterSettings>) => {
    onChange({
      ...settings,
      ...patch,
      singleModel: patch.singleModel || settings.singleModel,
      fallbackModel: patch.fallbackModel || settings.fallbackModel,
      tasks: patch.tasks || settings.tasks,
    });
  };

  const content = (
    <div className="space-y-5">
      {/* Provider Status Strip (no API key inputs!) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div className="p-2.5 bg-[#0E1013] border border-[#262B34] rounded-md flex items-center justify-between">
          <div>
            <span className="block text-[11px] font-medium text-[#ECEFF4]">Ollama Local</span>
            <span className="block text-[10px] font-mono text-[#68707D] truncate max-w-[140px]">
              {settings.ollamaBaseUrl}
            </span>
          </div>
          <span
            className={`text-[10px] font-mono font-semibold ${
              discovery?.ollamaReachable ? 'text-[#22C55E]' : 'text-[#949DA9]'
            }`}
          >
            {discovery?.ollamaReachable
              ? `${discovery.ollamaModels.length} found`
              : 'Offline'}
          </span>
        </div>

        <div className="p-2.5 bg-[#0E1013] border border-[#262B34] rounded-md flex items-center justify-between">
          <div>
            <span className="block text-[11px] font-medium text-[#ECEFF4]">Gemini API</span>
            <span className="block text-[10px] text-[#68707D]">via .env.local key</span>
          </div>
          <span
            className={`text-[10px] font-mono font-semibold ${
              discovery?.geminiConfigured ? 'text-[#22C55E]' : 'text-[#F59E0B]'
            }`}
          >
            {discovery?.geminiConfigured ? 'Key Ready' : 'Not Set'}
          </span>
        </div>

        <div className="p-2.5 bg-[#0E1013] border border-[#262B34] rounded-md flex items-center justify-between">
          <div>
            <span className="block text-[11px] font-medium text-[#ECEFF4]">Ollama Cloud</span>
            <span className="block text-[10px] text-[#68707D]">ollama.com (optional)</span>
          </div>
          <span
            className={`text-[10px] font-mono font-semibold ${
              discovery?.ollamaCloudConfigured ? 'text-[#22C55E]' : 'text-[#68707D]'
            }`}
          >
            {discovery?.ollamaCloudConfigured ? 'Key Ready' : 'Optional'}
          </span>
        </div>
      </div>

      {!discovery?.geminiConfigured && (
        <p className="text-[11px] text-[#949DA9] bg-[#0E1013] border border-[#262B34] rounded-md px-3 py-2 leading-snug">
          Server-side keys (<code className="font-mono text-[#ECEFF4]">GEMINI_API_KEY</code> /{' '}
          <code className="font-mono text-[#ECEFF4]">OLLAMA_API_KEY</code>) are loaded strictly from{' '}
          <code className="font-mono text-[#ECEFF4]">.env.local</code> or Settings &gt; Secrets — never entered in browser UI.
        </p>
      )}

      {/* Provider Mode Switch */}
      <div className="space-y-2">
        <span className="block text-xs font-semibold text-[#ECEFF4]">Provider Mode</span>
        <div className="grid grid-cols-2 gap-1.5">
          {MODE_OPTIONS.map((opt) => {
            const active = settings.mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChange({ ...settings, mode: opt.id })}
                className={`p-2.5 text-left rounded-md border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#1C2027] border-[#E5A00D] text-[#ECEFF4]'
                    : 'bg-[#0E1013] border-[#262B34] text-[#949DA9] hover:text-[#ECEFF4] hover:border-[#38404D]'
                }`}
              >
                <span className="block text-xs font-semibold text-[#ECEFF4]">{opt.label}</span>
                <span className="block text-[10px] text-[#68707D] mt-0.5">{opt.hint}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* One-Click Optimization Presets */}
      <div className="space-y-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-[#ECEFF4]">
          <Zap className="w-3.5 h-3.5 text-[#E5A00D]" />
          One-Click Optimization Presets
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {OPTIMIZATION_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset.settingsPatch)}
              className="p-2.5 text-left bg-[#0E1013] hover:bg-[#1C2027] border border-[#262B34] hover:border-[#E5A00D]/60 rounded-md transition-colors cursor-pointer"
            >
              <span className="block text-xs font-semibold text-[#ECEFF4]">{preset.label}</span>
              <span className="block text-[10px] text-[#949DA9] leading-snug mt-0.5">
                {preset.description}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Routing Mode + Model Pickers */}
      {settings.mode !== 'offline' && (
        <div className="space-y-2.5 pt-2 border-t border-[#262B34]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#ECEFF4]">Task Routing</span>
            <div className="flex items-center gap-1 p-0.5 bg-[#0E1013] border border-[#262B34] rounded-md">
              <button
                type="button"
                onClick={() => onChange({ ...settings, routingMode: 'single' })}
                className={`px-2.5 py-1 text-[11px] font-medium rounded cursor-pointer ${
                  settings.routingMode === 'single'
                    ? 'bg-[#262B34] text-[#ECEFF4]'
                    : 'text-[#949DA9] hover:text-[#ECEFF4]'
                }`}
              >
                One Model
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...settings, routingMode: 'per-task' })}
                className={`px-2.5 py-1 text-[11px] font-medium rounded cursor-pointer ${
                  settings.routingMode === 'per-task'
                    ? 'bg-[#262B34] text-[#ECEFF4]'
                    : 'text-[#949DA9] hover:text-[#ECEFF4]'
                }`}
              >
                Optimize Per Task
              </button>
            </div>
          </div>

          {settings.routingMode === 'single' ? (
            <ModelPicker
              label="Primary Model (All Tasks)"
              value={settings.singleModel}
              discovery={discovery}
              onChange={(singleModel) => onChange({ ...settings, singleModel })}
            />
          ) : (
            <div className="space-y-2">
              {TASK_META.map((task) => {
                const chosen = settings.tasks[task.key];
                const params = settings.taskParams[task.key];
                const samplingLocked =
                  chosen.provider === 'gemini' && isGeminiSamplingRestricted(chosen.model);
                return (
                  <div key={task.key} className="space-y-1.5">
                    <ModelPicker
                      label={task.label}
                      hint={task.hint}
                      value={chosen}
                      discovery={discovery}
                      onChange={(modelCfg) =>
                        onChange({
                          ...settings,
                          tasks: { ...settings.tasks, [task.key]: modelCfg },
                        })
                      }
                    />
                    <div className="flex flex-wrap items-center gap-3 px-2.5 pb-1 text-[10px] text-[#949DA9]">
                      <label className="flex items-center gap-1.5">
                        <span>Temp</span>
                        {samplingLocked ? (
                          <span className="font-mono text-[#68707D]">auto (Gemini 4/Helium)</span>
                        ) : (
                          <input
                            type="number"
                            min={0}
                            max={1.5}
                            step={0.05}
                            value={params.temperature}
                            onChange={(e) =>
                              onChange({
                                ...settings,
                                taskParams: {
                                  ...settings.taskParams,
                                  [task.key]: { ...params, temperature: Number(e.target.value) || 0.3 },
                                },
                              })
                            }
                            className="w-14 px-1.5 py-0.5 font-mono bg-[#0E1013] border border-[#262B34] rounded text-[#ECEFF4]"
                          />
                        )}
                      </label>
                      <label className="flex items-center gap-1.5">
                        <span>Max Tok</span>
                        <input
                          type="number"
                          min={256}
                          max={4096}
                          step={128}
                          value={params.maxTokens}
                          onChange={(e) =>
                            onChange({
                              ...settings,
                              taskParams: {
                                ...settings.taskParams,
                                [task.key]: {
                                  ...params,
                                  maxTokens: Math.max(256, Math.min(4096, Number(e.target.value) || 1200)),
                                },
                              },
                            })
                          }
                          className="w-16 px-1.5 py-0.5 font-mono bg-[#0E1013] border border-[#262B34] rounded text-[#ECEFF4]"
                        />
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <ModelPicker
            label="Automatic Fallback Model"
            hint="Used automatically if primary hits offline, timeout, or quota limit"
            value={settings.fallbackModel}
            discovery={discovery}
            onChange={(fallbackModel) => onChange({ ...settings, fallbackModel })}
          />
        </div>
      )}

      {/* Ollama URL & Installed Models */}
      <div className="space-y-2.5 pt-2 border-t border-[#262B34]">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-[#ECEFF4]">
            <Cpu className="w-3.5 h-3.5 text-[#E5A00D]" />
            Ollama Server &amp; CPU Tuning
          </span>
          <button
            type="button"
            onClick={() => onRefreshDiscovery(settings.ollamaBaseUrl, settings.useOllamaCloud)}
            disabled={discovering}
            className="px-2 py-1 flex items-center gap-1 text-[11px] font-medium bg-[#0E1013] hover:bg-[#1C2027] border border-[#262B34] text-[#ECEFF4] rounded cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${discovering ? 'animate-spin' : ''}`} />
            Scan Models
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <div className="sm:col-span-6 space-y-1">
            <label htmlFor="router-ollama-url" className="block text-[10px] text-[#949DA9]">
              Local Ollama URL
            </label>
            <input
              id="router-ollama-url"
              type="text"
              value={settings.ollamaBaseUrl}
              onChange={(e) => onChange({ ...settings, ollamaBaseUrl: e.target.value })}
              placeholder={DEFAULT_OLLAMA_BASE_URL}
              className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#0E1013] border border-[#262B34] rounded text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D]"
            />
          </div>
          <div className="sm:col-span-3 space-y-1">
            <label htmlFor="router-keep-alive" className="block text-[10px] text-[#949DA9]">
              Keep Alive
            </label>
            <select
              id="router-keep-alive"
              value={settings.keepAlive}
              onChange={(e) => onChange({ ...settings, keepAlive: e.target.value })}
              className="w-full px-2 py-1.5 text-xs font-mono bg-[#0E1013] border border-[#262B34] rounded text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D]"
            >
              <option value="2m">2m</option>
              <option value="5m">5m</option>
              <option value="10m">10m</option>
              <option value="30m">30m</option>
            </select>
          </div>
          <div className="sm:col-span-3 space-y-1">
            <label htmlFor="router-timeout" className="block text-[10px] text-[#949DA9]">
              Timeout (s)
            </label>
            <input
              id="router-timeout"
              type="number"
              min={10}
              max={240}
              value={settings.timeoutSec}
              onChange={(e) =>
                onChange({
                  ...settings,
                  timeoutSec: Math.max(10, Math.min(240, Number(e.target.value) || 60)),
                })
              }
              className="w-full px-2 py-1.5 text-xs font-mono bg-[#0E1013] border border-[#262B34] rounded text-[#ECEFF4] focus:outline-none focus:border-[#E5A00D]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#949DA9]">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.useOllamaCloud}
              onChange={(e) => onChange({ ...settings, useOllamaCloud: e.target.checked })}
              className="accent-[#E5A00D]"
            />
            Include Ollama Cloud (requires OLLAMA_API_KEY)
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.autoFallbackToOffline}
              onChange={(e) => onChange({ ...settings, autoFallbackToOffline: e.target.checked })}
              className="accent-[#E5A00D]"
            />
            Fallback to Offline parser if all models fail
          </label>
        </div>

        {discovery?.ollamaReachable && discovery.ollamaModels.length > 0 && (
          <div className="bg-[#0E1013] border border-[#262B34] rounded-md divide-y divide-[#1E232B] max-h-44 overflow-y-auto studio-scroll">
            {discovery.ollamaModels.map((m) => (
              <div key={m.name} className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                <div className="min-w-0">
                  <span className="font-mono text-[#ECEFF4] truncate block">{m.name}</span>
                  <span className="text-[10px] text-[#68707D] font-mono">
                    {m.parameterSize} · {m.family} · {m.quantization} · {m.sizeLabel}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {m.loaded && (
                    <span className="px-1.5 py-0.5 text-[10px] font-mono bg-[#22C55E]/15 border border-[#22C55E]/40 text-[#22C55E] rounded">
                      Loaded
                    </span>
                  )}
                  {m.heavyOnCpu && (
                    <span className="px-1.5 py-0.5 text-[10px] font-mono bg-[#F59E0B]/15 border border-[#F59E0B]/40 text-[#F59E0B] rounded">
                      Heavy CPU
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Cache & Cost Estimator */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-[#0E1013] border border-[#262B34] rounded-md">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 text-xs text-[#ECEFF4]">
            <Database className="w-3.5 h-3.5 text-[#E5A00D]" />
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.enableCache}
                onChange={(e) => onChange({ ...settings, enableCache: e.target.checked })}
                className="accent-[#E5A00D]"
              />
              Cache storyboards locally
            </label>
          </div>
          <p className="text-[10px] font-mono text-[#949DA9]">
            Estimate ({activePrimary.provider}): {estimate.label}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            onClearCache();
            setCacheCleared(true);
            setTimeout(() => setCacheCleared(false), 1800);
          }}
          className="px-2.5 py-1 flex items-center gap-1 text-[11px] font-medium text-[#949DA9] hover:text-[#ECEFF4] bg-[#14171C] border border-[#262B34] rounded cursor-pointer"
        >
          <Trash2 className="w-3 h-3" />
          {cacheCleared ? 'Cleared' : 'Clear Cache'}
        </button>
      </div>

      {/* Model Health & Latency Tester */}
      <div className="space-y-2.5 pt-2 border-t border-[#262B34]">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-[#ECEFF4]">
            <Activity className="w-3.5 h-3.5 text-[#E5A00D]" />
            Health &amp; Latency Tester
          </span>
          <button
            type="button"
            onClick={handlePing}
            disabled={pinging}
            className="px-3 py-1.5 text-xs font-semibold bg-[#E5A00D] hover:bg-[#F2B632] text-[#0E1013] rounded-md cursor-pointer disabled:opacity-50"
          >
            {pinging ? 'Testing...' : 'Test Selected Models'}
          </button>
        </div>

        {pingError && (
          <p className="text-xs text-[#F59E0B] bg-[#F59E0B]/10 border border-[#F59E0B]/25 rounded px-2.5 py-2">
            {pingError}
          </p>
        )}

        {pingResults && (
          <div className="bg-[#0E1013] border border-[#262B34] rounded-md divide-y divide-[#1E232B]">
            {pingResults.map((res) => (
              <div key={`${res.key}-${res.model}`} className="px-3 py-2 flex items-start justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    {res.status === 'ready' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                    )}
                    <span className="font-semibold text-[#ECEFF4]">{res.label}</span>
                    <span className="font-mono text-[10px] text-[#68707D] truncate">
                      {res.provider}:{res.model}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#949DA9] mt-0.5 pl-5">{res.message}</p>
                </div>
                <div className="text-right shrink-0 font-mono text-[11px]">
                  <span
                    className={
                      res.status === 'ready' ? 'text-[#22C55E]' : 'text-[#F59E0B]'
                    }
                  >
                    {res.status === 'ready' ? 'Ready' : res.status}
                  </span>
                  <span className="block text-[10px] text-[#68707D] tabular-nums">
                    {res.latencyMs}ms
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  if (embedded) {
    return (
      <div className="bg-[#14171C] border border-[#262B34] rounded-md p-5 space-y-4">
        <div className="border-b border-[#262B34] pb-3">
          <h2 className="text-sm font-semibold text-[#ECEFF4]">AI Model Router &amp; Optimizer</h2>
          <p className="text-xs text-[#949DA9] mt-0.5">
            Changes save immediately to browser storage — no server restart required.
          </p>
        </div>
        {content}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60">
      <div className="w-full max-w-[540px] h-full bg-[#14171C] border-l border-[#262B34] flex flex-col">
        <div className="px-5 py-4 border-b border-[#262B34] flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="text-sm font-bold text-[#ECEFF4]">AI Model Router &amp; Optimizer</h2>
            <p className="text-xs text-[#949DA9] mt-0.5">
              Ollama (local/cloud) + Google Gemini API · instant hot-swap
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Model Router"
            className="p-1.5 text-[#949DA9] hover:text-[#ECEFF4] hover:bg-[#1C2027] rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto studio-scroll p-5">{content}</div>
      </div>
    </div>
  );
}
