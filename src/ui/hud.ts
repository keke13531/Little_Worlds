import { P0_TEST_CONFIG } from '../config/testConfig.ts';

export interface HudCallbacks {
  onOpenSettings: () => void;
}

export interface HudController {
  element: HTMLElement;
  updateValues: (gold: number, reputation: number, workshopLevel?: number) => void;
}

export function createHudElement(callbacks: HudCallbacks): HudController {
  const header = document.createElement('header');
  header.className = 'hud-bar';

  const brand = document.createElement('div');
  brand.className = 'hud-brand';

  const title = document.createElement('h1');
  title.className = 'hud-title';
  title.textContent = 'Little Worlds';

  const levelPill = document.createElement('span');
  levelPill.className = 'hud-level-pill';
  levelPill.textContent = `공방 Lv.${P0_TEST_CONFIG.workshop.level} · ${P0_TEST_CONFIG.workshop.name}`;

  brand.append(title, levelPill);

  const status = document.createElement('div');
  status.className = 'hud-status';

  const goldMetric = document.createElement('span');
  goldMetric.className = 'hud-metric';
  const goldStrong = document.createElement('strong');
  goldStrong.textContent = `${P0_TEST_CONFIG.initialGold.toLocaleString()} G`;
  goldMetric.append('자금 ', goldStrong);

  const repMetric = document.createElement('span');
  repMetric.className = 'hud-metric';
  repMetric.title = '평판은 소비되지 않는 누적 성장 지표입니다.';
  const repStrong = document.createElement('strong');
  repStrong.textContent = String(P0_TEST_CONFIG.initialReputation);
  repMetric.append('평판 ', repStrong);

  const settingsBtn = document.createElement('button');
  settingsBtn.type = 'button';
  settingsBtn.className = 'btn-icon';
  settingsBtn.textContent = '설정';
  settingsBtn.setAttribute('aria-label', '설정 열기');
  settingsBtn.addEventListener('click', callbacks.onOpenSettings);

  status.append(goldMetric, repMetric, settingsBtn);
  header.append(brand, status);

  return {
    element: header,
    updateValues: (gold: number, reputation: number, workshopLevel?: number) => {
      goldStrong.textContent = `${gold.toLocaleString()} G`;
      repStrong.textContent = String(reputation);
      if (workshopLevel !== undefined) {
        const wsName =
          workshopLevel >= 3
            ? P0_TEST_CONFIG.workshop.lv3Name
            : workshopLevel >= 2
              ? P0_TEST_CONFIG.workshop.lv2Name
              : P0_TEST_CONFIG.workshop.name;
        levelPill.textContent = `공방 Lv.${workshopLevel} · ${wsName}`;
      }
    }
  };
}
