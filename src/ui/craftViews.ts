import {
  canUseQuickCraft,
  computeRequirements,
  validateCraftStart
} from '../domain/craftRules.ts';
import type {
  ActiveScreen,
  BlueprintDef,
  CollectionRecord,
  ColorDef,
  CommissionDef,
  CraftMode,
  FinishedItem,
  MaterialDef,
  PartSelection,
  QuantityMap
} from '../domain/types.ts';
import { buildCommissionTrackerCard } from './commissionTrackerCard.ts';

export interface CraftViewState {
  screen: ActiveScreen;
  blueprints: readonly BlueprintDef[];
  blueprintsById: Record<string, BlueprintDef>;
  blueprint: BlueprintDef;
  activeCommission: CommissionDef | null;
  mode: CraftMode;
  selectedPartId: string;
  selections: Record<string, PartSelection>;
  inventory: QuantityMap;
  hasActiveSession: boolean;
  items: Record<string, FinishedItem>;
  collection: Record<string, CollectionRecord>;
  unlockedBlueprintIds: readonly string[];
  masteredBlueprintIds: readonly string[];
  onboardingDismissed: boolean;
  materials: readonly MaterialDef[];
  materialsById: Record<string, MaterialDef>;
  colors: readonly ColorDef[];
  colorsById: Record<string, ColorDef>;
  triangleCount: number;
}

export interface CraftViewCallbacks {
  onNavigate: (screen: ActiveScreen) => void;
  onResumeSession: () => void;
  onSelectBlueprint: (blueprintId: string) => void;
  onSelectMode: (mode: CraftMode) => void;
  onSelectPart: (partId: string) => void;
  onSelectMaterial: (partId: string, materialId: string) => void;
  onSelectColor: (partId: string, colorId: string) => void;
  onRequestStartCraft: () => void;
  onOpenShopForShortage: (materialId: string) => void;
  onDismissOnboarding: () => void;
  onClearActiveCommission: () => void;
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

export function renderLeftPanel(
  container: HTMLElement,
  state: CraftViewState,
  callbacks: CraftViewCallbacks
): void {
  container.innerHTML = '';

  if (state.screen === 'workshop') {
    container.append(
      makePanelHeader('공방 메뉴 (P1)', callbacks.onCloseMobileDrawer)
    );

    const nav = document.createElement('nav');
    nav.className = 'nav-list';
    nav.setAttribute('aria-label', '공방 주요 메뉴');

    const menuItems: Array<{
      label: string;
      active?: boolean;
      onClick: () => void;
    }> = [
      {
        label: '공방 작업대',
        active: true,
        onClick: () => callbacks.onNavigate('workshop')
      },
      {
        label: state.hasActiveSession
          ? '진행 중 제작 이어하기'
          : '도안 선택 · 제작',
        onClick: () =>
          state.hasActiveSession
            ? callbacks.onResumeSession()
            : callbacks.onNavigate('blueprint')
      },
      {
        label: '재료 견본집',
        onClick: () => callbacks.onNavigate('materials')
      },
      {
        label: '재료 상점',
        onClick: () => callbacks.onNavigate('shop')
      },
      {
        label: '재료 가공 · 조색',
        onClick: () => callbacks.onNavigate('processing')
      },
      {
        label: '의뢰 및 납품',
        onClick: () => callbacks.onNavigate('commissions')
      },
      {
        label: '자유 판매',
        onClick: () => callbacks.onNavigate('sell')
      },
      {
        label: '컬렉션 · 보관함',
        onClick: () => callbacks.onNavigate('collection')
      },
      {
        label: '작은 디오라마',
        onClick: () => callbacks.onNavigate('diorama')
      },
      {
        label: '시설 확장',
        onClick: () => callbacks.onNavigate('workshopUpgrade')
      }
    ];

    for (const item of menuItems) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = item.active ? 'nav-item is-active' : 'nav-item';
      btn.textContent = item.label;
      btn.addEventListener('click', item.onClick);
      nav.append(btn);
    }
    container.append(nav);
    return;
  }

  if (state.screen === 'blueprint') {
    container.append(
      makePanelHeader('도안 목록', callbacks.onCloseMobileDrawer)
    );

    const stack = document.createElement('div');
    stack.className = 'card-stack';

    for (const bp of state.blueprints) {
      const unlocked = state.unlockedBlueprintIds.includes(bp.id);
      const mastered = canUseQuickCraft(bp.id, state.masteredBlueprintIds);
      const isSelected = bp.id === state.blueprint.id;

      const bpCard = document.createElement('button');
      bpCard.type = 'button';
      bpCard.className = isSelected ? 'nav-item is-active' : 'nav-item';
      const statusLabel = !unlocked
        ? `잠김 (평판 ${bp.requiredReputation})`
        : mastered
          ? '숙달됨'
          : '제작 가능';
      bpCard.innerHTML = `<span>${bp.name}</span><small>${statusLabel}</small>`;
      bpCard.addEventListener('click', () => callbacks.onSelectBlueprint(bp.id));
      stack.append(bpCard);
    }

    const tip = document.createElement('div');
    tip.className = 'info-box';
    tip.innerHTML =
      '<h3>도안 해금 규칙</h3><p>의뢰를 완수해 평판을 쌓으면 빵집(15), 꽃집(30)이 차례로 해금됩니다. 각 도안은 최초 1회 직접 제작 후 간편 제작이 열립니다.</p>';
    stack.append(tip);
    container.append(stack);

    const footer = document.createElement('div');
    footer.className = 'panel-footer-actions';
    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'btn btn-secondary';
    backBtn.textContent = '공방으로 돌아가기';
    backBtn.addEventListener('click', () => callbacks.onNavigate('workshop'));
    footer.append(backBtn);
    container.append(footer);
    return;
  }

  // UI03: 재료 및 색상 선택
  container.append(
    makePanelHeader('부위 및 재료 선택', callbacks.onCloseMobileDrawer)
  );

  const partList = document.createElement('div');
  partList.className = 'card-stack';
  for (const part of state.blueprint.parts) {
    const sel = state.selections[part.id];
    const mat = sel ? state.materialsById[sel.materialId] : undefined;
    const col = sel?.colorId ? state.colorsById[sel.colorId] : undefined;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className =
      part.id === state.selectedPartId ? 'part-tab is-selected' : 'part-tab';

    const left = document.createElement('div');
    const nameEl = document.createElement('strong');
    nameEl.textContent = part.name;
    const metaEl = document.createElement('div');
    metaEl.className = 'part-tab-meta';
    metaEl.textContent = col ? `${mat?.name ?? ''} · ${col.name}` : mat?.name ?? '';
    left.append(nameEl, metaEl);

    const qtyBadge = document.createElement('span');
    qtyBadge.className = 'part-tab-meta';
    qtyBadge.textContent = `×${part.quantity}`;

    btn.append(left, qtyBadge);
    btn.addEventListener('click', () => callbacks.onSelectPart(part.id));
    partList.append(btn);
  }
  container.append(partList);

  const selectedPart =
    state.blueprint.parts.find((p) => p.id === state.selectedPartId) ??
    state.blueprint.parts[0];

  if (selectedPart) {
    const matSection = document.createElement('div');
    matSection.className = 'info-box';
    const heading = document.createElement('h3');
    heading.textContent = `${selectedPart.name} 호환 재료`;
    matSection.append(heading);

    const swatchGrid = document.createElement('div');
    swatchGrid.className = 'swatch-grid';

    const currentMatId = state.selections[selectedPart.id]?.materialId;
    for (const matId of selectedPart.compatibleMaterialIds) {
      const mat = state.materialsById[matId];
      if (!mat) continue;
      const available = state.inventory[mat.id] ?? 0;

      const card = document.createElement('button');
      card.type = 'button';
      card.className =
        mat.id === currentMatId ? 'material-card is-selected' : 'material-card';

      const chip = document.createElement('span');
      chip.className = `swatch-chip preset-${mat.materialPresetId}`;
      chip.style.backgroundColor = mat.swatchHex;

      const info = document.createElement('div');
      info.innerHTML = `<strong>${mat.name}</strong><div class="part-tab-meta">보유 ${available}개</div>`;

      card.append(chip, info);
      card.addEventListener('click', () =>
        callbacks.onSelectMaterial(selectedPart.id, mat.id)
      );
      swatchGrid.append(card);
    }
    matSection.append(swatchGrid);
    container.append(matSection);
  }
}

export function renderRightPanel(
  container: HTMLElement,
  state: CraftViewState,
  callbacks: CraftViewCallbacks
): void {
  container.innerHTML = '';

  const requirements = computeRequirements(
    state.blueprint,
    state.selections,
    state.materialsById,
    state.colorsById,
    state.inventory
  );

  if (state.screen === 'workshop') {
    container.append(
      makePanelHeader('작업실 현황', callbacks.onCloseMobileDrawer)
    );

    if (!state.onboardingDismissed) {
      const guideCard = document.createElement('div');
      guideCard.className = 'info-box';
      guideCard.style.background = '#eaf0e5';
      guideCard.style.borderColor = '#879a7d';
      const gTitle = document.createElement('h3');
      gTitle.textContent = '첫 플레이 안내';
      const gText = document.createElement('p');
      gText.textContent =
        '1) 아래 「도안 선택 및 제작하기」로 첫 주택을 직접 제작해 보세요. 2) 완성품을 보관해 「작은 디오라마」에 놓거나 「의뢰/판매」로 자금과 평판을 쌓으면 빵집·꽃집·공방 확장이 열립니다.';
      const gClose = document.createElement('button');
      gClose.type = 'button';
      gClose.className = 'btn btn-secondary';
      gClose.style.minHeight = '34px';
      gClose.style.marginTop = '8px';
      gClose.textContent = '안내 닫기';
      gClose.addEventListener('click', callbacks.onDismissOnboarding);
      guideCard.append(gTitle, gText, gClose);
      container.append(guideCard);
    }

    if (state.activeCommission) {
      container.append(
        buildCommissionTrackerCard({
          commission: state.activeCommission,
          blueprintId: state.blueprint.id,
          selections: state.selections,
          blueprintsById: state.blueprintsById,
          materialsById: state.materialsById,
          colorsById: state.colorsById,
          onClear: callbacks.onClearActiveCommission,
          onJumpToBlueprint: (bpId) => {
            callbacks.onSelectBlueprint(bpId);
            callbacks.onNavigate('materialSelect');
          }
        })
      );
    } else {
      const noComBox = document.createElement('div');
      noComBox.className = 'info-box';
      noComBox.innerHTML =
        '<h3>진행 중인 의뢰</h3><p>수주한 의뢰가 없습니다. 의뢰를 수주하고 제작하거나 자유롭게 작품을 만들어 보세요.</p>';
      const goComBtn = document.createElement('button');
      goComBtn.type = 'button';
      goComBtn.className = 'btn btn-secondary';
      goComBtn.style.minHeight = '34px';
      goComBtn.style.marginTop = '8px';
      goComBtn.textContent = '의뢰 목록 보기';
      goComBtn.addEventListener('click', () =>
        callbacks.onNavigate('commissions')
      );
      noComBox.append(goComBtn);
      container.append(noComBox);
    }

    const itemCount = Object.keys(state.items).length;
    const colCount = Object.keys(state.collection).length;
    const summary = document.createElement('div');
    summary.className = 'info-box';
    summary.innerHTML = `<h3>보관 및 기록</h3>
      <p>완성 보관 작품: <strong>${itemCount}개</strong> · 도감 발견: <strong>${colCount}건</strong></p>
      <p style="margin-top:4px;">해금된 도안: <strong>${state.unlockedBlueprintIds.length} / ${state.blueprints.length}종</strong></p>`;
    container.append(summary);

    const invBox = document.createElement('div');
    invBox.className = 'info-box';
    const invTitle = document.createElement('h3');
    invTitle.textContent = '보유 주요 재료';
    invBox.append(invTitle);

    const invList = document.createElement('div');
    invList.className = 'req-list';
    for (const mat of state.materials.slice(0, 6)) {
      const row = document.createElement('div');
      row.className = 'req-row';
      row.innerHTML = `<span>${mat.name}</span><strong>${state.inventory[mat.id] ?? 0}개</strong>`;
      invList.append(row);
    }
    invBox.append(invList);
    container.append(invBox);

    const footer = document.createElement('div');
    footer.className = 'panel-footer-actions';
    if (state.hasActiveSession) {
      const resumeBtn = document.createElement('button');
      resumeBtn.type = 'button';
      resumeBtn.className = 'btn btn-primary';
      resumeBtn.textContent = '진행 중 제작 이어하기';
      resumeBtn.addEventListener('click', callbacks.onResumeSession);
      footer.append(resumeBtn);
    } else {
      const startBtn = document.createElement('button');
      startBtn.type = 'button';
      startBtn.className = 'btn btn-primary';
      startBtn.textContent = '도안 선택 및 제작하기';
      startBtn.addEventListener('click', () => callbacks.onNavigate('blueprint'));
      footer.append(startBtn);
    }
    container.append(footer);
    return;
  }

  if (state.screen === 'blueprint') {
    const unlocked = state.unlockedBlueprintIds.includes(state.blueprint.id);
    container.append(
      makePanelHeader(state.blueprint.name, callbacks.onCloseMobileDrawer)
    );

    if (state.activeCommission) {
      container.append(
        buildCommissionTrackerCard({
          commission: state.activeCommission,
          blueprintId: state.blueprint.id,
          selections: state.selections,
          blueprintsById: state.blueprintsById,
          materialsById: state.materialsById,
          colorsById: state.colorsById
        })
      );
    }

    const desc = document.createElement('div');
    desc.className = 'info-box';
    desc.innerHTML = `<h3>도안 설명</h3>
      <p>${state.blueprint.description}</p>
      <p style="margin-top:6px;">예상 자유 판매가: <strong>${state.blueprint.baseSalePrice} G</strong> (마감 장식 시 +20 G)</p>`;
    container.append(desc);

    if (!unlocked) {
      const lockWarn = document.createElement('div');
      lockWarn.className = 'warning-banner';
      lockWarn.textContent = `잠금 상태: ${state.blueprint.unlockCondition ?? `평판 ${state.blueprint.requiredReputation} 필요`}. 의뢰를 완수해 평판을 올려보세요.`;
      container.append(lockWarn);
    }

    const modeBox = document.createElement('div');
    modeBox.className = 'info-box';
    const mTitle = document.createElement('h3');
    mTitle.textContent = '제작 방식 선택';
    modeBox.append(mTitle);

    const quickAllowed =
      unlocked &&
      canUseQuickCraft(state.blueprint.id, state.masteredBlueprintIds);
    const modeGroup = document.createElement('div');
    modeGroup.className = 'mode-group';

    const directBtn = document.createElement('button');
    directBtn.type = 'button';
    directBtn.className =
      state.mode === 'direct' ? 'mode-btn is-selected' : 'mode-btn';
    directBtn.disabled = !unlocked;
    directBtn.innerHTML =
      '<strong>직접 제작</strong><small>재단·조립·채색</small>';
    directBtn.addEventListener('click', () => callbacks.onSelectMode('direct'));

    const quickBtn = document.createElement('button');
    quickBtn.type = 'button';
    quickBtn.className =
      state.mode === 'quick' ? 'mode-btn is-selected' : 'mode-btn';
    quickBtn.disabled = !quickAllowed;
    quickBtn.innerHTML = quickAllowed
      ? '<strong>간편 제작</strong><small>해금됨 · 동일 결과</small>'
      : '<strong>간편 제작 (잠김)</strong><small>최초 직접 완성 후 해금</small>';
    quickBtn.addEventListener('click', () => callbacks.onSelectMode('quick'));

    modeGroup.append(directBtn, quickBtn);
    modeBox.append(modeGroup);
    container.append(modeBox);

    const reqBox = document.createElement('div');
    reqBox.className = 'info-box';
    const reqTitle = document.createElement('h3');
    reqTitle.textContent = '기본 구성 재료 요약';
    reqBox.append(reqTitle);
    const reqList = document.createElement('div');
    reqList.className = 'req-list';
    for (const r of requirements) {
      const row = document.createElement('div');
      row.className = r.shortage > 0 ? 'req-row is-short' : 'req-row';
      row.innerHTML = `<span>${r.materialName}</span><span class="status-tag ${r.shortage > 0 ? 'short' : 'ok'}">필요 ${r.required} / 보유 ${r.available}</span>`;
      reqList.append(row);
    }
    reqBox.append(reqList);
    container.append(reqBox);

    const footer = document.createElement('div');
    footer.className = 'panel-footer-actions';
    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'btn btn-primary';
    nextBtn.disabled = !unlocked;
    nextBtn.textContent = unlocked
      ? '재료 · 색상 선택으로'
      : `잠긴 도안 (평판 ${state.blueprint.requiredReputation} 필요)`;
    nextBtn.addEventListener('click', () =>
      callbacks.onNavigate('materialSelect')
    );
    footer.append(nextBtn);
    container.append(footer);
    return;
  }

  // UI03: 색상 선택 + 합산 수량 + 부족 시 상점 바로가기
  container.append(
    makePanelHeader('색상 및 수량 확인', callbacks.onCloseMobileDrawer)
  );

  if (state.activeCommission) {
    container.append(
      buildCommissionTrackerCard({
        commission: state.activeCommission,
        blueprintId: state.blueprint.id,
        selections: state.selections,
        blueprintsById: state.blueprintsById,
        materialsById: state.materialsById,
        colorsById: state.colorsById
      })
    );
  }

  const selectedPart =
    state.blueprint.parts.find((p) => p.id === state.selectedPartId) ??
    state.blueprint.parts[0];

  if (selectedPart) {
    const colorBox = document.createElement('div');
    colorBox.className = 'info-box';
    const cTitle = document.createElement('h3');
    cTitle.textContent = `${selectedPart.name} 물감 색상`;
    colorBox.append(cTitle);

    if (!selectedPart.paintable) {
      const noPaint = document.createElement('p');
      noPaint.textContent =
        '이 부위는 원목 재질 그대로 사용하여 별도 채색하지 않습니다.';
      colorBox.append(noPaint);
    } else {
      const colorGrid = document.createElement('div');
      colorGrid.className = 'color-grid';
      const currentColorId = state.selections[selectedPart.id]?.colorId;

      for (const col of state.colors) {
        const paintQty = state.inventory[col.materialId] ?? 0;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className =
          col.id === currentColorId
            ? 'color-chip-btn is-selected'
            : 'color-chip-btn';

        const dot = document.createElement('span');
        dot.className = 'color-dot';
        dot.style.backgroundColor = col.hex;

        const label = document.createElement('span');
        label.innerHTML = `${col.name}<br><small>보유 ${paintQty}</small>`;

        btn.append(dot, label);
        btn.addEventListener('click', () =>
          callbacks.onSelectColor(selectedPart.id, col.id)
        );
        colorGrid.append(btn);
      }
      colorBox.append(colorGrid);
    }
    container.append(colorBox);
  }

  const validation = validateCraftStart({
    blueprint: state.blueprint,
    mode: state.mode,
    selections: state.selections,
    inventory: state.inventory,
    unlockedBlueprintIds: state.unlockedBlueprintIds,
    masteredBlueprintIds: state.masteredBlueprintIds,
    materialsById: state.materialsById,
    colorsById: state.colorsById
  });

  const reqBox = document.createElement('div');
  reqBox.className = 'info-box';
  const rTitle = document.createElement('h3');
  rTitle.textContent = '필요 / 보유 수량 (합산)';
  reqBox.append(rTitle);

  const reqList = document.createElement('div');
  reqList.className = 'req-list';
  for (const r of validation.requirements) {
    const row = document.createElement('div');
    row.className = r.shortage > 0 ? 'req-row is-short' : 'req-row';
    const statusText =
      r.shortage > 0
        ? `부족 (${r.available}/${r.required})`
        : `충분 (${r.available}/${r.required})`;
    row.innerHTML = `<span>${r.materialName}</span><span class="status-tag ${r.shortage > 0 ? 'short' : 'ok'}">${statusText}</span>`;
    reqList.append(row);
  }
  reqBox.append(reqList);
  container.append(reqBox);

  const firstShortage = validation.requirements.find((r) => r.shortage > 0);
  if (!validation.ok) {
    const warn = document.createElement('div');
    warn.className = 'warning-banner';
    warn.setAttribute('role', 'status');
    warn.textContent =
      validation.issues[0]?.message ?? '제작을 시작할 수 없습니다.';
    container.append(warn);
  }

  const footer = document.createElement('div');
  footer.className = 'panel-footer-actions';

  if (firstShortage) {
    const buyMissingBtn = document.createElement('button');
    buyMissingBtn.type = 'button';
    buyMissingBtn.className = 'btn btn-secondary';
    buyMissingBtn.textContent = `부족 재료(${firstShortage.materialName}) 상점에서 구매`;
    buyMissingBtn.addEventListener('click', () =>
      callbacks.onOpenShopForShortage(firstShortage.materialId)
    );
    footer.append(buyMissingBtn);
  }

  const startBtn = document.createElement('button');
  startBtn.type = 'button';
  startBtn.className = 'btn btn-primary';
  startBtn.disabled = !validation.ok || state.hasActiveSession;
  startBtn.textContent = state.hasActiveSession
    ? '진행 중 세션 존재 (이어하기 이용)'
    : validation.ok
      ? `${state.mode === 'direct' ? '직접 제작' : '간편 제작'} 시작`
      : '재료 부족으로 시작 불가';
  startBtn.addEventListener('click', callbacks.onRequestStartCraft);

  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.className = 'btn btn-secondary';
  backBtn.textContent = '도안 선택으로';
  backBtn.addEventListener('click', () => callbacks.onNavigate('blueprint'));

  footer.append(startBtn, backBtn);
  container.append(footer);
}
