/**
 * Анимации прокрутки и микровзаимодействий с учётом prefers-reduced-motion.
 */

const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';

export function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia(REDUCED_QUERY).matches;
}

/**
 * 2px полоса прогресса чтения сверху: только transform: scaleX(...) через rAF.
 */
export function initScrollProgress(barEl) {
  if (!barEl) return () => {};
  let ticking = false;

  const update = () => {
    ticking = false;
    const scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const ratio = Math.min(1, Math.max(0.02, scrollTop / maxScroll));
    barEl.style.transform = `scaleX(${ratio.toFixed(4)})`;
  };

  const onScroll = () => {
    if (!ticking) {
      ticking = true;
      window.requestAnimationFrame(update);
    }
  };

  update();
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });

  return () => {
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', onScroll);
  };
}

/**
 * Прогрессивный Masked Heading и саморисующееся SVG-подчёркивание.
 * Блоки первого экрана никогда не скрываются; без JS всё остаётся видимым.
 */
export function initProgressiveReveals() {
  const targets = Array.from(document.querySelectorAll('[data-reveal]'));
  if (!targets.length) return () => {};

  if (prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
    targets.forEach((el) => el.classList.add('is-revealed'));
    return () => {};
  }

  const viewportCutoff = window.innerHeight * 0.94;
  const pending = new Set();

  targets.forEach((el) => {
    const rect = el.getBoundingClientRect();
    if (rect.top <= viewportCutoff) {
      el.classList.add('is-revealed');
    } else {
      el.classList.add('is-reveal-pending');
      pending.add(el);
    }
  });

  if (!pending.size) return () => {};

  let scrollCheckRaf = 0;

  const revealEl = (el) => {
    el.classList.remove('is-reveal-pending');
    el.classList.add('is-revealed');
    pending.delete(el);
    observer.unobserve(el);
    if (!pending.size) {
      window.removeEventListener('scroll', scheduleSweep);
      window.removeEventListener('resize', scheduleSweep);
    }
  };

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting || entry.boundingClientRect.top <= window.innerHeight * 0.96) {
          revealEl(entry.target);
        }
      });
    },
    { rootMargin: '0px 0px -24px 0px', threshold: 0.01 }
  );

  const sweepVisibleOrPassed = () => {
    scrollCheckRaf = 0;
    const limit = window.innerHeight * 0.96;
    pending.forEach((el) => {
      if (el.getBoundingClientRect().top <= limit) {
        revealEl(el);
      }
    });
  };

  const scheduleSweep = () => {
    if (!scrollCheckRaf && pending.size) {
      scrollCheckRaf = window.requestAnimationFrame(sweepVisibleOrPassed);
    }
  };

  pending.forEach((el) => observer.observe(el));
  window.addEventListener('scroll', scheduleSweep, { passive: true });
  window.addEventListener('resize', scheduleSweep, { passive: true });

  return () => {
    if (scrollCheckRaf) window.cancelAnimationFrame(scrollCheckRaf);
    window.removeEventListener('scroll', scheduleSweep);
    window.removeEventListener('resize', scheduleSweep);
    observer.disconnect();
  };
}

/**
 * Двунаправленный Sticky Split-Screen Scrollytelling.
 */
export function initStoryScrollytelling(sectionEl) {
  if (!sectionEl) return () => {};

  const stageEl = sectionEl.querySelector('[data-story-stage]');
  const chapters = Array.from(sectionEl.querySelectorAll('[data-story-chapter]'));
  const scenes = Array.from(sectionEl.querySelectorAll('[data-story-scene]'));
  const tabs = Array.from(sectionEl.querySelectorAll('[data-story-tab]'));

  if (!stageEl || !chapters.length || !scenes.length) return () => {};

  let activeIdx = 0;
  let frame = 0;

  const applyActive = (nextIdx) => {
    const clamped = Math.max(0, Math.min(chapters.length - 1, nextIdx));
    activeIdx = clamped;

    chapters.forEach((chapter, idx) => {
      chapter.classList.toggle('is-active', idx === clamped);
    });

    scenes.forEach((scene, idx) => {
      const isCurrent = idx === clamped;
      scene.classList.toggle('is-active', isCurrent);
      scene.setAttribute('aria-hidden', isCurrent ? 'false' : 'true');
    });

    tabs.forEach((tab, idx) => {
      if (idx === clamped) {
        tab.setAttribute('aria-current', 'step');
      } else {
        tab.removeAttribute('aria-current');
      }
    });
  };

  const updateFromScroll = () => {
    frame = 0;
    const isDesktop = window.matchMedia('(min-width: 53.75rem)').matches;
    const readingLine = isDesktop
      ? window.innerHeight * 0.36
      : Math.min(window.innerHeight * 0.84, stageEl.getBoundingClientRect().bottom + 72);

    let next = 0;
    chapters.forEach((chapter, idx) => {
      if (chapter.getBoundingClientRect().top <= readingLine) {
        next = idx;
      }
    });

    if (next !== activeIdx) {
      applyActive(next);
    }
  };

  const schedule = () => {
    if (!frame) {
      frame = window.requestAnimationFrame(updateFromScroll);
    }
  };

  tabs.forEach((tab, idx) => {
    tab.addEventListener('click', () => {
      applyActive(idx);
    });
  });

  applyActive(0);
  updateFromScroll();

  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule, { passive: true });

  return () => {
    if (frame) window.cancelAnimationFrame(frame);
    window.removeEventListener('scroll', schedule);
    window.removeEventListener('resize', schedule);
  };
}

const activeRafs = new WeakMap();

/**
 * Плавный пересчёт числа через rAF (220ms ease-out).
 * При prefers-reduced-motion или повторном вызове ставит значение сразу без скачков.
 */
export function animateMetricText(el, toValue, formatter, durationMs = 220) {
  if (!el) return;

  const prevId = activeRafs.get(el);
  if (prevId) {
    window.cancelAnimationFrame(prevId);
    activeRafs.delete(el);
  }

  const fromAttr = el.getAttribute('data-numeric-val');
  const fromValue = fromAttr !== null ? Number.parseFloat(fromAttr) : Number.NaN;
  el.setAttribute('data-numeric-val', String(toValue));

  if (prefersReducedMotion() || !Number.isFinite(fromValue) || fromValue === toValue) {
    el.textContent = formatter(toValue);
    return;
  }

  const start = performance.now();
  const step = (now) => {
    const progress = Math.min(1, (now - start) / durationMs);
    const eased = 1 - Math.pow(1 - progress, 3);
    const current = fromValue + (toValue - fromValue) * eased;
    el.textContent = formatter(current);
    if (progress < 1) {
      const nextId = window.requestAnimationFrame(step);
      activeRafs.set(el, nextId);
    } else {
      el.textContent = formatter(toValue);
      activeRafs.delete(el);
    }
  };

  const id = window.requestAnimationFrame(step);
  activeRafs.set(el, id);
}

/**
 * 3D Split-Flap Settle при смене статуса смены (Дефицит / Баланс / Резерв).
 */
export function triggerFlapSettle(el) {
  if (!el || prefersReducedMotion()) return;
  el.classList.remove('is-flapping');
  void el.offsetWidth;
  el.classList.add('is-flapping');
}

/**
 * Раскрывает sticky Curtain Footer на десктопе (>= 64rem) при переходе по #verdict
 * и при фокусе с клавиатуры, чтобы элементы подвала никогда не перекрывались .main-sheet.
 */
export function initCurtainFooterSupport(footerEl, mainSheetEl) {
  if (!footerEl || !mainSheetEl) return () => {};

  const isCurtainSticky = () =>
    window.matchMedia('(min-width: 64rem)').matches &&
    window.getComputedStyle(footerEl).position === 'sticky';

  const scrollToRevealFooter = (instant = false) => {
    const behavior = instant || prefersReducedMotion() ? 'auto' : 'smooth';
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior });
  };

  const verdictLinks = Array.from(
    document.querySelectorAll('a[href="#verdict"]:not([data-open-verdict]), a[href="#verdict-heading"]:not([data-open-verdict])')
  );

  const onAnchorClick = (event) => {
    if (!isCurtainSticky()) return;
    event.preventDefault();
    scrollToRevealFooter(false);
    try {
      if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#verdict`);
      }
    } catch {
      // ignore in restricted environments
    }
  };

  verdictLinks.forEach((link) => link.addEventListener('click', onAnchorClick));

  const onFocusIn = (event) => {
    if (!isCurtainSticky()) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const sheetBottom = mainSheetEl.getBoundingClientRect().bottom;
    const targetRect = target.getBoundingClientRect();
    if (sheetBottom > targetRect.top + 2) {
      scrollToRevealFooter(true);
    }
  };

  footerEl.addEventListener('focusin', onFocusIn);

  const onHashReveal = () => {
    if (!isCurtainSticky()) return;
    if (window.location.hash === '#verdict' || window.location.hash === '#verdict-heading') {
      scrollToRevealFooter(true);
    }
  };

  window.addEventListener('hashchange', onHashReveal);
  if (window.location.hash === '#verdict' || window.location.hash === '#verdict-heading') {
    window.requestAnimationFrame(onHashReveal);
  }

  return () => {
    verdictLinks.forEach((link) => link.removeEventListener('click', onAnchorClick));
    footerEl.removeEventListener('focusin', onFocusIn);
    window.removeEventListener('hashchange', onHashReveal);
  };
}
