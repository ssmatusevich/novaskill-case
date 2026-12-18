import {
  FUNNELS,
  LAUNCH_PEAK,
  OUTSOURCE_DATA,
  PERIOD_ORDER,
  PERIODS,
  REPORT_CONSTANTS,
  SCHEDULES,
} from './data.js';

/**
 * Форматирует число в русском стиле: запятая для дроби, узкий пробел для тысяч.
 */
export function formatRuNumber(value, decimals = 0) {
  if (!Number.isFinite(value)) return '0';
  const fixed = value.toFixed(decimals);
  const [intPart, fracPart] = fixed.split('.');
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0');
  return fracPart !== undefined ? `${formattedInt},${fracPart}` : formattedInt;
}

/**
 * Выбирает форму русского существительного для целого числа (1 / 2–4 / 5–0).
 */
export function pluralRu(count, one, few, many) {
  if (!Number.isFinite(count)) return many;
  const abs = Math.abs(Math.trunc(count));
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 14) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

/**
 * Формирует грамматически корректную сводку воронки для скринридера.
 */
export function formatFunnelLiveStatus(metrics) {
  if (!metrics) return '';
  const dialogs = `${metrics.dialog} ${pluralRu(metrics.dialog, 'диалог', 'диалога', 'диалогов')}`;
  const orders = `${metrics.order} ${pluralRu(metrics.order, 'заказ', 'заказа', 'заказов')}`;
  const paid = `${metrics.paid} ${pluralRu(metrics.paid, 'полная оплата', 'полные оплаты', 'полных оплат')}`;
  return `${metrics.label}: ${dialogs}, ${orders}, ${paid} из ${metrics.base}.`;
}

/**
 * Формирует доступное SVG-описание воронки с трёхступенчатой разбивкой и русским согласованием.
 */
export function formatFunnelSvgDesc(metrics) {
  if (!metrics) return '';
  const dialogs = `${metrics.dialog} ${pluralRu(metrics.dialog, 'диалог', 'диалога', 'диалогов')}`;
  const orders = `${metrics.order} ${pluralRu(metrics.order, 'заказ', 'заказа', 'заказов')}`;
  const paid = `${metrics.paid} ${pluralRu(metrics.paid, 'полная оплата', 'полные оплаты', 'полных оплат')}`;
  const dailyWord = Number.isInteger(metrics.augustDailyPayments)
    ? pluralRu(metrics.augustDailyPayments, 'оплата', 'оплаты', 'оплат')
    : 'оплаты';
  return `${metrics.label}: ${metrics.paid}% полных оплат за 14 дней (≈ ${formatRuNumber(metrics.augustDailyPayments, 1)} ${dailyWord}/день в августе). Три ступени: ${dialogs}, ${orders}, ${paid} из ${metrics.base}.`;
}

/**
 * Формирует грамматически корректную сводку периода для скринридера.
 */
export function formatPeriodLiveStatus(metrics) {
  if (!metrics) return '';
  const warm = `${metrics.warmPerDay} ${pluralRu(metrics.warmPerDay, 'тёплый контакт', 'тёплых контакта', 'тёплых контактов')}`;
  const hot = `${metrics.hotPerDay} ${pluralRu(metrics.hotPerDay, 'горячая заявка', 'горячие заявки', 'горячих заявок')}`;
  return `${metrics.label}: ${warm} и ${hot} в день.`;
}

/**
 * Расчёт метрик выбранного месяца (Июнь / Июль / Август) и сравнение с июнем и пиком.
 */
export function getPeriodMetrics(periodKey) {
  const safeKey = Object.prototype.hasOwnProperty.call(PERIODS, periodKey)
    ? periodKey
    : 'august';
  const current = PERIODS[safeKey];
  const june = PERIODS.june;
  const idx = PERIOD_ORDER.indexOf(safeKey);
  const prev = idx > 0 ? PERIODS[PERIOD_ORDER[idx - 1]] : null;

  const warmVsJunePct = Math.round(((current.warmPerDay - june.warmPerDay) / june.warmPerDay) * 100);
  const hotVsJunePct = Math.round(((current.hotPerDay - june.hotPerDay) / june.hotPerDay) * 100);
  const warmVsPrevPct = prev
    ? Math.round(((current.warmPerDay - prev.warmPerDay) / prev.warmPerDay) * 100)
    : 0;
  const hotVsPrevPct = prev
    ? Math.round(((current.hotPerDay - prev.hotPerDay) / prev.hotPerDay) * 100)
    : 0;

  const warmToHotRatio = Number((current.warmPerDay / current.hotPerDay).toFixed(1));
  const eveningWarm = Math.round(current.warmPerDay * REPORT_CONSTANTS.eveningShare);
  const eveningHot = Math.round(current.hotPerDay * REPORT_CONSTANTS.eveningShare);

  const warmDailyPayments = Number(((current.warmPerDay * FUNNELS.warm.paid) / 100).toFixed(1));
  const hotDailyPayments = Number(((current.hotPerDay * FUNNELS.hot.paid) / 100).toFixed(1));

  return Object.freeze({
    ...current,
    warmVsJunePct,
    hotVsJunePct,
    warmVsPrevPct,
    hotVsPrevPct,
    prevLabel: prev ? prev.shortLabel : null,
    warmToHotRatio,
    eveningWarm,
    eveningHot,
    warmDailyPayments,
    hotDailyPayments,
  });
}

/**
 * Подпись динамики периода без дублирования «к июню» для июля.
 */
export function formatPeriodDelta(metrics, series = 'warm') {
  if (!metrics || metrics.key === 'june') {
    return 'Базовый месяц для сравнения';
  }
  const vsJune = series === 'hot' ? metrics.hotVsJunePct : metrics.warmVsJunePct;
  const vsPrev = series === 'hot' ? metrics.hotVsPrevPct : metrics.warmVsPrevPct;
  if (metrics.key === 'july') {
    return `+${vsJune}% к июню`;
  }
  return `+${vsJune}% к июню (+${vsPrev}% к июлю)`;
}

/**
 * Метрики 2-дневного пика запуска относительно обычного дня августа.
 */
export function getLaunchPeakMultipliers() {
  const aug = PERIODS.august;
  const peakShiftMin = Math.ceil(
    (REPORT_CONSTANTS.dailyNeedHours * LAUNCH_PEAK.warmAvgPerDay) /
      aug.warmPerDay /
      REPORT_CONSTANTS.usefulShiftHours
  );
  const peakShiftMax = Math.ceil(
    (REPORT_CONSTANTS.defaultShiftSize * LAUNCH_PEAK.warmMaxPerDay) / aug.warmPerDay
  );
  return Object.freeze({
    warmAvgMultiplier: Number((LAUNCH_PEAK.warmAvgPerDay / aug.warmPerDay).toFixed(1)),
    warmMaxMultiplier: Number((LAUNCH_PEAK.warmMaxPerDay / aug.warmPerDay).toFixed(1)),
    hotMaxMultiplier: Number((LAUNCH_PEAK.hotMaxPerDay / aug.hotPerDay).toFixed(1)),
    peakWarmToHotRatio: Number((LAUNCH_PEAK.warmMaxPerDay / LAUNCH_PEAK.hotMaxPerDay).toFixed(1)),
    peakShiftMin,
    peakShiftMax,
  });
}

/**
 * Главный парадокс аутсорса: 57,0 ч/день логируются при потребности 48 ч/день.
 */
export function getOutsourceParadox() {
  const exactLogged = OUTSOURCE_DATA.avgInShift * OUTSOURCE_DATA.activeHoursPerManager;
  const loggedHoursPerDay = Number(exactLogged.toFixed(1));
  const excessHours = Number((exactLogged - REPORT_CONSTANTS.dailyNeedHours).toFixed(1));
  const excessPercent = Number(
    (((exactLogged - REPORT_CONSTANTS.dailyNeedHours) / REPORT_CONSTANTS.dailyNeedHours) * 100).toFixed(1)
  );
  const dialAttemptsPerDay = Math.round(
    OUTSOURCE_DATA.avgInShift * OUTSOURCE_DATA.dialAttemptsPerManager
  );
  const messagesPerDay = Math.round(
    OUTSOURCE_DATA.avgInShift * OUTSOURCE_DATA.messagesPerManager
  );
  const minutesPerAttempt = Number(
    (OUTSOURCE_DATA.dialMinutesPerManager / OUTSOURCE_DATA.dialAttemptsPerManager).toFixed(2)
  );
  const activeMinutesPerManager = OUTSOURCE_DATA.activeHoursPerManager * 60;
  const dialTimeSharePercent = Number(
    ((OUTSOURCE_DATA.dialMinutesPerManager / activeMinutesPerManager) * 100).toFixed(1)
  );
  const dialHoursPerDay = Number(
    ((OUTSOURCE_DATA.avgInShift * OUTSOURCE_DATA.dialMinutesPerManager) / 60).toFixed(1)
  );

  return Object.freeze({
    totalHeadcount: OUTSOURCE_DATA.totalHeadcount,
    loggedHoursPerDay,
    requiredHoursPerDay: REPORT_CONSTANTS.dailyNeedHours,
    excessHours,
    excessPercent,
    dialAttemptsPerDay,
    messagesPerManager: OUTSOURCE_DATA.messagesPerManager,
    messagesPerDay,
    minutesPerAttempt,
    dialTimeSharePercent,
    dialHoursPerDay,
  });
}

/**
 * Конверсии воронки для выбранного сегмента (строго раздельно: warm или hot).
 */
export function getFunnelMetrics(seriesKey) {
  const safeKey = Object.prototype.hasOwnProperty.call(FUNNELS, seriesKey)
    ? seriesKey
    : 'warm';
  const f = FUNNELS[safeKey];
  const orderFromDialogPct = Number(((f.order / f.dialog) * 100).toFixed(1));
  const paidFromOrderPct = Number(((f.paid / f.order) * 100).toFixed(1));
  const totalConversionPct = Number(((f.paid / f.base) * 100).toFixed(1));
  const augustDailyPayments = Number(((f.augustDailyVolume * f.paid) / 100).toFixed(1));
  const hotToWarmMultiplier = Number((FUNNELS.hot.paid / FUNNELS.warm.paid).toFixed(1));

  return Object.freeze({
    ...f,
    dialogFromBasePct: f.dialog,
    orderFromDialogPct,
    paidFromOrderPct,
    totalConversionPct,
    augustDailyPayments,
    hotToWarmMultiplier,
  });
}

/**
 * Базовый расчёт штата под расчётную потребность 48 ч/день (336 ч/нед) для 5/2 и 6/1.
 */
export function calculateScheduleBaseline(scheduleKey) {
  const safeSchedule = Object.prototype.hasOwnProperty.call(SCHEDULES, scheduleKey)
    ? scheduleKey
    : '52';
  const sched = SCHEDULES[safeSchedule];
  const { dailyNeedHours, weeklyNeedHours, usefulShiftHours, daysPerWeek, reserveRate, reserveRateHigh } =
    REPORT_CONSTANTS;

  const exactDailyShift = Number((dailyNeedHours / usefulShiftHours).toFixed(2));
  const recommendedDailyShift = Math.ceil(dailyNeedHours / usefulShiftHours);
  const exactBaseHeadcount = Number((weeklyNeedHours / sched.weeklyHours).toFixed(2));
  const baseHeadcount = Math.ceil(weeklyNeedHours / sched.weeklyHours);
  const roundedShiftExact = Number(((recommendedDailyShift * daysPerWeek) / sched.shiftsPerWeek).toFixed(2));
  const roundedShiftBaseHeadcount = Math.ceil((recommendedDailyShift * daysPerWeek) / sched.shiftsPerWeek);
  const exactReserve20 = Number((exactBaseHeadcount * (1 + reserveRate)).toFixed(2));
  const reserve20Headcount = Math.ceil(exactBaseHeadcount * (1 + reserveRate));
  const reserve25HighHeadcount = Math.ceil(roundedShiftExact * (1 + reserveRateHigh));

  return Object.freeze({
    schedule: sched,
    dailyNeedHours,
    weeklyNeedHours,
    usefulShiftHours,
    exactDailyShift,
    recommendedDailyShift,
    exactBaseHeadcount,
    baseHeadcount,
    roundedShiftExact,
    roundedShiftBaseHeadcount,
    exactReserve20,
    reserve20Headcount,
    reserve25HighHeadcount,
  });
}

/**
 * Интерактивный расчёт сценария смены для N менеджеров (4..12) и выбранного графика (5/2 | 6/1).
 */
export function calculateShiftScenario(shiftSizeInput, scheduleKey = '52') {
  const parsed = Number.parseInt(String(shiftSizeInput), 10);
  const shiftSize = Number.isFinite(parsed)
    ? Math.min(REPORT_CONSTANTS.maxShiftSize, Math.max(REPORT_CONSTANTS.minShiftSize, parsed))
    : REPORT_CONSTANTS.defaultShiftSize;

  const baseline = calculateScheduleBaseline(scheduleKey);
  const { dailyNeedHours, usefulShiftHours, daysPerWeek, reserveRate } = REPORT_CONSTANTS;

  const exactHoursPerManager = dailyNeedHours / shiftSize;
  const hoursPerManager = Number(exactHoursPerManager.toFixed(2));
  const loadPercent = Math.round((exactHoursPerManager / usefulShiftHours) * 100);

  let status = 'balance';
  let statusLabel = 'Баланс';
  let statusDescription =
    'Смена закрывает 48 часов в день без перегрузки. Запас в 2% страхует короткие всплески внутри вечера.';

  if (shiftSize <= 6) {
    status = 'deficit';
    statusLabel = 'Дефицит';
    statusDescription =
      'Нагрузка выше нормы 7 часов на человека. Вечерняя очередь уходит на утро. Скорость первого ответа падает.';
  } else if (shiftSize >= 8) {
    status = 'reserve';
    statusLabel = 'Резерв';
    statusDescription =
      'Есть свободный запас часов на микропики, разбор базы и обучение. В спокойные будни часть мощности недозагружена.';
  }

  const scenarioWeeklyShifts = shiftSize * daysPerWeek;
  const scenarioExactHeadcount = scenarioWeeklyShifts / baseline.schedule.shiftsPerWeek;
  const scenarioBaseHeadcount = Math.ceil(scenarioExactHeadcount);
  const scenarioReserve20Headcount = Math.ceil(scenarioExactHeadcount * (1 + reserveRate));

  return Object.freeze({
    shiftSize,
    scheduleKey: baseline.schedule.key,
    scheduleLabel: baseline.schedule.label,
    hoursPerManager,
    loadPercent,
    status,
    statusLabel,
    statusDescription,
    scenarioBaseHeadcount,
    scenarioReserve20Headcount,
    baseline,
  });
}

/**
 * Строгий белый список для чтения состояния из URL (защита от DOM-XSS и мусорных значений).
 */
export function parseUrlState(searchString = '') {
  const defaults = {
    period: 'august',
    funnel: 'warm',
    shift: REPORT_CONSTANTS.defaultShiftSize,
    schedule: '52',
  };

  if (typeof searchString !== 'string' || !searchString.trim()) {
    return Object.freeze(defaults);
  }

  let params;
  try {
    params = new URLSearchParams(searchString);
  } catch {
    return Object.freeze(defaults);
  }

  const rawPeriod = params.get('period');
  const rawFunnel = params.get('funnel');
  const rawShift = params.get('shift');
  const rawSchedule = params.get('schedule');

  const period =
    rawPeriod && Object.prototype.hasOwnProperty.call(PERIODS, rawPeriod)
      ? rawPeriod
      : defaults.period;

  const funnel =
    rawFunnel && Object.prototype.hasOwnProperty.call(FUNNELS, rawFunnel)
      ? rawFunnel
      : defaults.funnel;

  const schedule =
    rawSchedule && Object.prototype.hasOwnProperty.call(SCHEDULES, rawSchedule)
      ? rawSchedule
      : defaults.schedule;

  let shift = defaults.shift;
  if (rawShift && /^\d{1,2}$/.test(rawShift)) {
    const n = Number.parseInt(rawShift, 10);
    if (n >= REPORT_CONSTANTS.minShiftSize && n <= REPORT_CONSTANTS.maxShiftSize) {
      shift = n;
    }
  }

  return Object.freeze({ period, funnel, shift, schedule });
}

/**
 * Собирает каноническую строку query только из проверенных ключей.
 */
export function buildUrlQuery(state) {
  const safe = parseUrlState(
    `?period=${encodeURIComponent(String(state?.period ?? ''))}&funnel=${encodeURIComponent(String(state?.funnel ?? ''))}&shift=${encodeURIComponent(String(state?.shift ?? ''))}&schedule=${encodeURIComponent(String(state?.schedule ?? ''))}`
  );
  const params = new URLSearchParams();
  params.set('period', safe.period);
  params.set('funnel', safe.funnel);
  params.set('shift', String(safe.shift));
  params.set('schedule', safe.schedule);
  return `?${params.toString()}`;
}
