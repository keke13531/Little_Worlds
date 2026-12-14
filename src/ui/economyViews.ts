import { checkCommissionMatch } from '../domain/economyTransactions.ts';
import type {
  ActiveScreen,
  BlueprintDef,
  CollectionRecord,
  ColorDef,
  CommissionDef,
  CommissionState,
  FinishOptionDef,
  FinishedItem,
  MaterialCategory,
  MaterialDef,
  PropBlueprintDef,
  QuantityMap
} from '../domain/types.ts';

export interface EconomyViewState {
  screen: 'materials' | 'shop' | 'commissions' | 'sell' | 'collection';
  gold: number;
  reputation: number;
  inventory: QuantityMap;
  availableInventory: QuantityMap;
  materials: readonly MaterialDef[];
  materialsById: Record<string, MaterialDef>;
  blueprints: readonly BlueprintDef[];
  blueprintsById: Record<string, BlueprintDef>;
  propsById: Record<string, PropBlueprintDef>;
  colorsById: Record<string, ColorDef>;
  finishesById: Record<string, FinishOptionDef>;
  commissions: readonly CommissionDef[];
  commissionStates: Record<string, CommissionState>;
  activeCommissionId: string | null;
  items: Record<string, FinishedItem>;
  collection: Record<string, CollectionRecord>;
  selectedMaterialId: string;
  materialCategoryFilter: 'all' | MaterialCategory;
  shopQuantity: number;
  returnToMaterialSelect: boolean;
  selectedCommissionId: string;
  selectedItemId: string | null;
  collectionTab: 'storage' | 'records';
  notice: string | null;
}

export interface EconomyViewCallbacks {
  onNavigate: (screen: ActiveScreen) => void;
  onSelectMaterialFilter: (filter: 'all' | MaterialCategory) => void;
  onSelectMaterialItem: (materialId: string) => void;
  onChangeShopQuantity: (delta: number) => void;
  onBuyMaterial: (materialId: string, quantity: number) => void;
  onSelectCommission: (commissionId: string) => void;
  onAcceptCommission: (commissionId: string) => void;
  onClearActiveCommission: () => void;
  onDeliverCommission: (commissionId: string, itemId: string) => void;
  onJumpToBlueprint: (blueprintId: string) => void;
  onSelectItem: (itemId: string) => void;
  onSellItem: (itemId: string) => void;
  onSwitchCollectionTab: (tab: 'storage' | 'records') => void;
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

function getCategoryLabel(cat: 'all' | MaterialCategory): string {
  switch (cat) {
    case 'all':
      return '전체';
    case 'paper':
      return '종이';
    case 'wood':
      return '목재';
    case 'clay':
      return '점토';
    case 'foliage':
      return '조경';
    case 'fabric':
      return '직물';
    case 'paint':
      return '물감';
  }
}

export function renderEconomyLeftPanel(
  container: HTMLElement,
  state: EconomyViewState,
  callbacks: EconomyViewCallbacks
): void {
  container.innerHTML = '';

  if (state.screen === 'materials' || state.screen === 'shop') {
    const title =
      state.screen === 'shop' ? '재료 상점 (UI10)' : '재료 견본집 (UI09)';
    container.append(makePanelHeader(title, callbacks.onCloseMobileDrawer));

    const filters = document.createElement('div');
    filters.className = 'option-row';
    const cats: Array<'all' | MaterialCategory> = [
      'all',
      'paper',
      'wood',
      'clay',
      'foliage',
      'fabric',
      'paint'
    ];
    for (const c of cats) {
      const fBtn = document.createElement('button');
      fBtn.type = 'button';
      fBtn.className =
        state.materialCategoryFilter === c
          ? 'btn btn-primary'
          : 'btn btn-secondary';
      fBtn.style.minHeight = '34px';
      fBtn.style.padding = '4px 9px';
      fBtn.style.fontSize = '0.78rem';
      fBtn.textContent = getCategoryLabel(c);
      fBtn.addEventListener('click', () => callbacks.onSelectMaterialFilter(c));
      filters.append(fBtn);
    }
    container.append(filters);

    const list = document.createElement('div');
    list.className = 'swatch-grid';
    const visibleMats = state.materials.filter(
      (m) =>
        (state.screen !== 'shop' || m.buyPrice > 0) &&
        (state.materialCategoryFilter === 'all' ||
          m.category === state.materialCategoryFilter)
    );

    for (const mat of visibleMats) {
      const owned = state.inventory[mat.id] ?? 0;
      const card = document.createElement('button');
      card.type = 'button';
      card.className =
        mat.id === state.selectedMaterialId
          ? 'material-card is-selected'
          : 'material-card';

      const chip = document.createElement('span');
      chip.className = `swatch-chip preset-${mat.materialPresetId}`;
      chip.style.backgroundColor = mat.swatchHex;

      const meta =
        state.screen === 'shop'
          ? `${mat.buyPrice} G · 보유 ${owned}개`
          : `보유 ${owned}개 · ${getCategoryLabel(mat.category)}`;
      const info = document.createElement('div');
      info.innerHTML = `<strong>${mat.name}</strong><div class="part-tab-meta">${meta}</div>`;

      card.append(chip, info);
      card.addEventListener('click', () => callbacks.onSelectMaterialItem(mat.id));
      list.append(card);
    }
    container.append(list);

    const footer = document.createElement('div');
    footer.className = 'panel-footer-actions';
    if (state.screen === 'shop' && state.returnToMaterialSelect) {
      const retBtn = document.createElement('button');
      retBtn.type = 'button';
      retBtn.className = 'btn btn-primary';
      retBtn.textContent = '재료 · 색상 선택으로 복귀';
      retBtn.addEventListener('click', () => callbacks.onNavigate('materialSelect'));
      footer.append(retBtn);
    }
    const homeBtn = document.createElement('button');
    homeBtn.type = 'button';
    homeBtn.className = 'btn btn-secondary';
    homeBtn.textContent = '공방으로 돌아가기';
    homeBtn.addEventListener('click', () => callbacks.onNavigate('workshop'));
    footer.append(homeBtn);
    container.append(footer);
    return;
  }

  if (state.screen === 'commissions') {
    container.append(
      makePanelHeader('의뢰 목록 (UI12)', callbacks.onCloseMobileDrawer)
    );
    const stack = document.createElement('div');
    stack.className = 'card-stack';

    const storageItems = Object.values(state.items).filter(
      (i) => i.location === 'storage'
    );

    for (const com of state.commissions) {
      const cState = state.commissionStates[com.id];
      const completed = cState?.status === 'completed';
      const isActive = state.activeCommissionId === com.id;
      const locked = state.reputation < com.requiredReputation;
      const matchingCount = storageItems.filter(
        (item) =>
          checkCommissionMatch(
            item,
            com,
            state.blueprintsById,
            state.materialsById,
            state.colorsById
          ).matches
      ).length;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        com.id === state.selectedCommissionId
          ? 'part-tab is-selected'
          : 'part-tab';

      const left = document.createElement('div');
      const sub = completed
        ? '납품 완료 ✓'
        : locked
          ? `평판 ${com.requiredReputation} 필요`
          : isActive
            ? '진행 목표 설정됨'
            : matchingCount > 0
              ? `납품 가능 작품 ${matchingCount}개`
              : `${com.rewardGold} G · 평판 +${com.rewardReputation}`;
      left.innerHTML = `<strong>${com.title}</strong><div class="part-tab-meta">${com.clientName} · ${sub}</div>`;

      const tag = document.createElement('span');
      tag.className = `status-tag ${completed || isActive || matchingCount > 0 ? 'ok' : ''}`;
      tag.textContent = completed
        ? '완료'
        : locked
          ? '잠김'
          : isActive
            ? '진행 중'
            : matchingCount > 0
              ? '납품 가능'
              : '수주 가능';

      btn.append(left, tag);
      btn.addEventListener('click', () => callbacks.onSelectCommission(com.id));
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

  if (state.screen === 'sell') {
    container.append(
      makePanelHeader('보관 작품 판매 (UI13)', callbacks.onCloseMobileDrawer)
    );
    const items = Object.values(state.items);
    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'info-box';
      empty.innerHTML =
        '<h3>판매할 작품이 없습니다</h3><p>공방에서 작품을 제작해 보관하면 이곳에서 자유 판매할 수 있습니다.</p>';
      container.append(empty);
    } else {
      const stack = document.createElement('div');
      stack.className = 'card-stack';
      for (const item of items) {
        const bp = state.blueprintsById[item.blueprintId];
        const prop = state.propsById[item.blueprintId];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className =
          item.id === state.selectedItemId
            ? 'part-tab is-selected'
            : 'part-tab';
        btn.innerHTML = `<div><strong>${bp?.name ?? prop?.name ?? item.blueprintId}</strong><div class="part-tab-meta">${item.mode === 'direct' ? '직접' : '간편'} · ${item.location === 'storage' ? '보관 중' : '배치 중'}</div></div><strong>${item.salePrice} G</strong>`;
        btn.addEventListener('click', () => callbacks.onSelectItem(item.id));
        stack.append(btn);
      }
      container.append(stack);
    }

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

  // collection (UI14 / UI15)
  container.append(
    makePanelHeader('컬렉션 · 보관함', callbacks.onCloseMobileDrawer)
  );
  const tabs = document.createElement('div');
  tabs.className = 'mode-group';

  const storageTab = document.createElement('button');
  storageTab.type = 'button';
  storageTab.className =
    state.collectionTab === 'storage' ? 'mode-btn is-selected' : 'mode-btn';
  storageTab.innerHTML = `<strong>보관함 (UI15)</strong><small>${Object.keys(state.items).length}개 보유</small>`;
  storageTab.addEventListener('click', () =>
    callbacks.onSwitchCollectionTab('storage')
  );

  const recordsTab = document.createElement('button');
  recordsTab.type = 'button';
  recordsTab.className =
    state.collectionTab === 'records' ? 'mode-btn is-selected' : 'mode-btn';
  recordsTab.innerHTML = `<strong>도감 (UI14)</strong><small>${Object.keys(state.collection).length}건 발견</small>`;
  recordsTab.addEventListener('click', () =>
    callbacks.onSwitchCollectionTab('records')
  );

  tabs.append(storageTab, recordsTab);
  container.append(tabs);

  if (state.collectionTab === 'storage') {
    const items = Object.values(state.items);
    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'info-box';
      empty.innerHTML =
        '<h3>보유 중인 작품이 없습니다</h3><p>완성한 작품을 판매·납품해도 우측 「도감」 기록은 계속 보존됩니다.</p>';
      container.append(empty);
    } else {
      const stack = document.createElement('div');
      stack.className = 'card-stack';
      for (const item of items) {
        const bp = state.blueprintsById[item.blueprintId];
        const prop = state.propsById[item.blueprintId];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className =
          item.id === state.selectedItemId
            ? 'part-tab is-selected'
            : 'part-tab';
        btn.innerHTML = `<div><strong>${bp?.name ?? prop?.name ?? item.blueprintId}</strong><div class="part-tab-meta">${item.location === 'diorama' ? '배치 중' : item.mode === 'direct' ? '직접 제작' : '간편 제작'}</div></div><span>${item.salePrice} G</span>`;
        btn.addEventListener('click', () => callbacks.onSelectItem(item.id));
        stack.append(btn);
      }
      container.append(stack);
    }
  } else {
    const recs = Object.values(state.collection);
    const bpList = document.createElement('div');
    bpList.className = 'info-box';
    const h = document.createElement('h3');
    h.textContent = '발견한 도안 및 재료';
    bpList.append(h);

    if (recs.length === 0) {
      const p = document.createElement('p');
      p.textContent = '아직 등록된 발견 기록이 없습니다. 첫 작품을 제작하거나 재료를 구매해 보세요.';
      bpList.append(p);
    } else {
      const rList = document.createElement('div');
      rList.className = 'req-list';
      for (const rec of recs) {
        const row = document.createElement('div');
        row.className = 'req-row';
        const label =
          rec.kind === 'blueprint'
            ? `도안 · ${state.blueprintsById[rec.definitionId]?.name ?? state.propsById[rec.definitionId]?.name ?? rec.definitionId}`
            : `재료 · ${state.materialsById[rec.definitionId]?.name ?? rec.definitionId}`;
        row.innerHTML = `<span>${label}</span><span class="status-tag ok">발견됨</span>`;
        rList.append(row);
      }
      bpList.append(rList);
    }
    container.append(bpList);
  }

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

export function renderEconomyRightPanel(
  container: HTMLElement,
  state: EconomyViewState,
  callbacks: EconomyViewCallbacks
): void {
  container.innerHTML = '';

  if (state.notice) {
    const warn = document.createElement('div');
    warn.className = 'warning-banner';
    warn.setAttribute('role', 'status');
    warn.textContent = state.notice;
    container.append(warn);
  }

  if (state.screen === 'materials') {
    const mat =
      state.materialsById[state.selectedMaterialId] ?? state.materials[0]!;
    container.append(
      makePanelHeader(mat.name, callbacks.onCloseMobileDrawer)
    );

    const owned = state.inventory[mat.id] ?? 0;
    const avail = state.availableInventory[mat.id] ?? 0;
    const reserved = Math.max(0, owned - avail);

    const priceText =
      mat.buyPrice > 0
        ? `<strong>${mat.buyPrice} G</strong>`
        : '<strong>가공 / 조색 전용</strong>';
    const info = document.createElement('div');
    info.className = 'info-box';
    info.innerHTML = `<h3>재료 견본 정보</h3>
      <p>${mat.description}</p>
      <p style="margin-top:6px;">총 보유: <strong>${owned}개</strong> (제작 예약 ${reserved}개 · 가용 ${avail}개)</p>
      <p>획득 방법: ${priceText}</p>`;
    container.append(info);

    const usedIn = state.blueprints.filter((bp) =>
      bp.parts.some(
        (p) =>
          p.compatibleMaterialIds.includes(mat.id) || mat.category === 'paint'
      )
    );
    const useBox = document.createElement('div');
    useBox.className = 'info-box';
    useBox.innerHTML = `<h3>사용 가능한 도안</h3><p>${usedIn.map((b) => b.name).join(', ')}</p>`;
    container.append(useBox);

    const footer = document.createElement('div');
    footer.className = 'panel-footer-actions';
    if (mat.buyPrice > 0) {
      const shopBtn = document.createElement('button');
      shopBtn.type = 'button';
      shopBtn.className = 'btn btn-primary';
      shopBtn.textContent = `${mat.name} 상점에서 구매`;
      shopBtn.addEventListener('click', () => callbacks.onNavigate('shop'));
      footer.append(shopBtn);
    } else {
      const procBtn = document.createElement('button');
      procBtn.type = 'button';
      procBtn.className = 'btn btn-primary';
      procBtn.textContent = '재료 가공 · 조색으로 이동';
      procBtn.addEventListener('click', () => callbacks.onNavigate('processing'));
      footer.append(procBtn);
    }
    container.append(footer);
    return;
  }

  if (state.screen === 'shop') {
    const mat =
      state.materialsById[state.selectedMaterialId] ?? state.materials[0]!;
    container.append(
      makePanelHeader(`${mat.name} 구매`, callbacks.onCloseMobileDrawer)
    );

    const desc = document.createElement('div');
    desc.className = 'info-box';
    desc.innerHTML = `<h3>단가 및 보유량</h3>
      <p>${mat.description}</p>
      <p style="margin-top:6px;">단가: <strong>${mat.buyPrice} G</strong> · 현재 보유: <strong>${state.inventory[mat.id] ?? 0}개</strong></p>`;
    container.append(desc);

    const qtyBox = document.createElement('div');
    qtyBox.className = 'info-box';
    const qTitle = document.createElement('h3');
    qTitle.textContent = `구매 수량: ${state.shopQuantity}개`;
    const row = document.createElement('div');
    row.className = 'option-row';

    for (const delta of [-5, -1, 1, 5]) {
      const qBtn = document.createElement('button');
      qBtn.type = 'button';
      qBtn.className = 'btn btn-secondary';
      qBtn.textContent = delta > 0 ? `+${delta}` : String(delta);
      qBtn.addEventListener('click', () => callbacks.onChangeShopQuantity(delta));
      row.append(qBtn);
    }
    qtyBox.append(qTitle, row);
    container.append(qtyBox);

    const totalCost = mat.buyPrice * state.shopQuantity;
    const canAfford = state.gold >= totalCost;
    const sumBox = document.createElement('div');
    sumBox.className = 'info-box';
    sumBox.innerHTML = `<h3>결제 합계</h3>
      <p>합계: <strong>${totalCost.toLocaleString()} G</strong> (보유 ${state.gold.toLocaleString()} G)</p>`;
    container.append(sumBox);

    if (!canAfford) {
      const warn = document.createElement('div');
      warn.className = 'warning-banner';
      warn.textContent = `자금이 ${totalCost - state.gold} G 부족합니다. 수량을 줄이거나 작품을 판매해 자금을 확보하세요.`;
      container.append(warn);
    }

    const footer = document.createElement('div');
    footer.className = 'panel-footer-actions';
    const buyBtn = document.createElement('button');
    buyBtn.type = 'button';
    buyBtn.className = 'btn btn-primary';
    buyBtn.disabled = !canAfford;
    buyBtn.textContent = canAfford
      ? `${mat.name} ${state.shopQuantity}개 구매 (${totalCost} G)`
      : '자금 부족으로 구매 불가';
    buyBtn.addEventListener('click', () =>
      callbacks.onBuyMaterial(mat.id, state.shopQuantity)
    );
    footer.append(buyBtn);
    container.append(footer);
    return;
  }

  if (state.screen === 'commissions') {
    const com =
      state.commissions.find((c) => c.id === state.selectedCommissionId) ??
      state.commissions[0]!;
    container.append(
      makePanelHeader(com.title, callbacks.onCloseMobileDrawer)
    );

    const cState = state.commissionStates[com.id];
    const completed = cState?.status === 'completed';
    const locked = state.reputation < com.requiredReputation;
    const targetBp = state.blueprintsById[com.blueprintId];

    const detail = document.createElement('div');
    detail.className = 'info-box';
    detail.innerHTML = `<h3>의뢰인: ${com.clientName}</h3>
      <p>${com.description}</p>
      <p style="margin-top:6px;">보상: <strong>${com.rewardGold} G</strong> · 평판 <strong>+${com.rewardReputation}</strong> (기한 없음)</p>`;
    container.append(detail);

    const specBox = document.createElement('div');
    specBox.className = 'info-box';
    const sTitle = document.createElement('h3');
    sTitle.textContent = '요구 사양';
    specBox.append(sTitle);
    const sList = document.createElement('div');
    sList.className = 'req-list';
    const bpRow = document.createElement('div');
    bpRow.className = 'req-row';
    bpRow.innerHTML = `<span>도안</span><strong>${targetBp?.name ?? com.blueprintId}</strong>`;
    sList.append(bpRow);
    for (const req of com.partRequirements) {
      const partName =
        targetBp?.parts.find((p) => p.id === req.partId)?.name ?? req.partId;
      const conds: string[] = [];
      if (req.materialId) {
        conds.push(state.materialsById[req.materialId]?.name ?? req.materialId);
      }
      if (req.colorId) {
        conds.push(state.colorsById[req.colorId]?.name ?? req.colorId);
      }
      const row = document.createElement('div');
      row.className = 'req-row';
      row.innerHTML = `<span>${partName}</span><strong>${conds.join(' · ')}</strong>`;
      sList.append(row);
    }
    specBox.append(sList);
    container.append(specBox);

    if (completed) {
      const doneBox = document.createElement('div');
      doneBox.className = 'info-box';
      doneBox.innerHTML =
        '<h3>납품 완료</h3><p>이미 보상을 지급받은 의뢰입니다. 중복 지급되지 않습니다.</p>';
      container.append(doneBox);
      return;
    }

    if (locked) {
      const lockWarn = document.createElement('div');
      lockWarn.className = 'warning-banner';
      lockWarn.textContent = `평판 ${com.requiredReputation} 이상 달성 시 수주·납품할 수 있습니다.`;
      container.append(lockWarn);
      return;
    }

    const storageItems = Object.values(state.items).filter(
      (i) => i.location === 'storage'
    );
    const deliverBox = document.createElement('div');
    deliverBox.className = 'info-box';
    const dTitle = document.createElement('h3');
    dTitle.textContent = '보유 작품 판정';
    deliverBox.append(dTitle);

    if (storageItems.length === 0) {
      const p = document.createElement('p');
      p.textContent = '보관함에 작품이 없습니다. 아래 버튼으로 제작 화면에 이동해 사양에 맞게 제작해 보세요.';
      deliverBox.append(p);
    } else {
      const list = document.createElement('div');
      list.className = 'card-stack';
      for (const item of storageItems) {
        const match = checkCommissionMatch(
          item,
          com,
          state.blueprintsById,
          state.materialsById,
          state.colorsById
        );
        const bpName = state.blueprintsById[item.blueprintId]?.name ?? '';
        const itemCard = document.createElement('div');
        itemCard.className = match.matches ? 'req-row' : 'req-row is-short';
        itemCard.style.flexDirection = 'column';
        itemCard.style.alignItems = 'stretch';

        const top = document.createElement('div');
        top.style.display = 'flex';
        top.style.justifyContent = 'space-between';
        top.innerHTML = `<strong>${bpName}</strong><span class="status-tag ${match.matches ? 'ok' : 'short'}">${match.matches ? '조건 일치 ✓' : '불일치'}</span>`;
        itemCard.append(top);

        const checksText = match.checks
          .map((c) => `${c.ok ? '✓' : '✗'} ${c.label}`)
          .join(' / ');
        const detailP = document.createElement('small');
        detailP.style.color = '#6f685f';
        detailP.textContent = checksText;
        itemCard.append(detailP);

        if (match.matches) {
          const delivBtn = document.createElement('button');
          delivBtn.type = 'button';
          delivBtn.className = 'btn btn-primary';
          delivBtn.style.marginTop = '6px';
          delivBtn.textContent = `이 작품 납품하기 (+${com.rewardGold} G)`;
          delivBtn.addEventListener('click', () =>
            callbacks.onDeliverCommission(com.id, item.id)
          );
          itemCard.append(delivBtn);
        }
        list.append(itemCard);
      }
      deliverBox.append(list);
    }
    container.append(deliverBox);

    const footer = document.createElement('div');
    footer.className = 'panel-footer-actions';
    const isActive = state.activeCommissionId === com.id;
    const acceptBtn = document.createElement('button');
    acceptBtn.type = 'button';
    acceptBtn.className = 'btn btn-primary';
    acceptBtn.textContent = isActive
      ? `${targetBp?.name ?? ''} 제작하러 가기 (진행 중)`
      : '이 의뢰 수주하고 제작하기';
    acceptBtn.addEventListener('click', () => {
      if (!isActive) {
        callbacks.onAcceptCommission(com.id);
      } else {
        callbacks.onJumpToBlueprint(com.blueprintId);
      }
    });
    footer.append(acceptBtn);

    if (isActive) {
      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'btn btn-secondary';
      clearBtn.textContent = '진행 목표 해제';
      clearBtn.addEventListener('click', callbacks.onClearActiveCommission);
      footer.append(clearBtn);
    }
    container.append(footer);
    return;
  }

  if (state.screen === 'sell') {
    const item = state.selectedItemId ? state.items[state.selectedItemId] : null;
    container.append(
      makePanelHeader('선택 작품 판매', callbacks.onCloseMobileDrawer)
    );

    if (!item) {
      const box = document.createElement('div');
      box.className = 'info-box';
      box.innerHTML =
        '<h3>작품을 선택하세요</h3><p>좌측 목록에서 판매할 보관 작품을 고르면 중앙 작업대에서 외형을 확인할 수 있습니다.</p>';
      container.append(box);
      return;
    }

    const bp = state.blueprintsById[item.blueprintId];
    const prop = state.propsById[item.blueprintId];
    const info = document.createElement('div');
    info.className = 'info-box';
    info.innerHTML = `<h3>${bp?.name ?? prop?.name ?? item.blueprintId}</h3>
      <p>제작 방식: <strong>${item.mode === 'direct' ? '직접 제작' : '간편 제작'}</strong></p>
      <p>판매가: <strong>${item.salePrice} G</strong></p>
      <p style="margin-top:6px;">판매 후에도 도감의 발견 기록은 삭제되지 않습니다.</p>`;
    container.append(info);

    const footer = document.createElement('div');
    footer.className = 'panel-footer-actions';
    const sellBtn = document.createElement('button');
    sellBtn.type = 'button';
    sellBtn.className = 'btn btn-primary';
    sellBtn.disabled = item.location !== 'storage';
    sellBtn.textContent =
      item.location === 'storage'
        ? `작품 판매하기 (+${item.salePrice} G)`
        : '배치 회수 후 판매 가능';
    sellBtn.addEventListener('click', () => callbacks.onSellItem(item.id));
    footer.append(sellBtn);
    container.append(footer);
    return;
  }

  // collection right panel
  container.append(
    makePanelHeader('상세 및 처리', callbacks.onCloseMobileDrawer)
  );
  if (state.collectionTab === 'storage') {
    const item = state.selectedItemId ? state.items[state.selectedItemId] : null;
    if (!item) {
      const box = document.createElement('div');
      box.className = 'info-box';
      box.innerHTML =
        '<h3>보관함 안내</h3><p>보관 중인 작품을 선택하면 중앙에서 감상하거나 판매·납품으로 이동할 수 있습니다.</p>';
      container.append(box);
      return;
    }

    const bp = state.blueprintsById[item.blueprintId];
    const prop = state.propsById[item.blueprintId];
    const box = document.createElement('div');
    box.className = 'info-box';
    box.innerHTML = `<h3>${bp?.name ?? prop?.name ?? item.blueprintId}</h3>
      <p>작품 ID: <code>${item.id}</code></p>
      <p>상태: <strong>${item.location === 'diorama' ? '디오라마 배치 중' : '보관 중'}</strong> · 가치 <strong>${item.salePrice} G</strong></p>`;
    container.append(box);

    const footer = document.createElement('div');
    footer.className = 'panel-footer-actions';
    const goDiorama = document.createElement('button');
    goDiorama.type = 'button';
    goDiorama.className = 'btn btn-primary';
    goDiorama.textContent = '작은 디오라마로 이동';
    goDiorama.addEventListener('click', () => callbacks.onNavigate('diorama'));

    const goSell = document.createElement('button');
    goSell.type = 'button';
    goSell.className = 'btn btn-secondary';
    goSell.textContent = '자유 판매로 이동';
    goSell.addEventListener('click', () => callbacks.onNavigate('sell'));

    const goCom = document.createElement('button');
    goCom.type = 'button';
    goCom.className = 'btn btn-secondary';
    goCom.textContent = '의뢰 납품 확인';
    goCom.addEventListener('click', () => callbacks.onNavigate('commissions'));

    footer.append(goDiorama, goSell, goCom);
    container.append(footer);
  } else {
    const box = document.createElement('div');
    box.className = 'info-box';
    box.innerHTML = `<h3>도감 분리 원칙</h3>
      <p>컬렉션 도감은 발견 기록이며 실제 소유 작품(보관함)과 분리되어 있습니다. 작품을 판매하거나 의뢰에 납품해도 도감 기록은 유지되며, 도감 기록 자체를 판매할 수는 없습니다.</p>`;
    container.append(box);
  }
}
