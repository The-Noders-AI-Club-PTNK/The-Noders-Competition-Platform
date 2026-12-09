const EMAIL_REGEX = /^[^\s@<>()[\]\\,;:"']+@[^\s@<>()[\]\\,;:"']+\.[^\s@<>()[\]\\,;:"']{2,}$/;

export function normalizeCourseEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidCourseEmail(raw: string): boolean {
  const email = normalizeCourseEmail(raw);
  if (!email || email.length > 254) return false;
  if (email.includes('..')) return false;
  return EMAIL_REGEX.test(email);
}

export interface ParsedEmailListResult {
  valid: string[];
  invalid: string[];
  duplicates: string[];
}

/**
 * Parse a bulk-pasted list of email addresses separated by newlines, commas,
 * semicolons, tabs, or spaces. Handles optional `<email@domain>` wrappers and
 * deduplicates case-insensitively.
 */
export function parseAuthorizedEmailsInput(
  rawText: string,
  existingEmails: string[] = []
): ParsedEmailListResult {
  const seen = new Set(existingEmails.map(normalizeCourseEmail).filter(Boolean));
  const valid: string[] = [];
  const invalid: string[] = [];
  const duplicates: string[] = [];

  const tokens = rawText
    .split(/[\r\n,;\s]+/)
    .map((token) => token.trim().replace(/^[<("']+|[>)"']+$/g, ''))
    .filter(Boolean);

  for (const token of tokens) {
    const normalized = normalizeCourseEmail(token);
    if (!isValidCourseEmail(normalized)) {
      invalid.push(token);
      continue;
    }
    if (seen.has(normalized)) {
      duplicates.push(normalized);
      continue;
    }
    seen.add(normalized);
    valid.push(normalized);
  }

  return { valid, invalid, duplicates };
}
