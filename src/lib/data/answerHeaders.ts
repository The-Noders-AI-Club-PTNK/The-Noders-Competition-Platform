import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/server';
import { CONTEST_TAG } from '@/lib/data/competitions';
import { PRACTICE_TAG } from '@/lib/data/practice';
import { DEFAULT_EXPECTED_HEADERS, extractCsvHeadersFromText } from '@/lib/submissions/csvHeaders';

const HEADER_TTL = 3600;

async function readAnswerKeyHeaders(filePath: string | null | undefined): Promise<string[]> {
  if (!filePath || !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return [...DEFAULT_EXPECTED_HEADERS];
  }
  try {
    const admin = createAdminClient();
    const { data: blob, error } = await admin.storage.from('answer-keys').download(filePath);
    if (error || !blob) return [...DEFAULT_EXPECTED_HEADERS];

    const chunk = await blob.slice(0, 4096).text();
    const hasNewline = chunk.includes('\n') || chunk.includes('\r');
    const text = hasNewline ? chunk : await blob.text();
    const headers = extractCsvHeadersFromText(text);
    return headers.length >= 2 ? headers : [...DEFAULT_EXPECTED_HEADERS];
  } catch {
    return [...DEFAULT_EXPECTED_HEADERS];
  }
}

export const getPracticeExpectedHeaders = cache((problemId: string) =>
  unstable_cache(
    async () => {
      if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
        return [...DEFAULT_EXPECTED_HEADERS];
      }
      try {
        const admin = createAdminClient();
        const { data } = (await (admin as any)
          .from('practice_test_datasets')
          .select('file_path')
          .eq('problem_id', problemId)
          .maybeSingle()) as { data: { file_path: string } | null };
        return await readAnswerKeyHeaders(data?.file_path);
      } catch {
        return [...DEFAULT_EXPECTED_HEADERS];
      }
    },
    ['practice-expected-headers-v1', problemId],
    { revalidate: HEADER_TTL, tags: [PRACTICE_TAG] }
  )()
);

export const getCompetitionExpectedHeaders = cache((competitionId: string, phase?: 'public' | 'private') =>
  unstable_cache(
    async () => {
      if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
        return [...DEFAULT_EXPECTED_HEADERS];
      }
      try {
        const admin = createAdminClient();
        const { data } = (await (admin as any)
          .from('test_datasets')
          .select('phase, file_path')
          .eq('competition_id', competitionId)) as { data: { phase: string; file_path: string }[] | null };
        const rows = data ?? [];
        const chosen =
          (phase ? rows.find((r) => r.phase === phase) : undefined) ??
          rows.find((r) => r.phase === 'public') ??
          rows.find((r) => r.phase === 'private') ??
          rows[0];
        return await readAnswerKeyHeaders(chosen?.file_path);
      } catch {
        return [...DEFAULT_EXPECTED_HEADERS];
      }
    },
    ['competition-expected-headers-v1', competitionId, phase ?? 'default'],
    { revalidate: HEADER_TTL, tags: [CONTEST_TAG] }
  )()
);
