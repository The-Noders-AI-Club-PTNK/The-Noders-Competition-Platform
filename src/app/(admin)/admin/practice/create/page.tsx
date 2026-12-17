import { createClient } from '@/lib/supabase/server';
import { PageBand } from '@/components/ui/PageBand';
import PracticeEditor, { EMPTY_PRACTICE, type CourseOption } from '@/components/admin/PracticeEditor';
import { createPracticeProblem } from './actions';

export const metadata = { title: 'New practice problem – Admin' };

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function CreatePracticeProblemPage() {
  // Auth + admin role enforced by the admin layout.
  const supabase = await createClient();
  const [{ data: tags }, { data: courses }] = (await Promise.all([
    supabase.from('practice_tags').select('id, name, slug').order('name'),
    supabase.from('courses').select('id, short_title, course_sessions(session_number, title)').is('deleted_at', null).order('created_at', { ascending: false }),
  ])) as [{ data: { id: string; name: string; slug: string }[] | null }, { data: CourseOption[] | null }];

  return (
    <>
      <PageBand crumbs={[{ label: 'Practice', href: '/admin/practice' }, { label: 'New' }]} title="New practice problem" description="Practice problems never close. Have the answer key CSV ready." />
      <div className="shell pb-24 pt-10 sm:pt-12">
        <PracticeEditor mode="create" initial={EMPTY_PRACTICE} tags={tags ?? []} courses={courses ?? []} initialTagIds={[]} save={createPracticeProblem} />
      </div>
    </>
  );
}
