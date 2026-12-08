'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { buttonClasses } from '@/components/ui/Button';
import { FormSection, Field, ChoiceCards, FormMessage, ShortTextField, field, area } from '@/components/admin/FormBits';
import { slugifyCourseTitle, type CourseStatus } from '@/lib/data/courses';
import { cn } from '@/lib/utils/cn';

export interface CourseSessionDraft {
  key: string;
  title: string;
  goal: string;
  session_date: string;
  pillar: string;
  tools: string;
  topicsText: string;
  topicGroups: { title: string; itemsText: string }[];
  slides: string;
  video: string;
  notes: string;
  notebook: string;
}

export interface CourseDraft {
  id?: string;
  slug: string;
  title: string;
  short_title: string;
  partner: string;
  kind: string;
  status: CourseStatus;
  description: string;
  audience: string;
  format: string;
  when_label: string;
  ran_label: string;
  cover_image: string;
  cover_alt: string;
  slides_url: string;
  announcement_url: string;
  announcement_title: string;
  sessions: CourseSessionDraft[];
}

export function createEmptySession(index: number): CourseSessionDraft {
  return {
    key: `s-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: '',
    goal: '',
    session_date: `Session ${index + 1}`,
    pillar: '',
    tools: '',
    topicsText: '',
    topicGroups: [],
    slides: '',
    video: '',
    notes: '',
    notebook: '',
  };
}

export const EMPTY_COURSE: CourseDraft = {
  slug: '',
  title: '',
  short_title: '',
  partner: '',
  kind: 'Mini-course',
  status: 'upcoming',
  description: '',
  audience: 'Grades 10–11',
  format: '4 × 90 min',
  when_label: '',
  ran_label: '',
  cover_image: '',
  cover_alt: '',
  slides_url: '',
  announcement_url: '',
  announcement_title: '',
  sessions: [createEmptySession(0)],
};

const fileInput = cn(
  field,
  'cursor-pointer py-2.5 file:mr-3 file:rounded-md file:border-0 file:bg-bg-raised file:px-3 file:py-1.5 file:text-sm file:text-text-primary'
);

interface Props {
  mode: 'create' | 'edit';
  initial: CourseDraft;
  save: (fd: FormData) => Promise<{ error?: string | null; success?: boolean; courseId?: string } | undefined>;
  below?: React.ReactNode;
}

export default function CourseEditor({ mode, initial, save, below }: Props) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);

  const [title, setTitle] = useState(initial.title);
  const [slug, setSlug] = useState(initial.slug);
  const [slugTouched, setSlugTouched] = useState(mode === 'edit' || Boolean(initial.slug));
  const [shortTitle, setShortTitle] = useState(initial.short_title);
  const [shortTouched, setShortTouched] = useState(mode === 'edit' || Boolean(initial.short_title));
  const [status, setStatus] = useState<CourseStatus>(initial.status);
  const [sessions, setSessions] = useState<CourseSessionDraft[]>(
    initial.sessions.length > 0 ? initial.sessions : [createEmptySession(0)]
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const effectiveSlug = slugTouched ? slug : slugifyCourseTitle(title);

  function handleTitleChange(val: string) {
    setTitle(val);
    if (!slugTouched) setSlug(slugifyCourseTitle(val));
    if (!shortTouched) setShortTitle(val);
  }

  function updateSession(idx: number, patch: Partial<CourseSessionDraft>) {
    setSessions((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  }

  function moveSession(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= sessions.length) return;
    setSessions((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  }

  function removeSession(idx: number) {
    setSessions((prev) => prev.filter((_, i) => i !== idx));
  }

  function addTopicGroup(sessionIdx: number) {
    setSessions((prev) =>
      prev.map((s, i) =>
        i === sessionIdx ? { ...s, topicGroups: [...s.topicGroups, { title: '', itemsText: '' }] } : s
      )
    );
  }

  function updateTopicGroup(
    sessionIdx: number,
    groupIdx: number,
    patch: Partial<{ title: string; itemsText: string }>
  ) {
    setSessions((prev) =>
      prev.map((s, i) =>
        i === sessionIdx
          ? {
              ...s,
              topicGroups: s.topicGroups.map((g, gi) => (gi === groupIdx ? { ...g, ...patch } : g)),
            }
          : s
      )
    );
  }

  function removeTopicGroup(sessionIdx: number, groupIdx: number) {
    setSessions((prev) =>
      prev.map((s, i) =>
        i === sessionIdx
          ? { ...s, topicGroups: s.topicGroups.filter((_, gi) => gi !== groupIdx) }
          : s
      )
    );
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');

    const missingTitleIdx = sessions.findIndex((s) => !s.title.trim());
    if (sessions.length > 0 && missingTitleIdx >= 0) {
      setError(`Session ${missingTitleIdx + 1} needs a title.`);
      return;
    }

    setBusy(true);
    const fd = new FormData(e.currentTarget);
    fd.set('slug', effectiveSlug);
    fd.set('status', status);

    const coverFile = fd.get('coverFile');
    if (coverFile instanceof File && coverFile.size === 0) {
      fd.delete('coverFile');
    }

    const serializedSessions = sessions.map((s, idx) => ({
      session_number: idx + 1,
      title: s.title.trim(),
      goal: s.goal.trim(),
      session_date: s.session_date.trim() || `Session ${idx + 1}`,
      pillar: s.pillar.trim() || 'Core',
      tools: s.tools.trim(),
      topics: s.topicsText
        .split(/\n|,/)
        .map((t) => t.trim())
        .filter(Boolean),
      topic_groups: s.topicGroups
        .map((g) => ({
          title: g.title.trim(),
          items: g.itemsText
            .split('\n')
            .map((item) => item.trim())
            .filter(Boolean),
        }))
        .filter((g) => g.title.length > 0 && g.items.length > 0),
      materials: {
        ...(s.slides.trim() ? { slides: s.slides.trim() } : {}),
        ...(s.video.trim() ? { video: s.video.trim() } : {}),
        ...(s.notes.trim() ? { notes: s.notes.trim() } : {}),
        ...(s.notebook.trim() ? { notebook: s.notebook.trim() } : {}),
      },
    }));

    fd.set('sessionsJson', JSON.stringify(serializedSessions));

    const res = await save(fd);
    setBusy(false);
    if (res?.error) {
      setError(res.error);
      return;
    }

    router.push('/admin/courses');
    router.refresh();
  }

  const materialCount = sessions.reduce(
    (sum, s) =>
      sum +
      [s.slides, s.video, s.notes, s.notebook].filter((v) => v.trim().length > 0).length,
    0
  );

  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-10">
      <div className="flex min-w-0 flex-1 flex-col gap-5">
        <form ref={formRef} id="course-form" onSubmit={onSubmit} className="flex flex-col gap-5">
          <FormSection n={1} title="Course identity">
            <Field label="Course title" htmlFor="title" required>
              <input
                id="title"
                name="title"
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
                required
                className={field}
                placeholder="e.g. Introduction to Data Science and Artificial Intelligence"
              />
            </Field>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field
                label="Short title"
                htmlFor="shortTitle"
                required
                hint="Shown in breadcrumbs and course outline header."
              >
                <input
                  id="shortTitle"
                  name="shortTitle"
                  value={shortTitle}
                  onChange={(e) => {
                    setShortTouched(true);
                    setShortTitle(e.target.value);
                  }}
                  required
                  className={field}
                  placeholder="e.g. Intro to Data Science & AI"
                />
              </Field>

              <Field
                label="URL slug"
                htmlFor="slug"
                required
                hint={
                  <>
                    Public link:{' '}
                    <span className="font-mono text-text-secondary">
                      /education/{effectiveSlug || 'course-slug'}
                    </span>
                  </>
                }
              >
                <input
                  id="slug"
                  name="slug"
                  value={effectiveSlug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setSlug(e.target.value);
                  }}
                  required
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  pattern="[a-z0-9-]+"
                  className={cn(field, 'font-mono')}
                  placeholder="ds-and-ai-01"
                />
              </Field>
            </div>

            <ShortTextField
              id="description"
              name="description"
              label="Description"
              defaultValue={initial.description}
              hint="One or two sentences shown on the Education page course card."
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Course type" htmlFor="kind" required>
                <input
                  id="kind"
                  name="kind"
                  defaultValue={initial.kind}
                  required
                  className={field}
                  placeholder="Mini-course"
                />
              </Field>
              <Field label="Partner (optional)" htmlFor="partner" hint="Leave empty if hosted solo by The Noders.">
                <input
                  id="partner"
                  name="partner"
                  defaultValue={initial.partner}
                  className={field}
                  placeholder="e.g. PRISEE"
                />
              </Field>
            </div>

            <Field label="Course status">
              <ChoiceCards
                name="status"
                value={status}
                onChange={setStatus}
                columns={3}
                options={[
                  { value: 'upcoming', label: 'Upcoming', sub: 'Announced, not open yet' },
                  { value: 'open', label: 'Open', sub: 'Currently enrolling' },
                  { value: 'ended', label: 'Ended', sub: 'Archive & self-study' },
                ]}
              />
            </Field>
          </FormSection>

          <FormSection n={2} title="Logistics & cover" tone="violet">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Target audience" htmlFor="audience" required>
                <input
                  id="audience"
                  name="audience"
                  defaultValue={initial.audience}
                  required
                  className={field}
                  placeholder="e.g. Grades 10–11"
                />
              </Field>
              <Field label="Format" htmlFor="format" required>
                <input
                  id="format"
                  name="format"
                  defaultValue={initial.format}
                  required
                  className={field}
                  placeholder="e.g. 4 × 90 min"
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="When (card summary)" htmlFor="whenLabel" required>
                <input
                  id="whenLabel"
                  name="whenLabel"
                  defaultValue={initial.when_label}
                  required
                  className={field}
                  placeholder="e.g. April 2026"
                />
              </Field>
              <Field label="Ran (exact dates)" htmlFor="ranLabel" required>
                <input
                  id="ranLabel"
                  name="ranLabel"
                  defaultValue={initial.ran_label}
                  required
                  className={field}
                  placeholder="e.g. 5 – 15 Apr 2026"
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field
                label="Cover image URL (optional)"
                htmlFor="coverImage"
                hint="Paste a 16:9 image URL or upload an image file below."
              >
                <input
                  id="coverImage"
                  name="coverImage"
                  type="url"
                  defaultValue={initial.cover_image}
                  autoCapitalize="none"
                  spellCheck={false}
                  className={field}
                  placeholder="https://…"
                />
              </Field>
              <Field label="Upload cover image (optional)" htmlFor="coverFile" hint="PNG, JPG, WebP or GIF up to 5 MB.">
                <input id="coverFile" name="coverFile" type="file" accept="image/*" className={fileInput} />
              </Field>
            </div>

            <Field label="Cover image alt text (optional)" htmlFor="coverAlt">
              <input
                id="coverAlt"
                name="coverAlt"
                defaultValue={initial.cover_alt}
                className={field}
                placeholder="Describe the cover image for screen readers"
              />
            </Field>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Course-wide slides URL (optional)" htmlFor="slidesUrl">
                <input
                  id="slidesUrl"
                  name="slidesUrl"
                  type="url"
                  defaultValue={initial.slides_url}
                  autoCapitalize="none"
                  spellCheck={false}
                  className={field}
                  placeholder="https://www.canva.com/design/…"
                />
              </Field>
              <Field label="Announcement post URL (optional)" htmlFor="announcementUrl">
                <input
                  id="announcementUrl"
                  name="announcementUrl"
                  type="url"
                  defaultValue={initial.announcement_url}
                  autoCapitalize="none"
                  spellCheck={false}
                  className={field}
                  placeholder="https://www.thenodersptnk.com/posts/…"
                />
              </Field>
            </div>

            <Field label="Announcement card title (optional)" htmlFor="announcementTitle">
              <input
                id="announcementTitle"
                name="announcementTitle"
                defaultValue={initial.announcement_title}
                className={field}
                placeholder="e.g. PRISEE × The Noders: Intro to Data Science & AI course for beginners"
              />
            </Field>
          </FormSection>

          <FormSection
            n={3}
            title="Sessions & learning materials"
            sub="Each session displays its recording, slides, notes and Colab notebook on the course and session pages."
            tone="teal"
          >
            {sessions.length === 0 ? (
              <p className="rounded-xl bg-bg-elevated px-4 py-4 text-[15px] text-text-tertiary">
                No sessions yet. Add the first session below.
              </p>
            ) : (
              <div className="flex flex-col gap-5">
                {sessions.map((s, idx) => (
                  <div
                    key={s.key}
                    className="flex flex-col gap-4 rounded-2xl border border-border-default bg-bg-elevated p-4 sm:p-6"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-default pb-3">
                      <div className="flex items-baseline gap-2.5">
                        <span className="font-mono text-base font-semibold text-blue">
                          Session {String(idx + 1).padStart(2, '0')}
                        </span>
                        {s.title.trim() && (
                          <span className="truncate text-sm text-text-tertiary">{s.title}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => moveSession(idx, -1)}
                          disabled={idx === 0}
                          aria-label={`Move session ${idx + 1} up`}
                          className={buttonClasses({ variant: 'ghost', size: 'sm' })}
                        >
                          <ArrowUp className="h-4 w-4" aria-hidden />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveSession(idx, 1)}
                          disabled={idx === sessions.length - 1}
                          aria-label={`Move session ${idx + 1} down`}
                          className={buttonClasses({ variant: 'ghost', size: 'sm' })}
                        >
                          <ArrowDown className="h-4 w-4" aria-hidden />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeSession(idx)}
                          aria-label={`Remove session ${idx + 1}`}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-error hover:bg-error/10"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden />
                          Remove
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <Field label="Session title" htmlFor={`${s.key}-title`} required>
                        <input
                          id={`${s.key}-title`}
                          value={s.title}
                          onChange={(e) => updateSession(idx, { title: e.target.value })}
                          required
                          className={field}
                          placeholder="e.g. Data Science thinking & the standard workflow"
                        />
                      </Field>
                      <Field label="Date label" htmlFor={`${s.key}-date`} required>
                        <input
                          id={`${s.key}-date`}
                          value={s.session_date}
                          onChange={(e) => updateSession(idx, { session_date: e.target.value })}
                          required
                          className={field}
                          placeholder="e.g. Sun 5 Apr"
                        />
                      </Field>
                    </div>

                    <Field label="Goal" htmlFor={`${s.key}-goal`} required>
                      <input
                        id={`${s.key}-goal`}
                        value={s.goal}
                        onChange={(e) => updateSession(idx, { goal: e.target.value })}
                        required
                        className={field}
                        placeholder="One sentence explaining what students get out of this session."
                      />
                    </Field>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <Field label="Pillar" htmlFor={`${s.key}-pillar`} required hint="Shown in the course structure strip.">
                        <input
                          id={`${s.key}-pillar`}
                          value={s.pillar}
                          onChange={(e) => updateSession(idx, { pillar: e.target.value })}
                          required
                          className={field}
                          placeholder="e.g. Foundations, Tables, Images, Text"
                        />
                      </Field>
                      <Field label="Tools" htmlFor={`${s.key}-tools`} hint="Shown under the pillar in the hero strip.">
                        <input
                          id={`${s.key}-tools`}
                          value={s.tools}
                          onChange={(e) => updateSession(idx, { tools: e.target.value })}
                          className={field}
                          placeholder="e.g. SQL · Pandas · Matplotlib"
                        />
                      </Field>
                    </div>

                    <Field
                      label="Topics summary"
                      htmlFor={`${s.key}-topics`}
                      hint="Comma or newline separated chips shown on the course syllabus."
                    >
                      <input
                        id={`${s.key}-topics`}
                        value={s.topicsText}
                        onChange={(e) => updateSession(idx, { topicsText: e.target.value })}
                        className={field}
                        placeholder="SQL queries, cleaning with Pandas, charts that answer a question"
                      />
                    </Field>

                    <fieldset className="rounded-xl border border-border-default bg-bg-surface p-4">
                      <legend className="px-1.5 text-sm font-semibold text-blue">Learning materials</legend>
                      <div className="mt-2 grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Field label="Recording URL (YouTube)" htmlFor={`${s.key}-video`}>
                          <input
                            id={`${s.key}-video`}
                            type="url"
                            value={s.video}
                            onChange={(e) => updateSession(idx, { video: e.target.value })}
                            autoCapitalize="none"
                            spellCheck={false}
                            className={field}
                            placeholder="https://www.youtube.com/watch?v=…"
                          />
                        </Field>
                        <Field label="Slides URL (Canva / Google Slides)" htmlFor={`${s.key}-slides`}>
                          <input
                            id={`${s.key}-slides`}
                            type="url"
                            value={s.slides}
                            onChange={(e) => updateSession(idx, { slides: e.target.value })}
                            autoCapitalize="none"
                            spellCheck={false}
                            className={field}
                            placeholder="https://www.canva.com/design/…/view"
                          />
                        </Field>
                        <Field label="Notes URL (Google Docs / PDF)" htmlFor={`${s.key}-notes`}>
                          <input
                            id={`${s.key}-notes`}
                            type="url"
                            value={s.notes}
                            onChange={(e) => updateSession(idx, { notes: e.target.value })}
                            autoCapitalize="none"
                            spellCheck={false}
                            className={field}
                            placeholder="https://docs.google.com/document/d/…/pub"
                          />
                        </Field>
                        <Field label="Notebook URL (Google Colab)" htmlFor={`${s.key}-notebook`}>
                          <input
                            id={`${s.key}-notebook`}
                            type="url"
                            value={s.notebook}
                            onChange={(e) => updateSession(idx, { notebook: e.target.value })}
                            autoCapitalize="none"
                            spellCheck={false}
                            className={field}
                            placeholder="https://colab.research.google.com/drive/…"
                          />
                        </Field>
                      </div>
                    </fieldset>

                    <div className="flex flex-col gap-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold">
                          In this session — topic groups (optional)
                        </span>
                        <button
                          type="button"
                          onClick={() => addTopicGroup(idx)}
                          className={buttonClasses({ variant: 'outline', size: 'sm' })}
                        >
                          <Plus className="h-4 w-4" aria-hidden />
                          Add topic group
                        </button>
                      </div>

                      {s.topicGroups.map((g, gi) => (
                        <div
                          key={gi}
                          className="flex flex-col gap-3 rounded-xl border border-border-default bg-bg-surface p-4"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <label
                              htmlFor={`${s.key}-tg-${gi}-title`}
                              className="text-xs font-semibold uppercase tracking-wide text-text-muted"
                            >
                              Group {gi + 1}
                            </label>
                            <button
                              type="button"
                              onClick={() => removeTopicGroup(idx, gi)}
                              className="text-xs font-semibold text-error hover:underline"
                            >
                              Remove group
                            </button>
                          </div>
                          <input
                            id={`${s.key}-tg-${gi}-title`}
                            value={g.title}
                            onChange={(e) => updateTopicGroup(idx, gi, { title: e.target.value })}
                            className={field}
                            placeholder="Group heading (e.g. Overview, Hands-on)"
                          />
                          <textarea
                            aria-label={`Group ${gi + 1} items (one per line)`}
                            value={g.itemsText}
                            onChange={(e) => updateTopicGroup(idx, gi, { itemsText: e.target.value })}
                            rows={3}
                            className={area}
                            placeholder={'One bullet item per line\nWhat data science is\nThe 3 pillars: tables, vision, NLP'}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => setSessions((prev) => [...prev, createEmptySession(prev.length)])}
              className={buttonClasses({ variant: 'outline', className: 'self-start' })}
            >
              <Plus className="h-4 w-4" aria-hidden />
              Add session
            </button>
          </FormSection>
        </form>
        {below}
      </div>

      <aside className="flex w-full flex-col gap-4 lg:sticky lg:top-[90px] lg:w-[320px] lg:shrink-0">
        <div className="flex flex-col gap-3 rounded-[18px] bg-navy p-6 text-white">
          <span className="text-[13px] font-semibold text-navy-text">
            {mode === 'create' ? 'New course' : 'Editing course'}
          </span>
          <ul className="flex flex-col gap-1.5 text-[15px] text-navy-text">
            <li>Status: {status === 'open' ? 'Open' : status === 'upcoming' ? 'Upcoming' : 'Ended'}</li>
            <li>
              {sessions.length} {sessions.length === 1 ? 'session' : 'sessions'}
            </li>
            <li>
              {materialCount} learning {materialCount === 1 ? 'material' : 'materials'} linked
            </li>
          </ul>
          <FormMessage error={error} />
          <button
            type="submit"
            form="course-form"
            disabled={busy}
            className={buttonClasses({ variant: 'primary', size: 'lg', className: 'mt-1 w-full' })}
          >
            {busy ? 'Saving…' : mode === 'create' ? 'Create course' : 'Save changes'}
          </button>
          <Link href="/admin/courses" className="text-center text-sm text-navy-text hover:text-white">
            Cancel
          </Link>
        </div>
      </aside>
    </div>
  );
}
