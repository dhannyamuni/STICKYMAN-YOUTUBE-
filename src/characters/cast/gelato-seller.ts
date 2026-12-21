import { RIG_STYLE } from '../RigBase.tsx';
import type { VillageRigDef } from '../types.ts';

export const gelatoSellerRig: VillageRigDef = {
  id: 'gelato-seller',
  number: '07',
  name: 'The Gelato Seller',
  role: 'Gelateria Host',
  defaultVoice: 'en-IN-NeerjaNeural',
  defaultVoiceLabel: 'Neerja (Bright Female)',
  accentColor: '#f2b5aa',
  actionLabel: 'Waving Three-Scoop Gelato',
  heightScale: 0.99,
  shadowRx: 48,
  defaultEyebrows: 'happy',
  computePose(timeSec, _mode, base) {
    // Cheerfully waving the gelato cone side to side
    const wave = Math.sin(timeSec * 3.4);
    return {
      ...base,
      bobY: Math.sin(timeSec * 3.4 + 0.4) * 2.8,
      torsoTilt: wave * 2.2,
      headTilt: -wave * 3.0,
      leftArm: { upper: 26, elbow: -48 },
      rightArm: { upper: -86 + wave * 18, elbow: -34 + wave * 12 },
    };
  },
  buildLayers(geom) {
    const cx = geom.cx;
    const sw = geom.strokeWeight;

    return {
      torsoOverlay: [
        // White bib apron (#f6f4ee)
        {
          tag: 'path',
          attrs: {
            d: `M ${cx - 17} ${geom.shoulderY + 8} L ${cx + 17} ${geom.shoulderY + 8} L ${cx + 22} ${geom.hipY + 26} Q ${cx} ${geom.hipY + 32} ${cx - 22} ${geom.hipY + 26} Z`,
            fill: '#f6f4ee',
            stroke: RIG_STYLE.ink,
            'stroke-width': 3.2,
          },
        },
        { tag: 'rect', attrs: { x: cx - 22, y: geom.hipY - 22, width: 44, height: 6.5, rx: 3, fill: '#e8e2d8', stroke: RIG_STYLE.ink, 'stroke-width': 2.4 } },
        // Small pastel pink heart patch (#f2b5aa)
        {
          tag: 'path',
          attrs: {
            d: `M ${cx} ${geom.shoulderY + 34} C ${cx - 10} ${geom.shoulderY + 26} ${cx - 12} ${geom.shoulderY + 17} ${cx - 5} ${geom.shoulderY + 17} C ${cx - 2} ${geom.shoulderY + 17} ${cx} ${geom.shoulderY + 20} ${cx} ${geom.shoulderY + 20} C ${cx} ${geom.shoulderY + 20} ${cx + 2} ${geom.shoulderY + 17} ${cx + 5} ${geom.shoulderY + 17} C ${cx + 12} ${geom.shoulderY + 17} ${cx + 10} ${geom.shoulderY + 26} ${cx} ${geom.shoulderY + 34} Z`,
            fill: '#f2b5aa',
            stroke: RIG_STYLE.ink,
            'stroke-width': 2,
          },
        },
      ],
      hat: [
        // Vintage white gelato cap with red trim stripes (#f6f4ee / #c94030)
        {
          tag: 'path',
          attrs: {
            d: `M ${-geom.headR * 0.72} ${-geom.headR * 0.64} L ${-geom.headR * 0.86} ${-geom.headR * 1.24} Q 0 ${-geom.headR * 1.5} ${geom.headR * 0.86} ${-geom.headR * 1.24} L ${geom.headR * 0.72} ${-geom.headR * 0.64} Z`,
            fill: '#f6f4ee',
            stroke: RIG_STYLE.ink,
            'stroke-width': sw * 0.82,
            'stroke-linejoin': 'round',
          },
        },
        {
          tag: 'path',
          attrs: {
            d: `M ${-geom.headR * 0.76} ${-geom.headR * 0.78} L 0 ${-geom.headR * 1.12} L ${geom.headR * 0.76} ${-geom.headR * 0.78}`,
            fill: 'none',
            stroke: '#c94030',
            'stroke-width': 5.5,
            'stroke-linejoin': 'round',
          },
        },
        {
          tag: 'line',
          attrs: { x1: -geom.headR * 0.72, y1: -geom.headR * 0.68, x2: geom.headR * 0.72, y2: -geom.headR * 0.68, stroke: '#c94030', 'stroke-width': 3 },
        },
      ],
      rightHandProp: [
        // Waffle cone topped with 3 pastel gelato scoops (pink, cream, mint)
        {
          tag: 'g',
          attrs: { transform: 'translate(0, -18) rotate(-122)' },
          children: [
            { tag: 'path', attrs: { d: 'M -12 0 L 0 32 L 12 0 Z', fill: '#d9a86c', stroke: RIG_STYLE.ink, 'stroke-width': 2.6, 'stroke-linejoin': 'round' } },
            { tag: 'path', attrs: { d: 'M -8 10 L 6 14 M -4 20 L 4 22', stroke: '#9f6c38', 'stroke-width': 1.6 } },
            { tag: 'circle', attrs: { cx: -7.5, cy: -5, r: 9.5, fill: '#f4a7b9', stroke: RIG_STYLE.ink, 'stroke-width': 2.4 } }, // pink
            { tag: 'circle', attrs: { cx: 7.5, cy: -5, r: 9.5, fill: '#b8e3c7', stroke: RIG_STYLE.ink, 'stroke-width': 2.4 } }, // mint
            { tag: 'circle', attrs: { cx: 0, cy: -15.5, r: 9.5, fill: '#f7efd8', stroke: RIG_STYLE.ink, 'stroke-width': 2.4 } }, // cream
          ],
        },
      ],
    };
  },
};
