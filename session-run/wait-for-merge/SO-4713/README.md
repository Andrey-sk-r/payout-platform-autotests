# WAIT FOR MERGE: SO-4713

API-тест для [SO-4713](https://netwell.atlassian.net/browse/SO-4713): лимит причины force approve и признак `otp_consumed`.
Ждёт мержа эпика SO-2705 (PR 2943) в master: PR задачи 3612 влит только в ветку эпика.

## Что проверяет
- TC1: причина 500 символов кириллицы, 450 апострофов, 500 символов из `&` и `<` проходит проверку.
- TC2: причина 501 символ → `Max len 500`, `field=reason`.
- TC3: пустая причина и пробелы при `force_approve=true` → отказ `field=reason`; без `force_approve` причина не проверяется.
- TC4 (`ALLOW_MUTATING_BATCH_TESTS=true`): отказ из-за pending-реквизита → `otp_consumed=false`, повтор с теми же кодами тоже.

TC1–TC3 идут на несуществующий батч. TC4 создаёт получателя и батч `qa-SO-4713-…` на R10, ничего не одобряет, в конце
удаляет батч и реквизит. Получатель без реквизитов остаётся.

## Чего не проверяет
- `otp_consumed=true` и `otp_invalid` при повторе: зависит от настройки стенда, признак там
  всегда `false`. Нужен стенд с включёнными кодами и отказ под локом (гонка двух запросов).
- Причину в аудите `BatchForceApproved`: нужна ошибка с `bypassable=true`.

SO-5397 в master сделал `force_approve` игнорируемым и убрал ошибку-обход. Если после мержа причину уберут, TC1–TC3 пересмотреть.

## Запуск
Среда test, переменные — из `session-run/.env.dev`. OTP входа можно просить раз в 6 минут.
```
cd session-run
RUN_SO4713=true ALLOW_MUTATING_BATCH_TESTS=true PLATFORM_ENV=dev npx playwright test --config wait-for-merge/SO-4713/playwright.config.js
```
`SO4713_EVIDENCE_DIR=<папка>` сохраняет ответы в `approve_facts.json`.

## Запуск 22.12.2026 (dev)
Failed, как и ожидалось: на dev нет кода задачи.
На стенде эпика TC1–TC4 пройдены вручную из QA Chrome, сам тест там не запускался: нужен отдельный вход.

Отказ после проверки кодов (`otp_consumed=true`, повтор `otp_invalid`) проверен вручную на стенде эпика 23.12.2026.
