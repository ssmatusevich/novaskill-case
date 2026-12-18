# NovaSkill: интерактивный отчёт по отделу продаж

Автономный статический веб-отчёт для коммерческого директора NovaSkill. Работает без сборщиков, фреймворков и внешних CDN.

## Структура проекта

- `index.html` — семантическая разметка 6 экранов и нативного `<dialog>`
- `styles.css` — 3-уровневая система CSS-токенов, адаптивная вёрстка `320–1440px`, печать PDF (`@media print`), `prefers-reduced-motion`
- `js/boot.js` — прогрессивная отметка `.js` без inline-скриптов
- `js/data.js` — единый иммутабельный источник исходных цифр брифа
- `js/calc.js` — расчётное ядро (динамика, аутсорс, воронки, штат `5/2` и `6/1`, белый список URL-параметров)
- `js/charts.js` — обновление интерактивных inline-SVG графиков через DOM-атрибуты без `innerHTML`
- `js/motion.js` — полоса чтения, прогрессивный masked reveal, sticky split-screen scrollytelling (`readingLine`), rAF-пересчёт, 3D Split-Flap бейдж
- `js/app.js` — связывание 4 интерактивов, синхронизация URL, `<dialog>` и копирование вывода
- `assets/` — 2 локальных `.webp` без EXIF и локальный `favicon.svg`
- `fonts/` — локальные `PT Serif`, `PT Sans`, `JetBrains Mono` и их лицензии `*-OFL.txt`
- `tests/calc.test.mjs` — модульные тесты расчётного ядра (`node --test`)
- `qa/check.py` — автоматическая браузерная проверка в Playwright (`chrome-headless-shell`)

## Безопасность и доступность

- Строгий CSP `default-src 'self'`: ноль внешних запросов, ноль `data:` URI, ноль inline `<script>`, ноль `innerHTML` с внешним вводом.
- URL-параметры (`?period=june|july|august&funnel=warm|hot&shift=4..12&schedule=52|61`) проходят проверку по белому списку с безопасным сбросом невалидных значений.
- Метатеги `noindex, nofollow, noarchive` и `no-referrer` закрывают скрытую страницу от индексации и утечки адреса.
- Полная работа без JavaScript, клавиатурная навигация, контраст WCAG AA и печатная версия через `Cmd+P`.

## Локальный запуск и проверки

```bash
# 1. Модульные тесты расчётов и санитизации URL
node --test tests/calc.test.mjs

# 2. Локальный предпросмотр
python3 -m http.server 8080

# 3. Браузерная QA-проверка (Playwright + chrome-headless-shell)
uv run --with playwright==1.63.0 python3 qa/check.py
```
