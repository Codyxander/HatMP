// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander


export type DeviceType = 'mobile' | 'laptop' | 'desktop' | 'ultrawide' | 'wide';

export interface ResponsiveManagerOptions {
  breakpoints?: Partial<Record<DeviceType, number>>;
  debug?: boolean;
}

export interface DeviceCallbackPayload {
  width: number;
  height: number;
  currentDevice: DeviceType | '';
  oldDevice?: string;
  newDevice?: DeviceType;
}

type DeviceCallback = (payload: DeviceCallbackPayload) => void;
type CancellableHandler = (() => void) & { cancel: () => void };
type CalcMode = 'fill' | 'contain' | 'cover';

const MOBILE_MAX_WIDTH_PX = 768;
const LAPTOP_MAX_WIDTH_PX = 1280;
const DESKTOP_MAX_WIDTH_PX = 1920;
const ULTRAWIDE_MAX_WIDTH_PX = 2560;
const WIDE_MAX_WIDTH_PX = 3440;

export const DEFAULT_BREAKPOINTS: Record<DeviceType, number> = {
  mobile: MOBILE_MAX_WIDTH_PX,
  laptop: LAPTOP_MAX_WIDTH_PX,
  desktop: DESKTOP_MAX_WIDTH_PX,
  ultrawide: ULTRAWIDE_MAX_WIDTH_PX,
  wide: WIDE_MAX_WIDTH_PX,
};

const RESIZE_DEBOUNCE_MS = 150;
const RATIO_WIDTH = 16;
const RATIO_HEIGHT = 9;
const DEFAULT_RATIO = RATIO_WIDTH / RATIO_HEIGHT;
const DEFAULT_FONT_SIZE = 16;
const DEFAULT_GRID_COLUMNS = 3;

const FONT_SCALE_MOBILE = 0.75;
const FONT_SCALE_LAPTOP = 0.8;
const FONT_SCALE_DESKTOP = 1;
const FONT_SCALE_ULTRAWIDE = 1.15;
const FONT_SCALE_WIDE = 1.3;
const FONT_SCALE = {
  mobile: FONT_SCALE_MOBILE,
  laptop: FONT_SCALE_LAPTOP,
  desktop: FONT_SCALE_DESKTOP,
  ultrawide: FONT_SCALE_ULTRAWIDE,
  wide: FONT_SCALE_WIDE,
} as const;

/**
 * Sets the overlay's message as a `<strong>` element built via textContent,
 * rather than innerHTML, so the string is never parsed as markup.
 */
function setOverlayMessage(overlay: HTMLElement, message: string): void {
  const strong = document.createElement('strong');
  strong.textContent = message;
  overlay.replaceChildren(strong);
}

/**
 * Native `resize` events fire on every pixel during a window drag, far more
 * often than `detectDevice()`'s DOM writes need to run — this collapses a
 * burst into one trailing call. `.cancel()` lets `destroy()` drop a pending
 * call instead of it firing on a torn-down instance.
 */
function debounce(fn: () => void, delay: number): CancellableHandler {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const debounced = (): void => {
    clearTimeout(timer);
    timer = setTimeout(fn, delay);
  };
  debounced.cancel = (): void => {
    clearTimeout(timer);
  };
  return debounced;
}

export class ResponsiveManager {
  readonly #breakpoints: Record<DeviceType, number>;
  readonly #callbacks: Map<DeviceType, DeviceCallback[]>;
  readonly #debug: boolean;
  readonly #resizeHandler: CancellableHandler;
  readonly #orientationHandler: () => void;
  #landscapeOverlay: HTMLElement | null = null;
  #warningEnabled = false;

  currentDevice: DeviceType | '' = '';

  constructor(options: ResponsiveManagerOptions = {}) {
    this.#breakpoints = { ...DEFAULT_BREAKPOINTS, ...options.breakpoints };
    this.#debug = options.debug ?? false;
    this.#callbacks = new Map(
      (Object.keys(this.#breakpoints) as DeviceType[]).map((k): [DeviceType, DeviceCallback[]] => [k, []]),
    );

    if (this.#isAppleDevice()) {
      document.body.classList.add('device-apple');
    }

    this.#resizeHandler = debounce(() => {
      this.detectDevice();
    }, RESIZE_DEBOUNCE_MS);
    this.#orientationHandler = () => {
      this.detectDevice();
    };
    addEventListener('resize', this.#resizeHandler);
    addEventListener('orientationchange', this.#orientationHandler);

    this.detectDevice(true);
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  #updateLandscapeWarning(): void {
    if (this.#landscapeOverlay) {
      // Also hides an overlay that was shown before the warning got disabled.
      this.#landscapeOverlay.style.display =
        this.#warningEnabled && this.isMobile() && this.isPortrait() ? 'flex' : 'none';
    }
  }

  #isMobileDevice(): boolean {
    return Math.min(screen.width, screen.height) < this.#breakpoints.mobile;
  }

  #isAppleDevice(): boolean {
    const ua = navigator.userAgent;
    // Accepts a user agent that names an iPhone or an iPad.
    // Matches: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)"; rejects: "Mozilla/5.0 (Windows NT 10.0)".
    // Tester: https://regex101.com/?regex=iPhone%7CiPad&testString=Mozilla%2F5.0%20(iPhone%3B%20CPU%20iPhone%20OS%2017_0)
    if (/iPhone|iPad/.test(ua)) return true;
    // Accepts the desktop-class user agent that iPadOS sends (it says "Macintosh"; touch points tell it from a Mac).
    // Matches: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"; rejects: "Mozilla/5.0 (X11; Linux x86_64)".
    // Tester: https://regex101.com/?regex=Macintosh&testString=Mozilla%2F5.0%20(Macintosh%3B%20Intel%20Mac%20OS%20X%2010_15_7)
    if (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) return true;
    return false;
  }

  #calcDimensions(vw: number, vh: number, targetRatio: number, mode: CalcMode): { width: number; height: number } {
    if (mode === 'fill') return { width: vw, height: vh };
    const viewportRatio = vw / vh;
    const useHeight = mode === 'contain' ? viewportRatio > targetRatio : viewportRatio < targetRatio;
    return useHeight
      ? { width: Math.round(vh * targetRatio), height: vh }
      : { width: vw, height: Math.round(vw / targetRatio) };
  }

  #determineDevice(): DeviceType {
    if (this.#isMobileDevice()) return 'mobile';
    const w = innerWidth;
    if (w < this.#breakpoints.laptop) return 'laptop';
    if (w <= this.#breakpoints.desktop) return 'desktop';
    if (w >= this.#breakpoints.wide) return 'wide';
    return 'ultrawide';
  }

  // ── Public API ─────────────────────────────────────────────────────────────

  detectDevice(isInitialDetection = false): void {
    const newDevice = this.#determineDevice();
    const oldDevice = this.currentDevice;

    this.#updateLandscapeWarning();

    if (newDevice !== oldDevice) {
      if (oldDevice) document.body.classList.remove(`device-${oldDevice}`);
      document.body.classList.add(`device-${newDevice}`);
      this.currentDevice = newDevice;

      if (this.#debug) console.log(`Device changed: ${oldDevice || 'none'} -> ${newDevice}`);

      this.executeCallbacks(newDevice, { oldDevice, newDevice });
    } else if (isInitialDetection) {
      if (this.#debug) console.log(`Initial device detected: ${newDevice}`);
      this.executeCallbacks(newDevice, { oldDevice: '', newDevice });
    }
  }

  on(deviceType: DeviceType, callback: DeviceCallback): void {
    if (typeof callback !== 'function') {
      console.error('Callback must be a function');
      return;
    }
    const cbs = this.#callbacks.get(deviceType);
    if (!cbs) {
      console.warn(
        `Unknown device type: ${deviceType}. Valid types: ${[...this.#callbacks.keys()].join(', ')}`,
      );
      return;
    }
    cbs.push(callback);
  }

  off(deviceType: DeviceType, callback: DeviceCallback): void {
    if (typeof callback !== 'function') {
      console.error('Callback must be a function');
      return;
    }
    const cbs = this.#callbacks.get(deviceType);
    if (!cbs) return;
    const idx = cbs.indexOf(callback);
    if (idx !== -1) cbs.splice(idx, 1);
  }

  executeCallbacks(deviceType: DeviceType, extra: { oldDevice?: string; newDevice?: DeviceType } = {}): void {
    const cbs = this.#callbacks.get(deviceType);
    if (!cbs) return;
    const payload: DeviceCallbackPayload = {
      width: innerWidth,
      height: innerHeight,
      currentDevice: this.currentDevice,
      ...extra,
    };
    cbs.forEach((cb) => {
      try {
        cb(payload);
      } catch (err) {
        console.error('Callback error:', err);
      }
    });
  }

  /**
   * The '' sentinel only exists before the constructor's initial
   * detectDevice() call completes; by the time an instance is reachable
   * from outside, currentDevice always holds a real DeviceType.
   */
  getDevice(): DeviceType {
    return this.currentDevice as DeviceType;
  }

  isMobile(): boolean {
    return this.currentDevice === 'mobile';
  }

  getViewport(): { width: number; height: number; orientation: 'portrait' | 'landscape' } {
    return {
      width: innerWidth,
      height: innerHeight,
      orientation: innerHeight > innerWidth ? 'portrait' : 'landscape',
    };
  }

  isPortrait(): boolean {
    return innerHeight > innerWidth;
  }

  getOptimalRatio(): number {
    return innerWidth / innerHeight;
  }

  adaptFontSize(baseSize: number): void {
    const isValid = typeof baseSize === 'number' && baseSize > 0 && Number.isFinite(baseSize);
    if (!isValid) console.error('Invalid baseSize: must be a positive finite number');
    const size = isValid ? baseSize : DEFAULT_FONT_SIZE;

    let scale: number;
    if (this.#isMobileDevice()) scale = FONT_SCALE.mobile;
    else if (innerWidth < this.#breakpoints.laptop) scale = FONT_SCALE.laptop;
    else if (innerWidth <= this.#breakpoints.desktop) scale = FONT_SCALE.desktop;
    else if (innerWidth < this.#breakpoints.ultrawide) scale = FONT_SCALE.ultrawide;
    else scale = FONT_SCALE.wide;

    document.documentElement.style.fontSize = `${size * scale}px`;
  }

  adaptContainerToRatio(
    container: HTMLElement | string | null | undefined,
    options: { ratio?: number; mode?: CalcMode; center?: boolean } = {},
  ): { width: number; height: number; ratio: number } | null {
    if (container === null || container === undefined) {
      console.error('adaptContainerToRatio: container element is required');
      return null;
    }

    let element: HTMLElement | null;
    if (typeof container === 'string') {
      try {
        element = document.querySelector<HTMLElement>(container);
      } catch (err) {
        console.error('adaptContainerToRatio: invalid selector', container, err);
        return null;
      }
      if (!element) {
        console.error(`adaptContainerToRatio: no element found for selector "${container}"`);
        return null;
      }
    } else {
      element = container;
    }

    const vw = innerWidth;
    const vh = innerHeight;
    if (vw === 0 || vh === 0) {
      console.warn('adaptContainerToRatio: viewport has zero dimensions');
      return null;
    }

    const targetRatio = options.ratio ?? DEFAULT_RATIO;
    const mode = options.mode ?? 'contain';
    const center = options.center !== false;

    const { width, height } = this.#calcDimensions(vw, vh, targetRatio, mode);

    element.style.setProperty('width', `${width}px`);
    element.style.setProperty('height', `${height}px`);
    element.style.setProperty('transform', center ? 'translate(-50%, -50%)' : '');

    return { width, height, ratio: width / height };
  }

  enforceLandscape({
    showWarning = false,
    message = 'Please rotate your device to landscape mode.',
  }: { showWarning?: boolean; message?: string } = {}): void {
    this.#warningEnabled = showWarning;
    if (!this.isMobile() || !showWarning) {
      this.#updateLandscapeWarning();
      return;
    }

    let overlay = document.getElementById('landscape-warning');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'landscape-warning';
      overlay.setAttribute('role', 'alert');
      setOverlayMessage(overlay, message);
      document.body.appendChild(overlay);
    } else if (message) {
      setOverlayMessage(overlay, message);
    }

    this.#landscapeOverlay = overlay;
    this.#updateLandscapeWarning();
  }

  destroy(): void {
    this.#resizeHandler.cancel();
    removeEventListener('resize', this.#resizeHandler);
    removeEventListener('orientationchange', this.#orientationHandler);

    this.#landscapeOverlay?.remove();
    this.#landscapeOverlay = null;

    document.body.classList.remove('device-apple');

    [...this.#callbacks.keys()].forEach((key) => this.#callbacks.set(key, []));
  }
}

// ── Static utilities ───────────────────────────────────────────────────────────

export class ResponsiveUtils {
  static showOnDevice(
    element: HTMLElement | null | undefined,
    devices: DeviceType[],
    instance?: ResponsiveManager,
  ): void {
    if (!element) {
      console.error('showOnDevice: element is required');
      return;
    }
    if (!Array.isArray(devices)) {
      console.error('showOnDevice: devices must be an array');
      return;
    }
    const inst = instance ?? getDefaultInstance();
    element.style.setProperty('display', devices.includes(inst.getDevice()) ? '' : 'none');
  }

  static loadResponsiveImage(
    img: HTMLImageElement | null | undefined,
    sources: Partial<Record<DeviceType, string>>,
    instance?: ResponsiveManager,
  ): void {
    if (!img) {
      console.error('loadResponsiveImage: img is required');
      return;
    }
    const inst = instance ?? getDefaultInstance();
    const device = inst.getDevice();
    // device comes from #determineDevice(): a closed internal set
    // ('mobile'|'laptop'|'desktop'|'ultrawide'|'wide'), never user input.

    // eslint-disable-next-line security/detect-object-injection -- `device` is a closed DeviceType union
    const src = sources[device] ?? sources.desktop;
    if (src) img.setAttribute('src', src);
  }

  static adaptGrid(
    container: HTMLElement | null | undefined,
    columns: Partial<Record<DeviceType, number>>,
    instance?: ResponsiveManager,
  ): void {
    if (!container) {
      console.error('adaptGrid: container is required');
      return;
    }
    const inst = instance ?? getDefaultInstance();
    const device = inst.getDevice();
    // device comes from #determineDevice(): a closed internal set, never user input.

    // eslint-disable-next-line security/detect-object-injection -- `device` is a closed DeviceType union
    const cols = columns[device] ?? columns.desktop ?? DEFAULT_GRID_COLUMNS;
    container.style.setProperty('grid-template-columns', `repeat(${cols}, 1fr)`);
  }
}

// ── Singleton ──────────────────────────────────────────────────────────────────

let defaultInstance: ResponsiveManager | null = null;

export function createResponsiveManager(options?: ResponsiveManagerOptions): ResponsiveManager {
  return new ResponsiveManager(options);
}

export function getDefaultInstance(): ResponsiveManager {
  defaultInstance ??= new ResponsiveManager();
  return defaultInstance;
}

export function resetDefaultInstance(callDestroy = true): void {
  if (defaultInstance && callDestroy) {
    defaultInstance.destroy();
  }
  defaultInstance = null;
}

export function hasDefaultInstance(): boolean {
  return defaultInstance !== null;
}
