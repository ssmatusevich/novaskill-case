import { PERIOD_ORDER, PERIODS, REPORT_CONSTANTS } from './data.js';
import { formatFunnelSvgDesc, formatRuNumber } from './calc.js';
import { prefersReducedMotion } from './motion.js';

const activeWidthRafs = new WeakMap();

/**
 * Плавная интерполяция SVG-атрибута width без искажения rx-скруглений и без quirks transform-box в Safari.
 */
function setSvgRectWidth(rectEl, targetWidth, animate = true, durationMs = 240) {
  if (!rectEl) return;

  const prevId = activeWidthRafs.get(rectEl);
  if (prevId) {
    window.cancelAnimationFrame(prevId);
    activeWidthRafs.delete(rectEl);
  }

  const fromWidth = Number.parseFloat(rectEl.getAttribute('width') || '');
  const safeTarget = Math.max(0, targetWidth);

  if (
    !animate ||
    prefersReducedMotion() ||
    !Number.isFinite(fromWidth) ||
    Math.abs(fromWidth - safeTarget) < 0.2
  ) {
    rectEl.setAttribute('width', safeTarget.toFixed(1));
    return;
  }

  const start = performance.now();
  const step = (now) => {
    const progress = Math.min(1, (now - start) / durationMs);
    const eased = 1 - Math.pow(1 - progress, 3);
    const current = fromWidth + (safeTarget - fromWidth) * eased;
    rectEl.setAttribute('width', current.toFixed(1));
    if (progress < 1) {
      const nextId = window.requestAnimationFrame(step);
      activeWidthRafs.set(rectEl, nextId);
    } else {
      rectEl.setAttribute('width', safeTarget.toFixed(1));
      activeWidthRafs.delete(rectEl);
    }
  };

  const id = window.requestAnimationFrame(step);
  activeWidthRafs.set(rectEl, id);
}

/**
 * Обновляет интерактивный SVG-график динамики потока (Июнь / Июль / Август).
 * Изменяет только DOM-атрибуты и textContent (Zero-CLS).
 */
export function updatePeriodChart(svgRoot, activePeriodKey) {
  if (!svgRoot) return;
  const activeKey = Object.prototype.hasOwnProperty.call(PERIODS, activePeriodKey)
    ? activePeriodKey
    : 'august';

  const groups = svgRoot.querySelectorAll('[data-chart-period]');
  groups.forEach((group) => {
    const key = group.getAttribute('data-chart-period');
    const isActive = key === activeKey;
    group.classList.toggle('is-active', isActive);
    group.setAttribute('aria-pressed', isActive ? 'true' : 'false');
  });

  const activeData = PERIODS[activeKey];
  const caption = svgRoot.querySelector('[data-chart-active-label]');
  if (caption) {
    caption.textContent = `${activeData.label}: ${activeData.warmPerDay} тёплых и ${activeData.hotPerDay} горячих в день`;
  }
}

/**
 * Обновляет интерактивную 3-ступенчатую SVG-воронку (Тёплые | Горячие).
 * Обновляет геометрический атрибут width (чёткие rx-углы, кроссбраузерно в Chromium/WebKit/Print).
 */
export function updateFunnelChart(svgRoot, metrics, animate = true) {
  if (!svgRoot || !metrics) return;

  const trackWidth = 510;
  svgRoot.setAttribute('data-series', metrics.key);

  const stages = [
    { id: 'base', value: metrics.base, pct: '100%', ratio: 1 },
    {
      id: 'dialog',
      value: metrics.dialog,
      pct: `${metrics.dialogFromBasePct}% от входящих`,
      ratio: metrics.dialog / 100,
    },
    {
      id: 'order',
      value: metrics.order,
      pct: `${formatRuNumber(metrics.orderFromDialogPct, 1)}% от диалога`,
      ratio: metrics.order / 100,
    },
    {
      id: 'paid',
      value: metrics.paid,
      pct: `${formatRuNumber(metrics.paidFromOrderPct, 1)}% от заказа`,
      ratio: metrics.paid / 100,
    },
  ];

  stages.forEach((stage) => {
    const bar = svgRoot.querySelector(`[data-funnel-bar="${stage.id}"]`);
    if (bar) {
      const targetWidth = Math.max(20, trackWidth * stage.ratio);
      setSvgRectWidth(bar, targetWidth, animate, 260);
    }
    const valNode = svgRoot.querySelector(`[data-funnel-val="${stage.id}"]`);
    if (valNode) {
      valNode.textContent = String(stage.value);
    }
    const pctNode = svgRoot.querySelector(`[data-funnel-pct="${stage.id}"]`);
    if (pctNode) {
      pctNode.textContent = stage.pct;
    }
  });

  const activeTitle = document.querySelector('[data-funnel-active-title]');
  if (activeTitle) {
    activeTitle.textContent = `Активный сегмент: ${metrics.label}`;
  }

  const summary = svgRoot.querySelector('[data-funnel-summary]');
  if (summary) {
    summary.textContent = formatFunnelSvgDesc(metrics);
  }
}

/**
 * Обновляет горизонтальный SVG-индикатор нагрузки смены (4..12 менеджеров).
 * Шкала 0..12 ч/менеджера, зелёная норма 7,0 ч/день.
 */
export function updateStaffingGauge(svgRoot, scenario, animate = true) {
  if (!svgRoot || !scenario) return;

  const maxScaleHours = 12;
  const clampedHours = Math.min(maxScaleHours, Math.max(0, scenario.hoursPerManager));
  const fillRatio = clampedHours / maxScaleHours;

  svgRoot.setAttribute('data-status', scenario.status);

  // Track starts at x=24, width=552 in viewBox 0 0 600 132
  const trackX = 24;
  const trackW = 552;
  const fillWidth = Math.max(12, trackW * fillRatio);

  const fillBar = svgRoot.querySelector('[data-gauge-fill]');
  if (fillBar) {
    setSvgRectWidth(fillBar, fillWidth, animate, 220);
  }

  const markerX = trackX + trackW * fillRatio;

  const marker = svgRoot.querySelector('[data-gauge-marker]');
  if (marker) {
    marker.setAttribute('transform', `translate(${markerX.toFixed(1)} 0)`);
  }

  const label = svgRoot.querySelector('[data-gauge-label]');
  if (label) {
    const safeX = Math.min(trackX + trackW - 76, Math.max(trackX + 76, markerX));
    label.setAttribute('x', safeX.toFixed(1));
    label.textContent = `${formatRuNumber(scenario.hoursPerManager, 2)} ч (${scenario.loadPercent}%)`;
  }

  const normCaption = svgRoot.querySelector('[data-gauge-caption]');
  if (normCaption) {
    normCaption.textContent = `В смене ${scenario.shiftSize} чел. · ${formatRuNumber(scenario.hoursPerManager, 2)} ч/чел при норме ${REPORT_CONSTANTS.usefulShiftHours} ч`;
  }
}

/**
 * Подключает клики и клавиатуру к столбцам SVG-графика динамики месяцев.
 */
export function bindPeriodChartControls(svgRoot, onSelectPeriod) {
  if (!svgRoot || typeof onSelectPeriod !== 'function') return;

  const groups = svgRoot.querySelectorAll('[data-chart-period]');
  groups.forEach((group) => {
    const periodKey = group.getAttribute('data-chart-period');
    if (!PERIOD_ORDER.includes(periodKey)) return;

    group.addEventListener('click', () => {
      onSelectPeriod(periodKey);
    });
    group.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onSelectPeriod(periodKey);
      }
    });
  });
}
