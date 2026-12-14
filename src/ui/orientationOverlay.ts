export function createOrientationOverlay(): {
  element: HTMLElement;
  setVisible: (visible: boolean) => void;
} {
  const backdrop = document.createElement('div');
  backdrop.className = 'overlay-backdrop';
  backdrop.hidden = true;
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-label', '화면 방향 안내');

  const card = document.createElement('div');
  card.className = 'orientation-card';

  const heading = document.createElement('h2');
  heading.textContent = '기기를 가로로 돌려주세요';

  const desc = document.createElement('p');
  desc.textContent =
    '쾌적한 플레이를 위해 기기를 가로로 돌려주세요. 현재 작업 상태는 그대로 유지됩니다.';

  card.append(heading, desc);
  backdrop.append(card);

  return {
    element: backdrop,
    setVisible: (visible: boolean) => {
      backdrop.hidden = !visible;
    }
  };
}
