export const ZOOM_MIN = 1;
export const ZOOM_MAX = 4;
export const ZOOM_STEP = 0.5;
export const WHEEL_ZOOM_STEP = 0.25;
export const DOUBLE_CLICK_ZOOM = 2;

export interface PanOffset {
  x: number;
  y: number;
}

export interface ViewportDimensions {
  width: number;
  height: number;
}

/**
 * Clamps a zoom scale factor within [min, max] rounded to 2 decimal places.
 */
export function clampZoomScale(
  scale: number,
  min: number = ZOOM_MIN,
  max: number = ZOOM_MAX
): number {
  if (!Number.isFinite(scale)) return min;
  const clamped = Math.max(min, Math.min(max, scale));
  return Number(clamped.toFixed(2));
}

/**
 * Computes the next zoom scale for button or wheel step interactions.
 */
export function computeStepZoom(
  currentScale: number,
  direction: 'in' | 'out',
  step: number = ZOOM_STEP
): number {
  const delta = direction === 'in' ? step : -step;
  return clampZoomScale(currentScale + delta);
}

/**
 * Computes the new zoom scale from a two-finger pinch gesture.
 */
export function computePinchZoom(
  startScale: number,
  startDistance: number,
  currentDistance: number
): number {
  if (!Number.isFinite(startDistance) || startDistance <= 0 || !Number.isFinite(currentDistance)) {
    return clampZoomScale(startScale);
  }
  const ratio = currentDistance / startDistance;
  return clampZoomScale(startScale * ratio);
}

/**
 * Toggles between 1x fit and 2x zoom for double-click interactions.
 */
export function getNextDoubleClickZoom(currentScale: number): number {
  return currentScale <= ZOOM_MIN + 0.05 ? DOUBLE_CLICK_ZOOM : ZOOM_MIN;
}

/**
 * Clamps pan offsets so the scaled photograph remains inside its viewing container.
 */
export function clampPanOffset(
  offset: PanOffset,
  scale: number,
  container: ViewportDimensions
): PanOffset {
  if (!Number.isFinite(scale) || scale <= ZOOM_MIN) {
    return { x: 0, y: 0 };
  }
  const width = Math.max(0, Number(container.width) || 0);
  const height = Math.max(0, Number(container.height) || 0);
  const maxX = Math.max(0, (width * (scale - 1)) / 2);
  const maxY = Math.max(0, (height * (scale - 1)) / 2);

  const rawX = Number.isFinite(offset.x) ? offset.x : 0;
  const rawY = Number.isFinite(offset.y) ? offset.y : 0;

  return {
    x: Math.max(-maxX, Math.min(maxX, Math.round(rawX * 10) / 10)),
    y: Math.max(-maxY, Math.min(maxY, Math.round(rawY * 10) / 10))
  };
}
