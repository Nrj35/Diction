// Android Chrome SpeechRecognition Controller (en-IN, dedup filter, exponential backoff, permission recovery).
// NEVER runs simultaneously with MediaRecorder.

import { SpeechDeltaFilter } from './matcher.js';

export function isSpeechRecognitionSupported() {
  if (typeof window === 'undefined') return false;
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export class SpeechRecognitionController {
  /**
   * @param {{
   *   onWords?: (words: string[], rawFinalSegments: string[], interimText: string) => void,
   *   onStatus?: (status: 'listening' | 'reconnecting' | 'paused') => void,
   *   onPermissionDenied?: () => void,
   *   onAutoPause?: (reason: string) => void,
   * }} callbacks
   */
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.recognition = null;
    this.deltaFilter = new SpeechDeltaFilter();
    this.isActive = false;
    this.restartTimer = null;
    this.consecutiveErrors = 0;
  }

  start() {
    if (!isSpeechRecognitionSupported()) {
      this.callbacks.onAutoPause?.('Speech recognition is not supported on this browser.');
      return false;
    }

    this.stop();
    this.isActive = true;
    this.consecutiveErrors = 0;
    this.deltaFilter.reset();
    this._spawnInstance();
    return true;
  }

  stop() {
    this.isActive = false;
    if (this.restartTimer !== null) {
      window.clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    if (this.recognition) {
      const rec = this.recognition;
      this.recognition = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      rec.onstart = null;
      try {
        rec.abort();
      } catch {
        try {
          rec.stop();
        } catch {
          // Ignore
        }
      }
    }
    this.callbacks.onStatus?.('paused');
  }

  _spawnInstance() {
    if (!this.isActive) return;

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) return;

    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    this.recognition = rec;
    // Reset per-instance resultIndex & finalizedIndices while preserving recentTail echo buffer
    this.deltaFilter.resetInstanceState();

    rec.onstart = () => {
      if (!this.isActive || this.recognition !== rec) return;
      this.callbacks.onStatus?.('listening');
    };

    rec.onresult = (event) => {
      if (!this.isActive || this.recognition !== rec) return;
      this.consecutiveErrors = 0;
      this.callbacks.onStatus?.('listening');

      const { newWords, finalTextSegments, interimText } = this.deltaFilter.ingest(event);
      this.callbacks.onWords?.(newWords, finalTextSegments, interimText);
    };

    rec.onerror = (event) => {
      if (!this.isActive || this.recognition !== rec) return;
      const errCode = event?.error || 'unknown';

      if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
        this.stop();
        this.callbacks.onPermissionDenied?.();
        return;
      }

      if (errCode === 'no-speech' || errCode === 'network' || errCode === 'aborted') {
        this.consecutiveErrors += 1;
        if (this.consecutiveErrors >= 3) {
          this.stop();
          const reason =
            errCode === 'network'
              ? 'Connection interrupted — tap to resume'
              : 'No voice detected — tap to resume';
          this.callbacks.onAutoPause?.(reason);
          return;
        }
        this.callbacks.onStatus?.('reconnecting');
      }
    };

    rec.onend = () => {
      if (!this.isActive || this.recognition !== rec) return;
      this.recognition = null;

      const delayMs =
        this.consecutiveErrors === 0
          ? 300
          : this.consecutiveErrors === 1
            ? 1000
            : 2000;

      if (this.consecutiveErrors > 0) {
        this.callbacks.onStatus?.('reconnecting');
      }

      this.restartTimer = window.setTimeout(() => {
        this.restartTimer = null;
        if (this.isActive) {
          this._spawnInstance();
        }
      }, delayMs);
    };

    try {
      rec.start();
    } catch {
      this.consecutiveErrors += 1;
      if (this.consecutiveErrors >= 3) {
        this.stop();
        this.callbacks.onAutoPause?.('Microphone busy — tap to resume');
      } else {
        this.callbacks.onStatus?.('reconnecting');
        this.restartTimer = window.setTimeout(() => {
          this.restartTimer = null;
          if (this.isActive) this._spawnInstance();
        }, 1000);
      }
    }
  }
}
