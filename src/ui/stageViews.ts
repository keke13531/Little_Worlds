import {
  computeRequirements,
  getAvailableInventory,
  validateCraftStart
} from '../domain/craftRules.ts';
import { isStageCompleted } from '../domain/craftTransactions.ts';
import { checkCommissionMatch } from '../domain/economyTransactions.ts';
import type {
  ActiveScreen,
  BlueprintDef,
  CollectionRecord,
  ColorDef,
  CommissionDef,
  CraftSession,
  CraftStage,
  FinishOptionDef,
  FinishedItem,
  MaterialDef,
  QuantityMap
} from '../domain/types.ts';
import { buildCommissionTrackerCard } from './commissionTrackerCard.ts';

export interface StageViewState {
  blueprint: BlueprintDef;
  blueprintsById: Record<string, BlueprintDef>;
  activeCommission: CommissionDef | null;
  session: CraftSession | null;
  completedItem: FinishedItem | null;
  inventory: QuantityMap;
  unlockedBlueprintIds: readonly string[];
  masteredBlueprintIds: readonly string[];
  materialsById: Record<string, MaterialDef>;
  colorsById: Record<string, ColorDef>;
  finishOptions: readonly FinishOptionDef[];
  finishesById: Record<string, FinishOptionDef>;
  items: Record<string, FinishedItem>;
  collection: Record<string, CollectionRecord>;
  selectedPartId: string;
  cuttingRatio: number;
  stageNotice: string | null;
  isCommitting: boolean;
}

export interface StageViewCallbacks {
  onSelectPart: (partId: string) => void;
  onSelectColorInSession: (partId: string, colorId: string) => void;
  onSelectMaterialInSession: (partId: string, materialId: string) => void;
  onSelectFinish: (finishOptionId: string | null) => void;
  onUndoPaint: () => void;
  onAdvanceStage: (targetStage: CraftStage) => void;
  onCompleteCraft: () => void;
  onRequestCancelCraft: () => void;
  onFinishCompletionToWorkshop: () => void;
  onFinishCompletionToBlueprint: () => void;
  onFinishCompletionNavigate: (screen: ActiveScreen) => void;
  onDeliverCompletionToCommission: (commissionId: string, itemId: string) => void;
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

export function buildStageBanner(session: CraftSession): HTMLElement {
  const banner = document.createElement('div');
  banner.className = 'stage-pills';
  if (session.mode === 'quick') {
    banner.innerHTML =
      '<span class="stage-pill is-active">간편 제작 · 마감 설정 및 확인</span>';
    return banner;
  }

  const steps: Array<{ id: CraftStage; label: string }> = [
    { id: 'cut', label: '1. 재단' },
    { id: 'assemble', label: '2. 조립' },
    { id: 'paint', label: '3. 채색' },
    { id: 'finish', label: '4. 마감(선택)' }
  ];
  const currentIdx = steps.findIndex((s) => s.id === session.stage);
  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i]!;
    const pill = document.createElement('span');
    pill.className =
      i === currentIdx
        ? 'stage-pill is-active'
        : i < currentIdx
          ? 'stage-pill is-done'
          : 'stage-pill';
    pill.textContent = i < currentIdx ? `${step.label} ✓` : step.label;
    banner.append(pill);
  }
  return banner;
}

export function renderStageLeftPanel(
  container: HTMLElement,
  state: StageViewState,
  callbacks: StageViewCallbacks
): void {
  container.innerHTML = '';

  // 완성 확인 화면 (UI08)
  if (state.completedItem) {
    container.append(
      makePanelHeader('완성 작품 정보', callbacks.onCloseMobileDrawer)
    );

    const item = state.completedItem;
    const metaBox = document.createElement('div');
    metaBox.className = 'info-box';
    metaBox.innerHTML = `<h3>${state.blueprint.name}</h3>
      <p>제작 방식: <strong>${item.mode === 'direct' ? '직접 제작' : '간편 제작'}</strong></p>
      <p>작품 ID: <code>${item.id}</code></p>`;
    container.append(metaBox);

    const usedBox = document.createElement('div');
    usedBox.className = 'info-box';
    const uTitle = document.createElement('h3');
    uTitle.textContent = '적용된 재료 및 색상';
    usedBox.append(uTitle);

    const list = document.createElement('div');
    list.className = 'req-list';
    for (const part of state.blueprint.parts) {
      const sel = item.selections[part.id];
      const mat = sel ? state.materialsById[sel.materialId] : undefined;
      const col = sel?.colorId ? state.colorsById[sel.colorId] : undefined;
      const row = document.createElement('div');
      row.className = 'req-row';
      row.innerHTML = `<span>${part.name}</span><strong>${col ? `${mat?.name ?? ''} · ${col.name}` : mat?.name ?? ''}</strong>`;
      list.append(row);
    }
    const fin = item.finishSelections.finishOptionId
      ? state.finishesById[item.finishSelections.finishOptionId]
      : null;
    const finRow = document.createElement('div');
    finRow.className = 'req-row';
    finRow.innerHTML = `<span>마감 장식</span><strong>${fin ? fin.name : '생략 (기본)'}</strong>`;
    list.append(finRow);
    usedBox.append(list);
    container.append(usedBox);
    return;
  }

  const session = state.session;
  if (!session) return;

  if (session.stage === 'cut') {
    container.append(
      makePanelHeader('재단할 부품 목록', callbacks.onCloseMobileDrawer)
    );
    container.append(buildStageBanner(session));

    const stack = document.createElement('div');
    stack.className = 'card-stack';
    for (const part of state.blueprint.parts) {
      const done = session.cutDoneIds.includes(part.id);
      const selected = state.selectedPartId === part.id;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = selected ? 'part-tab is-selected' : 'part-tab';

      const left = document.createElement('div');
      left.innerHTML = `<strong>${part.name}</strong><div class="part-tab-meta">${part.quantity > 1 ? `${part.quantity}개 묶음 재단` : '단일 판재'}</div>`;

      const status = document.createElement('span');
      status.className = `status-tag ${done ? 'ok' : ''}`;
      status.textContent = done ? '완료 ✓' : selected ? '작업 중' : '대기';

      btn.append(left, status);
      btn.addEventListener('click', () => callbacks.onSelectPart(part.id));
      stack.append(btn);
    }
    container.append(stack);

    const progressBox = document.createElement('div');
    progressBox.className = 'info-box';
    progressBox.innerHTML = `<h3>재단 진행률</h3><p><strong>${session.cutDoneIds.length} / ${state.blueprint.parts.length}</strong> 부품 완료</p>`;
    container.append(progressBox);
    return;
  }

  if (session.stage === 'assemble') {
    container.append(
      makePanelHeader('조립할 부품 목록', callbacks.onCloseMobileDrawer)
    );
    container.append(buildStageBanner(session));

    const stack = document.createElement('div');
    stack.className = 'card-stack';
    for (const part of state.blueprint.parts) {
      const done = session.assembledIds.includes(part.id);
      const prereqMissing = part.prerequisites.some(
        (req) => !session.assembledIds.includes(req)
      );
      const selected = state.selectedPartId === part.id;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = selected ? 'part-tab is-selected' : 'part-tab';

      const left = document.createElement('div');
      const subText = done
        ? '조립 완료'
        : prereqMissing
          ? '선행 부품 필요'
          : '작업대에서 드래그해 스냅';
      left.innerHTML = `<strong>${part.name}</strong><div class="part-tab-meta">${subText}</div>`;

      const status = document.createElement('span');
      status.className = `status-tag ${done ? 'ok' : ''}`;
      status.textContent = done ? '결합 ✓' : prereqMissing ? '잠김' : '가능';

      btn.append(left, status);
      btn.addEventListener('click', () => callbacks.onSelectPart(part.id));
      stack.append(btn);
    }
    container.append(stack);

    const progressBox = document.createElement('div');
    progressBox.className = 'info-box';
    progressBox.innerHTML = `<h3>조립 진행률</h3><p><strong>${session.assembledIds.length} / ${state.blueprint.parts.length}</strong> 부품 결합됨</p>`;
    container.append(progressBox);
    return;
  }

  if (session.stage === 'paint') {
    container.append(
      makePanelHeader('채색할 부위 선택', callbacks.onCloseMobileDrawer)
    );
    container.append(buildStageBanner(session));

    const stack = document.createElement('div');
    stack.className = 'card-stack';
    for (const part of state.blueprint.parts) {
      if (!part.paintable) {
        const rawRow = document.createElement('div');
        rawRow.className = 'req-row';
        rawRow.innerHTML = `<span>${part.name}</span><span class="part-tab-meta">원목 유지</span>`;
        stack.append(rawRow);
        continue;
      }

      const pct = Math.round((session.paintProgress[part.id] ?? 0) * 100);
      const done = pct >= 100;
      const selected = state.selectedPartId === part.id;
      const colId = session.selections[part.id]?.colorId;
      const col = colId ? state.colorsById[colId] : undefined;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = selected ? 'part-tab is-selected' : 'part-tab';

      const left = document.createElement('div');
      left.innerHTML = `<strong>${part.name}</strong><div class="part-tab-meta">${col?.name ?? ''} · <span data-paint-tab-pct="${part.id}">${pct}</span>%</div>`;

      const status = document.createElement('span');
      status.className = `status-tag ${done ? 'ok' : ''}`;
      status.textContent = done ? '완료 ✓' : '채색 중';

      btn.append(left, status);
      btn.addEventListener('click', () => callbacks.onSelectPart(part.id));
      stack.append(btn);
    }
    container.append(stack);
    return;
  }

  // finish (직접 마감 또는 간편 제작 최종 확인)
  container.append(
    makePanelHeader('선택적 마감 장식', callbacks.onCloseMobileDrawer)
  );
  container.append(buildStageBanner(session));

  const stack = document.createElement('div');
  stack.className = 'card-stack';

  const currentFinId = session.finishSelections.finishOptionId;
  const noneBtn = document.createElement('button');
  noneBtn.type = 'button';
  noneBtn.className = currentFinId === null ? 'part-tab is-selected' : 'part-tab';
  noneBtn.innerHTML =
    '<div><strong>마감 없이 완료 (생략)</strong><div class="part-tab-meta">추가 재료 없음 · 기본 상태</div></div><span class="status-tag ok">선택 가능</span>';
  noneBtn.addEventListener('click', () => callbacks.onSelectFinish(null));
  stack.append(noneBtn);

  for (const fin of state.finishOptions) {
    const selected = currentFinId === fin.id;
    const mat = fin.requiredMaterialId
      ? state.materialsById[fin.requiredMaterialId]
      : null;

    // 현재 선택 제외한 나머지 예약량 기준으로 추가 필요 재료가 가능한지 판정
    const testValidation = validateCraftStart({
      blueprint: state.blueprint,
      mode: session.mode,
      selections: session.selections,
      inventory: state.inventory,
      unlockedBlueprintIds: state.unlockedBlueprintIds,
      masteredBlueprintIds: state.masteredBlueprintIds,
      materialsById: state.materialsById,
      colorsById: state.colorsById,
      finishSelections: { finishOptionId: fin.id },
      finishesById: state.finishesById
    });

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = selected ? 'part-tab is-selected' : 'part-tab';
    btn.disabled = !selected && !testValidation.ok;

    const reqLabel =
      mat && fin.requiredQuantity > 0
        ? `${mat.name} +${fin.requiredQuantity}개`
        : '재료 없음';
    const availTag =
      selected || testValidation.ok ? '적용 가능' : '재료 부족';
    btn.innerHTML = `<div><strong>${fin.name}</strong><div class="part-tab-meta">${reqLabel}</div></div><span class="status-tag ${testValidation.ok ? 'ok' : 'short'}">${availTag}</span>`;
    btn.addEventListener('click', () => callbacks.onSelectFinish(fin.id));
    stack.append(btn);
  }
  container.append(stack);

  if (session.mode === 'quick') {
    const note = document.createElement('div');
    note.className = 'info-box';
    note.innerHTML =
      '<h3>간편 제작 설정</h3><p>마감 옵션이나 우측 부위별 색상을 조정한 뒤 바로 완성할 수 있습니다. 직접 제작과 동일한 재료 소비와 외형 규칙을 따릅니다.</p>';
    container.append(note);
  }
}

export function renderStageRightPanel(
  container: HTMLElement,
  state: StageViewState,
  callbacks: StageViewCallbacks
): void {
  container.innerHTML = '';

  // 완성 확인 (UI08)
  if (state.completedItem) {
    container.append(
      makePanelHeader('제작 완료 확인', callbacks.onCloseMobileDrawer)
    );

    const badgeBox = document.createElement('div');
    badgeBox.className = 'info-box';
    const itemCount = Object.keys(state.items).length;
    const colCount = Object.keys(state.collection).length;
    badgeBox.innerHTML = `<h3>보관 및 기록 등록 완료</h3>
      <p>작품 1개가 보관함에 등록되었고 도감 발견 기록이 유지됩니다. (제작 자체의 자동 G·평판·XP 지급 없음)</p>
      <p style="margin-top:6px;">보관 작품: <strong>${itemCount}개</strong> · 발견 도안: <strong>${colCount}종</strong></p>`;
    container.append(badgeBox);

    const viewTip = document.createElement('div');
    viewTip.className = 'info-box';
    viewTip.innerHTML =
      '<h3>작품 감상</h3><p>중앙 작업대의 완성 주택을 드래그해 회전하고 휠/핀치로 확대해 마감 결과를 살펴보세요.</p>';
    container.append(viewTip);

    const footer = document.createElement('div');
    footer.className = 'panel-footer-actions';

    if (state.activeCommission) {
      const match = checkCommissionMatch(
        state.completedItem,
        state.activeCommission,
        state.blueprintsById,
        state.materialsById,
        state.colorsById
      );
      if (match.matches) {
        const directDeliverBtn = document.createElement('button');
        directDeliverBtn.type = 'button';
        directDeliverBtn.className = 'btn btn-primary';
        directDeliverBtn.textContent = `의뢰 납품하기 (+${state.activeCommission.rewardGold} G · 평판 +${state.activeCommission.rewardReputation})`;
        directDeliverBtn.addEventListener('click', () =>
          callbacks.onDeliverCompletionToCommission(
            state.activeCommission!.id,
            state.completedItem!.id
          )
        );
        footer.append(directDeliverBtn);
      } else {
        const mismatchNote = document.createElement('div');
        mismatchNote.className = 'warning-banner';
        mismatchNote.textContent = `진행 중인 의뢰(${state.activeCommission.title}) 조건과 일부가 달라 보관함으로 저장됩니다.`;
        container.append(mismatchNote);
      }
    }

    const againBtn = document.createElement('button');
    againBtn.type = 'button';
    againBtn.className = state.activeCommission ? 'btn btn-secondary' : 'btn btn-primary';
    againBtn.textContent = '같은 도안 다시 제작';
    againBtn.addEventListener('click', callbacks.onFinishCompletionToBlueprint);

    const comBtn = document.createElement('button');
    comBtn.type = 'button';
    comBtn.className = 'btn btn-secondary';
    comBtn.textContent = '의뢰 납품 확인';
    comBtn.addEventListener('click', () =>
      callbacks.onFinishCompletionNavigate('commissions')
    );

    const dioBtn = document.createElement('button');
    dioBtn.type = 'button';
    dioBtn.className = 'btn btn-secondary';
    dioBtn.textContent = '작은 디오라마에 배치';
    dioBtn.addEventListener('click', () =>
      callbacks.onFinishCompletionNavigate('diorama')
    );

    const sellBtn = document.createElement('button');
    sellBtn.type = 'button';
    sellBtn.className = 'btn btn-secondary';
    sellBtn.textContent = '자유 판매로 이동';
    sellBtn.addEventListener('click', () =>
      callbacks.onFinishCompletionNavigate('sell')
    );

    const homeBtn = document.createElement('button');
    homeBtn.type = 'button';
    homeBtn.className = 'btn btn-secondary';
    homeBtn.textContent = '보관 확인 및 공방으로';
    homeBtn.addEventListener('click', callbacks.onFinishCompletionToWorkshop);

    footer.append(againBtn, comBtn, dioBtn, sellBtn, homeBtn);
    container.append(footer);
    return;
  }

  const session = state.session;
  if (!session) return;

  if (state.stageNotice) {
    const warn = document.createElement('div');
    warn.className = 'warning-banner';
    warn.setAttribute('role', 'status');
    warn.textContent = state.stageNotice;
    container.append(warn);
  }

  if (session.stage === 'cut') {
    container.append(
      makePanelHeader('재단 안내', callbacks.onCloseMobileDrawer)
    );

    const part =
      state.blueprint.parts.find((p) => p.id === state.selectedPartId) ??
      state.blueprint.parts[0]!;
    const done = session.cutDoneIds.includes(part.id);
    const pct = done ? 100 : Math.min(99, Math.round(state.cuttingRatio * 100));

    const guide = document.createElement('div');
    guide.className = 'info-box';
    guide.innerHTML = `<h3>${part.name} 재단 (<span data-cut-pct>${pct}</span>%)</h3>
      <p>점선 전체를 따라 천천히 한 바퀴 잘라 보세요. 선에서 벗어나도 재료가 손실되거나 실패하지 않습니다.</p>`;
    container.append(guide);

    const allDone = isStageCompleted(session, 'cut', state.blueprint);
    const footer = document.createElement('div');
    footer.className = 'panel-footer-actions';

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'btn btn-primary';
    nextBtn.disabled = !allDone;
    nextBtn.textContent = allDone
      ? '다음 단계 (조립)'
      : `모든 부품 재단 필요 (${session.cutDoneIds.length}/${state.blueprint.parts.length})`;
    nextBtn.addEventListener('click', () => callbacks.onAdvanceStage('assemble'));

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn-secondary';
    cancelBtn.textContent = '제작 취소 (예약 해제)';
    cancelBtn.addEventListener('click', callbacks.onRequestCancelCraft);

    footer.append(nextBtn, cancelBtn);
    container.append(footer);
    return;
  }

  if (session.stage === 'assemble') {
    container.append(
      makePanelHeader('조립 안내', callbacks.onCloseMobileDrawer)
    );

    const guide = document.createElement('div');
    guide.className = 'info-box';
    guide.innerHTML = `<h3>부품 결합 방법</h3>
      <p>작업대 주변의 부품을 드래그해 주택의 <strong>반투명 녹색 가이드</strong> 근처에 놓아주세요. 잘못 놓으면 원래 자리로 돌아갑니다.</p>`;
    container.append(guide);

    const orderTip = document.createElement('div');
    orderTip.className = 'info-box';
    orderTip.innerHTML =
      '<h3>권장 조립 순서</h3><p>바닥판 → 벽체 → 지붕 · 창틀/문 → 굴뚝 순으로 결합할 수 있습니다. (빈 곳 드래그로 시점 회전)</p>';
    container.append(orderTip);

    const allDone = isStageCompleted(session, 'assemble', state.blueprint);
    const footer = document.createElement('div');
    footer.className = 'panel-footer-actions';

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'btn btn-primary';
    nextBtn.disabled = !allDone;
    nextBtn.textContent = allDone
      ? '다음 단계 (채색)'
      : `모든 부품 조립 필요 (${session.assembledIds.length}/${state.blueprint.parts.length})`;
    nextBtn.addEventListener('click', () => callbacks.onAdvanceStage('paint'));

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'btn btn-secondary';
    prevBtn.textContent = '이전 (재단 보기)';
    prevBtn.addEventListener('click', () => callbacks.onAdvanceStage('cut'));

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn-secondary';
    cancelBtn.textContent = '제작 취소 (예약 해제)';
    cancelBtn.addEventListener('click', callbacks.onRequestCancelCraft);

    footer.append(nextBtn, prevBtn, cancelBtn);
    container.append(footer);
    return;
  }

  if (session.stage === 'paint') {
    container.append(
      makePanelHeader('채색 도구 및 색상', callbacks.onCloseMobileDrawer)
    );

    if (state.activeCommission) {
      container.append(
        buildCommissionTrackerCard({
          commission: state.activeCommission,
          blueprintId: session.blueprintId,
          selections: session.selections,
          blueprintsById: state.blueprintsById,
          materialsById: state.materialsById,
          colorsById: state.colorsById
        })
      );
    }

    const part =
      state.blueprint.parts.find(
        (p) => p.id === state.selectedPartId && p.paintable
      ) ?? state.blueprint.parts.find((p) => p.paintable)!;
    const pct = Math.round((session.paintProgress[part.id] ?? 0) * 100);

    const guide = document.createElement('div');
    guide.className = 'info-box';
    guide.innerHTML = `<h3>${part.name} 채색 (<span data-paint-pct>${pct}</span>%)</h3>
      <p>중앙 모델의 <strong>선택한 부위(${part.name}) 위를 드래그</strong>해 칠하세요. 종이·목재 결은 그대로 유지됩니다.</p>`;
    container.append(guide);

    // 물감 색상 변경 + 실시간 재고 검증
    const colorBox = document.createElement('div');
    colorBox.className = 'info-box';
    const cTitle = document.createElement('h3');
    cTitle.textContent = '보유 물감 변경 (재검증)';
    colorBox.append(cTitle);

    const available = getAvailableInventory(state.inventory, session);
    const grid = document.createElement('div');
    grid.className = 'color-grid';
    const currentColorId = session.selections[part.id]?.colorId;

    for (const col of Object.values(state.colorsById)) {
      const isCur = col.id === currentColorId;
      const availQty = available[col.materialId] ?? 0;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = isCur ? 'color-chip-btn is-selected' : 'color-chip-btn';
      btn.innerHTML = `<span class="color-dot" style="background-color:${col.hex}"></span><span>${col.name}<br><small>${isCur ? '선택됨' : `여유 ${availQty}`}</small></span>`;
      btn.addEventListener('click', () =>
        callbacks.onSelectColorInSession(part.id, col.id)
      );
      grid.append(btn);
    }
    colorBox.append(grid);
    container.append(colorBox);

    const undoBtn = document.createElement('button');
    undoBtn.type = 'button';
    undoBtn.className = 'btn btn-secondary';
    undoBtn.disabled = session.paintHistory.length === 0;
    undoBtn.textContent = `실행 취소 (${session.paintHistory.length})`;
    undoBtn.addEventListener('click', callbacks.onUndoPaint);
    container.append(undoBtn);

    const allDone = isStageCompleted(session, 'paint', state.blueprint);
    const footer = document.createElement('div');
    footer.className = 'panel-footer-actions';

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'btn btn-primary';
    nextBtn.disabled = !allDone;
    nextBtn.textContent = allDone
      ? '다음 단계 (선택적 마감)'
      : '모든 채색 부위 100% 필요';
    nextBtn.addEventListener('click', () => callbacks.onAdvanceStage('finish'));

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn-secondary';
    cancelBtn.textContent = '제작 취소 (예약 해제)';
    cancelBtn.addEventListener('click', callbacks.onRequestCancelCraft);

    footer.append(nextBtn, cancelBtn);
    container.append(footer);
    return;
  }

  // finish (UI07 & 간편 제작 확인)
  container.append(
    makePanelHeader('마감 및 제작 완료', callbacks.onCloseMobileDrawer)
  );

  if (state.activeCommission) {
    container.append(
      buildCommissionTrackerCard({
        commission: state.activeCommission,
        blueprintId: session.blueprintId,
        selections: session.selections,
        blueprintsById: state.blueprintsById,
        materialsById: state.materialsById,
        colorsById: state.colorsById
      })
    );
  }

  if (session.mode === 'quick') {
    const part =
      state.blueprint.parts.find(
        (p) => p.id === state.selectedPartId && p.paintable
      ) ?? state.blueprint.parts.find((p) => p.paintable)!;
    const quickColorBox = document.createElement('div');
    quickColorBox.className = 'info-box';
    const qcTitle = document.createElement('h3');
    qcTitle.textContent = `간편 색상 조정 (${part.name})`;
    quickColorBox.append(qcTitle);

    const partRow = document.createElement('div');
    partRow.className = 'option-row';
    partRow.style.marginBottom = '8px';
    for (const p of state.blueprint.parts.filter((bpPart) => bpPart.paintable)) {
      const pBtn = document.createElement('button');
      pBtn.type = 'button';
      pBtn.className =
        p.id === part.id ? 'btn btn-primary' : 'btn btn-secondary';
      pBtn.style.minHeight = '36px';
      pBtn.style.padding = '4px 10px';
      pBtn.textContent = p.name;
      pBtn.addEventListener('click', () => callbacks.onSelectPart(p.id));
      partRow.append(pBtn);
    }
    quickColorBox.append(partRow);

    const cGrid = document.createElement('div');
    cGrid.className = 'color-grid';
    const curCol = session.selections[part.id]?.colorId;
    for (const col of Object.values(state.colorsById)) {
      const cBtn = document.createElement('button');
      cBtn.type = 'button';
      cBtn.className =
        col.id === curCol ? 'color-chip-btn is-selected' : 'color-chip-btn';
      cBtn.innerHTML = `<span class="color-dot" style="background-color:${col.hex}"></span><span>${col.name}</span>`;
      cBtn.addEventListener('click', () =>
        callbacks.onSelectColorInSession(part.id, col.id)
      );
      cGrid.append(cBtn);
    }
    quickColorBox.append(cGrid);
    container.append(quickColorBox);
  }

  const reqBox = document.createElement('div');
  reqBox.className = 'info-box';
  const rTitle = document.createElement('h3');
  rTitle.textContent = '예약된 재료 (완료 시 1회 차감)';
  reqBox.append(rTitle);

  const reqs = computeRequirements(
    state.blueprint,
    session.selections,
    state.materialsById,
    state.colorsById,
    state.inventory,
    session.finishSelections,
    state.finishesById
  );
  const reqList = document.createElement('div');
  reqList.className = 'req-list';
  for (const r of reqs) {
    const row = document.createElement('div');
    row.className = 'req-row';
    row.innerHTML = `<span>${r.materialName}</span><strong>예약 ${r.required} / 보유 ${r.available}</strong>`;
    reqList.append(row);
  }
  reqBox.append(reqList);
  container.append(reqBox);

  const finishNote = document.createElement('div');
  finishNote.className = 'info-box';
  finishNote.innerHTML =
    '<h3>필수 마감 진행률 없음</h3><p>추가 장식 없이도 바로 제작을 완료할 수 있습니다. 완료 시 작품 1개와 도감 기록이 생성됩니다.</p>';
  container.append(finishNote);

  const footer = document.createElement('div');
  footer.className = 'panel-footer-actions';

  const completeBtn = document.createElement('button');
  completeBtn.type = 'button';
  completeBtn.className = 'btn btn-primary';
  completeBtn.disabled = state.isCommitting;
  completeBtn.textContent = state.isCommitting ? '완료 처리 중...' : '제작 완료';
  completeBtn.addEventListener('click', callbacks.onCompleteCraft);

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'btn btn-secondary';
  cancelBtn.textContent = '제작 취소 (예약 해제)';
  cancelBtn.addEventListener('click', callbacks.onRequestCancelCraft);

  footer.append(completeBtn, cancelBtn);
  container.append(footer);
}
