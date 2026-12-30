# WAIT FOR MERGE: SO-3819

API-тест для [SO-3819](https://netwell.atlassian.net/browse/SO-3819): контракт `batch/line/refresh-snapshot`,
`batch/line/keep-snapshot` и `batch/line/bulk-refresh-snapshot-in-batch`.
Ждёт мержа эпика SO-2705 (PR 2943) в master. Код задачи — PR 3519, влит только в ветку эпика.

## Что проверяет
- TC1 (вход не нужен): маршруты есть, без токена и с неверным токеном — 401 `auth`.
- TC2: нет `line_uuid` / `batch_uuid` или он пустой → `should_not_be_empty` с нужным `field`; `reason` 501 символ → отказ, 500 → проходит.
- TC3: несуществующий uuid → `not_found`; не-uuid → отказ, а не 5xx.
- TC4: линия и батч другой организации → `not_found`. Нужны `SO3819_FOREIGN_LINE_UUID` и `SO3819_FOREIGN_BATCH_UUID`, без них шаг пропускается.
- TC5–TC9 (`ALLOW_MUTATING_BATCH_TESTS=true`): отказ на draft (строки — `not_found`, батч — `not_allowed`) и submitted; keep без изменений → отказ; ответы keep, refresh и bulk на своём батче `qa-SO-3819-…` (R10).
  Батч не одобряется, в конце удаляется вместе с реквизитом. Получатель без реквизитов остаётся.

## Чего не проверяет
- Отказ роли без права submit (нужен пользователь только с ролью checker).
- Записи аудита, `skipped` в bulk, гонки — это логика SO-3776.
- HTTP-код отказа: в задаче 404, платформа отвечает 400 (вживую на стенде эпика) с `not_found`. Тест сверяет `code`, а не HTTP-код.

## Запуск
```
cd session-run
RUN_SO3819=true ALLOW_MUTATING_BATCH_TESTS=true PLATFORM_ENV=dev npx playwright test --config wait-for-merge/SO-3819/playwright.config.js
```
До мержа код есть только на стенде эпика. Там тест не запускать: QA разрешил этот стенд только через свой браузер.
`SO3819_EVIDENCE_DIR=<папка>` сохраняет ответы.

## Запуск 22.12.2026
- Стенд эпика, без учётки: TC1 passed, TC2–TC9 skipped.
- TC2, TC3, TC5–TC9 как автотест ни разу не выполнялись. Ожидания сверены вручную: те же запросы прошли через браузер на стенде эпика, поправлены UUID строк и ответ на draft.
- test: TC1 failed, как и ожидалось — 404, кода задачи нет.
