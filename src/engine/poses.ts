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

export const BASE_POSES: Record<StickmanPose, Skeleton> = {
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
  walking: {
    hip: { x: 0, y: 0 },
    shoulder: { x: 0.04, y: -0.44 },
    head: { x: 0.06, y: -0.66 },
    elbowL: { x: -0.14, y: -0.23 },
    handL: { x: -0.18, y: -0.05 },
    elbowR: { x: 0.16, y: -0.23 },
    handR: { x: 0.2, y: -0.05 },
    kneeL: { x: -0.08, y: 0.24 },
    footL: { x: -0.14, y: 0.49 },
    kneeR: { x: 0.1, y: 0.24 },
    footR: { x: 0.14, y: 0.49 },
    headTilt: 0.03,
  },
  sitting: {
    hip: { x: -0.02, y: 0.16 },
    shoulder: { x: -0.04, y: -0.26 },
    head: { x: -0.03, y: -0.48 },
    elbowL: { x: -0.12, y: -0.06 },
    handL: { x: 0.08, y: 0.06 },
    elbowR: { x: 0.1, y: -0.05 },
    handR: { x: 0.22, y: 0.08 },
    kneeL: { x: 0.21, y: 0.16 },
    footL: { x: 0.22, y: 0.44 },
    kneeR: { x: 0.26, y: 0.18 },
    footR: { x: 0.28, y: 0.45 },
    headTilt: 0.04,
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
  sad: {
    hip: { x: 0, y: 0.02 },
    shoulder: { x: 0.03, y: -0.39 },
    head: { x: 0.08, y: -0.58 },
    elbowL: { x: -0.12, y: -0.18 },
    handL: { x: -0.1, y: 0.02 },
    elbowR: { x: 0.14, y: -0.18 },
    handR: { x: 0.13, y: 0.01 },
    kneeL: { x: -0.08, y: 0.26 },
    footL: { x: -0.09, y: 0.5 },
    kneeR: { x: 0.08, y: 0.26 },
    footR: { x: 0.09, y: 0.5 },
    headTilt: 0.2,
  },
  angry: {
    hip: { x: 0, y: 0.01 },
    shoulder: { x: 0.05, y: -0.42 },
    head: { x: 0.09, y: -0.63 },
    elbowL: { x: -0.28, y: -0.28 },
    handL: { x: -0.16, y: -0.1 },
    elbowR: { x: 0.3, y: -0.3 },
    handR: { x: 0.18, y: -0.12 },
    kneeL: { x: -0.15, y: 0.24 },
    footL: { x: -0.2, y: 0.5 },
    kneeR: { x: 0.16, y: 0.24 },
    footR: { x: 0.22, y: 0.5 },
    headTilt: -0.08,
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

  // ── Energy & Comedy ────────────────────────────────────────────────────────
  dance: {
    hip: { x: 0.03, y: 0.02 },
    shoulder: { x: -0.04, y: -0.42 },
    head: { x: -0.02, y: -0.65 },
    elbowL: { x: -0.24, y: -0.46 },
    handL: { x: -0.32, y: -0.66 },
    elbowR: { x: 0.22, y: -0.26 },
    handR: { x: 0.36, y: -0.18 },
    kneeL: { x: -0.13, y: 0.25 },
    footL: { x: -0.18, y: 0.49 },
    kneeR: { x: 0.15, y: 0.22 },
    footR: { x: 0.17, y: 0.49 },
    headTilt: -0.08,
  },
  kuthu_dance: {
    hip: { x: 0.05, y: 0.06 },
    shoulder: { x: -0.02, y: -0.38 },
    head: { x: 0.02, y: -0.6 },
    elbowL: { x: -0.28, y: -0.38 },
    handL: { x: -0.16, y: -0.6 },
    elbowR: { x: 0.3, y: -0.36 },
    handR: { x: 0.44, y: -0.56 },
    kneeL: { x: -0.19, y: 0.26 },
    footL: { x: -0.25, y: 0.49 },
    kneeR: { x: 0.21, y: 0.22 },
    footR: { x: 0.23, y: 0.47 },
    headTilt: 0.12,
  },
  laugh: {
    hip: { x: -0.02, y: 0.01 },
    shoulder: { x: -0.08, y: -0.42 },
    head: { x: -0.14, y: -0.64 },
    elbowL: { x: -0.18, y: -0.18 },
    handL: { x: -0.03, y: -0.06 },
    elbowR: { x: 0.18, y: -0.18 },
    handR: { x: 0.04, y: -0.05 },
    kneeL: { x: -0.11, y: 0.25 },
    footL: { x: -0.14, y: 0.5 },
    kneeR: { x: 0.11, y: 0.25 },
    footR: { x: 0.14, y: 0.5 },
    headTilt: -0.24,
  },
  facepalm: {
    hip: { x: 0, y: 0.01 },
    shoulder: { x: 0.02, y: -0.42 },
    head: { x: 0.05, y: -0.63 },
    elbowL: { x: -0.17, y: -0.22 },
    handL: { x: -0.18, y: -0.02 },
    elbowR: { x: 0.2, y: -0.35 },
    handR: { x: 0.08, y: -0.62 },
    kneeL: { x: -0.09, y: 0.25 },
    footL: { x: -0.11, y: 0.5 },
    kneeR: { x: 0.09, y: 0.25 },
    footR: { x: 0.11, y: 0.5 },
    headTilt: 0.18,
  },
  shrug: {
    hip: { x: 0, y: 0 },
    shoulder: { x: 0, y: -0.46 },
    head: { x: 0, y: -0.67 },
    elbowL: { x: -0.22, y: -0.32 },
    handL: { x: -0.34, y: -0.43 },
    elbowR: { x: 0.22, y: -0.32 },
    handR: { x: 0.34, y: -0.43 },
    kneeL: { x: -0.1, y: 0.25 },
    footL: { x: -0.12, y: 0.5 },
    kneeR: { x: 0.1, y: 0.25 },
    footR: { x: 0.12, y: 0.5 },
    headTilt: 0.14,
  },
  applause: {
    hip: { x: 0, y: 0 },
    shoulder: { x: 0.02, y: -0.44 },
    head: { x: 0.03, y: -0.66 },
    elbowL: { x: -0.16, y: -0.26 },
    handL: { x: -0.02, y: -0.36 },
    elbowR: { x: 0.18, y: -0.26 },
    handR: { x: 0.04, y: -0.36 },
    kneeL: { x: -0.09, y: 0.25 },
    footL: { x: -0.11, y: 0.5 },
    kneeR: { x: 0.09, y: 0.25 },
    footR: { x: 0.11, y: 0.5 },
    headTilt: 0.04,
  },

  // ── Action & Fight ─────────────────────────────────────────────────────────
  fight_stance: {
    hip: { x: 0, y: 0.05 },
    shoulder: { x: 0.05, y: -0.37 },
    head: { x: 0.06, y: -0.59 },
    elbowL: { x: -0.15, y: -0.23 },
    handL: { x: 0.14, y: -0.36 },
    elbowR: { x: 0.19, y: -0.22 },
    handR: { x: 0.28, y: -0.42 },
    kneeL: { x: -0.18, y: 0.26 },
    footL: { x: -0.24, y: 0.5 },
    kneeR: { x: 0.19, y: 0.24 },
    footR: { x: 0.26, y: 0.5 },
    headTilt: 0.06,
  },
  punch: {
    hip: { x: 0.04, y: 0.04 },
    shoulder: { x: 0.12, y: -0.38 },
    head: { x: 0.14, y: -0.6 },
    elbowL: { x: -0.14, y: -0.26 },
    handL: { x: -0.04, y: -0.42 },
    elbowR: { x: 0.34, y: -0.39 },
    handR: { x: 0.58, y: -0.39 },
    kneeL: { x: -0.19, y: 0.27 },
    footL: { x: -0.28, y: 0.5 },
    kneeR: { x: 0.2, y: 0.24 },
    footR: { x: 0.27, y: 0.5 },
    headTilt: 0.08,
  },
  kick: {
    hip: { x: -0.02, y: -0.02 },
    shoulder: { x: -0.12, y: -0.42 },
    head: { x: -0.14, y: -0.64 },
    elbowL: { x: -0.26, y: -0.28 },
    handL: { x: -0.34, y: -0.14 },
    elbowR: { x: 0.14, y: -0.32 },
    handR: { x: 0.28, y: -0.42 },
    kneeL: { x: -0.06, y: 0.24 },
    footL: { x: -0.09, y: 0.5 },
    kneeR: { x: 0.26, y: -0.04 },
    footR: { x: 0.52, y: -0.12 },
    headTilt: -0.06,
  },
  slap: {
    hip: { x: 0.03, y: 0.02 },
    shoulder: { x: 0.1, y: -0.4 },
    head: { x: 0.12, y: -0.62 },
    elbowL: { x: -0.18, y: -0.26 },
    handL: { x: -0.24, y: -0.12 },
    elbowR: { x: 0.32, y: -0.46 },
    handR: { x: 0.54, y: -0.5 },
    kneeL: { x: -0.14, y: 0.25 },
    footL: { x: -0.2, y: 0.5 },
    kneeR: { x: 0.16, y: 0.24 },
    footR: { x: 0.24, y: 0.5 },
    headTilt: 0.08,
  },
  dodge: {
    hip: { x: -0.06, y: 0.07 },
    shoulder: { x: -0.22, y: -0.31 },
    head: { x: -0.3, y: -0.52 },
    elbowL: { x: -0.36, y: -0.18 },
    handL: { x: -0.26, y: -0.04 },
    elbowR: { x: -0.02, y: -0.26 },
    handR: { x: 0.14, y: -0.4 },
    kneeL: { x: -0.18, y: 0.27 },
    footL: { x: -0.24, y: 0.5 },
    kneeR: { x: 0.1, y: 0.27 },
    footR: { x: 0.18, y: 0.5 },
    headTilt: -0.26,
  },
  hit_recoil: {
    hip: { x: -0.04, y: 0.04 },
    shoulder: { x: -0.18, y: -0.36 },
    head: { x: -0.28, y: -0.56 },
    elbowL: { x: -0.38, y: -0.34 },
    handL: { x: -0.48, y: -0.48 },
    elbowR: { x: 0.02, y: -0.42 },
    handR: { x: 0.14, y: -0.56 },
    kneeL: { x: -0.15, y: 0.26 },
    footL: { x: -0.2, y: 0.5 },
    kneeR: { x: 0.14, y: 0.24 },
    footR: { x: 0.24, y: 0.46 },
    headTilt: -0.38,
  },
  fall_down: {
    hip: { x: -0.04, y: 0.28 },
    shoulder: { x: -0.3, y: 0.14 },
    head: { x: -0.48, y: 0.02 },
    elbowL: { x: -0.38, y: 0.34 },
    handL: { x: -0.42, y: 0.46 },
    elbowR: { x: -0.24, y: -0.04 },
    handR: { x: -0.12, y: -0.16 },
    kneeL: { x: 0.18, y: 0.2 },
    footL: { x: 0.32, y: 0.36 },
    kneeR: { x: 0.24, y: 0.32 },
    footR: { x: 0.42, y: 0.46 },
    headTilt: -0.55,
  },
  knockout: {
    hip: { x: 0, y: 0.42 },
    shoulder: { x: -0.36, y: 0.42 },
    head: { x: -0.58, y: 0.38 },
    elbowL: { x: -0.4, y: 0.26 },
    handL: { x: -0.5, y: 0.18 },
    elbowR: { x: -0.22, y: 0.5 },
    handR: { x: -0.12, y: 0.5 },
    kneeL: { x: 0.24, y: 0.34 },
    footL: { x: 0.46, y: 0.46 },
    kneeR: { x: 0.28, y: 0.44 },
    footR: { x: 0.52, y: 0.48 },
    headTilt: -1.15,
  },

  // ── Daily / Story ──────────────────────────────────────────────────────────
  jump: {
    hip: { x: 0, y: -0.2 },
    shoulder: { x: 0.02, y: -0.62 },
    head: { x: 0.04, y: -0.84 },
    elbowL: { x: -0.24, y: -0.72 },
    handL: { x: -0.32, y: -0.92 },
    elbowR: { x: 0.26, y: -0.72 },
    handR: { x: 0.34, y: -0.92 },
    kneeL: { x: -0.14, y: 0.02 },
    footL: { x: -0.18, y: 0.22 },
    kneeR: { x: 0.14, y: -0.02 },
    footR: { x: 0.18, y: 0.18 },
    headTilt: -0.05,
  },
  sneak: {
    hip: { x: -0.02, y: 0.1 },
    shoulder: { x: 0.12, y: -0.28 },
    head: { x: 0.22, y: -0.48 },
    elbowL: { x: -0.04, y: -0.12 },
    handL: { x: 0.12, y: -0.08 },
    elbowR: { x: 0.24, y: -0.14 },
    handR: { x: 0.36, y: -0.24 },
    kneeL: { x: -0.12, y: 0.28 },
    footL: { x: -0.18, y: 0.5 },
    kneeR: { x: 0.18, y: 0.26 },
    footR: { x: 0.22, y: 0.48 },
    headTilt: 0.14,
  },
  sleep: {
    hip: { x: -0.02, y: 0.16 },
    shoulder: { x: 0.08, y: -0.24 },
    head: { x: 0.18, y: -0.4 },
    elbowL: { x: -0.08, y: -0.06 },
    handL: { x: 0.12, y: 0.02 },
    elbowR: { x: 0.14, y: -0.04 },
    handR: { x: 0.24, y: 0.04 },
    kneeL: { x: 0.2, y: 0.18 },
    footL: { x: 0.2, y: 0.46 },
    kneeR: { x: 0.25, y: 0.2 },
    footR: { x: 0.26, y: 0.46 },
    headTilt: 0.48,
  },
  bow: {
    hip: { x: -0.04, y: 0.04 },
    shoulder: { x: 0.22, y: -0.28 },
    head: { x: 0.4, y: -0.36 },
    elbowL: { x: 0.16, y: -0.06 },
    handL: { x: 0.12, y: 0.14 },
    elbowR: { x: 0.28, y: -0.08 },
    handR: { x: 0.22, y: 0.12 },
    kneeL: { x: -0.08, y: 0.26 },
    footL: { x: -0.1, y: 0.5 },
    kneeR: { x: 0.08, y: 0.26 },
    footR: { x: 0.1, y: 0.5 },
    headTilt: 0.58,
  },
  cry: {
    hip: { x: 0, y: 0.04 },
    shoulder: { x: 0.02, y: -0.38 },
    head: { x: 0.04, y: -0.58 },
    elbowL: { x: -0.16, y: -0.34 },
    handL: { x: -0.04, y: -0.55 },
    elbowR: { x: 0.18, y: -0.34 },
    handR: { x: 0.08, y: -0.55 },
    kneeL: { x: -0.1, y: 0.26 },
    footL: { x: -0.12, y: 0.5 },
    kneeR: { x: 0.1, y: 0.26 },
    footR: { x: 0.12, y: 0.5 },
    headTilt: 0.26,
  },
  wave: {
    hip: { x: 0, y: 0 },
    shoulder: { x: 0, y: -0.44 },
    head: { x: -0.01, y: -0.66 },
    elbowL: { x: -0.17, y: -0.22 },
    handL: { x: -0.2, y: -0.02 },
    elbowR: { x: 0.26, y: -0.48 },
    handR: { x: 0.36, y: -0.72 },
    kneeL: { x: -0.09, y: 0.25 },
    footL: { x: -0.11, y: 0.5 },
    kneeR: { x: 0.09, y: 0.25 },
    footR: { x: 0.11, y: 0.5 },
    headTilt: 0.08,
  },
  call_phone: {
    hip: { x: 0, y: 0 },
    shoulder: { x: 0.02, y: -0.44 },
    head: { x: 0.02, y: -0.66 },
    elbowL: { x: -0.16, y: -0.22 },
    handL: { x: -0.18, y: -0.04 },
    elbowR: { x: 0.24, y: -0.38 },
    handR: { x: 0.16, y: -0.64 },
    kneeL: { x: -0.09, y: 0.25 },
    footL: { x: -0.11, y: 0.5 },
    kneeR: { x: 0.1, y: 0.25 },
    footR: { x: 0.12, y: 0.5 },
    headTilt: 0.1,
  },
  sip_tea: {
    hip: { x: 0, y: 0 },
    shoulder: { x: 0.01, y: -0.44 },
    head: { x: 0.02, y: -0.66 },
    elbowL: { x: -0.16, y: -0.22 },
    handL: { x: -0.18, y: -0.02 },
    elbowR: { x: 0.24, y: -0.34 },
    handR: { x: 0.14, y: -0.56 },
    kneeL: { x: -0.09, y: 0.25 },
    footL: { x: -0.11, y: 0.5 },
    kneeR: { x: 0.09, y: 0.25 },
    footR: { x: 0.11, y: 0.5 },
    headTilt: -0.08,
  },
  type_work: {
    hip: { x: -0.02, y: 0.12 },
    shoulder: { x: 0.06, y: -0.28 },
    head: { x: 0.12, y: -0.49 },
    elbowL: { x: 0.04, y: -0.1 },
    handL: { x: 0.26, y: -0.12 },
    elbowR: { x: 0.16, y: -0.12 },
    handR: { x: 0.34, y: -0.14 },
    kneeL: { x: 0.18, y: 0.18 },
    footL: { x: 0.19, y: 0.46 },
    kneeR: { x: 0.24, y: 0.2 },
    footR: { x: 0.25, y: 0.47 },
    headTilt: 0.2,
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

function shiftUpperBody(s: Skeleton, dx: number, dy: number): void {
  s.shoulder.x += dx;
  s.shoulder.y += dy;
  s.head.x += dx;
  s.head.y += dy;
  s.elbowL.x += dx;
  s.elbowL.y += dy;
  s.handL.x += dx;
  s.handL.y += dy;
  s.elbowR.x += dx;
  s.elbowR.y += dy;
  s.handR.x += dx;
  s.handR.y += dy;
}

function shiftAll(s: Skeleton, dx: number, dy: number): void {
  s.hip.x += dx;
  s.hip.y += dy;
  shiftUpperBody(s, dx, dy);
  s.kneeL.x += dx;
  s.kneeL.y += dy;
  s.footL.x += dx;
  s.footL.y += dy;
  s.kneeR.x += dx;
  s.kneeR.y += dy;
  s.footR.x += dx;
  s.footR.y += dy;
}

/**
 * Pure deterministic skeleton evaluator — every pose smoothly blends from `prevPose`
 * with `easeOutCubic` and animates continuously from `sceneTimeSec`.
 */
export function getAnimatedSkeleton(
  prevPose: StickmanPose,
  pose: StickmanPose,
  sceneTimeSec: number,
  isSpeaking: boolean,
): Skeleton {
  const t = Number.isFinite(sceneTimeSec) ? Math.max(0, sceneTimeSec) : 0;
  const a = BASE_POSES[prevPose] || BASE_POSES.idle;
  const b = BASE_POSES[pose] || BASE_POSES.idle;
  const blend = easeOutCubic(t / 0.45);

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

  // Continuous breathing motion applied consistently across the whole upper body
  const breathFreq = pose === 'sleep' ? 1.15 : 2.4;
  const breathAmp = pose === 'sleep' ? 0.013 : pose === 'knockout' ? 0.002 : 0.009;
  const breath = Math.sin(t * breathFreq) * breathAmp;
  shiftUpperBody(s, 0, breath);

  // Pose-specific alive micro-animation (all scaled by `blend` so transitions never snap)
  if (pose === 'running') {
    const phase = t * 10.5;
    const stride = Math.sin(phase);
    const bounce = Math.abs(Math.cos(phase)) * -0.042 * blend;
    shiftUpperBody(s, 0, bounce);
    s.hip.y += bounce;

    s.kneeL.x = lerp(s.kneeL.x, stride * 0.16, blend);
    s.kneeL.y = lerp(s.kneeL.y, 0.21 - Math.max(0, -stride) * 0.045, blend);
    s.footL.x = lerp(s.footL.x, stride * 0.28, blend);
    s.footL.y = lerp(s.footL.y, 0.47 - Math.max(0, -stride) * 0.11, blend);

    s.kneeR.x = lerp(s.kneeR.x, -stride * 0.16, blend);
    s.kneeR.y = lerp(s.kneeR.y, 0.21 - Math.max(0, stride) * 0.045, blend);
    s.footR.x = lerp(s.footR.x, -stride * 0.28, blend);
    s.footR.y = lerp(s.footR.y, 0.47 - Math.max(0, stride) * 0.11, blend);

    s.elbowL.x = lerp(s.elbowL.x, -stride * 0.14, blend);
    s.elbowL.y = lerp(s.elbowL.y, -0.25 + Math.abs(stride) * 0.025 + bounce, blend);
    s.handL.x = lerp(s.handL.x, -stride * 0.3, blend);
    s.handL.y = lerp(s.handL.y, -0.24 - Math.max(0, -stride) * 0.14 + bounce, blend);

    s.elbowR.x = lerp(s.elbowR.x, 0.08 + stride * 0.14, blend);
    s.elbowR.y = lerp(s.elbowR.y, -0.26 + Math.abs(stride) * 0.025 + bounce, blend);
    s.handR.x = lerp(s.handR.x, 0.12 + stride * 0.28, blend);
    s.handR.y = lerp(s.handR.y, -0.24 - Math.max(0, stride) * 0.14 + bounce, blend);
  } else if (pose === 'walking') {
    const phase = t * 5.2;
    const stride = Math.sin(phase);
    const bounce = Math.abs(Math.cos(phase)) * -0.02 * blend;
    shiftUpperBody(s, 0, bounce);
    s.hip.y += bounce;

    s.kneeL.x = lerp(s.kneeL.x, stride * 0.1, blend);
    s.kneeL.y = lerp(s.kneeL.y, 0.24 - Math.max(0, -stride) * 0.02, blend);
    s.footL.x = lerp(s.footL.x, stride * 0.17, blend);
    s.footL.y = lerp(s.footL.y, 0.49 - Math.max(0, -stride) * 0.045, blend);

    s.kneeR.x = lerp(s.kneeR.x, -stride * 0.1, blend);
    s.kneeR.y = lerp(s.kneeR.y, 0.24 - Math.max(0, stride) * 0.02, blend);
    s.footR.x = lerp(s.footR.x, -stride * 0.17, blend);
    s.footR.y = lerp(s.footR.y, 0.49 - Math.max(0, stride) * 0.045, blend);

    s.elbowL.x = lerp(s.elbowL.x, -stride * 0.08 - 0.04, blend);
    s.handL.x = lerp(s.handL.x, -stride * 0.16 - 0.04, blend);
    s.handL.y = lerp(s.handL.y, -0.05 - Math.abs(stride) * 0.04 + bounce, blend);

    s.elbowR.x = lerp(s.elbowR.x, stride * 0.08 + 0.04, blend);
    s.handR.x = lerp(s.handR.x, stride * 0.16 + 0.04, blend);
    s.handR.y = lerp(s.handR.y, -0.05 - Math.abs(stride) * 0.04 + bounce, blend);
  } else if (pose === 'celebrating') {
    const jump = Math.abs(Math.sin(t * 5.2)) * -0.065 * blend;
    shiftUpperBody(s, 0, jump);
    s.hip.y += jump;
    s.handL.y += Math.sin(t * 10.4) * 0.028 * blend;
    s.handR.y += Math.cos(t * 10.4) * 0.028 * blend;
    s.kneeL.y += jump * 0.94;
    s.kneeR.y += jump * 0.94;
    s.footL.y += jump * 0.88;
    s.footR.y += jump * 0.88;
  } else if (pose === 'dance') {
    const beat = t * 6.4;
    const sway = Math.sin(beat) * 0.045 * blend;
    const bounce = Math.abs(Math.sin(beat)) * -0.032 * blend;
    s.hip.x += sway;
    s.hip.y += bounce;
    shiftUpperBody(s, -sway * 0.65, bounce);
    s.handL.y += Math.sin(beat * 2) * 0.08 * blend;
    s.handR.y -= Math.sin(beat * 2) * 0.08 * blend;
    s.kneeL.x += sway * 0.55;
    s.kneeR.x += sway * 0.55;
    s.headTilt += Math.sin(beat) * 0.1 * blend;
  } else if (pose === 'kuthu_dance') {
    // High-energy Tamil kuthu street bounce: double-time hip pop, shoulder roll & alternating lunging arms
    const beat = t * 9.2;
    const pop = Math.sin(beat);
    const bounce = Math.abs(Math.cos(beat)) * -0.055 * blend;
    const hipSwing = pop * 0.062 * blend;
    s.hip.x += hipSwing;
    s.hip.y += bounce;
    shiftUpperBody(s, -hipSwing * 0.5, bounce);
    s.elbowL.y += pop * 0.07 * blend;
    s.handL.y += pop * 0.14 * blend;
    s.elbowR.y -= pop * 0.07 * blend;
    s.handR.y -= pop * 0.14 * blend;
    s.kneeL.x += hipSwing * 0.45;
    s.kneeL.y += Math.max(0, pop) * -0.045 * blend;
    s.footL.y += Math.max(0, pop) * -0.05 * blend;
    s.kneeR.x += hipSwing * 0.45;
    s.kneeR.y += Math.max(0, -pop) * -0.045 * blend;
    s.footR.y += Math.max(0, -pop) * -0.05 * blend;
    s.headTilt += Math.sin(beat) * 0.16 * blend;
  } else if (pose === 'laugh') {
    const shake = Math.sin(t * 18) * 0.02 * blend;
    shiftUpperBody(s, -Math.abs(shake) * 0.3, shake);
    s.headTilt += Math.sin(t * 18) * 0.08 * blend;
  } else if (pose === 'facepalm') {
    const groan = Math.sin(t * 2.4) * 0.02 * blend;
    s.headTilt += groan * 2.2;
    s.handR.y += groan * 0.6;
  } else if (pose === 'shrug') {
    const lift = (Math.sin(t * 3.8) * 0.5 + 0.5) * -0.022 * blend;
    s.shoulder.y += lift;
    s.elbowL.y += lift;
    s.elbowR.y += lift;
    s.handL.y += lift * 1.1;
    s.handR.y += lift * 1.1;
    s.headTilt += Math.sin(t * 1.9) * 0.05 * blend;
  } else if (pose === 'applause') {
    const clap = Math.abs(Math.sin(t * 10.5)) * 0.09 * blend;
    s.handL.x -= clap;
    s.handR.x += clap;
    s.elbowL.x -= clap * 0.35;
    s.elbowR.x += clap * 0.35;
    s.headTilt += Math.sin(t * 5.25) * 0.03 * blend;
  } else if (pose === 'fight_stance') {
    const bob = Math.sin(t * 6.5) * 0.018 * blend;
    const sway = Math.cos(t * 3.25) * 0.022 * blend;
    shiftUpperBody(s, sway, bob);
    s.hip.x += sway * 0.5;
    s.hip.y += bob;
  } else if (pose === 'punch') {
    // Wind-up -> snap forward -> subtle impact squash-stretch cycle
    const cycle = (t * 2.2) % 1;
    const strike = cycle < 0.25 ? easeOutCubic(cycle / 0.25) : 1 - easeOutCubic((cycle - 0.25) / 0.75) * 0.38;
    const reach = strike * blend;
    shiftUpperBody(s, reach * 0.04, (1 - strike) * 0.015 * blend);
    s.elbowR.x = lerp(s.elbowR.x, 0.38, reach * 0.55);
    s.handR.x = lerp(s.handR.x, 0.62, reach * 0.6);
    s.handR.y = lerp(s.handR.y, -0.39, reach * 0.3);
  } else if (pose === 'kick') {
    const cycle = (t * 1.9) % 1;
    const snap = cycle < 0.28 ? easeOutCubic(cycle / 0.28) : 1 - easeOutCubic((cycle - 0.28) / 0.72) * 0.42;
    const k = snap * blend;
    s.kneeR.x = lerp(s.kneeR.x, 0.3, k * 0.45);
    s.footR.x = lerp(s.footR.x, 0.58, k * 0.5);
    s.footR.y = lerp(s.footR.y, -0.18, k * 0.5);
    shiftUpperBody(s, -k * 0.04, 0);
  } else if (pose === 'slap') {
    const cycle = (t * 2.3) % 1;
    const swing = cycle < 0.22 ? easeOutCubic(cycle / 0.22) : Math.max(0.25, 1 - (cycle - 0.22) * 0.9);
    const k = swing * blend;
    s.handR.x = lerp(s.handR.x, 0.56, k * 0.55);
    s.handR.y = lerp(s.handR.y, -0.46 + (1 - swing) * 0.14, k * 0.6);
    s.elbowR.x = lerp(s.elbowR.x, 0.34, k * 0.45);
    s.shoulder.x += k * 0.03;
  } else if (pose === 'dodge') {
    const duck = Math.sin(t * 5.0) * 0.025 * blend;
    shiftUpperBody(s, -Math.abs(duck) * 0.6, Math.abs(duck));
  } else if (pose === 'hit_recoil') {
    const recoil = Math.sin(t * 16) * 0.015 * Math.max(0.25, 1 - (t % 0.9)) * blend;
    shiftUpperBody(s, -Math.abs(recoil), recoil * 0.5);
    s.headTilt += recoil * 3.5;
  } else if (pose === 'fall_down') {
    const bounce = Math.abs(Math.sin(t * 6)) * Math.exp(-Math.max(0, t - 0.35) * 3.5) * -0.05 * blend;
    shiftAll(s, 0, bounce);
  } else if (pose === 'knockout') {
    // Gentle dizzy shiver on the floor
    const quiver = Math.sin(t * 14) * 0.004 * blend;
    s.head.x += quiver;
    s.footL.y += quiver;
  } else if (pose === 'jump') {
    const air = Math.sin(t * 4.2) * -0.14 * blend;
    shiftAll(s, 0, Math.min(0.06, air));
    const tuck = Math.max(0, -air) * 0.35;
    s.kneeL.y -= tuck;
    s.footL.y -= tuck * 1.4;
    s.kneeR.y -= tuck;
    s.footR.y -= tuck * 1.4;
  } else if (pose === 'sneak') {
    const phase = t * 3.4;
    const stride = Math.sin(phase) * 0.08 * blend;
    const dip = Math.abs(Math.cos(phase)) * 0.02 * blend;
    shiftUpperBody(s, 0, dip);
    s.hip.y += dip;
    s.footL.x += stride;
    s.footR.x -= stride;
    s.kneeL.x += stride * 0.5;
    s.kneeR.x -= stride * 0.5;
  } else if (pose === 'sleep') {
    const nod = Math.sin(t * 1.15) * 0.06 * blend;
    s.headTilt += nod;
  } else if (pose === 'bow') {
    const bowDeep = Math.sin(t * 1.8) * 0.022 * blend;
    s.shoulder.y += bowDeep;
    s.head.y += bowDeep * 1.4;
    s.headTilt += bowDeep * 1.8;
  } else if (pose === 'cry') {
    const sob = Math.sin(t * 11) * 0.013 * blend;
    shiftUpperBody(s, 0, sob);
    s.headTilt += Math.sin(t * 5.5) * 0.05 * blend;
  } else if (pose === 'wave') {
    const w = Math.sin(t * 7.8) * 0.1 * blend;
    s.handR.x += w;
    s.elbowR.x += w * 0.25;
    s.headTilt += Math.sin(t * 3.9) * 0.03 * blend;
  } else if (pose === 'call_phone') {
    s.headTilt += Math.sin(t * 2.2) * 0.03 * blend;
    if (isSpeaking) {
      s.handL.y += Math.sin(t * 5.0) * 0.025 * blend;
    }
  } else if (pose === 'sip_tea') {
    const sip = (Math.sin(t * 2.4) * 0.5 + 0.5) * -0.045 * blend;
    s.handR.y += sip;
    s.elbowR.y += sip * 0.45;
    s.headTilt += sip * 1.6;
  } else if (pose === 'type_work') {
    const typL = Math.sin(t * 22) * 0.016 * blend;
    const typR = Math.cos(t * 24) * 0.016 * blend;
    s.handL.y += typL;
    s.handR.y += typR;
  } else if (pose === 'explaining') {
    const g = Math.sin(t * (isSpeaking ? 6.0 : 2.6));
    s.elbowL.y += g * 0.015;
    s.handL.y += g * 0.04;
    s.elbowR.y -= g * 0.015;
    s.handR.y -= g * 0.04;
    s.handR.x += Math.cos(t * 3.1) * 0.025;
  } else if (pose === 'pointing') {
    const pulse = Math.sin(t * 4.0) * 0.025;
    s.elbowR.x += pulse * 0.45;
    s.handR.x += pulse;
    s.handR.y += pulse * 0.4;
  } else if (pose === 'thinking') {
    s.headTilt += Math.sin(t * 2.0) * 0.04;
    s.handR.y += Math.sin(t * 3.5) * 0.01;
  } else if (pose === 'shocked') {
    const tremor = Math.sin(t * 22) * 0.008;
    s.shoulder.x += tremor;
    s.head.x += tremor * 1.2;
    s.handL.y += Math.sin(t * 14) * 0.012;
    s.handR.y += Math.cos(t * 14) * 0.012;
  } else if (pose === 'sad') {
    const sigh = Math.sin(t * 1.6) * 0.014;
    shiftUpperBody(s, 0, sigh);
    s.headTilt += Math.sin(t * 1.2) * 0.025;
  } else if (pose === 'angry') {
    const tense = Math.sin(t * 16) * 0.005;
    s.shoulder.x += tense;
    s.head.x += tense * 1.1;
    s.elbowL.x += tense * 1.5;
    s.elbowR.x -= tense * 1.5;
    if (isSpeaking) {
      s.handL.y += Math.sin(t * 9.0) * 0.024;
      s.handR.y += Math.cos(t * 9.0) * 0.024;
    }
  } else if (pose === 'sitting') {
    s.headTilt += Math.sin(t * 1.8) * 0.03;
    if (isSpeaking) {
      s.handR.y += Math.sin(t * 5.0) * 0.025;
      s.elbowR.y += Math.sin(t * 5.0) * 0.01;
    }
  } else if (isSpeaking) {
    s.handR.y += Math.sin(t * 5.2) * 0.02;
    s.handL.y += Math.cos(t * 4.1) * 0.016;
  }

  return s;
}
