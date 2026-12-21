import { RIG_STYLE } from '../RigBase.tsx';
import type { VillageRigDef } from '../types.ts';

export const schoolKidRig: VillageRigDef = {
  id: 'school-kid',
  number: '10',
  name: 'The School Kid',
  role: 'Curious Student',
  defaultVoice: 'en-US-AnaNeural',
  defaultVoiceLabel: 'Ana (Kid Voice)',
  accentColor: '#4c77a6',
  actionLabel: 'Skipping & Gliding Paper Airplane',
  heightScale: 0.72, // ~72% of adult height
  shadowRx: 38,
  defaultEyebrows: 'raised',
  computePose(timeSec, _mode, base, state) {
    const hop = timeSec * 5.0;
    const throwCycle = Math.sin(timeSec * 3.0);
    return {
      ...base,
      bobY: -Math.abs(Math.sin(hop)) * 13,
      torsoTilt: 6 + throwCycle * 4,
      headTilt: -6 + Math.sin(timeSec * 2.4) * 4,
      mouth: state.mouth ?? (state.isSpeaking ? base.mouth : 'talk_wide'),
      leftLeg: { upper: 26 + Math.sin(hop) * 8, elbow: 22 },
      rightLeg: { upper: -28 - Math.sin(hop) * 8, elbow: 36 },
      leftArm: { upper: 120 + throwCycle * 10, elbow: 24 },
      rightArm: { upper: -102 + throwCycle * 22, elbow: -24 },
      extra: { glidePhase: (timeSec * 0.6) % 1 },
    };
  },
  buildLayers(geom, pose) {
    const cx = geom.cx;
    const sw = geom.strokeWeight;
    // Gliding arc loop for paper airplane (#f6f6f2)
    const p = pose.extra?.glidePhase ?? 0;
    const arcX = 24 + p * 66;
    const arcY = -12 - Math.sin(p * Math.PI) * 34;
    const arcRot = -18 + p * 26;

    return {
      backProp: [
        // Small brown backpack (#8f643e) behind torso
        {
          tag: 'g',
          attrs: { transform: `translate(${cx - 26}, ${geom.shoulderY + 8})` },
          children: [
            { tag: 'rect', attrs: { x: 0, y: 0, width: 20, height: 38, rx: 7, fill: '#8f643e', stroke: RIG_STYLE.ink, 'stroke-width': 3.2 } },
            { tag: 'rect', attrs: { x: -4, y: 16, width: 11, height: 16, rx: 3.5, fill: '#a1734a', stroke: RIG_STYLE.ink, 'stroke-width': 2.2 } },
          ],
        },
      ],
      torsoOverlay: [
        { tag: 'line', attrs: { x1: cx - 12, y1: geom.shoulderY + 2, x2: cx - 6, y2: geom.hipY - 8, stroke: '#8f643e', 'stroke-width': 4.8 } },
        { tag: 'line', attrs: { x1: cx + 10, y1: geom.shoulderY + 2, x2: cx + 6, y2: geom.hipY - 8, stroke: '#8f643e', 'stroke-width': 4.2 } },
      ],
      hat: [
        // Blue baseball cap (#4c77a6)
        {
          tag: 'path',
          attrs: {
            d: `M ${-geom.headR * 0.94} ${-geom.headR * 0.56} Q 0 ${-geom.headR * 1.48} ${geom.headR * 0.94} ${-geom.headR * 0.56} Z`,
            fill: '#4c77a6',
            stroke: RIG_STYLE.ink,
            'stroke-width': sw * 0.85,
          },
        },
        {
          tag: 'path',
          attrs: {
            d: `M ${geom.headR * 0.3} ${-geom.headR * 0.62} Q ${geom.headR * 1.25} ${-geom.headR * 0.68} ${geom.headR * 1.42} ${-geom.headR * 0.44} Q ${geom.headR * 0.8} ${-geom.headR * 0.36} ${geom.headR * 0.22} ${-geom.headR * 0.5} Z`,
            fill: '#375d87',
            stroke: RIG_STYLE.ink,
            'stroke-width': sw * 0.78,
          },
        },
        { tag: 'circle', attrs: { cx: 0, cy: -geom.headR * 1.04, r: 3.4, fill: '#264466' } },
      ],
      frontProp: [
        // Crisp white paper airplane (#f6f6f2) gliding along a looping arc
        {
          tag: 'g',
          attrs: { transform: `translate(${(cx + arcX).toFixed(1)}, ${(geom.shoulderY + arcY).toFixed(1)}) rotate(${arcRot.toFixed(1)})`, opacity: p > 0.88 ? (1 - p) / 0.12 : 1 },
          children: [
            { tag: 'path', attrs: { d: 'M -22 4 Q -36 10 -48 16', fill: 'none', stroke: 'rgba(255,255,255,0.6)', 'stroke-width': 2, 'stroke-dasharray': '4 4' } },
            { tag: 'polygon', attrs: { points: '24,-6 -14,-14 -6,0 -16,10', fill: '#f6f6f2', stroke: RIG_STYLE.ink, 'stroke-width': 2.5, 'stroke-linejoin': 'round' } },
            { tag: 'polyline', attrs: { points: '24,-6 -6,0 -4,9', fill: '#ddd6c5', stroke: RIG_STYLE.ink, 'stroke-width': 1.7, 'stroke-linejoin': 'round' } },
          ],
        },
      ],
    };
  },
};
