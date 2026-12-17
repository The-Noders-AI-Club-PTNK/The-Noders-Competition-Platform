import Link from 'next/link';
import type { PracticeSummary } from '@/lib/data/practice';
import { metricShortName } from '@/lib/constants';
import { metricDecimals } from '@/lib/leaderboard';

/** Homework links for a course or a session, with the viewer's best score. */
export function HomeworkList({ items }: { items: PracticeSummary[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {items.map((p) => (
        <li key={p.id}>
          <Link
            href={`/practice/${p.id}`}
            className="group flex flex-wrap items-center justify-between gap-x-5 gap-y-1 rounded-lg bg-bg-surface px-4 py-3 transition-colors hover:bg-bg-elevated"
          >
            <span className="min-w-0">
              <span className="block text-[13px] text-text-muted">
                Homework · {metricShortName(p.scoring_metric)}
                {p.difficulty && <span className="capitalize"> · {p.difficulty}</span>}
              </span>
              <span className="block font-semibold leading-snug text-text-primary transition-colors group-hover:text-blue">{p.title}</span>
            </span>
            <span className="shrink-0 text-sm font-semibold text-blue">
              {p.yourBest !== null ? `Your best: ${p.yourBest.toFixed(metricDecimals(p.scoring_metric))}` : 'Start →'}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
