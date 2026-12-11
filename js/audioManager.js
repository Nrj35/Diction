// RAM-Only Audio Manager (MediaRecorder + Blob URL lifecycle), Natural TTS Engine & Wake Lock.
// STRICT POLICY: Never upload audio, never write audio to localStorage or IndexedDB.

let cachedVoices = [];
let activeUtterance = null;
let activeSessionToken = 0;
let preferredVoiceURI = '';

const ROBOTIC_VOICE_PATTERNS = [
  /espeak/i,
  /compact/i,
  /pico/i,
  /flite/i,
  /festival/i,
  /eloquence/i,
  /robot/i,
  /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|organ|trinoids|whisper|zarvox)\b/i,
];

const PREMIUM_VOICE_PATTERNS = [
  /natural/i,
  /neural/i,
  /wavenet/i,
  /studio/i,
  /enhanced/i,
  /premium/i,
  /online/i,
  /google us english/i,
  /google uk english/i,
  /\b(aria|jenny|guy|sonia|libby|neerja|prabhat|samantha|daniel|rishi|veena|karen|moira|tessa|ava|allison|serena)\b/i,
];

function loadVoices() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  try {
    const voices = window.speechSynthesis.getVoices();
    if (voices && voices.length > 0) {
      cachedVoices = voices;
    }
  } catch {
    // Ignore browser quirks
  }
  return cachedVoices;
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  loadVoices();
  window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
}

/**
 * Wait briefly for Android Chrome speechSynthesis voices to populate asynchronously.
 * @param {number} [timeoutMs]
 * @returns {Promise<SpeechSynthesisVoice[]>}
 */
export function waitForVoices(timeoutMs = 700) {
  const immediate = loadVoices();
  if (immediate.length > 0) return Promise.resolve(immediate);
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return Promise.resolve([]);
  }

  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      window.speechSynthesis.removeEventListener?.('voiceschanged', onChanged);
      window.clearInterval(poll);
      window.clearTimeout(timer);
      resolve(loadVoices());
    };
    const onChanged = () => {
      if (loadVoices().length > 0) done();
    };
    window.speechSynthesis.addEventListener?.('voiceschanged', onChanged);
    const poll = window.setInterval(() => {
      if (loadVoices().length > 0) done();
    }, 80);
    const timer = window.setTimeout(done, timeoutMs);
  });
}

/**
 * Score a SpeechSynthesisVoice-like object for natural human clarity.
 * Pure & deterministic so it can be unit-tested cleanly.
 *
 * @param {{ name?: string, voiceURI?: string, lang?: string, localService?: boolean, default?: boolean }} voice
 * @param {{ isOnline?: boolean }} [options]
 * @returns {number}
 */
export function scoreEnglishVoice(voice, options = {}) {
  const isOnline = options.isOnline !== false;
  const lang = String(voice?.lang || '').toLowerCase().replace('_', '-');
  if (!lang.startsWith('en')) return -9999;

  const name = String(voice?.name || '');
  const uri = String(voice?.voiceURI || '');
  const combined = `${name} ${uri}`;

  let score = 0;

  if (ROBOTIC_VOICE_PATTERNS.some((rx) => rx.test(combined))) {
    score -= 200;
  }

  if (PREMIUM_VOICE_PATTERNS.some((rx) => rx.test(combined))) {
    score += 110;
  }

  const isNetworkVoice = /-network\b/i.test(combined) || voice?.localService === false;
  if (isOnline) {
    if (isNetworkVoice) score += 70;
    else score += 10;
  } else {
    if (voice?.localService === true && !/-network\b/i.test(combined)) {
      score += 80;
    } else {
      score -= 120;
    }
  }

  if (lang === 'en-us') score += 28;
  else if (lang === 'en-gb') score += 26;
  else if (lang === 'en-in') score += 24;
  else if (lang === 'en-au') score += 20;
  else score += 10;

  if (/google/i.test(combined)) score += 18;

  if (/\b(tpf|tpd|tpc|gba|gbb|end|ene|iob|sfg)\b/i.test(combined)) {
    score += 15;
  }

  return score;
}

/**
 * Rank all English voices from most natural to least natural.
 * @param {Array<{ name?: string, voiceURI?: string, lang?: string, localService?: boolean }>} voices
 * @param {{ isOnline?: boolean }} [options]
 */
export function rankEnglishVoices(voices, options = {}) {
  if (!Array.isArray(voices)) return [];
  const english = voices.filter((v) =>
    String(v?.lang || '')
      .toLowerCase()
      .replace('_', '-')
      .startsWith('en')
  );
  return [...english].sort((a, b) => scoreEnglishVoice(b, options) - scoreEnglishVoice(a, options));
}

/**
 * Format an internal SpeechSynthesisVoice into a clean, human-readable label.
 *
 * @param {{ name?: string, voiceURI?: string, lang?: string, localService?: boolean } | null} voice
 * @param {number} [indexHint]
 * @returns {string}
 */
export function formatVoiceLabel(voice, indexHint = 0) {
  if (!voice) return 'Auto (Best Natural Voice)';

  const lang = String(voice.lang || '').toLowerCase().replace('_', '-');
  const regionMap = {
    'en-us': 'English (US)',
    'en-gb': 'English (UK)',
    'en-in': 'English (India)',
    'en-au': 'English (Australia)',
    'en-ca': 'English (Canada)',
    'en-ie': 'English (Ireland)',
  };
  const region = regionMap[lang] || 'English';

  const rawName = String(voice.name || '').trim();
  const uri = String(voice.voiceURI || '');
  const isHd =
    /-network\b/i.test(`${rawName} ${uri}`) ||
    /natural|neural|wavenet|studio|enhanced|premium|online/i.test(`${rawName} ${uri}`) ||
    voice.localService === false;

  const looksLikeRawId =
    !rawName ||
    /^[a-z]{2}[-_][a-z]{2}[-_]x[-_]/i.test(rawName) ||
    /^android/i.test(rawName);

  if (!looksLikeRawId) {
    const cleaned = rawName
      .replace(/\s*\(Natural\)\s*/i, ' ')
      .replace(/\s*Online\s*/i, ' ')
      .replace(/\s*-\s*English.*$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    return `${cleaned}${isHd ? ' · HD' : ''}`;
  }

  const variantTag = indexHint > 0 ? ` ${indexHint + 1}` : '';
  return `${region}${variantTag}${isHd ? ' · Natural HD' : ' · Local'}`;
}

/**
 * Normalize text before passing to SpeechSynthesis so contractions, symbols, and punctuation
 * sound smooth and never get spelled out or clipped.
 * @param {string} text
 * @returns {string}
 */
export function normalizeTextForSpeech(text) {
  if (typeof text !== 'string') return '';
  return text
    .replace(/[\u2018\u2019\u201A\u201B`]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2013\u2014]/g, ', ')
    .replace(/\s*&\s*/g, ' and ')
    .replace(/[•▪◦‣]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function setPreferredVoiceURI(uri) {
  preferredVoiceURI = typeof uri === 'string' ? uri : '';
}

export function getPreferredVoiceURI() {
  return preferredVoiceURI;
}

export function getRankedAvailableEnglishVoices() {
  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
  return rankEnglishVoices(loadVoices(), { isOnline });
}

function pickBestEnglishVoice(voicesOverride = null) {
  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
  const all = voicesOverride || loadVoices();
  const ranked = rankEnglishVoices(all, { isOnline });
  if (ranked.length === 0) return null;

  if (preferredVoiceURI) {
    const preferred = ranked.find(
      (v) => v.voiceURI === preferredVoiceURI || v.name === preferredVoiceURI
    );
    if (preferred) {
      const isNetworkOnly =
        /-network\b/i.test(`${preferred.name} ${preferred.voiceURI}`) ||
        preferred.localService === false;
      if (isOnline || !isNetworkOnly) {
        return preferred;
      }
    }
  }

  return ranked[0];
}

export function getActiveVoiceDisplayName() {
  const voice = pickBestEnglishVoice();
  if (!voice) return 'Auto (Natural)';
  return formatVoiceLabel(voice, 0);
}

export function createSessionToken() {
  activeSessionToken += 1;
  return activeSessionToken;
}

export function getActiveSessionToken() {
  return activeSessionToken;
}

export function invalidateSessionToken() {
  activeSessionToken += 1;
  cancelSpeechSynthesis();
  return activeSessionToken;
}

export function cancelSpeechSynthesis() {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore browser quirks
    }
  }
  activeUtterance = null;
}

/**
 * Speak a single word or short preview sentence cleanly with Android Chrome cancel-settle guard.
 * @param {string} wordOrPhrase
 * @param {{ rate?: number, voiceURI?: string }} [options]
 */
export async function speakSingleWord(wordOrPhrase, options = {}) {
  const cleanText = normalizeTextForSpeech(wordOrPhrase).replace(/^[.,!?;:]+|[.,!?;:]+$/g, '');
  if (!cleanText || typeof window === 'undefined' || !('speechSynthesis' in window)) return;

  const voices = await waitForVoices(500);
  cancelSpeechSynthesis();

  await new Promise((r) => window.setTimeout(r, 60));

  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
  const ranked = rankEnglishVoices(voices, { isOnline });
  let voice = null;
  if (options.voiceURI) {
    voice = ranked.find((v) => v.voiceURI === options.voiceURI || v.name === options.voiceURI) || null;
  }
  if (!voice) {
    voice = pickBestEnglishVoice(voices);
  }

  const u = new SpeechSynthesisUtterance(cleanText);
  if (voice) {
    u.voice = voice;
    u.lang = voice.lang;
  } else {
    u.lang = 'en-US';
  }
  u.rate = typeof options.rate === 'number' ? options.rate : 0.88;
  u.pitch = 1.0;
  u.volume = 1.0;
  activeUtterance = u;

  u.onend = () => {
    if (activeUtterance === u) activeUtterance = null;
  };
  u.onerror = () => {
    if (activeUtterance === u) activeUtterance = null;
  };

  try {
    window.speechSynthesis.speak(u);
  } catch {
    activeUtterance = null;
  }
}

/**
 * Speak a sentence inside a guarded Shadowing session.
 * Checks activeSessionToken inside every callback and enforces a generous safety timeout.
 *
 * @param {string} text
 * @param {{ rate?: number, sessionToken: number, onTimeoutToast?: (msg: string) => void }} options
 * @returns {Promise<'done' | 'timeout' | 'cancelled'>}
 */
export async function speakSentenceGuarded(text, options) {
  const { rate = 0.85, sessionToken, onTimeoutToast } = options;

  if (sessionToken !== activeSessionToken) {
    return 'cancelled';
  }

  const cleanText = normalizeTextForSpeech(text);
  const wordCount = Math.max(1, cleanText.split(/\s+/).filter(Boolean).length);
  const safetyMs = Math.max(5000, wordCount * 900 + 2500);

  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    if (onTimeoutToast) onTimeoutToast('Speech voice unavailable — moving on');
    await new Promise((r) => window.setTimeout(r, 900));
    return sessionToken === activeSessionToken ? 'timeout' : 'cancelled';
  }

  const voices = await waitForVoices(600);
  if (sessionToken !== activeSessionToken) return 'cancelled';

  cancelSpeechSynthesis();

  await new Promise((r) => window.setTimeout(r, 60));
  if (sessionToken !== activeSessionToken) return 'cancelled';

  return new Promise((resolve) => {
    let settled = false;
    let safetyTimer = null;

    const finish = (outcome) => {
      if (settled) return;
      settled = true;
      if (safetyTimer !== null) {
        window.clearTimeout(safetyTimer);
        safetyTimer = null;
      }
      if (activeUtterance === utterance) {
        activeUtterance = null;
      }
      resolve(outcome);
    };

    const utterance = new SpeechSynthesisUtterance(cleanText);
    const voice = pickBestEnglishVoice(voices);
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    } else {
      utterance.lang = 'en-US';
    }
    utterance.rate = rate;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;

    activeUtterance = utterance;

    utterance.onend = () => {
      if (sessionToken !== activeSessionToken) {
        finish('cancelled');
        return;
      }
      finish('done');
    };

    utterance.onerror = () => {
      if (sessionToken !== activeSessionToken) {
        finish('cancelled');
        return;
      }
      if (onTimeoutToast) onTimeoutToast('Voice playback timed out — moving on');
      finish('timeout');
    };

    safetyTimer = window.setTimeout(() => {
      if (sessionToken !== activeSessionToken) {
        finish('cancelled');
        return;
      }
      cancelSpeechSynthesis();
      if (onTimeoutToast) onTimeoutToast('Voice playback timed out — moving on');
      finish('timeout');
    }, safetyMs);

    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      if (onTimeoutToast) onTimeoutToast('Voice playback timed out — moving on');
      finish('timeout');
    }
  });
}

/**
 * Manages temporary RAM-only audio recordings, MediaStream hardware locks, and playback cleanup.
 */
export class RamAudioManager {
  constructor() {
    /** @type {MediaStream | null} */
    this.activeStream = null;
    /** @type {MediaRecorder | null} */
    this.activeRecorder = null;
    /** @type {Blob[]} */
    this._chunks = [];
    /** @type {Array<{ id: string, label: string, blob: Blob, url: string }>} */
    this.clips = [];
    /** @type {HTMLAudioElement | null} */
    this.audioEl = null;
    this._playingIndex = -1;
    this._playAllMode = false;
    /** @type {(() => void) | null} */
    this._onPlaybackStateChange = null;
  }

  _pickMimeType() {
    if (typeof MediaRecorder === 'undefined') return '';
    const candidates = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/mp4',
      'audio/ogg;codecs=opus',
    ];
    for (const mime of candidates) {
      try {
        if (MediaRecorder.isTypeSupported(mime)) return mime;
      } catch {
        // Ignore
      }
    }
    return '';
  }

  async startRecording() {
    await this.stopRecording({ discard: true });

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const err = new Error('Microphone recording is not supported in this browser.');
      err.name = 'NotSupportedError';
      throw err;
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    this.activeStream = stream;
    this._chunks = [];

    const mimeType = this._pickMimeType();
    const recorder = mimeType
      ? new MediaRecorder(stream, { mimeType })
      : new MediaRecorder(stream);

    this.activeRecorder = recorder;

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        this._chunks.push(ev.data);
      }
    };

    recorder.start(250);
  }

  /**
   * Stop recording AND immediately call track.stop() on ALL MediaStream tracks
   * (critical to prevent Android loudspeaker volume drop before next TTS sentence).
   */
  stopRecording(options = {}) {
    const { label = 'Recording', discard = false } = options;

    return new Promise((resolve) => {
      const recorder = this.activeRecorder;
      const stream = this.activeStream;
      this.activeRecorder = null;
      this.activeStream = null;

      const releaseTracks = () => {
        if (stream) {
          for (const track of stream.getTracks()) {
            try {
              track.stop();
            } catch {
              // Ignore
            }
          }
        }
      };

      if (!recorder || recorder.state === 'inactive') {
        releaseTracks();
        this._chunks = [];
        resolve(null);
        return;
      }

      const finalize = () => {
        releaseTracks();
        const chunks = this._chunks;
        this._chunks = [];

        if (discard || chunks.length === 0) {
          resolve(null);
          return;
        }

        const mime = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunks, { type: mime });
        if (blob.size === 0) {
          resolve(null);
          return;
        }

        const url = URL.createObjectURL(blob);
        const clip = {
          id: `clip_${Date.now()}_${this.clips.length}`,
          label,
          blob,
          url,
        };
        this.clips.push(clip);
        resolve(clip);
      };

      recorder.onstop = finalize;
      recorder.onerror = finalize;

      try {
        recorder.stop();
      } catch {
        finalize();
      }
    });
  }

  forceStopMicSync() {
    if (this.activeRecorder && this.activeRecorder.state !== 'inactive') {
      try {
        this.activeRecorder.onstop = null;
        this.activeRecorder.stop();
      } catch {
        // Ignore
      }
    }
    this.activeRecorder = null;
    if (this.activeStream) {
      for (const track of this.activeStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore
        }
      }
      this.activeStream = null;
    }
    this._chunks = [];
  }

  getClips() {
    return this.clips;
  }

  getPlayingIndex() {
    return this._playingIndex;
  }

  isPlayingAll() {
    return this._playAllMode && this._playingIndex >= 0;
  }

  setPlaybackListener(fn) {
    this._onPlaybackStateChange = fn;
  }

  _notifyPlayback() {
    if (this._onPlaybackStateChange) this._onPlaybackStateChange();
  }

  _ensureAudioElement() {
    if (!this.audioEl) {
      this.audioEl = new Audio();
      this.audioEl.preload = 'auto';
      this.audioEl.addEventListener('ended', () => {
        if (this._playAllMode && this._playingIndex + 1 < this.clips.length) {
          this.playClip(this._playingIndex + 1, true);
        } else {
          this.stopPlayback();
        }
      });
      this.audioEl.addEventListener('error', () => {
        if (this._playingIndex !== -1) {
          this.stopPlayback();
        }
      });
    }
    return this.audioEl;
  }

  playClip(index, continuePlayAll = false) {
    if (index < 0 || index >= this.clips.length) {
      this.stopPlayback();
      return;
    }
    const audio = this._ensureAudioElement();
    if (this._playingIndex === index && !audio.paused && !continuePlayAll) {
      this.stopPlayback();
      return;
    }
    audio.pause();
    audio.src = this.clips[index].url;
    this._playingIndex = index;
    this._playAllMode = continuePlayAll;
    this._notifyPlayback();
    audio.play().catch(() => {
      this.stopPlayback();
    });
  }

  playAll() {
    if (this.clips.length === 0) return;
    if (this._playAllMode && this._playingIndex >= 0) {
      this.stopPlayback();
      return;
    }
    this.playClip(0, true);
  }

  stopPlayback() {
    this._playingIndex = -1;
    this._playAllMode = false;
    if (this.audioEl) {
      try {
        this.audioEl.pause();
        this.audioEl.removeAttribute('src');
        this.audioEl.load();
      } catch {
        // Ignore
      }
    }
    this._notifyPlayback();
  }

  /**
   * COMPLETE RESOURCE CLEANUP (Strict Privacy Policy):
   * 1. Pause and clear <audio> source safely
   * 2. Revoke every active Blob URL
   * 3. Clear Blob references
   * 4. Call track.stop() on any open MediaStream
   */
  wipeAllTemporaryAudio() {
    this.stopPlayback();
    this.forceStopMicSync();
    for (const clip of this.clips) {
      try {
        URL.revokeObjectURL(clip.url);
      } catch {
        // Ignore
      }
      clip.blob = null;
      clip.url = '';
    }
    this.clips = [];
    this._notifyPlayback();
  }
}

/**
 * Best-effort Screen Wake Lock controller (never blocks a session).
 */
export class WakeLockController {
  constructor() {
    this._sentinel = null;
  }

  async acquire() {
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    try {
      this._sentinel = await navigator.wakeLock.request('screen');
      this._sentinel.addEventListener?.('release', () => {
        this._sentinel = null;
      });
    } catch {
      this._sentinel = null;
    }
  }

  async release() {
    if (!this._sentinel) return;
    try {
      await this._sentinel.release();
    } catch {
      // Ignore
    }
    this._sentinel = null;
  }
}
