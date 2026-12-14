export interface ConfirmModalController {
  element: HTMLElement;
  open: (options: {
    title: string;
    message: string;
    confirmLabel: string;
    cancelLabel?: string;
    onConfirm: () => void;
    onCancel?: () => void;
    opener?: HTMLElement | null;
  }) => void;
  close: () => void;
}

/**
 * 제작 취소, 손상 저장 복구, 저장 초기화 확인 등 중요 의사결정 모달을 제공한다.
 */
export function createConfirmModal(): ConfirmModalController {
  const backdrop = document.createElement('div');
  backdrop.className = 'overlay-backdrop';
  backdrop.hidden = true;
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');

  const card = document.createElement('div');
  card.className = 'modal-card';
  backdrop.append(card);

  let lastOpener: HTMLElement | null = null;
  let cancelCallback: (() => void) | undefined;

  const close = (invokeCancel = false) => {
    backdrop.hidden = true;
    if (invokeCancel) {
      cancelCallback?.();
    }
    lastOpener?.focus();
    lastOpener = null;
  };

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close(true);
  });
  window.addEventListener('keydown', (e) => {
    if (!backdrop.hidden && e.key === 'Escape') close(true);
  });

  return {
    element: backdrop,
    open: ({
      title,
      message,
      confirmLabel,
      cancelLabel = '취소',
      onConfirm,
      onCancel,
      opener = null
    }) => {
      lastOpener = opener;
      cancelCallback = onCancel;
      backdrop.setAttribute('aria-label', title);
      card.innerHTML = '';

      const header = document.createElement('div');
      header.className = 'modal-header';
      const h2 = document.createElement('h2');
      h2.textContent = title;
      header.append(h2);

      const body = document.createElement('div');
      body.className = 'modal-section';
      const p = document.createElement('p');
      p.textContent = message;
      body.append(p);

      const actions = document.createElement('div');
      actions.className = 'option-row';
      actions.style.justifyContent = 'flex-end';
      actions.style.marginTop = '12px';

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn btn-secondary';
      cancelBtn.textContent = cancelLabel;
      cancelBtn.addEventListener('click', () => close(true));

      const confirmBtn = document.createElement('button');
      confirmBtn.type = 'button';
      confirmBtn.className = 'btn btn-primary';
      confirmBtn.textContent = confirmLabel;
      confirmBtn.addEventListener('click', () => {
        close(false);
        onConfirm();
      });

      actions.append(cancelBtn, confirmBtn);
      card.append(header, body, actions);
      backdrop.hidden = false;
      cancelBtn.focus();
    },
    close: () => close(false)
  };
}
