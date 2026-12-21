import { RIG_STYLE } from '../RigBase.tsx';
import type { VillageRigDef } from '../types.ts';

export const fishermanRig: VillageRigDef = {
  id: 'fisherman',
  number: '09',
  name: 'The Fisherman',
  role: 'Coastal Angler',
  defaultVoice: 'en-US-GuyNeural',
  defaultVoiceLabel: 'Guy (Steady Male)',
  accentColor: '#dfb94c',
  actionLabel: 'Rod Flex & Bucket Swing',
  heightScale: 1.01,
  shadowRx: 54,
  defaultEyebrows: 'neutral',
  computePose(timeSec, _mode, base) {
    const sway = Math.sin(timeSec * 2.1);
    return {
      ...base,
      bobY: Math.sin(timeSec * 1.9) * 2.0,
      torsoTilt: sway * 1.5,
      headTilt: -sway * 1.8,
      leftArm: { upper: 36 + sway * 3, elbow: -68 },
      rightArm: { upper: -14 + sway * 4, elbow: -6 },
      extra: {
        rodFlex: Math.sin(timeSec * 2.6) * 8,
        bucketSwing: Math.sin(timeSec * 2.2 + 0.5) * 9,
      },
    };
  },
  buildLayers(geom, pose) {
    const cx = geom.cx;
    const sw = geom.strokeWeight;
    const rodFlex = pose.extra?.rodFlex ?? 0;
    const bucketSwing = pose.extra?.bucketSwing ?? 0;
    const tipX = cx + 82 + rodFlex * 0.4;
    const tipY = geom.shoulderY - 116 + Math.abs(rodFlex) * 0.9;

    return {
      backProp: [
        // Long curved fishing rod over shoulder with flexing tip & hanging line
        {
          tag: 'g',
          attrs: { id: 'fishing_rod' },
          children: [
            {
              tag: 'path',
              attrs: {
                d: `M ${cx - 46} ${geom.hipY + 8} Q ${cx + 22} ${geom.shoulderY - 72} ${tipX.toFixed(1)} ${tipY.toFixed(1)}`,
                fill: 'none',
                stroke: '#a67b46',
                'stroke-width': 5.2,
                'stroke-linecap': 'round',
              },
            },
            {
              tag: 'path',
              attrs: {
                d: `M ${cx - 46} ${geom.hipY + 8} Q ${cx + 22} ${geom.shoulderY - 72} ${tipX.toFixed(1)} ${tipY.toFixed(1)}`,
                fill: 'none',
                stroke: RIG_STYLE.ink,
                'stroke-width': 1.7,
                'stroke-linecap': 'round',
              },
            },
            {
              tag: 'path',
              attrs: {
                d: `M ${tipX.toFixed(1)} ${tipY.toFixed(1)} Q ${(tipX + rodFlex * 0.5).toFixed(1)} ${geom.shoulderY - 56} ${(tipX + rodFlex * 1.1).toFixed(1)} ${geom.shoulderY - 4}`,
                fill: 'none',
                stroke: '#c9d4d6',
                'stroke-width': 1.8,
              },
            },
            {
              tag: 'circle',
              attrs: { cx: tipX + rodFlex * 1.1, cy: geom.shoulderY - 2, r: 4.2, fill: '#c94030', stroke: RIG_STYLE.ink, 'stroke-width': 1.5 },
            },
          ],
        },
      ],
      torsoOverlay: [
        // Khaki-beige multi-pocket fishing vest (#b59e72)
        {
          tag: 'path',
          attrs: {
            d: `M ${cx - 21} ${geom.shoulderY + 2} L ${cx + 21} ${geom.shoulderY + 2} L ${cx + 23} ${geom.hipY + 12} Q ${cx} ${geom.hipY + 16} ${cx - 23} ${geom.hipY + 12} Z`,
            fill: '#b59e72',
            stroke: RIG_STYLE.ink,
            'stroke-width': 3.2,
          },
        },
        { tag: 'line', attrs: { x1: cx, y1: geom.shoulderY + 4, x2: cx, y2: geom.hipY + 13, stroke: '#6e5e44', 'stroke-width': 2.2 } },
        { tag: 'rect', attrs: { x: cx - 17, y: geom.shoulderY + 18, width: 12, height: 12, rx: 2, fill: '#9f8a60', stroke: RIG_STYLE.ink, 'stroke-width': 1.8 } },
        { tag: 'rect', attrs: { x: cx + 5, y: geom.shoulderY + 18, width: 12, height: 12, rx: 2, fill: '#9f8a60', stroke: RIG_STYLE.ink, 'stroke-width': 1.8 } },
        { tag: 'rect', attrs: { x: cx - 18, y: geom.shoulderY + 38, width: 14, height: 15, rx: 2, fill: '#9f8a60', stroke: RIG_STYLE.ink, 'stroke-width': 1.8 } },
        { tag: 'rect', attrs: { x: cx + 4, y: geom.shoulderY + 38, width: 14, height: 15, rx: 2, fill: '#9f8a60', stroke: RIG_STYLE.ink, 'stroke-width': 1.8 } },
      ],
      hat: [
        // Warm yellow bucket hat (#dfb94c)
        {
          tag: 'path',
          attrs: {
            d: `M ${-geom.headR * 1.18} ${-geom.headR * 0.42} Q 0 ${-geom.headR * 0.16} ${geom.headR * 1.18} ${-geom.headR * 0.42} L ${geom.headR * 0.88} ${-geom.headR * 0.68} L ${-geom.headR * 0.88} ${-geom.headR * 0.68} Z`,
            fill: '#dfb94c',
            stroke: RIG_STYLE.ink,
            'stroke-width': sw * 0.82,
            'stroke-linejoin': 'round',
          },
        },
        {
          tag: 'path',
          attrs: {
            d: `M ${-geom.headR * 0.86} ${-geom.headR * 0.64} L ${-geom.headR * 0.72} ${-geom.headR * 1.32} Q 0 ${-geom.headR * 1.48} ${geom.headR * 0.72} ${-geom.headR * 1.32} L ${geom.headR * 0.86} ${-geom.headR * 0.64} Z`,
            fill: '#e6c562',
            stroke: RIG_STYLE.ink,
            'stroke-width': sw * 0.82,
          },
        },
        { tag: 'rect', attrs: { x: -geom.headR * 0.84, y: -geom.headR * 0.78, width: geom.headR * 1.68, height: 8, rx: 2, fill: '#8c6928', stroke: RIG_STYLE.ink, 'stroke-width': 2 } },
      ],
      rightHandProp: [
        // Grey-blue metal bucket (#8999a3) with gentle swing
        {
          tag: 'g',
          attrs: { transform: `translate(2, 10) rotate(${(18 + bucketSwing).toFixed(1)})` },
          children: [
            { tag: 'path', attrs: { d: 'M -14 0 Q 0 -16 14 0', fill: 'none', stroke: '#4d5b61', 'stroke-width': 2.6 } },
            { tag: 'path', attrs: { d: 'M -15 0 L 15 0 L 11 28 Q 0 32 -11 28 Z', fill: '#8999a3', stroke: RIG_STYLE.ink, 'stroke-width': 2.6 } },
            { tag: 'ellipse', attrs: { cx: 0, cy: 0, rx: 15, ry: 4, fill: '#6c7c85', stroke: RIG_STYLE.ink, 'stroke-width': 2.2 } },
          ],
        },
      ],
    };
  },
};
