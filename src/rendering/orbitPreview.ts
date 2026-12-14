import * as THREE from 'three';
import type { DioramaCameraState } from '../domain/types.ts';

export type CameraViewPreset = 'default' | 'topDown' | 'closeUp' | 'diorama';

export interface OrbitConfig {
  minDistance: number;
  maxDistance: number;
  defaultDistance: number;
  defaultPolar: number;
  defaultAzimuth: number;
  target: THREE.Vector3;
}

/**
 * Pointer Events 기반 경량 3D 궤도 카메라 제어기.
 * 부품 드래그/채색 중일 때는 단일 포인터 회전을 잠그고, 핀치·pointercancel·창 포커스 상실 시 안전 해제한다.
 */
export class OrbitPreviewController {
  private readonly canvas: HTMLCanvasElement;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly config: OrbitConfig;

  private distance: number;
  private polar: number;
  private azimuth: number;
  private target: THREE.Vector3;
  private inputEnabled = true;
  private dragLocked = false;

  private readonly activePointers = new Map<number, { x: number; y: number }>();
  private lastPinchDistance: number | null = null;
  private readonly cleanupListeners: Array<() => void> = [];

  constructor(
    canvas: HTMLCanvasElement,
    camera: THREE.PerspectiveCamera,
    config: OrbitConfig
  ) {
    this.canvas = canvas;
    this.camera = camera;
    this.config = config;

    this.distance = config.defaultDistance;
    this.polar = config.defaultPolar;
    this.azimuth = config.defaultAzimuth;
    this.target = config.target.clone();

    this.bindEvents();
    this.applyCamera();
  }

  setInputEnabled(enabled: boolean): void {
    this.inputEnabled = enabled;
    if (!enabled) {
      this.clearPointers();
    }
  }

  setDragLocked(locked: boolean): void {
    this.dragLocked = locked;
    if (locked) {
      this.activePointers.clear();
      this.lastPinchDistance = null;
    }
  }

  setViewPreset(preset: CameraViewPreset): void {
    if (preset === 'topDown') {
      this.distance = 3.25;
      this.polar = 0.14;
      this.azimuth = 0;
      this.target.set(0, 0.04, 0);
    } else if (preset === 'closeUp') {
      this.distance = 4.05;
      this.polar = 1.02;
      this.azimuth = 0.58;
      this.target.set(0, 0.7, 0);
    } else if (preset === 'diorama') {
      this.distance = 6.8;
      this.polar = 0.9;
      this.azimuth = 0.52;
      this.target.set(0, 0.2, 0);
    } else {
      this.distance = this.config.defaultDistance;
      this.polar = this.config.defaultPolar;
      this.azimuth = this.config.defaultAzimuth;
      this.target.copy(this.config.target);
    }
    this.applyCamera();
  }

  zoomBy(delta: number): void {
    this.distance = THREE.MathUtils.clamp(
      this.distance + delta,
      this.config.minDistance,
      Math.max(this.config.maxDistance, 9.6)
    );
    this.applyCamera();
  }

  rotateBy(deltaAzimuth: number, deltaPolar = 0): void {
    this.azimuth += deltaAzimuth;
    this.polar = THREE.MathUtils.clamp(this.polar + deltaPolar, 0.14, 1.42);
    this.applyCamera();
  }

  reset(): void {
    this.setViewPreset('default');
  }

  getCameraState(): DioramaCameraState {
    return {
      distance: Number(this.distance.toFixed(3)),
      polar: Number(this.polar.toFixed(3)),
      azimuth: Number(this.azimuth.toFixed(3)),
      targetX: Number(this.target.x.toFixed(3)),
      targetY: Number(this.target.y.toFixed(3)),
      targetZ: Number(this.target.z.toFixed(3))
    };
  }

  setCameraState(cam: DioramaCameraState): void {
    this.distance = THREE.MathUtils.clamp(
      cam.distance,
      this.config.minDistance,
      Math.max(this.config.maxDistance, 9.6)
    );
    this.polar = THREE.MathUtils.clamp(cam.polar, 0.14, 1.42);
    this.azimuth = cam.azimuth;
    this.target.set(cam.targetX, cam.targetY, cam.targetZ);
    this.applyCamera();
  }

  private clearPointers(): void {
    for (const pointerId of this.activePointers.keys()) {
      if (this.canvas.hasPointerCapture?.(pointerId)) {
        try {
          this.canvas.releasePointerCapture(pointerId);
        } catch {
          // Ignore if already released
        }
      }
    }
    this.activePointers.clear();
    this.lastPinchDistance = null;
  }

  private getPinchDistance(): number | null {
    if (this.activePointers.size < 2) return null;
    const pts = Array.from(this.activePointers.values());
    const p0 = pts[0];
    const p1 = pts[1];
    if (!p0 || !p1) return null;
    return Math.hypot(p1.x - p0.x, p1.y - p0.y);
  }

  private bindEvents(): void {
    const onPointerDown = (e: PointerEvent) => {
      if (!this.inputEnabled || this.dragLocked) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if unsupported
      }
      if (this.activePointers.size >= 2) {
        this.lastPinchDistance = this.getPinchDistance();
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!this.inputEnabled || this.dragLocked) return;
      const prev = this.activePointers.get(e.pointerId);
      if (!prev) return;

      const next = { x: e.clientX, y: e.clientY };
      this.activePointers.set(e.pointerId, next);

      if (this.activePointers.size === 1) {
        const dx = next.x - prev.x;
        const dy = next.y - prev.y;
        this.rotateBy(-dx * 0.0085, -dy * 0.007);
      } else if (this.activePointers.size >= 2) {
        const pinch = this.getPinchDistance();
        if (pinch !== null && this.lastPinchDistance !== null) {
          const diff = this.lastPinchDistance - pinch;
          this.zoomBy(diff * 0.012);
        }
        this.lastPinchDistance = pinch;
      }
    };

    const onPointerEnd = (e: PointerEvent) => {
      this.activePointers.delete(e.pointerId);
      if (this.activePointers.size < 2) {
        this.lastPinchDistance = null;
      }
      if (this.canvas.hasPointerCapture?.(e.pointerId)) {
        try {
          this.canvas.releasePointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (!this.inputEnabled) return;
      e.preventDefault();
      this.zoomBy(e.deltaY * 0.0028);
    };

    const onBlur = () => {
      this.clearPointers();
    };

    this.canvas.addEventListener('pointerdown', onPointerDown);
    this.canvas.addEventListener('pointermove', onPointerMove);
    this.canvas.addEventListener('pointerup', onPointerEnd);
    this.canvas.addEventListener('pointercancel', onPointerEnd);
    this.canvas.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('blur', onBlur);

    this.cleanupListeners.push(() => {
      this.canvas.removeEventListener('pointerdown', onPointerDown);
      this.canvas.removeEventListener('pointermove', onPointerMove);
      this.canvas.removeEventListener('pointerup', onPointerEnd);
      this.canvas.removeEventListener('pointercancel', onPointerEnd);
      this.canvas.removeEventListener('wheel', onWheel);
      window.removeEventListener('blur', onBlur);
    });
  }

  private applyCamera(): void {
    const sinP = Math.sin(this.polar);
    const x = this.target.x + this.distance * sinP * Math.sin(this.azimuth);
    const y = this.target.y + this.distance * Math.cos(this.polar);
    const z = this.target.z + this.distance * sinP * Math.cos(this.azimuth);

    this.camera.position.set(x, y, z);
    this.camera.lookAt(this.target);
  }

  dispose(): void {
    this.clearPointers();
    for (const off of this.cleanupListeners) {
      off();
    }
    this.cleanupListeners.length = 0;
  }
}
