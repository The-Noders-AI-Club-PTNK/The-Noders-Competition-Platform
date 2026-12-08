'use server';

import { createClient, createAdminClient } from '@/lib/supabase/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { CONTEST_TAG } from '@/lib/data/competitions';
import { PRACTICE_TAG } from '@/lib/data/practice';

async function requireAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { supabase, user: null, error: 'Not authenticated' };

  const { data: profile } = (await supabase.from('users').select('role').eq('id', user.id).maybeSingle()) as { data: { role: string } | null };
  if (profile?.role !== 'admin') return { supabase, user: null, error: 'Unauthorized - Admin access required' };

  return { supabase, user, error: null };
}

async function reviewRegistration(registrationId: string, status: 'approved' | 'rejected') {
  const { supabase, user, error: authError } = await requireAdmin();
  if (!user) return { error: authError ?? 'Not authenticated' };

  // registrations has reviewed_at / reviewed_by (no updated_at column).
  const { data: reg, error } = (await (supabase as any)
    .from('registrations')
    .update({ status, reviewed_at: new Date().toISOString(), reviewed_by: user.id })
    .eq('id', registrationId)
    .select('competition_id')
    .maybeSingle()) as { data: { competition_id: string } | null; error: { message: string } | null };

  if (error) return { error: error.message };

  revalidateTag(CONTEST_TAG);
  revalidatePath('/admin/dashboard');
  revalidatePath('/dashboard');
  if (reg?.competition_id) revalidatePath(`/competitions/${reg.competition_id}`);
  return { success: true };
}

export async function approveRegistration(registrationId: string) {
  return reviewRegistration(registrationId, 'approved');
}

export async function rejectRegistration(registrationId: string) {
  return reviewRegistration(registrationId, 'rejected');
}

/** Re-invoke `validate-csv` for a submission stuck in `pending`. */
export async function retrySubmissionScoring(submissionId: string, submissionType: 'competition' | 'practice') {
  const { user, error: authError } = await requireAdmin();
  if (!user) return { error: authError ?? 'Not authenticated' };

  const adminClient = createAdminClient();
  const { data, error } = await adminClient.functions.invoke('validate-csv', {
    body: { submissionId, submissionType },
  });

  if (error) {
    const status = (error as { context?: { status?: number } })?.context?.status;
    if (status === 400) {
      // Validation ran and marked the submission as `invalid`.
      revalidateTag(submissionType === 'practice' ? PRACTICE_TAG : CONTEST_TAG);
      revalidatePath('/admin/dashboard');
      return { success: true };
    }
    return { error: error.message || `Scoring failed (status ${status ?? 'unknown'})` };
  }

  revalidateTag(submissionType === 'practice' ? PRACTICE_TAG : CONTEST_TAG);
  revalidatePath('/admin/dashboard');
  return { success: true, score: (data as { score?: number } | null)?.score ?? null };
}
