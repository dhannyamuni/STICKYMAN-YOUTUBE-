import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Ruler, Volume2, VolumeX } from 'lucide-react';
import { VillageCharacter } from '../characters/index.ts';
import {
  ROUNDTABLE_BASELINE_Y,
  ROUNDTABLE_CAST,
  ROUNDTABLE_TIMELINE,
  sampleRoundtableAtTime,
  type RoundtableCastId,
} from '../data/roundtableScene.ts';

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export function RoundtableStageView() {
  const [timeSec, setTimeSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [speed, setSpeed] = useState<number>(1);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [showBaseline, setShowBaseline] = useState(true);
  const [bgFailed, setBgFailed] = useState(false);

  const lastSpokenBeatRef = useRef<string | null>(null);
  const { windows, totalDurationSec } = ROUNDTABLE_TIMELINE;

  const sample = useMemo(() => sampleRoundtableAtTime(timeSec), [timeSec]);
  const activeSpeakerSlot = useMemo(
    () => ROUNDTABLE_CAST.find((c) => c.id === sample.window.beat.speakerId) || ROUNDTABLE_CAST[0],
    [sample.window.beat.speakerId],
  );

  // Stop speech cleanly on unmount or pause
  const cancelSpeech = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  useEffect(() => {
    return () => cancelSpeech();
  }, [cancelSpeech]);

  // Real-time deterministic animation clock
  useEffect(() => {
    if (!isPlaying) {
      cancelSpeech();
      lastSpokenBeatRef.current = null;
      return;
    }

    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000) * speed;
      lastTs = now;
      setTimeSec((prev) => {
        const next = prev + dt;
        return next >= totalDurationSec ? next % totalDurationSec : next;
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, speed, totalDurationSec, cancelSpeech]);

  // Optional distinct Web Speech API voice per character when Voice Audio is toggled on
  useEffect(() => {
    if (!isPlaying || !voiceEnabled || sample.inPauseBefore || sample.inLaughTail) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const beatId = sample.window.beat.id;
    if (lastSpokenBeatRef.current === beatId) return;
    lastSpokenBeatRef.current = beatId;

    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(sample.window.beat.line);
    utter.pitch = activeSpeakerSlot.voicePitch;
    utter.rate = Math.min(1.45, activeSpeakerSlot.voiceRate * speed);
    window.speechSynthesis.speak(utter);
  }, [isPlaying, voiceEnabled, sample.inPauseBefore, sample.inLaughTail, sample.window.beat, activeSpeakerSlot, speed]);

  const jumpToCast = (castId: RoundtableCastId) => {
    const match = windows.find((w) => w.beat.speakerId === castId);
    if (!match) return;
    cancelSpeech();
    lastSpokenBeatRef.current = null;
    setTimeSec(match.startSec);
    setIsPlaying(true);
  };

  const handleRestart = () => {
    cancelSpeech();
    lastSpokenBeatRef.current = null;
    setTimeSec(0);
    setIsPlaying(true);
  };

  const progressPct = Math.max(0, Math.min(100, (timeSec / Math.max(0.1, totalDurationSec)) * 100));

  return (
    <div className="flex-1 overflow-y-auto bg-[#0E1013] px-4 py-5 lg:px-8">
      <div className="max-w-6xl mx-auto space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-bold text-[#ECEFF4] tracking-tight">
              Fountain Square · Comedy Roundtable
            </h1>
            <p className="text-xs text-[#949DA9] mt-1">
              6 live rigged SVG characters reacting in real time with synced lip-sync, comedic timing beats, and locked feet at baseline <code className="font-mono text-[#ECEFF4]">y={ROUNDTABLE_BASELINE_Y}</code>.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-[#949DA9]">
            <span className="font-mono tabular-nums text-[#ECEFF4]">{formatClock(timeSec)}</span>
            <span>/</span>
            <span className="font-mono tabular-nums">{formatClock(totalDurationSec)}</span>
            <span>·</span>
            <span>Beat {sample.window.index + 1}/{windows.length}</span>
          </div>
        </div>

        {/* 16:9 Live Fountain Square Stage */}
        <div className="relative w-full aspect-video rounded-xl overflow-hidden border border-[#262B34] bg-[#D7E8F4] shadow-2xl select-none">
          {/* Clean character-free 1920x1080 painted Fountain Square background */}
          {!bgFailed ? (
            <img
              src="/api/assets/backgrounds/fountain_square.png"
              alt="Fountain Square coastal village background"
              referrerPolicy="no-referrer"
              onError={() => setBgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-b from-[#9ECAE8] via-[#D9ECF7] to-[#C8B99B]" />
          )}

          {/* Subtle top warm sunlight vignette for visual depth */}
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse at 50% 0%, rgba(255,250,235,0.16) 0%, rgba(15,23,42,0) 58%), linear-gradient(to top, rgba(15,23,42,0.18) 0%, rgba(15,23,42,0) 24%)',
            }}
          />

          {/* Top Dark Pill Scene Headline (safe top margin, zero clipping) */}
          <div className="absolute top-[3.5%] inset-x-0 flex justify-center pointer-events-none px-4 z-20">
            <div className="px-5 py-2 rounded-full bg-slate-900/72 border border-white/15 backdrop-blur-sm shadow-lg">
              <span className="text-xs sm:text-sm md:text-base font-bold text-white tracking-tight">
                Fountain Square · The Great Sourdough Disaster
              </span>
            </div>
          </div>

          {/* Locked Ground Baseline Guide (y = 328) */}
          {showBaseline && (
            <div
              className="absolute inset-x-[4%] border-b border-dashed border-amber-300/75 pointer-events-none z-10 flex justify-end"
              style={{ bottom: '15.2%' }}
            >
              <span className="text-[10px] font-mono text-amber-100 bg-slate-900/70 px-1.5 py-0.5 rounded -translate-y-full mb-0.5">
                baseline y={ROUNDTABLE_BASELINE_Y}
              </span>
            </div>
          )}

          {/* Subtle Active Speaker Ground Ring */}
          <div
            className="absolute -translate-x-1/2 pointer-events-none transition-all duration-200 z-10"
            style={{
              left: `${activeSpeakerSlot.leftPct}%`,
              bottom: '13.5%',
              width: activeSpeakerSlot.id === 'messenger' ? '16%' : '11.5%',
              height: '4.5%',
              borderRadius: '9999px',
              background: `radial-gradient(ellipse at center, ${activeSpeakerSlot.accentColor}45 0%, ${activeSpeakerSlot.accentColor}00 72%)`,
              opacity: sample.inLaughTail ? 0.2 : 0.95,
            }}
          />

          {/* All 6 Articulated Rigged SVG Characters on the Exact Same Street Baseline */}
          <div className="absolute inset-0 z-10 pointer-events-none">
            {ROUNDTABLE_CAST.map((slot) => {
              const charState = sample.characters[slot.id];
              const stageHeightPct = 42.5;
              // Each rig's feet sit at y=320 inside a 340px viewBox (20px = 5.88% below feet).
              // Anchoring bottom at 12.7% puts every single foot dead-on the shared baseline y=328 line.
              return (
                <div
                  key={slot.id}
                  onClick={() => jumpToCast(slot.id)}
                  title={`${slot.number}. ${slot.name} — click to jump to their line`}
                  className="absolute -translate-x-1/2 pointer-events-auto cursor-pointer flex items-end justify-center"
                  style={{
                    left: `${slot.leftPct}%`,
                    bottom: '12.7%',
                    height: `${stageHeightPct}%`,
                    aspectRatio: String(slot.aspectRatio),
                    transform: `translateX(-50%) translateY(${charState.extraBounceY.toFixed(1)}px)`,
                  }}
                >
                  <VillageCharacter
                    id={slot.id}
                    instanceId={`rt_${slot.id}`}
                    pose={charState.mode}
                    expression={charState.expression}
                    isTalking={charState.isSpeaking}
                    mouthState={charState.mouth}
                    flipX={slot.flipX}
                    time={timeSec + (slot.leftPct * 0.017)}
                    showShadow={true}
                    showBaselineGuide={false}
                    className="w-full h-full overflow-visible"
                  />
                </div>
              );
            })}
          </div>

          {/* Subtle Speaker & Reaction Badges (small floating pills only when group laughs) */}
          {sample.inLaughTail && sample.window.beat.groupLaughAfter && (
            <div className="absolute top-[15%] inset-x-0 flex justify-center pointer-events-none z-20">
              <div className="px-3.5 py-1 rounded-full bg-amber-400/90 text-slate-950 text-xs font-bold shadow-md">
                Hahaha! Everyone cracks up!
              </div>
            </div>
          )}

          {/* Bottom Dark Pill Synced Dialogue Caption Bar (safe bottom margin) */}
          <div className="absolute bottom-[2.6%] inset-x-0 flex justify-center px-4 z-20 pointer-events-none">
            <div
              className="max-w-[92%] px-5 py-2.5 rounded-2xl border border-white/15 shadow-xl text-center backdrop-blur-sm"
              style={{ backgroundColor: 'rgba(15, 23, 42, 0.78)' }}
            >
              <div className="flex items-center justify-center gap-2 mb-1">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: activeSpeakerSlot.accentColor }}
                />
                <span
                  className="text-[11px] font-bold uppercase tracking-wider"
                  style={{ color: activeSpeakerSlot.accentColor }}
                >
                  {activeSpeakerSlot.number}. {activeSpeakerSlot.name}
                </span>
                {sample.window.beat.stageCue && (
                  <span className="text-[10px] font-mono text-slate-300/80">
                    ({sample.inPauseBefore ? 'beat...' : sample.window.beat.stageCue})
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm md:text-base font-semibold leading-snug text-white">
                {sample.words.map((word, idx) => {
                  const active = idx === sample.activeWordIndex && !sample.inPauseBefore;
                  const spoken = idx < sample.activeWordIndex || sample.inLaughTail;
                  return (
                    <span
                      key={`${sample.window.beat.id}-${idx}`}
                      className={`inline-block mx-0.5 rounded px-0.5 transition-colors ${
                        active
                          ? 'bg-amber-400 text-slate-950 font-bold'
                          : spoken
                            ? 'text-white'
                            : 'text-slate-200/85'
                      }`}
                    >
                      {word}
                    </span>
                  );
                })}
              </p>
            </div>
          </div>
        </div>

        {/* Transport Controls + Scrubber */}
        <div className="bg-[#14171C] border border-[#262B34] rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                className="px-4 py-1.5 rounded-md bg-[#E5A00D] hover:bg-[#F2B632] text-[#0E1013] text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {isPlaying ? 'Pause' : 'Play'}
              </button>
              <button
                type="button"
                onClick={handleRestart}
                className="px-3 py-1.5 rounded-md bg-[#0E1013] hover:bg-[#1C2027] border border-[#262B34] text-[#ECEFF4] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restart
              </button>
              <div className="flex items-center rounded-md border border-[#262B34] bg-[#0E1013] p-0.5 ml-1">
                {[0.75, 1, 1.25].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSpeed(s)}
                    className={`px-2 py-1 text-[11px] font-mono rounded cursor-pointer ${
                      speed === s ? 'bg-[#E5A00D]/20 text-[#F2B632]' : 'text-[#949DA9] hover:text-[#ECEFF4]'
                    }`}
                  >
                    {s}x
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowBaseline((v) => !v)}
                className={`px-3 py-1.5 rounded-md border text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                  showBaseline
                    ? 'bg-[#E5A00D]/15 border-[#E5A00D]/50 text-[#F2B632]'
                    : 'bg-[#0E1013] border-[#262B34] text-[#949DA9] hover:text-[#ECEFF4]'
                }`}
              >
                <Ruler className="w-3.5 h-3.5" />
                Baseline y={ROUNDTABLE_BASELINE_Y}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (voiceEnabled) cancelSpeech();
                  lastSpokenBeatRef.current = null;
                  setVoiceEnabled((v) => !v);
                }}
                className={`px-3 py-1.5 rounded-md border text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                  voiceEnabled
                    ? 'bg-[#1C2027] border-[#38404D] text-[#ECEFF4]'
                    : 'bg-[#0E1013] border-[#262B34] text-[#949DA9] hover:text-[#ECEFF4]'
                }`}
              >
                {voiceEnabled ? <Volume2 className="w-3.5 h-3.5 text-emerald-400" /> : <VolumeX className="w-3.5 h-3.5" />}
                {voiceEnabled ? 'Voices On' : 'Voices Off'}
              </button>
            </div>
          </div>

          {/* Clickable Timeline Scrubber with Speaker Markers */}
          <div className="space-y-1.5">
            <input
              type="range"
              min={0}
              max={totalDurationSec}
              step={0.05}
              value={timeSec}
              onChange={(e) => {
                cancelSpeech();
                lastSpokenBeatRef.current = null;
                setTimeSec(Number(e.target.value));
              }}
              aria-label="Roundtable timeline scrubber"
              className="w-full accent-[#E5A00D] cursor-pointer"
            />
            <div className="relative h-2 rounded-full bg-[#0E1013] overflow-hidden flex">
              {windows.map((w) => {
                const slot = ROUNDTABLE_CAST.find((c) => c.id === w.beat.speakerId);
                const widthPct = ((w.endSec - w.startSec) / totalDurationSec) * 100;
                const active = w.index === sample.window.index;
                return (
                  <button
                    key={w.beat.id}
                    type="button"
                    title={`${slot?.name}: ${w.beat.line}`}
                    onClick={() => {
                      cancelSpeech();
                      lastSpokenBeatRef.current = null;
                      setTimeSec(w.startSec);
                    }}
                    className="h-full border-r border-[#0E1013] transition-opacity cursor-pointer"
                    style={{
                      width: `${widthPct}%`,
                      backgroundColor: slot?.accentColor || '#E5A00D',
                      opacity: active ? 1 : 0.35,
                    }}
                  />
                );
              })}
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-white pointer-events-none"
                style={{ left: `${progressPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Live Cast State Strip — Click Any Character to Jump to Their Line */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {ROUNDTABLE_CAST.map((slot) => {
            const st = sample.characters[slot.id];
            const isActive = sample.window.beat.speakerId === slot.id && !sample.inLaughTail;
            return (
              <button
                key={slot.id}
                type="button"
                onClick={() => jumpToCast(slot.id)}
                className={`text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#1C2027] border-[#E5A00D]/70'
                    : 'bg-[#14171C] border-[#262B34] hover:border-[#38404D]'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: slot.accentColor }}
                  />
                  <span className="text-xs font-semibold text-[#ECEFF4] truncate">
                    {slot.number}. {slot.name}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono text-[#949DA9]">
                  <span>{isActive ? 'TALK' : st.mode.toUpperCase()}</span>
                  <span className="text-[#ECEFF4]/80">{st.mouth}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
