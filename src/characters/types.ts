export type MouthShape = 'closed' | 'smile' | 'talk_o' | 'talk_wide';

export type RigActionMode =
  | 'idle'
  | 'walk'
  | 'talk'
  | 'wave'
  | 'happy'
  | 'thinking'
  | 'shocked'
  | 'sad'
  | 'angry'
  | 'action';

export type RigExpression = 'neutral' | 'happy' | 'focused' | 'raised';

export type SvgAttrValue = string | number | undefined | null | false;

export interface SvgNode {
  tag: 'g' | 'path' | 'circle' | 'ellipse' | 'rect' | 'line' | 'polyline' | 'polygon' | 'defs' | 'radialGradient' | 'linearGradient' | 'stop';
  attrs?: Record<string, SvgAttrValue>;
  children?: Array<SvgNode | null | undefined | false>;
}

export interface RigState {
  timeSec?: number;
  mode?: RigActionMode;
  expression?: RigExpression;
  mouth?: MouthShape;
  isSpeaking?: boolean;
  flipX?: boolean;
  scale?: number;
  blinkOverride?: boolean;
  showShadow?: boolean;
  showBaselineGuide?: boolean;
}

export interface LimbAngles {
  upper: number; // degrees
  elbow: number; // degrees relative to upper
}

export interface RigPose {
  bobY: number;
  walkX: number;
  torsoTilt: number;
  headTilt: number;
  headBobY: number;
  leftArm: LimbAngles;
  rightArm: LimbAngles;
  leftLeg: LimbAngles;
  rightLeg: LimbAngles;
  mouth: MouthShape;
  isBlinking: boolean;
  eyebrowMood: RigExpression;
  eyebrowColor?: string;
  extra?: Record<string, number>;
}

export interface RigLayers {
  backProp?: SvgNode[];
  torsoOverlay?: SvgNode[];
  hat?: SvgNode[];
  faceOverlay?: SvgNode[];
  leftHandProp?: SvgNode[];
  rightHandProp?: SvgNode[];
  frontProp?: SvgNode[];
}

export interface RigGeometry {
  viewBoxWidth: number;
  viewBoxHeight: number;
  cx: number;
  baselineY: number; // locked to 320
  heightScale: number;
  shadowRx: number;
  shadowOffsetX?: number;
  hipY: number;
  shoulderY: number;
  torsoHeight: number;
  torsoWidth: number;
  headR: number;
  upperArmLen: number;
  forearmLen: number;
  thighLen: number;
  shinLen: number;
  strokeWeight: number;
}

export interface VillageRigDef {
  id: string;
  number: string;
  name: string;
  role: string;
  defaultVoice: string;
  defaultVoiceLabel: string;
  accentColor: string;
  actionLabel: string;
  viewBoxWidth?: number;
  cx?: number;
  heightScale?: number;
  shadowRx?: number;
  shadowOffsetX?: number;
  blinkIntervalSec?: number;
  eyebrowColor?: string;
  defaultEyebrows?: RigExpression;
  computePose: (timeSec: number, mode: RigActionMode, basePose: RigPose, state: RigState) => RigPose;
  buildLayers: (geom: RigGeometry, pose: RigPose, timeSec: number, uid: string) => RigLayers;
}
