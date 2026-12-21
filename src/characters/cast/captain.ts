import { RIG_STYLE } from '../RigBase.tsx';
import type { VillageRigDef } from '../types.ts';

export const captainRig: VillageRigDef = {
  id: 'captain',
  number: '03',
  name: 'The Captain',
  role: 'Harbour Mariner',
  defaultVoice: 'en-GB-ThomasNeural',
  defaultVoiceLabel: 'Thomas (Mature Male)',
  accentColor: '#283a52',
  actionLabel: 'Scouting with Brass Telescope',
  heightScale: 1.03,
  shadowRx: 50,
  defaultEyebrows: 'focused',
  computePose(timeSec, _mode, base) {
    // Smoothly raise and lower brass telescope toward eye level
    const scout = (Math.sin(timeSec * 1.45 - Math.PI / 2) + 1) / 2;
    const scarfSway = Math.sin(timeSec * 3.1) * 6;
    return {
      ...base,
      bobY: Math.sin(timeSec * 1.8) * 2.1,
      torsoTilt: -2 + scout * 3.5,
      headTilt: -scout * 5,
      // Left hand proudly planted on hip
      leftArm: { upper: 36, elbow: -68 },
      // Right hand smoothly raises brass telescope to eye level
      rightArm: { upper: -40 - scout * 64, elbow: -48 - scout * 32 },
      extra: { scout, scarfSway },
    };
  },
  buildLayers(geom, pose) {
    const cx = geom.cx;
    const sw = geom.strokeWeight;
    const scarfSway = pose.extra?.scarfSway ?? 0;

    return {
      torsoOverlay: [
        // Flowing dark blue neck scarf
        {
          tag: 'path',
          attrs: {
            d: `M ${cx - 18} ${geom.shoulderY - 2} Q ${cx} ${geom.shoulderY + 12} ${cx + 18} ${geom.shoulderY - 2} L ${cx + 14} ${geom.shoulderY + 10} Q ${cx} ${geom.shoulderY + 20} ${cx - 14} ${geom.shoulderY + 10} Z`,
            fill: '#3f5e84',
            stroke: RIG_STYLE.ink,
            'stroke-width': 3,
          },
        },
        {
          tag: 'path',
          attrs: {
            d: `M ${cx - 12} ${geom.shoulderY + 8} Q ${cx - 24 + scarfSway} ${geom.shoulderY + 28} ${cx - 18 + scarfSway * 1.3} ${geom.shoulderY + 46} L ${cx - 6 + scarfSway} ${geom.shoulderY + 42} Q ${cx - 10 + scarfSway * 0.5} ${geom.shoulderY + 26} ${cx - 2} ${geom.shoulderY + 10} Z`,
            fill: '#324d6e',
            stroke: RIG_STYLE.ink,
            'stroke-width': 2.8,
            'stroke-linejoin': 'round',
          },
        },
        // Gold jacket buttons
        { tag: 'circle', attrs: { cx, cy: geom.shoulderY + 34, r: 2.8, fill: '#d8b24c' } },
        { tag: 'circle', attrs: { cx, cy: geom.shoulderY + 49, r: 2.8, fill: '#d8b24c' } },
      ],
      hat: [
        // Navy captain cap with visor
        {
          tag: 'path',
          attrs: {
            d: `M ${-geom.headR * 1.04} ${-geom.headR * 0.56} L ${-geom.headR * 1.18} ${-geom.headR * 1.16} Q 0 ${-geom.headR * 1.44} ${geom.headR * 1.18} ${-geom.headR * 1.16} L ${geom.headR * 1.04} ${-geom.headR * 0.56} Z`,
            fill: '#283a52',
            stroke: RIG_STYLE.ink,
            'stroke-width': sw * 0.84,
            'stroke-linejoin': 'round',
          },
        },
        // Band & black glossy visor
        {
          tag: 'rect',
          attrs: {
            x: -geom.headR * 1.02,
            y: -geom.headR * 0.72,
            width: geom.headR * 2.04,
            height: 11,
            rx: 3,
            fill: '#1b2636',
            stroke: RIG_STYLE.ink,
            'stroke-width': 2.6,
          },
        },
        {
          tag: 'path',
          attrs: {
            d: `M ${-geom.headR * 0.9} ${-geom.headR * 0.56} Q ${geom.headR * 0.2} ${-geom.headR * 0.36} ${geom.headR * 1.18} ${-geom.headR * 0.54} L ${geom.headR * 0.95} ${-geom.headR * 0.64} L ${-geom.headR * 0.9} ${-geom.headR * 0.64} Z`,
            fill: '#161b22',
            stroke: RIG_STYLE.ink,
            'stroke-width': 2.6,
          },
        },
        // Gold anchor emblem badge
        {
          tag: 'g',
          attrs: { transform: `translate(0, ${-geom.headR * 0.96})` },
          children: [
            { tag: 'circle', attrs: { cx: 0, cy: 0, r: 8, fill: '#d8b24c', stroke: RIG_STYLE.ink, 'stroke-width': 1.8 } },
            { tag: 'path', attrs: { d: 'M 0 -4 L 0 4 M -3.5 -1.5 L 3.5 -1.5 M -4 2 Q 0 6 4 2', fill: 'none', stroke: '#283a52', 'stroke-width': 1.8 } },
          ],
        },
      ],
      rightHandProp: [
        // Collapsible brass telescope pointing outward/upward
        {
          tag: 'g',
          attrs: { transform: 'translate(2, -4) rotate(-8)' },
          children: [
            { tag: 'rect', attrs: { x: -16, y: -5, width: 18, height: 10, rx: 2, fill: '#9f7536', stroke: RIG_STYLE.ink, 'stroke-width': 2.4 } },
            { tag: 'rect', attrs: { x: 0, y: -6.5, width: 22, height: 13, rx: 2.5, fill: '#b88c46', stroke: RIG_STYLE.ink, 'stroke-width': 2.6 } },
            { tag: 'rect', attrs: { x: 20, y: -8, width: 14, height: 16, rx: 2.5, fill: '#d4ab60', stroke: RIG_STYLE.ink, 'stroke-width': 2.6 } },
            { tag: 'rect', attrs: { x: 32, y: -7.5, width: 4, height: 15, rx: 1, fill: '#7fd1e8', stroke: RIG_STYLE.ink, 'stroke-width': 1.6 } },
          ],
        },
      ],
    };
  },
};
