import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Clapperboard,
  Download,
  LayoutTemplate,
  MoreHorizontal,
  Scissors,
  Sparkles,
  Upload,
  Users,
  Wand2,
} from 'lucide-react';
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
  isGenerating: boolean;
  storyboardError: string | null;
  onUpdateProject: (patch: Partial<Project>) => void;
  onOpenCharacters: () => void;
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
  isGenerating,
  storyboardError,
  onUpdateProject,
  onOpenCharacters,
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
  const templatesRef = useRef<HTMLDivElement>(null);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [moreActionsOpen, setMoreActionsOpen] = useState(false);

  const activeTemplate = NICHE_TEMPLATES.find((tpl) => tpl.title === project.title) || null;

  useEffect(() => {
    if (!templatesOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (templatesRef.current && !templatesRef.current.contains(event.target as Node)) {
        setTemplatesOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setTemplatesOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [templatesOpen]);

  return (
    <aside className="w-full lg:w-[292px] xl:w-[308px] shrink-0 bg-[#14171C] border-b lg:border-b-0 lg:border-r border-[#262B34] flex flex-col min-h-0">
      <div className="p-4 studio-scroll overflow-y-auto flex-1 space-y-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#ECEFF4]">Project &amp; Script</h2>
            <p className="text-xs text-[#949DA9] mt-0.5">
              {project.scenes.length} scenes · {project.aspectRatio} · {project.targetDurationSec}s target
            </p>
          </div>

          <div className="relative shrink-0" ref={templatesRef}>
            <button
              type="button"
              onClick={() => setTemplatesOpen((prev) => !prev)}
              aria-expanded={templatesOpen}
              aria-haspopup="menu"
              title="Load a starter template"
              className="px-2.5 py-1.5 flex items-center gap-1.5 text-[11px] font-medium text-[#ECEFF4] bg-[#0E1013] hover:bg-[#1C2027] border border-[#262B34] hover:border-[#E5A00D]/60 rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              <LayoutTemplate className="w-3.5 h-3.5 text-[#E5A00D]" />
              Templates
              <ChevronDown
                className={`w-3 h-3 text-[#949DA9] transition-transform ${templatesOpen ? 'rotate-180' : ''}`}
              />
            </button>

            {templatesOpen && (
              <div
                role="menu"
                aria-label="Starter Templates"
                className="absolute right-0 mt-1.5 w-60 z-30 bg-[#14171C] border border-[#262B34] rounded-md shadow-2xl p-1.5 space-y-1"
              >
                {NICHE_TEMPLATES.map((tpl) => {
                  const active = activeTemplate?.id === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onLoadTemplate(tpl);
                        setTemplatesOpen(false);
                      }}
                      className={`w-full px-2.5 py-1.5 text-left rounded transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#1C2027] border border-[#E5A00D]/60 text-[#ECEFF4]'
                          : 'border border-transparent hover:bg-[#1C2027] text-[#949DA9] hover:text-[#ECEFF4]'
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
            )}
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
            <span className="block text-xs font-medium text-[#949DA9]">Target Duration</span>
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

        {/* Story Cast Strip (shown only in Anime Video / Village Rig mode) */}
        {renderMode === 'ai-video' && (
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
        )}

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
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[#949DA9]">Visual Style</span>
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#0E1013] border border-[#262B34] rounded-md">
              {VISUAL_STYLES.map((st) => {
                const active = project.style === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    title={st.description}
                    onClick={() => onUpdateProject({ style: st.id as VisualStyle })}
                    className={`py-1.5 px-1.5 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap truncate ${
                      active
                        ? 'bg-[#262B34] text-[#ECEFF4] ring-1 ring-[#E5A00D]/50'
                        : 'text-[#949DA9] hover:text-[#ECEFF4]'
                    }`}
                  >
                    {st.label}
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

          {storyboardError && (
            <p className="text-xs text-[#F59E0B] bg-[#F59E0B]/10 border border-[#F59E0B]/25 rounded-md px-2.5 py-2 leading-snug">
              {storyboardError}
            </p>
          )}
        </div>

        <div className="pt-2 border-t border-[#262B34] space-y-2">
          <button
            type="button"
            onClick={() => setMoreActionsOpen((prev) => !prev)}
            aria-expanded={moreActionsOpen}
            className="w-full flex items-center justify-between py-1 text-xs font-medium text-[#949DA9] hover:text-[#ECEFF4] transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <MoreHorizontal className="w-3.5 h-3.5" />
              More Actions
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${moreActionsOpen ? 'rotate-180' : ''}`}
            />
          </button>

          {moreActionsOpen && (
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={onSplitManually}
                className="w-full py-1.5 px-2.5 flex items-center justify-center gap-1.5 text-[11px] font-medium bg-[#0E1013] hover:bg-[#1C2027] border border-[#262B34] text-[#ECEFF4] rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                <Scissors className="w-3.5 h-3.5 shrink-0 text-[#949DA9]" />
                Split Script Manually
              </button>
              <div className="flex items-center gap-2">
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
              </div>
            </div>
          )}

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
