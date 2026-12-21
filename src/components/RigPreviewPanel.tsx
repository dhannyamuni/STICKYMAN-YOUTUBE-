import { useEffect, useState } from 'react';
import { Download, FlipHorizontal, ImageDown, Pause, Play, Volume2 } from 'lucide-react';
import {
  RigCharacter,
  VILLAGE_RIGS,
  exportRigTransparentPng,
  serializeRigSvg,
  type MouthShape,
  type RigActionMode,
} from '../characters/index.ts';

interface RigPreviewPanelProps {
  selectedRigId: string;
  onSelectRig: (id: string) => void;
}

export function RigPreviewPanel({ selectedRigId, onSelectRig }: RigPreviewPanelProps) {
  const [timeSec, setTimeSec] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [mode, setMode] = useState<RigActionMode>('action');
  const [mouth, setMouth] = useState<MouthShape | 'auto'>('auto');
  const [isSpeaking, setIsSpeaking] = useState(true);
  const [flipX, setFlipX] = useState(false);
  const [showBaseline, setShowBaseline] = useState(true);

  const activeRig = VILLAGE_RIGS.find((r) => r.id === selectedRigId) || VILLAGE_RIGS[0];

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setTimeSec((t) => t + dt);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const handleDownloadSvg = () => {
    const svgXml = serializeRigSvg(activeRig, {
      timeSec,
      mode,
      mouth: mouth === 'auto' ? undefined : mouth,
      isSpeaking,
      flipX,
      showShadow: true,
      showBaselineGuide: false,
    });
    const blob = new Blob([svgXml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeRig.id}-rig.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportPng = async () => {
    const blob = await exportRigTransparentPng(
      activeRig,
      {
        timeSec,
        mode,
        mouth: mouth === 'auto' ? undefined : mouth,
        isSpeaking,
        flipX,
        showShadow: true,
        showBaselineGuide: false,
      },
      3,
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeRig.id}-${mode}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-3 rounded-md border border-[#262B34] bg-[#0E1013] p-3">
      {/* Warm sunlit street lineup displaying all 10 rigged characters locked to baseline y=320 */}
      <div className="rounded-md overflow-hidden border border-[#262B34] bg-gradient-to-b from-[#9ECAE1] via-[#DFECED] to-[#E8DBC1]">
        <div className="flex items-end justify-between px-1 pt-2 pb-1 gap-0.5 overflow-x-auto studio-scroll">
          {VILLAGE_RIGS.map((rig) => {
            const isSelected = rig.id === activeRig.id;
            const widthClass = rig.viewBoxWidth === 400 ? 'w-[86px]' : 'w-[62px]';
            return (
              <button
                key={rig.id}
                type="button"
                onClick={() => onSelectRig(rig.id)}
                title={`${rig.number}. ${rig.name} — ${rig.actionLabel}`}
                className={`${widthClass} shrink-0 flex flex-col items-center rounded transition-colors cursor-pointer ${
                  isSelected ? 'bg-[#E5A00D]/25 ring-1 ring-[#E5A00D]' : 'hover:bg-black/10'
                }`}
              >
                <RigCharacter
                  rig={rig}
                  instanceId={`lineup_${rig.id}`}
                  timeSec={timeSec}
                  mode="action"
                  isSpeaking={isSelected && isSpeaking}
                  showShadow
                  showBaselineGuide={false}
                  className="w-full h-[78px] block"
                />
                <span className="text-[9px] font-mono font-semibold text-[#1c1c1c] leading-none pb-1">
                  {rig.number}
                </span>
              </button>
            );
          })}
        </div>
        <div className="h-[3px] bg-[#b59e7a]" />
      </div>

      {/* Solo Interactive Rig Stage */}
      <div className="grid grid-cols-1 sm:grid-cols-[240px_1fr] gap-3 items-center">
        <div className="relative h-[220px] rounded-md border border-[#262B34] bg-gradient-to-b from-[#BFDDE8] via-[#EFE7D5] to-[#DDD0B6] flex items-center justify-center overflow-hidden">
          <RigCharacter
            rig={activeRig}
            instanceId={`solo_${activeRig.id}`}
            timeSec={timeSec}
            mode={mode}
            mouth={mouth === 'auto' ? undefined : mouth}
            isSpeaking={isSpeaking}
            flipX={flipX}
            showShadow
            showBaselineGuide={showBaseline}
            className="w-full h-full p-1"
          />
          <span className="absolute top-2 left-2 text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#14171C]/80 text-[#ECEFF4]">
            {activeRig.viewBoxWidth === 400 ? '400×340' : '280×340'} · y=320
          </span>
        </div>

        <div className="space-y-2.5 text-xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#ECEFF4]">
                {activeRig.number}. {activeRig.name}
              </h3>
              <p className="text-[11px] text-[#949DA9]">
                {activeRig.role} · {activeRig.actionLabel}
              </p>
              <p className="text-[11px] text-[#E5A00D] font-mono flex items-center gap-1 mt-0.5">
                <Volume2 className="w-3 h-3" />
                {activeRig.defaultVoice} ({activeRig.defaultVoiceLabel})
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleDownloadSvg}
                className="px-2 py-1 rounded bg-[#1C2027] hover:bg-[#262B34] border border-[#262B34] text-[#ECEFF4] text-[11px] font-medium flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3 h-3" />
                .svg
              </button>
              <button
                type="button"
                onClick={handleExportPng}
                className="px-2 py-1 rounded bg-[#E5A00D]/15 hover:bg-[#E5A00D]/25 border border-[#E5A00D]/40 text-[#E5A00D] text-[11px] font-medium flex items-center gap-1 cursor-pointer"
              >
                <ImageDown className="w-3 h-3" />
                .png
              </button>
            </div>
          </div>

          {/* Motion mode */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(['idle', 'walk', 'talk', 'wave', 'happy', 'action'] as RigActionMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`px-2 py-1 rounded text-[11px] font-medium capitalize cursor-pointer border ${
                  mode === m
                    ? 'bg-[#E5A00D] text-[#0E1013] border-[#E5A00D]'
                    : 'bg-[#14171C] text-[#949DA9] border-[#262B34] hover:text-[#ECEFF4]'
                }`}
              >
                {m}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              className="px-2 py-1 rounded bg-[#14171C] border border-[#262B34] text-[#ECEFF4] text-[11px] flex items-center gap-1 cursor-pointer"
            >
              {playing ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              {playing ? 'Pause' : 'Play'}
            </button>
            <button
              type="button"
              onClick={() => setFlipX((f) => !f)}
              className={`px-2 py-1 rounded border text-[11px] flex items-center gap-1 cursor-pointer ${
                flipX
                  ? 'bg-[#E5A00D]/20 text-[#E5A00D] border-[#E5A00D]/60'
                  : 'bg-[#14171C] text-[#949DA9] border-[#262B34]'
              }`}
            >
              <FlipHorizontal className="w-3 h-3" />
              Flip
            </button>
          </div>

          {/* Mouth shapes & baseline toggle */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] text-[#949DA9] font-mono mr-0.5">Mouth:</span>
            {(['auto', 'closed', 'smile', 'talk_o', 'talk_wide'] as const).map((ms) => (
              <button
                key={ms}
                type="button"
                onClick={() => setMouth(ms)}
                className={`px-2 py-0.5 rounded font-mono text-[10px] cursor-pointer border ${
                  mouth === ms
                    ? 'bg-[#E5A00D]/20 text-[#E5A00D] border-[#E5A00D]/60'
                    : 'bg-[#14171C] text-[#949DA9] border-[#262B34]'
                }`}
              >
                {ms}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 text-[11px] text-[#949DA9]">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={isSpeaking}
                onChange={(e) => setIsSpeaking(e.target.checked)}
                className="accent-[#E5A00D]"
              />
              Speaking Lip-Sync
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showBaseline}
                onChange={(e) => setShowBaseline(e.target.checked)}
                className="accent-[#E5A00D]"
              />
              Baseline Guide (y=320)
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
