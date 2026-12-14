/**
 * 외부 오디오 파일 없이 Web Audio API로 종이·목재·도자기 공방 효과음을 합성하는 경량 사운드 엔진.
 */
export class ProceduralSoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private volume = 0.7;
  private lastBrushTime = 0;

  setConfig(enabled: boolean, volume: number): void {
    this.enabled = enabled;
    this.volume = Math.max(0, Math.min(1, volume));
  }

  private getContext(): AudioContext | null {
    if (!this.enabled || this.volume <= 0.001) return null;
    if (typeof window === 'undefined') return null;

    const AudioCtx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType,
    gainRatio: number,
    delaySec = 0
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const peak = Math.max(0.001, this.volume * gainRatio);

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(40, freqEnd),
      now + durationSec
    );

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  /**
   * 종이 재단 완료/가위질 느낌의 짧은 사각거림 + 맑은 신호음
   */
  playCut(): void {
    this.playTone(540, 820, 0.09, 'triangle', 0.16);
    this.playTone(980, 1180, 0.12, 'sine', 0.12, 0.06);
  }

  /**
   * 조립 스냅 / 블록 결합 시 따뜻한 목재 울림
   */
  playSnap(): void {
    this.playTone(290, 440, 0.09, 'triangle', 0.22);
    this.playTone(580, 660, 0.11, 'sine', 0.14, 0.04);
  }

  /**
   * 붓 칠하기: 과도한 연속 재생을 막기 위해 140ms 간격으로 부드럽게 재생
   */
  playBrush(): void {
    const nowMs = Date.now();
    if (nowMs - this.lastBrushTime < 140) return;
    this.lastBrushTime = nowMs;
    this.playTone(360, 420, 0.06, 'sine', 0.07);
  }

  /**
   * 재료 가공·조색 시 공방 종소리
   */
  playProcessing(): void {
    this.playTone(523.25, 659.25, 0.14, 'triangle', 0.18);
    this.playTone(783.99, 880, 0.2, 'sine', 0.14, 0.09);
  }

  /**
   * 제작 완료, 의뢰 납품, 공방 확장, 전시 보상 수령 시 3화음 아르페지오
   */
  playSuccess(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      this.playTone(freq, freq, 0.22, 'sine', 0.16, idx * 0.07);
    });
  }

  /**
   * 테스트 볼륨 조정 피드백용 짧은 우드 탭
   */
  playTap(): void {
    this.playTone(440, 520, 0.07, 'triangle', 0.14);
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
