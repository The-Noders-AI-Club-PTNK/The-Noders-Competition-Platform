'use client';

import { useId, useRef, useState } from 'react';
import Link from 'next/link';
import type { Course, CourseSession } from '@/lib/data/courses';
import type { PracticeSummary } from '@/lib/data/practice';
import { resolveMaterialEmbedUrl } from '@/lib/courses/embed';
import { Markdown } from '@/components/ui/Markdown';
import { cn } from '@/lib/utils/cn';
import { HomeworkList } from './HomeworkList';
import { VideoPlayer, youtubeIdFromUrl } from './VideoPlayer';

type Tab = 'video' | 'slides' | 'notes';

const TABS: { id: Tab; label: string; open: string }[] = [
  { id: 'video', label: 'Recording', open: 'Watch recording' },
  { id: 'slides', label: 'Slides', open: 'Open slides' },
  { id: 'notes', label: 'Notes', open: 'Open notes' },
];

function embedUrl(tab: Tab, s: CourseSession): string | null {
  if (tab === 'slides' && s.materials.slides) {
    return resolveMaterialEmbedUrl('slides', s.materials.slides);
  }
  if (tab === 'notes' && s.materials.notes) {
    return resolveMaterialEmbedUrl('notes', s.materials.notes);
  }
  return null;
}

/** Course player matching The-Noders-PTNK's SessionPlayer: outline on the left, active material in the middle. */
export function SessionPlayer({ course, session, homework = [] }: { course: Course; session: CourseSession; homework?: PracticeSummary[] }) {
  const baseId = useId();
  const available = TABS.filter((t) => Boolean(session.materials[t.id]));
  const [tab, setTab] = useState<Tab>(available[0]?.id ?? 'video');
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const idx = course.sessions.findIndex((s) => s.session_number === session.session_number);
  const prev = idx > 0 ? course.sessions[idx - 1] : undefined;
  const next = idx >= 0 && idx < course.sessions.length - 1 ? course.sessions[idx + 1] : undefined;

  const openUrl = session.materials[tab];
  const current = TABS.find((t) => t.id === tab) ?? TABS[0];
  const openLabel =
    tab === 'video' && openUrl && youtubeIdFromUrl(openUrl) ? 'Watch on YouTube' : current.open;

  function onTabKeyDown(e: React.KeyboardEvent<HTMLButtonElement>, i: number) {
    if (available.length <= 1) return;
    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (i + 1) % available.length;
    else if (e.key === 'ArrowLeft') nextIdx = (i - 1 + available.length) % available.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = available.length - 1;
    if (nextIdx < 0) return;

    e.preventDefault();
    const target = available[nextIdx];
    setTab(target.id);
    tabRefs.current[nextIdx]?.focus();
  }

  return (
    <div>
      {/* Slim navy course bar — keeps focus on the learning materials */}
      <section className="band">
        <div className="shell flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5 py-[18px]">
          <nav aria-label="Breadcrumb" className="text-[15px] text-navy-text">
            <Link href="/education" className="hover:text-white">
              Education
            </Link>
            <span aria-hidden="true" className="mx-2 opacity-60">
              /
            </span>
            <Link href={`/education/${course.slug}`} className="font-semibold text-white hover:text-navy-text">
              {course.short_title}
            </Link>
          </nav>
          <div className="flex items-center gap-3.5 text-sm text-navy-text">
            <span>
              Session {idx >= 0 ? idx + 1 : session.session_number} of {course.sessions.length}
            </span>
            <span aria-hidden="true" className="flex gap-1">
              {course.sessions.map((s) => (
                <span
                  key={s.id}
                  className={cn(
                    'h-1 w-7 rounded-sm',
                    s.session_number <= session.session_number ? 'bg-white' : 'bg-white/30'
                  )}
                />
              ))}
            </span>
          </div>
        </div>
      </section>

      <div className="shell flex flex-wrap items-start gap-x-12 gap-y-10 pb-20 pt-10 sm:pb-28">
        {/* Outline — after the content on narrow screens */}
        <nav
          aria-label="Course outline"
          className="order-2 min-w-0 flex-[1_1_280px] lg:order-none lg:sticky lg:top-[100px] lg:flex-[0_1_280px]"
        >
          <h2 className="mb-3 text-[13px] font-semibold tracking-[0.02em] text-text-muted">COURSE OUTLINE</h2>
          <ol className="flex flex-col gap-1">
            {course.sessions.map((s) => {
              const isCurrent = s.session_number === session.session_number;
              return (
                <li key={s.id}>
                  <Link
                    href={`/education/${course.slug}/session/${s.session_number}`}
                    aria-current={isCurrent ? 'page' : undefined}
                    className={cn(
                      'flex gap-3 rounded-lg px-3.5 py-3 transition-colors',
                      isCurrent
                        ? 'bg-bg-surface text-white'
                        : 'text-text-tertiary hover:bg-white/[0.03] hover:text-text-primary'
                    )}
                  >
                    <span className={cn('pt-0.5 font-mono text-[13px]', isCurrent ? 'text-blue' : 'text-text-disabled')}>
                      {String(s.session_number).padStart(2, '0')}
                    </span>
                    <span className={cn('text-[15px] leading-snug', isCurrent ? 'font-bold' : 'font-medium')}>
                      {s.title}
                    </span>
                  </Link>
                  {isCurrent && (
                    <ul className="mb-2 ml-10 mt-1 flex flex-col gap-0.5 text-sm">
                      {available.map((t) => (
                        <li key={t.id}>
                          <button
                            type="button"
                            onClick={() => setTab(t.id)}
                            className={cn(
                              'py-1.5 text-left',
                              tab === t.id ? 'font-semibold text-white' : 'text-text-muted hover:text-text-primary'
                            )}
                          >
                            {t.label}
                          </button>
                        </li>
                      ))}
                      {s.materials.notebook && (
                        <li>
                          <a
                            href={s.materials.notebook}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-block py-1.5 text-text-muted hover:text-text-primary"
                          >
                            Notebook ↗
                          </a>
                        </li>
                      )}
                    </ul>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>

        <div className="order-1 min-w-0 flex-[1_1_640px] lg:order-none">
          <p className="mb-1.5 font-mono text-sm text-blue">
            Session {String(session.session_number).padStart(2, '0')} · {session.session_date}
          </p>
          <h1 className="mb-2 text-[28px] font-bold leading-[1.12] tracking-[-0.03em] text-text-primary sm:text-[34px] lg:text-[40px]">
            {session.title}
          </h1>
          <Markdown variant="compact" className="mb-7 text-lg text-text-tertiary">
            {session.goal}
          </Markdown>

          {available.length > 0 ? (
            <>
              <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
                <div
                  role="tablist"
                  aria-label="Session materials"
                  className="flex flex-nowrap gap-1.5 overflow-x-auto rounded-lg bg-bg-surface p-1 scrollbar-none"
                >
                  {available.map((t, i) => {
                    const selected = tab === t.id;
                    return (
                      <button
                        key={t.id}
                        ref={(el) => {
                          tabRefs.current[i] = el;
                        }}
                        id={`${baseId}-tab-${t.id}`}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        tabIndex={selected ? 0 : -1}
                        onClick={() => setTab(t.id)}
                        onKeyDown={(e) => onTabKeyDown(e, i)}
                        className={cn(
                          'relative min-h-[38px] shrink-0 whitespace-nowrap rounded-md px-4 text-[15px] font-medium transition-colors',
                          selected
                            ? 'bg-navy text-white after:absolute after:inset-x-3 after:bottom-0 after:border-b-2 after:border-blue'
                            : 'text-text-tertiary hover:text-text-primary'
                        )}
                      >
                        {t.label}
                      </button>
                    );
                  })}
                </div>
                {openUrl && (
                  <a
                    href={openUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm font-semibold text-blue hover:text-text-primary"
                  >
                    {openLabel} ↗
                  </a>
                )}
              </div>

              <div role="tabpanel" aria-labelledby={`${baseId}-tab-${tab}`} tabIndex={0}>
                {tab === 'video' && session.materials.video ? (
                  <VideoPlayer url={session.materials.video} title={`Session ${session.session_number} recording`} />
                ) : (
                  (() => {
                    const src = embedUrl(tab, session);
                    if (!src) return null;
                    const isDrivePreview = src.includes('drive.google.com/file/');
                    return (
                      <div
                        className={cn(
                          'relative overflow-hidden rounded-xl bg-bg-surface',
                          tab === 'slides' ? 'aspect-video' : 'h-[640px]'
                        )}
                      >
                        <iframe
                          key={tab}
                          src={src}
                          title={`Session ${session.session_number} ${current.label.toLowerCase()}`}
                          loading="lazy"
                          allow="autoplay; fullscreen"
                          allowFullScreen
                          className={cn(
                            'absolute inset-0 h-full w-full border-0',
                            tab === 'notes' && !isDrivePreview && 'bg-white'
                          )}
                        />
                      </div>
                    );
                  })()
                )}
              </div>
            </>
          ) : (
            <div className="rounded-xl bg-bg-surface px-6 py-8 text-text-tertiary">
              No recording, slides, or notes have been attached to this session yet.
            </div>
          )}

          {session.materials.notebook && (
            <a
              href={session.materials.notebook}
              target="_blank"
              rel="noopener noreferrer"
              className="group mt-6 flex flex-wrap items-center gap-x-6 gap-y-4 rounded-xl bg-bg-surface px-6 py-[22px]"
            >
              <span className="flex h-12 w-12 flex-none items-center justify-center rounded-[10px] bg-navy font-mono text-[15px] text-white">
                {'{ }'}
              </span>
              <span className="min-w-0 flex-[1_1_320px]">
                <span className="block text-[13px] text-text-muted">Next step, after watching</span>
                <span className="block text-lg font-bold text-text-primary transition-colors group-hover:text-blue">
                  Do the practice notebook
                </span>
              </span>
              <span className="font-semibold text-blue">
                {session.materials.notebook.includes('colab.research.google.com')
                  ? 'Open in Colab ↗'
                  : 'Open notebook ↗'}
              </span>
            </a>
          )}

          {homework.length > 0 && (
            <div className="mt-14">
              <h2 className="mb-[18px] text-[22px] font-bold tracking-[-0.015em] text-text-primary">Homework</h2>
              <HomeworkList items={homework} />
            </div>
          )}

          {session.topic_groups.length > 0 ? (
            <>
              <h2 className="mb-[18px] mt-14 text-[22px] font-bold tracking-[-0.015em] text-text-primary">
                In this session
              </h2>
              <div className="grid grid-cols-1 gap-x-10 gap-y-8 sm:grid-cols-2">
                {session.topic_groups.map((g, gi) => (
                  <div key={`${g.title}-${gi}`}>
                    <h3 className="mb-2 text-[15px] font-semibold text-blue">
                      <Markdown variant="inline">{g.title}</Markdown>
                    </h3>
                    <ul className="border-b border-border-default">
                      {g.items.map((item, ii) => (
                        <li key={ii} className="border-t border-border-default py-2.5 text-text-secondary">
                          <Markdown variant="compact">{item}</Markdown>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </>
          ) : session.topics.length > 0 ? (
            <>
              <h2 className="mb-[18px] mt-14 text-[22px] font-bold tracking-[-0.015em] text-text-primary">
                In this session
              </h2>
              <ul className="border-b border-border-default">
                {session.topics.map((topic, ti) => (
                  <li key={ti} className="border-t border-border-default py-2.5 text-text-secondary">
                    <Markdown variant="compact">{topic}</Markdown>
                  </li>
                ))}
              </ul>
            </>
          ) : null}

          <nav aria-label="Session navigation" className="mt-14 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {prev ? (
              <Link
                href={`/education/${course.slug}/session/${prev.session_number}`}
                className="group rounded-xl border border-[#2A2E37] px-[22px] py-5"
              >
                <span className="block text-[13px] text-text-muted">
                  ← Previous · Session {String(prev.session_number).padStart(2, '0')}
                </span>
                <span className="block font-bold leading-snug text-text-primary transition-colors group-hover:text-blue">
                  {prev.title}
                </span>
              </Link>
            ) : (
              <Link
                href={`/education/${course.slug}`}
                className="group rounded-xl border border-[#2A2E37] px-[22px] py-5"
              >
                <span className="block text-[13px] text-text-muted">← Back to</span>
                <span className="block font-bold leading-snug text-text-primary transition-colors group-hover:text-blue">
                  Course overview
                </span>
              </Link>
            )}

            {next ? (
              <Link
                href={`/education/${course.slug}/session/${next.session_number}`}
                className="group rounded-xl border border-[#4A6BA8] bg-navy/35 px-[22px] py-5 text-right"
              >
                <span className="block text-[13px] text-text-tertiary">
                  Next · Session {String(next.session_number).padStart(2, '0')} →
                </span>
                <span className="block font-bold leading-snug text-text-primary transition-colors group-hover:text-blue">
                  {next.title}
                </span>
              </Link>
            ) : (
              <Link
                href="/competitions"
                className="group rounded-xl border border-[#4A6BA8] bg-navy/35 px-[22px] py-5 text-right"
              >
                <span className="block text-[13px] text-text-tertiary">You finished the course →</span>
                <span className="block font-bold leading-snug text-text-primary transition-colors group-hover:text-blue">
                  Put it to use in a contest
                </span>
              </Link>
            )}
          </nav>
        </div>
      </div>
    </div>
  );
}
