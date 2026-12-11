// Guarded Pinned-CDN PDF.js & Offline TXT Extractor (5 MB cap, 30-page cap, text layer only, try/finally destroy).

export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_PDF_PAGES = 30;

// Exact pinned PDF.js version (never @latest)
const PDFJS_VERSION = '4.6.82';
const PDFJS_MODULE_URL = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/pdf.min.mjs`;
const PDFJS_WORKER_URL = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/pdf.worker.min.mjs`;

let cachedPdfjsLib = null;
let cachedWorkerBlobUrl = null;

function getSafeWorkerSrc() {
  if (cachedWorkerBlobUrl) return cachedWorkerBlobUrl;
  try {
    // Same-origin blob wrapper avoids cross-origin Worker errors on GitHub Pages while staying CSP-compliant
    const bootstrap = `import "${PDFJS_WORKER_URL}";`;
    const blob = new Blob([bootstrap], { type: 'text/javascript' });
    cachedWorkerBlobUrl = URL.createObjectURL(blob);
    return cachedWorkerBlobUrl;
  } catch {
    return PDFJS_WORKER_URL;
  }
}

async function loadPdfjs() {
  if (cachedPdfjsLib) return cachedPdfjsLib;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('PDF import requires internet. You can still import .txt files or paste text offline.');
  }
  try {
    const mod = await import(/* @vite-ignore */ PDFJS_MODULE_URL);
    if (mod.GlobalWorkerOptions) {
      mod.GlobalWorkerOptions.workerSrc = getSafeWorkerSrc();
    }
    cachedPdfjsLib = mod;
    return mod;
  } catch {
    throw new Error(
      'Unable to load PDF reader while offline. Please connect to the internet or import a .txt file / paste text.'
    );
  }
}

/**
 * Extract plain text strictly in RAM from a .pdf or .txt File.
 * Never renders PDF pages to <canvas> and always destroys the PDF document in try...finally.
 *
 * @param {File} file
 * @returns {Promise<{ title: string, rawText: string, pageCount: number, truncatedPages: boolean }>}
 */
export async function extractTextFromFile(file) {
  if (!file) {
    throw new Error('No file selected.');
  }
  if (file.size > MAX_IMPORT_FILE_BYTES) {
    throw new Error('File is larger than the 5 MB limit. Please pick a smaller PDF or TXT file.');
  }

  const nameLower = (file.name || '').toLowerCase();
  const baseTitle = (file.name || 'Imported Lesson')
    .replace(/\.(pdf|txt)$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim()
    .slice(0, 80) || 'Imported Lesson';

  if (nameLower.endsWith('.txt') || file.type === 'text/plain') {
    const text = await file.text();
    if (!text.trim()) {
      throw new Error('The selected text file is empty.');
    }
    return { title: baseTitle, rawText: text, pageCount: 1, truncatedPages: false };
  }

  if (!nameLower.endsWith('.pdf') && file.type !== 'application/pdf') {
    throw new Error('Only .pdf and .txt files are supported.');
  }

  const pdfjsLib = await loadPdfjs();
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(arrayBuffer),
    useSystemFonts: true,
    isEvalSupported: false,
  });

  let pdf = null;
  try {
    pdf = await loadingTask.promise;
    const totalPages = pdf.numPages || 0;
    const pagesToRead = Math.min(totalPages, MAX_PDF_PAGES);
    const truncatedPages = totalPages > MAX_PDF_PAGES;
    const pageTexts = [];

    for (let pageNum = 1; pageNum <= pagesToRead; pageNum++) {
      const page = await pdf.getPage(pageNum);
      try {
        const textContent = await page.getTextContent();
        let lastY = null;
        const lines = [];
        let currentLine = [];

        for (const item of textContent.items || []) {
          if (typeof item.str !== 'string') continue;
          const y = Array.isArray(item.transform) ? Math.round(item.transform[5]) : null;
          if (lastY !== null && y !== null && Math.abs(y - lastY) > 6) {
            if (currentLine.length > 0) {
              lines.push(currentLine.join(' ').trim());
              currentLine = [];
            }
            if (Math.abs(y - lastY) > 20) {
              lines.push('');
            }
          }
          if (item.str.trim()) {
            currentLine.push(item.str);
          }
          if (y !== null) lastY = y;
        }
        if (currentLine.length > 0) {
          lines.push(currentLine.join(' ').trim());
        }
        pageTexts.push(lines.join('\n'));
      } finally {
        page.cleanup?.();
      }
    }

    const rawText = pageTexts.join('\n\n').trim();
    if (!rawText) {
      throw new Error(
        'No selectable text found in this PDF (scanned image PDFs are not supported). Try pasting text instead.'
      );
    }

    return {
      title: baseTitle,
      rawText,
      pageCount: pagesToRead,
      truncatedPages,
    };
  } finally {
    if (pdf && typeof pdf.destroy === 'function') {
      try {
        await pdf.destroy();
      } catch {
        // Ensure cleanup never throws
      }
    }
  }
}
