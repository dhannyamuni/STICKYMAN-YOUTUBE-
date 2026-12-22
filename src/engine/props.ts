import type { SceneProp } from '../shared/types.ts';

export interface PropStyleColors {
  stroke: string;
  accent: string;
  fillSoft: string;
  lineWidth: number;
}

/**
 * Draw a procedural vector prop centered at (0, 0) within ~[-1, 1] * radius.
 * Returns approximate active pen nib tip position when progress < 1 (used by Whiteboard mode).
 */
export function drawProp(
  ctx: CanvasRenderingContext2D,
  prop: SceneProp,
  radius: number,
  timeSec: number,
  drawProgress: number,
  colors: PropStyleColors,
): { x: number; y: number } | null {
  if (prop === 'none') return null;

  const p = Math.max(0.01, Math.min(1, drawProgress));
  ctx.save();
  ctx.strokeStyle = colors.stroke;
  ctx.lineWidth = colors.lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Reveal animation helper using dash array so Whiteboard draws stroke-by-stroke
  const applyDash = (approxLen: number, startFrac: number, endFrac: number) => {
    const local = Math.max(0, Math.min(1, (p - startFrac) / Math.max(0.01, endFrac - startFrac)));
    if (local <= 0) return 0;
    if (local < 1) {
      ctx.setLineDash([approxLen * local, approxLen * 2]);
    } else {
      ctx.setLineDash([]);
    }
    return local;
  };

  let nib: { x: number; y: number } | null = null;
  const r = radius;

  switch (prop) {
    case 'lightbulb': {
      const f = applyDash(r * 4.5, 0, 0.55);
      if (f > 0) {
        ctx.beginPath();
        ctx.arc(0, -r * 0.14, r * 0.42, Math.PI * 0.78, Math.PI * 0.22, false);
        ctx.lineTo(r * 0.2, r * 0.42);
        ctx.lineTo(-r * 0.2, r * 0.42);
        ctx.closePath();
        ctx.fillStyle = colors.fillSoft;
        if (p > 0.75) ctx.fill();
        ctx.stroke();
        if (p < 0.55) nib = { x: Math.cos(f * Math.PI * 2) * r * 0.35, y: -r * 0.14 + Math.sin(f * Math.PI * 2) * r * 0.35 };
      }

      const f2 = applyDash(r * 1.4, 0.55, 0.78);
      if (f2 > 0) {
        ctx.beginPath();
        ctx.moveTo(-r * 0.18, r * 0.52);
        ctx.lineTo(r * 0.18, r * 0.52);
        ctx.moveTo(-r * 0.14, r * 0.62);
        ctx.lineTo(r * 0.14, r * 0.62);
        ctx.stroke();
      }

      const f3 = applyDash(r * 3, 0.75, 1.0);
      if (f3 > 0) {
        ctx.strokeStyle = colors.accent;
        const pulse = 1 + Math.sin(timeSec * 4) * 0.08;
        for (let i = 0; i < 6; i++) {
          const ang = -Math.PI + (i / 5) * Math.PI;
          ctx.beginPath();
          ctx.moveTo(Math.cos(ang) * r * 0.58, -r * 0.14 + Math.sin(ang) * r * 0.58);
          ctx.lineTo(Math.cos(ang) * r * 0.76 * pulse, -r * 0.14 + Math.sin(ang) * r * 0.76 * pulse);
          ctx.stroke();
        }
        if (p < 1) nib = { x: r * 0.65, y: -r * 0.45 };
      }
      break;
    }

    case 'chart': {
      const f = applyDash(r * 3.8, 0, 0.38);
      if (f > 0) {
        ctx.beginPath();
        ctx.moveTo(-r * 0.75, -r * 0.6);
        ctx.lineTo(-r * 0.75, r * 0.55);
        ctx.lineTo(r * 0.8, r * 0.55);
        ctx.stroke();
        if (p < 0.38) nib = { x: -r * 0.75 + f * r * 1.4, y: r * 0.55 };
      }

      const bars = [0.22, 0.34, 0.5, 0.82];
      const f2 = applyDash(r * 3, 0.35, 0.75);
      if (f2 > 0) {
        ctx.setLineDash([]);
        ctx.fillStyle = colors.fillSoft;
        bars.forEach((h, i) => {
          const grow = Math.max(0, Math.min(1, (f2 - i * 0.12) / 0.45));
          const bw = r * 0.22;
          const bx = -r * 0.56 + i * r * 0.34;
          const bh = h * r * 1.05 * grow;
          ctx.fillRect(bx, r * 0.55 - bh, bw, bh);
          ctx.strokeRect(bx, r * 0.55 - bh, bw, bh);
        });
      }

      const f3 = applyDash(r * 2.6, 0.7, 1);
      if (f3 > 0) {
        ctx.strokeStyle = colors.accent;
        ctx.lineWidth = colors.lineWidth * 1.2;
        ctx.beginPath();
        ctx.moveTo(-r * 0.52, r * 0.36);
        ctx.quadraticCurveTo(r * 0.05, r * 0.22, r * 0.62, -r * 0.52);
        ctx.stroke();
        if (p > 0.92) {
          ctx.beginPath();
          ctx.moveTo(r * 0.44, -r * 0.52);
          ctx.lineTo(r * 0.62, -r * 0.52);
          ctx.lineTo(r * 0.58, -r * 0.34);
          ctx.stroke();
        }
        if (p < 1) nib = { x: r * 0.6, y: -r * 0.5 };
      }
      break;
    }

    case 'coin-stack': {
      const stacks = [
        { x: -r * 0.46, count: 2 },
        { x: 0, count: 4 },
        { x: r * 0.46, count: 6 },
      ];
      let drawn = 0;
      const total = 12;
      const segSpan = 0.8 / total;
      for (const stack of stacks) {
        for (let i = 0; i < stack.count; i++) {
          const startFrac = drawn * segSpan;
          const endFrac = startFrac + segSpan * 1.35;
          const localF = applyDash(r * 1.05, startFrac, endFrac);
          if (localF > 0) {
            const ease = 1 - Math.pow(1 - localF, 3);
            const y = r * 0.48 - i * r * 0.14;
            ctx.save();
            ctx.globalAlpha = Math.min(1, ease * 1.15);
            ctx.translate(stack.x, y);
            ctx.scale(0.65 + 0.35 * ease, 0.65 + 0.35 * ease);
            ctx.fillStyle = i === stack.count - 1 ? colors.fillSoft : 'transparent';
            ctx.beginPath();
            ctx.ellipse(0, 0, r * 0.2, r * 0.08, 0, 0, Math.PI * 2);
            if (localF > 0.7) ctx.fill();
            ctx.stroke();
            ctx.restore();
            if (p < 0.82 && localF < 1) {
              const ang = localF * Math.PI * 2;
              nib = {
                x: stack.x + Math.cos(ang) * r * 0.2,
                y: y + Math.sin(ang) * r * 0.08,
              };
            }
          }
          drawn++;
        }
      }
      const fTrend = applyDash(r * 1.6, 0.78, 1.0);
      if (fTrend > 0) {
        ctx.strokeStyle = colors.accent;
        ctx.beginPath();
        ctx.moveTo(-r * 0.5, r * 0.05);
        ctx.quadraticCurveTo(-r * 0.05, -r * 0.2, r * 0.48, -r * 0.58);
        ctx.stroke();
        if (p < 1) {
          const t = fTrend;
          const inv = 1 - t;
          nib = {
            x: inv * inv * (-r * 0.5) + 2 * inv * t * (-r * 0.05) + t * t * (r * 0.48),
            y: inv * inv * (r * 0.05) + 2 * inv * t * (-r * 0.2) + t * t * (-r * 0.58),
          };
        }
      }
      break;
    }

    case 'clock': {
      const f = applyDash(r * 4.2, 0, 0.55);
      if (f > 0) {
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.64, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * f);
        ctx.stroke();
        if (p < 0.55) {
          const ang = -Math.PI / 2 + Math.PI * 2 * f;
          nib = { x: Math.cos(ang) * r * 0.64, y: Math.sin(ang) * r * 0.64 };
        }
      }
      if (p > 0.55) {
        ctx.setLineDash([]);
        for (let i = 0; i < 12; i++) {
          const ang = (i / 12) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(ang) * r * 0.5, Math.sin(ang) * r * 0.5);
          ctx.lineTo(Math.cos(ang) * r * 0.58, Math.sin(ang) * r * 0.58);
          ctx.stroke();
        }
        // Animated clock hands
        const minAng = timeSec * 1.4 - Math.PI / 2;
        const hrAng = timeSec * 0.2 - Math.PI / 3;
        ctx.strokeStyle = colors.accent;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(minAng) * r * 0.42, Math.sin(minAng) * r * 0.42);
        ctx.stroke();
        ctx.strokeStyle = colors.stroke;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(hrAng) * r * 0.28, Math.sin(hrAng) * r * 0.28);
        ctx.stroke();
      }
      break;
    }

    case 'laptop': {
      const f = applyDash(r * 4, 0, 0.6);
      if (f > 0) {
        ctx.strokeRect(-r * 0.62, -r * 0.45, r * 1.24, r * 0.78);
        if (p < 0.6) nib = { x: r * 0.62, y: r * 0.33 };
      }
      const f2 = applyDash(r * 3, 0.55, 0.85);
      if (f2 > 0) {
        ctx.beginPath();
        ctx.moveTo(-r * 0.78, r * 0.48);
        ctx.lineTo(-r * 0.62, r * 0.33);
        ctx.lineTo(r * 0.62, r * 0.33);
        ctx.lineTo(r * 0.78, r * 0.48);
        ctx.closePath();
        ctx.stroke();
      }
      if (p > 0.8) {
        ctx.strokeStyle = colors.accent;
        ctx.setLineDash([]);
        for (let i = 0; i < 3; i++) {
          const lineW = r * (0.45 + ((Math.sin(timeSec * 3 + i) + 1) * 0.16));
          ctx.beginPath();
          ctx.moveTo(-r * 0.44, -r * 0.24 + i * r * 0.2);
          ctx.lineTo(-r * 0.44 + lineW, -r * 0.24 + i * r * 0.2);
          ctx.stroke();
        }
      }
      break;
    }

    case 'book': {
      const f = applyDash(r * 5, 0, 0.7);
      if (f > 0) {
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.36);
        ctx.quadraticCurveTo(-r * 0.4, -r * 0.48, -r * 0.72, -r * 0.34);
        ctx.lineTo(-r * 0.72, r * 0.42);
        ctx.quadraticCurveTo(-r * 0.38, r * 0.3, 0, r * 0.46);
        ctx.quadraticCurveTo(r * 0.38, r * 0.3, r * 0.72, r * 0.42);
        ctx.lineTo(r * 0.72, -r * 0.34);
        ctx.quadraticCurveTo(r * 0.4, -r * 0.48, 0, -r * 0.36);
        ctx.lineTo(0, r * 0.46);
        ctx.stroke();
        if (p < 0.7) nib = { x: r * 0.4, y: 0 };
      }
      if (p > 0.7) {
        ctx.strokeStyle = colors.accent;
        ctx.setLineDash([]);
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.moveTo(-r * 0.56, -r * 0.12 + i * r * 0.18);
          ctx.lineTo(-r * 0.14, -r * 0.12 + i * r * 0.18);
          ctx.moveTo(r * 0.14, -r * 0.12 + i * r * 0.18);
          ctx.lineTo(r * 0.56, -r * 0.12 + i * r * 0.18);
          ctx.stroke();
        }
      }
      break;
    }

    case 'rocket': {
      const hover = Math.sin(timeSec * 6) * r * 0.04;
      const tilt = Math.PI * 0.14;
      ctx.translate(0, hover);
      ctx.rotate(tilt);
      const f = applyDash(r * 4.2, 0, 0.7);
      if (f > 0) {
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.72);
        ctx.quadraticCurveTo(r * 0.32, -r * 0.25, r * 0.24, r * 0.35);
        ctx.lineTo(-r * 0.24, r * 0.35);
        ctx.quadraticCurveTo(-r * 0.32, -r * 0.25, 0, -r * 0.72);
        ctx.closePath();
        ctx.stroke();
        // Fins
        ctx.beginPath();
        ctx.moveTo(-r * 0.24, r * 0.1);
        ctx.lineTo(-r * 0.46, r * 0.42);
        ctx.lineTo(-r * 0.24, r * 0.35);
        ctx.moveTo(r * 0.24, r * 0.1);
        ctx.lineTo(r * 0.46, r * 0.42);
        ctx.lineTo(r * 0.24, r * 0.35);
        ctx.stroke();
        if (p < 0.7) {
          // Convert local rocket point back to prop-origin coordinates
          const lx = r * 0.25;
          const ly = -r * 0.55 + r * 0.8 * f;
          const c = Math.cos(tilt);
          const s = Math.sin(tilt);
          nib = { x: lx * c - ly * s, y: lx * s + ly * c + hover };
        }
      }
      if (p > 0.6) {
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(0, -r * 0.14, r * 0.11, 0, Math.PI * 2);
        ctx.stroke();
        // Animated exhaust flame
        const flame = r * (0.28 + Math.sin(timeSec * 22) * 0.08);
        ctx.strokeStyle = colors.accent;
        ctx.beginPath();
        ctx.moveTo(-r * 0.12, r * 0.38);
        ctx.lineTo(0, r * 0.38 + flame);
        ctx.lineTo(r * 0.12, r * 0.38);
        ctx.stroke();
      }
      break;
    }

    case 'speech-bubble': {
      const f = applyDash(r * 4.5, 0, 0.75);
      if (f > 0) {
        ctx.beginPath();
        ctx.roundRect(-r * 0.68, -r * 0.46, r * 1.36, r * 0.78, r * 0.22);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-r * 0.28, r * 0.32);
        ctx.lineTo(-r * 0.42, r * 0.56);
        ctx.lineTo(-r * 0.02, r * 0.32);
        ctx.stroke();
        if (p < 0.75) nib = { x: 0, y: r * 0.32 };
      }
      if (p > 0.7) {
        ctx.setLineDash([]);
        ctx.fillStyle = colors.accent;
        for (let i = 0; i < 3; i++) {
          const bounce = Math.sin(timeSec * 6 - i * 0.8) * r * 0.05;
          ctx.beginPath();
          ctx.arc(-r * 0.26 + i * r * 0.26, -r * 0.07 + bounce, r * 0.06, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }

    case 'gear': {
      const spin = timeSec * 0.75;
      ctx.rotate(spin);
      const teeth = 8;
      const f = applyDash(r * 5.2, 0, 0.8);
      if (f > 0) {
        ctx.beginPath();
        for (let i = 0; i < teeth * 2; i++) {
          const ang = (i / (teeth * 2)) * Math.PI * 2;
          const rad = i % 2 === 0 ? r * 0.62 : r * 0.46;
          const x = Math.cos(ang) * rad;
          const y = Math.sin(ang) * rad;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.stroke();
        if (p < 0.8) {
          // Convert local gear perimeter point back to prop-origin coordinates
          const localAng = f * Math.PI * 2;
          const worldAng = localAng + spin;
          nib = { x: Math.cos(worldAng) * r * 0.55, y: Math.sin(worldAng) * r * 0.55 };
        }
      }
      if (p > 0.7) {
        ctx.setLineDash([]);
        ctx.strokeStyle = colors.accent;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }
  }

  ctx.restore();
  return nib;
}
