# WAIT FOR MERGE: SO-5122

API-регресс для [SO-5122](https://netwell.atlassian.net/browse/SO-5122): импорт зарплаты Payout
(pay-run-list → preview → load-into-draft-batch → get-action-status) идёт через адаптер провайдера,
который выбирается по коду провайдера ключа. Тест проверяет то, что не требует живого SimplePay:

- TC7 — ключ без адаптера (Xero) на всех трёх ручках → 400 `invalid_value`, поле
  `provider_credential_uuid`, «Provider credential does not support payroll import»;
- TC11 — неактивный ключ SimplePay → «Provider credential must be active», раньше проверки `payment_run_id`;
- TC8 — `payment_run_id` SimplePay: 0, -1, `"abc"`, `"007"`, `"+5"`, пустой, null, больше int64 → 400
  поле `payment_run_id`; дробь, bool, объект, 2^63 числом → `malformed_body`; пустой `payroll_list` → 400;
- TC12/TC13/TC14 — пустые, несуществующие и неверные uuid ключа, батча и action → 400, не 500;
- TC9 (мутирующий) — SimplePay отвечает 401: preview-action завершается с текстом 401 и без превью;
  load одного рана двумя параллельными запросами (число и строка) даёт один import `failed`, батч остаётся
  draft без строк; ошибочный id в списке → 400 `payment_run_id`. Батч теста в конце помечается удалённым.
  Если SimplePay начал принимать ключ, TC9 пропускается: живой импорт покрывает `BATCH-PAYROLL-004`
  в `tests/api/batches/batch-payroll-import.api.spec.js`.

Не покрыто (нужен рабочий ключ или мок SimplePay): список ранов, превью eligible/skipped с причинами,
строки draft batch (суммы, реквизиты, reference `simplepay-payslip-`, `validation_errors`), fallback-матчинг.

## Среда
test (`PLATFORM_ENV=dev`, `session-run/.env.dev`, org SOLmate, пользователь `PLATFORM_USER_EMAIL`, роль
payout_admin). На stage работает так же, если у org есть Xero- и SimplePay-ключи.

## Предусловия
- У организации есть активный Xero-ключ, активный и неактивный SimplePay-ключ (без них кейс пропускается).
- OTP — `PLATFORM_EMAIL_OTP`. OTP одного пользователя можно
  просить раз в ~6 мин: чтобы не логиниться, передай живой токен в `PLATFORM_ACCESS_TOKEN` (`Bearer …`).

## Запуск
```
cd session-run
RUN_SO5122=true PLATFORM_ENV=dev npx playwright test --config=wait-for-merge/SO-5122/playwright.so5122.config.js
```
С `ALLOW_MUTATING_BATCH_TESTS=true` добавляется TC9: создаёт и удаляет свой draft batch, денег не двигает,
конфиг организации не меняет.

Прогон 17.12.2026 00:23 UTC на test (Org API `ae50ba54`): 5 passed.
