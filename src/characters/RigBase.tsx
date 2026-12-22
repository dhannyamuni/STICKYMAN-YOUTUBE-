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
  if (isTalking && mode !== 'talk' && mode !== 'happy' && mode !== 'action' && mode !== 'thinking' && mode !== 'shocked') {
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

  for (const side of [-1, 1]) {
    const ex = side * dx;
    if (isBlinking) {
      nodes.push({
        tag: 'rect',
        attrs: {
          x: ex - headR * 0.12,
          y: eyeY - 1.5,
          width: headR * 0.24,
          height: 3.4,
          rx: 1.7,
          fill: RIG_STYLE.ink,
        },
      });
    } else {
      nodes.push({
        tag: 'circle',
        attrs: {
          cx: ex,
          cy: eyeY,
          r: Math.max(2.6, headR * 0.095),
          fill: RIG_STYLE.ink,
        },
      });
      nodes.push({
        tag: 'circle',
        attrs: {
          cx: ex - 1,
          cy: eyeY - 1,
          r: Math.max(0.8, headR * 0.025),
          fill: '#ffffff',
          opacity: 0.75,
        },
      });
    }

    if (mood !== 'neutral' || eyebrowColor) {
      const browY = eyeY - headR * 0.28;
      let d = `M ${ex - headR * 0.14} ${browY} Q ${ex} ${browY - 2} ${ex + headR * 0.14} ${browY}`;
      if (mood === 'happy') {
        d = `M ${ex - headR * 0.12} ${browY} Q ${ex} ${browY - 4} ${ex + headR * 0.12} ${browY}`;
      } else if (mood === 'focused') {
        d = `M ${ex - side * headR * 0.13} ${browY - 1} L ${ex + side * headR * 0.13} ${browY + 3}`;
      } else if (mood === 'raised') {
        d = `M ${ex - headR * 0.13} ${browY - 3} Q ${ex} ${browY - 9} ${ex + headR * 0.13} ${browY - 3}`;
      }
      nodes.push({
        tag: 'path',
        attrs: {
          d,
          stroke: browColor,
          'stroke-width': Math.max(eyebrowColor ? 3.2 : 1.8, sw * (eyebrowColor ? 0.68 : 0.45)),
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
  const geom = getRigGeometry(def);
  const pose = getBasePose(def, timeSec, state);
  const uid = uidPrefix.replace(/[^a-zA-Z0-9_-]/g, '');
  const layers = def.buildLayers(geom, pose, timeSec, uid);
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
