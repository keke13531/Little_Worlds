import { DIORAMA_VIEW_PRESETS } from '../data/exhibitions.ts';
import { getPlacementTypeForItem } from '../domain/dioramaTransactions.ts';
import {
  isExhibitionEligible,
  type ExhibitionStats
} from '../domain/exhibitionTransactions.ts';
import type {
  ActiveScreen,
  BlueprintDef,
  DioramaCameraState,
  DioramaPlacement,
  DioramaSceneSnapshot,
  ExhibitionTierDef,
  FacilityUpgradeDef,
  FinishedItem,
  MaterialDef,
  PropBlueprintDef,
  QuantityMap,
  WorkshopState
} from '../domain/types.ts';
import type { PendingDioramaPlacement } from '../rendering/scene.ts';

export interface DioramaAndUpgradeState {
  screen: 'diorama' | 'dioramaView' | 'workshopUpgrade';
  gold: number;
  reputation: number;
  workshop: WorkshopState;
  upgrades: readonly FacilityUpgradeDef[];
  selectedUpgradeId: string;
  items: Record<string, FinishedItem>;
  placements: Record<string, DioramaPlacement>;
  savedScenes: readonly DioramaSceneSnapshot[];
  claimedExhibitionIds: readonly string[];
  exhibitionTiers: readonly ExhibitionTierDef[];
  exhibitionStats: ExhibitionStats;
  availableInventory: QuantityMap;
  blueprintsById: Record<string, BlueprintDef>;
  props: readonly PropBlueprintDef[];
  propsById: Record<string, PropBlueprintDef>;
  materialsById: Record<string, MaterialDef>;
  pendingPlacement: PendingDioramaPlacement | null;
  selectedPlacementId: string | null;
  showRecommendedGuide: boolean;
  notice: string | null;
}

export interface DioramaAndUpgradeCallbacks {
  onNavigate: (screen: ActiveScreen) => void;
  onSelectUpgrade: (upgradeId: string) => void;
  onUpgradeWorkshop: (upgradeId: string) => void;
  onCraftSimpleProp: (propId: string) => void;
  onArmPlaceItem: (itemId: string) => void;
  onCancelPendingPlace: () => void;
  onRotatePendingPlace: () => void;
  onRotateSelectedPlacement: () => void;
  onRetrievePlacement: (placementId: string) => void;
  onToggleRecommendedGuide: () => void;
  onApplyViewPreset: (camera: DioramaCameraState) => void;
  onSaveSceneSnapshot: (name: string) => void;
  onDeleteSceneSnapshot: (sceneId: string) => void;
  onClaimExhibitionReward: (tierId: string) => void;
  onCloseMobileDrawer: () => void;
}

function makePanelHeader(
  titleText: string,
  onCloseDrawer: () => void
): HTMLElement {
  const header = document.createElement('div');
  header.className = 'panel-header';

  const title = document.createElement('h2');
  title.className = 'panel-title';
  title.textContent = titleText;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'drawer-close-btn';
  closeBtn.textContent = '닫기';
  closeBtn.addEventListener('click', onCloseDrawer);

  header.append(title, closeBtn);
  return header;
}

export function renderDioramaOrUpgradeLeftPanel(
  container: HTMLElement,
  state: DioramaAndUpgradeState,
  callbacks: DioramaAndUpgradeCallbacks
): void {
  container.innerHTML = '';

  if (state.screen === 'workshopUpgrade') {
    container.append(
      makePanelHeader('시설 확장 (UI19)', callbacks.onCloseMobileDrawer)
    );

    const levelName =
      state.workshop.level >= 3
        ? '전문 공방'
        : state.workshop.level >= 2
          ? '미니어처 공방'
          : '작은 작업실';

    const curBox = document.createElement('div');
    curBox.className = 'info-box';
    curBox.innerHTML = `<h3>현재 공방 단계</h3>
      <p><strong>Lv.${state.workshop.level}</strong> · ${levelName}</p>
      <p style="margin-top:4px;">누적 평판: <strong>${state.reputation}</strong> (평판은 차감되지 않습니다)</p>`;
    container.append(curBox);

    const stack = document.createElement('div');
    stack.className = 'card-stack';
    for (const upg of state.upgrades) {
      const unlocked = state.workshop.unlockedFacilityIds.includes(upg.id);
      const isSelected = upg.id === state.selectedUpgradeId;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = isSelected ? 'nav-item is-active' : 'nav-item';
      btn.innerHTML = `<span>${upg.name}</span><small>${unlocked ? '해금 완료 ✓' : `${upg.costGold} G`}</small>`;
      btn.addEventListener('click', () => callbacks.onSelectUpgrade(upg.id));
      stack.append(btn);
    }
    container.append(stack);

    const footer = document.createElement('div');
    footer.className = 'panel-footer-actions';
    const homeBtn = document.createElement('button');
    homeBtn.type = 'button';
    homeBtn.className = 'btn btn-secondary';
    homeBtn.textContent = '공방으로 돌아가기';
    homeBtn.addEventListener('click', () => callbacks.onNavigate('workshop'));
    footer.append(homeBtn);
    container.append(footer);
    return;
  }

  if (state.screen === 'dioramaView') {
    container.append(
      makePanelHeader('디오라마 감상 (UI17)', callbacks.onCloseMobileDrawer)
    );
    const box = document.createElement('div');
    box.className = 'info-box';
    box.innerHTML = `<h3>마을 감상 모드</h3>
      <p>배치된 작품: <strong>${state.exhibitionStats.totalPlacements}개</strong> (건물 ${state.exhibitionStats.buildingCount} · 소품·길 ${state.exhibitionStats.propCount})</p>
      <p style="margin-top:4px;">드래그로 회전하고 휠/핀치로 확대해 자유롭게 감상하세요.</p>`;
    container.append(box);

    const presetBox = document.createElement('div');
    presetBox.className = 'info-box';
    presetBox.innerHTML = '<h3>기본 감상 구도</h3>';
    const presetRow = document.createElement('div');
    presetRow.className = 'option-row';
    for (const preset of DIORAMA_VIEW_PRESETS) {
      const pBtn = document.createElement('button');
      pBtn.type = 'button';
      pBtn.className = 'btn btn-secondary';
      pBtn.textContent = preset.label;
      pBtn.addEventListener('click', () =>
        callbacks.onApplyViewPreset(preset.camera)
      );
      presetRow.append(pBtn);
    }
    presetBox.append(presetRow);
    container.append(presetBox);

    const saveBox = document.createElement('div');
    saveBox.className = 'info-box';
    saveBox.innerHTML = '<h3>내 감상 장면 저장 (최대 6개)</h3>';
    const saveRow = document.createElement('div');
    saveRow.className = 'option-row';
    saveRow.style.marginTop = '6px';

    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.maxLength = 20;
    nameInput.placeholder = `감상 구도 ${state.savedScenes.length + 1}`;
    nameInput.style.flex = '1';
    nameInput.style.minWidth = '110px';
    nameInput.style.padding = '6px 8px';
    nameInput.style.borderRadius = '8px';
    nameInput.style.border = '1px solid #d2c6b4';
    nameInput.setAttribute('aria-label', '감상 장면 이름');

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'btn btn-primary';
    saveBtn.textContent = '현재 시점 저장';
    saveBtn.addEventListener('click', () =>
      callbacks.onSaveSceneSnapshot(nameInput.value)
    );
    saveRow.append(nameInput, saveBtn);
    saveBox.append(saveRow);

    if (state.savedScenes.length > 0) {
      const sceneList = document.createElement('div');
      sceneList.className = 'card-stack';
      sceneList.style.marginTop = '8px';
      for (const sc of state.savedScenes) {
        const row = document.createElement('div');
        row.className = 'req-row';
        row.style.gap = '6px';

        const goBtn = document.createElement('button');
        goBtn.type = 'button';
        goBtn.className = 'btn btn-secondary';
        goBtn.style.flex = '1';
        goBtn.style.justifyContent = 'flex-start';
        goBtn.textContent = sc.name;
        goBtn.addEventListener('click', () =>
          callbacks.onApplyViewPreset(sc.camera)
        );

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-secondary';
        delBtn.textContent = '삭제';
        delBtn.addEventListener('click', () =>
          callbacks.onDeleteSceneSnapshot(sc.id)
        );

        row.append(goBtn, delBtn);
        sceneList.append(row);
      }
      saveBox.append(sceneList);
    }
    container.append(saveBox);

    const footer = document.createElement('div');
    footer.className = 'panel-footer-actions';
    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn btn-primary';
    editBtn.textContent = '편집 모드로 복귀';
    editBtn.addEventListener('click', () => callbacks.onNavigate('diorama'));
    footer.append(editBtn);
    container.append(footer);
    return;
  }

  // UI16 디오라마 편집 좌측: 보관 중 작품 선택 + 소품/지형 간편 제작
  container.append(
    makePanelHeader('보관 작품 및 소품', callbacks.onCloseMobileDrawer)
  );

  const storageItems = Object.values(state.items).filter(
    (i) => i.location === 'storage'
  );
  const itemBox = document.createElement('div');
  itemBox.className = 'info-box';
  const iTitle = document.createElement('h3');
  iTitle.textContent = `배치 가능한 보관품 (${storageItems.length}개)`;
  itemBox.append(iTitle);

  if (storageItems.length === 0) {
    const emptyP = document.createElement('p');
    emptyP.textContent =
      '배치할 수 있는 보관 작품이 없습니다. 아래에서 소품을 만들거나 공방에서 건물을 제작하세요.';
    itemBox.append(emptyP);
  } else {
    const stack = document.createElement('div');
    stack.className = 'card-stack';
    for (const item of storageItems) {
      const bp = state.blueprintsById[item.blueprintId];
      const prop = state.propsById[item.blueprintId];
      const name = bp?.name ?? prop?.name ?? item.blueprintId;
      const pType = getPlacementTypeForItem(item, state.propsById);
      const typeLabel =
        pType === 'free'
          ? '자유 배치'
          : pType === 'connected'
            ? '그리드 연결'
            : pType === 'boundary'
              ? '그리드 경계'
              : '그리드 (2×2)';
      const isArmed = state.pendingPlacement?.itemId === item.id;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = isArmed ? 'part-tab is-selected' : 'part-tab';
      btn.innerHTML = `<div><strong>${name}</strong><div class="part-tab-meta">${typeLabel}</div></div><span class="status-tag ok">${isArmed ? '선택됨' : '배치'}</span>`;
      btn.addEventListener('click', () => callbacks.onArmPlaceItem(item.id));
      stack.append(btn);
    }
    itemBox.append(stack);
  }
  container.append(itemBox);

  // 소품 · 지형 모듈 간편 제작 (MVP Scope 5절)
  const propBox = document.createElement('div');
  propBox.className = 'info-box';
  const pTitle = document.createElement('h3');
  pTitle.textContent = '소품 · 돌길 간편 제작';
  propBox.append(pTitle);

  const propStack = document.createElement('div');
  propStack.className = 'card-stack';
  for (const prop of state.props) {
    let canCraft = true;
    const reqTexts = prop.requirements.map((req) => {
      const mat = state.materialsById[req.materialId];
      const avail = state.availableInventory[req.materialId] ?? 0;
      if (avail < req.quantity) canCraft = false;
      return `${mat?.name ?? req.materialId} ${req.quantity}(보유 ${avail})`;
    });

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'part-tab';
    btn.disabled = !canCraft;
    btn.innerHTML = `<div><strong>${prop.name}</strong><div class="part-tab-meta">${reqTexts.join(' · ')}</div></div><span class="status-tag ${canCraft ? 'ok' : 'short'}">${canCraft ? '제작' : '부족'}</span>`;
    btn.addEventListener('click', () => callbacks.onCraftSimpleProp(prop.id));
    propStack.append(btn);
  }
  propBox.append(propStack);
  container.append(propBox);

  const footer = document.createElement('div');
  footer.className = 'panel-footer-actions';
  const homeBtn = document.createElement('button');
  homeBtn.type = 'button';
  homeBtn.className = 'btn btn-secondary';
  homeBtn.textContent = '공방으로 돌아가기';
  homeBtn.addEventListener('click', () => callbacks.onNavigate('workshop'));
  footer.append(homeBtn);
  container.append(footer);
}

export function renderDioramaOrUpgradeRightPanel(
  container: HTMLElement,
  state: DioramaAndUpgradeState,
  callbacks: DioramaAndUpgradeCallbacks
): void {
  container.innerHTML = '';

  if (state.notice) {
    const warn = document.createElement('div');
    warn.className = 'warning-banner';
    warn.setAttribute('role', 'status');
    warn.textContent = state.notice;
    container.append(warn);
  }

  if (state.screen === 'workshopUpgrade') {
    const upg =
      state.upgrades.find((u) => u.id === state.selectedUpgradeId) ??
      state.upgrades[0]!;
    const unlocked = state.workshop.unlockedFacilityIds.includes(upg.id);
    const prereqOk =
      !upg.prerequisiteFacilityId ||
      state.workshop.unlockedFacilityIds.includes(upg.prerequisiteFacilityId);
    container.append(
      makePanelHeader(upg.name, callbacks.onCloseMobileDrawer)
    );

    const detail = document.createElement('div');
    detail.className = 'info-box';
    detail.innerHTML = `<h3>확장 효과</h3>
      <p>${upg.description}</p>
      <p style="margin-top:6px;">${upg.benefitSummary}</p>`;
    container.append(detail);

    const reqBox = document.createElement('div');
    reqBox.className = 'info-box';
    const goldOk = state.gold >= upg.costGold;
    const repOk = state.reputation >= upg.requiredReputation;
    const prereqRow = upg.prerequisiteFacilityId
      ? `<div class="req-row ${prereqOk ? '' : 'is-short'}"><span>선행 공방 확장</span><span class="status-tag ${prereqOk ? 'ok' : 'short'}">${prereqOk ? '충족' : '이전 단계 필요'}</span></div>`
      : '';
    reqBox.innerHTML = `<h3>해금 조건</h3>
      <div class="req-list">
        ${prereqRow}
        <div class="req-row ${goldOk ? '' : 'is-short'}"><span>필요 자금</span><span class="status-tag ${goldOk ? 'ok' : 'short'}">${state.gold} / ${upg.costGold} G</span></div>
        <div class="req-row ${repOk ? '' : 'is-short'}"><span>누적 평판 (비소비)</span><span class="status-tag ${repOk ? 'ok' : 'short'}">${state.reputation} / ${upg.requiredReputation}</span></div>
      </div>`;
    container.append(reqBox);

    const footer = document.createElement('div');
    footer.className = 'panel-footer-actions';
    const upgradeBtn = document.createElement('button');
    upgradeBtn.type = 'button';
    upgradeBtn.className = 'btn btn-primary';
    upgradeBtn.disabled = unlocked || !prereqOk || !goldOk || !repOk;
    upgradeBtn.textContent = unlocked
      ? '확장 완료됨'
      : !prereqOk
        ? '이전 단계 공방 확장 필요'
        : !repOk
          ? `평판 ${upg.requiredReputation} 달성 필요`
          : !goldOk
            ? `자금 ${upg.costGold} G 필요`
            : `공방 확장하기 (${upg.costGold} G)`;
    upgradeBtn.addEventListener('click', () =>
      callbacks.onUpgradeWorkshop(upg.id)
    );
    footer.append(upgradeBtn);
    container.append(footer);
    return;
  }

  if (state.screen === 'dioramaView') {
    container.append(
      makePanelHeader('마을 전시회 (UI18)', callbacks.onCloseMobileDrawer)
    );
    const stats = state.exhibitionStats;
    const summary = document.createElement('div');
    summary.className = 'info-box';
    summary.innerHTML = `<h3>현재 마을 구성 현황</h3>
      <p>그리드 없이 마을을 감상하면서 달성한 전시 마일스톤 보상을 직접 수령할 수 있습니다.</p>
      <p style="margin-top:6px;">건물 <strong>${stats.buildingCount}채</strong> · 소품/길 <strong>${stats.propCount}개</strong> · 고유 도안 <strong>${stats.uniqueBlueprintCount}종</strong></p>`;
    container.append(summary);

    const stack = document.createElement('div');
    stack.className = 'card-stack';
    for (const tier of state.exhibitionTiers) {
      const claimed = state.claimedExhibitionIds.includes(tier.id);
      const eligible = isExhibitionEligible(tier, stats);

      const card = document.createElement('div');
      card.className = 'info-box';
      card.innerHTML = `<h3>${tier.name} ${claimed ? '✓' : ''}</h3>
        <p>${tier.description}</p>
        <div class="req-list" style="margin-top:6px;">
          <div class="req-row ${stats.buildingCount >= tier.minBuildings ? '' : 'is-short'}"><span>건물</span><span class="status-tag ${stats.buildingCount >= tier.minBuildings ? 'ok' : 'short'}">${stats.buildingCount} / ${tier.minBuildings}</span></div>
          <div class="req-row ${stats.propCount >= tier.minProps ? '' : 'is-short'}"><span>소품 · 길</span><span class="status-tag ${stats.propCount >= tier.minProps ? 'ok' : 'short'}">${stats.propCount} / ${tier.minProps}</span></div>
          <div class="req-row ${stats.totalPlacements >= tier.minPlacements ? '' : 'is-short'}"><span>총 배치</span><span class="status-tag ${stats.totalPlacements >= tier.minPlacements ? 'ok' : 'short'}">${stats.totalPlacements} / ${tier.minPlacements}</span></div>
        </div>
        <p style="margin-top:6px;">보상: <strong>+${tier.rewardGold} G · 평판 +${tier.rewardReputation}</strong></p>`;

      const claimBtn = document.createElement('button');
      claimBtn.type = 'button';
      claimBtn.className = claimed || !eligible ? 'btn btn-secondary' : 'btn btn-primary';
      claimBtn.style.marginTop = '8px';
      claimBtn.style.width = '100%';
      claimBtn.disabled = claimed || !eligible;
      claimBtn.textContent = claimed
        ? '전시 보상 수령 완료'
        : eligible
          ? `전시 보상 수령 (+${tier.rewardGold} G)`
          : '전시 배치 조건 미충족';
      claimBtn.addEventListener('click', () =>
        callbacks.onClaimExhibitionReward(tier.id)
      );

      card.append(claimBtn);
      stack.append(card);
    }
    container.append(stack);
    return;
  }

  // UI16 우측: 배치 중/선택 중 오브젝트 조작 + 추천 가이드 + 감상 모드
  container.append(
    makePanelHeader('디오라마 배치 조작', callbacks.onCloseMobileDrawer)
  );

  if (state.pendingPlacement) {
    const bpName =
      state.blueprintsById[state.pendingPlacement.blueprintId]?.name ??
      state.propsById[state.pendingPlacement.blueprintId]?.name ??
      state.pendingPlacement.blueprintId;

    const pendingBox = document.createElement('div');
    pendingBox.className = 'info-box';
    pendingBox.innerHTML = `<h3>배치 중: ${bpName}</h3>
      <p>중앙 디오라마 바닥판을 클릭(탭)해 배치하세요. (녹색: 가능 / 붉은색: 불가)</p>
      <p style="margin-top:4px;">현재 회전: <strong>${state.pendingPlacement.rotationDeg}°</strong></p>`;
    container.append(pendingBox);

    const row = document.createElement('div');
    row.className = 'option-row';
    const rotBtn = document.createElement('button');
    rotBtn.type = 'button';
    rotBtn.className = 'btn btn-secondary';
    rotBtn.textContent =
      state.pendingPlacement.placementType === 'free'
        ? '45° 회전'
        : '90° 회전';
    rotBtn.addEventListener('click', callbacks.onRotatePendingPlace);

    const cancelPlaceBtn = document.createElement('button');
    cancelPlaceBtn.type = 'button';
    cancelPlaceBtn.className = 'btn btn-secondary';
    cancelPlaceBtn.textContent = '선택 취소';
    cancelPlaceBtn.addEventListener('click', callbacks.onCancelPendingPlace);

    row.append(rotBtn, cancelPlaceBtn);
    container.append(row);
  } else if (
    state.selectedPlacementId &&
    state.placements[state.selectedPlacementId]
  ) {
    const sel = state.placements[state.selectedPlacementId]!;
    const name =
      state.blueprintsById[sel.blueprintId]?.name ??
      state.propsById[sel.blueprintId]?.name ??
      sel.blueprintId;

    const selBox = document.createElement('div');
    selBox.className = 'info-box';
    selBox.innerHTML = `<h3>선택됨: ${name}</h3>
      <p>배치된 물체를 보드 위에서 드래그해 이동할 수 있습니다. (현재 회전 ${sel.rotationDeg}°)</p>`;
    container.append(selBox);

    const row = document.createElement('div');
    row.className = 'option-row';
    const rotBtn = document.createElement('button');
    rotBtn.type = 'button';
    rotBtn.className = 'btn btn-secondary';
    rotBtn.textContent =
      sel.placementType === 'free' ? '45° 회전' : '90° 회전';
    rotBtn.addEventListener('click', callbacks.onRotateSelectedPlacement);

    const retrieveBtn = document.createElement('button');
    retrieveBtn.type = 'button';
    retrieveBtn.className = 'btn btn-secondary';
    retrieveBtn.textContent = '보관함으로 회수';
    retrieveBtn.addEventListener('click', () =>
      callbacks.onRetrievePlacement(sel.id)
    );

    row.append(rotBtn, retrieveBtn);
    container.append(row);
  } else {
    const guide = document.createElement('div');
    guide.className = 'info-box';
    guide.innerHTML = `<h3>배치 규칙</h3>
      <p><strong>건물:</strong> 그리드(2×2) 스냅 · 90° 회전<br>
      <strong>돌길·울타리:</strong> 1칸 그리드 자동 연결<br>
      <strong>나무·화분·벤치:</strong> 빈 영역 자유 배치</p>
      <p style="margin-top:6px;">배치된 작품은 회수하기 전까지 중복 판매·납품되지 않습니다.</p>`;
    container.append(guide);
  }

  const guideToggleBtn = document.createElement('button');
  guideToggleBtn.type = 'button';
  guideToggleBtn.className = state.showRecommendedGuide
    ? 'btn btn-primary'
    : 'btn btn-secondary';
  guideToggleBtn.textContent = state.showRecommendedGuide
    ? '추천 배치 가이드 켜짐 (선택)'
    : '추천 배치 가이드 보기 (선택)';
  guideToggleBtn.addEventListener('click', callbacks.onToggleRecommendedGuide);
  container.append(guideToggleBtn);

  const footer = document.createElement('div');
  footer.className = 'panel-footer-actions';
  const viewBtn = document.createElement('button');
  viewBtn.type = 'button';
  viewBtn.className = 'btn btn-primary';
  viewBtn.textContent = '감상 · 마을 전시회 열기';
  viewBtn.addEventListener('click', () => callbacks.onNavigate('dioramaView'));
  footer.append(viewBtn);
  container.append(footer);
}
