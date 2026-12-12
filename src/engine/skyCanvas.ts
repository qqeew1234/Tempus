import type { ThreeSkyRenderer, SkyRenderState } from './three/skyRenderer';

export type { SkyRenderState };
/** Backwards-compatible alias for the previous 2D engine's state shape. */
export type CanvasRenderState = SkyRenderState;

/**
 * Seamless facade over the Three.js sky engine. The CSS gradient + HUD
 * paint immediately (0ms); the three.js chunk loads asynchronously and the
 * canvas fades in (1s ease-out) only after its first frames render. With
 * reduced motion, no WebGL, an init failure or a lost context the facade
 * stays inert forever and the CSS sky remains as the silent fallback.
 */
export class SkyCanvasEngine {
  public ready = false;
  public failed = false;

  private renderer: ThreeSkyRenderer | null = null;
  private disposed = false;
  private framesRendered = 0;
  private pointer = { x: -9999, y: -9999, active: false };

  constructor(private canvas: HTMLCanvasElement) {
    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.failed = reducedMotion || !SkyCanvasEngine.hasWebGL();

    this.canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      this.failed = true;
      this.ready = false;
      this.canvas.classList.remove('is-ready');
      this.renderer?.dispose();
      this.renderer = null;
    });

    if (!this.failed) {
      void this.init();
    }
  }

  private static hasWebGL(): boolean {
    try {
      const probe = document.createElement('canvas');
      return Boolean(
        window.WebGLRenderingContext &&
          (probe.getContext('webgl2') || probe.getContext('webgl')),
      );
    } catch {
      return false;
    }
  }

  private async init(): Promise<void> {
    try {
      const mod = await import('./three/skyRenderer');
      if (this.disposed || this.failed) return;
      this.renderer = new mod.ThreeSkyRenderer(this.canvas);
    } catch {
      this.failed = true;
      this.renderer = null;
    }
  }

  /** Kept for API compatibility; the Three.js renderer self-sizes per frame. */
  public resize(): void {}

  public setPointer(x: number, y: number, active = true): void {
    this.pointer.x = x;
    this.pointer.y = y;
    this.pointer.active = active;
  }

  public clearPointer(): void {
    this.pointer.active = false;
  }

  public triggerLightning(targetX?: number): void {
    this.renderer?.triggerLightning(targetX);
  }

  public render(rawDt: number, state: SkyRenderState): void {
    if (this.failed || this.disposed || !this.renderer) return;
    if (document.visibilityState === 'hidden') return;
    this.renderer.render(rawDt, state, this.pointer);
    this.framesRendered += 1;
    if (!this.ready && this.framesRendered >= 3) {
      this.ready = true;
      this.canvas.classList.add('is-ready');
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.renderer?.dispose();
    this.renderer = null;
    this.canvas.classList.remove('is-ready');
  }
}
