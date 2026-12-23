import { useState } from 'react';
import { Download, Film, RefreshCw, Trash2 } from 'lucide-react';
import type { OutputRecord } from '../shared/types.ts';
import { downloadVerifiedMp4 } from '../utils/exportClient.ts';
import { showErrorToast } from './ErrorToast.tsx';

interface RendersViewProps {
  outputs: OutputRecord[];
  isLoading: boolean;
  onRefresh: () => void;
  onDelete: (filename: string) => void;
  onBackToStudio: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function RendersView({
  outputs,
  isLoading,
  onRefresh,
  onDelete,
  onBackToStudio,
}: RendersViewProps) {
  const [activeFilename, setActiveFilename] = useState<string | null>(
    outputs[0]?.filename || null,
  );
  const [downloadingName, setDownloadingName] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const selected = outputs.find((o) => o.filename === activeFilename) || outputs[0] || null;

  const handleDownloadMp4 = async (item: OutputRecord) => {
    setDownloadError(null);
    setDownloadingName(item.filename);
    try {
      await downloadVerifiedMp4(item.videoUrl, item.filename);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to verify and download MP4.';
      setDownloadError(msg);
      showErrorToast(msg);
    } finally {
      setDownloadingName(null);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto studio-scroll p-6 lg:p-8 max-w-[1280px] w-full mx-auto space-y-6">
      <div className="flex items-center justify-between gap-4 border-b border-[#262B34] pb-4">
        <div>
          <h1 className="text-xl font-bold text-[#ECEFF4] tracking-tight">Local Renders</h1>
          <p className="text-xs text-[#949DA9] mt-1 font-mono tabular-nums">
            /outputs · {outputs.length} video{outputs.length === 1 ? '' : 's'}
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="px-3 py-1.5 flex items-center gap-1.5 text-xs font-medium text-[#ECEFF4] bg-[#14171C] hover:bg-[#1C2027] border border-[#262B34] rounded-md cursor-pointer whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {outputs.length === 0 ? (
        <div className="bg-[#14171C] border border-[#262B34] rounded-md p-10 text-center space-y-3">
          <Film className="w-8 h-8 text-[#68707D] mx-auto" />
          <h2 className="text-base font-semibold text-[#ECEFF4]">No rendered videos yet</h2>
          <p className="text-sm text-[#949DA9] max-w-md mx-auto">
            Click <strong className="text-[#ECEFF4]">Render 20s Preview</strong> or{' '}
            <strong className="text-[#ECEFF4]">Render Full 1080p MP4</strong> in the Studio to save finished MP4, SRT, and VTT files to <code className="font-mono text-xs text-[#E5A00D]">/outputs</code>.
          </p>
          <button
            type="button"
            onClick={onBackToStudio}
            className="mt-2 px-4 py-2 text-xs font-semibold text-[#0E1013] bg-[#E5A00D] hover:bg-[#F2B632] rounded-md cursor-pointer"
          >
            Back to Studio
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Preview player */}
          <div className="lg:col-span-7 bg-[#14171C] border border-[#262B34] rounded-md overflow-hidden">
            {selected && (
              <>
                <div className="bg-[#08090B] flex items-center justify-center p-3">
                  <video
                    key={selected.videoUrl}
                    src={selected.videoUrl}
                    controls
                    className={`w-full rounded bg-black ${
                      selected.aspectRatio === '9:16' ? 'max-h-[480px] max-w-[270px]' : 'aspect-video'
                    }`}
                  />
                </div>
                <div className="p-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#262B34]">
                  <div>
                    <h2 className="text-sm font-semibold text-[#ECEFF4]">{selected.title}</h2>
                    <p className="text-xs text-[#949DA9] font-mono tabular-nums mt-0.5">
                      {selected.aspectRatio === '9:16' ? '1080×1920' : '1920×1080'} · {selected.fps} fps ·{' '}
                      {selected.durationSec}s · {formatBytes(selected.sizeBytes)} · {selected.style}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={downloadingName === selected.filename}
                      onClick={() => handleDownloadMp4(selected)}
                      className="px-3 py-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#0E1013] bg-[#E5A00D] hover:bg-[#F2B632] disabled:opacity-60 rounded-md whitespace-nowrap cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {downloadingName === selected.filename ? 'Verifying...' : 'MP4'}
                    </button>
                    {selected.srtUrl && (
                      <a
                        href={selected.srtUrl}
                        download
                        className="px-2.5 py-1.5 text-xs font-medium text-[#ECEFF4] bg-[#0E1013] hover:bg-[#1C2027] border border-[#262B34] rounded-md whitespace-nowrap"
                      >
                        SRT
                      </a>
                    )}
                    {selected.vttUrl && (
                      <a
                        href={selected.vttUrl}
                        download
                        className="px-2.5 py-1.5 text-xs font-medium text-[#ECEFF4] bg-[#0E1013] hover:bg-[#1C2027] border border-[#262B34] rounded-md whitespace-nowrap"
                      >
                        VTT
                      </a>
                    )}
                  </div>
                </div>
                {downloadError && (
                  <p className="px-4 pb-3 text-xs text-[#EF4444]">{downloadError}</p>
                )}
              </>
            )}
          </div>

          {/* Output list */}
          <div className="lg:col-span-5 bg-[#14171C] border border-[#262B34] rounded-md divide-y divide-[#262B34]">
            {outputs.map((item) => {
              const active = selected?.filename === item.filename;
              return (
                <div
                  key={item.filename}
                  className={`p-3.5 flex items-center justify-between gap-3 transition-colors ${
                    active ? 'bg-[#1C2027]' : 'hover:bg-[#1C2027]/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveFilename(item.filename)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <p className="text-sm font-medium text-[#ECEFF4] truncate">{item.title}</p>
                    <p className="text-[11px] text-[#949DA9] font-mono tabular-nums mt-0.5 truncate">
                      {item.mode === 'preview20' ? '20s preview' : '1080p full'} · {item.aspectRatio} ·{' '}
                      {formatBytes(item.sizeBytes)}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(item.filename)}
                    aria-label={`Delete ${item.filename}`}
                    className="p-2 text-[#949DA9] hover:text-[#EF4444] transition-colors cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
