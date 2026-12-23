import type { ComicVfxId, StickmanExpression, StickmanPose } from '../shared/types.ts';
import type { SvgNode } from '../characters/types.ts';

export interface VfxDrawContext {
  ctx: CanvasRenderingContext2D;
  headX: number;
  headY: number;
  headR: number;
  hipX: number;
  hipY: number;
  groundY: number;
  scale: number;
  facingLeft?: boolean;
  timeSec: number;
  localTime: number;
  vfx: readonly ComicVfxId[];
  canvasWidth?: number;
  canvasHeight?: number;
}

/**
 * Automatically derives tasteful comic VFX overlays from a character's pose and emotion
 * when explicit VFX aren't already overriding the scene.
 */
export function resolveAutoVfx(
  pose: StickmanPose,
  expression: StickmanExpression,
  explicit?: readonly ComicVfxId[],
): ComicVfxId[] {
  const out = new Set<ComicVfxId>(explicit || []);

  // Emotion-driven comic cues
  if (expression === 'angry' || expression === 'evil') out.add('anger_vein');
  if (expression === 'concerned' || expression === 'terrified') out.add('sweat_drop');
  if (expression === 'confused') out.add('question_marks');
  if (expression === 'crying') out.add('tears');
  if (expression === 'blush') out.add('hearts');
  if (expression === 'dizzy') out.add('stars_orbit');
  if (expression === 'sleepy') out.add('zzz');

  // Action-driven comic cues
  if (pose === 'cry') out.add('tears');
  if (pose === 'sleep') out.add('zzz');
  if (pose === 'thinking') out.add('question_marks');
  if (pose === 'dance' || pose === 'kuthu_dance') out.add('music_notes');
  if (pose === 'kuthu_dance' || pose === 'running' || pose === 'jump' || pose === 'fall_down') {
    out.add('dust_puff');
  }
  if (pose === 'running' || pose === 'punch' || pose === 'kick' || pose === 'dodge') {
    out.add('speed_lines');
  }
  if (pose === 'punch' || pose === 'kick' || pose === 'slap' || pose === 'hit_recoil') {
    out.add('impact_star');
  }
  if (pose === 'knockout') out.add('stars_orbit');
  if (pose === 'celebrating' || pose === 'laugh') out.add('spark');

  return Array.from(out);
}

/**
 * Returns true if the active pose/VFX calls for a brief impact camera shake at `localTime`.
 */
export function computeImpactShake(
  pose: StickmanPose,
  vfx: readonly ComicVfxId[],
  localTime: number,
  minDim: number,
): { x: number; y: number } {
  const hasImpactPose = pose === 'punch' || pose === 'kick' || pose === 'slap' || pose === 'hit_recoil';
  const hasImpactFx = vfx.includes('impact_star');
  if (!hasImpactPose && !hasImpactFx) return { x: 0, y: 0 };

  // Sharp decaying burst during first 0.35s of impact beat, then settle
  const t = Math.max(0, localTime % 1.4);
  if (t > 0.36) return { x: 0, y: 0 };
  const decay = 1 - t / 0.36;
  const amp = minDim * 0.011 * decay * decay;
  return {
    x: Math.sin(localTime * 68) * amp,
    y: Math.cos(localTime * 54) * amp * 0.75,
  };
}

function drawHeartPath(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y + size * 0.35);
  ctx.bezierCurveTo(x - size, y - size * 0.3, x - size * 0.6, y - size * 1.1, x, y - size * 0.45);
  ctx.bezierCurveTo(x + size * 0.6, y - size * 1.1, x + size, y - size * 0.3, x, y + size * 0.35);
  ctx.closePath();
}

function drawStarburst(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  spikes: number,
  rotation: number,
): void {
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = rotation + (i * Math.PI) / spikes;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

/**
 * Renders lightweight deterministic comic VFX overlays onto a Canvas 2D context.
 */
export function drawComicVfx(params: VfxDrawContext): void {
  const { ctx, headX, headY, headR, hipX, groundY, scale, facingLeft, timeSec, localTime, vfx } = params;
  if (vfx.length === 0) return;

  const dir = facingLeft ? -1 : 1;

  ctx.save();
  for (const fx of vfx) {
    if (fx === 'anger_vein') {
      const pulse = 1 + Math.sin(timeSec * 12) * 0.16;
      const vx = headX + dir * headR * 0.66;
      const vy = headY - headR * 0.56;
      const r = headR * 0.28 * pulse;
      ctx.save();
      ctx.translate(vx, vy);
      ctx.strokeStyle = '#DC2626';
      ctx.lineWidth = Math.max(2, headR * 0.085);
      ctx.lineCap = 'round';
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        ctx.beginPath();
        ctx.moveTo(sx * r * 0.28, sy * r * 0.95);
        ctx.quadraticCurveTo(sx * r * 0.22, sy * r * 0.22, sx * r * 0.95, sy * r * 0.28);
        ctx.stroke();
      }
      ctx.restore();
    } else if (fx === 'sweat_drop') {
      const dropPhase = (timeSec * 1.45) % 1;
      const dx = headX + dir * headR * 0.78;
      const dy = headY - headR * 0.52 + dropPhase * headR * 0.62;
      const s = headR * 0.22 * (1 - dropPhase * 0.2);
      ctx.save();
      ctx.globalAlpha = Math.max(0.2, 1 - dropPhase * 0.85);
      ctx.fillStyle = '#38BDF8';
      ctx.strokeStyle = '#0C4A6E';
      ctx.lineWidth = Math.max(1.2, headR * 0.045);
      ctx.beginPath();
      ctx.moveTo(dx, dy - s * 1.25);
      ctx.quadraticCurveTo(dx + s * 0.95, dy + s * 0.15, dx, dy + s * 0.95);
      ctx.quadraticCurveTo(dx - s * 0.95, dy + s * 0.15, dx, dy - s * 1.25);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (fx === 'tears') {
      ctx.save();
      ctx.fillStyle = '#38BDF8';
      for (const side of [-1, 1]) {
        const ex = headX + side * headR * 0.34;
        for (let k = 0; k < 2; k++) {
          const p = (timeSec * 2.4 + k * 0.5 + (side === 1 ? 0.18 : 0)) % 1;
          const tx = ex + side * p * headR * 0.45;
          const ty = headY - headR * 0.04 + p * headR * 0.95;
          ctx.globalAlpha = 0.85 * (1 - p * 0.75);
          ctx.beginPath();
          ctx.ellipse(tx, ty, headR * 0.09, headR * 0.13, side * 0.25, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    } else if (fx === 'hearts') {
      ctx.save();
      for (let i = 0; i < 3; i++) {
        const p = (timeSec * 0.95 + i * 0.33) % 1;
        const hx = headX + Math.sin(timeSec * 3 + i * 2.1) * headR * 0.55 + (i - 1) * headR * 0.42;
        const hy = headY - headR * 0.95 - p * headR * 1.35;
        const hs = headR * (0.2 + (i % 2) * 0.08) * (0.85 + Math.sin(p * Math.PI) * 0.25);
        ctx.globalAlpha = Math.sin(p * Math.PI) * 0.92;
        ctx.fillStyle = i % 2 === 0 ? '#F43F5E' : '#FB7185';
        drawHeartPath(ctx, hx, hy, hs);
        ctx.fill();
      }
      ctx.restore();
    } else if (fx === 'impact_star') {
      const burstT = Math.min(1, (localTime % 0.9) / 0.28);
      const popScale = burstT < 0.5 ? 0.5 + burstT * 1.4 : 1.2 - (burstT - 0.5) * 0.55;
      const sx = headX + dir * headR * 1.65;
      const sy = headY + headR * 0.55;
      const outer = headR * 0.95 * popScale;
      ctx.save();
      ctx.globalAlpha = Math.max(0.25, 1 - Math.max(0, (localTime % 0.9) - 0.3) * 1.3);
      ctx.fillStyle = '#FACC15';
      ctx.strokeStyle = '#DC2626';
      ctx.lineWidth = Math.max(2, headR * 0.08);
      drawStarburst(ctx, sx, sy, outer, outer * 0.45, 7, timeSec * 1.8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      drawStarburst(ctx, sx, sy, outer * 0.45, outer * 0.2, 5, -timeSec * 2.4);
      ctx.fill();
      ctx.restore();
    } else if (fx === 'spark') {
      ctx.save();
      for (let i = 0; i < 4; i++) {
        const ang = timeSec * 1.4 + (i * Math.PI) / 2 + 0.4;
        const dist = headR * (1.15 + Math.sin(timeSec * 6 + i) * 0.16);
        const sx = headX + Math.cos(ang) * dist;
        const sy = headY - headR * 0.2 + Math.sin(ang) * dist * 0.72;
        const r = headR * (0.22 + Math.sin(timeSec * 9 + i * 2) * 0.07);
        ctx.fillStyle = i % 2 === 0 ? '#FBBF24' : '#FEF08A';
        drawStarburst(ctx, sx, sy, r, r * 0.32, 4, ang);
        ctx.fill();
      }
      ctx.restore();
    } else if (fx === 'speed_lines') {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = Math.max(1.8, scale * 0.01);
      ctx.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        const offset = ((timeSec * 240 + i * 67) % 100) / 100;
        const ly = headY - headR * 0.4 + i * scale * 0.16;
        const len = scale * (0.24 + (i % 3) * 0.12);
        const lx = hipX - dir * (scale * 0.28 + offset * scale * 0.42);
        ctx.globalAlpha = 0.65 * (1 - offset * 0.7);
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(lx - dir * len, ly);
        ctx.stroke();
      }
      ctx.restore();
    } else if (fx === 'dust_puff') {
      ctx.save();
      for (let i = 0; i < 3; i++) {
        const p = (timeSec * 2.1 + i * 0.33) % 1;
        const px = hipX - dir * (scale * 0.1 + p * scale * 0.36) + (i - 1) * scale * 0.07;
        const py = groundY - p * scale * 0.1;
        const r = scale * (0.045 + p * 0.065);
        ctx.globalAlpha = (1 - p) * 0.55;
        ctx.fillStyle = '#E7E5E4';
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if (fx === 'music_notes') {
      ctx.save();
      ctx.font = `700 ${Math.round(headR * 0.78)}px "DM Sans", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const glyphs = ['♪', '♫', '♪'];
      for (let i = 0; i < glyphs.length; i++) {
        const p = (timeSec * 0.9 + i * 0.33) % 1;
        const nx = headX + (i - 1) * headR * 0.85 + Math.sin(timeSec * 5 + i * 2) * headR * 0.2;
        const ny = headY - headR * 0.9 - p * headR * 1.4;
        ctx.globalAlpha = Math.sin(p * Math.PI) * 0.95;
        ctx.fillStyle = i % 2 === 0 ? '#F59E0B' : '#38BDF8';
        ctx.fillText(glyphs[i], nx, ny);
      }
      ctx.restore();
    } else if (fx === 'zzz') {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < 3; i++) {
        const p = (timeSec * 0.65 + i * 0.33) % 1;
        const zx = headX + dir * (headR * 0.55 + p * headR * 0.75);
        const zy = headY - headR * 0.75 - p * headR * 1.5;
        const fs = Math.round(headR * (0.38 + p * 0.34));
        ctx.globalAlpha = Math.sin(p * Math.PI) * 0.9;
        ctx.font = `800 ${fs}px "DM Sans", system-ui, sans-serif`;
        ctx.fillStyle = '#93C5FD';
        ctx.fillText('Z', zx, zy);
      }
      ctx.restore();
    } else if (fx === 'question_marks') {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < 2; i++) {
        const bob = Math.sin(timeSec * 4.5 + i * 1.8) * headR * 0.14;
        const qx = headX + (i === 0 ? -0.65 : 0.75) * headR;
        const qy = headY - headR * 1.25 + bob;
        ctx.font = `800 ${Math.round(headR * (i === 0 ? 0.66 : 0.86))}px "DM Sans", system-ui, sans-serif`;
        ctx.fillStyle = '#F59E0B';
        ctx.strokeStyle = '#18181B';
        ctx.lineWidth = Math.max(1.5, headR * 0.06);
        ctx.strokeText('?', qx, qy);
        ctx.fillText('?', qx, qy);
      }
      ctx.restore();
    } else if (fx === 'stars_orbit') {
      ctx.save();
      const orbitY = headY - headR * 1.15;
      const rx = headR * 0.9;
      const ry = headR * 0.25;
      for (let i = 0; i < 3; i++) {
        const ang = timeSec * 4.8 + (i * Math.PI * 2) / 3;
        const sx = headX + Math.cos(ang) * rx;
        const sy = orbitY + Math.sin(ang) * ry;
        const r = headR * (0.2 + (Math.sin(ang) > 0 ? 0.07 : -0.03));
        ctx.fillStyle = '#FACC15';
        ctx.strokeStyle = '#92400E';
        ctx.lineWidth = Math.max(1, headR * 0.04);
        drawStarburst(ctx, sx, sy, r, r * 0.42, 5, ang);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  ctx.restore();
}

/**
 * Builds deterministic SVG comic VFX nodes anchored around a Village Rig head/torso.
 */
export function buildComicVfxSvgNodes(
  vfx: readonly ComicVfxId[],
  cx: number,
  headCenterY: number,
  headR: number,
  timeSec: number,
): SvgNode[] {
  const nodes: SvgNode[] = [];
  for (const fx of vfx) {
    if (fx === 'anger_vein') {
      const pulse = 1 + Math.sin(timeSec * 12) * 0.14;
      const r = headR * 0.26 * pulse;
      const vx = cx + headR * 0.65;
      const vy = headCenterY - headR * 0.56;
      nodes.push({
        tag: 'g',
        attrs: { id: 'vfx_anger_vein', transform: `translate(${vx.toFixed(1)}, ${vy.toFixed(1)})` },
        children: [
          {
            tag: 'path',
            attrs: {
              d: `M ${(-r * 0.28).toFixed(1)} ${(-r * 0.95).toFixed(1)} Q ${(-r * 0.2).toFixed(1)} ${(-r * 0.2).toFixed(1)} ${(-r * 0.95).toFixed(1)} ${(-r * 0.28).toFixed(1)} M ${(r * 0.28).toFixed(1)} ${(-r * 0.95).toFixed(1)} Q ${(r * 0.2).toFixed(1)} ${(-r * 0.2).toFixed(1)} ${(r * 0.95).toFixed(1)} ${(-r * 0.28).toFixed(1)} M ${(r * 0.28).toFixed(1)} ${(r * 0.95).toFixed(1)} Q ${(r * 0.2).toFixed(1)} ${(r * 0.2).toFixed(1)} ${(r * 0.95).toFixed(1)} ${(r * 0.28).toFixed(1)} M ${(-r * 0.28).toFixed(1)} ${(r * 0.95).toFixed(1)} Q ${(-r * 0.2).toFixed(1)} ${(r * 0.2).toFixed(1)} ${(-r * 0.95).toFixed(1)} ${(r * 0.28).toFixed(1)}`,
              stroke: '#DC2626',
              'stroke-width': 3.2,
              'stroke-linecap': 'round',
              fill: 'none',
            },
          },
        ],
      });
    } else if (fx === 'sweat_drop') {
      const p = (timeSec * 1.45) % 1;
      const dx = cx + headR * 0.78;
      const dy = headCenterY - headR * 0.45 + p * headR * 0.55;
      const s = headR * 0.2;
      nodes.push({
        tag: 'path',
        attrs: {
          id: 'vfx_sweat_drop',
          d: `M ${dx.toFixed(1)} ${(dy - s * 1.2).toFixed(1)} Q ${(dx + s).toFixed(1)} ${(dy + s * 0.1).toFixed(1)} ${dx.toFixed(1)} ${(dy + s * 0.9).toFixed(1)} Q ${(dx - s).toFixed(1)} ${(dy + s * 0.1).toFixed(1)} ${dx.toFixed(1)} ${(dy - s * 1.2).toFixed(1)} Z`,
          fill: '#38BDF8',
          stroke: '#0C4A6E',
          'stroke-width': 1.5,
          opacity: (1 - p * 0.7).toFixed(2),
        },
      });
    } else if (fx === 'tears') {
      for (const side of [-1, 1]) {
        const p = (timeSec * 2.2 + (side === 1 ? 0.25 : 0)) % 1;
        nodes.push({
          tag: 'ellipse',
          attrs: {
            cx: (cx + side * headR * 0.34 + side * p * 12).toFixed(1),
            cy: (headCenterY + p * headR * 0.75).toFixed(1),
            rx: 3.5,
            ry: 5,
            fill: '#38BDF8',
            opacity: (0.9 * (1 - p * 0.7)).toFixed(2),
          },
        });
      }
    } else if (fx === 'stars_orbit') {
      const orbitY = headCenterY - headR * 1.15;
      for (let i = 0; i < 3; i++) {
        const ang = timeSec * 4.8 + (i * Math.PI * 2) / 3;
        const sx = cx + Math.cos(ang) * headR * 0.9;
        const sy = orbitY + Math.sin(ang) * headR * 0.22;
        nodes.push({
          tag: 'circle',
          attrs: {
            cx: sx.toFixed(1),
            cy: sy.toFixed(1),
            r: (4.5 + (Math.sin(ang) > 0 ? 1.5 : 0)).toFixed(1),
            fill: '#FACC15',
            stroke: '#92400E',
            'stroke-width': 1.4,
          },
        });
      }
    } else if (fx === 'impact_star') {
      const sx = cx + headR * 1.45;
      const sy = headCenterY + headR * 0.2;
      const r = headR * 0.65;
      nodes.push({
        tag: 'polygon',
        attrs: {
          id: 'vfx_impact_star',
          points: Array.from({ length: 12 }, (_, idx) => {
            const rad = idx % 2 === 0 ? r : r * 0.44;
            const ang = timeSec * 2 + (idx * Math.PI) / 6;
            return `${(sx + Math.cos(ang) * rad).toFixed(1)},${(sy + Math.sin(ang) * rad).toFixed(1)}`;
          }).join(' '),
          fill: '#FACC15',
          stroke: '#DC2626',
          'stroke-width': 2.2,
        },
      });
    } else if (fx === 'hearts') {
      const p = (timeSec * 0.9) % 1;
      const hx = cx + headR * 0.62;
      const hy = headCenterY - headR * 0.95 - p * 18;
      nodes.push({
        tag: 'circle',
        attrs: {
          cx: hx.toFixed(1),
          cy: hy.toFixed(1),
          r: 6,
          fill: '#F43F5E',
          opacity: (Math.sin(p * Math.PI) * 0.9).toFixed(2),
        },
      });
    } else if (fx === 'question_marks') {
      nodes.push({
        tag: 'path',
        attrs: {
          d: `M ${(cx + headR * 0.65).toFixed(1)} ${(headCenterY - headR * 1.15).toFixed(1)} c 0 -10 14 -10 14 -2 c 0 5 -7 6 -7 12`,
          stroke: '#F59E0B',
          'stroke-width': 3.5,
          'stroke-linecap': 'round',
          fill: 'none',
        },
      });
      nodes.push({
        tag: 'circle',
        attrs: {
          cx: (cx + headR * 0.65 + 7).toFixed(1),
          cy: (headCenterY - headR * 1.15 + 17).toFixed(1),
          r: 2.3,
          fill: '#F59E0B',
        },
      });
    }
  }
  return nodes;
}
