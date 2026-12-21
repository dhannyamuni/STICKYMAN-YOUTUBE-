import { RIG_STYLE } from '../RigBase.tsx';
import type { VillageRigDef } from '../types.ts';

export const artistRig: VillageRigDef = {
  id: 'artist',
  number: '05',
  name: 'The Artist',
  role: 'Street Painter',
  defaultVoice: 'en-US-EmmaNeural',
  defaultVoiceLabel: 'Emma (Expressive Female)',
  accentColor: '#3b4863',
  actionLabel: 'Painting at Tripod Easel',
  viewBoxWidth: 400,
  cx: 168,
  heightScale: 1.0,
  shadowRx: 108,
  shadowOffsetX: 38,
  defaultEyebrows: 'focused',
  computePose(timeSec, _mode, base) {
    // Rhythmic back-and-forth paintbrush stroke across the easel canvas
    const brush = Math.sin(timeSec * 3.8);
    const dab = Math.cos(timeSec * 1.9);
    return {
      ...base,
      bobY: Math.sin(timeSec * 1.9) * 1.8,
      torsoTilt: 4 + brush * 1.8,
      headTilt: 3 + dab * 2.4,
      leftArm: { upper: -36 + dab * 2, elbow: -38 },
      rightArm: { upper: -74 + brush * 11, elbow: -30 + Math.cos(timeSec * 3.8) * 13 },
      extra: { brushWave: brush },
    };
  },
  buildLayers(geom) {
    const cx = geom.cx;
    const sw = geom.strokeWeight;
    const easelX = cx + 106;
    const groundY = geom.baselineY;

    return {
      backProp: [
        // Wooden tripod easel (#9d7248) grounded cleanly at y = 320
        {
          tag: 'g',
          attrs: { id: 'easel' },
          children: [
            { tag: 'line', attrs: { x1: easelX, y1: 118, x2: easelX + 36, y2: groundY - 3, stroke: '#7a5634', 'stroke-width': 7.5 } },
            { tag: 'line', attrs: { x1: easelX - 2, y1: 106, x2: easelX - 46, y2: groundY - 2, stroke: '#9d7248', 'stroke-width': 8.5 } },
            { tag: 'line', attrs: { x1: easelX + 2, y1: 106, x2: easelX + 46, y2: groundY - 2, stroke: '#9d7248', 'stroke-width': 8.5 } },
            { tag: 'line', attrs: { x1: easelX - 2, y1: 106, x2: easelX - 46, y2: groundY - 2, stroke: RIG_STYLE.ink, 'stroke-width': 2.5 } },
            { tag: 'line', attrs: { x1: easelX + 2, y1: 106, x2: easelX + 46, y2: groundY - 2, stroke: RIG_STYLE.ink, 'stroke-width': 2.5 } },
            { tag: 'rect', attrs: { x: easelX - 44, y: 122, width: 88, height: 74, rx: 3, fill: '#f7f3e8', stroke: RIG_STYLE.ink, 'stroke-width': 3.5 } },
            { tag: 'rect', attrs: { x: easelX - 38, y: 128, width: 76, height: 34, fill: '#8ecae6' } },
            { tag: 'circle', attrs: { cx: easelX + 18, cy: 142, r: 8, fill: '#ffd166' } },
            { tag: 'path', attrs: { d: `M ${easelX - 38} 162 Q ${easelX - 18} 148 ${easelX + 4} 162 L ${easelX + 38} 162 L ${easelX + 38} 190 L ${easelX - 38} 190 Z`, fill: '#2a9d8f' } },
            { tag: 'path', attrs: { d: `M ${easelX - 38} 162 Q ${easelX - 20} 145 ${easelX - 6} 162 Z`, fill: '#6b9080' } },
            { tag: 'rect', attrs: { x: easelX - 52, y: 194, width: 104, height: 9, rx: 3, fill: '#9d7248', stroke: RIG_STYLE.ink, 'stroke-width': 2.8 } },
          ],
        },
      ],
      torsoOverlay: [
        // Cream paint-splattered apron (red, blue, yellow, green, orange dots)
        {
          tag: 'path',
          attrs: {
            d: `M ${cx - 17} ${geom.shoulderY + 8} L ${cx + 17} ${geom.shoulderY + 8} L ${cx + 22} ${geom.hipY + 24} Q ${cx} ${geom.hipY + 30} ${cx - 22} ${geom.hipY + 24} Z`,
            fill: '#f5efe2',
            stroke: RIG_STYLE.ink,
            'stroke-width': 3.2,
          },
        },
        { tag: 'circle', attrs: { cx: cx - 8, cy: geom.shoulderY + 26, r: 4.2, fill: '#d64545' } }, // red
        { tag: 'circle', attrs: { cx: cx + 8, cy: geom.shoulderY + 36, r: 3.6, fill: '#3b82f6' } }, // blue
        { tag: 'circle', attrs: { cx: cx - 3, cy: geom.hipY - 4, r: 4.4, fill: '#eab308' } }, // yellow
        { tag: 'circle', attrs: { cx: cx + 10, cy: geom.hipY + 11, r: 3.8, fill: '#22c55e' } }, // green
        { tag: 'circle', attrs: { cx: cx - 11, cy: geom.hipY + 14, r: 3.4, fill: '#f97316' } }, // orange
      ],
      hat: [
        // Dark navy-blue beret (#3b4863)
        {
          tag: 'path',
          attrs: {
            d: `M ${-geom.headR * 0.96} ${-geom.headR * 0.62} Q ${-geom.headR * 1.15} ${-geom.headR * 1.38} ${geom.headR * 0.2} ${-geom.headR * 1.24} Q ${geom.headR * 1.28} ${-geom.headR * 1.12} ${geom.headR * 0.96} ${-geom.headR * 0.54} Q 0 ${-geom.headR * 0.72} ${-geom.headR * 0.96} ${-geom.headR * 0.62} Z`,
            fill: '#3b4863',
            stroke: RIG_STYLE.ink,
            'stroke-width': sw * 0.85,
            'stroke-linejoin': 'round',
          },
        },
        { tag: 'ellipse', attrs: { cx: -4, cy: -geom.headR * 1.28, rx: 5, ry: 4, fill: '#263044', stroke: RIG_STYLE.ink, 'stroke-width': 2 } },
      ],
      leftHandProp: [
        // Wooden oval palette with paint dabs
        {
          tag: 'g',
          attrs: { transform: 'translate(-12, -2) rotate(-18)' },
          children: [
            {
              tag: 'path',
              attrs: {
                d: 'M -22 0 C -22 -16 6 -22 20 -12 C 30 -5 28 12 14 16 C 4 19 -2 8 -10 12 C -18 16 -22 10 -22 0 Z',
                fill: '#c99c66',
                stroke: RIG_STYLE.ink,
                'stroke-width': 2.6,
              },
            },
            { tag: 'circle', attrs: { cx: -11, cy: -4, r: 3.4, fill: '#d64545' } },
            { tag: 'circle', attrs: { cx: -1, cy: -9, r: 3.4, fill: '#eab308' } },
            { tag: 'circle', attrs: { cx: 10, cy: -6, r: 3.4, fill: '#22c55e' } },
            { tag: 'circle', attrs: { cx: 17, cy: 2, r: 3.2, fill: '#3b82f6' } },
            { tag: 'circle', attrs: { cx: -2, cy: 6, r: 3.0, fill: '#f97316' } },
            { tag: 'circle', attrs: { cx: -12, cy: 5, r: 3.0, fill: '#f5ebd6', stroke: RIG_STYLE.ink, 'stroke-width': 1.3 } },
          ],
        },
      ],
      rightHandProp: [
        {
          tag: 'g',
          attrs: { transform: 'translate(2, 0) rotate(-32)' },
          children: [
            { tag: 'rect', attrs: { x: -3, y: -32, width: 6, height: 38, rx: 3, fill: '#9d7248', stroke: RIG_STYLE.ink, 'stroke-width': 2 } },
            { tag: 'rect', attrs: { x: -3.5, y: -38, width: 7, height: 8, fill: '#b8c0c4', stroke: RIG_STYLE.ink, 'stroke-width': 1.8 } },
            { tag: 'path', attrs: { d: 'M -4 -38 Q 0 -52 4 -38 Z', fill: '#2a9d8f', stroke: RIG_STYLE.ink, 'stroke-width': 2 } },
          ],
        },
      ],
    };
  },
};
