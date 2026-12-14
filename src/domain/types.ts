export type MaterialCategory =
  | 'paper'
  | 'wood'
  | 'clay'
  | 'foliage'
  | 'fabric'
  | 'paint';

export type MaterialPresetId =
  | 'paper_card'
  | 'paper_corrugated'
  | 'paper_kraft'
  | 'paper_embossed'
  | 'wood_balsa'
  | 'clay_matte'
  | 'foliage_sponge'
  | 'fabric_linen'
  | 'paint';

export type PartRole =
  | 'base'
  | 'wall'
  | 'roof'
  | 'trim'
  | 'chimney'
  | 'shopfront';

export type CraftMode = 'direct' | 'quick';

export type CraftStage =
  | 'cut'
  | 'assemble'
  | 'paint'
  | 'finish'
  | 'completed';

export type GraphicsQuality = 'high' | 'medium' | 'low';

export type ActiveScreen =
  | 'workshop'
  | 'blueprint'
  | 'materialSelect'
  | 'craftStage'
  | 'completion'
  | 'materials'
  | 'shop'
  | 'commissions'
  | 'sell'
  | 'collection'
  | 'processing'
  | 'diorama'
  | 'dioramaView'
  | 'workshopUpgrade';

export type ItemLocation = 'storage' | 'diorama';

export type PlacementType = 'grid' | 'free' | 'boundary' | 'connected';

export type QuantityMap = Record<string, number>;

export interface MaterialDef {
  id: string;
  name: string;
  category: MaterialCategory;
  materialPresetId: MaterialPresetId;
  description: string;
  swatchHex: string;
  buyPrice: number;
  unlockCondition: string | null;
}

export interface ColorDef {
  id: string;
  name: string;
  hex: string;
  materialId: string;
}

export interface FinishOptionDef {
  id: string;
  name: string;
  description: string;
  requiredMaterialId: string | null;
  requiredQuantity: number;
}

export interface PartSnapTransform {
  position: [number, number, number];
  rotation: [number, number, number];
}

export interface PartDef {
  id: string;
  name: string;
  meshKey: string;
  role: PartRole;
  quantity: number;
  compatibleMaterialIds: string[];
  defaultMaterialId: string;
  paintable: boolean;
  defaultColorId: string | null;
  snapTransform: PartSnapTransform;
  prerequisites: string[];
}

export interface BlueprintDef {
  id: string;
  name: string;
  category: 'building';
  description: string;
  parts: PartDef[];
  finishSlotIds: string[];
  baseSalePrice: number;
  requiredReputation: number;
  unlockCondition: string | null;
  placementType: 'grid';
}

export interface PropBlueprintDef {
  id: string;
  name: string;
  category: 'prop' | 'terrain';
  description: string;
  placementType: PlacementType;
  requirements: Array<{ materialId: string; quantity: number }>;
  baseSalePrice: number;
}

export interface FacilityUpgradeDef {
  id: string;
  level: number;
  name: string;
  description: string;
  benefitSummary: string;
  costGold: number;
  requiredReputation: number;
  prerequisiteFacilityId?: string;
}

export interface RecipeDef {
  id: string;
  name: string;
  description: string;
  inputs: Array<{ materialId: string; quantity: number }>;
  outputMaterialId: string;
  outputQuantity: number;
  requiredWorkshopLevel: number;
}

export interface PartSelection {
  materialId: string;
  colorId: string | null;
}

export interface FinishSelection {
  finishOptionId: string | null;
}

export interface PaintHistoryEntry {
  partId: string;
  prevColorId: string | null;
  prevProgress: number;
}

export interface CraftSession {
  id: string;
  blueprintId: string;
  mode: CraftMode;
  stage: CraftStage;
  selections: Record<string, PartSelection>;
  finishSelections: FinishSelection;
  reserved: QuantityMap;
  cutDoneIds: string[];
  assembledIds: string[];
  paintProgress: Record<string, number>;
  paintHistory: PaintHistoryEntry[];
  revision: number;
}

export interface FinishedItem {
  id: string;
  itemKind?: 'building' | 'prop' | 'terrain';
  blueprintId: string;
  mode: CraftMode;
  selections: Record<string, PartSelection>;
  finishSelections: FinishSelection;
  salePrice: number;
  createdFromSessionId: string;
  location: ItemLocation;
  createdAt: string;
}

export interface GridCell {
  gx: number;
  gz: number;
}

export interface DioramaPlacement {
  id: string;
  itemId: string;
  blueprintId: string;
  placementType: PlacementType;
  // 그리드/경계/연결형은 셀 좌표, 자유 배치는 월드 (x, z) 좌표
  x: number;
  z: number;
  rotationDeg: number;
  occupiedCells: GridCell[];
}

export type CollectionKind = 'blueprint' | 'material';

export interface CollectionRecord {
  key: string;
  kind: CollectionKind;
  definitionId: string;
  firstDiscoveredAt: string;
}

export interface CommissionPartRequirement {
  partId: string;
  materialId?: string;
  colorId?: string;
}

export interface CommissionDef {
  id: string;
  title: string;
  clientName: string;
  description: string;
  blueprintId: string;
  partRequirements: CommissionPartRequirement[];
  rewardGold: number;
  rewardReputation: number;
  requiredReputation: number;
}

export interface CommissionState {
  id: string;
  status: 'open' | 'completed';
  completedAt?: string;
}

export interface DioramaCameraState {
  distance: number;
  polar: number;
  azimuth: number;
  targetX: number;
  targetY: number;
  targetZ: number;
}

export interface DioramaSceneSnapshot {
  id: string;
  name: string;
  camera: DioramaCameraState;
  savedAt: string;
}

export interface ExhibitionTierDef {
  id: string;
  name: string;
  description: string;
  minBuildings: number;
  minProps: number;
  minUniqueBlueprints: number;
  minPlacements: number;
  rewardGold: number;
  rewardReputation: number;
}

export interface WorkshopState {
  level: number;
  unlockedFacilityIds: string[];
}

export interface Settings {
  graphicsQuality: GraphicsQuality;
  showGuides: boolean;
  soundEnabled: boolean;
  soundVolume: number;
}

export interface SaveState {
  schemaVersion: number;
  revision: number;
  gold: number;
  reputation: number;
  inventory: QuantityMap;
  unlockedBlueprintIds: string[];
  masteredBlueprintIds: string[];
  craftSession: CraftSession | null;
  items: Record<string, FinishedItem>;
  collection: Record<string, CollectionRecord>;
  commissions: Record<string, CommissionState>;
  activeCommissionId: string | null;
  placements: Record<string, DioramaPlacement>;
  customColors: ColorDef[];
  customMaterials: MaterialDef[];
  savedScenes: DioramaSceneSnapshot[];
  claimedExhibitionIds: string[];
  workshop: WorkshopState;
  onboardingDismissed: boolean;
  settings: Settings;
}

export interface RequirementSummary {
  materialId: string;
  materialName: string;
  category: MaterialCategory;
  required: number;
  available: number;
  shortage: number;
}

export interface ValidationIssue {
  code:
    | 'BLUEPRINT_LOCKED'
    | 'QUICK_CRAFT_LOCKED'
    | 'SESSION_ALREADY_ACTIVE'
    | 'SESSION_NOT_FOUND'
    | 'REVISION_MISMATCH'
    | 'STAGE_INCOMPLETE'
    | 'PREREQUISITE_NOT_MET'
    | 'INVALID_MATERIAL'
    | 'INCOMPATIBLE_MATERIAL'
    | 'INVALID_COLOR'
    | 'INVALID_FINISH'
    | 'INVALID_QUANTITY'
    | 'INSUFFICIENT_MATERIAL'
    | 'INSUFFICIENT_GOLD'
    | 'INSUFFICIENT_REPUTATION'
    | 'FACILITY_ALREADY_UNLOCKED'
    | 'ITEM_NOT_FOUND'
    | 'ITEM_NOT_IN_STORAGE'
    | 'PLACEMENT_OUT_OF_BOUNDS'
    | 'PLACEMENT_COLLISION'
    | 'PLACEMENT_NOT_FOUND'
    | 'RECIPE_NOT_FOUND'
    | 'WORKSHOP_LEVEL_TOO_LOW'
    | 'EXHIBITION_NOT_FOUND'
    | 'EXHIBITION_ALREADY_CLAIMED'
    | 'EXHIBITION_NOT_ELIGIBLE'
    | 'SCENE_NOT_FOUND'
    | 'COMMISSION_NOT_FOUND'
    | 'COMMISSION_ALREADY_COMPLETED'
    | 'COMMISSION_MISMATCH';
  message: string;
  partId?: string;
  materialId?: string;
  required?: number;
  available?: number;
}

export interface CraftValidationResult {
  ok: boolean;
  issues: ValidationIssue[];
  requirements: RequirementSummary[];
}
