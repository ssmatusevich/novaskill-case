import { EXECUTIVE_SUMMARY, PERIOD_ORDER, REPORT_CONSTANTS } from './data.js';
import {
  buildUrlQuery,
  calculateShiftScenario,
  formatFunnelLiveStatus,
  formatPeriodDelta,
  formatPeriodLiveStatus,
  formatRuNumber,
  getFunnelMetrics,
  getPeriodMetrics,
  parseUrlState,
  pluralRu,
} from './calc.js';
import {
  bindPeriodChartControls,
  updateFunnelChart,
  updatePeriodChart,
  updateStaffingGauge,
} from './charts.js';
import {
  animateMetricText,
  initCurtainFooterSupport,
  initProgressiveReveals,
  initScrollProgress,
  initStoryScrollytelling,
  triggerFlapSettle,
} from './motion.js';

function syncUrl(state) {
  try {
    if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') return;
    const query = buildUrlQuery(state);
    const nextUrl = `${window.location.pathname}${query}${window.location.hash}`;
    window.history.replaceState(null, '', nextUrl);
  } catch {
    // Безопасный пропуск в изолированных средах без History API
  }
}

function bindSegmentedArrows(buttons, onActivate) {
  buttons.forEach((btn, idx) => {
    btn.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const delta = event.key === 'ArrowRight' ? 1 : -1;
      const nextIdx = (idx + delta + buttons.length) % buttons.length;
      buttons[nextIdx].focus();
      onActivate(buttons[nextIdx]);
    });
  });
}

function initApp() {
  const initialState = parseUrlState(window.location.search);
  const state = { ...initialState };

  // 0. Scroll progress bar, progressive reveals, sticky scrollytelling, and desktop curtain anchor/focus support
  initScrollProgress(document.getElementById('reading-progress-bar'));
  initProgressiveReveals();
  initStoryScrollytelling(document.getElementById('outsource'));
  initCurtainFooterSupport(
    document.getElementById('verdict'),
    document.querySelector('.main-sheet')
  );

  // 1. Интерактив №1: переключатель периода (Июнь / Июль / Август)
  const periodButtons = Array.from(document.querySelectorAll('[data-period-btn]'));
  const flowSvg = document.getElementById('flow-svg');
  const warmValEl = document.getElementById('kpi-warm-val');
  const warmDeltaEl = document.getElementById('kpi-warm-delta');
  const hotValEl = document.getElementById('kpi-hot-val');
  const hotDeltaEl = document.getElementById('kpi-hot-delta');
  const ratioValEl = document.getElementById('kpi-ratio-val');
  const eveningWarmEl = document.getElementById('kpi-evening-warm');
  const eveningHotEl = document.getElementById('kpi-evening-hot');
  const periodNotes = Array.from(document.querySelectorAll('[data-period-note]'));
  const periodLiveEl = document.getElementById('period-live-status');

  const renderPeriod = (periodKey, animate = true) => {
    const metrics = getPeriodMetrics(periodKey);
    state.period = metrics.key;

    periodButtons.forEach((btn) => {
      const isCurrent = btn.getAttribute('data-period-btn') === metrics.key;
      btn.setAttribute('aria-pressed', isCurrent ? 'true' : 'false');
      btn.classList.toggle('is-active', isCurrent);
    });

    if (animate) {
      animateMetricText(warmValEl, metrics.warmPerDay, (v) => formatRuNumber(Math.round(v), 0));
      animateMetricText(hotValEl, metrics.hotPerDay, (v) => formatRuNumber(Math.round(v), 0));
      animateMetricText(ratioValEl, metrics.warmToHotRatio, (v) => formatRuNumber(v, 1));
      animateMetricText(eveningWarmEl, metrics.eveningWarm, (v) => formatRuNumber(Math.round(v), 0));
      animateMetricText(eveningHotEl, metrics.eveningHot, (v) => formatRuNumber(Math.round(v), 0));
    } else {
      if (warmValEl) {
        warmValEl.setAttribute('data-numeric-val', String(metrics.warmPerDay));
        warmValEl.textContent = formatRuNumber(metrics.warmPerDay, 0);
      }
      if (hotValEl) {
        hotValEl.setAttribute('data-numeric-val', String(metrics.hotPerDay));
        hotValEl.textContent = formatRuNumber(metrics.hotPerDay, 0);
      }
      if (ratioValEl) {
        ratioValEl.setAttribute('data-numeric-val', String(metrics.warmToHotRatio));
        ratioValEl.textContent = formatRuNumber(metrics.warmToHotRatio, 1);
      }
      if (eveningWarmEl) {
        eveningWarmEl.setAttribute('data-numeric-val', String(metrics.eveningWarm));
        eveningWarmEl.textContent = formatRuNumber(metrics.eveningWarm, 0);
      }
      if (eveningHotEl) {
        eveningHotEl.setAttribute('data-numeric-val', String(metrics.eveningHot));
        eveningHotEl.textContent = formatRuNumber(metrics.eveningHot, 0);
      }
    }

    if (warmDeltaEl) {
      warmDeltaEl.textContent = formatPeriodDelta(metrics, 'warm');
    }
    if (hotDeltaEl) {
      hotDeltaEl.textContent = formatPeriodDelta(metrics, 'hot');
    }

    periodNotes.forEach((node) => {
      const visible = node.getAttribute('data-period-note') === metrics.key;
      node.classList.toggle('is-active', visible);
      node.setAttribute('aria-hidden', visible ? 'false' : 'true');
    });

    if (periodLiveEl) {
      periodLiveEl.textContent = formatPeriodLiveStatus(metrics);
    }

    updatePeriodChart(flowSvg, metrics.key);
  };

  periodButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-period-btn');
      if (PERIOD_ORDER.includes(next)) {
        renderPeriod(next, true);
        syncUrl(state);
      }
    });
  });

  bindSegmentedArrows(periodButtons, (btn) => {
    const next = btn.getAttribute('data-period-btn');
    if (PERIOD_ORDER.includes(next)) {
      renderPeriod(next, true);
      syncUrl(state);
    }
  });

  bindPeriodChartControls(flowSvg, (periodKey) => {
    renderPeriod(periodKey, true);
    syncUrl(state);
  });

  // 2. Интерактив №2: переключатель воронки (Тёплые контакты | Горячие заявки)
  const funnelButtons = Array.from(document.querySelectorAll('[data-funnel-btn]'));
  const funnelSvg = document.getElementById('funnel-svg');
  const funnelCrEl = document.getElementById('funnel-cr-val');
  const funnelDialogPctEl = document.getElementById('funnel-order-from-dialog');
  const funnelPaidPctEl = document.getElementById('funnel-paid-from-order');
  const funnelAugPayNumEl = document.getElementById('funnel-aug-payments-num');
  const funnelNotes = Array.from(document.querySelectorAll('[data-funnel-note]'));
  const funnelLiveEl = document.getElementById('funnel-live-status');

  const renderFunnel = (seriesKey, animate = true) => {
    const metrics = getFunnelMetrics(seriesKey);
    state.funnel = metrics.key;

    funnelButtons.forEach((btn) => {
      const isCurrent = btn.getAttribute('data-funnel-btn') === metrics.key;
      btn.setAttribute('aria-pressed', isCurrent ? 'true' : 'false');
      btn.classList.toggle('is-active', isCurrent);
    });

    if (funnelCrEl) {
      funnelCrEl.classList.toggle('is-petrol', metrics.key === 'warm');
      funnelCrEl.classList.toggle('is-copper', metrics.key === 'hot');
    }

    if (animate) {
      animateMetricText(funnelCrEl, metrics.totalConversionPct, (v) => `${Math.round(v)}%`);
      animateMetricText(funnelDialogPctEl, metrics.orderFromDialogPct, (v) => `${formatRuNumber(v, 1)}%`);
      animateMetricText(funnelPaidPctEl, metrics.paidFromOrderPct, (v) => `${formatRuNumber(v, 1)}%`);
      animateMetricText(funnelAugPayNumEl, metrics.augustDailyPayments, (v) => formatRuNumber(v, 1));
    } else {
      if (funnelCrEl) {
        funnelCrEl.setAttribute('data-numeric-val', String(metrics.totalConversionPct));
        funnelCrEl.textContent = `${metrics.totalConversionPct}%`;
      }
      if (funnelDialogPctEl) {
        funnelDialogPctEl.setAttribute('data-numeric-val', String(metrics.orderFromDialogPct));
        funnelDialogPctEl.textContent = `${formatRuNumber(metrics.orderFromDialogPct, 1)}%`;
      }
      if (funnelPaidPctEl) {
        funnelPaidPctEl.setAttribute('data-numeric-val', String(metrics.paidFromOrderPct));
        funnelPaidPctEl.textContent = `${formatRuNumber(metrics.paidFromOrderPct, 1)}%`;
      }
      if (funnelAugPayNumEl) {
        funnelAugPayNumEl.setAttribute('data-numeric-val', String(metrics.augustDailyPayments));
        funnelAugPayNumEl.textContent = formatRuNumber(metrics.augustDailyPayments, 1);
      }
    }

    funnelNotes.forEach((node) => {
      const visible = node.getAttribute('data-funnel-note') === metrics.key;
      node.classList.toggle('is-active', visible);
      node.setAttribute('aria-hidden', visible ? 'false' : 'true');
    });

    if (funnelLiveEl) {
      funnelLiveEl.textContent = formatFunnelLiveStatus(metrics);
    }

    updateFunnelChart(funnelSvg, metrics, animate);
  };

  funnelButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      renderFunnel(btn.getAttribute('data-funnel-btn'), true);
      syncUrl(state);
    });
  });

  bindSegmentedArrows(funnelButtons, (btn) => {
    renderFunnel(btn.getAttribute('data-funnel-btn'), true);
    syncUrl(state);
  });

  // 3. Интерактив №3: калькулятор собственного штата (слайдер 4..12 + график 5/2 | 6/1)
  const shiftSlider = document.getElementById('shift-slider');
  const shiftDecBtn = document.getElementById('shift-dec');
  const shiftIncBtn = document.getElementById('shift-inc');
  const shiftQuickButtons = Array.from(document.querySelectorAll('[data-shift-preset]'));
  const scheduleButtons = Array.from(document.querySelectorAll('[data-schedule-btn]'));
  const staffingSvg = document.getElementById('staffing-svg');

  const shiftCountEl = document.getElementById('calc-shift-count');
  const loadHoursEl = document.getElementById('calc-hours-val');
  const loadPctEl = document.getElementById('calc-load-pct');
  const statusBadgeEl = document.getElementById('calc-status-badge');
  const statusTextEl = document.getElementById('calc-status-desc');
  const scenarioBaseEl = document.getElementById('calc-scenario-base');
  const scenarioReserveEl = document.getElementById('calc-scenario-reserve');
  const normBaseEl = document.getElementById('calc-norm-base');
  const normReserveEl = document.getElementById('calc-norm-reserve');
  const scheduleNotes = Array.from(document.querySelectorAll('[data-schedule-note]'));
  const staffingLiveEl = document.getElementById('staffing-live-status');

  let prevStatus = null;

  const renderStaffing = (shiftVal, scheduleKey, allowFlap = true) => {
    const scenario = calculateShiftScenario(shiftVal, scheduleKey);
    state.shift = scenario.shiftSize;
    state.schedule = scenario.scheduleKey;

    if (shiftSlider) {
      const managerWord = pluralRu(scenario.shiftSize, 'менеджер', 'менеджера', 'менеджеров');
      shiftSlider.value = String(scenario.shiftSize);
      shiftSlider.setAttribute('aria-valuenow', String(scenario.shiftSize));
      shiftSlider.setAttribute(
        'aria-valuetext',
        `${scenario.shiftSize} ${managerWord} в смене, статус ${scenario.statusLabel}`
      );
    }

    if (shiftDecBtn) {
      shiftDecBtn.disabled = scenario.shiftSize <= REPORT_CONSTANTS.minShiftSize;
    }
    if (shiftIncBtn) {
      shiftIncBtn.disabled = scenario.shiftSize >= REPORT_CONSTANTS.maxShiftSize;
    }

    shiftQuickButtons.forEach((btn) => {
      const val = Number.parseInt(btn.getAttribute('data-shift-preset') || '', 10);
      const isCurrent = val === scenario.shiftSize;
      btn.setAttribute('aria-pressed', isCurrent ? 'true' : 'false');
      btn.classList.toggle('is-active', isCurrent);
    });

    scheduleButtons.forEach((btn) => {
      const isCurrent = btn.getAttribute('data-schedule-btn') === scenario.scheduleKey;
      btn.setAttribute('aria-pressed', isCurrent ? 'true' : 'false');
      btn.classList.toggle('is-active', isCurrent);
    });

    if (shiftCountEl) shiftCountEl.textContent = String(scenario.shiftSize);
    if (loadHoursEl) loadHoursEl.textContent = `${formatRuNumber(scenario.hoursPerManager, 2)} ч`;
    if (loadPctEl) loadPctEl.textContent = `${scenario.loadPercent}%`;

    if (statusBadgeEl) {
      statusBadgeEl.setAttribute('data-status', scenario.status);
      statusBadgeEl.textContent = scenario.statusLabel;
      if (allowFlap && prevStatus !== null && prevStatus !== scenario.status) {
        triggerFlapSettle(statusBadgeEl);
      }
    }
    prevStatus = scenario.status;

    if (statusTextEl) statusTextEl.textContent = scenario.statusDescription;

    if (scenarioBaseEl) scenarioBaseEl.textContent = `${scenario.scenarioBaseHeadcount} чел.`;
    if (scenarioReserveEl) scenarioReserveEl.textContent = `${scenario.scenarioReserve20Headcount} чел.`;

    if (normBaseEl) {
      normBaseEl.textContent =
        scenario.scheduleKey === '61'
          ? `${scenario.baseline.baseHeadcount} чел. (9 при смене 7)`
          : `${scenario.baseline.baseHeadcount} чел.`;
    }
    if (normReserveEl) {
      normReserveEl.textContent =
        scenario.scheduleKey === '52'
          ? `${scenario.baseline.reserve20Headcount} чел. (+25%: 12–13)`
          : `${scenario.baseline.reserve20Headcount} чел.`;
    }

    scheduleNotes.forEach((node) => {
      const visible = node.getAttribute('data-schedule-note') === scenario.scheduleKey;
      node.classList.toggle('is-active', visible);
      node.setAttribute('aria-hidden', visible ? 'false' : 'true');
    });

    if (staffingLiveEl) {
      staffingLiveEl.textContent = `Смена ${scenario.shiftSize} чел., график ${scenario.scheduleLabel}: ${formatRuNumber(scenario.hoursPerManager, 2)} ч на человека, статус ${scenario.statusLabel}, штат ${scenario.scenarioBaseHeadcount} в базе и ${scenario.scenarioReserve20Headcount} с резервом.`;
    }

    updateStaffingGauge(staffingSvg, scenario, allowFlap);
  };

  if (shiftSlider) {
    shiftSlider.addEventListener('input', () => {
      renderStaffing(shiftSlider.value, state.schedule, true);
      syncUrl(state);
    });
  }

  if (shiftDecBtn) {
    shiftDecBtn.addEventListener('click', () => {
      renderStaffing(state.shift - 1, state.schedule, true);
      syncUrl(state);
    });
  }

  if (shiftIncBtn) {
    shiftIncBtn.addEventListener('click', () => {
      renderStaffing(state.shift + 1, state.schedule, true);
      syncUrl(state);
    });
  }

  shiftQuickButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-shift-preset');
      renderStaffing(target, state.schedule, true);
      syncUrl(state);
    });
  });

  scheduleButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      renderStaffing(state.shift, btn.getAttribute('data-schedule-btn'), true);
      syncUrl(state);
    });
  });

  bindSegmentedArrows(scheduleButtons, (btn) => {
    renderStaffing(state.shift, btn.getAttribute('data-schedule-btn'), true);
    syncUrl(state);
  });

  // 4. Интерактив №4: нативный <dialog> «Показать рекомендацию» + копирование вывода
  const dialogEl = document.getElementById('verdict-dialog');
  const openTriggers = Array.from(document.querySelectorAll('[data-open-verdict]'));
  const closeTriggers = Array.from(document.querySelectorAll('[data-close-verdict]'));
  const copyBtn = document.getElementById('copy-verdict-btn');
  const copyStatusEl = document.getElementById('copy-verdict-status');
  const fallbackBox = document.getElementById('copy-fallback-box');
  const fallbackTextarea = document.getElementById('copy-fallback-text');

  let lastOpener = null;

  if (dialogEl && typeof dialogEl.showModal === 'function') {
    openTriggers.forEach((trigger) => {
      trigger.setAttribute('aria-haspopup', 'dialog');
      trigger.setAttribute('aria-controls', 'verdict-dialog');
      trigger.addEventListener('click', (event) => {
        event.preventDefault();
        lastOpener = trigger;
        if (!dialogEl.open) {
          dialogEl.showModal();
          const closeFocus = dialogEl.querySelector('[data-close-verdict]');
          if (closeFocus) closeFocus.focus();
        }
      });
    });

    closeTriggers.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (dialogEl.open) dialogEl.close();
      });
    });

    let backdropPointerDown = false;

    dialogEl.addEventListener('pointerdown', (event) => {
      backdropPointerDown = event.target === dialogEl;
    });

    dialogEl.addEventListener('click', (event) => {
      const shouldClose = backdropPointerDown && event.target === dialogEl;
      backdropPointerDown = false;
      if (shouldClose) {
        dialogEl.close();
      }
    });

    dialogEl.addEventListener('close', () => {
      if (lastOpener && typeof lastOpener.focus === 'function') {
        lastOpener.focus();
      }
    });
  }

  if (copyBtn) {
    let resetTimer = 0;
    const setCopiedState = (message, ok = true) => {
      if (copyStatusEl) copyStatusEl.textContent = message;
      copyBtn.textContent = ok ? 'Вывод скопирован' : 'Выделите текст ниже';
      window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(() => {
        copyBtn.textContent = 'Скопировать вывод (3 предложения)';
      }, 2800);
    };

    copyBtn.addEventListener('click', async () => {
      const text = EXECUTIVE_SUMMARY.copyText;
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        try {
          await navigator.clipboard.writeText(text);
          if (fallbackBox) fallbackBox.hidden = true;
          setCopiedState('Итоговый вывод скопирован в буфер обмена.', true);
          return;
        } catch {
          // Фолбэк ниже
        }
      }

      if (fallbackBox && fallbackTextarea) {
        fallbackBox.hidden = false;
        fallbackTextarea.value = text;
        fallbackTextarea.focus();
        fallbackTextarea.select();
        let legacyOk = false;
        try {
          legacyOk = document.execCommand('copy');
        } catch {
          legacyOk = false;
        }
        setCopiedState(
          legacyOk
            ? 'Итоговый вывод скопирован в буфер обмена.'
            : 'Буфер недоступен. Текст выделен ниже для копирования.',
          legacyOk
        );
      }
    });
  }

  // Кнопка печати PDF и автоматическое раскрытие блока формул на время печати
  const assumptionsBox = document.querySelector('.assumptions-box');
  let assumptionsWasOpen = false;
  window.addEventListener('beforeprint', () => {
    if (assumptionsBox) {
      assumptionsWasOpen = assumptionsBox.open;
      assumptionsBox.open = true;
    }
  });
  window.addEventListener('afterprint', () => {
    if (assumptionsBox) {
      assumptionsBox.open = assumptionsWasOpen;
    }
  });

  document.querySelectorAll('[data-print-report]').forEach((btn) => {
    btn.addEventListener('click', () => {
      window.print();
    });
  });

  // Первичная синхронизация DOM из проверенного URL-состояния без лишних прыжков
  renderPeriod(state.period, false);
  renderFunnel(state.funnel, false);
  renderStaffing(state.shift, state.schedule, false);

  // Очистка адресной строки, если в query были невалидные или посторонние параметры
  if (window.location.search && window.location.search !== buildUrlQuery(state)) {
    syncUrl(state);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp, { once: true });
} else {
  initApp();
}
