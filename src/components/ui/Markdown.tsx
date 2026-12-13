import { Children, Fragment } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { cn } from '@/lib/utils/cn';

export interface MarkdownProps {
  children: string;
  className?: string;
  /** Text colour class for section numbers and list markers (e.g. a phase or domain colour). */
  accent?: string;
  /**
   * - 'document': full problem-statement typography with numbered section dividers (default)
   * - 'compact': card/description/goal typography that inherits surrounding text colour & size
   * - 'inline': single-line / inline-only flow (e.g. chips, headings, list summaries)
   */
  variant?: 'document' | 'compact' | 'inline';
  /** Surface tone: 'default' for dark slate surfaces, 'navy' for .band hero headers. */
  tone?: 'default' | 'navy';
  /** Render links as styled spans (use when Markdown sits inside an enclosing <Link>). */
  noLinks?: boolean;
  /** Extra classes for rendered <a> tags (e.g. 'relative z-10' inside stretched-link cards). */
  linkClassName?: string;
}

/*
 * Typography for problem statements — one scale for every contest and practice page.
 *
 *   Section (##)       22px / bold / primary, number in mono accent, rule above
 *   Sub-section (###)  18px / semibold / primary
 *   Label (####)       13px / semibold / uppercase / tertiary
 *   Body               16px (15px on phones) / 1.75 / secondary, max 72ch
 *   Bold               semibold / primary — used for labels and key terms
 *   Italic             italic / secondary — used for notes and citations
 *   Code               mono 13px on raised chip
 */
const BODY = 'text-[0.9375rem] leading-[1.75] text-text-secondary sm:text-base';

/** "1. Problem Overview" → [number, title] so the number can be styled apart. */
function splitNumber(children: React.ReactNode): [string | null, React.ReactNode] {
  const arr = Children.toArray(children);
  const first = arr[0];
  if (typeof first === 'string') {
    const m = first.match(/^(\d{1,2})\.\s+([\s\S]*)$/);
    if (m) return [m[1].padStart(2, '0'), [m[2], ...arr.slice(1)]];
  }
  return [null, children];
}

function buildComponents({
  accent,
  variant,
  tone,
  noLinks,
  linkClassName,
}: {
  accent: string;
  variant: 'document' | 'compact' | 'inline';
  tone: 'default' | 'navy';
  noLinks: boolean;
  linkClassName?: string;
}): Components {
  const isNavy = tone === 'navy';

  const anchor: Components['a'] = ({ children, href }) => {
    if (noLinks) {
      return <span className="underline underline-offset-2">{children}</span>;
    }
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(
          'break-words underline underline-offset-2',
          isNavy ? 'text-white hover:text-navy-text' : 'text-blue hover:text-blue-soft',
          linkClassName
        )}
      >
        {children}
      </a>
    );
  };

  const strongClass = isNavy ? 'font-semibold text-white' : 'font-semibold text-text-primary';
  const inlineCodeClass = isNavy
    ? 'rounded bg-white/15 px-1.5 py-0.5 font-mono text-[0.85em] text-white'
    : 'rounded-md bg-bg-raised px-1.5 py-0.5 font-mono text-[0.85em] text-text-primary';

  const checkboxInput: Components['input'] = ({ type, checked }) =>
    type === 'checkbox' ? (
      <input
        type="checkbox"
        checked={Boolean(checked)}
        readOnly
        disabled
        aria-label="Task item"
        className="mr-2 h-4 w-4 rounded border-border-subtle align-middle accent-blue"
      />
    ) : null;

  if (variant === 'inline') {
    return {
      h1: ({ children }) => <strong className={strongClass}>{children}</strong>,
      h2: ({ children }) => <strong className={strongClass}>{children}</strong>,
      h3: ({ children }) => <strong className={strongClass}>{children}</strong>,
      h4: ({ children }) => <strong className={strongClass}>{children}</strong>,
      h5: ({ children }) => <strong className={strongClass}>{children}</strong>,
      h6: ({ children }) => <strong className={strongClass}>{children}</strong>,
      p: ({ children }) => <Fragment>{children}</Fragment>,
      ul: ({ children }) => <span className="inline">{children}</span>,
      ol: ({ children }) => <span className="inline">{children}</span>,
      li: ({ children }) => <span className="inline [&:not(:last-child)]:mr-2">• {children}</span>,
      a: anchor,
      strong: ({ children }) => <strong className={strongClass}>{children}</strong>,
      em: ({ children }) => <em className="italic">{children}</em>,
      del: ({ children }) => <del className="line-through opacity-75">{children}</del>,
      code: ({ children }) => <code className={inlineCodeClass}>{children}</code>,
      pre: ({ children }) => <span className="font-mono text-[0.85em]">{children}</span>,
      blockquote: ({ children }) => <span className="italic opacity-90">{children}</span>,
      img: ({ src, alt, title }) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={alt ?? ''}
          title={title}
          loading="lazy"
          className="my-1 inline-block max-h-24 max-w-full rounded-md border border-border-default object-contain align-middle"
        />
      ),
      input: checkboxInput,
      hr: () => <span> · </span>,
    };
  }

  if (variant === 'compact') {
    const headingText = isNavy ? 'text-white' : 'text-text-primary';
    return {
      h1: ({ children }) => <h3 className={cn('mb-2 mt-4 text-lg font-bold leading-snug first:mt-0', headingText)}>{children}</h3>,
      h2: ({ children }) => <h4 className={cn('mb-1.5 mt-3.5 text-base font-bold leading-snug first:mt-0', headingText)}>{children}</h4>,
      h3: ({ children }) => <h5 className={cn('mb-1 mt-3 text-[0.9375rem] font-semibold leading-snug first:mt-0', headingText)}>{children}</h5>,
      h4: ({ children }) => <h6 className={cn('mb-1 mt-2.5 text-xs font-semibold uppercase tracking-[0.06em] first:mt-0', isNavy ? 'text-navy-text' : 'text-text-tertiary')}>{children}</h6>,
      h5: ({ children }) => <h6 className={cn('mb-1 mt-2.5 text-xs font-semibold uppercase tracking-[0.06em] first:mt-0', isNavy ? 'text-navy-text' : 'text-text-tertiary')}>{children}</h6>,
      h6: ({ children }) => <h6 className={cn('mb-1 mt-2.5 text-xs font-semibold uppercase tracking-[0.06em] first:mt-0', isNavy ? 'text-navy-text' : 'text-text-tertiary')}>{children}</h6>,
      p: ({ children }) => <p className="mb-2.5 leading-relaxed last:mb-0">{children}</p>,
      ul: ({ children }) => (
        <ul
          className={cn(
            'mb-2.5 list-disc space-y-1 pl-5 last:mb-0',
            isNavy ? 'marker:text-white/70' : accent.replace('text-', 'marker:text-')
          )}
        >
          {children}
        </ul>
      ),
      ol: ({ children }) => (
        <ol
          className={cn(
            'mb-2.5 list-decimal space-y-1 pl-5 last:mb-0 marker:font-mono marker:text-xs',
            isNavy ? 'marker:text-white/70' : 'marker:text-text-muted'
          )}
        >
          {children}
        </ol>
      ),
      li: ({ children }) => <li className="pl-1 [&>p]:mb-0">{children}</li>,
      a: anchor,
      strong: ({ children }) => <strong className={strongClass}>{children}</strong>,
      em: ({ children }) => <em className="italic">{children}</em>,
      del: ({ children }) => <del className="line-through opacity-75">{children}</del>,
      code: ({ children, className: cls }) => {
        const isBlock = /language-/.test(cls ?? '') || (typeof children === 'string' && children.includes('\n'));
        if (isBlock) {
          return <code className="font-mono text-[0.8125rem] leading-relaxed text-text-secondary">{children}</code>;
        }
        return <code className={inlineCodeClass}>{children}</code>;
      },
      pre: ({ children }) => (
        <pre className="mb-2.5 overflow-x-auto rounded-lg bg-bg-primary/90 p-3 text-xs last:mb-0">{children}</pre>
      ),
      blockquote: ({ children }) => (
        <blockquote
          className={cn(
            'mb-2.5 rounded-lg border-l-2 px-3.5 py-2 last:mb-0',
            isNavy ? 'border-white/30 bg-white/[0.06] text-navy-text' : 'border-border-subtle bg-bg-elevated/80 text-text-tertiary'
          )}
        >
          {children}
        </blockquote>
      ),
      img: ({ src, alt, title }) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={alt ?? ''}
          title={title}
          loading="lazy"
          className="my-2.5 block max-h-[320px] max-w-full rounded-lg border border-border-default bg-bg-primary/60 object-contain"
        />
      ),
      table: ({ children }) => (
        <div className="mb-2.5 overflow-x-auto rounded-lg bg-bg-elevated last:mb-0">
          <table className="w-full border-collapse text-sm">{children}</table>
        </div>
      ),
      th: ({ children }) => (
        <th className="border-b border-border-default px-3 py-2 text-left text-xs font-semibold text-text-tertiary">
          {children}
        </th>
      ),
      td: ({ children }) => (
        <td className="border-t border-border-default px-3 py-2 align-top text-text-secondary">
          {children}
        </td>
      ),
      input: checkboxInput,
      hr: () => <hr className={cn('my-4', isNavy ? 'border-white/20' : 'border-border-default')} />,
    };
  }

  const Section = ({ children }: { children?: React.ReactNode }) => {
    const [num, rest] = splitNumber(children);
    return (
      <h3 className="mb-4 mt-10 flex items-baseline gap-3 border-t border-border-default pt-8 text-[1.25rem] font-bold leading-snug text-text-primary first:mt-0 first:border-t-0 first:pt-0 sm:text-[1.375rem]">
        {num && <span className={cn('font-mono text-base font-medium', accent)}>{num}</span>}
        <span>{rest}</span>
      </h3>
    );
  };

  return {
    h1: Section,
    h2: Section,
    h3: ({ children }) => <h4 className="mb-3 mt-7 text-[1.0625rem] font-semibold leading-snug text-text-primary first:mt-0 sm:text-lg">{children}</h4>,
    h4: ({ children }) => <h5 className="mb-2.5 mt-6 text-[0.8125rem] font-semibold uppercase tracking-[0.06em] text-text-tertiary first:mt-0">{children}</h5>,
    h5: ({ children }) => <h5 className="mb-2.5 mt-6 text-[0.8125rem] font-semibold uppercase tracking-[0.06em] text-text-tertiary first:mt-0">{children}</h5>,
    h6: ({ children }) => <h5 className="mb-2.5 mt-6 text-[0.8125rem] font-semibold uppercase tracking-[0.06em] text-text-tertiary first:mt-0">{children}</h5>,
    p: ({ children }) => <p className={cn(BODY, 'mb-4 max-w-[72ch] last:mb-0')}>{children}</p>,
    ul: ({ children }) => <ul className={cn('mb-5 max-w-[72ch] list-disc space-y-2.5 pl-5 last:mb-0', accent.replace('text-', 'marker:text-'))}>{children}</ul>,
    ol: ({ children }) => <ol className="mb-5 max-w-[72ch] list-decimal space-y-2.5 pl-6 last:mb-0 marker:font-mono marker:text-sm marker:text-text-muted">{children}</ol>,
    li: ({ children }) => <li className={cn(BODY, 'pl-1.5 [&>p]:mb-0')}>{children}</li>,
    a: anchor,
    strong: ({ children }) => <strong className="font-semibold text-text-primary">{children}</strong>,
    em: ({ children }) => <em className="italic text-text-secondary">{children}</em>,
    del: ({ children }) => <del className="text-text-muted line-through">{children}</del>,
    code: ({ children, className: cls }) => {
      const isBlock = /language-/.test(cls ?? '') || (typeof children === 'string' && children.includes('\n'));
      if (isBlock) return <code className="font-mono text-[0.8125rem] leading-relaxed text-text-secondary">{children}</code>;
      return <code className="whitespace-nowrap rounded-md bg-bg-raised px-1.5 py-0.5 font-mono text-[0.8125rem] text-text-primary">{children}</code>;
    },
    pre: ({ children }) => <pre className="mb-5 overflow-x-auto rounded-xl bg-bg-primary p-4 last:mb-0">{children}</pre>,
    blockquote: ({ children }) => <blockquote className="mb-5 max-w-[72ch] rounded-xl border-l-[3px] border-border-subtle bg-bg-elevated px-5 py-3.5 last:mb-0 [&_p]:text-text-tertiary">{children}</blockquote>,
    img: ({ src, alt, title }) => (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={alt ?? ''}
        title={title}
        loading="lazy"
        className="my-5 block max-h-[520px] max-w-full rounded-xl border border-border-default bg-bg-primary object-contain"
      />
    ),
    table: ({ children }) => (
      <div className="mb-5 overflow-x-auto rounded-xl bg-bg-elevated last:mb-0">
        <table className="w-full border-collapse text-[0.9375rem]">{children}</table>
      </div>
    ),
    th: ({ children }) => <th className="border-b border-border-default px-4 py-3 text-left text-[0.8125rem] font-semibold text-text-tertiary">{children}</th>,
    td: ({ children }) => <td className="border-t border-border-default px-4 py-3 align-top text-text-secondary first:font-semibold first:text-text-primary">{children}</td>,
    input: checkboxInput,
    hr: () => <hr className="my-8 border-border-default" />,
  };
}

export function Markdown({
  children,
  className,
  accent = 'text-blue',
  variant = 'document',
  tone = 'default',
  noLinks = false,
  linkClassName,
}: MarkdownProps) {
  const text = (children ?? '').replace(/\r\n?/g, '\n').trim();
  const Wrapper = variant === 'inline' ? 'span' : 'div';
  return (
    <Wrapper className={cn('break-words', className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={buildComponents({ accent, variant, tone, noLinks, linkClassName })}
      >
        {text}
      </ReactMarkdown>
    </Wrapper>
  );
}
