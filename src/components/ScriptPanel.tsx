import { useRef } from 'react';
import { Clapperboard, Download, Scissors, SlidersHorizontal, Sparkles, Upload, Users, Wand2 } from 'lucide-react';
import type {
  AspectRatio,
  DoctorReport,
  Project,
  RenderMode,
  VideoProviderId,
  VillageCharacter,
  VisualStyle,
} from '../shared/types.ts';
import {
  DEFAULT_ART_STYLE_LOCK,
  DEFAULT_CHARACTER_SHEET,
  NICHE_TEMPLATES,
  VISUAL_STYLES,
  type NicheTemplate,
} from '../shared/presets.ts';
import { estimateTokensAndCost } from '../lib/llm/presets.ts';
import type { RouterSettings } from '../lib/llm/types.ts';

export interface VideoProviderMeta {
  provider: VideoProviderId;
  label: string;
  isMock: boolean;
  configured: boolean;
  details: string;
}

interface ScriptPanelProps {
  project: Project;
  doctor: DoctorReport | null;
  videoProvider: VideoProviderMeta | null;
  villageCharacters: VillageCharacter[];
  routerSettings: RouterSettings;
  isGenerating: boolean;
  storyboardError: string | null;
  storyboardNotice: string | null;
  onUpdateProject: (patch: Partial<Project>) => void;
  onOpenCharacters: () => void;
  onOpenModelRouter: () => void;
  onLoadTemplate: (template: NicheTemplate) => void;
  onGenerateStoryboard: () => void;
  onSplitManually: () => void;
  onExportJson: () => void;
  onImportJson: (file: File) => void;
}

export function ScriptPanel({
  project,
  videoProvider,
  villageCharacters,
  routerSettings,
  isGenerating,
  storyboardError,
  storyboardNotice,
  onUpdateProject,
  onOpenCharacters,
  onOpenModelRouter,
  onLoadTemplate,
  onGenerateStoryboard,
  onSplitManually,
  onExportJson,
  onImportJson,
}: ScriptPanelProps) {
  const renderMode: RenderMode = project.renderMode || 'canvas';
  const selectedCastIds = project.selectedCastIds || ['messenger', 'baker', 'village-elder'];
  const activeCast = villageCharacters.filter((c) => selectedCastIds.includes(c.id));
  const fileInputRef = useRef<HTMLInputElement>(null);
  const primaryModel =
    routerSettings.mode === 'offline'
      ? { provider: 'offline' as const, model: 'rule-based-parser' }
      : routerSettings.routingMode === 'single'
        ? routerSettings.singleModel
        : routerSettings.tasks.storyboard;
  const estimate = estimateTokensAndCost(
    `${project.topic}\n${project.rawScript}`,
    primaryModel.provider,
    primaryModel.model,
    project.targetDurationSec,
  );

  return (
    <aside className="w-full lg:w-[292px] xl:w-[308px] shrink-0 bg-[#14171C] border-b lg:border-b-0 lg:border-r border-[#262B34] flex flex-col min-h-0">
      <div className="p-4 studio-scroll overflow-y-auto flex-1 space-y-5">
        <div>
          <h2 className="text-sm font-semibold text-[#ECEFF4]">Project &amp; Script</h2>
          <p className="text-xs text-[#949DA9] mt-0.5">
            {project.scenes.length} scenes · {project.aspectRatio} · {project.targetDurationSec}s target
          </p>
        </div>

        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-[#949DA9]">Starter Templates</span>
          <div className="grid grid-cols-2 gap-1.5">
            {NICHE_TEMPLATES.map((tpl) => {
              const active = project.title === tpl.title;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => onLoadTemplate(tpl)}
                  className={`px-2.5 py-1.5 text-left rounded-md border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#1C2027] border-[#E5A00D]/70 text-[#ECEFF4]'
                      : 'bg-[#0E1013] border-[#262B34] text-[#949DA9] hover:text-[#ECEFF4] hover:border-[#38404D]'
                  }`}
                >
                  <span className="block text-[11px] font-semibold text-[#ECEFF4] truncate">
                    {tpl.niche}
                  </span>
                  <span className="block text-[10px] text-[#68707D] truncate">{tpl.title}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="project-title" className="block text-xs font-medium text-[#949DA9]">
            Title
          </label>
          <input
            id="project-title"
            type="text"
            value={project.title}
            onChange={(e) => onUpdateProject({ title: e.target.value })}
            placeholder="Explainer video title"
            className="w-full px-3 py-2 text-sm bg-[#0E1013] border border-[#262B34] rounded-md text-[#ECEFF4] placeholder-[#68707D] focus:outline-none focus:border-[#E5A00D]"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="project-topic" className="block text-xs font-medium text-[#949DA9]">
            Topic or Prompt
          </label>
          <input
            id="project-topic"
            type="text"
            value={project.topic}
            onChange={(e) => onUpdateProject({ topic: e.target.value })}
            placeholder="e.g., Why coffee makes you awake"
            className="w-full px-3 py-2 text-sm bg-[#0E1013] border border-[#262B34] rounded-md text-[#ECEFF4] placeholder-[#68707D] focus:outline-none focus:border-[#E5A00D]"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="project-script" className="block text-xs font-medium text-[#949DA9]">
            Narration Script
          </label>
          <textarea
            id="project-script"
            rows={5}
            value={project.rawScript}
            onChange={(e) => onUpdateProject({ rawScript: e.target.value })}
            placeholder="Paste your narration paragraphs here, or leave blank to draft from the topic via Ollama."
            className="w-full px-3 py-2 text-xs leading-relaxed bg-[#0E1013] border border-[#262B34] rounded-md text-[#ECEFF4] placeholder-[#68707D] focus:outline-none focus:border-[#E5A00D] resize-y studio-scroll"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[#949DA9]">Aspect Ratio</span>
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#0E1013] border border-[#262B34] rounded-md">
              {(['16:9', '9:16'] as AspectRatio[]).map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => onUpdateProject({ aspectRatio: ratio })}
                  className={`py-1.5 text-xs font-medium font-mono rounded transition-colors cursor-pointer whitespace-nowrap ${
                    project.aspectRatio === ratio
                      ? 'bg-[#262B34] text-[#ECEFF4]'
                      : 'text-[#949DA9] hover:text-[#ECEFF4]'
                  }`}
                >
                  {ratio}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[#949DA9]">Duration</span>
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#0E1013] border border-[#262B34] rounded-md">
              {([30, 60, 180] as Array<30 | 60 | 180>).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => onUpdateProject({ targetDurationSec: sec })}
                  className={`py-1.5 text-[11px] font-medium font-mono rounded transition-colors cursor-pointer whitespace-nowrap ${
                    project.targetDurationSec === sec
                      ? 'bg-[#262B34] text-[#ECEFF4]'
                      : 'text-[#949DA9] hover:text-[#ECEFF4]'
                  }`}
                >
                  {sec === 180 ? '3m' : `${sec}s`}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-2 pt-1 border-t border-[#262B34]">
          <span className="block text-xs font-medium text-[#949DA9] pt-2">Rendering Mode</span>
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#0E1013] border border-[#262B34] rounded-md">
            <button
              type="button"
              onClick={() => onUpdateProject({ renderMode: 'canvas' })}
              className={`py-1.5 px-2 flex items-center justify-center gap-1.5 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                renderMode === 'canvas'
                  ? 'bg-[#262B34] text-[#ECEFF4]'
                  : 'text-[#949DA9] hover:text-[#ECEFF4]'
              }`}
            >
              <Sparkles className="w-3 h-3 shrink-0" />
              Canvas ($0)
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateProject({
                  renderMode: 'ai-video',
                  characterSheet: project.characterSheet || DEFAULT_CHARACTER_SHEET,
                  artStyleLock: project.artStyleLock || DEFAULT_ART_STYLE_LOCK,
                })
              }
              className={`py-1.5 px-2 flex items-center justify-center gap-1.5 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                renderMode === 'ai-video'
                  ? 'bg-[#E5A00D]/20 text-[#F2B632] border border-[#E5A00D]/40'
                  : 'text-[#949DA9] hover:text-[#ECEFF4]'
              }`}
            >
              <Clapperboard className="w-3 h-3 shrink-0" />
              Anime Video
            </button>
          </div>
        </div>

        {/* Story Cast Strip (Village Cast Character Library) */}
        <div className="space-y-2 pt-1 border-t border-[#262B34]">
          <div className="flex items-center justify-between pt-2">
            <span className="flex items-center gap-1.5 text-xs font-medium text-[#ECEFF4]">
              <Users className="w-3.5 h-3.5 text-[#E5A00D]" />
              Story Cast ({activeCast.length})
            </span>
            <button
              type="button"
              onClick={onOpenCharacters}
              className="text-[11px] font-medium text-[#E5A00D] hover:text-[#F2B632] cursor-pointer whitespace-nowrap"
            >
              Manage Cast
            </button>
          </div>
          {activeCast.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {activeCast.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={onOpenCharacters}
                  title={`${ch.name} · ${ch.voice}`}
                  className="flex items-center gap-1.5 pr-2 pl-1 py-1 bg-[#0E1013] border border-[#262B34] hover:border-[#E5A00D]/60 rounded text-[10px] text-[#ECEFF4] cursor-pointer"
                >
                  {ch.referenceImageUrl ? (
                    <img
                      src={ch.referenceImageUrl}
                      alt={ch.name}
                      className="w-5 h-6 rounded-sm object-cover shrink-0"
                    />
                  ) : (
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0"
                      style={{ backgroundColor: ch.color }}
                    />
                  )}
                  <span className="truncate max-w-[92px]">{ch.name.replace(/^The\s+/, '')}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-[#68707D]">
              Click Manage Cast to pick from the 10 built-in village characters.
            </p>
          )}
        </div>

        {renderMode === 'ai-video' ? (
          <div className="space-y-3 pt-1">
            <div className="space-y-1.5">
              <label htmlFor="char-sheet-lock" className="block text-xs font-medium text-[#ECEFF4]">
                Extra Character Lock Notes
              </label>
              <textarea
                id="char-sheet-lock"
                rows={2}
                value={project.characterSheet ?? DEFAULT_CHARACTER_SHEET}
                onChange={(e) => onUpdateProject({ characterSheet: e.target.value })}
                placeholder={DEFAULT_CHARACTER_SHEET}
                className="w-full px-2.5 py-2 text-[11px] leading-relaxed bg-[#0E1013] border border-[#262B34] rounded-md text-[#ECEFF4] placeholder-[#68707D] focus:outline-none focus:border-[#E5A00D] resize-y studio-scroll"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="art-style-lock" className="block text-xs font-medium text-[#ECEFF4]">
                Art Style Lock
              </label>
              <textarea
                id="art-style-lock"
                rows={2}
                value={project.artStyleLock ?? DEFAULT_ART_STYLE_LOCK}
                onChange={(e) => onUpdateProject({ artStyleLock: e.target.value })}
                placeholder={DEFAULT_ART_STYLE_LOCK}
                className="w-full px-2.5 py-2 text-[11px] leading-relaxed bg-[#0E1013] border border-[#262B34] rounded-md text-[#ECEFF4] placeholder-[#68707D] focus:outline-none focus:border-[#E5A00D] resize-y studio-scroll"
              />
            </div>

            <p className="text-[11px] text-[#949DA9] bg-[#0E1013] border border-[#262B34] rounded-md px-2.5 py-2 leading-snug">
              <span className="font-semibold text-[#ECEFF4] block">
                {videoProvider?.isMock !== false
                  ? 'Mode B — $0 Local Storyboard Motion'
                  : `Mode A — ${videoProvider.label}`}
              </span>
              <span className="text-[#68707D]">
                {videoProvider?.details || 'Uses cropped Village Cast sprites + coastal backgrounds via FFmpeg at $0.'}
              </span>
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <span className="block text-xs font-medium text-[#949DA9]">Visual Style (Pure Code)</span>
            <div className="space-y-1.5">
              {VISUAL_STYLES.map((st) => {
                const active = project.style === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => onUpdateProject({ style: st.id as VisualStyle })}
                    className={`w-full text-left px-3 py-2.5 rounded-md border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1C2027] border-[#E5A00D]/70 text-[#ECEFF4]'
                        : 'bg-[#0E1013] border-[#262B34] text-[#949DA9] hover:text-[#ECEFF4] hover:border-[#38404D]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#ECEFF4]">{st.label}</span>
                      <span className="text-[11px] font-mono text-[#949DA9]">
                        {active ? 'Active' : st.short}
                      </span>
                    </div>
                    <p className="text-[11px] leading-snug text-[#949DA9] mt-1">{st.description}</p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="space-y-2 pt-2 border-t border-[#262B34]">
          <button
            type="button"
            onClick={onGenerateStoryboard}
            disabled={isGenerating}
            className="w-full py-2.5 px-3 flex items-center justify-center gap-2 text-xs font-semibold bg-[#E5A00D] hover:bg-[#F2B632] text-[#0E1013] rounded-md transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Wand2 className="w-3.5 h-3.5 shrink-0" />
            {isGenerating ? 'Generating Storyboard...' : 'Generate Storyboard'}
          </button>

          <button
            type="button"
            onClick={onSplitManually}
            className="w-full py-2 px-3 flex items-center justify-center gap-2 text-xs font-medium bg-[#0E1013] hover:bg-[#1C2027] border border-[#262B34] text-[#ECEFF4] rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <Scissors className="w-3.5 h-3.5 shrink-0 text-[#949DA9]" />
            Split Script Manually
          </button>

          <div className="p-2.5 bg-[#0E1013] border border-[#262B34] rounded-md space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[#ECEFF4]">
                AI Router · <span className="font-mono text-[#E5A00D] uppercase">{routerSettings.mode}</span>
              </span>
              <button
                type="button"
                onClick={onOpenModelRouter}
                className="flex items-center gap-1 text-[11px] font-medium text-[#E5A00D] hover:text-[#F2B632] cursor-pointer whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3 h-3" />
                Optimize
              </button>
            </div>
            <p className="text-[10px] font-mono text-[#949DA9] truncate">
              {primaryModel.provider}: {primaryModel.model}
            </p>
            <p className="text-[10px] font-mono text-[#68707D]">
              Est: {estimate.label}
              {routerSettings.enableCache ? ' · cached' : ''}
            </p>
          </div>

          {storyboardNotice && (
            <p className="text-xs text-[#22C55E] bg-[#22C55E]/10 border border-[#22C55E]/25 rounded-md px-2.5 py-2 leading-snug">
              {storyboardNotice}
            </p>
          )}

          {storyboardError && (
            <p className="text-xs text-[#F59E0B] bg-[#F59E0B]/10 border border-[#F59E0B]/25 rounded-md px-2.5 py-2 leading-snug">
              {storyboardError}
            </p>
          )}
        </div>

        <div className="pt-2 border-t border-[#262B34] flex items-center gap-2">
          <button
            type="button"
            onClick={onExportJson}
            className="flex-1 py-1.5 px-2.5 flex items-center justify-center gap-1.5 text-[11px] font-medium text-[#949DA9] hover:text-[#ECEFF4] bg-[#0E1013] border border-[#262B34] rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex-1 py-1.5 px-2.5 flex items-center justify-center gap-1.5 text-[11px] font-medium text-[#949DA9] hover:text-[#ECEFF4] bg-[#0E1013] border border-[#262B34] rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5 shrink-0" />
            Import JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImportJson(f);
              e.target.value = '';
            }}
          />
        </div>
      </div>
    </aside>
  );
}
