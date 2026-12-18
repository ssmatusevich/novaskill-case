import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildUrlQuery,
  calculateScheduleBaseline,
  calculateShiftScenario,
  formatFunnelLiveStatus,
  formatFunnelSvgDesc,
  formatPeriodDelta,
  formatPeriodLiveStatus,
  formatRuNumber,
  getFunnelMetrics,
  getLaunchPeakMultipliers,
  getOutsourceParadox,
  getPeriodMetrics,
  parseUrlState,
  pluralRu,
} from '../js/calc.js';

test('June, July, August period metrics and deltas match brief', () => {
  const june = getPeriodMetrics('june');
  assert.equal(june.warmPerDay, 92);
  assert.equal(june.hotPerDay, 9);
  assert.equal(june.warmToHotRatio, 10.2);
  assert.equal(june.warmVsJunePct, 0);
  assert.equal(june.hotVsJunePct, 0);

  const july = getPeriodMetrics('july');
  assert.equal(july.warmPerDay, 127);
  assert.equal(july.hotPerDay, 14);
  assert.equal(july.warmVsJunePct, 38);
  assert.equal(july.hotVsJunePct, 56);
  assert.equal(july.warmToHotRatio, 9.1);

  const aug = getPeriodMetrics('august');
  assert.equal(aug.warmPerDay, 176);
  assert.equal(aug.hotPerDay, 18);
  assert.equal(aug.warmVsPrevPct, 39);
  assert.equal(aug.warmVsJunePct, 91);
  assert.equal(aug.hotVsPrevPct, 29);
  assert.equal(aug.hotVsJunePct, 100);
  assert.equal(aug.warmToHotRatio, 9.8);
  assert.equal(aug.eveningWarm, 113);
  assert.equal(aug.eveningHot, 12);
  assert.equal(aug.warmDailyPayments, 12.3);
  assert.equal(aug.hotDailyPayments, 7.7);

  // Unknown key falls back safely to august
  assert.equal(getPeriodMetrics('__proto__').key, 'august');
  assert.equal(getPeriodMetrics('invalid').key, 'august');
});

test('2-day launch peak multipliers match August baseline', () => {
  const peak = getLaunchPeakMultipliers();
  assert.equal(peak.warmAvgMultiplier, 2.4);
  assert.equal(peak.warmMaxMultiplier, 3.9);
  assert.equal(peak.hotMaxMultiplier, 4.8);
  assert.equal(peak.peakWarmToHotRatio, 8.0);
  assert.equal(peak.peakShiftMin, 17);
  assert.equal(peak.peakShiftMax, 28);
});

test('Outsource paradox proves 57.0h logged vs 48.0h required (+18.8%)', () => {
  const paradox = getOutsourceParadox();
  assert.equal(paradox.totalHeadcount, 12);
  assert.equal(paradox.loggedHoursPerDay, 57.0);
  assert.equal(paradox.requiredHoursPerDay, 48);
  assert.equal(paradox.excessHours, 9.0);
  assert.equal(paradox.excessPercent, 18.8);
  assert.equal(paradox.dialAttemptsPerDay, 883);
  assert.equal(paradox.messagesPerManager, 118);
  assert.equal(paradox.messagesPerDay, 1086);
  assert.equal(paradox.minutesPerAttempt, 1.33);
  assert.equal(paradox.dialTimeSharePercent, 34.4);
  assert.equal(paradox.dialHoursPerDay, 19.6);
});

test('Warm and hot funnels remain strictly separate with exact step conversions', () => {
  const warm = getFunnelMetrics('warm');
  assert.equal(warm.dialog, 64);
  assert.equal(warm.order, 18);
  assert.equal(warm.paid, 7);
  assert.equal(warm.orderFromDialogPct, 28.1);
  assert.equal(warm.paidFromOrderPct, 38.9);
  assert.equal(warm.totalConversionPct, 7);
  assert.equal(warm.augustDailyPayments, 12.3);
  assert.equal(warm.hotToWarmMultiplier, 6.1);

  const hot = getFunnelMetrics('hot');
  assert.equal(hot.dialog, 82);
  assert.equal(hot.order, 61);
  assert.equal(hot.paid, 43);
  assert.equal(hot.orderFromDialogPct, 74.4);
  assert.equal(hot.paidFromOrderPct, 70.5);
  assert.equal(hot.totalConversionPct, 43);
  assert.equal(hot.augustDailyPayments, 7.7);
  assert.equal(hot.hotToWarmMultiplier, 6.1);

  assert.equal(getFunnelMetrics('constructor').key, 'warm');
});

test('Schedule baselines calculate 5/2 (10 / 12) and 6/1 (8 / 10) transparently', () => {
  const s52 = calculateScheduleBaseline('52');
  assert.equal(s52.dailyNeedHours, 48);
  assert.equal(s52.weeklyNeedHours, 336);
  assert.equal(s52.exactDailyShift, 6.86);
  assert.equal(s52.recommendedDailyShift, 7);
  assert.equal(s52.exactBaseHeadcount, 9.6);
  assert.equal(s52.baseHeadcount, 10);
  assert.equal(s52.roundedShiftBaseHeadcount, 10);
  assert.equal(s52.exactReserve20, 11.52);
  assert.equal(s52.reserve20Headcount, 12);
  assert.equal(s52.reserve25HighHeadcount, 13);

  const s61 = calculateScheduleBaseline('61');
  assert.equal(s61.exactBaseHeadcount, 8.0);
  assert.equal(s61.baseHeadcount, 8);
  assert.equal(s61.roundedShiftBaseHeadcount, 9);
  assert.equal(s61.exactReserve20, 9.6);
  assert.equal(s61.reserve20Headcount, 10);

  assert.equal(calculateScheduleBaseline('bad').schedule.key, '52');
});

test('Shift scenario thresholds classify Deficit, Balance, and Reserve accurately', () => {
  const n4 = calculateShiftScenario(4, '52');
  assert.equal(n4.hoursPerManager, 12);
  assert.equal(n4.loadPercent, 171);
  assert.equal(n4.status, 'deficit');
  assert.equal(n4.statusLabel, 'Дефицит');

  const n6 = calculateShiftScenario(6, '52');
  assert.equal(n6.hoursPerManager, 8);
  assert.equal(n6.loadPercent, 114);
  assert.equal(n6.status, 'deficit');
  assert.equal(n6.statusLabel, 'Дефицит');

  const n7 = calculateShiftScenario(7, '52');
  assert.equal(n7.hoursPerManager, 6.86);
  assert.equal(n7.loadPercent, 98);
  assert.equal(n7.status, 'balance');
  assert.equal(n7.statusLabel, 'Баланс');
  assert.equal(n7.scenarioBaseHeadcount, 10);
  assert.equal(n7.scenarioReserve20Headcount, 12);

  const n8 = calculateShiftScenario(8, '52');
  assert.equal(n8.hoursPerManager, 6);
  assert.equal(n8.loadPercent, 86);
  assert.equal(n8.status, 'reserve');
  assert.equal(n8.statusLabel, 'Резерв');

  const n12 = calculateShiftScenario(12, '61');
  assert.equal(n12.hoursPerManager, 4);
  assert.equal(n12.loadPercent, 57);
  assert.equal(n12.status, 'reserve');
  assert.equal(n12.scenarioBaseHeadcount, 14);

  // Boundary clamping & bad input safety
  assert.equal(calculateShiftScenario(-10, '52').shiftSize, 4);
  assert.equal(calculateShiftScenario(999, '52').shiftSize, 12);
  assert.equal(calculateShiftScenario('not-a-number', '52').shiftSize, 7);
});

test('URL state parser enforces strict whitelist and neutralizes injection payloads', () => {
  assert.deepEqual(parseUrlState(''), {
    period: 'august',
    funnel: 'warm',
    shift: 7,
    schedule: '52',
  });

  assert.deepEqual(parseUrlState('?period=june&funnel=hot&shift=9&schedule=61'), {
    period: 'june',
    funnel: 'hot',
    shift: 9,
    schedule: '61',
  });

  // Malicious / malformed / prototype pollution / out-of-range inputs
  assert.deepEqual(
    parseUrlState(
      '?period=<script>alert(1)</script>&funnel=toString&shift=999&schedule=__proto__&evil=1'
    ),
    {
      period: 'august',
      funnel: 'warm',
      shift: 7,
      schedule: '52',
    }
  );

  assert.deepEqual(parseUrlState('?shift=7abc&period=july&funnel=hot&schedule=52'), {
    period: 'july',
    funnel: 'hot',
    shift: 7,
    schedule: '52',
  });

  assert.deepEqual(parseUrlState('?shift=3'), {
    period: 'august',
    funnel: 'warm',
    shift: 7,
    schedule: '52',
  });

  assert.equal(
    buildUrlQuery({ period: 'july', funnel: 'hot', shift: 8, schedule: '61' }),
    '?period=july&funnel=hot&shift=8&schedule=61'
  );
  assert.equal(
    buildUrlQuery({ period: '<img src=x>', funnel: 'x', shift: 100, schedule: '99' }),
    '?period=august&funnel=warm&shift=7&schedule=52'
  );
});

test('formatPeriodDelta never duplicates June comparison for July', () => {
  assert.equal(formatPeriodDelta(getPeriodMetrics('june'), 'warm'), 'Базовый месяц для сравнения');
  assert.equal(formatPeriodDelta(getPeriodMetrics('june'), 'hot'), 'Базовый месяц для сравнения');
  assert.equal(formatPeriodDelta(getPeriodMetrics('july'), 'warm'), '+38% к июню');
  assert.equal(formatPeriodDelta(getPeriodMetrics('july'), 'hot'), '+56% к июню');
  assert.equal(formatPeriodDelta(getPeriodMetrics('august'), 'warm'), '+91% к июню (+39% к июлю)');
  assert.equal(formatPeriodDelta(getPeriodMetrics('august'), 'hot'), '+100% к июню (+29% к июлю)');
});

test('formatRuNumber formats integers, decimals, and non-finite inputs cleanly', () => {
  assert.equal(formatRuNumber(1234), '1\u00A0234');
  assert.equal(formatRuNumber(6.857, 2), '6,86');
  assert.equal(formatRuNumber(57, 1), '57,0');
  assert.equal(formatRuNumber(Number.NaN, 1), '0');
});

test('pluralRu handles Russian 1 / 2-4 / 5-0 and 11-14 exceptions cleanly', () => {
  const cases = [
    [0, 'заказов'],
    [1, 'заказ'],
    [2, 'заказа'],
    [4, 'заказа'],
    [5, 'заказов'],
    [11, 'заказов'],
    [12, 'заказов'],
    [14, 'заказов'],
    [18, 'заказов'],
    [21, 'заказ'],
    [22, 'заказа'],
    [25, 'заказов'],
    [61, 'заказ'],
    [111, 'заказов'],
    [112, 'заказов'],
    [121, 'заказ'],
    [-2, 'заказа'],
    [Number.NaN, 'заказов'],
    [Number.POSITIVE_INFINITY, 'заказов'],
  ];
  for (const [n, expected] of cases) {
    assert.equal(pluralRu(n, 'заказ', 'заказа', 'заказов'), expected, `n=${n}`);
  }
});

test('formatFunnelLiveStatus pluralizes warm and hot sr-only summaries accurately', () => {
  assert.equal(
    formatFunnelLiveStatus(getFunnelMetrics('warm')),
    'Тёплые контакты: 64 диалога, 18 заказов, 7 полных оплат из 100.'
  );
  assert.equal(
    formatFunnelLiveStatus(getFunnelMetrics('hot')),
    'Горячие заявки: 82 диалога, 61 заказ, 43 полные оплаты из 100.'
  );
  assert.equal(formatFunnelLiveStatus(null), '');
});

test('formatFunnelSvgDesc preserves 3-stage pluralized breakdown for warm and hot', () => {
  assert.equal(
    formatFunnelSvgDesc(getFunnelMetrics('warm')),
    'Тёплые контакты: 7% полных оплат за 14 дней (≈ 12,3 оплаты/день в августе). Три ступени: 64 диалога, 18 заказов, 7 полных оплат из 100.'
  );
  assert.equal(
    formatFunnelSvgDesc(getFunnelMetrics('hot')),
    'Горячие заявки: 43% полных оплат за 14 дней (≈ 7,7 оплаты/день в августе). Три ступени: 82 диалога, 61 заказ, 43 полные оплаты из 100.'
  );
  assert.equal(formatFunnelSvgDesc(null), '');
});

test('formatPeriodLiveStatus separates warm contacts from hot leads with Russian plurals', () => {
  assert.equal(
    formatPeriodLiveStatus(getPeriodMetrics('june')),
    'Июнь: 92 тёплых контакта и 9 горячих заявок в день.'
  );
  assert.equal(
    formatPeriodLiveStatus(getPeriodMetrics('july')),
    'Июль: 127 тёплых контактов и 14 горячих заявок в день.'
  );
  assert.equal(
    formatPeriodLiveStatus(getPeriodMetrics('august')),
    'Август: 176 тёплых контактов и 18 горячих заявок в день.'
  );
  assert.equal(
    formatPeriodLiveStatus({ label: 'Тест', warmPerDay: 21, hotPerDay: 2 }),
    'Тест: 21 тёплый контакт и 2 горячие заявки в день.'
  );
  assert.equal(formatPeriodLiveStatus(null), '');
});
