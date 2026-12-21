import type { StickmanPose } from '../shared/types.ts';

export interface Vec2 {
  x: number;
  y: number;
}

/** Coordinates relative to stickman hip at (0, 0), height scale = 1.0 (~280px logical tall) */
export interface Skeleton {
  hip: Vec2;
  shoulder: Vec2;
  head: Vec2;
  elbowL: Vec2;
  handL: Vec2;
  elbowR: Vec2;
  handR: Vec2;
  kneeL: Vec2;
  footL: Vec2;
  kneeR: Vec2;
  footR: Vec2;
  headTilt: number;
}

const BASE_POSES: Record<StickmanPose, Skeleton> = {
  idle: {
    hip: { x: 0, y: 0 },
    shoulder: { x: 0, y: -0.44 },
    head: { x: 0, y: -0.66 },
    elbowL: { x: -0.17, y: -0.22 },
    handL: { x: -0.19, y: -0.01 },
    elbowR: { x: 0.17, y: -0.22 },
    handR: { x: 0.19, y: -0.01 },
    kneeL: { x: -0.09, y: 0.25 },
    footL: { x: -0.11, y: 0.5 },
    kneeR: { x: 0.09, y: 0.25 },
    footR: { x: 0.11, y: 0.5 },
    headTilt: 0,
  },
  happy: {
    hip: { x: 0, y: -0.02 },
    shoulder: { x: 0, y: -0.46 },
    head: { x: 0, y: -0.69 },
    elbowL: { x: -0.24, y: -0.34 },
    handL: { x: -0.33, y: -0.52 },
    elbowR: { x: 0.24, y: -0.34 },
    handR: { x: 0.33, y: -0.52 },
    kneeL: { x: -0.11, y: 0.23 },
    footL: { x: -0.15, y: 0.49 },
    kneeR: { x: 0.11, y: 0.23 },
    footR: { x: 0.15, y: 0.49 },
    headTilt: -0.04,
  },
  thinking: {
    hip: { x: -0.01, y: 0 },
    shoulder: { x: 0.02, y: -0.44 },
    head: { x: 0.04, y: -0.66 },
    elbowL: { x: -0.16, y: -0.24 },
    handL: { x: 0.04, y: -0.18 },
    elbowR: { x: 0.22, y: -0.34 },
    handR: { x: 0.11, y: -0.56 },
    kneeL: { x: -0.08, y: 0.25 },
    footL: { x: -0.1, y: 0.5 },
    kneeR: { x: 0.09, y: 0.25 },
    footR: { x: 0.12, y: 0.5 },
    headTilt: 0.14,
  },
  shocked: {
    hip: { x: -0.04, y: 0.03 },
    shoulder: { x: -0.08, y: -0.4 },
    head: { x: -0.1, y: -0.63 },
    elbowL: { x: -0.3, y: -0.42 },
    handL: { x: -0.36, y: -0.62 },
    elbowR: { x: 0.22, y: -0.42 },
    handR: { x: 0.28, y: -0.62 },
    kneeL: { x: -0.16, y: 0.25 },
    footL: { x: -0.2, y: 0.5 },
    kneeR: { x: 0.1, y: 0.27 },
    footR: { x: 0.17, y: 0.5 },
    headTilt: -0.1,
  },
  pointing: {
    hip: { x: -0.01, y: 0 },
    shoulder: { x: 0.03, y: -0.44 },
    head: { x: 0.04, y: -0.66 },
    elbowL: { x: -0.17, y: -0.22 },
    handL: { x: -0.2, y: -0.02 },
    elbowR: { x: 0.27, y: -0.43 },
    handR: { x: 0.5, y: -0.49 },
    kneeL: { x: -0.1, y: 0.25 },
    footL: { x: -0.12, y: 0.5 },
    kneeR: { x: 0.12, y: 0.25 },
    footR: { x: 0.16, y: 0.5 },
    headTilt: 0.06,
  },
  running: {
    hip: { x: 0.02, y: -0.02 },
    shoulder: { x: 0.12, y: -0.43 },
    head: { x: 0.18, y: -0.64 },
    elbowL: { x: -0.12, y: -0.3 },
    handL: { x: -0.28, y: -0.16 },
    elbowR: { x: 0.3, y: -0.32 },
    handR: { x: 0.42, y: -0.46 },
    kneeL: { x: -0.16, y: 0.22 },
    footL: { x: -0.32, y: 0.43 },
    kneeR: { x: 0.22, y: 0.18 },
    footR: { x: 0.28, y: 0.44 },
    headTilt: 0.1,
  },
  explaining: {
    hip: { x: 0, y: 0 },
    shoulder: { x: 0.01, y: -0.44 },
    head: { x: 0.02, y: -0.66 },
    elbowL: { x: -0.2, y: -0.28 },
    handL: { x: -0.31, y: -0.36 },
    elbowR: { x: 0.24, y: -0.28 },
    handR: { x: 0.36, y: -0.35 },
    kneeL: { x: -0.09, y: 0.25 },
    footL: { x: -0.11, y: 0.5 },
    kneeR: { x: 0.1, y: 0.25 },
    footR: { x: 0.12, y: 0.5 },
    headTilt: 0.03,
  },
  celebrating: {
    hip: { x: 0, y: -0.05 },
    shoulder: { x: 0, y: -0.49 },
    head: { x: 0, y: -0.72 },
    elbowL: { x: -0.26, y: -0.58 },
    handL: { x: -0.34, y: -0.82 },
    elbowR: { x: 0.26, y: -0.58 },
    handR: { x: 0.34, y: -0.82 },
    kneeL: { x: -0.14, y: 0.21 },
    footL: { x: -0.19, y: 0.47 },
    kneeR: { x: 0.14, y: 0.21 },
    footR: { x: 0.19, y: 0.47 },
    headTilt: 0,
  },
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpVec(a: Vec2, b: Vec2, t: number): Vec2 {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

export function getAnimatedSkeleton(
  prevPose: StickmanPose,
  pose: StickmanPose,
  sceneTimeSec: number,
  isSpeaking: boolean,
): Skeleton {
  const a = BASE_POSES[prevPose] || BASE_POSES.idle;
  const b = BASE_POSES[pose] || BASE_POSES.idle;
  const blend = easeOutCubic(sceneTimeSec / 0.48);

  const s: Skeleton = {
    hip: lerpVec(a.hip, b.hip, blend),
    shoulder: lerpVec(a.shoulder, b.shoulder, blend),
    head: lerpVec(a.head, b.head, blend),
    elbowL: lerpVec(a.elbowL, b.elbowL, blend),
    handL: lerpVec(a.handL, b.handL, blend),
    elbowR: lerpVec(a.elbowR, b.elbowR, blend),
    handR: lerpVec(a.handR, b.handR, blend),
    kneeL: lerpVec(a.kneeL, b.kneeL, blend),
    footL: lerpVec(a.footL, b.footL, blend),
    kneeR: lerpVec(a.kneeR, b.kneeR, blend),
    footR: lerpVec(a.footR, b.footR, blend),
    headTilt: lerp(a.headTilt, b.headTilt, blend),
  };

  // Continuous breathing motion
  const breath = Math.sin(sceneTimeSec * 2.4) * 0.01;
  s.shoulder.y += breath;
  s.head.y += breath * 1.1;

  // Pose-specific alive micro-animation
  if (pose === 'running') {
    const phase = sceneTimeSec * 10.5;
    const stride = Math.sin(phase);
    const bounce = Math.abs(Math.cos(phase)) * -0.045;
    s.hip.y += bounce;
    s.shoulder.y += bounce;
    s.head.y += bounce;

    s.kneeL.x = stride * 0.16;
    s.footL.x = stride * 0.28;
    s.footL.y = 0.48 - Math.max(0, -stride) * 0.12;

    s.kneeR.x = -stride * 0.16;
    s.footR.x = -stride * 0.28;
    s.footR.y = 0.48 - Math.max(0, stride) * 0.12;

    s.elbowL.x = -stride * 0.14;
    s.handL.x = -stride * 0.3;
    s.handL.y = -0.24 - Math.max(0, -stride) * 0.14;

    s.elbowR.x = 0.08 + stride * 0.14;
    s.handR.x = 0.12 + stride * 0.28;
    s.handR.y = -0.24 - Math.max(0, stride) * 0.14;
  } else if (pose === 'celebrating') {
    const jump = Math.abs(Math.sin(sceneTimeSec * 5.2)) * -0.07;
    s.hip.y += jump;
    s.shoulder.y += jump;
    s.head.y += jump;
    s.elbowL.y += jump;
    s.handL.y += jump + Math.sin(sceneTimeSec * 10.4) * 0.03;
    s.elbowR.y += jump;
    s.handR.y += jump + Math.cos(sceneTimeSec * 10.4) * 0.03;
    s.kneeL.y += jump * 0.6;
    s.kneeR.y += jump * 0.6;
    s.footL.y += jump * 0.45;
    s.footR.y += jump * 0.45;
  } else if (pose === 'explaining') {
    const g = Math.sin(sceneTimeSec * (isSpeaking ? 6.0 : 2.6));
    s.handL.y += g * 0.04;
    s.handR.y -= g * 0.04;
    s.handR.x += Math.cos(sceneTimeSec * 3.1) * 0.025;
  } else if (pose === 'pointing') {
    const pulse = Math.sin(sceneTimeSec * 4.0) * 0.025;
    s.handR.x += pulse;
    s.handR.y += pulse * 0.4;
  } else if (pose === 'thinking') {
    s.headTilt += Math.sin(sceneTimeSec * 2.0) * 0.04;
    s.handR.y += Math.sin(sceneTimeSec * 3.5) * 0.01;
  } else if (pose === 'shocked') {
    const tremor = Math.sin(sceneTimeSec * 22) * 0.008;
    s.shoulder.x += tremor;
    s.head.x += tremor * 1.2;
    s.handL.y += Math.sin(sceneTimeSec * 14) * 0.012;
    s.handR.y += Math.cos(sceneTimeSec * 14) * 0.012;
  } else if (isSpeaking) {
    // Subtle conversational hand bobbing while narrating
    s.handR.y += Math.sin(sceneTimeSec * 5.2) * 0.02;
    s.handL.y += Math.cos(sceneTimeSec * 4.1) * 0.016;
  }

  return s;
}
