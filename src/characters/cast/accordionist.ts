import { RIG_STYLE } from '../RigBase.tsx';
import type { SvgNode, VillageRigDef } from '../types.ts';

export const accordionistRig: VillageRigDef = {
  id: 'accordionist',
  number: '06',
  name: 'The Accordionist',
  role: 'Street Musician',
  defaultVoice: 'en-US-BrianNeural',
  defaultVoiceLabel: 'Brian (Cheerful Male)',
  accentColor: '#b53a2d',
  actionLabel: 'Playing Red Accordion',
  heightScale: 1.0,
  shadowRx: 54,
  defaultEyebrows: 'happy',
  computePose(timeSec, _mode, base) {
    const beat = timeSec * 4.4;
    const squeeze = Math.sin(beat);
    const tap = Math.max(0, Math.sin(beat));
    return {
      ...base,
      bobY: -Math.abs(squeeze) * 4.8,
      torsoTilt: squeeze * 4.8,
      headTilt: -squeeze * 5.2,
      leftArm: { upper: -38 + squeeze * 8, elbow: -48 },
      rightArm: { upper: 36 - squeeze * 8, elbow: 52 },
      // Lively stepped-up foot-tapping bounce
      leftLeg: { upper: 6, elbow: -4 },
      rightLeg: { upper: -14 - tap * 18, elbow: 18 + tap * 22 },
      extra: { squeeze },
    };
  },
  buildLayers(geom, pose) {
    const cx = geom.cx;
    const sw = geom.strokeWeight;
    const squeeze = pose.extra?.squeeze ?? 0;
    const bellowsHalf = 14 + squeeze * 6.5;

    const bellowsLines: SvgNode[] = [];
    for (let i = -2; i <= 2; i++) {
      const lx = (i * bellowsHalf) / 2.6;
      bellowsLines.push({
        tag: 'line',
        attrs: { x1: lx.toFixed(1), y1: -16, x2: lx.toFixed(1), y2: 16, stroke: '#1f1d1c', 'stroke-width': 2.1 },
      });
    }

    return {
      torsoOverlay: [
        // Brown vest (#5f4837) with small bow tie
        {
          tag: 'path',
          attrs: {
            d: `M ${cx - 19} ${geom.shoulderY + 4} L ${cx + 19} ${geom.shoulderY + 4} L ${cx + 21} ${geom.hipY + 8} Q ${cx} ${geom.hipY + 14} ${cx - 21} ${geom.hipY + 8} Z`,
            fill: '#5f4837',
            stroke: RIG_STYLE.ink,
            'stroke-width': 3.2,
            'stroke-linejoin': 'round',
          },
        },
        {
          tag: 'path',
          attrs: {
            d: `M ${cx - 10} ${geom.shoulderY + 4} L ${cx} ${geom.shoulderY + 28} L ${cx + 10} ${geom.shoulderY + 4} Z`,
            fill: '#f7f5ee',
            stroke: RIG_STYLE.ink,
            'stroke-width': 2.2,
          },
        },
        {
          tag: 'path',
          attrs: {
            d: `M ${cx - 11} ${geom.shoulderY + 4} L ${cx} ${geom.shoulderY + 9} L ${cx - 11} ${geom.shoulderY + 14} Z M ${cx + 11} ${geom.shoulderY + 4} L ${cx} ${geom.shoulderY + 9} L ${cx + 11} ${geom.shoulderY + 14} Z`,
            fill: '#3a2a1e',
            stroke: RIG_STYLE.ink,
            'stroke-width': 1.8,
          },
        },
      ],
      hat: [
        // Brown flat cap (#6d5642)
        {
          tag: 'path',
          attrs: {
            d: `M ${-geom.headR * 1.02} ${-geom.headR * 0.56} Q ${-geom.headR * 0.25} ${-geom.headR * 1.32} ${geom.headR * 1.02} ${-geom.headR * 0.66} Q ${geom.headR * 1.36} ${-geom.headR * 0.54} ${geom.headR * 1.28} ${-geom.headR * 0.36} Q ${geom.headR * 0.2} ${-geom.headR * 0.52} ${-geom.headR * 1.02} ${-geom.headR * 0.44} Z`,
            fill: '#6d5642',
            stroke: RIG_STYLE.ink,
            'stroke-width': sw * 0.84,
          },
        },
      ],
      frontProp: [
        // Detailed red-and-cream accordion (#b53a2d) with pleated bellows and black/white keys
        {
          tag: 'g',
          attrs: { transform: `translate(${cx}, ${geom.hipY - 26}) rotate(${(squeeze * 4).toFixed(1)})` },
          children: [
            { tag: 'rect', attrs: { x: -bellowsHalf, y: -17, width: bellowsHalf * 2, height: 34, fill: '#ebe3d5', stroke: RIG_STYLE.ink, 'stroke-width': 2.6 } },
            ...bellowsLines,
            // Left red bass box
            { tag: 'rect', attrs: { x: -bellowsHalf - 17, y: -22, width: 18, height: 44, rx: 4, fill: '#b53a2d', stroke: RIG_STYLE.ink, 'stroke-width': 3 } },
            { tag: 'circle', attrs: { cx: -bellowsHalf - 8, cy: -10, r: 2.2, fill: '#f7f5ee' } },
            { tag: 'circle', attrs: { cx: -bellowsHalf - 8, cy: -2, r: 2.2, fill: '#f7f5ee' } },
            { tag: 'circle', attrs: { cx: -bellowsHalf - 8, cy: 6, r: 2.2, fill: '#f7f5ee' } },
            { tag: 'circle', attrs: { cx: -bellowsHalf - 8, cy: 14, r: 2.2, fill: '#f7f5ee' } },
            // Right red treble box with black & white piano keys
            { tag: 'rect', attrs: { x: bellowsHalf - 1, y: -22, width: 22, height: 44, rx: 4, fill: '#b53a2d', stroke: RIG_STYLE.ink, 'stroke-width': 3 } },
            { tag: 'rect', attrs: { x: bellowsHalf + 6, y: -17, width: 11, height: 34, rx: 1.5, fill: '#f8f6f0', stroke: RIG_STYLE.ink, 'stroke-width': 1.8 } },
            { tag: 'path', attrs: { d: `M ${bellowsHalf + 6} -10 L ${bellowsHalf + 17} -10 M ${bellowsHalf + 6} -3 L ${bellowsHalf + 17} -3 M ${bellowsHalf + 6} 4 L ${bellowsHalf + 17} 4 M ${bellowsHalf + 6} 11 L ${bellowsHalf + 17} 11`, stroke: RIG_STYLE.ink, 'stroke-width': 1.4 } },
            // Black sharp keys
            { tag: 'rect', attrs: { x: bellowsHalf + 6, y: -12, width: 6, height: 3.4, fill: '#1c1c1c' } },
            { tag: 'rect', attrs: { x: bellowsHalf + 6, y: -5, width: 6, height: 3.4, fill: '#1c1c1c' } },
            { tag: 'rect', attrs: { x: bellowsHalf + 6, y: 2, width: 6, height: 3.4, fill: '#1c1c1c' } },
            { tag: 'rect', attrs: { x: bellowsHalf + 6, y: 9, width: 6, height: 3.4, fill: '#1c1c1c' } },
          ],
        },
      ],
    };
  },
};
