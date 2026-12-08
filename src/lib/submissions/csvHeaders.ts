export const DEFAULT_EXPECTED_HEADERS = ['id', 'prediction'] as const;

export function splitCsvLine(line: string): string[] {
  const fields: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      fields.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  fields.push(cur.trim());
  return fields;
}

export function extractCsvHeadersFromText(rawText: string): string[] {
  const clean = rawText.replace(/^\uFEFF/, '');
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? '';
  if (!firstLine.trim()) return [];
  return splitCsvLine(firstLine).filter((h) => h.length > 0);
}

/**
 * Checks whether a submission CSV header matches the dataset's answer-key header
 * (case-insensitive). For 2-column datasets, `id,prediction` is also accepted as
 * a backward-compatible platform alias.
 */
export function headersMatchExpected(submissionHeaders: string[], expectedHeaders: readonly string[]): boolean {
  if (expectedHeaders.length < 2 || submissionHeaders.length !== expectedHeaders.length) {
    return false;
  }
  const sub = submissionHeaders.map((h) => h.trim().toLowerCase());
  const exp = expectedHeaders.map((h) => h.trim().toLowerCase());

  if (sub.every((h, idx) => h === exp[idx])) {
    return true;
  }

  if (exp.length === 2 && sub[0] === 'id' && sub[1] === 'prediction') {
    return true;
  }

  return false;
}

export function isTwoColCustomHeader(expectedHeaders: readonly string[]): boolean {
  return (
    expectedHeaders.length === 2 &&
    (expectedHeaders[0].toLowerCase() !== 'id' || expectedHeaders[1].toLowerCase() !== 'prediction')
  );
}
