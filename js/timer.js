// Monotonic performance.now() timer — zero drift across pauses or background throttling.

export class MonotonicTimer {
  /**
   * @param {{ now?: () => number }} [options]
   */
  constructor(options = {}) {
    this._now = options.now || (() => performance.now());
    this.accumulatedActiveMs = 0;
    this.currentSegmentStartMs = null;
    this.isRunning = false;
  }

  start() {
    if (this.isRunning) return;
    this.currentSegmentStartMs = this._now();
    this.isRunning = true;
  }

  pause() {
    if (!this.isRunning) return;
    const now = this._now();
    if (this.currentSegmentStartMs !== null && now >= this.currentSegmentStartMs) {
      this.accumulatedActiveMs += now - this.currentSegmentStartMs;
    }
    this.currentSegmentStartMs = null;
    this.isRunning = false;
  }

  resume() {
    this.start();
  }

  reset() {
    this.accumulatedActiveMs = 0;
    this.currentSegmentStartMs = null;
    this.isRunning = false;
  }

  getElapsedMs() {
    if (!this.isRunning || this.currentSegmentStartMs === null) {
      return this.accumulatedActiveMs;
    }
    const delta = Math.max(0, this._now() - this.currentSegmentStartMs);
    return this.accumulatedActiveMs + delta;
  }

  getElapsedSec() {
    return this.getElapsedMs() / 1000;
  }

  getRemainingMs(totalDurationMs) {
    return Math.max(0, totalDurationMs - this.getElapsedMs());
  }
}

/**
 * Format milliseconds as MM:SS with zero-padding for tabular display.
 * @param {number} ms
 * @returns {string}
 */
export function formatDurationMs(ms) {
  const safeMs = Math.max(0, Math.ceil(ms / 1000) * 1000);
  const totalSec = Math.floor(safeMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Format elapsed seconds as MM:SS.
 * @param {number} seconds
 * @returns {string}
 */
export function formatSeconds(seconds) {
  const totalSec = Math.max(0, Math.round(seconds));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
