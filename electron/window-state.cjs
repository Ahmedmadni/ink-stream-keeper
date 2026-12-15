"use strict";

/**
 * Persisted desktop window geometry.
 *
 * The saved state is untrusted input on the next launch (hand-edited file,
 * disconnected monitor, changed resolution), so every value is validated and
 * the restored bounds must intersect a current display work area. Anything
 * invalid falls back to the default size centered by Electron.
 */

const DEFAULT_BOUNDS = { width: 1280, height: 820 };
const MIN_WIDTH = 380;
const MIN_HEIGHT = 600;
const MAX_DIMENSION = 16384;

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function sanitizeWindowState(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const { x, y, width, height, maximized } = raw;
  if (![x, y, width, height].every(isFiniteNumber)) return null;
  if (width < MIN_WIDTH || height < MIN_HEIGHT) return null;
  if (width > MAX_DIMENSION || height > MAX_DIMENSION) return null;
  if (Math.abs(x) > MAX_DIMENSION || Math.abs(y) > MAX_DIMENSION) return null;
  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(width),
    height: Math.round(height),
    maximized: maximized === true,
  };
}

function intersectsWorkArea(bounds, workArea) {
  return (
    bounds.x < workArea.x + workArea.width &&
    bounds.x + bounds.width > workArea.x &&
    bounds.y < workArea.y + workArea.height &&
    bounds.y + bounds.height > workArea.y
  );
}

/**
 * Resolve the BrowserWindow options for a saved state against the current
 * displays. Returns default size (no position) when the state is missing,
 * invalid, or entirely off-screen.
 */
function resolveWindowOptions(raw, workAreas) {
  const state = sanitizeWindowState(raw);
  if (!state || !Array.isArray(workAreas) || workAreas.length === 0) {
    return { ...DEFAULT_BOUNDS, maximized: false };
  }
  const visible = workAreas.some(
    (area) =>
      area &&
      [area.x, area.y, area.width, area.height].every(isFiniteNumber) &&
      intersectsWorkArea(state, area),
  );
  if (!visible) return { ...DEFAULT_BOUNDS, maximized: false };
  return state;
}

/** Snapshot to persist; normal bounds keep the pre-maximize geometry. */
function captureWindowState(normalBounds, maximized) {
  const state = sanitizeWindowState({ ...normalBounds, maximized });
  return state;
}

module.exports = {
  DEFAULT_BOUNDS,
  MIN_WIDTH,
  MIN_HEIGHT,
  sanitizeWindowState,
  resolveWindowOptions,
  captureWindowState,
};
