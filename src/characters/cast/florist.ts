import { RIG_STYLE } from '../RigBase.tsx';
import type { SvgNode, VillageRigDef } from '../types.ts';

function flower(cx: number, cy: number, r: number, color: string): SvgNode {
  return {
    tag: 'g',
    attrs: { transform: `translate(${cx}, ${cy})` },
    children: [
      { tag: 'circle', attrs: { cx: -r * 0.6, cy: 0, r: r * 0.55, fill: color, stroke: RIG_STYLE.ink, 'stroke-width': 1.4 } },
      { tag: 'circle', attrs: { cx: r * 0.6, cy: 0, r: r * 0.55, fill: color, stroke: RIG_STYLE.ink, 'stroke-width': 1.4 } },
      { tag: 'circle', attrs: { cx: 0, cy: -r * 0.6, r: r * 0.55, fill: color, stroke: RIG_STYLE.ink, 'stroke-width': 1.4 } },
      { tag: 'circle', attrs: { cx: 0, cy: r * 0.6, r: r * 0.55, fill: color, stroke: RIG_STYLE.ink, 'stroke-width': 1.4 } },
      { tag: 'circle', attrs: { cx: 0, cy: 0, r: r * 0.42, fill: '#f6d55c' } },
    ],
  };
}

export const floristRig: VillageRigDef = {
  id: 'florist',
  number: '04',
  name: 'The Florist',
  role: 'Flower Keeper',
  defaultVoice: 'en-US-AriaNeural',
  defaultVoiceLabel: 'Aria (Warm Female)',
  accentColor: '#658458',
  actionLabel: 'Swaying Flower Basket',
  heightScale: 0.98,
  shadowRx: 50,
  defaultEyebrows: 'happy',
  computePose(timeSec, _mode, base) {
    const sway = Math.sin(timeSec * 2.4);
    return {
      ...base,
      bobY: Math.sin(timeSec * 2.4 + 0.5) * 2.4,
      torsoTilt: sway * 2.2,
      headTilt: -sway * 3.8,
      leftArm: { upper: -18 + sway * 3, elbow: -48 },
      rightArm: { upper: 26 - sway * 3, elbow: 54 },
      extra: { basketSway: sway * 5 },
    };
  },
  buildLayers(geom, pose) {
    const cx = geom.cx;
    const sw = geom.strokeWeight;
    const sway = pose.extra?.basketSway ?? 0;

    return {
      torsoOverlay: [
        // Sage-green bib apron and skirt
        {
          tag: 'path',
          attrs: {
            d: `M ${cx - 15} ${geom.shoulderY + 8} L ${cx + 15} ${geom.shoulderY + 8} L ${cx + 28} ${geom.hipY + 38} Q ${cx} ${geom.hipY + 46} ${cx - 28} ${geom.hipY + 38} Z`,
            fill: '#658458',
            stroke: RIG_STYLE.ink,
            'stroke-width': 3.2,
            'stroke-linejoin': 'round',
          },
        },
        // Apron waist tie
        {
          tag: 'rect',
          attrs: { x: cx - 22, y: geom.hipY - 22, width: 44, height: 7, rx: 3, fill: '#4f6b43', stroke: RIG_STYLE.ink, 'stroke-width': 2.4 },
        },
        // Subtle green pocket
        {
          tag: 'rect',
          attrs: { x: cx - 10, y: geom.hipY - 4, width: 20, height: 15, rx: 4, fill: '#759666', stroke: RIG_STYLE.ink, 'stroke-width': 2 },
        },
      ],
      hat: [
        // Wide straw sunhat
        {
          tag: 'ellipse',
          attrs: { cx: 0, cy: -geom.headR * 0.62, rx: geom.headR * 1.65, ry: geom.headR * 0.34, fill: '#d8b878', stroke: RIG_STYLE.ink, 'stroke-width': sw * 0.84 },
        },
        {
          tag: 'path',
          attrs: {
            d: `M ${-geom.headR * 0.82} ${-geom.headR * 0.64} Q 0 ${-geom.headR * 1.56} ${geom.headR * 0.82} ${-geom.headR * 0.64} Z`,
            fill: '#e3c78d',
            stroke: RIG_STYLE.ink,
            'stroke-width': sw * 0.82,
          },
        },
        // Ribbon band
        {
          tag: 'path',
          attrs: {
            d: `M ${-geom.headR * 0.8} ${-geom.headR * 0.72} Q 0 ${-geom.headR * 0.54} ${geom.headR * 0.8} ${-geom.headR * 0.72}`,
            fill: 'none',
            stroke: '#e88aa0',
            'stroke-width': 5.5,
          },
        },
        // Small pastel hat flowers
        flower(-geom.headR * 0.62, -geom.headR * 0.74, 6.2, '#f29cb8'),
        flower(-geom.headR * 0.34, -geom.headR * 0.84, 5.2, '#9ec9f2'),
        flower(geom.headR * 0.52, -geom.headR * 0.72, 5.4, '#f7e07e'),
      ],
      frontProp: [
        // Woven basket overflowing with colourful flowers
        {
          tag: 'g',
          attrs: { transform: `translate(${cx - 24 + sway * 0.6}, ${geom.hipY - 12}) rotate(${(sway * 0.6).toFixed(1)})` },
          children: [
            // Green leaf fan behind blooms
            { tag: 'ellipse', attrs: { cx: -20, cy: -18, rx: 14, ry: 7, transform: 'rotate(-28 -20 -18)', fill: '#5b8a4b', stroke: RIG_STYLE.ink, 'stroke-width': 2 } },
            { tag: 'ellipse', attrs: { cx: 20, cy: -18, rx: 14, ry: 7, transform: 'rotate(28 20 -18)', fill: '#5b8a4b', stroke: RIG_STYLE.ink, 'stroke-width': 2 } },
            { tag: 'ellipse', attrs: { cx: 0, cy: -26, rx: 12, ry: 7, transform: 'rotate(-10 0 -26)', fill: '#6da05a', stroke: RIG_STYLE.ink, 'stroke-width': 2 } },
            // Colourful Mediterranean flowers
            flower(-16, -20, 7.5, '#f48fb1'),
            flower(14, -22, 7.2, '#c084fc'),
            flower(0, -14, 8.2, '#fde047'),
            flower(-4, -30, 6.8, '#ffffff'),
            flower(18, -10, 6.2, '#fb923c'),
            // Basket base
            {
              tag: 'path',
              attrs: {
                d: 'M -28 -4 L 28 -4 L 21 26 Q 0 32 -21 26 Z',
                fill: '#a37645',
                stroke: RIG_STYLE.ink,
                'stroke-width': 3,
              },
            },
            {
              tag: 'path',
              attrs: {
                d: 'M -24 6 L 24 6 M -22 16 L 22 16 M -10 -4 L -8 28 M 10 -4 L 8 28',
                stroke: '#6e4c28',
                'stroke-width': 1.9,
              },
            },
            { tag: 'rect', attrs: { x: -31, y: -8, width: 62, height: 8, rx: 4, fill: '#ba8c56', stroke: RIG_STYLE.ink, 'stroke-width': 2.6 } },
          ],
        },
      ],
    };
  },
};
