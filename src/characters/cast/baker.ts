import { RIG_STYLE } from '../RigBase.tsx';
import type { VillageRigDef } from '../types.ts';

export const bakerRig: VillageRigDef = {
  id: 'baker',
  number: '02',
  name: 'The Baker',
  role: 'Artisan Breadmaker',
  defaultVoice: 'en-GB-RyanNeural',
  defaultVoiceLabel: 'Ryan (Warm Male)',
  accentColor: '#cfa05c',
  actionLabel: 'Presenting Warm Baguettes',
  heightScale: 1.02,
  shadowRx: 52,
  defaultEyebrows: 'happy',
  computePose(timeSec, _mode, base) {
    const bounce = Math.sin(timeSec * 3.8);
    return {
      ...base,
      bobY: bounce * 3.6 - Math.abs(bounce) * 1.5,
      torsoTilt: Math.sin(timeSec * 1.9) * 2.2,
      headTilt: Math.sin(timeSec * 2.3) * 2.5,
      leftArm: { upper: -34 + bounce * 4, elbow: -68 - bounce * 4 },
      rightArm: { upper: 34 - bounce * 4, elbow: 68 + bounce * 4 },
      extra: { liftY: -bounce * 4 },
    };
  },
  buildLayers(geom, pose) {
    const cx = geom.cx;
    const sw = geom.strokeWeight;
    const liftY = pose.extra?.liftY ?? 0;

    return {
      torsoOverlay: [
        // White waist-to-knee apron
        {
          tag: 'path',
          attrs: {
            d: `M ${cx - 18} ${geom.shoulderY + 8} L ${cx + 18} ${geom.shoulderY + 8} L ${cx + 22} ${geom.hipY + 26} Q ${cx} ${geom.hipY + 32} ${cx - 22} ${geom.hipY + 26} Z`,
            fill: '#f4f2ec',
            stroke: RIG_STYLE.ink,
            'stroke-width': 3.2,
            'stroke-linejoin': 'round',
          },
        },
        // Apron waist band & neck tie
        {
          tag: 'rect',
          attrs: { x: cx - 23, y: geom.hipY - 22, width: 46, height: 7, rx: 3, fill: '#e6e1d5', stroke: RIG_STYLE.ink, 'stroke-width': 2.6 },
        },
        // Front apron pocket
        {
          tag: 'rect',
          attrs: { x: cx - 12, y: geom.hipY - 6, width: 24, height: 18, rx: 4, fill: '#ece8dc', stroke: RIG_STYLE.ink, 'stroke-width': 2.2 },
        },
      ],
      hat: [
        // Puffy white chef toque hat
        {
          tag: 'path',
          attrs: {
            d: `M ${-geom.headR * 0.72} ${-geom.headR * 0.64} C ${-geom.headR * 1.15} ${-geom.headR * 1.18} ${-geom.headR * 0.68} ${-geom.headR * 1.78} ${-geom.headR * 0.25} ${-geom.headR * 1.6} C ${-geom.headR * 0.02} ${-geom.headR * 2.02} ${geom.headR * 0.42} ${-geom.headR * 1.9} ${geom.headR * 0.46} ${-geom.headR * 1.54} C ${geom.headR * 0.96} ${-geom.headR * 1.66} ${geom.headR * 1.16} ${-geom.headR * 1.08} ${geom.headR * 0.72} ${-geom.headR * 0.64} Z`,
            fill: '#f8f6f0',
            stroke: RIG_STYLE.ink,
            'stroke-width': sw * 0.84,
            'stroke-linejoin': 'round',
          },
        },
        // Crisp hat band
        {
          tag: 'rect',
          attrs: {
            x: -geom.headR * 0.72,
            y: -geom.headR * 0.84,
            width: geom.headR * 1.44,
            height: 12,
            rx: 4,
            fill: '#ebe6d9',
            stroke: RIG_STYLE.ink,
            'stroke-width': sw * 0.72,
          },
        },
      ],
      frontProp: [
        // Woven brown basket holding 3 golden-brown baguettes
        {
          tag: 'g',
          attrs: { transform: `translate(${cx}, ${geom.hipY - 34 + liftY})` },
          children: [
            // 3 baguettes angled inside basket
            {
              tag: 'g',
              attrs: { transform: 'translate(-16, -24) rotate(-18)' },
              children: [
                { tag: 'rect', attrs: { x: -8, y: -22, width: 16, height: 48, rx: 8, fill: '#cfa05c', stroke: RIG_STYLE.ink, 'stroke-width': 2.8 } },
                { tag: 'path', attrs: { d: 'M -4 -11 L 4 -6 M -4 0 L 4 5 M -4 11 L 4 16', stroke: '#8c5e28', 'stroke-width': 2.2 } },
              ],
            },
            {
              tag: 'g',
              attrs: { transform: 'translate(2, -30) rotate(4)' },
              children: [
                { tag: 'rect', attrs: { x: -8, y: -24, width: 16, height: 52, rx: 8, fill: '#d8ab66', stroke: RIG_STYLE.ink, 'stroke-width': 2.8 } },
                { tag: 'path', attrs: { d: 'M -4 -12 L 4 -7 M -4 -1 L 4 4 M -4 10 L 4 15', stroke: '#8c5e28', 'stroke-width': 2.2 } },
              ],
            },
            {
              tag: 'g',
              attrs: { transform: 'translate(18, -22) rotate(22)' },
              children: [
                { tag: 'rect', attrs: { x: -8, y: -22, width: 16, height: 48, rx: 8, fill: '#c8964f', stroke: RIG_STYLE.ink, 'stroke-width': 2.8 } },
                { tag: 'path', attrs: { d: 'M -4 -11 L 4 -6 M -4 0 L 4 5 M -4 11 L 4 16', stroke: '#8c5e28', 'stroke-width': 2.2 } },
              ],
            },
            // Woven basket body
            {
              tag: 'path',
              attrs: {
                d: 'M -34 0 L 34 0 L 26 32 Q 0 38 -26 32 Z',
                fill: '#a37645',
                stroke: RIG_STYLE.ink,
                'stroke-width': 3.2,
                'stroke-linejoin': 'round',
              },
            },
            // Crosshatch weave lines
            {
              tag: 'path',
              attrs: {
                d: 'M -28 11 L 28 11 M -25 22 L 25 22 M -14 0 L -11 33 M 0 0 L 0 34 M 14 0 L 11 33',
                stroke: '#6e4c28',
                'stroke-width': 2,
              },
            },
            // Rim roll
            {
              tag: 'rect',
              attrs: { x: -37, y: -5, width: 74, height: 10, rx: 5, fill: '#ba8c56', stroke: RIG_STYLE.ink, 'stroke-width': 2.8 },
            },
          ],
        },
      ],
    };
  },
};
