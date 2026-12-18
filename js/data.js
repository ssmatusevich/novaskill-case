/**
 * Единый источник данных аналитического отчёта NovaSkill.
 * Все факты взяты строго из исходного брифа без домысливания чека и ФОТ.
 */

export const REPORT_CONSTANTS = Object.freeze({
  dailyNeedHours: 48,
  daysPerWeek: 7,
  weeklyNeedHours: 336,
  usefulShiftHours: 7,
  eveningShare: 0.64,
  eveningWindowLabel: '18:30–22:30',
  eveningHours: 4,
  reserveRate: 0.2,
  reserveRateHigh: 0.25,
  minShiftSize: 4,
  maxShiftSize: 12,
  defaultShiftSize: 7,
});

export const PERIODS = Object.freeze({
  june: Object.freeze({
    key: 'june',
    label: 'Июнь',
    shortLabel: 'Июнь',
    warmPerDay: 92,
    hotPerDay: 9,
    note: 'Спокойный летний фон. Поток держится на уровне 92 тёплых контактов и 9 горячих заявок в день.',
  }),
  july: Object.freeze({
    key: 'july',
    label: 'Июль',
    shortLabel: 'Июль',
    warmPerDay: 127,
    hotPerDay: 14,
    note: 'Тёплый поток вырос на 38% к июню. Горячие заявки прибавили 56%. Вечерняя очередь начинает расти.',
  }),
  august: Object.freeze({
    key: 'august',
    label: 'Август',
    shortLabel: 'Август',
    warmPerDay: 176,
    hotPerDay: 18,
    note: 'Поток почти удвоился за два месяца: +91% по тёплым контактам и +100% по горячим заявкам к июню.',
  }),
});

export const PERIOD_ORDER = Object.freeze(['june', 'july', 'august']);

export const LAUNCH_PEAK = Object.freeze({
  durationDays: 2,
  warmAvgPerDay: 420,
  warmMaxPerDay: 690,
  hotMaxPerDay: 86,
  recommendedPermanentMin: 17,
  recommendedPermanentMax: 28,
});

export const OUTSOURCE_DATA = Object.freeze({
  totalHeadcount: 12,
  avgInShift: 9.2,
  activeHoursPerManager: 6.2,
  medianFirstTouchMinutes: 520,
  medianFirstTouchLabel: '8 ч 40 мин',
  within15MinPercent: 6,
  within3WorkHoursPercent: 34,
  autoReplyFirstPercent: 65,
  dialAttemptsPerManager: 96,
  dialMinutesPerManager: 128,
  messagesPerManager: 118,
});

export const FUNNELS = Object.freeze({
  warm: Object.freeze({
    key: 'warm',
    label: 'Тёплые контакты',
    shortLabel: 'Тёплые',
    base: 100,
    dialog: 64,
    order: 18,
    paid: 7,
    augustDailyVolume: 176,
    takeaway:
      'Тёплый поток даёт основной объём сделок за счёт масштаба: около 12,3 полных оплат в день в августе. Здесь работают быстрое вечернее касание и системный дожим в первые 48 часов.',
  }),
  hot: Object.freeze({
    key: 'hot',
    label: 'Горячие заявки',
    shortLabel: 'Горячие',
    base: 100,
    dialog: 82,
    order: 61,
    paid: 43,
    augustDailyVolume: 18,
    takeaway:
      'Горячие заявки конвертируются в полную оплату в 6,1 раза выше тёплых: 43% против 7%. Отдавать их автоответчику на 8 часов 40 минут означает терять самые готовые к оплате сделки.',
  }),
});

export const SCHEDULES = Object.freeze({
  '52': Object.freeze({
    key: '52',
    label: '5/2',
    fullLabel: 'График 5/2 (5 смен, 35 ч/нед)',
    shiftsPerWeek: 5,
    weeklyHours: 35,
    note: 'Базовый вариант 5/2: 336 ч/нед / 35 ч = 9,6 (10 человек в базе). С резервом +20% выходит 12 человек. Это те же 12 ставок, что сейчас у аутсорса.',
  }),
  '61': Object.freeze({
    key: '61',
    label: '6/1',
    fullLabel: 'График 6/1 (6 смен, 42 ч/нед)',
    shiftsPerWeek: 6,
    weeklyHours: 42,
    note: 'Альтернативный вариант 6/1: 336 ч/нед / 42 ч = 8,0 (8 человек по часам, 9 при ровной смене 7 человек). С резервом +20% выходит 10 человек.',
  }),
});

export const STORY_CHAPTERS = Object.freeze([
  Object.freeze({
    id: 'evening',
    step: '01',
    shortLabel: '01 Вечерняя волна',
    title: '64% обращений приходят за четыре вечерних часа',
    figure: '64%',
    figureSub: 'потока с 18:30 до 22:30, 7 дней в неделю',
    paragraphs: Object.freeze([
      'В обычный день августа за четыре вечерних часа поступает около 113 тёплых контактов и 12 горячих заявок. В выходные пик сохраняется.',
      'Когда отдел работает по стандартному дневному расписанию, две трети дневного спроса попадают в пустую смену.',
    ]),
  }),
  Object.freeze({
    id: 'sla',
    step: '02',
    shortLabel: '02 Пропасть SLA',
    title: 'Медиана первого ответа выросла до 8 ч 40 мин',
    figure: '6%',
    figureSub: 'ответов за 15 минут при 65% автоответов',
    paragraphs: Object.freeze([
      'За 15 минут живой менеджер успевает ответить только на 6% обращений. В пределах трёх рабочих часов закрывают лишь 34%.',
      'На 65% входящих сначала отвечает автоматика. Клиент оставляет заявку в 20:00. Первый звонок он получает на следующее утро.',
    ]),
  }),
  Object.freeze({
    id: 'paradox',
    step: '03',
    shortLabel: '03 57 против 48 ч',
    title: 'Аутсорс тратит на 18,8% больше нормы на остывшую очередь',
    figure: '57,0 ч',
    figureSub: 'факта в день против расчётной нормы 48 ч (+18,8%)',
    paragraphs: Object.freeze([
      'В штате подрядчика 12 менеджеров. В смене в среднем работают 9,2 человека с активностью 6,2 часа в день. Команда фиксирует 57,0 ч активности ежедневно.',
      'Треть этого времени (34,4%, или 128 минут на менеджера) уходит на 883 утренние попытки дозвона по остывшей вечерней очереди со средней длительностью 1,33 минуты. Дополнительно команда отправляет 1\u00A0086 сообщений в день (118 сообщений/день на менеджера).',
    ]),
  }),
]);

export const EXECUTIVE_SUMMARY = Object.freeze({
  headline: 'Поэтапный переход на свой отдел продаж через вечернее ядро',
  copyText:
    'NovaSkill стоит переходить на свой отдел продаж поэтапно: сначала закрыть вечернее окно с 18:30 до 22:30 и горячие заявки (43% оплат против 7% у тёплых). Под нагрузку 48 ч/день (7 менеджеров в смене по 7 полезных часов) на графике 5/2 нужно 10 человек в базе и 12 с резервом +20% (на 6/1: 8 в базе и 10 с резервом). Двухдневные пики запусков (420–690 тёплых контактов и до 86 горячих) выгоднее закрывать временным усилением при ровном постоянном ФОТ.',
  roadmap: Object.freeze([
    Object.freeze({
      phase: 'Этап 1',
      title: 'Вечернее ядро на горячие заявки',
      detail: 'Смены с 14:00 до 23:00 забирают 64% вечернего спроса и переводят горячие заявки (43% CR) на ответ до 15 минут.',
    }),
    Object.freeze({
      phase: 'Этап 2',
      title: 'Целевой штат 10 база / 12 с резервом',
      detail: 'На графике 5/2 ровно 7 человек в ежедневной смене дают 98% загрузки. При этом 12 ставок равны текущему объёму аутсорса.',
    }),
    Object.freeze({
      phase: 'Этап 3',
      title: 'Гибкий буфер на 2 дня запуска',
      detail: 'В дни запусков (420–690 тёплых, 86 горячих) подключают временное усиление и перераспределение смен без найма 17–28 ставок в постоянный штат.',
    }),
  ]),
});
