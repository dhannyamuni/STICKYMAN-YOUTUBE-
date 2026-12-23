import { useEffect, useState } from 'react';
import { Download, FlipHorizontal, ImageDown, Pause, Play, Volume2 } from 'lucide-react';
import {
  VILLAGE_RIGS,
  VillageCharacter,
  exportRigTransparentPng,
  serializeRigSvg,
  type MouthShape,
  type RigActionMode,
  type VillageRigDef,
} from '../characters/index.ts';
import { VILLAGE_SETTINGS } from '../shared/village.ts';

const POSE_OPTIONS: Array<{ id: RigActionMode; label: string }> = [
  { id: 'idle', label: 'Idle' },
  { id: 'walk', label: 'Walk' },
  { id: 'run', label: 'Run' },
  { id: 'talk', label: 'Talk' },
  { id: 'wave', label: 'Wave' },
  { id: 'happy', label: 'Happy' },
  { id: 'celebrate', label: 'Celebrate' },
  { id: 'dance', label: 'Dance' },
  { id: 'kuthu_dance', label: 'Kuthu Dance' },
  { id: 'laugh', label: 'Laugh' },
  { id: 'facepalm', label: 'Facepalm' },
  { id: 'shrug', label: 'Shrug' },
  { id: 'applause', label: 'Applause' },
  { id: 'fight_stance', label: 'Fight Stance' },
  { id: 'punch', label: 'Punch' },
  { id: 'kick', label: 'Kick' },
  { id: 'slap', label: 'Slap' },
  { id: 'dodge', label: 'Dodge' },
  { id: 'hit_recoil', label: 'Hit Recoil' },
  { id: 'fall_down', label: 'Fall Down' },
  { id: 'knockout', label: 'Knockout' },
  { id: 'jump', label: 'Jump' },
  { id: 'sneak', label: 'Sneak' },
  { id: 'sleep', label: 'Sleep' },
  { id: 'bow', label: 'Bow' },
  { id: 'cry', label: 'Cry' },
  { id: 'call_phone', label: 'Call Phone' },
  { id: 'sip_tea', label: 'Sip Tea' },
  { id: 'type_work', label: 'Type Work' },
  { id: 'action', label: 'Action' },
];

export function CharactersGalleryView() {
  const [timeSec, setTimeSec] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [pose, setPose] = useState<RigActionMode>('action');
  const [isTalking, setIsTalking] = useState(false);
  const [mouthState, setMouthState] = useState<MouthShape | 'auto'>('auto');
  const [flipX, setFlipX] = useState(false);
  const [showBaseline, setShowBaseline] = useState(true);
  const [bgSettingId, setBgSettingId] = useState<string>('fountain_square');
  const [exportNotice, setExportNotice] = useState<string | null>(null);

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

  const bgSetting = VILLAGE_SETTINGS.find((s) => s.id === bgSettingId);

  const handleDownloadSvg = (rig: VillageRigDef) => {
    const svg = serializeRigSvg(rig, {
      timeSec,
      mode: pose,
      isSpeaking: isTalking,
      mouth: mouthState === 'auto' ? undefined : mouthState,
      flipX,
      showShadow: true,
      showBaselineGuide: false,
    });
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${rig.id}-${pose}.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setExportNotice(`Downloaded ${rig.id}-${pose}.svg`);
  };

  const handleExportPng = async (rig: VillageRigDef) => {
    try {
      const blob = await exportRigTransparentPng(
        rig,
        {
          timeSec,
          mode: pose,
          isSpeaking: isTalking,
          mouth: mouthState === 'auto' ? undefined : mouthState,
          flipX,
          showShadow: true,
          showBaselineGuide: false,
        },
        3,
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${rig.id}-${pose}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExportNotice(`Exported transparent PNG: ${rig.id}-${pose}.png`);
    } catch (err) {
      setExportNotice(err instanceof Error ? err.message : 'PNG export failed.');
    }
  };

  return (
    <div className="max-w-7xl mx-auto p-6 space-y-6">
      {/* Header & Deterministic Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#ECEFF4]">Village Cast · Rigged SVG Gallery</h1>
          <p className="text-xs text-[#949DA9] mt-1">
            10 articulated pure-code SVG characters driven strictly by deterministic time math (<code className="font-mono text-[#ECEFF4]">time</code> in seconds) for zero-drift 30fps FFmpeg MP4 export.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-[#262B34] bg-[#14171C] p-0.5">
            {POSE_OPTIONS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPose(p.id)}
                className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                  pose === p.id ? 'bg-[#E5A00D] text-[#0E1013]' : 'text-[#949DA9] hover:text-[#ECEFF4]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setIsTalking((t) => !t)}
            className={`px-2.5 py-1.5 rounded-md border text-xs font-medium cursor-pointer ${
              isTalking
                ? 'bg-[#E5A00D]/20 border-[#E5A00D]/60 text-[#E5A00D]'
                : 'bg-[#14171C] border-[#262B34] text-[#949DA9] hover:text-[#ECEFF4]'
            }`}
          >
            Talking Lip-Sync
          </button>

          <button
            type="button"
            onClick={() => setFlipX((f) => !f)}
            className={`px-2.5 py-1.5 rounded-md border text-xs font-medium flex items-center gap-1 cursor-pointer ${
              flipX
                ? 'bg-[#E5A00D]/20 border-[#E5A00D]/60 text-[#E5A00D]'
                : 'bg-[#14171C] border-[#262B34] text-[#949DA9] hover:text-[#ECEFF4]'
            }`}
          >
            <FlipHorizontal className="w-3.5 h-3.5" />
            Flip
          </button>

          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="px-2.5 py-1.5 rounded-md border border-[#262B34] bg-[#14171C] text-[#ECEFF4] text-xs font-medium flex items-center gap-1 cursor-pointer"
          >
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {playing ? 'Pause' : 'Play'}
          </button>
        </div>
      </div>

      {/* Sub-toolbar: Backdrop, Mouth State & Baseline Guide */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-md bg-[#14171C] border border-[#262B34] text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-[#949DA9]">
            <span>Backdrop:</span>
            <select
              value={bgSettingId}
              onChange={(e) => setBgSettingId(e.target.value)}
              className="px-2 py-1 rounded bg-[#0E1013] border border-[#262B34] text-[#ECEFF4]"
            >
              <option value="sky">Clean Studio Sky</option>
              {VILLAGE_SETTINGS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>

          <div className="flex items-center gap-1.5">
            <span className="text-[#949DA9]">Mouth:</span>
            {(['auto', 'closed', 'smile', 'talk_o', 'talk_wide'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMouthState(m)}
                className={`px-2 py-0.5 rounded font-mono text-[11px] border cursor-pointer ${
                  mouthState === m
                    ? 'bg-[#E5A00D]/20 border-[#E5A00D]/60 text-[#E5A00D]'
                    : 'bg-[#0E1013] border-[#262B34] text-[#949DA9]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-4">
          <label className="flex items-center gap-1.5 text-[#949DA9] cursor-pointer">
            <input
              type="checkbox"
              checked={showBaseline}
              onChange={(e) => setShowBaseline(e.target.checked)}
              className="accent-[#E5A00D]"
            />
            Baseline y=320
          </label>
          <span className="font-mono text-[#68707D] tabular-nums">t={timeSec.toFixed(2)}s</span>
        </div>
      </div>

      {exportNotice && (
        <p className="text-xs text-[#22C55E] bg-[#22C55E]/10 border border-[#22C55E]/25 rounded-md px-3 py-2">
          {exportNotice}
        </p>
      )}

      {/* Full 10-Character Street Lineup Stage */}
      <div className="relative rounded-md overflow-hidden border border-[#262B34] bg-gradient-to-b from-[#9ECAE1] via-[#DFECED] to-[#E8DBC1] min-h-[250px] flex flex-col justify-end">
        {bgSetting?.backgroundUrl && (
          <img
            src={bgSetting.backgroundUrl}
            alt={bgSetting.label}
            className="absolute inset-0 w-full h-full object-cover object-center opacity-90"
          />
        )}
        <div className="relative z-10 flex items-end justify-between px-3 pt-10 pb-2 gap-1 overflow-x-auto studio-scroll">
          {VILLAGE_RIGS.map((rig) => {
            const widthClass = rig.viewBoxWidth === 400 ? 'w-[148px]' : 'w-[104px]';
            return (
              <div key={rig.id} className={`${widthClass} shrink-0 flex flex-col items-center`}>
                <VillageCharacter
                  id={rig.id}
                  instanceId={`gallery_lineup_${rig.id}`}
                  pose={pose}
                  isTalking={isTalking}
                  mouthState={mouthState === 'auto' ? undefined : mouthState}
                  flipX={flipX}
                  time={timeSec}
                  showShadow
                  showBaselineGuide={showBaseline}
                  className="w-full h-[180px] drop-shadow-sm"
                />
                <span className="mt-0.5 text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-[#0E1013]/75 text-[#FFF9EC] whitespace-nowrap">
                  {rig.number}. {rig.name.replace(/^The\s+/, '')}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Individual Character Cards with Download SVG & Export Transparent PNG */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {VILLAGE_RIGS.map((rig) => (
          <div
            key={rig.id}
            className="rounded-md border border-[#262B34] bg-[#14171C] overflow-hidden flex flex-col"
          >
            <div className="relative h-[190px] bg-gradient-to-b from-[#BFDDE8] via-[#EFE7D5] to-[#DDD0B6] flex items-center justify-center p-1">
              <VillageCharacter
                id={rig.id}
                instanceId={`gallery_card_${rig.id}`}
                pose={pose}
                isTalking={isTalking}
                mouthState={mouthState === 'auto' ? undefined : mouthState}
                flipX={flipX}
                time={timeSec}
                showShadow
                showBaselineGuide={showBaseline}
                className="w-full h-full"
              />
              <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded text-[9px] font-mono bg-[#0E1013]/75 text-[#ECEFF4]">
                {rig.viewBoxWidth === 400 ? '400×340' : '280×340'}
              </span>
            </div>
            <div className="p-3 space-y-2 flex-1 flex flex-col justify-between">
              <div>
                <h2 className="text-xs font-bold text-[#ECEFF4]">
                  {rig.number}. {rig.name}
                </h2>
                <p className="text-[11px] text-[#949DA9] mt-0.5">{rig.actionLabel}</p>
                <p className="text-[10px] font-mono text-[#E5A00D] flex items-center gap-1 mt-1 truncate">
                  <Volume2 className="w-3 h-3 shrink-0" />
                  {rig.defaultVoice}
                </p>
              </div>
              <div className="flex gap-1.5 pt-2 border-t border-[#262B34]">
                <button
                  type="button"
                  onClick={() => handleDownloadSvg(rig)}
                  className="flex-1 px-2 py-1 rounded bg-[#0E1013] hover:bg-[#1C2027] border border-[#262B34] text-[#ECEFF4] text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  SVG
                </button>
                <button
                  type="button"
                  onClick={() => handleExportPng(rig)}
                  className="flex-1 px-2 py-1 rounded bg-[#E5A00D]/15 hover:bg-[#E5A00D]/25 border border-[#E5A00D]/40 text-[#E5A00D] text-[10px] font-medium flex items-center justify-center gap-1 cursor-pointer"
                >
                  <ImageDown className="w-3 h-3" />
                  PNG
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
