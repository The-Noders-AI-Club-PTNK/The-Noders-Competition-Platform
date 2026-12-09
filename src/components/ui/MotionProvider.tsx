'use client';

import { useEffect } from 'react';

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const isReactHydrated = (el: Element): boolean =>
  Object.keys(el).some((k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$'));

/**
 * Site-wide motion helpers, mounted once in the root layout:
 *
 * 1. Scroll reveal: elements marked `data-reveal` (or `data-reveal-group`,
 *    whose children stagger) fade up the first time they enter the viewport.
 *    Anything already on screen is shown immediately, so nothing flickers on
 *    load, and without JS everything is simply visible.
 * 2. Smooth in-page anchors: clicks on `href="#id"` links glide to the target
 *    (respecting its scroll-margin) instead of jumping.
 */
export default function MotionProvider() {
  useEffect(() => {
    if (reduced() || !('IntersectionObserver' in window)) return;
    const SEL = '[data-reveal], [data-reveal-group]';
    const observed = new WeakSet<HTMLElement>();

    const reveal = (el: HTMLElement, immediate = false) => {
      if (el.dataset.shown !== undefined) return;
      el.dataset.shown = '';
      if (immediate) {
        el.dataset.done = '';
      } else {
        window.setTimeout(() => {
          el.dataset.done = '';
        }, 1100);
      }
    };

    const isInViewport = (el: HTMLElement) => {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return false;
      const vh = window.innerHeight || document.documentElement.clientHeight;
      return rect.top < vh && rect.bottom > 0;
    };

    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const el = e.target as HTMLElement;
          if (el.closest('[hidden], template') || !isReactHydrated(el)) continue;
          reveal(el);
          io.unobserve(el);
        }
      },
      { rootMargin: '0px', threshold: 0 }
    );

    const take = (el: HTMLElement, immediate = false): boolean => {
      if (el.dataset.shown !== undefined) return true;
      if (el.closest('[hidden], template')) return false;
      // Wait until React hydrates streamed Suspense nodes before mutating data-* attributes.
      if (!isReactHydrated(el)) return false;

      if (isInViewport(el)) {
        reveal(el, immediate);
        io.unobserve(el);
        return true;
      }
      if (!observed.has(el)) {
        observed.add(el);
        io.observe(el);
      }
      return true;
    };

    let rafId = 0;
    let settleTimer = 0;
    let retryTimer = 0;
    let retryCount = 0;

    const checkVisible = (immediate = false) => {
      let hasUnhydrated = false;
      document.querySelectorAll<HTMLElement>(SEL).forEach((el) => {
        if (!take(el, immediate)) {
          hasUnhydrated = true;
        }
      });
      if (hasUnhydrated && retryCount < 20) {
        retryCount += 1;
        if (retryTimer) window.clearTimeout(retryTimer);
        retryTimer = window.setTimeout(() => scheduleCheck(immediate), 50);
      } else {
        retryCount = 0;
      }
    };

    const scheduleCheck = (immediate = false) => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        checkVisible(immediate);
      });
    };

    document.documentElement.classList.add('reveal-ready');
    scheduleCheck(true);
    settleTimer = window.setTimeout(() => checkVisible(false), 360);

    const mo = new MutationObserver((muts) => {
      const hasElements = muts.some((m) =>
        Array.from(m.addedNodes).some((n) => n instanceof HTMLElement && !n.closest('[hidden], template'))
      );
      if (!hasElements) return;
      retryCount = 0;
      scheduleCheck(true);
      if (settleTimer) window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(() => checkVisible(false), 360);
    });
    mo.observe(document.body, { childList: true, subtree: true });

    const onScrollOrResize = () => scheduleCheck(false);
    window.addEventListener('scroll', onScrollOrResize, { passive: true, capture: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });
    window.addEventListener('pageshow', onScrollOrResize);

    return () => {
      io.disconnect();
      mo.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
      if (settleTimer) window.clearTimeout(settleTimer);
      if (retryTimer) window.clearTimeout(retryTimer);
      window.removeEventListener('scroll', onScrollOrResize, { capture: true });
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('pageshow', onScrollOrResize);
    };
  }, []);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const a = (e.target as HTMLElement).closest('a[href^="#"]') as HTMLAnchorElement | null;
      if (!a) return;
      const id = decodeURIComponent(a.getAttribute('href')!.slice(1));
      const target = id ? document.getElementById(id) : null;
      if (!target) return;
      e.preventDefault();
      target.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' });
      history.replaceState(null, '', `#${id}`);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  return null;
}
