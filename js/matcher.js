// Teleprompter Token-by-Token Word Matcher, Normalizer, Contractions, Homophones & SR Deduplication.

const ONES = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen',
  'seventeen', 'eighteen', 'nineteen',
];

const TENS = [
  '', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety',
];

/**
 * Convert an integer 0..99 into English words.
 * @param {number} n
 * @returns {string}
 */
export function numberToWords0to99(n) {
  if (!Number.isInteger(n) || n < 0 || n > 99) return String(n);
  if (n < 20) return ONES[n];
  const ten = Math.floor(n / 10);
  const one = n % 10;
  return one === 0 ? TENS[ten] : `${TENS[ten]} ${ONES[one]}`;
}

/**
 * Contractions: key is stripped merged form -> array of valid 2-word spoken expansions.
 */
export const CONTRACTION_EXPANSIONS = {
  im: [['i', 'am']],
  ive: [['i', 'have']],
  ill: [['i', 'will']],
  id: [['i', 'would'], ['i', 'had']],
  dont: [['do', 'not']],
  doesnt: [['does', 'not']],
  didnt: [['did', 'not']],
  cant: [['can', 'not'], ['cannot']],
  couldnt: [['could', 'not']],
  wouldnt: [['would', 'not']],
  shouldnt: [['should', 'not']],
  wont: [['will', 'not']],
  isnt: [['is', 'not']],
  arent: [['are', 'not']],
  wasnt: [['was', 'not']],
  werent: [['were', 'not']],
  havent: [['have', 'not']],
  hasnt: [['has', 'not']],
  hadnt: [['had', 'not']],
  its: [['it', 'is'], ['it', 'has']],
  youre: [['you', 'are']],
  youve: [['you', 'have']],
  youll: [['you', 'will']],
  youd: [['you', 'would'], ['you', 'had']],
  were: [['we', 'are']],
  weve: [['we', 'have']],
  well: [['we', 'will']],
  theyre: [['they', 'are']],
  theyve: [['they', 'have']],
  theyll: [['they', 'will']],
  hes: [['he', 'is'], ['he', 'has']],
  shes: [['she', 'is'], ['she', 'has']],
  thats: [['that', 'is'], ['that', 'has']],
  theres: [['there', 'is'], ['there', 'has']],
  whats: [['what', 'is'], ['what', 'has']],
  whos: [['who', 'is'], ['who', 'has']],
  lets: [['let', 'us']],
};

const HOMOPHONE_GROUPS = [
  ['to', 'too', 'two'],
  ['there', 'their', 'theyre'],
  ['for', 'four'],
  ['right', 'write'],
  ['know', 'no'],
  ['hear', 'here'],
  ['one', 'won'],
  ['by', 'buy', 'bye'],
  ['see', 'sea'],
  ['hour', 'our'],
  ['wear', 'where'],
];

/** @type {Map<string, Set<string>>} */
const HOMOPHONE_MAP = new Map();
for (const group of HOMOPHONE_GROUPS) {
  const set = new Set(group);
  for (const w of group) {
    HOMOPHONE_MAP.set(w, set);
  }
}

/**
 * Normalize a single token: lowercase, normalize apostrophes, strip non-ASCII/punctuation,
 * convert standalone digits 0-99 to words.
 * @param {string} raw
 * @returns {string}
 */
export function normalizeToken(raw) {
  if (typeof raw !== 'string') return '';
  let s = raw
    .replace(/[\u2018\u2019\u201A\u201B`]/g, "'")
    .replace(/[^\x20-\x7E]/g, '')
    .toLowerCase()
    .trim();

  s = s.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
  if (!s) return '';

  if (/^\d{1,2}$/.test(s)) {
    const num = Number.parseInt(s, 10);
    if (num >= 0 && num <= 99) {
      return numberToWords0to99(num);
    }
  }

  if (/^\d+(\.\d+)?$/.test(s)) {
    return s;
  }

  return s.replace(/[^a-z0-9]/g, '');
}

/**
 * Tokenize a paragraph into visual word tokens for the Teleprompter.
 * @param {string} text
 * @returns {Array<{ index: number, display: string, norm: string, expandedPairs: string[][], state: 'unread' | 'green' | 'red', isParagraphBreakAfter: boolean }>}
 */
export function tokenizeScript(text) {
  if (typeof text !== 'string' || !text.trim()) return [];
  const paragraphs = text.replace(/\r\n/g, '\n').split(/\n\s*\n/);
  const tokens = [];

  for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
    const para = paragraphs[pIdx].trim();
    if (!para) continue;

    const roughParts = para.split(/\s+/);
    const paraTokens = [];

    for (const part of roughParts) {
      const cleanedPart = part
        .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
        .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
        .replace(/[\u2013\u2014]/g, '-')
        .replace(/[^\x20-\x7E]/g, '');

      if (!cleanedPart) continue;

      const subParts = cleanedPart.split(/-+/).filter(Boolean);
      for (const sub of subParts) {
        const norm = normalizeToken(sub);
        if (!norm) continue;

        const expandedPairs = [];
        if (norm.includes(' ')) {
          expandedPairs.push(norm.split(' '));
        }
        const mergedNorm = norm.replace(/\s+/g, '');
        if (CONTRACTION_EXPANSIONS[mergedNorm]) {
          for (const pair of CONTRACTION_EXPANSIONS[mergedNorm]) {
            expandedPairs.push(pair);
          }
        }

        paraTokens.push({
          index: 0,
          display: sub,
          norm: mergedNorm,
          expandedPairs,
          state: 'unread',
          isParagraphBreakAfter: false,
        });
      }
    }

    if (paraTokens.length > 0 && pIdx < paragraphs.length - 1) {
      paraTokens[paraTokens.length - 1].isParagraphBreakAfter = true;
    }

    for (const tok of paraTokens) {
      tok.index = tokens.length;
      tokens.push(tok);
    }
  }

  return tokens;
}

/**
 * Tokenize incoming spoken transcript into normalized atomic words.
 * @param {string} transcript
 * @returns {string[]}
 */
export function tokenizeSpokenText(transcript) {
  if (typeof transcript !== 'string' || !transcript.trim()) return [];
  const rawWords = transcript
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u2013\u2014-]/g, ' ')
    .split(/\s+/);

  const out = [];
  for (const raw of rawWords) {
    const norm = normalizeToken(raw);
    if (!norm) continue;
    if (norm.includes(' ')) {
      for (const piece of norm.split(' ')) {
        if (piece) out.push(piece);
      }
    } else {
      out.push(norm);
    }
  }
  return out;
}

/**
 * Levenshtein edit distance between two strings.
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function levenshteinDistance(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array(b.length + 1);
  const curr = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

/**
 * Check if two single normalized words match under exact, homophone, or fuzzy rules.
 * @param {string} targetNorm
 * @param {string} spokenNorm
 * @param {{ acceptHomophones?: boolean }} [options]
 * @returns {boolean}
 */
export function isSingleWordMatch(targetNorm, spokenNorm, options = {}) {
  const acceptHomophones = options.acceptHomophones !== false;
  if (!targetNorm || !spokenNorm) return false;
  if (targetNorm === spokenNorm) return true;

  if (acceptHomophones) {
    const group = HOMOPHONE_MAP.get(targetNorm);
    if (group && group.has(spokenNorm)) return true;
  }

  if (targetNorm.length >= 5 && spokenNorm.length >= 4) {
    const maxLen = Math.max(targetNorm.length, spokenNorm.length);
    const dist = levenshteinDistance(targetNorm, spokenNorm);
    const similarity = 1 - dist / maxLen;
    if (similarity >= 0.78) return true;
  }

  return false;
}

/**
 * Check whether spokenStream starting at spokenPos matches scriptToken.
 * @param {{ norm: string, expandedPairs: string[][] }} scriptToken
 * @param {string[]} spokenStream
 * @param {number} spokenPos
 * @param {{ acceptHomophones?: boolean }} [options]
 * @returns {number}
 */
export function matchTokenAt(scriptToken, spokenStream, spokenPos, options = {}) {
  if (spokenPos >= spokenStream.length) return 0;
  const w1 = spokenStream[spokenPos];

  if (isSingleWordMatch(scriptToken.norm, w1, options)) {
    return 1;
  }

  if (scriptToken.expandedPairs && scriptToken.expandedPairs.length > 0) {
    for (const pair of scriptToken.expandedPairs) {
      if (pair.length === 1) {
        if (isSingleWordMatch(pair[0], w1, options)) return 1;
      } else if (pair.length === 2 && spokenPos + 1 < spokenStream.length) {
        const w2 = spokenStream[spokenPos + 1];
        if (
          isSingleWordMatch(pair[0], w1, options) &&
          isSingleWordMatch(pair[1], w2, options)
        ) {
          return 2;
        }
      }
    }
  }

  if (scriptToken.norm === 'cannot' && w1 === 'cant') return 1;

  return 0;
}

/**
 * Stateful Teleprompter Matcher with 4-word lookahead and permanent Green lock.
 */
export class TeleprompterMatcher {
  /**
   * @param {string} scriptText
   * @param {{ acceptHomophones?: boolean }} [options]
   */
  constructor(scriptText, options = {}) {
    this.tokens = tokenizeScript(scriptText);
    this.currentIndex = 0;
    this.acceptHomophones = options.acceptHomophones !== false;
    this.spokenWordCount = 0;
    this._pendingToken = null;
  }

  /**
   * Feed newly arrived spoken words (already delta-deduplicated).
   * @param {string[]} newWords
   * @returns {{ advanced: boolean, completed: boolean, changedIndices: number[] }}
   */
  processSpokenWords(newWords) {
    if (!Array.isArray(newWords) || newWords.length === 0) {
      return { advanced: false, completed: this.isComplete(), changedIndices: [] };
    }

    const stream = this._pendingToken ? [this._pendingToken, ...newWords] : [...newWords];
    this._pendingToken = null;

    let advanced = false;
    const changedIndices = [];
    let pos = 0;

    while (pos < stream.length && this.currentIndex < this.tokens.length) {
      const target = this.tokens[this.currentIndex];

      if (pos === stream.length - 1 && this._couldStartPair(stream[pos])) {
        const directNow = matchTokenAt(target, stream, pos, {
          acceptHomophones: this.acceptHomophones,
        });
        if (directNow === 0) {
          this._pendingToken = stream[pos];
          pos += 1;
          break;
        }
      }

      const directConsumed = matchTokenAt(target, stream, pos, {
        acceptHomophones: this.acceptHomophones,
      });
      if (directConsumed > 0) {
        if (target.state !== 'green') {
          target.state = 'green';
          changedIndices.push(this.currentIndex);
        }
        this.currentIndex += 1;
        this.spokenWordCount += directConsumed;
        pos += directConsumed;
        advanced = true;
        continue;
      }

      const maxK = Math.min(this.tokens.length - 1, this.currentIndex + 3);
      let matchedK = -1;
      let matchedConsumed = 0;

      for (let k = this.currentIndex + 1; k <= maxK; k++) {
        const consumed = matchTokenAt(this.tokens[k], stream, pos, {
          acceptHomophones: this.acceptHomophones,
        });
        if (consumed > 0) {
          matchedK = k;
          matchedConsumed = consumed;
          break;
        }
      }

      if (matchedK !== -1) {
        for (let m = this.currentIndex; m < matchedK; m++) {
          if (this.tokens[m].state !== 'green') {
            this.tokens[m].state = 'red';
            changedIndices.push(m);
          }
        }
        if (this.tokens[matchedK].state !== 'green') {
          this.tokens[matchedK].state = 'green';
          changedIndices.push(matchedK);
        }
        this.currentIndex = matchedK + 1;
        this.spokenWordCount += matchedConsumed;
        pos += matchedConsumed;
        advanced = true;
        continue;
      }

      pos += 1;
    }

    return {
      advanced,
      completed: this.isComplete(),
      changedIndices,
    };
  }

  flushPending() {
    if (!this._pendingToken) return { advanced: false, completed: this.isComplete(), changedIndices: [] };
    const tok = this._pendingToken;
    this._pendingToken = null;
    const stream = [tok];
    const changedIndices = [];
    let advanced = false;
    if (this.currentIndex < this.tokens.length) {
      const target = this.tokens[this.currentIndex];
      const consumed = matchTokenAt(target, stream, 0, { acceptHomophones: this.acceptHomophones });
      if (consumed > 0) {
        target.state = 'green';
        changedIndices.push(this.currentIndex);
        this.currentIndex += 1;
        this.spokenWordCount += 1;
        advanced = true;
      }
    }
    return { advanced, completed: this.isComplete(), changedIndices };
  }

  finishLastWordTimeout() {
    if (this.currentIndex === this.tokens.length - 1) {
      const last = this.tokens[this.currentIndex];
      if (last.state !== 'green') {
        last.state = 'red';
      }
      this.currentIndex = this.tokens.length;
      return true;
    }
    return false;
  }

  isOnFinalToken() {
    return this.tokens.length > 0 && this.currentIndex === this.tokens.length - 1;
  }

  isComplete() {
    return this.tokens.length > 0 && this.currentIndex >= this.tokens.length;
  }

  getSummary() {
    let greenCount = 0;
    const missedWords = [];
    for (const tok of this.tokens) {
      if (tok.state === 'green') {
        greenCount += 1;
      } else if (tok.state === 'red') {
        missedWords.push(tok.display.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9']+$/g, '') || tok.display);
      }
    }
    return {
      totalWords: this.tokens.length,
      greenCount,
      missedWords,
      spokenWordCount: this.spokenWordCount,
    };
  }

  _couldStartPair(word) {
    const maxK = Math.min(this.tokens.length - 1, this.currentIndex + 3);
    for (let k = this.currentIndex; k <= maxK; k++) {
      const pairs = this.tokens[k].expandedPairs;
      if (!pairs) continue;
      for (const pair of pairs) {
        if (pair.length === 2 && isSingleWordMatch(pair[0], word, { acceptHomophones: this.acceptHomophones })) {
          return true;
        }
      }
    }
    return false;
  }
}

/**
 * Android Chrome SpeechRecognition Delta & Deduplication Filter.
 * Never inspects `confidence === 0`. Tracks processed words and finalized resultIndex entries
 * so Android continuous recognition never duplicates phrases in Teleprompter or Free Speak.
 */
export class SpeechDeltaFilter {
  constructor() {
    /** @type {Map<number, string[]>} */
    this.emittedByResultIndex = new Map();
    /** @type {Set<number>} */
    this.finalizedIndices = new Set();
    /** @type {string[]} */
    this.recentTail = [];
    /** @type {string} */
    this._lastFinalNorm = '';
  }

  reset() {
    this.emittedByResultIndex.clear();
    this.finalizedIndices.clear();
    this.recentTail = [];
    this._lastFinalNorm = '';
  }

  /**
   * Reset per-recognition-instance index tracking while preserving cross-restart echo memory.
   */
  resetInstanceState() {
    this.emittedByResultIndex.clear();
    this.finalizedIndices.clear();
  }

  /**
   * Process a SpeechRecognitionEvent-like object and return ONLY newly appended normalized words
   * plus deduplicated final display text segments for live transcript mode.
   *
   * @param {{ resultIndex?: number, results: ArrayLike<{ isFinal?: boolean, 0?: { transcript?: string } }> }} event
   * @returns {{ newWords: string[], finalTextSegments: string[], interimText: string }}
   */
  ingest(event) {
    const startIdx = Number.isInteger(event?.resultIndex) ? event.resultIndex : 0;
    const results = event?.results || [];
    const newWords = [];
    const finalTextSegments = [];
    let interimText = '';

    for (let i = startIdx; i < results.length; i++) {
      const res = results[i];
      const rawTranscript = res?.[0]?.transcript || '';
      const words = tokenizeSpokenText(rawTranscript);
      const prevWords = this.emittedByResultIndex.get(i) || [];

      let common = 0;
      while (common < prevWords.length && common < words.length && prevWords[common] === words[common]) {
        common += 1;
      }

      const appended = words.slice(common);
      const filteredAppended = this._stripImmediateEcho(appended);

      if (filteredAppended.length > 0) {
        for (const w of filteredAppended) {
          newWords.push(w);
          this.recentTail.push(w);
        }
        if (this.recentTail.length > 16) {
          this.recentTail = this.recentTail.slice(-16);
        }
      }

      if (words.length >= prevWords.length) {
        this.emittedByResultIndex.set(i, words);
      }

      if (res?.isFinal) {
        if (!this.finalizedIndices.has(i)) {
          this.finalizedIndices.add(i);
          const trimmed = rawTranscript.trim();
          const normFinal = words.join(' ');
          const isRestartDuplicate = words.length >= 2 && normFinal === this._lastFinalNorm;
          if (trimmed && !isRestartDuplicate) {
            finalTextSegments.push(trimmed);
            if (normFinal) this._lastFinalNorm = normFinal;
          }
        }
      } else {
        const trimmedInterim = rawTranscript.trim();
        if (trimmedInterim) {
          interimText += (interimText ? ' ' : '') + trimmedInterim;
        }
      }
    }

    return { newWords, finalTextSegments, interimText };
  }

  _stripImmediateEcho(appended) {
    if (appended.length < 2 || this.recentTail.length < 2) return appended;
    const maxCheck = Math.min(5, appended.length, this.recentTail.length);
    for (let len = maxCheck; len >= 2; len--) {
      const tailSlice = this.recentTail.slice(-len);
      let same = true;
      for (let j = 0; j < len; j++) {
        if (tailSlice[j] !== appended[j]) {
          same = false;
          break;
        }
      }
      if (same) {
        return appended.slice(len);
      }
    }
    return appended;
  }
}
