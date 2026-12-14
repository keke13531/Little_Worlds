import type { GraphicsQuality, Settings } from '../domain/types.ts';

export interface SettingsModalController {
  element: HTMLElement;
  open: (state: SettingsModalState, opener: HTMLElement | null) => void;
  close: () => void;
}

export interface SettingsModalState {
  settings: Settings;
  isShortagePreset: boolean;
  isMastered: boolean;
  allBlueprintsUnlocked: boolean;
}

export interface SettingsModalCallbacks {
  onChangeQuality: (quality: GraphicsQuality) => void;
  onToggleGuides: (show: boolean) => void;
  onChangeSound: (enabled: boolean, volume: number) => void;
  onSetInventoryPreset: (preset: 'sufficient' | 'shortage') => void;
  onToggleMastered: (mastered: boolean) => void;
  onUnlockAllBlueprintsTest: () => void;
  onRequestResetSave: () => void;
}

export function createSettingsModal(
  callbacks: SettingsModalCallbacks
): SettingsModalController {
  const backdrop = document.createElement('div');
  backdrop.className = 'overlay-backdrop';
  backdrop.hidden = true;
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-label', '설정');

  const card = document.createElement('div');
  card.className = 'modal-card';
  backdrop.append(card);

  let lastOpener: HTMLElement | null = null;
  let currentState: SettingsModalState | null = null;

  const close = () => {
    backdrop.hidden = true;
    lastOpener?.focus();
    lastOpener = null;
  };

  const render = () => {
    if (!currentState) return;
    card.innerHTML = '';

    const header = document.createElement('div');
    header.className = 'modal-header';
    const title = document.createElement('h2');
    title.textContent = '설정';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'btn btn-secondary';
    closeBtn.textContent = '닫기';
    closeBtn.addEventListener('click', close);
    header.append(title, closeBtn);
    card.append(header);

    // 그래픽 품질
    const qualitySection = document.createElement('div');
    qualitySection.className = 'modal-section';
    const qHeading = document.createElement('h3');
    qHeading.textContent = '그래픽 품질';
    const qRow = document.createElement('div');
    qRow.className = 'option-row';

    const qualities: Array<{ value: GraphicsQuality; label: string }> = [
      { value: 'high', label: '높음 (그림자/고해상도)' },
      { value: 'medium', label: '보통' },
      { value: 'low', label: '낮음 (모바일 절전)' }
    ];
    for (const q of qualities) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        currentState.settings.graphicsQuality === q.value
          ? 'btn btn-primary'
          : 'btn btn-secondary';
      btn.textContent = q.label;
      btn.addEventListener('click', () => {
        if (!currentState) return;
        currentState = {
          ...currentState,
          settings: { ...currentState.settings, graphicsQuality: q.value }
        };
        callbacks.onChangeQuality(q.value);
        render();
      });
      qRow.append(btn);
    }
    qualitySection.append(qHeading, qRow);
    card.append(qualitySection);

    // 조작 가이드 표시
    const guideSection = document.createElement('div');
    guideSection.className = 'modal-section';
    const gHeading = document.createElement('h3');
    gHeading.textContent = '작업대 안내 표시';
    const gBtn = document.createElement('button');
    gBtn.type = 'button';
    gBtn.className = currentState.settings.showGuides
      ? 'btn btn-primary'
      : 'btn btn-secondary';
    gBtn.textContent = currentState.settings.showGuides
      ? '조작 안내 배지 켜짐'
      : '조작 안내 배지 꺼짐';
    gBtn.addEventListener('click', () => {
      if (!currentState) return;
      const next = !currentState.settings.showGuides;
      currentState = {
        ...currentState,
        settings: { ...currentState.settings, showGuides: next }
      };
      callbacks.onToggleGuides(next);
      render();
    });
    guideSection.append(gHeading, gBtn);
    card.append(guideSection);

    // 효과음 및 볼륨 조절 (UI20)
    const soundSection = document.createElement('div');
    soundSection.className = 'modal-section';
    const sndHeading = document.createElement('h3');
    sndHeading.textContent = '공방 효과음 (UI20)';
    const sndRow = document.createElement('div');
    sndRow.className = 'option-row';
    sndRow.style.alignItems = 'center';

    const muteBtn = document.createElement('button');
    muteBtn.type = 'button';
    muteBtn.className = currentState.settings.soundEnabled
      ? 'btn btn-primary'
      : 'btn btn-secondary';
    muteBtn.textContent = currentState.settings.soundEnabled
      ? '효과음 켜짐'
      : '음소거됨';
    muteBtn.addEventListener('click', () => {
      if (!currentState) return;
      const nextEnabled = !currentState.settings.soundEnabled;
      currentState = {
        ...currentState,
        settings: { ...currentState.settings, soundEnabled: nextEnabled }
      };
      callbacks.onChangeSound(nextEnabled, currentState.settings.soundVolume);
      render();
    });

    const volLabel = document.createElement('label');
    volLabel.style.display = 'flex';
    volLabel.style.alignItems = 'center';
    volLabel.style.gap = '8px';
    volLabel.style.fontSize = '0.84rem';
    const volText = document.createElement('span');
    volText.textContent = `볼륨 ${Math.round(currentState.settings.soundVolume * 100)}%`;

    const volRange = document.createElement('input');
    volRange.type = 'range';
    volRange.min = '0';
    volRange.max = '100';
    volRange.step = '5';
    volRange.value = String(Math.round(currentState.settings.soundVolume * 100));
    volRange.setAttribute('aria-label', '효과음 볼륨');
    volRange.addEventListener('input', () => {
      if (!currentState) return;
      const vol = Number(volRange.value) / 100;
      volText.textContent = `볼륨 ${volRange.value}%`;
      currentState = {
        ...currentState,
        settings: { ...currentState.settings, soundVolume: vol }
      };
    });
    volRange.addEventListener('change', () => {
      if (!currentState) return;
      const vol = Number(volRange.value) / 100;
      callbacks.onChangeSound(currentState.settings.soundEnabled, vol);
    });

    volLabel.append(volText, volRange);
    sndRow.append(muteBtn, volLabel);
    soundSection.append(sndHeading, sndRow);
    card.append(soundSection);

    // P0 QA 검증용 테스트 상태 전환
    const testSection = document.createElement('div');
    testSection.className = 'modal-section';
    const tHeading = document.createElement('h3');
    tHeading.textContent = 'P0 검증용 테스트 프리셋 (TEST/TBD)';
    const tRow = document.createElement('div');
    tRow.className = 'option-row';

    const sufBtn = document.createElement('button');
    sufBtn.type = 'button';
    sufBtn.className = !currentState.isShortagePreset
      ? 'btn btn-primary'
      : 'btn btn-secondary';
    sufBtn.textContent = '충분 재고 (기본)';
    sufBtn.addEventListener('click', () => {
      if (!currentState) return;
      currentState = { ...currentState, isShortagePreset: false };
      callbacks.onSetInventoryPreset('sufficient');
      render();
    });

    const shortBtn = document.createElement('button');
    shortBtn.type = 'button';
    shortBtn.className = currentState.isShortagePreset
      ? 'btn btn-primary'
      : 'btn btn-secondary';
    shortBtn.textContent = '부족 재고 (C04 검증)';
    shortBtn.addEventListener('click', () => {
      if (!currentState) return;
      currentState = { ...currentState, isShortagePreset: true };
      callbacks.onSetInventoryPreset('shortage');
      render();
    });

    const masterBtn = document.createElement('button');
    masterBtn.type = 'button';
    masterBtn.className = currentState.isMastered
      ? 'btn btn-primary'
      : 'btn btn-secondary';
    masterBtn.textContent = currentState.isMastered
      ? '최초 완성 상태: 완료 (간편 해금)'
      : '최초 완성 상태: 미완성 (직접만 가능)';
    masterBtn.addEventListener('click', () => {
      if (!currentState) return;
      const next = !currentState.isMastered;
      currentState = { ...currentState, isMastered: next };
      callbacks.onToggleMastered(next);
      render();
    });

    const unlockAllBtn = document.createElement('button');
    unlockAllBtn.type = 'button';
    unlockAllBtn.className = currentState.allBlueprintsUnlocked
      ? 'btn btn-primary'
      : 'btn btn-secondary';
    unlockAllBtn.disabled = currentState.allBlueprintsUnlocked;
    unlockAllBtn.textContent = currentState.allBlueprintsUnlocked
      ? '전체 P1 도안 해금됨'
      : '전체 P1 도안 해금 (테스트)';
    unlockAllBtn.addEventListener('click', () => {
      if (!currentState) return;
      currentState = { ...currentState, allBlueprintsUnlocked: true };
      callbacks.onUnlockAllBlueprintsTest();
      render();
    });

    tRow.append(sufBtn, shortBtn, masterBtn, unlockAllBtn);
    testSection.append(tHeading, tRow);
    card.append(testSection);

    // 로컬 저장 안내 및 초기화 (D13)
    const saveSection = document.createElement('div');
    saveSection.className = 'modal-section';
    const sHeading = document.createElement('h3');
    sHeading.textContent = '브라우저 로컬 저장 (localStorage)';
    const sNote = document.createElement('p');
    sNote.style.margin = '0 0 8px';
    sNote.style.fontSize = '0.82rem';
    sNote.style.color = '#6f685f';
    sNote.textContent =
      '진행 데이터는 현재 브라우저에만 저장됩니다. 사이트 데이터 삭제 또는 기기 변경 시 저장이 유실될 수 있습니다.';

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'btn btn-secondary';
    resetBtn.textContent = '테스트 저장 초기화';
    resetBtn.addEventListener('click', () => {
      close();
      callbacks.onRequestResetSave();
    });

    saveSection.append(sHeading, sNote, resetBtn);
    card.append(saveSection);
  };

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) {
      close();
    }
  });
  window.addEventListener('keydown', (e) => {
    if (!backdrop.hidden && e.key === 'Escape') {
      close();
    }
  });

  return {
    element: backdrop,
    open: (state, opener) => {
      currentState = state;
      lastOpener = opener;
      render();
      backdrop.hidden = false;
      const firstBtn = card.querySelector('button');
      firstBtn?.focus();
    },
    close
  };
}
