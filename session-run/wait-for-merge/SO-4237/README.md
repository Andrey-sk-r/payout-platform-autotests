# WAIT FOR MERGE: SO-4237

Комиссия за поступление инвойса в Payout Platform (`fee_catalog.invoice_intake_manual_upload`, маршрут
организация → SOLnova). Ждёт мержа: тест с ненулевой ставкой ставит её короткими override конфига.

Что проверяет (dev / test, организация SOLmate):
- TC1 — загрузка при ставке R1: ровно одна транзакция `invoice_intake_fee` (debit, internal, customer_fee,
  `ref_operation_type=invoice_inbox`, `ref_operation_uuid` = uuid документа) с tenant-счёта; за разбор и
  его повторы через 20 с второй нет.
- TC2 — тот же файл загружен дважды: две записи и две комиссии (комиссия за поступивший документ).
- TC4 — архивация документа из TC1: баланс tenant-счёта не меняется, кредита нет.
- TC5 — при файловой ставке 0 транзакции нет.

Не покрыто: импорт из Xero (`invoice_intake_service`) — живой Xero есть только на preprod lightweight.

Предусловия: `session-run/.env.dev` с `PLATFORM_*` (пользователь Payout в SOLmate), `ORG_API_*`,
`SOLMATE_ORGANISATION_UUID`, `HERMES_SERVICE_SECRET`. Деньги: тестовые R1 × 3 с tenant-счёта SOLmate.
Ставка меняется только на время загрузки; `restore-config` — до, после и в `finally`, затем проверка
живой ставки через `hermes-service/organisation/get-config`.

Запуск (из `session-run`):

```
RUN_SO4237=true ALLOW_MUTATING_BATCH_TESTS=true PLATFORM_ENV=dev npx playwright test --config=wait-for-merge/SO-4237/playwright.so4237.config.js
```
