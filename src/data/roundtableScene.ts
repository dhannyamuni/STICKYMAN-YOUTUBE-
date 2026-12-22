import type { MouthShape, RigActionMode, RigExpression } from '../characters/types.ts';
import { sampleWordLipSync } from '../shared/subtitles.ts';

export type RoundtableCastId =
  | 'baker'
  | 'captain'
  | 'school-kid'
  | 'florist'
  | 'village-elder'
  | 'messenger';

export interface RoundtableCastSlot {
  id: RoundtableCastId;
  number: string;
  name: string;
  role: string;
  accentColor: string;
  /** Horizontal center as percentage of 16:9 stage width */
  leftPct: number;
  /** Facing direction: false = facing right toward center, true = facing left toward center */
  flipX: boolean;
  /** Aspect ratio width/height of the character's SVG viewBox */
  aspectRatio: number;
  /** Optional Web Speech API voice pitch & rate for distinct comic timing */
  voicePitch: number;
  voiceRate: number;
  /** Typical resting posture when listening quietly */
  idleMode: RigActionMode;
  idleExpression: RigExpression;
}

export interface ListenerReaction {
  mode: RigActionMode;
  expression: RigExpression;
  mouth: MouthShape;
  bounceAmp?: number;
  bounceFreq?: number;
  extraBobY?: number;
}

export interface RoundtableBeat {
  id: string;
  speakerId: RoundtableCastId;
  line: string;
  /** Short comedic beat before the line starts (silence / anticipation) */
  pauseBeforeSec: number;
  /** Spoken duration of the line */
  speakDurationSec: number;
  /** Optional short beat tag shown subtly next to speaker name */
  stageCue?: string;
  speakerMode: RigActionMode;
  speakerExpression: RigExpression;
  /** Lip-sync intensity pattern driving talk_wide / talk_o / closed / smile */
  mouthStyle: 'big-story' | 'rapid-banter' | 'deadpan' | 'laugh-talk' | 'curious' | 'punchline';
  /** Optional brief laughter/reaction beat right after the line */
  groupLaughAfter?: boolean;
  reactions: Partial<Record<RoundtableCastId, ListenerReaction>>;
}

export const ROUNDTABLE_BASELINE_Y = 328;

export const ROUNDTABLE_CAST: RoundtableCastSlot[] = [
  {
    id: 'baker',
    number: '02',
    name: 'The Baker',
    role: 'Exaggerated storyteller',
    accentColor: '#F59E0B',
    leftPct: 11.5,
    flipX: false,
    aspectRatio: 280 / 340,
    voicePitch: 0.96,
    voiceRate: 1.09,
    idleMode: 'idle',
    idleExpression: 'neutral',
  },
  {
    id: 'captain',
    number: '03',
    name: 'The Captain',
    role: 'Deadpan mock-serious',
    accentColor: '#38BDF8',
    leftPct: 25.5,
    flipX: false,
    aspectRatio: 280 / 340,
    voicePitch: 0.78,
    voiceRate: 0.96,
    idleMode: 'idle',
    idleExpression: 'focused',
  },
  {
    id: 'school-kid',
    number: '10',
    name: 'The School Kid',
    role: 'Curious & bouncy',
    accentColor: '#34D399',
    leftPct: 39.0,
    flipX: false,
    aspectRatio: 280 / 340,
    voicePitch: 1.42,
    voiceRate: 1.15,
    idleMode: 'idle',
    idleExpression: 'raised',
  },
  {
    id: 'florist',
    number: '04',
    name: 'The Florist',
    role: 'Playful witty comeback',
    accentColor: '#F472B6',
    leftPct: 53.5,
    flipX: true,
    aspectRatio: 280 / 340,
    voicePitch: 1.24,
    voiceRate: 1.08,
    idleMode: 'idle',
    idleExpression: 'happy',
  },
  {
    id: 'village-elder',
    number: '08',
    name: 'The Village Elder',
    role: 'Cheeky one-liners',
    accentColor: '#D6B98C',
    leftPct: 68.5,
    flipX: true,
    aspectRatio: 280 / 340,
    voicePitch: 0.8,
    voiceRate: 0.93,
    idleMode: 'idle',
    idleExpression: 'neutral',
  },
  {
    id: 'messenger',
    number: '01',
    name: 'The Messenger',
    role: 'Laughs & punchline',
    accentColor: '#FB7185',
    leftPct: 86.0,
    flipX: true,
    aspectRatio: 400 / 340,
    voicePitch: 1.08,
    voiceRate: 1.11,
    idleMode: 'idle',
    idleExpression: 'happy',
  },
];

export const ROUNDTABLE_BEATS: RoundtableBeat[] = [
  {
    id: 'b1-baker-setup',
    speakerId: 'baker',
    line: 'Listen! This morning I sneezed ONCE near the sourdough vat — and the yeast staged a full rebellion!',
    pauseBeforeSec: 0.35,
    speakDurationSec: 4.5,
    stageCue: 'gesturing wildly',
    speakerMode: 'action',
    speakerExpression: 'raised',
    mouthStyle: 'big-story',
    reactions: {
      captain: { mode: 'idle', expression: 'focused', mouth: 'closed' },
      'school-kid': { mode: 'happy', expression: 'raised', mouth: 'talk_o', bounceAmp: 6, bounceFreq: 7 },
      florist: { mode: 'idle', expression: 'happy', mouth: 'smile' },
      'village-elder': { mode: 'idle', expression: 'neutral', mouth: 'smile' },
      messenger: { mode: 'idle', expression: 'raised', mouth: 'smile' },
    },
  },
  {
    id: 'b2-kid-question',
    speakerId: 'school-kid',
    line: 'Wait, did the dough actually chase you out of the bakery?!',
    pauseBeforeSec: 0.15,
    speakDurationSec: 2.7,
    stageCue: 'bouncing excitedly',
    speakerMode: 'happy',
    speakerExpression: 'raised',
    mouthStyle: 'curious',
    reactions: {
      baker: { mode: 'talk', expression: 'raised', mouth: 'talk_o' },
      captain: { mode: 'idle', expression: 'focused', mouth: 'closed' },
      florist: { mode: 'happy', expression: 'happy', mouth: 'smile', bounceAmp: 3, bounceFreq: 6 },
      'village-elder': { mode: 'idle', expression: 'happy', mouth: 'smile' },
      messenger: { mode: 'happy', expression: 'happy', mouth: 'smile' },
    },
  },
  {
    id: 'b3-baker-escalation',
    speakerId: 'baker',
    line: 'Chase me? It swallowed my rolling pin, flattened my hat, and stared at me through the oven glass!',
    pauseBeforeSec: 0.25,
    speakDurationSec: 4.3,
    stageCue: 'dramatic arms',
    speakerMode: 'action',
    speakerExpression: 'raised',
    mouthStyle: 'big-story',
    reactions: {
      'school-kid': { mode: 'happy', expression: 'raised', mouth: 'talk_o', bounceAmp: 7, bounceFreq: 8 },
      florist: { mode: 'happy', expression: 'happy', mouth: 'talk_wide', bounceAmp: 4, bounceFreq: 9 },
      captain: { mode: 'idle', expression: 'focused', mouth: 'closed' },
      'village-elder': { mode: 'idle', expression: 'happy', mouth: 'smile' },
      messenger: { mode: 'happy', expression: 'happy', mouth: 'talk_o', bounceAmp: 4, bounceFreq: 7 },
    },
  },
  {
    id: 'b4-florist-interrupt',
    speakerId: 'florist',
    line: 'Hold on — so THAT is why there was a giant warm pillow bouncing past my daisies at seven a.m.!',
    pauseBeforeSec: 0.12,
    speakDurationSec: 4.0,
    stageCue: 'playful interruption',
    speakerMode: 'wave',
    speakerExpression: 'happy',
    mouthStyle: 'laugh-talk',
    groupLaughAfter: true,
    reactions: {
      baker: { mode: 'idle', expression: 'raised', mouth: 'talk_o' },
      captain: { mode: 'idle', expression: 'focused', mouth: 'smile' },
      'school-kid': { mode: 'happy', expression: 'happy', mouth: 'talk_wide', bounceAmp: 8, bounceFreq: 10 },
      'village-elder': { mode: 'happy', expression: 'happy', mouth: 'smile' },
      messenger: { mode: 'happy', expression: 'happy', mouth: 'talk_wide', bounceAmp: 5, bounceFreq: 9 },
    },
  },
  {
    id: 'b5-captain-deadpan',
    speakerId: 'captain',
    line: 'In my naval logbook, I classified that baguette as a rogue sea monster. We nearly threw it an anchor.',
    pauseBeforeSec: 0.5,
    speakDurationSec: 4.4,
    stageCue: 'mock seriousness',
    speakerMode: 'talk',
    speakerExpression: 'focused',
    mouthStyle: 'deadpan',
    reactions: {
      baker: { mode: 'idle', expression: 'neutral', mouth: 'smile' },
      'school-kid': { mode: 'idle', expression: 'raised', mouth: 'talk_o', bounceAmp: 5, bounceFreq: 6 },
      florist: { mode: 'happy', expression: 'happy', mouth: 'talk_wide', bounceAmp: 4, bounceFreq: 8 },
      'village-elder': { mode: 'idle', expression: 'happy', mouth: 'smile' },
      messenger: { mode: 'happy', expression: 'happy', mouth: 'smile', bounceAmp: 3, bounceFreq: 7 },
    },
  },
  {
    id: 'b6-baker-defensive',
    speakerId: 'baker',
    line: 'Hey! It was an artisanal sourdough! It had dignity... right until it got stuck in the fountain!',
    pauseBeforeSec: 0.18,
    speakDurationSec: 3.9,
    stageCue: 'offended flourish',
    speakerMode: 'action',
    speakerExpression: 'raised',
    mouthStyle: 'rapid-banter',
    reactions: {
      captain: { mode: 'idle', expression: 'focused', mouth: 'smile' },
      florist: { mode: 'happy', expression: 'happy', mouth: 'talk_wide', bounceAmp: 5, bounceFreq: 9 },
      'school-kid': { mode: 'happy', expression: 'raised', mouth: 'talk_wide', bounceAmp: 8, bounceFreq: 9 },
      'village-elder': { mode: 'idle', expression: 'happy', mouth: 'smile' },
      messenger: { mode: 'happy', expression: 'happy', mouth: 'talk_o', bounceAmp: 4, bounceFreq: 8 },
    },
  },
  {
    id: 'b7-kid-follow',
    speakerId: 'school-kid',
    line: 'Wait a minute — is it STILL underwater?! Are the pigeons eating submarine toast?!',
    pauseBeforeSec: 0.14,
    speakDurationSec: 3.4,
    stageCue: 'jumping up & down',
    speakerMode: 'happy',
    speakerExpression: 'raised',
    mouthStyle: 'curious',
    reactions: {
      baker: { mode: 'idle', expression: 'focused', mouth: 'closed' },
      captain: { mode: 'talk', expression: 'focused', mouth: 'smile' },
      florist: { mode: 'happy', expression: 'happy', mouth: 'smile', bounceAmp: 4, bounceFreq: 8 },
      'village-elder': { mode: 'idle', expression: 'happy', mouth: 'smile' },
      messenger: { mode: 'happy', expression: 'happy', mouth: 'talk_wide', bounceAmp: 5, bounceFreq: 9 },
    },
  },
  {
    id: 'b8-elder-oneliner',
    speakerId: 'village-elder',
    line: 'Relax, kid. That crust was so tough, even the seagulls asked for butter and a chisel.',
    pauseBeforeSec: 0.65,
    speakDurationSec: 3.8,
    stageCue: 'cheeky one-liner',
    speakerMode: 'action',
    speakerExpression: 'happy',
    mouthStyle: 'deadpan',
    groupLaughAfter: true,
    reactions: {
      baker: { mode: 'idle', expression: 'raised', mouth: 'talk_o' },
      captain: { mode: 'happy', expression: 'happy', mouth: 'talk_wide', bounceAmp: 4, bounceFreq: 8 },
      'school-kid': { mode: 'happy', expression: 'happy', mouth: 'talk_wide', bounceAmp: 9, bounceFreq: 11 },
      florist: { mode: 'happy', expression: 'happy', mouth: 'talk_wide', bounceAmp: 6, bounceFreq: 10 },
      messenger: { mode: 'happy', expression: 'happy', mouth: 'talk_wide', bounceAmp: 6, bounceFreq: 10 },
    },
  },
  {
    id: 'b9-florist-roast',
    speakerId: 'florist',
    line: 'Careful, Elder — if you joke too hard he will stick a sunflower in your next loaf and call it salad!',
    pauseBeforeSec: 0.16,
    speakDurationSec: 4.1,
    stageCue: 'laughing comeback',
    speakerMode: 'happy',
    speakerExpression: 'happy',
    mouthStyle: 'laugh-talk',
    reactions: {
      baker: { mode: 'wave', expression: 'happy', mouth: 'smile' },
      captain: { mode: 'idle', expression: 'happy', mouth: 'smile' },
      'school-kid': { mode: 'happy', expression: 'happy', mouth: 'smile', bounceAmp: 6, bounceFreq: 9 },
      'village-elder': { mode: 'happy', expression: 'happy', mouth: 'talk_o', bounceAmp: 3, bounceFreq: 6 },
      messenger: { mode: 'happy', expression: 'happy', mouth: 'smile', bounceAmp: 4, bounceFreq: 8 },
    },
  },
  {
    id: 'b10-messenger-punchline',
    speakerId: 'messenger',
    line: 'Too late, everyone! I just delivered the runaway loaf to the mayor — postage due, for oversized furniture!',
    pauseBeforeSec: 0.65,
    speakDurationSec: 4.6,
    stageCue: 'final punchline',
    speakerMode: 'wave',
    speakerExpression: 'happy',
    mouthStyle: 'punchline',
    groupLaughAfter: true,
    reactions: {
      baker: { mode: 'happy', expression: 'happy', mouth: 'talk_wide', bounceAmp: 5, bounceFreq: 9 },
      captain: { mode: 'happy', expression: 'happy', mouth: 'talk_wide', bounceAmp: 4, bounceFreq: 7 },
      'school-kid': { mode: 'happy', expression: 'happy', mouth: 'talk_wide', bounceAmp: 10, bounceFreq: 11 },
      florist: { mode: 'happy', expression: 'happy', mouth: 'talk_wide', bounceAmp: 6, bounceFreq: 10 },
      'village-elder': { mode: 'happy', expression: 'happy', mouth: 'talk_wide', bounceAmp: 4, bounceFreq: 7 },
    },
  },
];

export interface ComputedBeatWindow {
  beat: RoundtableBeat;
  index: number;
  startSec: number;
  speakStartSec: number;
  speakEndSec: number;
  endSec: number;
}

const LAUGH_TAIL_SEC = 1.05;

export function getRoundtableTimeline(): { windows: ComputedBeatWindow[]; totalDurationSec: number } {
  const windows: ComputedBeatWindow[] = [];
  let cursor = 0;
  ROUNDTABLE_BEATS.forEach((beat, index) => {
    const startSec = cursor;
    const speakStartSec = startSec + beat.pauseBeforeSec;
    const speakEndSec = speakStartSec + beat.speakDurationSec;
    const endSec = speakEndSec + (beat.groupLaughAfter ? LAUGH_TAIL_SEC : 0.18);
    windows.push({ beat, index, startSec, speakStartSec, speakEndSec, endSec });
    cursor = endSec;
  });
  return { windows, totalDurationSec: Number(cursor.toFixed(2)) };
}

export const ROUNDTABLE_TIMELINE = getRoundtableTimeline();

export function getCastSlot(id: RoundtableCastId): RoundtableCastSlot {
  return ROUNDTABLE_CAST.find((c) => c.id === id) || ROUNDTABLE_CAST[0];
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function easeInOutQuad(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

export interface CharacterStageSample {
  id: RoundtableCastId;
  mode: RigActionMode;
  expression: RigExpression;
  mouth: MouthShape;
  isSpeaking: boolean;
  extraBounceY: number;
}

export interface RoundtableSample {
  window: ComputedBeatWindow;
  inPauseBefore: boolean;
  inLaughTail: boolean;
  activeWordIndex: number;
  words: string[];
  characters: Record<RoundtableCastId, CharacterStageSample>;
}

export function sampleRoundtableAtTime(timeSec: number): RoundtableSample {
  const { windows, totalDurationSec } = ROUNDTABLE_TIMELINE;
  const t = ((timeSec % totalDurationSec) + totalDurationSec) % totalDurationSec;
  const win = windows.find((w) => t >= w.startSec && t < w.endSec) || windows[windows.length - 1];
  const { beat } = win;

  const inPauseBefore = t < win.speakStartSec;
  const inLaughTail = t >= win.speakEndSec;
  const words = beat.line.split(/\s+/).filter(Boolean);

  let activeWordIndex = -1;
  let activeWord = '';
  let wordProgress = 0;

  if (!inPauseBefore && !inLaughTail && words.length > 0) {
    const speakElapsed = t - win.speakStartSec;
    const norm = Math.max(0, Math.min(0.999, speakElapsed / Math.max(0.2, beat.speakDurationSec)));
    activeWordIndex = Math.floor(norm * words.length);
    activeWord = words[activeWordIndex] || '';
    wordProgress = (norm * words.length) % 1;
  } else if (inLaughTail) {
    activeWordIndex = words.length - 1;
  }

  const characters = {} as Record<RoundtableCastId, CharacterStageSample>;

  // Smooth fade-in/out envelopes so bounce & beat transitions don't snap instantly
  const beatElapsed = t - win.startSec;
  const beatRemaining = win.endSec - t;
  const beatEnvelope = Math.min(easeOutCubic(beatElapsed / 0.18), easeOutCubic(beatRemaining / 0.14));
  const pauseElapsed = Math.max(0, t - win.startSec);
  const pauseProgress = beat.pauseBeforeSec > 0 ? Math.min(1, pauseElapsed / beat.pauseBeforeSec) : 1;
  const speakElapsed = Math.max(0, t - win.speakStartSec);
  const speakEaseIn = easeOutCubic(speakElapsed / 0.16);
  const tailElapsed = Math.max(0, t - win.speakEndSec);
  const tailDuration = Math.max(0.18, win.endSec - win.speakEndSec);
  const tailEaseIn = easeOutCubic(tailElapsed / 0.16);
  const tailEaseOut = easeOutCubic((tailDuration - tailElapsed) / 0.24);
  const laughEnvelope = Math.min(tailEaseIn, tailEaseOut);

  for (const slot of ROUNDTABLE_CAST) {
    const isSpeaker = slot.id === beat.speakerId;

    if (inLaughTail && beat.groupLaughAfter) {
      // Everyone bursts out laughing together right after punchlines with smooth rise/settle!
      const laughPhase = Math.sin(t * 14 + slot.leftPct * 0.12);
      const rawBounce = -Math.abs(Math.sin(t * 11 + slot.leftPct * 0.15)) * (slot.id === 'school-kid' ? 11 : 6);
      characters[slot.id] = {
        id: slot.id,
        mode: tailElapsed < 0.08 && isSpeaker ? beat.speakerMode : 'happy',
        expression: 'happy',
        mouth: laughPhase > -0.15 ? 'talk_wide' : 'smile',
        isSpeaking: false,
        extraBounceY: rawBounce * laughEnvelope,
      };
      continue;
    }

    if (isSpeaker) {
      if (inPauseBefore) {
        // Comedic anticipation beat eased gently before delivering the line
        const anticipationDip = -2.4 * easeInOutQuad(pauseProgress);
        characters[slot.id] = {
          id: slot.id,
          mode: 'idle',
          expression: beat.speakerExpression === 'focused' ? 'focused' : 'raised',
          mouth: 'closed',
          isSpeaking: false,
          extraBounceY: anticipationDip,
        };
      } else if (!inLaughTail) {
        const { mouth } = sampleWordLipSync(activeWord, wordProgress, t, beat.mouthStyle);
        const speakBounce = slot.id === 'school-kid' ? -Math.abs(Math.sin(t * 10)) * 7 * speakEaseIn : 0;
        const preBlend = speakElapsed < 0.14 ? -2.4 * (1 - easeOutCubic(speakElapsed / 0.14)) : 0;
        characters[slot.id] = {
          id: slot.id,
          mode: beat.speakerMode,
          expression: beat.speakerExpression,
          mouth,
          isSpeaking: true,
          extraBounceY: preBlend + speakBounce,
        };
      } else {
        const settleBounce = slot.id === 'school-kid' ? -Math.abs(Math.sin(t * 10)) * 4 * (1 - tailEaseIn) : 0;
        characters[slot.id] = {
          id: slot.id,
          mode: tailElapsed < 0.1 ? beat.speakerMode : 'happy',
          expression: 'happy',
          mouth: 'smile',
          isSpeaking: false,
          extraBounceY: settleBounce,
        };
      }
      continue;
    }

    // Listening character reaction with smooth bounce envelope
    const reaction = beat.reactions[slot.id];
    if (reaction) {
      const bounce = reaction.bounceAmp
        ? -Math.abs(Math.sin(t * (reaction.bounceFreq || 8) + slot.leftPct * 0.1)) * reaction.bounceAmp * beatEnvelope
        : 0;
      characters[slot.id] = {
        id: slot.id,
        mode: reaction.mode,
        expression: reaction.expression,
        mouth: reaction.mouth,
        isSpeaking: false,
        extraBounceY: bounce + (reaction.extraBobY || 0) * beatEnvelope,
      };
    } else {
      characters[slot.id] = {
        id: slot.id,
        mode: slot.idleMode,
        expression: slot.idleExpression,
        mouth: 'smile',
        isSpeaking: false,
        extraBounceY: 0,
      };
    }
  }

  return {
    window: win,
    inPauseBefore,
    inLaughTail,
    activeWordIndex,
    words,
    characters,
  };
}
