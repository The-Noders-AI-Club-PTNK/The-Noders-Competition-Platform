import type { SupabaseClient } from '@supabase/supabase-js';

export type SubmissionTable = 'submissions' | 'practice_submissions';
export type SubmissionType = 'competition' | 'practice';

interface InvokeScoringParams {
  table: SubmissionTable;
  submissionId: string;
  submissionType: SubmissionType;
  filePath: string;
}

/**
 * Invoke the `validate-csv` Edge Function using the admin client and inspect
 * the outcome. HTTP 400 means validation rejected the CSV and already updated
 * the row to `invalid`; 5xx/network failures that leave the row `pending`
 * clean up the phantom row/file so the user can retry without losing quota.
 */
export async function invokeCsvScoring(
  adminClient: SupabaseClient<any>,
  { table, submissionId, submissionType, filePath }: InvokeScoringParams
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const { error: fnError } = await adminClient.functions.invoke('validate-csv', {
      body: { submissionId, submissionType },
    });

    if (!fnError) {
      return { ok: true };
    }

    const status = (fnError as { context?: { status?: number } })?.context?.status;
    if (status === 400) {
      return { ok: true };
    }

    console.error(`validate-csv failed for ${table}/${submissionId} (status=${status ?? 'unknown'}):`, fnError);
  } catch (err) {
    console.error(`Failed to invoke validate-csv for ${table}/${submissionId}:`, err);
  }

  // Re-check whether the Edge Function actually wrote a terminal status before failing/timing out.
  const { data: current } = (await (adminClient as any)
    .from(table)
    .select('validation_status')
    .eq('id', submissionId)
    .maybeSingle()) as { data: { validation_status: string } | null };

  if (current && current.validation_status !== 'pending') {
    return { ok: true };
  }

  // Clean up the un-scored pending row and uploaded file so it does not stay stuck or eat quota.
  await (adminClient as any).from(table).delete().eq('id', submissionId).eq('validation_status', 'pending');
  await adminClient.storage.from('submissions').remove([filePath]);

  return {
    ok: false,
    error: 'Scoring service could not process your submission right now. Please try again in a moment.',
  };
}
