// Strict JSON Backup Export & Import Validator (2MB cap, schema enforcement, prototype pollution defense).

export const MAX_BACKUP_BYTES = 2 * 1024 * 1024; // 2 MB

const ALLOWED_TOP_LEVEL_KEYS = new Set(['paragraphs', 'sessions', 'weakWords', 'stats']);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Strip forbidden prototype-pollution keys and ensure plain object.
 * @param {unknown} obj
 * @returns {Record<string, unknown> | null}
 */
function sanitizePlainObject(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const clean = Object.create(null);
  for (const [k, v] of Object.entries(obj)) {
    if (FORBIDDEN_KEYS.has(k)) continue;
    clean[k] = v;
  }
  return clean;
}

function clampString(val, maxLen, fallback = '') {
  if (typeof val !== 'string') return fallback;
  return val.slice(0, maxLen);
}

function clampNumber(val, min, max, fallback = 0) {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function sanitizeStringArray(val, maxItems, maxItemLen) {
  if (!Array.isArray(val)) return [];
  const result = [];
  for (let i = 0; i < val.length && result.length < maxItems; i++) {
    if (typeof val[i] === 'string') {
      const s = val[i].trim().slice(0, maxItemLen);
      if (s) result.push(s);
    }
  }
  return result;
}

function sanitizeId(val, fallbackPrefix, idx) {
  if (typeof val === 'string') {
    const cleaned = val.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
    if (cleaned.length > 0) return cleaned;
  }
  return `${fallbackPrefix}_${Date.now()}_${idx}`;
}

/**
 * Validate and sanitize an uploaded JSON backup string.
 * @param {string} rawJsonString
 * @param {number} [byteLength]
 * @returns {{ ok: true, data: { paragraphs: any[], sessions: any[], weakWords: Record<string, any>, stats: any } } | { ok: false, error: string }}
 */
export function validateBackupJson(rawJsonString, byteLength) {
  if (typeof rawJsonString !== 'string') {
    return { ok: false, error: 'Backup file could not be read as text.' };
  }

  const size = typeof byteLength === 'number' ? byteLength : new TextEncoder().encode(rawJsonString).length;
  if (size > MAX_BACKUP_BYTES) {
    return { ok: false, error: 'Backup file exceeds the 2 MB maximum size limit.' };
  }

  let parsed;
  try {
    parsed = JSON.parse(rawJsonString);
  } catch {
    return { ok: false, error: 'Invalid JSON format. Please choose a valid Diction backup file.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Backup root must be a JSON object.' };
  }

  const rawKeys = Object.keys(parsed);
  if (rawKeys.length === 0) {
    return { ok: false, error: 'Backup file is empty.' };
  }

  for (const key of rawKeys) {
    if (FORBIDDEN_KEYS.has(key)) {
      return { ok: false, error: 'Backup contains disallowed property names.' };
    }
    if (!ALLOWED_TOP_LEVEL_KEYS.has(key)) {
      return {
        ok: false,
        error: `Unexpected top-level field "${key}". Only paragraphs, sessions, weakWords, and stats are allowed.`,
      };
    }
  }

  // 1. Paragraphs
  const paragraphs = [];
  if (parsed.paragraphs !== undefined) {
    if (!Array.isArray(parsed.paragraphs)) {
      return { ok: false, error: '"paragraphs" must be an array.' };
    }
    for (let i = 0; i < Math.min(parsed.paragraphs.length, 500); i++) {
      const item = sanitizePlainObject(parsed.paragraphs[i]);
      if (!item) continue;
      const title = clampString(item.title, 120).trim();
      const text = clampString(item.text, 20000).trim();
      if (!title || !text) continue;
      const type = item.type === 'shadowing' ? 'shadowing' : 'teleprompter';
      const sentences = sanitizeStringArray(item.sentences, 300, 600);
      paragraphs.push({
        id: sanitizeId(item.id, 'para', i),
        schemaVersion: 1,
        title,
        text,
        sentences,
        type,
        createdAt: clampString(item.createdAt, 40, new Date().toISOString()),
      });
    }
  }

  // 2. Sessions
  const sessions = [];
  const validModes = new Set(['shadow', 'teleprompter', 'speak60']);
  if (parsed.sessions !== undefined) {
    if (!Array.isArray(parsed.sessions)) {
      return { ok: false, error: '"sessions" must be an array.' };
    }
    for (let i = 0; i < Math.min(parsed.sessions.length, 1000); i++) {
      const item = sanitizePlainObject(parsed.sessions[i]);
      if (!item) continue;
      const mode = validModes.has(item.mode) ? item.mode : null;
      if (!mode) continue;
      const localDate =
        typeof item.localDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.localDate)
          ? item.localDate
          : new Date().toISOString().slice(0, 10);

      sessions.push({
        id: sanitizeId(item.id, 'sess', i),
        schemaVersion: 1,
        mode,
        sourceId: clampString(item.sourceId, 100),
        sourceTitle: clampString(item.sourceTitle, 140, 'Practice Session'),
        localDate,
        createdAt: clampString(item.createdAt, 40, new Date().toISOString()),
        durationSec: clampNumber(item.durationSec, 0, 7200, 0),
        wordCount: item.wordCount === null ? null : clampNumber(item.wordCount, 0, 50000, 0),
        wpm: item.wpm === null ? null : clampNumber(item.wpm, 0, 600, 0),
        accuracyPct:
          item.accuracyPct === null ? null : clampNumber(item.accuracyPct, 0, 100, 0),
        transcript: clampString(item.transcript, 15000),
        missedWords: sanitizeStringArray(item.missedWords, 300, 64),
        note: clampString(item.note, 500),
      });
    }
  }

  // 3. Weak Words (accept either map or array of records, normalize to sanitized map)
  /** @type {Record<string, any>} */
  const weakWords = {};
  if (parsed.weakWords !== undefined) {
    const rawEntries = Array.isArray(parsed.weakWords)
      ? parsed.weakWords
      : typeof parsed.weakWords === 'object' && parsed.weakWords !== null
        ? Object.values(parsed.weakWords)
        : null;

    if (!rawEntries) {
      return { ok: false, error: '"weakWords" must be an object or array.' };
    }

    for (let i = 0; i < Math.min(rawEntries.length, 2000); i++) {
      const item = sanitizePlainObject(rawEntries[i]);
      if (!item) continue;
      const word = clampString(item.word, 64).trim().toLowerCase();
      const key = word.replace(/[^a-z0-9]/g, '');
      if (!key) continue;
      weakWords[key] = {
        word,
        missCount: clampNumber(item.missCount, 0, 100000, 1),
        greenStreak: clampNumber(item.greenStreak, 0, 100, 0),
        lastMissedAt:
          item.lastMissedAt === null
            ? null
            : clampString(item.lastMissedAt, 40, new Date().toISOString()),
        mastered: Boolean(item.mastered),
      };
    }
  }

  // 4. Stats
  let stats = null;
  if (parsed.stats !== undefined && parsed.stats !== null) {
    const s = sanitizePlainObject(parsed.stats);
    if (!s) {
      return { ok: false, error: '"stats" must be an object.' };
    }
    const lastDate =
      typeof s.lastPracticeDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.lastPracticeDate)
        ? s.lastPracticeDate
        : null;
    stats = {
      schemaVersion: 1,
      currentStreak: clampNumber(s.currentStreak, 0, 10000, 0),
      longestStreak: clampNumber(s.longestStreak, 0, 10000, 0),
      lastPracticeDate: lastDate,
      totalSessions: clampNumber(s.totalSessions, 0, 1000000, 0),
      fontSize: clampNumber(s.fontSize, 18, 34, 24),
      acceptHomophones: typeof s.acceptHomophones === 'boolean' ? s.acceptHomophones : true,
      preferredVoiceURI: clampString(s.preferredVoiceURI, 180, ''),
    };
  }

  return {
    ok: true,
    data: { paragraphs, sessions, weakWords, stats },
  };
}

/**
 * Serialize clean export object matching allowed top-level keys only.
 */
export function buildBackupPayload({ paragraphs, sessions, weakWords, stats }) {
  return JSON.stringify(
    {
      paragraphs: paragraphs || [],
      sessions: sessions || [],
      weakWords: weakWords || {},
      stats: stats || {
        schemaVersion: 1,
        currentStreak: 0,
        longestStreak: 0,
        lastPracticeDate: null,
        totalSessions: 0,
        fontSize: 24,
        acceptHomophones: true,
      },
    },
    null,
    2
  );
}
