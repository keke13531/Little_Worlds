import { ProceduralSoundEngine } from '../audio/soundEngine.ts';
import { P0_TEST_CONFIG } from '../config/testConfig.ts';
import { BLUEPRINTS_BY_ID, P0_BLUEPRINTS } from '../data/blueprints.ts';
import { P0_COLORS } from '../data/colors.ts';
import { COMMISSIONS_BY_ID, P1_COMMISSIONS } from '../data/commissions.ts';
import {
  EXHIBITION_TIERS_BY_ID,
  P2_EXHIBITION_TIERS
} from '../data/exhibitions.ts';
import { FINISH_OPTIONS_BY_ID, P0_FINISH_OPTIONS } from '../data/finishes.ts';
import { P0_MATERIALS } from '../data/materials.ts';
import { P1_PROP_BLUEPRINTS, PROP_BLUEPRINTS_BY_ID } from '../data/props.ts';
import { P2_RECIPES, RECIPES_BY_ID } from '../data/recipes.ts';
import {
  FACILITY_UPGRADES_BY_ID,
  P1_FACILITY_UPGRADES
} from '../data/workshopUpgrades.ts';
import {
  canUseQuickCraft,
  createDefaultSelections,
  getAvailableInventory
} from '../domain/craftRules.ts';
import {
  advanceCraftStage,
  applyPaintStroke,
  cancelCraftSession,
  completeCraftSession,
  createInitialSaveState,
  markSessionPartAssembled,
  markSessionPartCut,
  startCraftSession,
  undoLastPaintAction,
  updateSessionSelections,
  type CraftCatalogRefs
} from '../domain/craftTransactions.ts';
import {
  craftSimpleProp,
  getPlacementTypeForItem,
  moveOrRotateDioramaPlacement,
  placeItemOnDiorama,
  retrieveDioramaPlacement,
  upgradeWorkshopFacility
} from '../domain/dioramaTransactions.ts';
import {
  acceptCommission,
  buyMaterial,
  clearActiveCommission,
  deliverCommission,
  sellFinishedItem
} from '../domain/economyTransactions.ts';
import {
  claimExhibitionReward,
  computeDioramaExhibitionStats,
  deleteDioramaSceneSnapshot,
  saveDioramaSceneSnapshot
} from '../domain/exhibitionTransactions.ts';
import {
  executeProcessingRecipe,
  getAllColors,
  getAllColorsById,
  getAllMaterials,
  getAllMaterialsById,
  mixPaintColors
} from '../domain/processingTransactions.ts';
import type {
  ActiveScreen,
  CraftMode,
  CraftStage,
  DioramaCameraState,
  FinishedItem,
  GraphicsQuality,
  MaterialCategory,
  PartSelection,
  SaveState
} from '../domain/types.ts';
import {
  clearSaveState,
  loadSaveState,
  persistSaveState
} from '../persistence/storageAdapter.ts';
import {
  type PendingDioramaPlacement,
  WorkshopScene
} from '../rendering/scene.ts';
import { renderLeftPanel, renderRightPanel } from '../ui/craftViews.ts';
import {
  renderDioramaOrUpgradeLeftPanel,
  renderDioramaOrUpgradeRightPanel
} from '../ui/dioramaViews.ts';
import {
  renderEconomyLeftPanel,
  renderEconomyRightPanel
} from '../ui/economyViews.ts';
import { createHudElement } from '../ui/hud.ts';
import { createOrientationOverlay } from '../ui/orientationOverlay.ts';
import {
  renderProcessingLeftPanel,
  renderProcessingRightPanel
} from '../ui/processingViews.ts';
import { createConfirmModal } from '../ui/recoveryModal.ts';
import { createSettingsModal } from '../ui/settingsModal.ts';
import {
  buildStageBanner,
  renderStageLeftPanel,
  renderStageRightPanel
} from '../ui/stageViews.ts';
import { detectViewportState } from './viewport.ts';

interface UiSessionState {
  screen: ActiveScreen;
  blueprintId: string;
  mode: CraftMode;
  selectedPartId: string;
  draftSelections: Record<string, PartSelection>;
  completedItem: FinishedItem | null;
  cuttingRatio: number;
  stageNotice: string | null;
  storageNotice: string | null;
  economyNotice: string | null;
  selectedMaterialId: string;
  materialCategoryFilter: 'all' | MaterialCategory;
  shopQuantity: number;
  returnToMaterialSelect: boolean;
  selectedCommissionId: string;
  selectedItemId: string | null;
  collectionTab: 'storage' | 'records';
  pendingPlacement: PendingDioramaPlacement | null;
  selectedPlacementId: string | null;
  showRecommendedGuide: boolean;
  processingTab: 'recipe' | 'mix';
  selectedRecipeId: string;
  mixColorIdA: string;
  mixColorIdB: string;
  selectedUpgradeId: string;
  isShortagePreset: boolean;
  isCommitting: boolean;
  mobileDrawer: 'none' | 'left' | 'right';
  triangleCount: number;
  webglError: string | null;
}

function makeUniqueId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function mountLittleWorldsApp(root: HTMLElement): () => void {
  const firstBlueprint = P0_BLUEPRINTS[0];
  if (!firstBlueprint) {
    throw new Error('P0_BLUEPRINTS must include at least one blueprint.');
  }
  const defaultBlueprint = firstBlueprint;

  let saveState: SaveState = createInitialSaveState(defaultBlueprint);
  let lastPersistedRevision = 0;
  let corruptedSaveMessage: string | null = null;

  const loaded = loadSaveState(window.localStorage);
  if (loaded.status === 'ok') {
    saveState = loaded.state;
    lastPersistedRevision = loaded.state.revision;
  } else if (loaded.status === 'corrupted') {
    corruptedSaveMessage = loaded.message;
  }

  const initialBp =
    BLUEPRINTS_BY_ID[saveState.craftSession?.blueprintId ?? defaultBlueprint.id] ??
    defaultBlueprint;

  const ui: UiSessionState = {
    screen: saveState.craftSession ? 'craftStage' : 'workshop',
    blueprintId: initialBp.id,
    mode: saveState.craftSession?.mode ?? 'direct',
    selectedPartId: initialBp.parts[0]?.id ?? 'part_base',
    draftSelections: createDefaultSelections(initialBp),
    completedItem: null,
    cuttingRatio: 0,
    stageNotice: null,
    storageNotice: null,
    economyNotice: null,
    selectedMaterialId: P0_MATERIALS[0]?.id ?? 'mat_paper_card',
    materialCategoryFilter: 'all',
    shopQuantity: 5,
    returnToMaterialSelect: false,
    selectedCommissionId: P1_COMMISSIONS[0]?.id ?? 'com_cottage_sage',
    selectedItemId: null,
    collectionTab: 'storage',
    pendingPlacement: null,
    selectedPlacementId: null,
    showRecommendedGuide: false,
    processingTab: 'recipe',
    selectedRecipeId: P2_RECIPES[0]?.id ?? 'rec_emboss_paper',
    mixColorIdA: P0_COLORS[0]?.id ?? 'col_cream',
    mixColorIdB: P0_COLORS[2]?.id ?? 'col_sage',
    selectedUpgradeId: P1_FACILITY_UPGRADES[0]?.id ?? 'workshop_lv2',
    isShortagePreset: false,
    isCommitting: false,
    mobileDrawer: 'none',
    triangleCount: 0,
    webglError: null
  };

  if (saveState.craftSession?.stage === 'paint') {
    ui.selectedPartId =
      initialBp.parts.find(
        (p) => p.paintable && (saveState.craftSession?.paintProgress[p.id] ?? 0) < 1
      )?.id ??
      initialBp.parts.find((p) => p.paintable)?.id ??
      'part_walls';
  } else if (saveState.craftSession?.stage === 'cut') {
    ui.selectedPartId =
      initialBp.parts.find(
        (p) => !saveState.craftSession?.cutDoneIds.includes(p.id)
      )?.id ?? initialBp.parts[0]!.id;
  } else if (saveState.craftSession?.stage === 'assemble') {
    ui.selectedPartId =
      initialBp.parts.find(
        (p) => !saveState.craftSession?.assembledIds.includes(p.id)
      )?.id ?? initialBp.parts[0]!.id;
  }

  root.innerHTML = '';

  const shell = document.createElement('div');
  shell.className = 'app-shell';

  const orientationOverlay = createOrientationOverlay();
  const confirmModal = createConfirmModal();
  const soundEngine = new ProceduralSoundEngine();
  soundEngine.setConfig(
    saveState.settings.soundEnabled,
    saveState.settings.soundVolume
  );

  let scene: WorkshopScene | null = null;
  let autoAdvanceTimer: number | null = null;

  function clearAutoAdvanceTimer(): void {
    if (autoAdvanceTimer !== null) {
      window.clearTimeout(autoAdvanceTimer);
      autoAdvanceTimer = null;
    }
  }

  function selectBlueprint(blueprintId: string): void {
    const bp = BLUEPRINTS_BY_ID[blueprintId];
    if (!bp) return;
    ui.blueprintId = bp.id;
    ui.draftSelections = createDefaultSelections(bp);
    ui.selectedPartId = bp.parts[0]?.id ?? 'part_base';
    if (!canUseQuickCraft(bp.id, saveState.masteredBlueprintIds)) {
      ui.mode = 'direct';
    }
  }

  function commitState(nextState: SaveState, persist = true): boolean {
    if (!persist) {
      saveState = nextState;
      hud.updateValues(
        saveState.gold,
        saveState.reputation,
        saveState.workshop.level
      );
      scene?.setWorkshopLevel(saveState.workshop.level);
      return true;
    }

    const prevRev = lastPersistedRevision;
    const result = persistSaveState(window.localStorage, nextState, prevRev);
    if (!result.ok) {
      ui.storageNotice = result.message;
      updateUiOnly();
      return false;
    }

    saveState = nextState;
    lastPersistedRevision = nextState.revision;
    ui.storageNotice = null;
    hud.updateValues(
      saveState.gold,
      saveState.reputation,
      saveState.workshop.level
    );
    scene?.setWorkshopLevel(saveState.workshop.level);
    soundEngine.setConfig(
      saveState.settings.soundEnabled,
      saveState.settings.soundVolume
    );
    return true;
  }

  const settingsModal = createSettingsModal({
    onChangeQuality: (quality: GraphicsQuality) => {
      saveState = {
        ...saveState,
        revision: saveState.revision + 1,
        settings: { ...saveState.settings, graphicsQuality: quality }
      };
      commitState(saveState, true);
      scene?.setQuality(quality);
    },
    onToggleGuides: (show: boolean) => {
      saveState = {
        ...saveState,
        revision: saveState.revision + 1,
        settings: { ...saveState.settings, showGuides: show }
      };
      commitState(saveState, true);
      updateUiOnly();
    },
    onChangeSound: (enabled: boolean, volume: number) => {
      saveState = {
        ...saveState,
        revision: saveState.revision + 1,
        settings: {
          ...saveState.settings,
          soundEnabled: enabled,
          soundVolume: volume
        }
      };
      soundEngine.setConfig(enabled, volume);
      commitState(saveState, true);
      if (enabled) {
        soundEngine.playTap();
      }
      updateUiOnly();
    },
    onSetInventoryPreset: (preset) => {
      clearAutoAdvanceTimer();
      ui.isShortagePreset = preset === 'shortage';
      const inv =
        preset === 'shortage'
          ? { ...P0_TEST_CONFIG.initialInventoryShortage }
          : { ...P0_TEST_CONFIG.initialInventorySufficient };
      const next: SaveState = {
        ...saveState,
        revision: saveState.revision + 1,
        craftSession: null,
        inventory: inv
      };
      if (ui.screen === 'craftStage') {
        ui.screen = 'workshop';
      }
      commitState(next, true);
      updateSceneAndUi();
    },
    onToggleMastered: (mastered) => {
      const next: SaveState = {
        ...saveState,
        revision: saveState.revision + 1,
        masteredBlueprintIds: mastered ? [ui.blueprintId] : []
      };
      if (!mastered && ui.mode === 'quick') {
        ui.mode = 'direct';
      }
      commitState(next, true);
      updateUiOnly();
    },
    onUnlockAllBlueprintsTest: () => {
      const next: SaveState = {
        ...saveState,
        revision: saveState.revision + 1,
        unlockedBlueprintIds: P0_BLUEPRINTS.map((b) => b.id)
      };
      commitState(next, true);
      updateUiOnly();
    },
    onRequestResetSave: () => {
      confirmModal.open({
        title: '테스트 저장 초기화 확인',
        message:
          '로컬 저장소에 기록된 모든 테스트 자금, 평판, 재고, 작품, 디오라마 배치, 진행 중 제작 세션을 초기 상태로 되돌릴까요?',
        confirmLabel: '초기화 실행',
        cancelLabel: '유지',
        opener: document.activeElement as HTMLElement | null,
        onConfirm: () => {
          clearAutoAdvanceTimer();
          clearSaveState(window.localStorage);
          lastPersistedRevision = 0;
          saveState = createInitialSaveState(defaultBlueprint);
          ui.screen = 'workshop';
          ui.mode = 'direct';
          ui.completedItem = null;
          ui.pendingPlacement = null;
          ui.selectedPlacementId = null;
          ui.stageNotice = null;
          ui.storageNotice = null;
          ui.economyNotice = null;
          ui.isShortagePreset = false;
          selectBlueprint(defaultBlueprint.id);
          commitState(saveState, true);
          updateSceneAndUi();
        }
      });
    }
  });

  const hud = createHudElement({
    onOpenSettings: () => {
      const opener = document.activeElement as HTMLElement | null;
      settingsModal.open(
        {
          settings: saveState.settings,
          isShortagePreset: ui.isShortagePreset,
          isMastered: canUseQuickCraft(
            ui.blueprintId,
            saveState.masteredBlueprintIds
          ),
          allBlueprintsUnlocked: P0_BLUEPRINTS.every((b) =>
            saveState.unlockedBlueprintIds.includes(b.id)
          )
        },
        opener
      );
    }
  });
  hud.updateValues(
    saveState.gold,
    saveState.reputation,
    saveState.workshop.level
  );

  const stage = document.createElement('main');
  stage.className = 'workspace-stage';

  const leftPanel = document.createElement('aside');
  leftPanel.className = 'side-panel panel-left';

  const viewportCard = document.createElement('section');
  viewportCard.className = 'viewport-card';

  const overlayTop = document.createElement('div');
  overlayTop.className = 'viewport-overlay-top';
  const stageBarContainer = document.createElement('div');
  stageBarContainer.className = 'viewport-stage-bar';
  stageBarContainer.hidden = true;
  const guideBadge = document.createElement('div');
  guideBadge.className = 'viewport-badge';
  const errorBadge = document.createElement('div');
  errorBadge.className = 'viewport-badge';
  errorBadge.hidden = true;
  overlayTop.append(stageBarContainer, guideBadge, errorBadge);

  const mobileToggles = document.createElement('div');
  mobileToggles.className = 'mobile-drawer-toggles';
  const leftToggleBtn = document.createElement('button');
  leftToggleBtn.type = 'button';
  leftToggleBtn.className = 'drawer-toggle-btn';
  const rightToggleBtn = document.createElement('button');
  rightToggleBtn.type = 'button';
  rightToggleBtn.className = 'drawer-toggle-btn';
  mobileToggles.append(leftToggleBtn, rightToggleBtn);

  const cameraControls = document.createElement('div');
  cameraControls.className = 'camera-controls';
  const rotLeftBtn = document.createElement('button');
  rotLeftBtn.type = 'button';
  rotLeftBtn.className = 'camera-btn';
  rotLeftBtn.textContent = '↺';
  rotLeftBtn.setAttribute('aria-label', '모델 왼쪽으로 회전');
  rotLeftBtn.addEventListener('click', () => scene?.rotateStep(-1));

  const rotRightBtn = document.createElement('button');
  rotRightBtn.type = 'button';
  rotRightBtn.className = 'camera-btn';
  rotRightBtn.textContent = '↻';
  rotRightBtn.setAttribute('aria-label', '모델 오른쪽으로 회전');
  rotRightBtn.addEventListener('click', () => scene?.rotateStep(1));

  const zoomInBtn = document.createElement('button');
  zoomInBtn.type = 'button';
  zoomInBtn.className = 'camera-btn';
  zoomInBtn.textContent = '+';
  zoomInBtn.setAttribute('aria-label', '확대');
  zoomInBtn.addEventListener('click', () => scene?.zoomIn());

  const zoomOutBtn = document.createElement('button');
  zoomOutBtn.type = 'button';
  zoomOutBtn.className = 'camera-btn';
  zoomOutBtn.textContent = '−';
  zoomOutBtn.setAttribute('aria-label', '축소');
  zoomOutBtn.addEventListener('click', () => scene?.zoomOut());

  const resetCamBtn = document.createElement('button');
  resetCamBtn.type = 'button';
  resetCamBtn.className = 'camera-btn';
  resetCamBtn.textContent = '시점';
  resetCamBtn.setAttribute('aria-label', '카메라 시점 초기화');
  resetCamBtn.addEventListener('click', () => scene?.resetCamera());

  cameraControls.append(
    rotLeftBtn,
    rotRightBtn,
    zoomInBtn,
    zoomOutBtn,
    resetCamBtn
  );

  const rightPanel = document.createElement('aside');
  rightPanel.className = 'side-panel panel-right';

  viewportCard.append(overlayTop, mobileToggles, cameraControls);
  stage.append(leftPanel, viewportCard, rightPanel);
  shell.append(
    hud.element,
    stage,
    orientationOverlay.element,
    settingsModal.element,
    confirmModal.element
  );
  root.append(shell);

  leftToggleBtn.addEventListener('click', () => {
    ui.mobileDrawer = ui.mobileDrawer === 'left' ? 'none' : 'left';
    syncDrawerClasses();
  });
  rightToggleBtn.addEventListener('click', () => {
    ui.mobileDrawer = ui.mobileDrawer === 'right' ? 'none' : 'right';
    syncDrawerClasses();
  });

  function getActiveBlueprint() {
    return BLUEPRINTS_BY_ID[ui.blueprintId] ?? defaultBlueprint;
  }

  function getCatalogRefs(): CraftCatalogRefs {
    return {
      blueprintsById: BLUEPRINTS_BY_ID,
      materialsById: getAllMaterialsById(saveState),
      colorsById: getAllColorsById(saveState),
      finishesById: FINISH_OPTIONS_BY_ID
    };
  }

  function getSelectedPaintTargetHex(): string {
    const session = saveState.craftSession;
    const blueprint = getActiveBlueprint();
    if (!session) return '#e8dcc5';
    const colorsById = getAllColorsById(saveState);
    const materialsById = getAllMaterialsById(saveState);
    const sel = session.selections[ui.selectedPartId];
    const col = sel?.colorId ? colorsById[sel.colorId] : undefined;
    if (col) return col.hex;
    const part = blueprint.parts.find((p) => p.id === ui.selectedPartId);
    const mat = sel
      ? materialsById[sel.materialId]
      : part
        ? materialsById[part.defaultMaterialId]
        : undefined;
    return mat?.swatchHex ?? '#e8dcc5';
  }

  function syncDrawerClasses(): void {
    leftPanel.classList.toggle('is-open', ui.mobileDrawer === 'left');
    rightPanel.className =
      ui.mobileDrawer === 'right'
        ? 'side-panel panel-right is-open'
        : 'side-panel panel-right';

    if (ui.screen === 'craftStage') {
      leftToggleBtn.textContent = '부품·단계';
      rightToggleBtn.textContent = '안내·진행';
    } else if (ui.screen === 'completion') {
      leftToggleBtn.textContent = '작품 정보';
      rightToggleBtn.textContent = '보관·처리';
    } else if (ui.screen === 'materialSelect') {
      leftToggleBtn.textContent = '부위·재료';
      rightToggleBtn.textContent = '색상·수량';
    } else if (ui.screen === 'shop' || ui.screen === 'materials') {
      leftToggleBtn.textContent = '재료 목록';
      rightToggleBtn.textContent = '상세·구매';
    } else if (ui.screen === 'commissions' || ui.screen === 'sell') {
      leftToggleBtn.textContent = '목록';
      rightToggleBtn.textContent = '상세·실행';
    } else if (ui.screen === 'collection') {
      leftToggleBtn.textContent = '보관·도감';
      rightToggleBtn.textContent = '상세 정보';
    } else if (ui.screen === 'diorama') {
      leftToggleBtn.textContent = '보관품·소품';
      rightToggleBtn.textContent = '배치·감상';
    } else if (ui.screen === 'dioramaView') {
      leftToggleBtn.textContent = '편집 복귀';
      rightToggleBtn.textContent = '감상 안내';
    } else if (ui.screen === 'processing') {
      leftToggleBtn.textContent = '가공 · 조색';
      rightToggleBtn.textContent = '공정 · 실행';
    } else if (ui.screen === 'workshopUpgrade') {
      leftToggleBtn.textContent = '시설 목록';
      rightToggleBtn.textContent = '확장 조건';
    } else {
      leftToggleBtn.textContent = '메뉴·도안';
      rightToggleBtn.textContent = '상세·진행';
    }
  }

  function syncOrientation(): void {
    const vp = detectViewportState();
    orientationOverlay.setVisible(vp.isPortraitBlocked);
    scene?.setInputEnabled(!vp.isPortraitBlocked);
    scene?.resize();
  }

  function syncCuttingBoardForSelectedPart(): void {
    if (!scene || !saveState.craftSession) return;
    const blueprint = getActiveBlueprint();
    const materialsById = getAllMaterialsById(saveState);
    const part =
      blueprint.parts.find((p) => p.id === ui.selectedPartId) ??
      blueprint.parts[0]!;
    const sel = saveState.craftSession.selections[part.id];
    const mat = sel
      ? materialsById[sel.materialId]
      : materialsById[part.defaultMaterialId];
    const alreadyDone = saveState.craftSession.cutDoneIds.includes(part.id);

    scene.loadCuttingPart({
      partId: part.id,
      partName: part.name,
      presetId: mat?.materialPresetId ?? 'paper_card',
      swatchHex: mat?.swatchHex ?? '#F2EBDD',
      alreadyDone
    });
    ui.cuttingRatio = alreadyDone ? 1 : 0;
  }

  function syncGuideAndStageBadges(): void {
    const session = saveState.craftSession;
    const blueprint = getActiveBlueprint();

    if (ui.screen === 'craftStage' && session) {
      stageBarContainer.hidden = false;
      stageBarContainer.innerHTML = '';
      stageBarContainer.append(buildStageBanner(session));
    } else {
      stageBarContainer.hidden = true;
      stageBarContainer.innerHTML = '';
    }

    const isCutting = ui.screen === 'craftStage' && session?.stage === 'cut';
    rotLeftBtn.hidden = isCutting;
    rotRightBtn.hidden = isCutting;

    guideBadge.hidden = !saveState.settings.showGuides;
    if (ui.screen === 'craftStage' && session) {
      const stage = session.stage;
      if (stage === 'cut') {
        const part =
          blueprint.parts.find((p) => p.id === ui.selectedPartId) ??
          blueprint.parts[0]!;
        const pct = session.cutDoneIds.includes(part.id)
          ? 100
          : Math.min(99, Math.round(ui.cuttingRatio * 100));
        guideBadge.textContent = `${part.name} 재단 (${pct}%) · 점선 전체를 따라 천천히 잘라 보세요`;
      } else if (stage === 'assemble') {
        guideBadge.textContent =
          '부품을 드래그해 반투명 녹색 가이드 위에 올려 결합하세요 · 빈 곳 드래그로 회전';
      } else if (stage === 'paint') {
        const part =
          blueprint.parts.find((p) => p.id === ui.selectedPartId) ??
          blueprint.parts.find((p) => p.paintable)!;
        const pct = Math.round((session.paintProgress[part.id] ?? 0) * 100);
        const colName =
          getAllColorsById(saveState)[session.selections[part.id]?.colorId ?? '']
            ?.name ?? '';
        guideBadge.textContent = `${part.name} 채색 (${pct}% · ${colName}) · 해당 부위 위를 드래그해 칠하세요`;
      } else {
        guideBadge.textContent =
          '선택적 마감 장식 확인 후 제작 완료를 누르세요';
      }
    } else if (ui.screen === 'diorama') {
      guideBadge.textContent = ui.pendingPlacement
        ? '디오라마 바닥판을 클릭(탭)해 선택한 작품을 배치하세요'
        : '배치된 물체를 클릭·드래그해 이동하거나 빈 곳을 드래그해 시점을 돌리세요';
    } else if (ui.screen === 'dioramaView') {
      guideBadge.textContent =
        '완성된 미니어처 마을을 자유롭게 회전·확대해 감상하세요';
    } else if (ui.screen === 'completion') {
      guideBadge.textContent =
        '완성된 미니어처를 자유롭게 회전·확대해 감상하세요';
    } else if (ui.screen === 'materialSelect') {
      guideBadge.textContent =
        '부위별 재료·색상을 고르면 3D 미리보기와 필요 수량이 즉시 반영됩니다';
    } else if (ui.screen === 'sell' || ui.screen === 'collection') {
      guideBadge.textContent =
        '선택한 보유 작품을 작업대 위에서 회전·확대해 살펴볼 수 있습니다';
    } else {
      guideBadge.textContent =
        '드래그로 작업대 위 미니어처를 돌려 판재 두께와 접합부를 확인하세요';
    }

    const activeError = ui.webglError ?? ui.storageNotice;
    if (activeError) {
      errorBadge.hidden = false;
      errorBadge.textContent = activeError;
    } else {
      errorBadge.hidden = true;
    }
  }

  function updateLiveStrokeProgressDom(): void {
    const session = saveState.craftSession;
    if (!session) return;

    if (session.stage === 'cut') {
      const pct = session.cutDoneIds.includes(ui.selectedPartId)
        ? 100
        : Math.min(99, Math.round(ui.cuttingRatio * 100));
      const cutPctEl = rightPanel.querySelector('[data-cut-pct]');
      if (cutPctEl) cutPctEl.textContent = String(pct);
    } else if (session.stage === 'paint') {
      const pct = Math.round(
        (session.paintProgress[ui.selectedPartId] ?? 0) * 100
      );
      const paintPctEl = rightPanel.querySelector('[data-paint-pct]');
      if (paintPctEl) paintPctEl.textContent = String(pct);
      const tabPctEl = leftPanel.querySelector(
        `[data-paint-tab-pct="${ui.selectedPartId}"]`
      );
      if (tabPctEl) tabPctEl.textContent = String(pct);
    }

    syncGuideAndStageBadges();
  }

  function ensureValidSelectedItem(): FinishedItem | null {
    const ids = Object.keys(saveState.items);
    if (ids.length === 0) {
      ui.selectedItemId = null;
      return null;
    }
    if (ui.selectedItemId && saveState.items[ui.selectedItemId]) {
      return saveState.items[ui.selectedItemId]!;
    }
    ui.selectedItemId = ids[0]!;
    return saveState.items[ui.selectedItemId]!;
  }

  function updateSceneModel(): void {
    if (!scene) return;
    scene.setWorkshopLevel(saveState.workshop.level);
    const blueprint = getActiveBlueprint();
    const session = saveState.craftSession;
    const materialsById = getAllMaterialsById(saveState);
    const colorsById = getAllColorsById(saveState);

    if (ui.screen === 'diorama' || ui.screen === 'dioramaView') {
      const isEdit = ui.screen === 'diorama';
      scene.setInteractionMode(isEdit ? 'diorama' : 'dioramaView');
      scene.syncDiorama(
        {
          saveState,
          blueprintsById: BLUEPRINTS_BY_ID,
          materialsById,
          colorsById,
          selectedPlacementId: ui.selectedPlacementId,
          showGrid: isEdit,
          showRecommendedGuide: isEdit && ui.showRecommendedGuide
        },
        isEdit ? ui.pendingPlacement : null
      );
      return;
    }

    if (ui.screen === 'craftStage' && session) {
      const sessionBp = BLUEPRINTS_BY_ID[session.blueprintId] ?? blueprint;
      if (session.stage === 'cut') {
        scene.setInteractionMode('cut');
        syncCuttingBoardForSelectedPart();
        return;
      }

      if (session.stage === 'assemble') {
        scene.setAssemblyConfig({
          blueprint: sessionBp,
          assembledIds: session.assembledIds,
          selectedPartId: ui.selectedPartId
        });
        scene.setInteractionMode('assemble');
        const metrics = scene.updateHousePreview({
          blueprint: sessionBp,
          selections: session.selections,
          finishSelections: session.finishSelections,
          materialsById,
          colorsById
        });
        ui.triangleCount = metrics.triangleCount;
        return;
      }

      if (session.stage === 'paint') {
        scene.setPaintConfig({
          selectedPartId: ui.selectedPartId,
          targetHex: getSelectedPaintTargetHex()
        });
        scene.setInteractionMode('paint');
        const metrics = scene.updateHousePreview({
          blueprint: sessionBp,
          selections: session.selections,
          finishSelections: session.finishSelections,
          materialsById,
          colorsById,
          paintProgress: session.paintProgress
        });
        ui.triangleCount = metrics.triangleCount;
        return;
      }

      scene.setInteractionMode('preview', 'closeUp');
      const metrics = scene.updateHousePreview({
        blueprint: sessionBp,
        selections: session.selections,
        finishSelections: session.finishSelections,
        materialsById,
        colorsById
      });
      ui.triangleCount = metrics.triangleCount;
      return;
    }

    if (ui.screen === 'completion' && ui.completedItem) {
      const itemBp = BLUEPRINTS_BY_ID[ui.completedItem.blueprintId] ?? blueprint;
      scene.setInteractionMode('preview', 'default');
      const metrics = scene.updateHousePreview({
        blueprint: itemBp,
        selections: ui.completedItem.selections,
        finishSelections: ui.completedItem.finishSelections,
        materialsById,
        colorsById
      });
      ui.triangleCount = metrics.triangleCount;
      return;
    }

    if (ui.screen === 'sell' || ui.screen === 'collection') {
      const selectedItem = ensureValidSelectedItem();
      if (selectedItem) {
        const itemBp = BLUEPRINTS_BY_ID[selectedItem.blueprintId];
        scene.setInteractionMode('preview', 'default');
        if (itemBp) {
          const metrics = scene.updateHousePreview({
            blueprint: itemBp,
            selections: selectedItem.selections,
            finishSelections: selectedItem.finishSelections,
            materialsById,
            colorsById
          });
          ui.triangleCount = metrics.triangleCount;
        } else {
          scene.showPropPreview(selectedItem.blueprintId);
        }
        return;
      }
    }

    if (ui.screen === 'commissions') {
      const com =
        P1_COMMISSIONS.find((c) => c.id === ui.selectedCommissionId) ??
        P1_COMMISSIONS[0]!;
      const comBp = BLUEPRINTS_BY_ID[com.blueprintId] ?? blueprint;
      const previewSel = createDefaultSelections(comBp);
      for (const req of com.partRequirements) {
        const prev = previewSel[req.partId];
        if (prev) {
          previewSel[req.partId] = {
            materialId: req.materialId ?? prev.materialId,
            colorId: req.colorId ?? prev.colorId
          };
        }
      }
      scene.setInteractionMode('preview', 'default');
      const metrics = scene.updateHousePreview({
        blueprint: comBp,
        selections: previewSel,
        materialsById,
        colorsById
      });
      ui.triangleCount = metrics.triangleCount;
      return;
    }

    scene.setInteractionMode('preview', 'default');
    const metrics = scene.updateHousePreview({
      blueprint,
      selections: ui.draftSelections,
      materialsById,
      colorsById,
      highlightedPartId:
        ui.screen === 'materialSelect' ? ui.selectedPartId : null
    });
    ui.triangleCount = metrics.triangleCount;
  }

  function navigateTo(nextScreen: ActiveScreen): void {
    ui.screen = nextScreen;
    ui.economyNotice = null;
    if (nextScreen !== 'shop') {
      ui.returnToMaterialSelect = false;
    } else {
      const curMat = getAllMaterialsById(saveState)[ui.selectedMaterialId];
      if (!curMat || curMat.buyPrice <= 0) {
        const firstBuyable = getAllMaterials(saveState).find(
          (m) => m.buyPrice > 0
        );
        if (firstBuyable) ui.selectedMaterialId = firstBuyable.id;
      }
    }
    if (nextScreen === 'workshopUpgrade') {
      const nextLocked = P1_FACILITY_UPGRADES.find(
        (u) => !saveState.workshop.unlockedFacilityIds.includes(u.id)
      );
      if (nextLocked) ui.selectedUpgradeId = nextLocked.id;
    }
    if (nextScreen !== 'diorama') {
      ui.pendingPlacement = null;
    }
    ui.mobileDrawer = 'none';
    updateSceneAndUi();
  }

  function getActiveCommission() {
    if (!saveState.activeCommissionId) return null;
    const com = COMMISSIONS_BY_ID[saveState.activeCommissionId];
    if (!com) return null;
    if (saveState.commissions[com.id]?.status === 'completed') return null;
    return com;
  }

  function promptAndDeliverCommission(
    commissionId: string,
    itemId: string,
    onDelivered?: () => void
  ): void {
    const com = COMMISSIONS_BY_ID[commissionId];
    if (!com) return;
    confirmModal.open({
      title: '의뢰 납품 확인',
      message: `「${com.title}」 의뢰에 선택한 작품을 납품할까요? 작품 1개가 소비되고 ${com.rewardGold} G와 평판 +${com.rewardReputation}을 받습니다.`,
      confirmLabel: '납품하기',
      cancelLabel: '취소',
      opener: document.activeElement as HTMLElement | null,
      onConfirm: () => {
        const prevUnlockedCount = saveState.unlockedBlueprintIds.length;
        const res = deliverCommission(
          saveState,
          {
            commissionId,
            itemId,
            deliveredAtIso: new Date().toISOString()
          },
          {
            commissionsById: COMMISSIONS_BY_ID,
            blueprints: P0_BLUEPRINTS,
            blueprintsById: BLUEPRINTS_BY_ID,
            materialsById: getAllMaterialsById(saveState),
            colorsById: getAllColorsById(saveState)
          }
        );
        if (!res.ok) {
          ui.economyNotice = res.issues[0]?.message ?? '납품할 수 없습니다.';
          updateUiOnly();
          return;
        }
        if (!commitState(res.state, true)) return;
        soundEngine.playSuccess();
        const newlyUnlocked =
          res.state.unlockedBlueprintIds.length > prevUnlockedCount;
        ui.economyNotice = newlyUnlocked
          ? `납품 완료! +${com.rewardGold} G, 평판 +${com.rewardReputation} (새로운 도안이 해금되었습니다!)`
          : `납품 완료! +${com.rewardGold} G, 평판 +${com.rewardReputation}`;
        onDelivered?.();
        updateSceneAndUi();
      }
    });
  }

  function updateUiOnly(): void {
    const blueprint = getActiveBlueprint();
    const availableInv = getAvailableInventory(
      saveState.inventory,
      saveState.craftSession
    );
    const allMaterials = getAllMaterials(saveState);
    const allMaterialsById = getAllMaterialsById(saveState);
    const allColors = getAllColors(saveState);
    const allColorsById = getAllColorsById(saveState);

    if (ui.screen === 'processing') {
      const procState = {
        workshopLevel: saveState.workshop.level,
        recipes: P2_RECIPES,
        recipesById: RECIPES_BY_ID,
        materialsById: allMaterialsById,
        colors: allColors,
        colorsById: allColorsById,
        availableInventory: availableInv,
        processingTab: ui.processingTab,
        selectedRecipeId: ui.selectedRecipeId,
        mixColorIdA: ui.mixColorIdA,
        mixColorIdB: ui.mixColorIdB,
        notice: ui.economyNotice
      };
      const procCallbacks = {
        onNavigate: navigateTo,
        onSelectProcessingTab: (tab: 'recipe' | 'mix') => {
          ui.processingTab = tab;
          ui.economyNotice = null;
          updateUiOnly();
        },
        onSelectRecipe: (recipeId: string) => {
          ui.selectedRecipeId = recipeId;
          ui.economyNotice = null;
          updateUiOnly();
        },
        onSelectMixColorA: (colorId: string) => {
          ui.mixColorIdA = colorId;
          ui.economyNotice = null;
          updateUiOnly();
        },
        onSelectMixColorB: (colorId: string) => {
          ui.mixColorIdB = colorId;
          ui.economyNotice = null;
          updateUiOnly();
        },
        onExecuteRecipe: (recipeId: string) => {
          const res = executeProcessingRecipe(
            saveState,
            recipeId,
            RECIPES_BY_ID,
            allMaterialsById,
            new Date().toISOString()
          );
          if (!res.ok) {
            ui.economyNotice =
              res.issues[0]?.message ?? '재료 가공을 실행할 수 없습니다.';
            updateUiOnly();
            return;
          }
          if (!commitState(res.state, true)) return;
          soundEngine.playProcessing();
          const outMat =
            res.outputMaterialId &&
            getAllMaterialsById(res.state)[res.outputMaterialId];
          ui.economyNotice = `${outMat ? outMat.name : '재료'} 가공이 완료되었습니다!`;
          updateUiOnly();
        },
        onMixColors: (colorIdA: string, colorIdB: string) => {
          const res = mixPaintColors(
            saveState,
            colorIdA,
            colorIdB,
            allMaterialsById,
            allColorsById,
            new Date().toISOString()
          );
          if (!res.ok) {
            ui.economyNotice =
              res.issues[0]?.message ?? '물감 조색을 실행할 수 없습니다.';
            updateUiOnly();
            return;
          }
          if (!commitState(res.state, true)) return;
          soundEngine.playProcessing();
          const outCol =
            res.outputColorId && getAllColorsById(res.state)[res.outputColorId];
          ui.economyNotice = outCol
            ? `「${outCol.name}」 물감 2개를 조색했습니다!`
            : '수제 물감 2개를 조색했습니다!';
          updateUiOnly();
        },
        onCloseMobileDrawer: () => {
          ui.mobileDrawer = 'none';
          syncDrawerClasses();
        }
      };
      renderProcessingLeftPanel(leftPanel, procState, procCallbacks);
      renderProcessingRightPanel(rightPanel, procState, procCallbacks);
    } else if (
      ui.screen === 'diorama' ||
      ui.screen === 'dioramaView' ||
      ui.screen === 'workshopUpgrade'
    ) {
      const dioState = {
        screen: ui.screen,
        gold: saveState.gold,
        reputation: saveState.reputation,
        workshop: saveState.workshop,
        upgrades: P1_FACILITY_UPGRADES,
        selectedUpgradeId: ui.selectedUpgradeId,
        items: saveState.items,
        placements: saveState.placements,
        savedScenes: saveState.savedScenes,
        claimedExhibitionIds: saveState.claimedExhibitionIds,
        exhibitionTiers: P2_EXHIBITION_TIERS,
        exhibitionStats: computeDioramaExhibitionStats(
          saveState,
          PROP_BLUEPRINTS_BY_ID
        ),
        availableInventory: availableInv,
        blueprintsById: BLUEPRINTS_BY_ID,
        props: P1_PROP_BLUEPRINTS,
        propsById: PROP_BLUEPRINTS_BY_ID,
        materialsById: allMaterialsById,
        pendingPlacement: ui.pendingPlacement,
        selectedPlacementId: ui.selectedPlacementId,
        showRecommendedGuide: ui.showRecommendedGuide,
        notice: ui.economyNotice
      };

      const dioCallbacks = {
        onNavigate: navigateTo,
        onSelectUpgrade: (upgradeId: string) => {
          ui.selectedUpgradeId = upgradeId;
          ui.economyNotice = null;
          updateUiOnly();
        },
        onUpgradeWorkshop: (upgradeId: string) => {
          const res = upgradeWorkshopFacility(
            saveState,
            upgradeId,
            FACILITY_UPGRADES_BY_ID
          );
          if (!res.ok) {
            ui.economyNotice =
              res.issues[0]?.message ?? '공방 확장에 실패했습니다.';
            updateUiOnly();
            return;
          }
          if (!commitState(res.state, true)) return;
          soundEngine.playSuccess();
          const upg = FACILITY_UPGRADES_BY_ID[upgradeId];
          ui.economyNotice =
            upg && upg.level >= 3
              ? '전문 공방(Lv.3)으로 확장되었습니다! 재료 가공 및 조색이 해금되었습니다.'
              : '미니어처 공방(Lv.2)으로 확장되었습니다! 작업대 외관이 업그레이드되었습니다.';
          updateSceneAndUi();
        },
        onCraftSimpleProp: (propId: string) => {
          const res = craftSimpleProp(
            saveState,
            {
              propId,
              itemId: makeUniqueId('prop'),
              craftedAtIso: new Date().toISOString()
            },
            PROP_BLUEPRINTS_BY_ID,
            allMaterialsById
          );
          if (!res.ok || !res.createdItem) {
            ui.economyNotice =
              res.issues[0]?.message ?? '소품을 제작할 수 없습니다.';
            updateUiOnly();
            return;
          }
          if (!commitState(res.state, true)) return;
          soundEngine.playProcessing();
          const propDef = PROP_BLUEPRINTS_BY_ID[propId];
          ui.pendingPlacement = {
            itemId: res.createdItem.id,
            blueprintId: res.createdItem.blueprintId,
            placementType: getPlacementTypeForItem(
              res.createdItem,
              PROP_BLUEPRINTS_BY_ID
            ),
            rotationDeg: 0
          };
          ui.selectedPlacementId = null;
          ui.economyNotice = `${propDef?.name ?? ''} 제작 완료! 바닥판을 클릭해 바로 배치해 보세요.`;
          updateSceneAndUi();
        },
        onArmPlaceItem: (itemId: string) => {
          const item = saveState.items[itemId];
          if (!item || item.location !== 'storage') return;
          ui.pendingPlacement = {
            itemId: item.id,
            blueprintId: item.blueprintId,
            placementType: getPlacementTypeForItem(item, PROP_BLUEPRINTS_BY_ID),
            rotationDeg: 0
          };
          ui.selectedPlacementId = null;
          ui.economyNotice = null;
          updateSceneAndUi();
        },
        onCancelPendingPlace: () => {
          ui.pendingPlacement = null;
          updateSceneAndUi();
        },
        onRotatePendingPlace: () => {
          if (!ui.pendingPlacement) return;
          const step = ui.pendingPlacement.placementType === 'free' ? 45 : 90;
          ui.pendingPlacement = {
            ...ui.pendingPlacement,
            rotationDeg: (ui.pendingPlacement.rotationDeg + step) % 360
          };
          updateSceneAndUi();
        },
        onRotateSelectedPlacement: () => {
          if (!ui.selectedPlacementId) return;
          const existing = saveState.placements[ui.selectedPlacementId];
          if (!existing) return;
          const step = existing.placementType === 'free' ? 45 : 90;
          const res = moveOrRotateDioramaPlacement(saveState, {
            placementId: existing.id,
            rotationDeg: (existing.rotationDeg + step) % 360
          });
          if (!res.ok) {
            ui.economyNotice = res.issues[0]?.message ?? '회전할 수 없습니다.';
            updateUiOnly();
            return;
          }
          if (!commitState(res.state, true)) return;
          ui.economyNotice = null;
          updateSceneAndUi();
        },
        onRetrievePlacement: (placementId: string) => {
          const res = retrieveDioramaPlacement(saveState, placementId);
          if (!res.ok) {
            ui.economyNotice = res.issues[0]?.message ?? '회수할 수 없습니다.';
            updateUiOnly();
            return;
          }
          if (!commitState(res.state, true)) return;
          ui.selectedPlacementId = null;
          ui.economyNotice = '작품을 손실 없이 보관함으로 회수했습니다.';
          updateSceneAndUi();
        },
        onToggleRecommendedGuide: () => {
          ui.showRecommendedGuide = !ui.showRecommendedGuide;
          updateSceneAndUi();
        },
        onApplyViewPreset: (camera: DioramaCameraState) => {
          scene?.applyCameraState(camera);
          soundEngine.playTap();
        },
        onSaveSceneSnapshot: (name: string) => {
          if (!scene) return;
          const res = saveDioramaSceneSnapshot(saveState, {
            id: makeUniqueId('scene'),
            name,
            camera: scene.getCameraState(),
            savedAtIso: new Date().toISOString()
          });
          if (!commitState(res.state, true)) return;
          soundEngine.playTap();
          ui.economyNotice = '현재 감상 시점을 저장했습니다.';
          updateUiOnly();
        },
        onDeleteSceneSnapshot: (sceneId: string) => {
          const res = deleteDioramaSceneSnapshot(saveState, sceneId);
          if (!res.ok) return;
          if (!commitState(res.state, true)) return;
          ui.economyNotice = '저장된 감상 장면을 삭제했습니다.';
          updateUiOnly();
        },
        onClaimExhibitionReward: (tierId: string) => {
          const res = claimExhibitionReward(
            saveState,
            tierId,
            EXHIBITION_TIERS_BY_ID,
            PROP_BLUEPRINTS_BY_ID
          );
          if (!res.ok) {
            ui.economyNotice =
              res.issues[0]?.message ?? '전시 보상을 수령할 수 없습니다.';
            updateUiOnly();
            return;
          }
          if (!commitState(res.state, true)) return;
          soundEngine.playSuccess();
          const tier = EXHIBITION_TIERS_BY_ID[tierId];
          ui.economyNotice = tier
            ? `「${tier.name}」 전시 보상 수령! +${tier.rewardGold} G, 평판 +${tier.rewardReputation}`
            : '전시 보상을 수령했습니다!';
          updateUiOnly();
        },
        onCloseMobileDrawer: () => {
          ui.mobileDrawer = 'none';
          syncDrawerClasses();
        }
      };

      renderDioramaOrUpgradeLeftPanel(leftPanel, dioState, dioCallbacks);
      renderDioramaOrUpgradeRightPanel(rightPanel, dioState, dioCallbacks);
    } else if (
      ui.screen === 'materials' ||
      ui.screen === 'shop' ||
      ui.screen === 'commissions' ||
      ui.screen === 'sell' ||
      ui.screen === 'collection'
    ) {
      ensureValidSelectedItem();
      const econState = {
        screen: ui.screen,
        gold: saveState.gold,
        reputation: saveState.reputation,
        inventory: saveState.inventory,
        availableInventory: availableInv,
        materials: allMaterials,
        materialsById: allMaterialsById,
        blueprints: P0_BLUEPRINTS,
        blueprintsById: BLUEPRINTS_BY_ID,
        propsById: PROP_BLUEPRINTS_BY_ID,
        colorsById: allColorsById,
        finishesById: FINISH_OPTIONS_BY_ID,
        commissions: P1_COMMISSIONS,
        commissionStates: saveState.commissions,
        activeCommissionId: saveState.activeCommissionId,
        items: saveState.items,
        collection: saveState.collection,
        selectedMaterialId: ui.selectedMaterialId,
        materialCategoryFilter: ui.materialCategoryFilter,
        shopQuantity: ui.shopQuantity,
        returnToMaterialSelect: ui.returnToMaterialSelect,
        selectedCommissionId: ui.selectedCommissionId,
        selectedItemId: ui.selectedItemId,
        collectionTab: ui.collectionTab,
        notice: ui.economyNotice
      };

      const econCallbacks = {
        onNavigate: navigateTo,
        onSelectMaterialFilter: (filter: 'all' | MaterialCategory) => {
          ui.materialCategoryFilter = filter;
          const firstMatch = allMaterials.find(
            (m) =>
              (ui.screen !== 'shop' || m.buyPrice > 0) &&
              (filter === 'all' || m.category === filter)
          );
          if (firstMatch) ui.selectedMaterialId = firstMatch.id;
          updateUiOnly();
        },
        onSelectMaterialItem: (materialId: string) => {
          ui.selectedMaterialId = materialId;
          ui.economyNotice = null;
          updateUiOnly();
        },
        onChangeShopQuantity: (delta: number) => {
          ui.shopQuantity = Math.max(1, Math.min(99, ui.shopQuantity + delta));
          updateUiOnly();
        },
        onBuyMaterial: (materialId: string, quantity: number) => {
          const res = buyMaterial(
            saveState,
            {
              materialId,
              quantity,
              purchasedAtIso: new Date().toISOString()
            },
            allMaterialsById
          );
          if (!res.ok) {
            ui.economyNotice = res.issues[0]?.message ?? '구매에 실패했습니다.';
            updateUiOnly();
            return;
          }
          if (!commitState(res.state, true)) return;
          const mat = allMaterialsById[materialId];
          ui.economyNotice = `${mat?.name ?? ''} ${quantity}개를 구매했습니다.`;
          updateUiOnly();
        },
        onSelectCommission: (commissionId: string) => {
          ui.selectedCommissionId = commissionId;
          ui.economyNotice = null;
          updateSceneAndUi();
        },
        onAcceptCommission: (commissionId: string) => {
          const res = acceptCommission(
            saveState,
            commissionId,
            COMMISSIONS_BY_ID
          );
          if (!res.ok) {
            ui.economyNotice =
              res.issues[0]?.message ?? '의뢰를 수주할 수 없습니다.';
            updateUiOnly();
            return;
          }
          if (!commitState(res.state, true)) return;
          const com = COMMISSIONS_BY_ID[commissionId];
          if (com) {
            selectBlueprint(com.blueprintId);
          }
          ui.economyNotice = null;
          navigateTo('materialSelect');
        },
        onClearActiveCommission: () => {
          const res = clearActiveCommission(saveState);
          if (!commitState(res.state, true)) return;
          updateUiOnly();
        },
        onDeliverCommission: (commissionId: string, itemId: string) => {
          promptAndDeliverCommission(commissionId, itemId);
        },
        onJumpToBlueprint: (blueprintId: string) => {
          selectBlueprint(blueprintId);
          navigateTo('blueprint');
        },
        onSelectItem: (itemId: string) => {
          ui.selectedItemId = itemId;
          ui.economyNotice = null;
          updateSceneAndUi();
        },
        onSellItem: (itemId: string) => {
          const item = saveState.items[itemId];
          if (!item) return;
          const bpName =
            BLUEPRINTS_BY_ID[item.blueprintId]?.name ??
            PROP_BLUEPRINTS_BY_ID[item.blueprintId]?.name ??
            '작품';
          confirmModal.open({
            title: '작품 자유 판매 확인',
            message: `${bpName} 작품을 ${item.salePrice} G에 판매할까요? 판매 후에도 도감의 발견 기록은 유지됩니다.`,
            confirmLabel: '판매하기',
            cancelLabel: '유지',
            opener: document.activeElement as HTMLElement | null,
            onConfirm: () => {
              const res = sellFinishedItem(saveState, itemId);
              if (!res.ok) {
                ui.economyNotice =
                  res.issues[0]?.message ?? '판매할 수 없습니다.';
                updateUiOnly();
                return;
              }
              if (!commitState(res.state, true)) return;
              ui.economyNotice = `${bpName} 판매 완료 (+${item.salePrice} G)`;
              updateSceneAndUi();
            }
          });
        },
        onSwitchCollectionTab: (tab: 'storage' | 'records') => {
          ui.collectionTab = tab;
          updateUiOnly();
        },
        onCloseMobileDrawer: () => {
          ui.mobileDrawer = 'none';
          syncDrawerClasses();
        }
      };

      renderEconomyLeftPanel(leftPanel, econState, econCallbacks);
      renderEconomyRightPanel(rightPanel, econState, econCallbacks);
    } else if (
      (ui.screen === 'craftStage' && saveState.craftSession) ||
      (ui.screen === 'completion' && ui.completedItem)
    ) {
      const stageBp = saveState.craftSession
        ? (BLUEPRINTS_BY_ID[saveState.craftSession.blueprintId] ?? blueprint)
        : ui.completedItem
          ? (BLUEPRINTS_BY_ID[ui.completedItem.blueprintId] ?? blueprint)
          : blueprint;

      const stageState = {
        blueprint: stageBp,
        blueprintsById: BLUEPRINTS_BY_ID,
        activeCommission: getActiveCommission(),
        session: saveState.craftSession,
        completedItem: ui.completedItem,
        inventory: saveState.inventory,
        unlockedBlueprintIds: saveState.unlockedBlueprintIds,
        masteredBlueprintIds: saveState.masteredBlueprintIds,
        materialsById: allMaterialsById,
        colorsById: allColorsById,
        finishOptions: P0_FINISH_OPTIONS,
        finishesById: FINISH_OPTIONS_BY_ID,
        items: saveState.items,
        collection: saveState.collection,
        selectedPartId: ui.selectedPartId,
        cuttingRatio: ui.cuttingRatio,
        stageNotice: ui.stageNotice,
        isCommitting: ui.isCommitting
      };

      const stageCallbacks = {
        onSelectPart: (partId: string) => {
          clearAutoAdvanceTimer();
          ui.selectedPartId = partId;
          ui.stageNotice = null;
          updateSceneAndUi();
        },
        onSelectColorInSession: (partId: string, colorId: string) => {
          const session = saveState.craftSession;
          if (!session) return;
          const prevSel = session.selections[partId];
          if (!prevSel || prevSel.colorId === colorId) return;

          const res = updateSessionSelections(
            saveState,
            {
              partId,
              selection: { ...prevSel, colorId },
              recordPaintHistory: session.stage === 'paint'
            },
            getCatalogRefs()
          );
          if (!res.ok) {
            ui.stageNotice =
              res.issues[0]?.message ?? '물감이 부족해 색상을 변경할 수 없습니다.';
            updateUiOnly();
            return;
          }
          ui.stageNotice = null;
          commitState(res.state, true);
          updateSceneAndUi();
        },
        onSelectMaterialInSession: (partId: string, materialId: string) => {
          const session = saveState.craftSession;
          if (!session) return;
          const prevSel = session.selections[partId];
          if (!prevSel) return;
          const res = updateSessionSelections(
            saveState,
            { partId, selection: { ...prevSel, materialId } },
            getCatalogRefs()
          );
          if (!res.ok) {
            ui.stageNotice = res.issues[0]?.message ?? '재료를 변경할 수 없습니다.';
            updateUiOnly();
            return;
          }
          ui.stageNotice = null;
          commitState(res.state, true);
          updateSceneAndUi();
        },
        onSelectFinish: (finishOptionId: string | null) => {
          const res = updateSessionSelections(
            saveState,
            { finishSelections: { finishOptionId } },
            getCatalogRefs()
          );
          if (!res.ok) {
            ui.stageNotice =
              res.issues[0]?.message ?? '마감 장식 재료가 부족합니다.';
            updateUiOnly();
            return;
          }
          ui.stageNotice = null;
          commitState(res.state, true);
          updateSceneAndUi();
        },
        onUndoPaint: () => {
          clearAutoAdvanceTimer();
          const res = undoLastPaintAction(saveState);
          if (!res.ok) return;
          ui.stageNotice = null;
          commitState(res.state, true);
          updateSceneAndUi();
        },
        onAdvanceStage: (targetStage: CraftStage) => {
          clearAutoAdvanceTimer();
          const res = advanceCraftStage(saveState, targetStage, stageBp);
          if (!res.ok) {
            ui.stageNotice = res.issues[0]?.message ?? '단계 이동이 차단되었습니다.';
            updateUiOnly();
            return;
          }
          ui.stageNotice = null;
          if (targetStage === 'paint') {
            ui.selectedPartId =
              stageBp.parts.find((p) => p.paintable)?.id ?? 'part_walls';
          } else if (targetStage === 'assemble') {
            ui.selectedPartId =
              stageBp.parts.find(
                (p) => !res.state.craftSession?.assembledIds.includes(p.id)
              )?.id ?? stageBp.parts[0]!.id;
          } else if (targetStage === 'cut') {
            ui.selectedPartId = stageBp.parts[0]!.id;
          }
          commitState(res.state, true);
          updateSceneAndUi();
        },
        onCompleteCraft: () => {
          clearAutoAdvanceTimer();
          const session = saveState.craftSession;
          if (!session || ui.isCommitting) return;
          ui.isCommitting = true;
          updateUiOnly();

          const res = completeCraftSession(
            saveState,
            {
              sessionId: session.id,
              expectedRevision: session.revision,
              completedAtIso: new Date().toISOString()
            },
            getCatalogRefs()
          );

          ui.isCommitting = false;
          if (!res.ok || !res.createdItem) {
            ui.stageNotice = res.issues[0]?.message ?? '제작 완료 처리에 실패했습니다.';
            updateUiOnly();
            return;
          }

          if (!commitState(res.state, true)) {
            return;
          }
          soundEngine.playSuccess();

          ui.stageNotice = null;
          ui.completedItem = res.createdItem;
          ui.selectedItemId = res.createdItem.id;
          ui.screen = 'completion';
          ui.mobileDrawer = 'none';
          updateSceneAndUi();
        },
        onRequestCancelCraft: () => {
          const session = saveState.craftSession;
          if (!session) return;
          confirmModal.open({
            title: '제작 취소 확인',
            message:
              '현재 제작을 취소하고 공방으로 돌아갈까요? 예약된 재료는 손실 없이 모두 반환됩니다.',
            confirmLabel: '제작 취소',
            cancelLabel: '계속 제작',
            opener: document.activeElement as HTMLElement | null,
            onConfirm: () => {
              clearAutoAdvanceTimer();
              const res = cancelCraftSession(saveState, session.id);
              if (!res.ok) return;
              commitState(res.state, true);
              ui.stageNotice = null;
              ui.screen = 'blueprint';
              ui.mobileDrawer = 'none';
              updateSceneAndUi();
            }
          });
        },
        onFinishCompletionToWorkshop: () => {
          ui.completedItem = null;
          navigateTo('workshop');
        },
        onFinishCompletionToBlueprint: () => {
          ui.completedItem = null;
          navigateTo('blueprint');
        },
        onFinishCompletionNavigate: (screen: ActiveScreen) => {
          ui.completedItem = null;
          navigateTo(screen);
        },
        onDeliverCompletionToCommission: (
          commissionId: string,
          itemId: string
        ) => {
          promptAndDeliverCommission(commissionId, itemId, () => {
            ui.completedItem = null;
            ui.screen = 'commissions';
          });
        },
        onCloseMobileDrawer: () => {
          ui.mobileDrawer = 'none';
          syncDrawerClasses();
        }
      };

      renderStageLeftPanel(leftPanel, stageState, stageCallbacks);
      renderStageRightPanel(rightPanel, stageState, stageCallbacks);
    } else {
      const viewState = {
        screen: ui.screen,
        blueprints: P0_BLUEPRINTS,
        blueprintsById: BLUEPRINTS_BY_ID,
        blueprint,
        activeCommission: getActiveCommission(),
        mode: ui.mode,
        selectedPartId: ui.selectedPartId,
        selections: ui.draftSelections,
        inventory: availableInv,
        hasActiveSession: saveState.craftSession !== null,
        items: saveState.items,
        collection: saveState.collection,
        unlockedBlueprintIds: saveState.unlockedBlueprintIds,
        masteredBlueprintIds: saveState.masteredBlueprintIds,
        onboardingDismissed: saveState.onboardingDismissed,
        materials: allMaterials,
        materialsById: allMaterialsById,
        colors: allColors,
        colorsById: allColorsById,
        triangleCount: ui.triangleCount
      };

      const callbacks = {
        onNavigate: navigateTo,
        onResumeSession: () => {
          if (!saveState.craftSession) return;
          ui.blueprintId = saveState.craftSession.blueprintId;
          ui.screen = 'craftStage';
          ui.mobileDrawer = 'none';
          updateSceneAndUi();
        },
        onSelectBlueprint: (blueprintId: string) => {
          selectBlueprint(blueprintId);
          updateSceneAndUi();
        },
        onSelectMode: (mode: CraftMode) => {
          if (
            mode === 'quick' &&
            !canUseQuickCraft(ui.blueprintId, saveState.masteredBlueprintIds)
          ) {
            return;
          }
          ui.mode = mode;
          updateUiOnly();
        },
        onSelectPart: (partId: string) => {
          ui.selectedPartId = partId;
          updateSceneAndUi();
        },
        onSelectMaterial: (partId: string, materialId: string) => {
          const part = blueprint.parts.find((p) => p.id === partId);
          if (!part || !part.compatibleMaterialIds.includes(materialId)) return;
          const prev = ui.draftSelections[partId];
          ui.draftSelections = {
            ...ui.draftSelections,
            [partId]: {
              materialId,
              colorId:
                prev?.colorId ?? (part.paintable ? part.defaultColorId : null)
            }
          };
          updateSceneAndUi();
        },
        onSelectColor: (partId: string, colorId: string) => {
          const part = blueprint.parts.find((p) => p.id === partId);
          if (!part || !part.paintable || !allColorsById[colorId]) return;
          const prev = ui.draftSelections[partId];
          ui.draftSelections = {
            ...ui.draftSelections,
            [partId]: {
              materialId: prev?.materialId ?? part.defaultMaterialId,
              colorId
            }
          };
          updateSceneAndUi();
        },
        onOpenShopForShortage: (materialId: string) => {
          const mat = allMaterialsById[materialId];
          if (mat && mat.buyPrice <= 0) {
            ui.screen = 'processing';
            ui.mobileDrawer = 'none';
            updateSceneAndUi();
            return;
          }
          ui.selectedMaterialId = materialId;
          ui.materialCategoryFilter = 'all';
          ui.returnToMaterialSelect = true;
          ui.screen = 'shop';
          ui.mobileDrawer = 'none';
          updateSceneAndUi();
        },
        onDismissOnboarding: () => {
          const next: SaveState = {
            ...saveState,
            revision: saveState.revision + 1,
            onboardingDismissed: true
          };
          commitState(next, true);
          updateUiOnly();
        },
        onClearActiveCommission: () => {
          const res = clearActiveCommission(saveState);
          if (!commitState(res.state, true)) return;
          updateUiOnly();
        },
        onRequestStartCraft: () => {
          const res = startCraftSession(
            saveState,
            {
              blueprintId: blueprint.id,
              mode: ui.mode,
              selections: ui.draftSelections,
              sessionId: makeUniqueId('craft')
            },
            getCatalogRefs()
          );
          if (!res.ok) {
            ui.storageNotice =
              res.issues[0]?.message ?? '제작을 시작할 수 없습니다.';
            updateUiOnly();
            return;
          }
          if (!commitState(res.state, true)) {
            return;
          }
          ui.stageNotice = null;
          ui.selectedPartId =
            res.state.craftSession?.mode === 'quick'
              ? blueprint.parts.find((p) => p.paintable)?.id ?? 'part_walls'
              : blueprint.parts[0]!.id;
          ui.screen = 'craftStage';
          ui.mobileDrawer = 'none';
          updateSceneAndUi();
        },
        onCloseMobileDrawer: () => {
          ui.mobileDrawer = 'none';
          syncDrawerClasses();
        }
      };

      renderLeftPanel(leftPanel, viewState, callbacks);
      renderRightPanel(rightPanel, viewState, callbacks);
    }

    syncDrawerClasses();
    syncGuideAndStageBadges();
  }

  function updateSceneAndUi(): void {
    updateSceneModel();
    updateUiOnly();
  }

  try {
    scene = new WorkshopScene({
      container: viewportCard,
      onContextLost: () => {
        ui.webglError =
          '3D 그래픽 컨텍스트가 일시 중단되었습니다. 복구를 기다리는 중입니다.';
        updateUiOnly();
      },
      onContextRestored: () => {
        ui.webglError = null;
        updateSceneAndUi();
      },
      onCutProgress: (partId, ratio, completed) => {
        ui.cuttingRatio = ratio;
        const session = saveState.craftSession;
        if (completed && session && !session.cutDoneIds.includes(partId)) {
          const sessionBp =
            BLUEPRINTS_BY_ID[session.blueprintId] ?? getActiveBlueprint();
          const res = markSessionPartCut(saveState, partId, sessionBp);
          if (res.ok) {
            soundEngine.playCut();
            commitState(res.state, true);
            const curPart = sessionBp.parts.find((p) => p.id === partId);
            const nextUncut = sessionBp.parts.find(
              (p) => !res.state.craftSession?.cutDoneIds.includes(p.id)
            );
            if (nextUncut) {
              ui.stageNotice = `${curPart?.name ?? '부품'} 재단 완료! 다음 부품(${nextUncut.name})으로 전환합니다.`;
              updateUiOnly();
              clearAutoAdvanceTimer();
              autoAdvanceTimer = window.setTimeout(() => {
                if (
                  ui.screen === 'craftStage' &&
                  saveState.craftSession?.stage === 'cut'
                ) {
                  ui.selectedPartId = nextUncut.id;
                  ui.stageNotice = null;
                  updateSceneAndUi();
                }
              }, 480);
            } else {
              ui.stageNotice =
                '모든 부품 재단이 끝났습니다! 「다음 단계 (조립)」을 눌러 주세요.';
              updateUiOnly();
            }
            return;
          }
        }
        updateLiveStrokeProgressDom();
      },
      onPartAssembled: (partId) => {
        const session = saveState.craftSession;
        if (!session) return;
        const sessionBp =
          BLUEPRINTS_BY_ID[session.blueprintId] ?? getActiveBlueprint();
        const res = markSessionPartAssembled(saveState, partId, sessionBp);
        if (!res.ok) {
          ui.stageNotice = res.issues[0]?.message ?? '조립할 수 없습니다.';
          updateSceneAndUi();
          return;
        }
        ui.stageNotice = null;
        soundEngine.playSnap();
        commitState(res.state, true);
        const nextRemaining = sessionBp.parts.find(
          (p) => !res.state.craftSession?.assembledIds.includes(p.id)
        );
        if (nextRemaining) {
          ui.selectedPartId = nextRemaining.id;
        } else {
          ui.stageNotice =
            '모든 부품이 결합되었습니다! 「다음 단계 (채색)」을 눌러 주세요.';
        }
        updateSceneAndUi();
      },
      onAssemblyRejected: (message) => {
        ui.stageNotice = message;
        updateUiOnly();
      },
      onPaintStroke: (partId, deltaProgress, isStrokeStart) => {
        const session = saveState.craftSession;
        if (!session) return;
        const sessionBp =
          BLUEPRINTS_BY_ID[session.blueprintId] ?? getActiveBlueprint();
        const prevProg = session.paintProgress[partId] ?? 0;
        const res = applyPaintStroke(
          saveState,
          partId,
          deltaProgress,
          sessionBp,
          isStrokeStart
        );
        if (!res.ok) return;

        saveState = res.state;
        soundEngine.playBrush();
        const nextProg = saveState.craftSession?.paintProgress[partId] ?? 0;
        scene?.updatePartPaintColorInPlace(
          partId,
          nextProg,
          getSelectedPaintTargetHex()
        );

        if (prevProg < 1 && nextProg >= 1) {
          commitState(saveState, true);
          const curPart = sessionBp.parts.find((p) => p.id === partId);
          const nextPaintable = sessionBp.parts.find(
            (p) =>
              p.paintable &&
              (saveState.craftSession?.paintProgress[p.id] ?? 0) < 1
          );
          if (nextPaintable) {
            ui.stageNotice = `${curPart?.name ?? '부위'} 채색 완료! 다음 부위(${nextPaintable.name})로 전환합니다.`;
            updateUiOnly();
            clearAutoAdvanceTimer();
            autoAdvanceTimer = window.setTimeout(() => {
              if (
                ui.screen === 'craftStage' &&
                saveState.craftSession?.stage === 'paint'
              ) {
                ui.selectedPartId = nextPaintable.id;
                ui.stageNotice = null;
                updateSceneAndUi();
              }
            }, 420);
          } else {
            ui.stageNotice =
              '모든 부위 채색이 완료되었습니다! 「다음 단계 (선택적 마감)」을 눌러 주세요.';
            updateUiOnly();
          }
          return;
        }

        updateLiveStrokeProgressDom();
      },
      onPaintStrokeEnd: () => {
        if (saveState.craftSession?.stage === 'paint') {
          commitState(saveState, true);
        }
      },
      onDioramaPlaceAt: (x, z) => {
        if (!ui.pendingPlacement) return;
        const res = placeItemOnDiorama(
          saveState,
          {
            itemId: ui.pendingPlacement.itemId,
            placementId: makeUniqueId('plc'),
            x,
            z,
            rotationDeg: ui.pendingPlacement.rotationDeg
          },
          PROP_BLUEPRINTS_BY_ID
        );
        if (!res.ok) {
          ui.economyNotice =
            res.issues[0]?.message ?? '이 위치에 배치할 수 없습니다.';
          updateUiOnly();
          return;
        }
        if (!commitState(res.state, true)) return;
        ui.pendingPlacement = null;
        ui.economyNotice = null;
        updateSceneAndUi();
      },
      onDioramaSelectPlacement: (placementId) => {
        ui.selectedPlacementId = placementId;
        ui.economyNotice = null;
        updateSceneAndUi();
      },
      onDioramaMovePlacement: (placementId, x, z) => {
        const res = moveOrRotateDioramaPlacement(saveState, {
          placementId,
          x,
          z
        });
        if (!res.ok) {
          ui.economyNotice =
            res.issues[0]?.message ?? '해당 위치로 이동할 수 없습니다.';
          updateSceneAndUi();
          return;
        }
        if (!commitState(res.state, true)) return;
        ui.economyNotice = null;
        updateSceneAndUi();
      }
    });
    scene.setQuality(saveState.settings.graphicsQuality);
    scene.setWorkshopLevel(saveState.workshop.level);
  } catch (err) {
    const message = err instanceof Error ? err.message : '알 수 없는 오류';
    ui.webglError = `WebGL 3D 미리보기를 초기화할 수 없습니다 (${message}).`;
  }

  window.addEventListener('resize', syncOrientation);
  window.addEventListener('orientationchange', syncOrientation);

  updateSceneAndUi();
  syncOrientation();

  if (corruptedSaveMessage) {
    confirmModal.open({
      title: '저장 데이터 오류',
      message: `${corruptedSaveMessage} 기존 저장은 자동으로 삭제하지 않았습니다. 새 테스트 저장으로 초기화할까요?`,
      confirmLabel: '새 저장으로 초기화',
      cancelLabel: '유지하고 계속',
      onConfirm: () => {
        clearSaveState(window.localStorage);
        lastPersistedRevision = 0;
        saveState = createInitialSaveState(defaultBlueprint);
        commitState(saveState, true);
        updateSceneAndUi();
      }
    });
  }

  return () => {
    clearAutoAdvanceTimer();
    window.removeEventListener('resize', syncOrientation);
    window.removeEventListener('orientationchange', syncOrientation);
    soundEngine.dispose();
    scene?.dispose();
  };
}
