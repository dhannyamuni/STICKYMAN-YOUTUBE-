import { RIG_STYLE } from '../RigBase.tsx';
import type { SvgNode, VillageRigDef } from '../types.ts';

function buildSpokedWheel(cx: number, cy: number, r: number, angleDeg: number): SvgNode {
  const spokes: SvgNode[] = [];
  for (let i = 0; i < 8; i++) {
    const a = ((i * 22.5) * Math.PI) / 180;
    spokes.push({
      tag: 'line',
      attrs: {
        x1: (-Math.cos(a) * r).toFixed(1),
        y1: (-Math.sin(a) * r).toFixed(1),
        x2: (Math.cos(a) * r).toFixed(1),
        y2: (Math.sin(a) * r).toFixed(1),
        stroke: '#3c4b52',
        'stroke-width': 1.6,
      },
    });
  }
  return {
    tag: 'g',
    attrs: { transform: `translate(${cx}, ${cy})` },
    children: [
      { tag: 'circle', attrs: { cx: 0, cy: 0, r: r + 3, fill: 'none', stroke: '#2c3135', 'stroke-width': 5.5 } },
      { tag: 'circle', attrs: { cx: 0, cy: 0, r: r - 1, fill: 'none', stroke: '#93a6ab', 'stroke-width': 2.2 } },
      { tag: 'g', attrs: { transform: `rotate(${angleDeg.toFixed(1)})` }, children: spokes },
      { tag: 'circle', attrs: { cx: 0, cy: 0, r: 4.5, fill: '#5d878f', stroke: RIG_STYLE.ink, 'stroke-width': 2 } },
    ],
  };
}

export const messengerRig: VillageRigDef = {
  id: 'messenger',
  number: '01',
  name: 'The Messenger',
  role: 'Village Courier',
  defaultVoice: 'en-US-AndrewNeural',
  defaultVoiceLabel: 'Andrew (Young Male)',
  accentColor: '#c94030',
  actionLabel: 'Riding & Waving Letter',
  viewBoxWidth: 400,
  cx: 184,
  heightScale: 0.96,
  shadowRx: 118,
  shadowOffsetX: 2,
  defaultEyebrows: 'happy',
  computePose(timeSec, _mode, base) {
    const pedal = timeSec * 5.2;
    const wheelAngle = (timeSec * 190) % 360;
    const scarfWave = Math.sin(timeSec * 6.2);
    const wave = Math.sin(timeSec * 4.4);
    const legSin = Math.sin(pedal);
    return {
      ...base,
      bobY: Math.sin(pedal * 2) * 3.2 - 14,
      torsoTilt: 8 + Math.sin(pedal) * 1.4,
      headTilt: -4 + Math.sin(timeSec * 2.1) * 1.5,
      // Rear hand on handlebar, front hand raised waving the cream envelope
      leftArm: { upper: -48 + Math.sin(pedal) * 2, elbow: 18 },
      rightArm: { upper: -124 + wave * 12, elbow: -26 + wave * 8 },
      leftLeg: { upper: -22 + legSin * 20, elbow: 38 + Math.cos(pedal) * 16 },
      rightLeg: { upper: -22 - legSin * 20, elbow: 38 - Math.cos(pedal) * 16 },
      extra: { wheelAngle, pedalAngle: (pedal * 180) / Math.PI, scarfWave },
    };
  },
  buildLayers(geom, pose) {
    const cx = geom.cx;
    const sw = geom.strokeWeight;
    const wheelAngle = pose.extra?.wheelAngle ?? 0;
    const pedalRad = ((pose.extra?.pedalAngle ?? 0) * Math.PI) / 180;
    const scarfWave = pose.extra?.scarfWave ?? 0;
    const groundY = geom.baselineY;
    const wheelR = 44;
    const wheelY = groundY - wheelR - 3;
    const rearX = cx - 76;
    const frontX = cx + 82;
    const crankX = cx + 2;
    const crankY = wheelY + 2;
    const seatX = cx - 22;
    const seatY = wheelY - 68;
    const stemX = cx + 60;
    const stemY = wheelY - 76;

    const px1 = crankX + Math.cos(pedalRad) * 16;
    const py1 = crankY + Math.sin(pedalRad) * 16;

    return {
      backProp: [
        // Flowing red scarf tails behind rider
        {
          tag: 'g',
          attrs: { id: 'scarf', transform: `translate(${cx - 10}, ${geom.shoulderY + 2})` },
          children: [
            {
              tag: 'path',
              attrs: {
                d: `M 0 0 Q ${-34} ${-4 + scarfWave * 10} ${-76} ${12 + scarfWave * 16} L ${-64} ${26 + scarfWave * 14} Q ${-28} ${10 + scarfWave * 8} 4 10 Z`,
                fill: '#c94030',
                stroke: RIG_STYLE.ink,
                'stroke-width': 3.2,
                'stroke-linejoin': 'round',
              },
            },
            {
              tag: 'path',
              attrs: {
                d: `M -2 6 Q ${-28} ${18 - scarfWave * 8} ${-56} ${36 - scarfWave * 12} L ${-42} ${43 - scarfWave * 10} Q ${-18} ${24 - scarfWave * 5} 8 12 Z`,
                fill: '#a83123',
                stroke: RIG_STYLE.ink,
                'stroke-width': 3,
                'stroke-linejoin': 'round',
              },
            },
          ],
        },
        // Vintage blue-teal bicycle behind legs
        {
          tag: 'g',
          attrs: { id: 'bicycle', transform: `translate(0, 14)` },
          children: [
            buildSpokedWheel(rearX, wheelY, wheelR, wheelAngle),
            buildSpokedWheel(frontX, wheelY, wheelR, wheelAngle),
            // Rear luggage rack
            {
              tag: 'path',
              attrs: {
                d: `M ${rearX - 18} ${wheelY - 50} L ${rearX + 34} ${wheelY - 50} M ${rearX - 10} ${wheelY - 50} L ${rearX} ${wheelY} M ${rearX + 26} ${wheelY - 50} L ${seatX - 12} ${seatY + 12}`,
                stroke: '#44656c',
                'stroke-width': 3.5,
                fill: 'none',
              },
            },
            // Teal bicycle diamond frame
            {
              tag: 'path',
              attrs: {
                d: `M ${rearX} ${wheelY} L ${seatX} ${seatY} L ${stemX} ${stemY + 10} L ${crankX} ${crankY} Z M ${rearX} ${wheelY} L ${crankX} ${crankY} M ${frontX} ${wheelY} L ${stemX} ${stemY - 4}`,
                fill: 'none',
                stroke: '#5d878f',
                'stroke-width': 6.5,
                'stroke-linejoin': 'round',
              },
            },
            {
              tag: 'path',
              attrs: {
                d: `M ${rearX} ${wheelY} L ${seatX} ${seatY} L ${stemX} ${stemY + 10} L ${crankX} ${crankY} Z M ${rearX} ${wheelY} L ${crankX} ${crankY} M ${frontX} ${wheelY} L ${stemX} ${stemY - 4}`,
                fill: 'none',
                stroke: RIG_STYLE.ink,
                'stroke-width': 2.2,
                'stroke-linejoin': 'round',
              },
            },
            // Leather seat
            {
              tag: 'path',
              attrs: {
                d: `M ${seatX - 22} ${seatY - 4} Q ${seatX} ${seatY - 12} ${seatX + 18} ${seatY - 2} Q ${seatX + 2} ${seatY + 6} ${seatX - 18} ${seatY + 2} Z`,
                fill: '#6e472b',
                stroke: RIG_STYLE.ink,
                'stroke-width': 2.8,
              },
            },
            // Handlebars & small bell
            {
              tag: 'path',
              attrs: {
                d: `M ${stemX} ${stemY} L ${stemX - 4} ${stemY - 18} Q ${stemX - 18} ${stemY - 22} ${stemX - 30} ${stemY - 14}`,
                fill: 'none',
                stroke: '#c9d4d6',
                'stroke-width': 5,
              },
            },
            {
              tag: 'circle',
              attrs: { cx: stemX - 12, cy: stemY - 22, r: 4.5, fill: '#d8b24c', stroke: RIG_STYLE.ink, 'stroke-width': 1.8 },
            },
            // Crank & pedal
            {
              tag: 'circle',
              attrs: { cx: crankX, cy: crankY, r: 10, fill: '#455a60', stroke: RIG_STYLE.ink, 'stroke-width': 2.6 },
            },
            {
              tag: 'line',
              attrs: { x1: crankX, y1: crankY, x2: px1.toFixed(1), y2: py1.toFixed(1), stroke: '#2c3135', 'stroke-width': 4 },
            },
            {
              tag: 'rect',
              attrs: { x: px1 - 8, y: py1 - 3, width: 16, height: 6, rx: 2, fill: '#1c1c1c' },
            },
          ],
        },
      ],
      torsoOverlay: [
        // Crossbody strap
        {
          tag: 'line',
          attrs: {
            x1: cx + 12,
            y1: geom.shoulderY - 2,
            x2: cx - 22,
            y2: geom.hipY - 8,
            stroke: '#6c4529',
            'stroke-width': 5.5,
          },
        },
        // Red scarf knot collar
        {
          tag: 'ellipse',
          attrs: {
            cx,
            cy: geom.shoulderY,
            rx: 22,
            ry: 8.5,
            fill: '#c94030',
            stroke: RIG_STYLE.ink,
            'stroke-width': 3.2,
          },
        },
        // Brown leather messenger bag at side hip
        {
          tag: 'g',
          attrs: { transform: `translate(${cx - 42}, ${geom.hipY - 24})` },
          children: [
            { tag: 'rect', attrs: { x: 0, y: 0, width: 34, height: 28, rx: 5, fill: '#8d5c38', stroke: RIG_STYLE.ink, 'stroke-width': 3.2 } },
            { tag: 'path', attrs: { d: 'M 0 8 Q 17 18 34 8 L 34 3 Q 34 0 30 0 L 4 0 Q 0 0 0 3 Z', fill: '#a16c44', stroke: RIG_STYLE.ink, 'stroke-width': 2.6 } },
            { tag: 'rect', attrs: { x: 14, y: 12, width: 6, height: 7, rx: 1.5, fill: '#d8b24c', stroke: RIG_STYLE.ink, 'stroke-width': 1.8 } },
          ],
        },
      ],
      hat: [
        // Olive-brown flat cap
        {
          tag: 'path',
          attrs: {
            d: `M ${-geom.headR * 1.02} ${-geom.headR * 0.56} Q ${-geom.headR * 0.25} ${-geom.headR * 1.32} ${geom.headR * 1.02} ${-geom.headR * 0.66} Q ${geom.headR * 1.38} ${-geom.headR * 0.54} ${geom.headR * 1.3} ${-geom.headR * 0.36} Q ${geom.headR * 0.2} ${-geom.headR * 0.52} ${-geom.headR * 1.02} ${-geom.headR * 0.44} Z`,
            fill: '#6c694a',
            stroke: RIG_STYLE.ink,
            'stroke-width': sw * 0.85,
            'stroke-linejoin': 'round',
          },
        },
        {
          tag: 'path',
          attrs: {
            d: `M ${-geom.headR * 0.7} ${-geom.headR * 0.78} Q ${geom.headR * 0.2} ${-geom.headR * 1.02} ${geom.headR * 0.82} ${-geom.headR * 0.72}`,
            fill: 'none',
            stroke: '#8a8662',
            'stroke-width': 2.4,
          },
        },
      ],
      rightHandProp: [
        // Cream paper envelope held aloft
        {
          tag: 'g',
          attrs: { transform: 'translate(2, -16) rotate(-145)' },
          children: [
            { tag: 'rect', attrs: { x: -20, y: -13, width: 40, height: 26, rx: 3, fill: '#f4e8c9', stroke: RIG_STYLE.ink, 'stroke-width': 3 } },
            { tag: 'path', attrs: { d: 'M -19 -12 L 0 4 L 19 -12', fill: 'none', stroke: RIG_STYLE.ink, 'stroke-width': 2.4 } },
            { tag: 'circle', attrs: { cx: 0, cy: 3, r: 3.4, fill: '#c94030' } },
          ],
        },
      ],
    };
  },
};
