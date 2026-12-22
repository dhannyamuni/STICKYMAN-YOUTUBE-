import { RigCharacter } from './RigBase.tsx';
import { getVillageRig } from './index.ts';
import type { MouthShape, RigActionMode, RigExpression } from './types.ts';

export interface VillageCharacterProps {
  id: string;
  pose?: RigActionMode;
  expression?: RigExpression;
  isTalking?: boolean;
  mouthState?: MouthShape;
  flipX?: boolean;
  scale?: number;
  time?: number;
  showShadow?: boolean;
  showBaselineGuide?: boolean;
  className?: string;
  instanceId?: string;
}

/**
 * Deterministic time-driven inline SVG character renderer.
 * Zero CSS @keyframes, zero setInterval — every joint angle, blink, scarf wave,
 * wheel spin, and lip-sync mouth is a pure math function of `time` (seconds).
 */
export function VillageCharacter({
  id,
  pose = 'action',
  expression,
  isTalking = false,
  mouthState,
  flipX = false,
  scale = 1,
  time = 0,
  showShadow = true,
  showBaselineGuide = false,
  className,
  instanceId,
}: VillageCharacterProps) {
  const rig = getVillageRig(id);
  if (!rig) {
    console.warn(`[VillageCharacter] Unknown rig id "${id}" — character will not be rendered.`);
    return null;
  }
  return (
    <RigCharacter
      rig={rig}
      instanceId={instanceId || `vc_${id}`}
      mode={pose}
      expression={expression}
      isSpeaking={isTalking}
      mouth={mouthState}
      flipX={flipX}
      scale={scale}
      timeSec={time}
      showShadow={showShadow}
      showBaselineGuide={showBaselineGuide}
      className={className}
    />
  );
}
