import { blendHexColors } from '../domain/processingTransactions.ts';
import type {
  ActiveScreen,
  ColorDef,
  MaterialDef,
  QuantityMap,
  RecipeDef
} from '../domain/types.ts';

export interface ProcessingViewState {
  workshopLevel: number;
  recipes: readonly RecipeDef[];
  recipesById: Record<string, RecipeDef>;
  materialsById: Record<string, MaterialDef>;
  colors: readonly ColorDef[];
  colorsById: Record<string, ColorDef>;
  availableInventory: QuantityMap;
  processingTab: 'recipe' | 'mix';
  selectedRecipeId: string;
  mixColorIdA: string;
  mixColorIdB: string;
  notice: string | null;
}

export interface ProcessingViewCallbacks {
  onNavigate: (screen: ActiveScreen) => void;
  onSelectProcessingTab: (tab: 'recipe' | 'mix') => void;
  onSelectRecipe: (recipeId: string) => void;
  onSelectMixColorA: (colorId: string) => void;
  onSelectMixColorB: (colorId: string) => void;
  onExecuteRecipe: (recipeId: string) => void;
  onMixColors: (colorIdA: string, colorIdB: string) => void;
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

export function renderProcessingLeftPanel(
  container: HTMLElement,
  state: ProcessingViewState,
  callbacks: ProcessingViewCallbacks
): void {
  container.innerHTML = '';
  container.append(
    makePanelHeader('재료 가공 · 조색 (UI11)', callbacks.onCloseMobileDrawer)
  );

  const tabRow = document.createElement('div');
  tabRow.className = 'option-row';
  const recipeTabBtn = document.createElement('button');
  recipeTabBtn.type = 'button';
  recipeTabBtn.className =
    state.processingTab === 'recipe' ? 'btn btn-primary' : 'btn btn-secondary';
  recipeTabBtn.textContent = '재료 가공';
  recipeTabBtn.addEventListener('click', () =>
    callbacks.onSelectProcessingTab('recipe')
  );

  const mixTabBtn = document.createElement('button');
  mixTabBtn.type = 'button';
  mixTabBtn.className =
    state.processingTab === 'mix' ? 'btn btn-primary' : 'btn btn-secondary';
  mixTabBtn.textContent = '물감 조색';
  mixTabBtn.addEventListener('click', () =>
    callbacks.onSelectProcessingTab('mix')
  );

  tabRow.append(recipeTabBtn, mixTabBtn);
  container.append(tabRow);

  if (state.processingTab === 'recipe') {
    const stack = document.createElement('div');
    stack.className = 'card-stack';

    for (const recipe of state.recipes) {
      const outMat = state.materialsById[recipe.outputMaterialId];
      const outAvail = state.availableInventory[recipe.outputMaterialId] ?? 0;
      const locked = state.workshopLevel < recipe.requiredWorkshopLevel;
      const inputsOk = recipe.inputs.every(
        (inp) => (state.availableInventory[inp.materialId] ?? 0) >= inp.quantity
      );
      const isSelected = recipe.id === state.selectedRecipeId;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = isSelected ? 'part-tab is-selected' : 'part-tab';
      btn.innerHTML = `<div><strong>${recipe.name}</strong><div class="part-tab-meta">${outMat?.name ?? recipe.outputMaterialId} +${recipe.outputQuantity} (가용 ${outAvail})</div></div><span class="status-tag ${locked ? 'short' : inputsOk ? 'ok' : 'short'}">${locked ? `Lv.${recipe.requiredWorkshopLevel}` : inputsOk ? '가공 가능' : '재료 부족'}</span>`;
      btn.addEventListener('click', () => callbacks.onSelectRecipe(recipe.id));
      stack.append(btn);
    }
    container.append(stack);
  } else {
    const pickBoxA = document.createElement('div');
    pickBoxA.className = 'info-box';
    pickBoxA.innerHTML = '<h3>기준 색상 A (1개 소모)</h3>';
    const gridA = document.createElement('div');
    gridA.className = 'color-grid';
    for (const col of state.colors) {
      const avail = state.availableInventory[col.materialId] ?? 0;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        col.id === state.mixColorIdA
          ? 'color-chip-btn is-selected'
          : 'color-chip-btn';
      btn.innerHTML = `<span class="color-dot" style="background-color:${col.hex}"></span><span>${col.name}<br><small>여유 ${avail}</small></span>`;
      btn.addEventListener('click', () => callbacks.onSelectMixColorA(col.id));
      gridA.append(btn);
    }
    pickBoxA.append(gridA);
    container.append(pickBoxA);

    const pickBoxB = document.createElement('div');
    pickBoxB.className = 'info-box';
    pickBoxB.innerHTML = '<h3>배합 색상 B (1개 소모)</h3>';
    const gridB = document.createElement('div');
    gridB.className = 'color-grid';
    for (const col of state.colors) {
      const avail = state.availableInventory[col.materialId] ?? 0;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        col.id === state.mixColorIdB
          ? 'color-chip-btn is-selected'
          : 'color-chip-btn';
      btn.innerHTML = `<span class="color-dot" style="background-color:${col.hex}"></span><span>${col.name}<br><small>여유 ${avail}</small></span>`;
      btn.addEventListener('click', () => callbacks.onSelectMixColorB(col.id));
      gridB.append(btn);
    }
    pickBoxB.append(gridB);
    container.append(pickBoxB);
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

export function renderProcessingRightPanel(
  container: HTMLElement,
  state: ProcessingViewState,
  callbacks: ProcessingViewCallbacks
): void {
  container.innerHTML = '';

  if (state.notice) {
    const notice = document.createElement('div');
    notice.className = 'warning-banner';
    notice.setAttribute('role', 'status');
    notice.textContent = state.notice;
    container.append(notice);
  }

  if (state.workshopLevel < 3) {
    const lockBanner = document.createElement('div');
    lockBanner.className = 'warning-banner';
    lockBanner.innerHTML =
      '<strong>공방 Lv.3 (전문 공방) 전용 기능</strong><br>재료 가공과 물감 조색을 사용하려면 시설 확장에서 Lv.3 전문 공방을 해금해야 합니다.';
    container.append(lockBanner);
  }

  if (state.processingTab === 'recipe') {
    const recipe =
      state.recipesById[state.selectedRecipeId] ?? state.recipes[0]!;
    const outMat = state.materialsById[recipe.outputMaterialId];
    const outAvail = state.availableInventory[recipe.outputMaterialId] ?? 0;

    container.append(
      makePanelHeader(recipe.name, callbacks.onCloseMobileDrawer)
    );

    const descBox = document.createElement('div');
    descBox.className = 'info-box';
    descBox.innerHTML = `<h3>가공 공정 설명</h3>
      <p>${recipe.description}</p>
      <p style="margin-top:6px;">생산 결과: <strong>${outMat?.name ?? recipe.outputMaterialId} × ${recipe.outputQuantity}</strong> (현재 가용 ${outAvail}개)</p>`;
    container.append(descBox);

    const reqBox = document.createElement('div');
    reqBox.className = 'info-box';
    reqBox.innerHTML = '<h3>필요 재료 (가용 재고 기준)</h3>';
    const reqList = document.createElement('div');
    reqList.className = 'req-list';

    let inputsOk = true;
    for (const inp of recipe.inputs) {
      const mat = state.materialsById[inp.materialId];
      const avail = state.availableInventory[inp.materialId] ?? 0;
      if (avail < inp.quantity) inputsOk = false;
      const row = document.createElement('div');
      row.className = avail < inp.quantity ? 'req-row is-short' : 'req-row';
      row.innerHTML = `<span>${mat?.name ?? inp.materialId}</span><span class="status-tag ${avail >= inp.quantity ? 'ok' : 'short'}">${inp.quantity} / ${avail}</span>`;
      reqList.append(row);
    }
    reqBox.append(reqList);
    container.append(reqBox);

    const footer = document.createElement('div');
    footer.className = 'panel-footer-actions';

    if (state.workshopLevel < recipe.requiredWorkshopLevel) {
      const upgBtn = document.createElement('button');
      upgBtn.type = 'button';
      upgBtn.className = 'btn btn-primary';
      upgBtn.textContent = '시설 확장 화면으로 이동';
      upgBtn.addEventListener('click', () =>
        callbacks.onNavigate('workshopUpgrade')
      );
      footer.append(upgBtn);
    } else {
      const runBtn = document.createElement('button');
      runBtn.type = 'button';
      runBtn.className = 'btn btn-primary';
      runBtn.disabled = !inputsOk;
      runBtn.textContent = inputsOk
        ? `가공 실행 (${outMat?.name ?? ''} +${recipe.outputQuantity})`
        : '가용 재료가 부족합니다';
      runBtn.addEventListener('click', () =>
        callbacks.onExecuteRecipe(recipe.id)
      );
      footer.append(runBtn);
    }

    container.append(footer);
    return;
  }

  // 물감 조색 상세
  container.append(
    makePanelHeader('수제 물감 조색', callbacks.onCloseMobileDrawer)
  );

  const colorA = state.colorsById[state.mixColorIdA] ?? state.colors[0]!;
  const colorB =
    state.colorsById[state.mixColorIdB] ?? state.colors[1] ?? state.colors[0]!;
  const isDistinct = colorA.id !== colorB.id;
  const mixedHex = blendHexColors(colorA.hex, colorB.hex);
  const existingColor = state.colors.find(
    (c) => c.hex.toLowerCase() === mixedHex.toLowerCase()
  );

  const previewBox = document.createElement('div');
  previewBox.className = 'info-box';
  previewBox.innerHTML = `<h3>조색 배합 미리보기</h3>
    <div style="display:flex;align-items:center;gap:10px;margin:8px 0;">
      <span class="color-dot" style="width:22px;height:22px;background-color:${colorA.hex}"></span>
      <strong>${colorA.name}</strong>
      <span>+</span>
      <span class="color-dot" style="width:22px;height:22px;background-color:${colorB.hex}"></span>
      <strong>${colorB.name}</strong>
      <span>→</span>
      <span class="color-dot" style="width:26px;height:26px;background-color:${mixedHex}"></span>
      <strong>${existingColor ? existingColor.name : `${colorA.name}×${colorB.name} (신규)`}</strong>
    </div>
    <p>제작 완료된 조색 물감은 즉시 <strong>재료·색상 선택(UI03)</strong>과 <strong>채색 단계(UI06)</strong>에서 사용할 수 있습니다.</p>`;
  container.append(previewBox);

  const availA = state.availableInventory[colorA.materialId] ?? 0;
  const availB = state.availableInventory[colorB.materialId] ?? 0;
  const canMix =
    state.workshopLevel >= 3 && isDistinct && availA >= 1 && availB >= 1;

  const reqBox = document.createElement('div');
  reqBox.className = 'info-box';
  reqBox.innerHTML = `<h3>소모 물감 확인</h3>
    <div class="req-list">
      <div class="req-row ${availA < 1 ? 'is-short' : ''}"><span>${colorA.name} 물감</span><span class="status-tag ${availA >= 1 ? 'ok' : 'short'}">1 / ${availA}</span></div>
      <div class="req-row ${availB < 1 ? 'is-short' : ''}"><span>${colorB.name} 물감</span><span class="status-tag ${availB >= 1 ? 'ok' : 'short'}">1 / ${availB}</span></div>
    </div>`;
  container.append(reqBox);

  const footer = document.createElement('div');
  footer.className = 'panel-footer-actions';
  if (state.workshopLevel < 3) {
    const upgBtn = document.createElement('button');
    upgBtn.type = 'button';
    upgBtn.className = 'btn btn-primary';
    upgBtn.textContent = '시설 확장 화면으로 이동';
    upgBtn.addEventListener('click', () =>
      callbacks.onNavigate('workshopUpgrade')
    );
    footer.append(upgBtn);
  } else {
    const mixBtn = document.createElement('button');
    mixBtn.type = 'button';
    mixBtn.className = 'btn btn-primary';
    mixBtn.disabled = !canMix;
    mixBtn.textContent = !isDistinct
      ? '서로 다른 두 색상을 선택하세요'
      : canMix
        ? '조색 실행 (혼합 물감 +2개)'
        : '물감 가용 재고가 부족합니다';
    mixBtn.addEventListener('click', () =>
      callbacks.onMixColors(colorA.id, colorB.id)
    );
    footer.append(mixBtn);
  }
  container.append(footer);
}
