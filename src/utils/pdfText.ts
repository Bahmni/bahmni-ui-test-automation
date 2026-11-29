import * as fs from 'fs';
import * as zlib from 'zlib';

/**
 * Minimal, dependency-free text extraction for simple text-based PDFs (e.g. Bahmni report exports).
 * Returns the text runs in document order. Not suitable for scanned or encrypted PDFs.
 */
export function extractPdfTextRuns(filePath: string): string[] {
  const buf = fs.readFileSync(filePath);
  const raw = buf.toString('latin1');
  const runs: string[] = [];
  let idx = 0;
  while ((idx = raw.indexOf('stream', idx)) !== -1) {
    let start = idx + 'stream'.length;
    if (raw[start] === '\r') start++;
    if (raw[start] === '\n') start++;
    const end = raw.indexOf('endstream', start);
    if (end === -1) break;
    try {
      const content = zlib.inflateSync(buf.subarray(start, end)).toString('latin1');
      for (const m of content.matchAll(/\[(.*?)\]\s*TJ|\((.*?)\)\s*Tj/g)) {
        const text = m[1] ? [...m[1].matchAll(/\((.*?)\)/g)].map((x) => x[1]).join('') : m[2];
        // PDF strings escape parentheses and backslashes, e.g. "Radiology\(X-Ray\) Count"
        const unescaped = text.replace(/\\([()\\])/g, '$1');
        if (unescaped.trim()) runs.push(unescaped.trim());
      }
    } catch {
      // Not a deflate stream (fonts, images, etc.) — skip
    }
    idx = end + 'endstream'.length;
  }
  return runs;
}
