import React from 'react';
import type {
  MouthShape,
  RigActionMode,
  RigExpression,
  RigGeometry,
  RigPose,
  RigState,
  SvgNode,
  VillageRigDef,
} from './types.ts';
import { buildComicVfxSvgNodes } from '../engine/vfx.ts';

/** Canonical Visual Style Lock shared by all 10 Village Cast characters */
export const RIG_STYLE = {
  ink: '#1c1c1c',
  limb: '#161616',
  headFill: '#f5ebd6',
  headShade: '#e3d3b5',
  torsoFill: '#f7f5ee',
  torsoShade: '#ddd6c5',
  shadow: 'rgba(20, 22, 26, 0.24)',
  baselineY: 320,
  viewBoxHeight: 340,
} as const;

export function getRigGeometry(def: VillageRigDef): RigGeometry {
  const viewBoxWidth = def.viewBoxWidth ?? 280;
  const viewBoxHeight = RIG_STYLE.viewBoxHeight;
  const baselineY = RIG_STYLE.baselineY;
  const s = def.heightScale ?? 1.0;
  const cx = def.cx ?? viewBoxWidth / 2;

  const thighLen = 48 * s;
  const shinLen = 48 * s;
  const footRadiusY = 7 * s;
  const legReach = thighLen + shinLen + footRadiusY;
  const hipY = baselineY - legReach;

  const torsoHeight = 76 * s;
  const torsoWidth = 42 * s;
  const shoulderY = hipY - torsoHeight + 12 * s;
  const headR = 37 * s;
  const upperArmLen = 36 * s;
  const forearmLen = 34 * s;
  const strokeWeight = Math.max(3.6, 4.6 * s);

  return {
    viewBoxWidth,
    viewBoxHeight,
    cx,
    baselineY,
    heightScale: s,
    shadowRx: def.shadowRx ?? 48 * s,
    shadowOffsetX: def.shadowOffsetX ?? 0,
    hipY,
    shoulderY,
    torsoHeight,
    torsoWidth,
    headR,
    upperArmLen,
    forearmLen,
    thighLen,
    shinLen,
    strokeWeight,
  };
}

function getBasePose(def: VillageRigDef, timeSec: number, state: RigState): RigPose {
  const mode: RigActionMode = state.mode ?? 'action';
  const breath = Math.sin(timeSec * 2.1);
  const blinkInterval = def.blinkIntervalSec ?? 3.8;
  const blinkPhase = (timeSec + (def.number.charCodeAt(1) % 7) * 0.45) % blinkInterval;
  const isBlinking =
    state.blinkOverride !== undefined
      ? state.blinkOverride
      : blinkPhase > blinkInterval - 0.16 && blinkPhase < blinkInterval - 0.02;

  const isTalking = Boolean(state.isSpeaking || mode === 'talk');
  let mouth: MouthShape = state.mouth ?? (isTalking ? 'talk_o' : 'smile');
  if (isTalking && !state.mouth) {
    const syll = Math.sin(timeSec * 14.5) * 0.65 + Math.sin(timeSec * 8.2) * 0.35;
    mouth = syll > 0.38 ? 'talk_wide' : syll > -0.18 ? 'talk_o' : 'closed';
  }

  let bobY = breath * 1.8;
  let walkX = 0;
  let torsoTilt = breath * 0.8;
  let headTilt = Math.sin(timeSec * 1.2) * 1.4;
  let leftArm = { upper: 16 + breath * 1.5, elbow: 10 };
  let rightArm = { upper: -16 - breath * 1.5, elbow: -10 };
  let leftLeg = { upper: 5, elbow: -2 };
  let rightLeg = { upper: -5, elbow: 2 };
  let eyebrowMood: RigExpression = state.expression ?? def.defaultEyebrows ?? 'neutral';

  if (mode === 'walk') {
    const w = timeSec * 5.4;
    const stride = Math.sin(w);
    bobY = -Math.abs(Math.sin(w)) * 6;
    walkX = Math.sin(timeSec * 1.1) * 4;
    torsoTilt = 3 + stride * 1.5;
    headTilt = -stride * 1.2;
    leftLeg = { upper: stride * 26, elbow: Math.max(0, -stride * 22) };
    rightLeg = { upper: -stride * 26, elbow: Math.max(0, stride * 22) };
    leftArm = { upper: -stride * 22 + 8, elbow: -18 };
    rightArm = { upper: stride * 22 - 8, elbow: 18 };
  } else if (mode === 'wave') {
    const wave = Math.sin(timeSec * 6.5);
    bobY = -Math.abs(Math.sin(timeSec * 3.2)) * 3;
    torsoTilt = -3 + wave * 1.5;
    headTilt = 4 + wave * 2.5;
    eyebrowMood = state.expression ?? 'happy';
    rightArm = { upper: -136 + wave * 14, elbow: -22 + wave * 14 };
    leftArm = { upper: 22, elbow: 12 };
  } else if (mode === 'happy') {
    const hop = Math.sin(timeSec * 6.0);
    bobY = -Math.abs(hop) * 10;
    torsoTilt = hop * 3.5;
    headTilt = -hop * 4.0;
    eyebrowMood = state.expression ?? 'happy';
    mouth = state.mouth ?? (isTalking ? mouth : 'talk_wide');
    leftArm = { upper: 126 + hop * 14, elbow: 18 };
    rightArm = { upper: -126 - hop * 14, elbow: -18 };
    leftLeg = { upper: 10 + hop * 6, elbow: Math.max(0, hop * 8) };
    rightLeg = { upper: -10 - hop * 6, elbow: Math.max(0, -hop * 8) };
  } else if (mode === 'talk') {
    const g = Math.sin(timeSec * 4.6);
    const g2 = Math.cos(timeSec * 3.1);
    bobY = Math.abs(g) * 1.8;
    torsoTilt = g * 2.2;
    headTilt = g2 * 3.6;
    leftArm = { upper: -28 + g * 10, elbow: -46 + g2 * 12 };
    rightArm = { upper: 28 - g * 10, elbow: 42 - g2 * 12 };
  } else if (mode === 'thinking') {
    bobY = breath * 1.2;
    torsoTilt = 2.5;
    headTilt = 8 + Math.sin(timeSec * 2.0) * 2.4;
    eyebrowMood = state.expression ?? 'focused';
    leftArm = { upper: 22, elbow: 28 };
    rightArm = { upper: -54, elbow: -108 + Math.sin(timeSec * 3.2) * 3 };
  } else if (mode === 'shocked') {
    const tremor = Math.sin(timeSec * 22) * 1.1;
    bobY = -3;
    torsoTilt = -6 + tremor * 0.6;
    headTilt = -7 + tremor;
    eyebrowMood = state.expression ?? 'raised';
    mouth = state.mouth ?? (isTalking ? mouth : 'talk_o');
    leftArm = { upper: 118, elbow: -26 + tremor };
    rightArm = { upper: -118, elbow: 26 - tremor };
    leftLeg = { upper: 12, elbow: -4 };
    rightLeg = { upper: -12, elbow: 4 };
  } else if (mode === 'sad') {
    const sigh = Math.sin(timeSec * 1.5) * 1.8;
    bobY = 2.5 + sigh * 0.5;
    torsoTilt = 5.5 + sigh * 0.4;
    headTilt = 11 + sigh * 0.8;
    eyebrowMood = state.expression ?? 'focused';
    mouth = state.mouth ?? (isTalking ? mouth : 'closed');
    leftArm = { upper: 6, elbow: 4 };
    rightArm = { upper: -6, elbow: -4 };
  } else if (mode === 'angry') {
    const tense = Math.sin(timeSec * 16) * 1.0;
    bobY = 1;
    torsoTilt = 5 + tense * 0.4;
    headTilt = -5 + tense * 0.5;
    eyebrowMood = state.expression ?? 'focused';
    leftArm = { upper: 36 + tense, elbow: 68 };
    rightArm = { upper: -36 - tense, elbow: -68 };
    leftLeg = { upper: 11, elbow: -3 };
    rightLeg = { upper: -11, elbow: 3 };
  } else if (mode === 'run') {
    const w = timeSec * 10.5;
    const stride = Math.sin(w);
    bobY = -Math.abs(Math.cos(w)) * 12;
    walkX = Math.sin(timeSec * 2.2) * 5;
    torsoTilt = 14 + stride * 2.5;
    headTilt = -4 - stride * 2;
    leftLeg = { upper: stride * 44, elbow: Math.max(0, -stride * 42) + 8 };
    rightLeg = { upper: -stride * 44, elbow: Math.max(0, stride * 42) + 8 };
    leftArm = { upper: -stride * 40 + 10, elbow: -58 };
    rightArm = { upper: stride * 40 - 10, elbow: 58 };
  } else if (mode === 'sit') {
    bobY = 38;
    torsoTilt = 2;
    headTilt = Math.sin(timeSec * 1.6) * 2.5;
    leftLeg = { upper: -78, elbow: 80 };
    rightLeg = { upper: -74, elbow: 78 };
    leftArm = { upper: 26, elbow: 38 };
    rightArm = { upper: -26, elbow: -38 };
  } else if (mode === 'point') {
    const pulse = Math.sin(timeSec * 4.2) * 4;
    torsoTilt = 3;
    headTilt = 3.5;
    rightArm = { upper: -88 + pulse, elbow: -6 };
    leftArm = { upper: 20, elbow: 12 };
  } else if (mode === 'celebrate') {
    const hop = Math.abs(Math.sin(timeSec * 5.6));
    bobY = -hop * 18;
    torsoTilt = Math.sin(timeSec * 5.6) * 4;
    headTilt = Math.cos(timeSec * 5.6) * 4;
    eyebrowMood = state.expression ?? 'happy';
    mouth = state.mouth ?? (isTalking ? mouth : 'talk_wide');
    leftArm = { upper: 148 + hop * 10, elbow: 16 };
    rightArm = { upper: -148 - hop * 10, elbow: -16 };
    leftLeg = { upper: 14, elbow: -6 };
    rightLeg = { upper: -14, elbow: 6 };
  } else if (mode === 'dance') {
    const b = timeSec * 6.4;
    const sway = Math.sin(b);
    bobY = -Math.abs(sway) * 10;
    walkX = sway * 8;
    torsoTilt = sway * 8;
    headTilt = -sway * 9;
    eyebrowMood = state.expression ?? 'happy';
    leftArm = { upper: 112 + Math.sin(b * 2) * 28, elbow: -28 };
    rightArm = { upper: -62 - Math.sin(b * 2) * 38, elbow: -48 };
    leftLeg = { upper: 12 + sway * 14, elbow: Math.max(0, sway * 16) };
    rightLeg = { upper: -12 + sway * 14, elbow: Math.max(0, -sway * 16) };
  } else if (mode === 'kuthu_dance') {
    // High-energy Tamil kuthu street bounce
    const b = timeSec * 9.6;
    const pop = Math.sin(b);
    const bounce = Math.abs(Math.cos(b));
    bobY = -bounce * 22 + 6;
    walkX = pop * 13;
    torsoTilt = pop * 15;
    headTilt = pop * 16;
    eyebrowMood = state.expression ?? 'laughing';
    mouth = state.mouth ?? (isTalking ? mouth : 'talk_wide');
    leftArm = { upper: 96 + pop * 52, elbow: -86 };
    rightArm = { upper: -96 + pop * 52, elbow: 86 };
    leftLeg = { upper: 26 + Math.max(0, pop) * 24, elbow: Math.max(0, pop) * -36 };
    rightLeg = { upper: -26 - Math.max(0, -pop) * 24, elbow: Math.max(0, -pop) * 36 };
  } else if (mode === 'laugh') {
    const shake = Math.sin(timeSec * 18);
    bobY = shake * 4;
    torsoTilt = -12 + shake * 2.5;
    headTilt = -16 + shake * 4;
    eyebrowMood = state.expression ?? 'laughing';
    mouth = state.mouth ?? 'talk_wide';
    leftArm = { upper: 36, elbow: 78 };
    rightArm = { upper: -36, elbow: -78 };
  } else if (mode === 'facepalm') {
    bobY = 3;
    torsoTilt = 4;
    headTilt = 12 + Math.sin(timeSec * 2.4) * 3;
    eyebrowMood = state.expression ?? 'concerned';
    rightArm = { upper: -112, elbow: -92 };
    leftArm = { upper: 14, elbow: 8 };
  } else if (mode === 'shrug') {
    const lift = Math.sin(timeSec * 3.8) * 3;
    bobY = -Math.abs(lift);
    headTilt = 9 + Math.sin(timeSec * 1.9) * 3;
    eyebrowMood = state.expression ?? 'confused';
    leftArm = { upper: 68, elbow: 54 };
    rightArm = { upper: -68, elbow: -54 };
  } else if (mode === 'applause') {
    const clap = Math.abs(Math.sin(timeSec * 10.5)) * 18;
    bobY = -Math.abs(Math.sin(timeSec * 5.25)) * 4;
    eyebrowMood = state.expression ?? 'happy';
    leftArm = { upper: 36 + clap * 0.4, elbow: -82 - clap };
    rightArm = { upper: -36 - clap * 0.4, elbow: 82 + clap };
  } else if (mode === 'fight_stance') {
    const bob = Math.sin(timeSec * 6.5) * 5;
    bobY = 12 + bob;
    torsoTilt = 10;
    headTilt = -4;
    eyebrowMood = state.expression ?? 'angry';
    leftArm = { upper: -54, elbow: -92 };
    rightArm = { upper: -84, elbow: -82 };
    leftLeg = { upper: 26, elbow: -26 };
    rightLeg = { upper: -28, elbow: 26 };
  } else if (mode === 'punch') {
    const cycle = (timeSec * 2.2) % 1;
    const strike = cycle < 0.25 ? 1 - Math.pow(1 - cycle / 0.25, 3) : 1 - (cycle - 0.25) * 0.4;
    bobY = 8;
    torsoTilt = 12 + strike * 10;
    headTilt = -6;
    eyebrowMood = state.expression ?? 'angry';
    leftArm = { upper: -38, elbow: -86 };
    rightArm = { upper: -82 - strike * 16, elbow: -42 + strike * 40 };
    leftLeg = { upper: 28, elbow: -20 };
    rightLeg = { upper: -32, elbow: 18 };
  } else if (mode === 'kick') {
    const cycle = (timeSec * 1.9) % 1;
    const snap = cycle < 0.28 ? 1 - Math.pow(1 - cycle / 0.28, 3) : 1 - (cycle - 0.28) * 0.4;
    bobY = -2;
    torsoTilt = -16 * snap;
    headTilt = 8;
    eyebrowMood = state.expression ?? 'angry';
    leftArm = { upper: 48, elbow: 18 };
    rightArm = { upper: -72, elbow: -28 };
    leftLeg = { upper: 4, elbow: 0 };
    rightLeg = { upper: -84 * snap - 12, elbow: 12 * (1 - snap) };
  } else if (mode === 'slap') {
    const cycle = (timeSec * 2.4) % 1;
    const swing = cycle < 0.2 ? cycle / 0.2 : Math.max(0.28, 1 - (cycle - 0.2) * 0.9);
    bobY = 4 - swing * 3;
    torsoTilt = 16 * swing;
    headTilt = 7 * swing;
    eyebrowMood = state.expression ?? 'angry';
    rightArm = { upper: -124 + swing * 48, elbow: -32 + swing * 36 };
    leftArm = { upper: 34, elbow: 18 };
    leftLeg = { upper: 20, elbow: -10 };
    rightLeg = { upper: -24, elbow: 10 };
  } else if (mode === 'dodge') {
    const duck = Math.abs(Math.sin(timeSec * 5.0)) * 6;
    bobY = 14 + duck;
    torsoTilt = -28;
    headTilt = -18;
    eyebrowMood = state.expression ?? 'terrified';
    leftArm = { upper: 42, elbow: 58 };
    rightArm = { upper: -84, elbow: -54 };
    leftLeg = { upper: 24, elbow: -22 };
    rightLeg = { upper: -18, elbow: 20 };
  } else if (mode === 'hit_recoil') {
    const wobble = Math.sin(timeSec * 18) * 6;
    bobY = 8;
    torsoTilt = -30 + wobble * 0.4;
    headTilt = -32 + wobble;
    eyebrowMood = state.expression ?? 'dizzy';
    mouth = state.mouth ?? 'talk_o';
    leftArm = { upper: 128, elbow: -38 };
    rightArm = { upper: -146, elbow: 30 };
    leftLeg = { upper: 22, elbow: -16 };
    rightLeg = { upper: -24, elbow: 18 };
  } else if (mode === 'fall_down') {
    bobY = 58;
    torsoTilt = -58;
    headTilt = -24;
    eyebrowMood = state.expression ?? 'terrified';
    leftArm = { upper: 138, elbow: -24 };
    rightArm = { upper: -112, elbow: 36 };
    leftLeg = { upper: -42, elbow: 32 };
    rightLeg = { upper: -28, elbow: 18 };
  } else if (mode === 'knockout') {
    bobY = 78;
    torsoTilt = -86;
    headTilt = -14;
    eyebrowMood = state.expression ?? 'dizzy';
    mouth = state.mouth ?? 'talk_o';
    leftArm = { upper: 152, elbow: -18 };
    rightArm = { upper: -28, elbow: 18 };
    leftLeg = { upper: -6, elbow: 8 };
    rightLeg = { upper: 8, elbow: -10 };
  } else if (mode === 'jump') {
    const air = Math.max(0, Math.sin(timeSec * 4.2));
    bobY = -air * 44;
    torsoTilt = -2;
    headTilt = -4;
    eyebrowMood = state.expression ?? 'happy';
    leftArm = { upper: 138, elbow: 16 };
    rightArm = { upper: -138, elbow: -16 };
    leftLeg = { upper: 18 * air, elbow: -36 * air };
    rightLeg = { upper: -18 * air, elbow: 36 * air };
  } else if (mode === 'sneak') {
    const w = timeSec * 3.4;
    const stride = Math.sin(w);
    bobY = 18 - Math.abs(Math.cos(w)) * 5;
    torsoTilt = 16;
    headTilt = 8;
    eyebrowMood = state.expression ?? 'focused';
    leftLeg = { upper: stride * 20 + 14, elbow: -24 };
    rightLeg = { upper: -stride * 20 - 14, elbow: 24 };
    leftArm = { upper: -48, elbow: -52 };
    rightArm = { upper: -72, elbow: -48 };
  } else if (mode === 'sleep') {
    bobY = 38 + Math.sin(timeSec * 1.15) * 2.2;
    torsoTilt = 14;
    headTilt = 26 + Math.sin(timeSec * 1.15) * 4;
    eyebrowMood = state.expression ?? 'sleepy';
    mouth = state.mouth ?? 'closed';
    leftArm = { upper: 26, elbow: 38 };
    rightArm = { upper: -26, elbow: -38 };
    leftLeg = { upper: -78, elbow: 80 };
    rightLeg = { upper: -74, elbow: 78 };
  } else if (mode === 'bow') {
    const dip = Math.sin(timeSec * 1.8) * 3;
    bobY = 6 + Math.abs(dip) * 0.5;
    torsoTilt = 46 + dip;
    headTilt = 22;
    eyebrowMood = state.expression ?? 'proud';
    leftArm = { upper: 18, elbow: 14 };
    rightArm = { upper: -18, elbow: -14 };
  } else if (mode === 'cry') {
    const sob = Math.sin(timeSec * 12) * 3.6;
    bobY = 10 + sob;
    torsoTilt = 12;
    headTilt = 18 + Math.sin(timeSec * 5.8) * 4;
    eyebrowMood = state.expression ?? 'crying';
    mouth = state.mouth ?? 'talk_o';
    leftArm = { upper: 122, elbow: 108 };
    rightArm = { upper: -122, elbow: -108 };
    leftLeg = { upper: 10, elbow: -10 };
    rightLeg = { upper: -10, elbow: 10 };
  } else if (mode === 'call_phone') {
    bobY = breath * 1.5;
    headTilt = 7 + Math.sin(timeSec * 2.2) * 2;
    eyebrowMood = state.expression ?? 'happy';
    rightArm = { upper: -88, elbow: -106 };
    leftArm = { upper: 18, elbow: 12 };
  } else if (mode === 'sip_tea') {
    const sip = (Math.sin(timeSec * 2.4) * 0.5 + 0.5);
    bobY = breath * 1.4;
    headTilt = -4 - sip * 8;
    eyebrowMood = state.expression ?? 'happy';
    rightArm = { upper: -74 - sip * 14, elbow: -92 - sip * 16 };
    leftArm = { upper: 18, elbow: 12 };
  } else if (mode === 'type_work') {
    const typ = Math.sin(timeSec * 22) * 6;
    bobY = 30;
    torsoTilt = 12;
    headTilt = 16;
    eyebrowMood = state.expression ?? 'focused';
    leftLeg = { upper: -78, elbow: 80 };
    rightLeg = { upper: -74, elbow: 78 };
    leftArm = { upper: -46, elbow: -48 + typ };
    rightArm = { upper: -46, elbow: -48 - typ };
  }

  let pose: RigPose = {
    bobY,
    walkX,
    torsoTilt,
    headTilt,
    headBobY: breath * 0.8,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    mouth,
    isBlinking,
    eyebrowMood,
    eyebrowColor: def.eyebrowColor,
    extra: {},
  };

  if (mode === 'action') {
    pose = def.computePose(timeSec, mode, pose, state);
  }

  // Deterministic subtle forearm talk gestures when speaking over idle/walk (skip 'action' so held props never jitter)
  const skipTalkArms =
    mode === 'talk' ||
    mode === 'happy' ||
    mode === 'action' ||
    mode === 'thinking' ||
    mode === 'shocked' ||
    mode === 'punch' ||
    mode === 'kick' ||
    mode === 'slap' ||
    mode === 'facepalm' ||
    mode === 'call_phone' ||
    mode === 'sip_tea' ||
    mode === 'type_work' ||
    mode === 'sleep' ||
    mode === 'knockout';
  if (isTalking && !skipTalkArms) {
    const tg = Math.sin(timeSec * 7.8) * 6;
    pose = {
      ...pose,
      headTilt: pose.headTilt + Math.sin(timeSec * 4.2) * 1.8,
      leftArm: {
        upper: pose.leftArm.upper,
        elbow: pose.leftArm.elbow + tg * 0.65,
      },
      rightArm: {
        upper: pose.rightArm.upper,
        elbow: pose.rightArm.elbow - tg * 0.85,
      },
    };
  } else if (isTalking && mode === 'action') {
    // Keep held props steady while adding subtle natural head nod while speaking
    pose = {
      ...pose,
      headTilt: pose.headTilt + Math.sin(timeSec * 4.2) * 1.6,
    };
  }

  return pose;
}

function buildMouthNodes(mouth: MouthShape, headR: number, sw: number): SvgNode[] {
  const my = headR * 0.34;
  const stroke = Math.max(2.2, sw * 0.62);
  if (mouth === 'closed') {
    return [
      {
        tag: 'path',
        attrs: {
          d: `M ${-headR * 0.16} ${my} L ${headR * 0.16} ${my}`,
          stroke: RIG_STYLE.ink,
          'stroke-width': stroke,
          'stroke-linecap': 'round',
          fill: 'none',
        },
      },
    ];
  }
  if (mouth === 'talk_o') {
    return [
      {
        tag: 'ellipse',
        attrs: {
          cx: 0,
          cy: my + 1,
          rx: headR * 0.13,
          ry: headR * 0.15,
          fill: '#3f2220',
          stroke: RIG_STYLE.ink,
          'stroke-width': Math.max(2, stroke * 0.85),
        },
      },
    ];
  }
  if (mouth === 'talk_wide') {
    return [
      {
        tag: 'path',
        attrs: {
          d: `M ${-headR * 0.24} ${my - 2} Q 0 ${my + headR * 0.34} ${headR * 0.24} ${my - 2} Q 0 ${my + headR * 0.05} ${-headR * 0.24} ${my - 2} Z`,
          fill: '#47211e',
          stroke: RIG_STYLE.ink,
          'stroke-width': Math.max(2, stroke * 0.85),
          'stroke-linejoin': 'round',
        },
      },
      {
        tag: 'path',
        attrs: {
          d: `M ${-headR * 0.11} ${my + headR * 0.14} Q 0 ${my + headR * 0.08} ${headR * 0.11} ${my + headR * 0.14}`,
          stroke: '#d96b62',
          'stroke-width': Math.max(2, stroke * 0.8),
          'stroke-linecap': 'round',
          fill: 'none',
        },
      },
    ];
  }
  return [
    {
      tag: 'path',
      attrs: {
        d: `M ${-headR * 0.22} ${my - 2} Q 0 ${my + headR * 0.22} ${headR * 0.22} ${my - 2}`,
        stroke: RIG_STYLE.ink,
        'stroke-width': stroke,
        'stroke-linecap': 'round',
        fill: 'none',
      },
    },
  ];
}

function buildEyesNodes(
  headR: number,
  isBlinking: boolean,
  mood: RigPose['eyebrowMood'],
  sw: number,
  eyebrowColor?: string,
): SvgNode[] {
  const eyeY = -headR * 0.08;
  const dx = headR * 0.28;
  const nodes: SvgNode[] = [];
  const browColor = eyebrowColor || RIG_STYLE.ink;
  const eyeStroke = Math.max(2.0, sw * 0.52);

  // Blush rosy cheeks for blush / happy / laughing
  if (mood === 'blush' || mood === 'laughing') {
    for (const side of [-1, 1]) {
      nodes.push({
        tag: 'ellipse',
        attrs: {
          cx: side * headR * 0.44,
          cy: headR * 0.14,
          rx: headR * 0.14,
          ry: headR * 0.08,
          fill: mood === 'blush' ? '#F43F5E' : '#FB7185',
          opacity: mood === 'blush' ? 0.52 : 0.3,
        },
      });
    }
  }

  for (const side of [-1, 1]) {
    const ex = side * dx;
    if (mood === 'dizzy') {
      // X eyes for dizzy / knockout
      const er = headR * 0.11;
      nodes.push({
        tag: 'path',
        attrs: {
          d: `M ${ex - er} ${eyeY - er} L ${ex + er} ${eyeY + er} M ${ex + er} ${eyeY - er} L ${ex - er} ${eyeY + er}`,
          stroke: RIG_STYLE.ink,
          'stroke-width': eyeStroke,
          'stroke-linecap': 'round',
        },
      });
    } else if (mood === 'sleepy' || isBlinking) {
      nodes.push({
        tag: 'path',
        attrs: {
          d: `M ${ex - headR * 0.12} ${eyeY} Q ${ex} ${eyeY + (mood === 'sleepy' ? 5 : 0)} ${ex + headR * 0.12} ${eyeY}`,
          stroke: RIG_STYLE.ink,
          'stroke-width': eyeStroke,
          'stroke-linecap': 'round',
          fill: 'none',
        },
      });
    } else if (mood === 'laughing' || mood === 'happy' || mood === 'proud') {
      if (mood === 'laughing') {
        nodes.push({
          tag: 'path',
          attrs: {
            d: `M ${ex - headR * 0.13} ${eyeY + 3} Q ${ex} ${eyeY - 8} ${ex + headR * 0.13} ${eyeY + 3}`,
            stroke: RIG_STYLE.ink,
            'stroke-width': eyeStroke,
            'stroke-linecap': 'round',
            fill: 'none',
          },
        });
      } else {
        nodes.push({
          tag: 'circle',
          attrs: { cx: ex, cy: eyeY, r: Math.max(2.6, headR * 0.095), fill: RIG_STYLE.ink },
        });
        nodes.push({
          tag: 'circle',
          attrs: { cx: ex - 1, cy: eyeY - 1, r: Math.max(0.9, headR * 0.03), fill: '#ffffff', opacity: 0.85 },
        });
      }
    } else if (mood === 'surprised' || mood === 'terrified' || mood === 'raised') {
      nodes.push({
        tag: 'circle',
        attrs: {
          cx: ex,
          cy: eyeY,
          r: Math.max(3.6, headR * 0.13),
          fill: '#ffffff',
          stroke: RIG_STYLE.ink,
          'stroke-width': eyeStroke * 0.85,
        },
      });
      nodes.push({
        tag: 'circle',
        attrs: {
          cx: ex,
          cy: eyeY,
          r: Math.max(1.8, headR * (mood === 'terrified' ? 0.04 : 0.06)),
          fill: RIG_STYLE.ink,
        },
      });
    } else if (mood === 'crying') {
      nodes.push({
        tag: 'circle',
        attrs: { cx: ex, cy: eyeY, r: Math.max(2.8, headR * 0.1), fill: RIG_STYLE.ink },
      });
      nodes.push({
        tag: 'circle',
        attrs: { cx: ex - 1.5, cy: eyeY - 1.5, r: Math.max(1.4, headR * 0.042), fill: '#e0f2fe' },
      });
      nodes.push({
        tag: 'ellipse',
        attrs: { cx: ex + side * 2, cy: eyeY + headR * 0.18, rx: headR * 0.045, ry: headR * 0.08, fill: '#38bdf8' },
      });
    } else if (mood === 'angry' || mood === 'evil') {
      // Narrowed fierce eye with bright glint
      nodes.push({
        tag: 'path',
        attrs: {
          d: `M ${ex - side * headR * 0.12} ${eyeY - 2} L ${ex + side * headR * 0.12} ${eyeY + 3} Q ${ex} ${eyeY + 7} ${ex - side * headR * 0.12} ${eyeY - 2} Z`,
          fill: mood === 'evil' ? '#dc2626' : RIG_STYLE.ink,
        },
      });
    } else {
      nodes.push({
        tag: 'circle',
        attrs: { cx: ex, cy: eyeY, r: Math.max(2.6, headR * 0.095), fill: RIG_STYLE.ink },
      });
      nodes.push({
        tag: 'circle',
        attrs: { cx: ex - 1, cy: eyeY - 1, r: Math.max(0.8, headR * 0.025), fill: '#ffffff', opacity: 0.75 },
      });
    }

    if (mood !== 'neutral' || eyebrowColor) {
      const browY = eyeY - headR * 0.28;
      let d = `M ${ex - headR * 0.14} ${browY} Q ${ex} ${browY - 2} ${ex + headR * 0.14} ${browY}`;
      if (mood === 'happy' || mood === 'laughing' || mood === 'blush' || mood === 'proud') {
        d = `M ${ex - headR * 0.13} ${browY - 1} Q ${ex} ${browY - 6} ${ex + headR * 0.13} ${browY - 1}`;
      } else if (mood === 'focused') {
        d = `M ${ex - side * headR * 0.13} ${browY - 1} L ${ex + side * headR * 0.13} ${browY + 3}`;
      } else if (mood === 'angry' || mood === 'evil') {
        d = `M ${ex - side * headR * 0.15} ${browY - 4} L ${ex + side * headR * 0.14} ${browY + 6}`;
      } else if (mood === 'sad' || mood === 'crying' || mood === 'concerned') {
        d = `M ${ex - side * headR * 0.14} ${browY + 4} L ${ex + side * headR * 0.14} ${browY - 4}`;
      } else if (mood === 'confused') {
        d = side === -1
          ? `M ${ex - headR * 0.14} ${browY + 2} L ${ex + headR * 0.14} ${browY - 2}`
          : `M ${ex - headR * 0.14} ${browY - 7} Q ${ex} ${browY - 12} ${ex + headR * 0.14} ${browY - 4}`;
      } else if (mood === 'smirk') {
        d = side === 1
          ? `M ${ex - headR * 0.13} ${browY - 5} L ${ex + headR * 0.13} ${browY - 1}`
          : `M ${ex - headR * 0.13} ${browY + 1} L ${ex + headR * 0.13} ${browY + 1}`;
      } else if (mood === 'raised' || mood === 'surprised' || mood === 'terrified') {
        d = `M ${ex - headR * 0.13} ${browY - 4} Q ${ex} ${browY - 11} ${ex + headR * 0.13} ${browY - 4}`;
      } else if (mood === 'sleepy') {
        d = `M ${ex - headR * 0.12} ${browY + 2} L ${ex + headR * 0.12} ${browY + 2}`;
      }
      nodes.push({
        tag: 'path',
        attrs: {
          d,
          stroke: browColor,
          'stroke-width': Math.max(eyebrowColor ? 3.2 : 1.9, sw * (eyebrowColor ? 0.68 : 0.46)),
          'stroke-linecap': 'round',
          fill: 'none',
        },
      });
    }
  }
  return nodes;
}

function buildLimbNode(params: {
  id: string;
  anchorX: number;
  anchorY: number;
  upperAngle: number;
  elbowAngle: number;
  len1: number;
  len2: number;
  strokeWidth: number;
  isLeg?: boolean;
  footDir?: number;
  propNodes?: SvgNode[];
}): SvgNode {
  const {
    id,
    anchorX,
    anchorY,
    upperAngle,
    elbowAngle,
    len1,
    len2,
    strokeWidth,
    isLeg,
    footDir = 1,
    propNodes,
  } = params;

  const endNode: SvgNode = isLeg
    ? {
        tag: 'ellipse',
        attrs: {
          id: `${id}_foot`,
          cx: footDir * 5,
          cy: len2,
          rx: 9.5,
          ry: 5.5,
          fill: RIG_STYLE.limb,
        },
      }
    : {
        tag: 'circle',
        attrs: {
          id: `${id}_hand`,
          cx: 0,
          cy: len2,
          r: Math.max(4.4, strokeWidth * 1.05),
          fill: RIG_STYLE.headFill,
          stroke: RIG_STYLE.ink,
          'stroke-width': Math.max(2, strokeWidth * 0.52),
        },
      };

  return {
    tag: 'g',
    attrs: {
      id,
      transform: `translate(${anchorX.toFixed(1)}, ${anchorY.toFixed(1)}) rotate(${upperAngle.toFixed(1)})`,
    },
    children: [
      {
        tag: 'line',
        attrs: {
          id: `${id}_${isLeg ? 'thigh' : 'upper_arm'}`,
          x1: 0,
          y1: 0,
          x2: 0,
          y2: len1,
          stroke: RIG_STYLE.limb,
          'stroke-width': strokeWidth * (isLeg ? 1.1 : 0.96),
          'stroke-linecap': 'round',
        },
      },
      {
        tag: 'g',
        attrs: {
          id: `${id}_${isLeg ? 'knee_pivot' : 'elbow_pivot'}`,
          transform: `translate(0, ${len1.toFixed(1)}) rotate(${elbowAngle.toFixed(1)})`,
        },
        children: [
          {
            tag: 'line',
            attrs: {
              id: `${id}_${isLeg ? 'shin' : 'forearm'}`,
              x1: 0,
              y1: 0,
              x2: 0,
              y2: len2,
              stroke: RIG_STYLE.limb,
              'stroke-width': strokeWidth * (isLeg ? 1.02 : 0.92),
              'stroke-linecap': 'round',
            },
          },
          endNode,
          ...(propNodes && propNodes.length > 0
            ? [
                {
                  tag: 'g' as const,
                  attrs: {
                    id: `${id}_prop`,
                    transform: `translate(0, ${len2.toFixed(1)})`,
                  },
                  children: propNodes,
                },
              ]
            : []),
        ],
      },
    ],
  };
}

/** Build the complete deterministic articulated SVG tree for a Village Cast character */
export function buildRigSvgNode(
  def: VillageRigDef,
  state: RigState = {},
  uidPrefix = def.id,
): SvgNode {
  const timeSec = state.timeSec ?? 0;
  const mode: RigActionMode = state.mode ?? 'action';
  const geom = getRigGeometry(def);
  const pose = getBasePose(def, timeSec, state);
  const uid = uidPrefix.replace(/[^a-zA-Z0-9_-]/g, '');
  const rawLayers = def.buildLayers(geom, pose, timeSec, uid);
  // Keep outfit identity (torsoOverlay, hat, faceOverlay, scarf) while suppressing static
  // scene-blocking props (bread basket, bicycle, envelopes, etc.) during explicit action poses.
  const isActionOverride = mode !== 'action';
  const layers = isActionOverride
    ? {
        ...rawLayers,
        frontProp: undefined,
        leftHandProp: undefined,
        rightHandProp: undefined,
        backProp: rawLayers.backProp?.filter((node) => node.attrs?.id === 'scarf'),
      }
    : rawLayers;
  const sw = geom.strokeWeight;

  const headCenterY = geom.shoulderY - geom.headR * 1.02 + pose.headBobY;
  const shoulderOffset = geom.torsoWidth * 0.44;
  const hipOffset = geom.torsoWidth * 0.24;

  const scaleVal = state.scale ?? 1;
  const transforms: string[] = [];
  if (state.flipX) {
    transforms.push(`translate(${(geom.cx * 2).toFixed(1)}, 0) scale(-1, 1)`);
  }
  if (scaleVal !== 1) {
    transforms.push(
      `translate(${geom.cx.toFixed(1)}, ${geom.baselineY}) scale(${scaleVal.toFixed(3)}) translate(${(-geom.cx).toFixed(1)}, ${-geom.baselineY})`,
    );
  }
  const rootTransform = transforms.join(' ') || undefined;

  const defsNode: SvgNode = {
    tag: 'defs',
    children: [
      {
        tag: 'radialGradient',
        attrs: { id: `${uid}_head_grad`, cx: '38%', cy: '32%', r: '68%' },
        children: [
          { tag: 'stop', attrs: { offset: '0%', 'stop-color': RIG_STYLE.headFill } },
          { tag: 'stop', attrs: { offset: '100%', 'stop-color': RIG_STYLE.headShade } },
        ],
      },
      {
        tag: 'linearGradient',
        attrs: { id: `${uid}_torso_grad`, x1: '0%', y1: '0%', x2: '100%', y2: '0%' },
        children: [
          { tag: 'stop', attrs: { offset: '0%', 'stop-color': RIG_STYLE.torsoFill } },
          { tag: 'stop', attrs: { offset: '72%', 'stop-color': RIG_STYLE.torsoFill } },
          { tag: 'stop', attrs: { offset: '100%', 'stop-color': RIG_STYLE.torsoShade } },
        ],
      },
    ],
  };

  const torsoGroup: SvgNode = {
    tag: 'g',
    attrs: {
      id: 'torso',
      transform: `translate(${geom.cx.toFixed(1)}, ${geom.hipY.toFixed(1)}) rotate(${pose.torsoTilt.toFixed(1)}) translate(${(-geom.cx).toFixed(1)}, ${(-geom.hipY).toFixed(1)})`,
    },
    children: [
      buildLimbNode({
        id: 'left_arm',
        anchorX: geom.cx - shoulderOffset,
        anchorY: geom.shoulderY + 6,
        upperAngle: pose.leftArm.upper,
        elbowAngle: pose.leftArm.elbow,
        len1: geom.upperArmLen,
        len2: geom.forearmLen,
        strokeWidth: sw,
        propNodes: layers.leftHandProp,
      }),
      {
        tag: 'rect',
        attrs: {
          id: 'torso_capsule',
          x: geom.cx - geom.torsoWidth / 2,
          y: geom.shoulderY - 4,
          width: geom.torsoWidth,
          height: geom.torsoHeight,
          rx: geom.torsoWidth / 2,
          ry: geom.torsoWidth / 2,
          fill: `url(#${uid}_torso_grad)`,
          stroke: RIG_STYLE.ink,
          'stroke-width': sw * 0.9,
          'stroke-linejoin': 'round',
        },
      },
      ...(layers.torsoOverlay || []),
      {
        tag: 'g',
        attrs: {
          id: 'head',
          transform: `translate(${geom.cx.toFixed(1)}, ${headCenterY.toFixed(1)}) rotate(${pose.headTilt.toFixed(1)})`,
        },
        children: [
          {
            tag: 'circle',
            attrs: {
              cx: 0,
              cy: 0,
              r: geom.headR,
              fill: `url(#${uid}_head_grad)`,
              stroke: RIG_STYLE.ink,
              'stroke-width': sw * 0.92,
            },
          },
          {
            tag: 'g',
            attrs: { id: 'eyes' },
            children: buildEyesNodes(geom.headR, pose.isBlinking, pose.eyebrowMood, sw, pose.eyebrowColor),
          },
          {
            tag: 'g',
            attrs: { id: 'mouth' },
            children: buildMouthNodes(pose.mouth, geom.headR, sw),
          },
          ...(layers.faceOverlay || []),
          {
            tag: 'g',
            attrs: { id: 'hat' },
            children: layers.hat || [],
          },
        ],
      },
      buildLimbNode({
        id: 'right_arm',
        anchorX: geom.cx + shoulderOffset,
        anchorY: geom.shoulderY + 6,
        upperAngle: pose.rightArm.upper,
        elbowAngle: pose.rightArm.elbow,
        len1: geom.upperArmLen,
        len2: geom.forearmLen,
        strokeWidth: sw,
        propNodes: layers.rightHandProp,
      }),
    ],
  };

  const rootChildren: Array<SvgNode | false | null | undefined> = [
    ...(layers.backProp || []),
    buildLimbNode({
      id: 'left_leg',
      anchorX: geom.cx - hipOffset,
      anchorY: geom.hipY,
      upperAngle: pose.leftLeg.upper,
      elbowAngle: pose.leftLeg.elbow,
      len1: geom.thighLen,
      len2: geom.shinLen,
      strokeWidth: sw,
      isLeg: true,
      footDir: 0.7,
    }),
    buildLimbNode({
      id: 'right_leg',
      anchorX: geom.cx + hipOffset,
      anchorY: geom.hipY,
      upperAngle: pose.rightLeg.upper,
      elbowAngle: pose.rightLeg.elbow,
      len1: geom.thighLen,
      len2: geom.shinLen,
      strokeWidth: sw,
      isLeg: true,
      footDir: 1,
    }),
    torsoGroup,
    ...(layers.frontProp || []),
    ...(state.vfx && state.vfx.length > 0
      ? buildComicVfxSvgNodes(state.vfx, geom.cx, headCenterY, geom.headR, timeSec)
      : []),
  ];

  return {
    tag: 'g',
    attrs: {
      id: 'rig_wrapper',
      transform: rootTransform,
    },
    children: [
      defsNode,
      state.showBaselineGuide
        ? {
            tag: 'line',
            attrs: {
              x1: 8,
              y1: geom.baselineY,
              x2: geom.viewBoxWidth - 8,
              y2: geom.baselineY,
              stroke: 'rgba(229, 160, 13, 0.65)',
              'stroke-width': 1.8,
              'stroke-dasharray': '5 4',
            },
          }
        : null,
      state.showShadow !== false
        ? {
            tag: 'ellipse',
            attrs: {
              id: 'ground_shadow',
              cx: geom.cx + (geom.shadowOffsetX ?? 0) + pose.walkX * 0.4,
              cy: geom.baselineY + 1,
              rx: geom.shadowRx,
              ry: 8.5,
              fill: RIG_STYLE.shadow,
            },
          }
        : null,
      {
        tag: 'g',
        attrs: {
          id: 'root',
          transform: `translate(${pose.walkX.toFixed(1)}, ${pose.bobY.toFixed(1)})`,
        },
        children: rootChildren,
      },
    ],
  };
}

function escapeXmlAttr(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function serializeSvgNode(node: SvgNode | null | undefined | false): string {
  if (!node) return '';
  const attrParts: string[] = [];
  if (node.attrs) {
    for (const [k, v] of Object.entries(node.attrs)) {
      if (v === undefined || v === null || v === false) continue;
      attrParts.push(`${k}="${escapeXmlAttr(String(v))}"`);
    }
  }
  const attrStr = attrParts.length ? ` ${attrParts.join(' ')}` : '';
  const children = (node.children || []).map((c) => serializeSvgNode(c)).join('');
  if (!children) return `<${node.tag}${attrStr}/>`;
  return `<${node.tag}${attrStr}>${children}</${node.tag}>`;
}

export function serializeRigSvg(
  def: VillageRigDef,
  state: RigState = {},
  uidPrefix = def.id,
  rasterScale = 2,
): string {
  const geom = getRigGeometry(def);
  const tree = buildRigSvgNode(def, state, uidPrefix);
  const outW = Math.round(geom.viewBoxWidth * rasterScale);
  const outH = Math.round(geom.viewBoxHeight * rasterScale);
  return `<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${geom.viewBoxWidth} ${geom.viewBoxHeight}" width="${outW}" height="${outH}" stroke-linecap="round" stroke-linejoin="round">${serializeSvgNode(tree)}</svg>`;
}

/** Export a crisp 2x transparent PNG of a single deterministic rig pose */
export async function exportRigTransparentPng(
  def: VillageRigDef,
  state: RigState = {},
  scaleFactor = 3,
): Promise<Blob> {
  const geom = getRigGeometry(def);
  const svgXml = serializeRigSvg(def, { ...state, showBaselineGuide: false });
  const svgUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgXml)}`;
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to rasterize SVG rig.'));
    el.src = svgUrl;
  });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(geom.viewBoxWidth * scaleFactor);
  canvas.height = Math.round(geom.viewBoxHeight * scaleFactor);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to create offscreen canvas.');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('PNG export failed.'));
    }, 'image/png');
  });
}

function attrKeyToReact(key: string): string {
  if (key === 'stroke-width') return 'strokeWidth';
  if (key === 'stroke-linecap') return 'strokeLinecap';
  if (key === 'stroke-linejoin') return 'strokeLinejoin';
  if (key === 'stroke-dasharray') return 'strokeDasharray';
  if (key === 'stop-color') return 'stopColor';
  if (key === 'stop-opacity') return 'stopOpacity';
  if (key === 'fill-opacity') return 'fillOpacity';
  if (key === 'fill-rule') return 'fillRule';
  if (key === 'clip-rule') return 'clipRule';
  return key;
}

function renderSvgNodeReact(node: SvgNode | null | undefined | false, key: string): React.ReactNode {
  if (!node) return null;
  const props: Record<string, unknown> = { key };
  if (node.attrs) {
    for (const [k, v] of Object.entries(node.attrs)) {
      if (v === undefined || v === null || v === false) continue;
      props[attrKeyToReact(k)] = v;
    }
  }
  const kids = (node.children || []).map((c, idx) => renderSvgNodeReact(c, `${key}_${idx}`));
  return React.createElement(node.tag, props, kids.length > 0 ? kids : undefined);
}

export interface RigCharacterProps extends RigState {
  rig: VillageRigDef;
  className?: string;
  title?: string;
  instanceId?: string;
}

export function RigCharacter({
  rig,
  className,
  title,
  instanceId,
  ...state
}: RigCharacterProps) {
  const geom = getRigGeometry(rig);
  const tree = buildRigSvgNode(rig, state, instanceId || rig.id);
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${geom.viewBoxWidth} ${geom.viewBoxHeight}`}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      role="img"
      aria-label={title || rig.name}
    >
      {title ? <title>{title}</title> : null}
      {renderSvgNodeReact(tree, rig.id)}
    </svg>
  );
}
