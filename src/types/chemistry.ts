export type ElementCategory =
  | 'alkali-metal'
  | 'alkaline-earth'
  | 'transition-metal'
  | 'post-transition'
  | 'metalloid'
  | 'reactive-nonmetal'
  | 'halogen'
  | 'noble-gas'
  | 'lanthanide'
  | 'actinide';

export type PhysicalState = 'qattiq' | 'suyuq' | 'gaz';

export interface ElementData {
  number: number;
  symbol: string;
  nameUz: string;
  nameLatin: string;
  atomicMass: number;
  category: ElementCategory;
  group: number;
  period: number;
  block: 's' | 'p' | 'd' | 'f';
  shells: number[];
  electronConfig: string;
  electronegativity: number | null;
  density: number | null; // g/cm3
  meltingPointC: number | null;
  boilingPointC: number | null;
  state25C: PhysicalState;
  oxidationStates: string;
  atomicRadiusPm: number | null;
  discoveryYear: string;
  discoverer: string;
  cpkColor: string;
  flameColor?: string;
  summaryUz: string;
  usesUz: string;
}

export type ReagentCategory =
  | 'solvent'
  | 'salt'
  | 'acid'
  | 'base'
  | 'metal'
  | 'nonmetal'
  | 'oxide'
  | 'indicator'
  | 'organic';

export type HazardLevel = 'none' | 'caution' | 'danger' | 'vigorous';

export interface ReagentHazardBadge {
  level: Exclude<HazardLevel, 'none'>;
  labelUz: string;
  symbol: 'flame' | 'burst' | 'corrosive' | 'oxidizer' | 'cryo';
}

export interface ReagentData {
  id: string;
  formula: string;
  nameUz: string;
  category: ReagentCategory;
  state: PhysicalState | 'eritma';
  colorHex: string;
  solutionColorHex?: string;
  opacity: number;
  solubility: 'eruvchan' | 'qisman' | 'erimaydi' | 'suyuq';
  molarMass: number;
  phEffect: number; // 0 = neutral, <0 acid, >0 base
  flameColor?: string;
  boilingElevationPerUnit?: number;
  particleShape: 'cube' | 'powder' | 'crystal' | 'drop' | 'granule' | 'ribbon';
  descriptionUz: string;
  audioScriptUz: string;
  hazard?: ReagentHazardBadge;
}

export interface ExperimentPreset {
  id: string;
  titleUz: string;
  categoryUz: string;
  difficulty: 'Boshlangich' | 'Orta' | 'Murakkab';
  reagentIds: string[];
  targetTempC: number;
  shouldStir: boolean;
  equation: string;
  explanationUz: string;
  audioScriptUz: string;
}

export interface ApparatusItem {
  id: string;
  nameUz: string;
  partKey: string;
  categoryUz: string;
  materialUz: string;
  descriptionUz: string;
  audioScriptUz: string;
}

export interface AudioExplanationPayload {
  id: string;
  title: string;
  subtitle: string;
  scriptUz: string;
  formula?: string;
}

export interface AddedReagentInstance {
  reagentId: string;
  amountGrams: number;
  dissolvedFraction: number; // 0..1
  addedAt: number;
}

export type ReactionEffectType =
  | 'none'
  | 'spark-burst'
  | 'foam-plume'
  | 'flame-flare'
  | 'cryo-fog'
  | 'acid-heat';

export interface ActiveReactionOutcome {
  id: string;
  titleUz: string;
  equation: string;
  liquidColorHex: string;
  liquidOpacity: number;
  precipitateColorHex: string | null;
  precipitateNameUz: string | null;
  gasType: 'none' | 'H2' | 'CO2' | 'O2' | 'C2H2' | 'NH3' | 'steam';
  gasRate: number; // 0..1
  exothermicDeltaC: number;
  flameColorHex: string | null;
  explanationUz: string;
  hazardLevel?: HazardLevel;
  hazardBadgeUz?: string;
  effectType?: ReactionEffectType;
}

export interface VaporCloudRecord {
  reagentId: string;
  volumeMl: number;
  colorHex: string;
}

export type LabPhysicsPhase = 'normal' | 'evaporating' | 'dry' | 'condensing' | 'overflowing';
export type BurnerTier = 'standard' | 'turbo' | 'plasma';
export type BeakerCapacityMl = 250 | 500 | 1000;
export type BeakerStatus = 'intact' | 'cracked' | 'melted';
export type LabPlayMode = 'orbit' | 'first-person';

export interface LabPhysicsSnapshot {
  beakerLiquidMl: number;
  maxBeakerMl: number;
  beakerCapacityMl: BeakerCapacityMl;
  beakerStatus: BeakerStatus;
  frozenExpansionMl: number;
  burnerTier: BurnerTier;
  evaporatedMl: number;
  spilledMl: number;
  condensationTotalSec: number;
  condensationRemainingSec: number;
  phase: LabPhysicsPhase;
  physicsTimeScale: 1 | 15 | 30;
  vaporColorHex: string;
}


