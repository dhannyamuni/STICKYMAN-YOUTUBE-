export type StudioTab = 'studio' | 'roundtable' | 'characters' | 'renders' | 'setup';

interface TopBarProps {
  activeTab: StudioTab;
  castCount: number;
  showVillageCast?: boolean;
  activeModelLabel: string;
  onTabChange: (tab: StudioTab) => void;
  onOpenCharacters: () => void;
  onOpenModelRouter: () => void;
  onPrimaryRender: () => void;
  isRendering: boolean;
}

export function TopBar({
  activeTab,
  castCount,
  showVillageCast = true,
  activeModelLabel,
  onTabChange,
  onOpenCharacters,
  onOpenModelRouter,
  onPrimaryRender,
  isRendering,
}: TopBarProps) {
  const navItems: Array<{ id: StudioTab; label: string }> = [
    { id: 'studio', label: 'Studio' },
    { id: 'roundtable', label: 'Roundtable' },
    { id: 'characters', label: 'Characters' },
    { id: 'renders', label: 'Renders' },
    { id: 'setup', label: 'Setup' },
  ];

  return (
    <header className="h-14 px-6 bg-[#14171C] border-b border-[#262B34] flex items-center justify-between gap-6 shrink-0">
      <button
        type="button"
        onClick={() => onTabChange('studio')}
        className="font-display text-base font-bold tracking-tight text-[#ECEFF4] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A00D] rounded"
      >
        Stickman Director
      </button>

      <nav className="flex items-center gap-6" aria-label="Primary navigation">
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onTabChange(item.id)}
              className={`text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1 border-b-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A00D] rounded-sm ${
                active
                  ? 'text-[#ECEFF4] border-[#E5A00D]'
                  : 'text-[#949DA9] border-transparent hover:text-[#ECEFF4]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenModelRouter}
          title="Configure Ollama & Gemini AI Model Router"
          className="px-3 py-1.5 text-xs font-mono text-[#ECEFF4] bg-[#0E1013] hover:bg-[#1C2027] border border-[#262B34] hover:border-[#E5A00D]/60 rounded-md transition-colors whitespace-nowrap cursor-pointer max-w-[190px] truncate"
        >
          AI: {activeModelLabel}
        </button>
        {showVillageCast && (
          <button
            type="button"
            onClick={onOpenCharacters}
            className="px-3 py-1.5 text-xs font-medium text-[#ECEFF4] bg-[#0E1013] hover:bg-[#1C2027] border border-[#262B34] rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            Village Cast ({castCount})
          </button>
        )}
        <button
          type="button"
          onClick={onPrimaryRender}
          disabled={isRendering}
          className="px-4 py-2 text-xs font-semibold text-[#0E1013] bg-[#E5A00D] hover:bg-[#F2B632] disabled:opacity-50 disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A00D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#14171C]"
        >
          {isRendering ? 'Rendering...' : 'Render MP4'}
        </button>
      </div>
    </header>
  );
}
