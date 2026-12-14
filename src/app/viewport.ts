export interface ViewportSnapshot {
  width: number;
  height: number;
  isPortraitBlocked: boolean;
}

/**
 * 모바일 세로 화면 여부를 판정한다.
 * 데스크톱 창 조절을 과도하게 막지 않으면서 좁은 세로 화면·터치 기기 세로 모드를 감지한다.
 */
export function detectViewportState(): ViewportSnapshot {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const isPortrait = height > width;
  const isTouchLike =
    window.matchMedia?.('(pointer: coarse)').matches ||
    navigator.maxTouchPoints > 0;
  const isPortraitBlocked = isPortrait && (isTouchLike || width < 768);

  return {
    width,
    height,
    isPortraitBlocked
  };
}
