import { RIG_STYLE } from '../RigBase.tsx';
import type { VillageRigDef } from '../types.ts';

export const villageElderRig: VillageRigDef = {
  id: 'village-elder',
  number: '08',
  name: 'The Village Elder',
  role: 'Wise Storyteller',
  defaultVoice: 'en-US-RogerNeural',
  defaultVoiceLabel: 'Roger (Elder Male)',
  accentColor: '#947858',
  actionLabel: 'Nodding & Cane Tap Rhythm',
  heightScale: 0.92,
  shadowRx: 54,
  blinkIntervalSec: 5.4, // Slower natural blink interval
  eyebrowColor: '#8d9196', // Grey eyebrows
  defaultEyebrows: 'neutral',
  computePose(timeSec, _mode, base) {
    const nod = Math.sin(timeSec * 1.45);
    const tap = Math.max(0, Math.sin(timeSec * 2.1));
    return {
      ...base,
      bobY: Math.abs(nod) * 1.2 + 2.5,
      // Slightly hunched wise posture
      torsoTilt: 10 + nod * 1.5,
      headTilt: 5 + nod * 3.8,
      leftArm: { upper: -38 + tap * 4, elbow: 16 - tap * 4 },
      rightArm: { upper: -24 + Math.sin(timeSec * 1.5) * 7, elbow: -34 },
      leftLeg: { upper: 5, elbow: 6 },
      rightLeg: { upper: -5, elbow: 4 },
      extra: { caneTapY: -tap * 4 },
    };
  },
  buildLayers(geom, pose) {
    const cx = geom.cx;
    const sw = geom.strokeWeight;
    const caneTapY = pose.extra?.caneTapY ?? 0;

    return {
      torsoOverlay: [
        // Patterned brown/beige triangular knit shawl draped over shoulders (#947858)
        {
          tag: 'path',
          attrs: {
            d: `M ${cx - 28} ${geom.shoulderY + 2} Q ${cx} ${geom.shoulderY - 8} ${cx + 28} ${geom.shoulderY + 2} L ${cx + 24} ${geom.shoulderY + 24} L ${cx} ${geom.shoulderY + 52} L ${cx - 24} ${geom.shoulderY + 24} Z`,
            fill: '#947858',
            stroke: RIG_STYLE.ink,
            'stroke-width': 3.2,
            'stroke-linejoin': 'round',
          },
        },
        {
          tag: 'path',
          attrs: {
            d: `M ${cx - 22} ${geom.shoulderY + 14} L ${cx - 10} ${geom.shoulderY + 24} L ${cx} ${geom.shoulderY + 14} L ${cx + 10} ${geom.shoulderY + 24} L ${cx + 22} ${geom.shoulderY + 14} M ${cx - 14} ${geom.shoulderY + 30} L ${cx} ${geom.shoulderY + 42} L ${cx + 14} ${geom.shoulderY + 30}`,
            fill: 'none',
            stroke: '#e3d3b5',
            'stroke-width': 2.5,
            'stroke-linejoin': 'round',
          },
        },
      ],
      faceOverlay: [
        // Round wire-frame glasses
        { tag: 'circle', attrs: { cx: -geom.headR * 0.28, cy: -geom.headR * 0.08, r: geom.headR * 0.24, fill: 'rgba(255,255,255,0.22)', stroke: '#4a433d', 'stroke-width': 2.4 } },
        { tag: 'circle', attrs: { cx: geom.headR * 0.28, cy: -geom.headR * 0.08, r: geom.headR * 0.24, fill: 'rgba(255,255,255,0.22)', stroke: '#4a433d', 'stroke-width': 2.4 } },
        { tag: 'line', attrs: { x1: -geom.headR * 0.04, y1: -geom.headR * 0.08, x2: geom.headR * 0.04, y2: -geom.headR * 0.08, stroke: '#4a433d', 'stroke-width': 2.2 } },
      ],
      hat: [
        // Brown flat cap (#6c5540)
        {
          tag: 'path',
          attrs: {
            d: `M ${-geom.headR * 1.02} ${-geom.headR * 0.56} Q ${-geom.headR * 0.25} ${-geom.headR * 1.28} ${geom.headR * 1.02} ${-geom.headR * 0.64} Q ${geom.headR * 1.32} ${-geom.headR * 0.54} ${geom.headR * 1.24} ${-geom.headR * 0.36} Q ${geom.headR * 0.2} ${-geom.headR * 0.52} ${-geom.headR * 1.02} ${-geom.headR * 0.44} Z`,
            fill: '#6c5540',
            stroke: RIG_STYLE.ink,
            'stroke-width': sw * 0.85,
          },
        },
      ],
      frontProp: [
        // Curved wooden walking cane (#8b653c) with subtle tap rhythm
        {
          tag: 'g',
          attrs: { id: 'walking_cane', transform: `translate(0, ${caneTapY.toFixed(1)})` },
          children: [
            {
              tag: 'path',
              attrs: {
                d: `M ${cx - 60} ${geom.hipY + 8} C ${cx - 60} ${geom.hipY - 8} ${cx - 42} ${geom.hipY - 8} ${cx - 42} ${geom.hipY + 6} L ${cx - 42} ${geom.baselineY - 2}`,
                fill: 'none',
                stroke: '#8b653c',
                'stroke-width': 7.5,
                'stroke-linecap': 'round',
              },
            },
            {
              tag: 'path',
              attrs: {
                d: `M ${cx - 60} ${geom.hipY + 8} C ${cx - 60} ${geom.hipY - 8} ${cx - 42} ${geom.hipY - 8} ${cx - 42} ${geom.hipY + 6} L ${cx - 42} ${geom.baselineY - 2}`,
                fill: 'none',
                stroke: RIG_STYLE.ink,
                'stroke-width': 2.2,
                'stroke-linecap': 'round',
              },
            },
          ],
        },
      ],
    };
  },
};
