import { messengerRig } from './cast/messenger.ts';
import { bakerRig } from './cast/baker.ts';
import { captainRig } from './cast/captain.ts';
import { floristRig } from './cast/florist.ts';
import { artistRig } from './cast/artist.ts';
import { accordionistRig } from './cast/accordionist.ts';
import { gelatoSellerRig } from './cast/gelato-seller.ts';
import { villageElderRig } from './cast/village-elder.ts';
import { fishermanRig } from './cast/fisherman.ts';
import { schoolKidRig } from './cast/school-kid.ts';
import type { VillageRigDef } from './types.ts';

export const VILLAGE_RIGS: VillageRigDef[] = [
  messengerRig,
  bakerRig,
  captainRig,
  floristRig,
  artistRig,
  accordionistRig,
  gelatoSellerRig,
  villageElderRig,
  fishermanRig,
  schoolKidRig,
];

export const VILLAGE_RIG_MAP: Record<string, VillageRigDef> = Object.fromEntries(
  VILLAGE_RIGS.map((r) => [r.id, r]),
);

export function getVillageRig(id?: string): VillageRigDef | undefined {
  if (!id) return undefined;
  return VILLAGE_RIG_MAP[id];
}

export { VillageCharacter } from './VillageCharacter.tsx';
export type { VillageCharacterProps } from './VillageCharacter.tsx';
export {
  RigCharacter,
  buildRigSvgNode,
  exportRigTransparentPng,
  getRigGeometry,
  serializeRigSvg,
  RIG_STYLE,
} from './RigBase.tsx';
export type {
  MouthShape,
  RigActionMode,
  RigExpression,
  RigGeometry,
  RigPose,
  RigState,
  SvgNode,
  VillageRigDef,
} from './types.ts';
