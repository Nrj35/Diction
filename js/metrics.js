// Exact metric formulas, local timezone date/streak logic, and Weak Words rules.

/**
 * Compute WPM strictly from active unpaused seconds.
 * @param {number} spokenWordCount
 * @param {number} activeSeconds
 * @returns {number}
 */
export function calculateWpm(spokenWordCount, activeSeconds) {
  if (!Number.isFinite(activeSeconds) || activeSeconds <= 0) return 0;
  if (!Number.isFinite(spokenWordCount) || spokenWordCount <= 0) return 0;
  return Math.round(spokenWordCount / (activeSeconds / 60));
}

/**
 * Compute Teleprompter Word Match Accuracy %.
 * @param {number} greenWordCount
 * @param {number} totalTargetWords
 * @returns {number}
 */
export function calculateAccuracyPct(greenWordCount, totalTargetWords) {
  if (!Number.isFinite(totalTargetWords) || totalTargetWords <= 0) return 0;
  const clampedGreen = Math.max(0, Math.min(greenWordCount, totalTargetWords));
  return Math.round((clampedGreen / totalTargetWords) * 100);
}

/**
 * Format a Date as YYYY-MM-DD strictly in the device's local timezone (never UTC).
 * @param {Date} [date]
 * @returns {string}
 */
export function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Return yesterday's YYYY-MM-DD in local timezone relative to a YYYY-MM-DD date string.
 * @param {string} localDateStr
 * @returns {string}
 */
export function getPreviousLocalDate(localDateStr) {
  const parts = String(localDateStr).split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return getLocalDateString(d);
  }
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  d.setDate(d.getDate() - 1);
  return getLocalDateString(d);
}

/**
 * Compute updated streak stats on session completion.
 * - Increment currentStreak if lastPracticeDate is yesterday
 * - Keep unchanged if today (minimum 1)
 * - Reset to 1 if older or empty
 * - Update longestStreak = Math.max(longestStreak, currentStreak)
 *
 * @param {{ currentStreak?: number, longestStreak?: number, lastPracticeDate?: string | null, totalSessions?: number }} currentStats
 * @param {string} todayLocalDate
 */
export function computeUpdatedStreakStats(currentStats, todayLocalDate) {
  const prevStreak = Number(currentStats?.currentStreak) || 0;
  const prevLongest = Number(currentStats?.longestStreak) || 0;
  const lastDate = currentStats?.lastPracticeDate || null;
  const prevTotal = Number(currentStats?.totalSessions) || 0;

  let nextStreak = 1;
  if (lastDate === todayLocalDate) {
    nextStreak = Math.max(1, prevStreak);
  } else if (lastDate === getPreviousLocalDate(todayLocalDate)) {
    nextStreak = prevStreak + 1;
  } else {
    nextStreak = 1;
  }

  return {
    currentStreak: nextStreak,
    longestStreak: Math.max(prevLongest, nextStreak),
    lastPracticeDate: todayLocalDate,
    totalSessions: prevTotal + 1,
  };
}

/**
 * Sanitize word into a Firestore-safe doc ID.
 * @param {string} word
 * @returns {string}
 */
export function sanitizeWeakWordKey(word) {
  if (typeof word !== 'string') return '';
  return word.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Compute weak word updates after a Teleprompter session.
 * Rules:
 * - If a word is missed N times in one session:
 *     missCount += N, greenStreak = 0, mastered = false (even if previously mastered).
 * - If an active (mastered === false) weak word appears in the session and is spoken Green
 *   with zero misses in that session:
 *     greenStreak += 1; once greenStreak >= 3, mastered = true.
 *
 * @param {Array<{ display: string, state: 'unread' | 'green' | 'red' }>} tokens
 * @param {Record<string, { word: string, missCount: number, greenStreak: number, mastered: boolean, lastMissedAt?: string | null }>} existingWeakWordsMap
 * @param {string} nowIso
 * @returns {Array<{ key: string, word: string, missDelta: number, nextMissCount: number, nextGreenStreak: number, nextMastered: boolean, lastMissedAt: string | null }>}
 */
export function computeWeakWordUpdates(tokens, existingWeakWordsMap, nowIso) {
  /** @type {Map<string, { word: string, misses: number, greens: number }>} */
  const sessionCounts = new Map();

  for (const tok of tokens) {
    const key = sanitizeWeakWordKey(tok.display);
    if (!key) continue;
    if (!sessionCounts.has(key)) {
      sessionCounts.set(key, {
        word: tok.display.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9']+$/g, '').toLowerCase() || key,
        misses: 0,
        greens: 0,
      });
    }
    const entry = sessionCounts.get(key);
    if (tok.state === 'red') {
      entry.misses += 1;
    } else if (tok.state === 'green') {
      entry.greens += 1;
    }
  }

  const updates = [];

  for (const [key, info] of sessionCounts.entries()) {
    const existing = existingWeakWordsMap?.[key] || null;

    if (info.misses > 0) {
      const prevMisses = existing ? Number(existing.missCount) || 0 : 0;
      updates.push({
        key,
        word: existing?.word || info.word,
        missDelta: info.misses,
        nextMissCount: prevMisses + info.misses,
        nextGreenStreak: 0,
        nextMastered: false,
        lastMissedAt: nowIso,
      });
    } else if (info.greens > 0 && existing && existing.mastered === false) {
      const nextStreak = (Number(existing.greenStreak) || 0) + 1;
      updates.push({
        key,
        word: existing.word,
        missDelta: 0,
        nextMissCount: Number(existing.missCount) || 0,
        nextGreenStreak: nextStreak,
        nextMastered: nextStreak >= 3,
        lastMissedAt: existing.lastMissedAt || null,
      });
    }
  }

  return updates;
}
