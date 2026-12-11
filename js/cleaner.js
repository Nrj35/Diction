// PDF/TXT Text Cleaner, Abbreviation-Safe Sentence Splitter, TOPIC & 100-150w Lesson Splitter.

const PROTECTED_ABBREVIATIONS = [
  'Mr.', 'Mrs.', 'Ms.', 'Dr.', 'Prof.', 'Sr.', 'Jr.', 'St.', 'Mt.', 'Vs.', 'vs.',
  'e.g.', 'i.e.', 'etc.', 'a.m.', 'p.m.', 'A.M.', 'P.M.', 'U.S.', 'U.K.',
];

/**
 * Clean raw PDF or pasted text for spoken practice.
 * - Rejoins hyphenated line-break words ("comfort-\nable" or "comfort- able" -> "comfortable")
 * - Merges broken mid-sentence line breaks into single spaces while keeping paragraph breaks
 * - Strips standalone page numbers ("Page 1", "Page 1 of 5", "- 3 -")
 * - Strips bullet glyphs, URLs, emojis, normalizes smart quotes and whitespace
 *
 * @param {string} rawText
 * @returns {string}
 */
export function cleanExtractedText(rawText) {
  if (typeof rawText !== 'string') return '';

  let text = rawText.replace(/\r\n?/g, '\n');

  // Normalize smart quotes and pad en/em dashes so hyphen-rejoin never merges separate words
  text = text
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/\s*[\u2013\u2014]\s*/g, ' - ')
    .replace(/\u00A0/g, ' ');

  // Strip URLs
  text = text.replace(/https?:\/\/\S+|www\.\S+/gi, ' ');

  // Strip emojis and pictographs
  text = text.replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '');

  // Strip bullet glyphs
  text = text.replace(/[•▪◦‣●■□◆◇★☆➤➢➣✓✔✗✘→←]/g, ' ');

  // Rejoin hyphenated line breaks ("comfort-\nable" and PDF artifact "comfort- able")
  text = text.replace(/([a-zA-Z])-\s*\n\s*([a-zA-Z])/g, '$1$2');
  text = text.replace(/([a-zA-Z]{2,})-\s+([a-z]{2,})/g, '$1$2');

  // Remove standalone page number lines (e.g., "Page 1", "Page 2 of 10", "12", "- 4 -")
  const lines = text.split('\n').filter((line) => {
    const trimmed = line.trim();
    if (!trimmed) return true; // Keep blank lines for paragraph breaks
    if (/^page\s+\d+(\s+of\s+\d+)?$/i.test(trimmed)) return false;
    if (/^[-–—]?\s*\d{1,4}\s*[-–—]?$/.test(trimmed)) return false;
    return true;
  });

  // Reconstruct paragraphs: preserve double-newline breaks and TOPIC: headings, merge mid-sentence breaks
  const paragraphs = [];
  let currentPara = [];

  const flushPara = () => {
    if (currentPara.length > 0) {
      paragraphs.push(currentPara.join(' ').replace(/\s+/g, ' ').trim());
      currentPara = [];
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushPara();
      continue;
    }
    if (/^TOPIC\s*:/i.test(trimmed)) {
      flushPara();
      paragraphs.push(trimmed.replace(/\s+/g, ' '));
      continue;
    }
    currentPara.push(trimmed);
  }
  flushPara();

  return paragraphs
    .filter(Boolean)
    .join('\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/**
 * Abbreviation-safe sentence splitter for Shadowing & lesson chunking.
 * Protects Mr., Mrs., Ms., Dr., a.m., p.m., e.g., i.e., etc., and decimal numbers (10.5).
 *
 * @param {string} text
 * @returns {string[]}
 */
export function splitIntoSentences(text) {
  if (typeof text !== 'string' || !text.trim()) return [];

  const DOT_TOKEN = '\uE000';
  let protectedText = text.replace(/\r\n?/g, '\n');

  // Protect decimal numbers (e.g. 10.5)
  protectedText = protectedText.replace(/(\d)\.(\d)/g, `$1${DOT_TOKEN}$2`);

  // Protect known abbreviations
  for (const abbr of PROTECTED_ABBREVIATIONS) {
    const escaped = abbr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?<![a-zA-Z])${escaped}`, 'g');
    const replaced = abbr.replace(/\./g, DOT_TOKEN);
    protectedText = protectedText.replace(regex, replaced);
  }

  // Split by paragraph breaks first, then by sentence-ending punctuation
  const paragraphs = protectedText.split(/\n\s*\n/);
  const sentences = [];

  for (const para of paragraphs) {
    const compact = para.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!compact) continue;

    // Split after . ? ! (optionally followed by closing quote/paren) + whitespace
    const parts = compact.split(/(?<=[.!?]["')\]”’]?)\s+/);
    for (const part of parts) {
      const restored = part.replaceAll(DOT_TOKEN, '.').trim();
      if (restored && /[a-zA-Z0-9]/.test(restored)) {
        sentences.push(restored);
      }
    }
  }

  return sentences;
}

/**
 * Count words in a string.
 * @param {string} text
 * @returns {number}
 */
export function countWords(text) {
  if (typeof text !== 'string' || !text.trim()) return 0;
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/**
 * Split cleaned text into titled lessons:
 * 1. If `TOPIC:` headings exist, split into separate titled lessons.
 * 2. If any lesson exceeds 150 words, split into 100-150 word chunks ("Title - Part 1", "Title - Part 2")
 *    strictly at sentence boundaries (never mid-sentence).
 *
 * @param {string} cleanedText
 * @param {string} defaultTitle
 * @returns {Array<{ title: string, text: string, sentences: string[], wordCount: number }>}
 */
export function splitIntoLessons(cleanedText, defaultTitle = 'Imported Lesson') {
  const safeBaseTitle = (defaultTitle || 'Imported Lesson').trim().slice(0, 80) || 'Imported Lesson';
  const cleaned = cleanExtractedText(cleanedText);
  if (!cleaned) return [];

  // Step 1: Detect TOPIC: sections
  const blocks = cleaned.split(/\n\n+/);
  const rawSections = [];
  let activeTitle = safeBaseTitle;
  let activeBodyParts = [];

  const pushSection = () => {
    const body = activeBodyParts.join('\n\n').trim();
    if (body) {
      rawSections.push({ title: activeTitle, body });
    }
    activeBodyParts = [];
  };

  let foundTopicHeading = false;
  for (const block of blocks) {
    const topicMatch = block.match(/^TOPIC\s*:\s*(.+)$/i);
    if (topicMatch) {
      if (activeBodyParts.length > 0) pushSection();
      foundTopicHeading = true;
      activeTitle = topicMatch[1].trim().slice(0, 80) || safeBaseTitle;
    } else {
      activeBodyParts.push(block);
    }
  }
  pushSection();

  if (!foundTopicHeading && rawSections.length === 0) {
    rawSections.push({ title: safeBaseTitle, body: cleaned });
  }

  // Step 2: Split any section > 150 words into 100-150 word chunks at sentence boundaries
  const finalLessons = [];
  const MAX_WORDS = 150;
  const TARGET_MIN_WORDS = 100;

  for (const section of rawSections) {
    const sentences = splitIntoSentences(section.body);
    const totalWords = countWords(section.body);

    if (totalWords <= MAX_WORDS || sentences.length <= 1) {
      finalLessons.push({
        title: section.title,
        text: section.body,
        sentences: sentences.length > 0 ? sentences : [section.body],
        wordCount: totalWords,
      });
      continue;
    }

    const chunks = [];
    let chunkSentences = [];
    let chunkWords = 0;

    for (let i = 0; i < sentences.length; i++) {
      const sentence = sentences[i];
      const sWords = countWords(sentence);

      if (chunkSentences.length > 0 && chunkWords + sWords > MAX_WORDS) {
        chunks.push({
          sentences: chunkSentences,
          text: chunkSentences.join(' '),
          wordCount: chunkWords,
        });
        chunkSentences = [sentence];
        chunkWords = sWords;
      } else {
        chunkSentences.push(sentence);
        chunkWords += sWords;
        if (chunkWords >= TARGET_MIN_WORDS && i < sentences.length - 1) {
          const remainingWords = sentences
            .slice(i + 1)
            .reduce((sum, s) => sum + countWords(s), 0);
          if (remainingWords >= 60 && chunkWords + countWords(sentences[i + 1]) > MAX_WORDS) {
            chunks.push({
              sentences: chunkSentences,
              text: chunkSentences.join(' '),
              wordCount: chunkWords,
            });
            chunkSentences = [];
            chunkWords = 0;
          }
        }
      }
    }

    if (chunkSentences.length > 0) {
      chunks.push({
        sentences: chunkSentences,
        text: chunkSentences.join(' '),
        wordCount: chunkWords,
      });
    }

    if (chunks.length === 1) {
      finalLessons.push({
        title: section.title,
        text: chunks[0].text,
        sentences: chunks[0].sentences,
        wordCount: chunks[0].wordCount,
      });
    } else {
      chunks.forEach((chunk, idx) => {
        finalLessons.push({
          title: `${section.title} - Part ${idx + 1}`,
          text: chunk.text,
          sentences: chunk.sentences,
          wordCount: chunk.wordCount,
        });
      });
    }
  }

  return finalLessons;
}
