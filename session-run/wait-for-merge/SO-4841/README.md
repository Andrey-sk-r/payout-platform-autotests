# WAIT FOR MERGE: SO-4841

API-регресс для [SO-4841](https://netwell.atlassian.net/browse/SO-4841): Pull from Xero в pdf-режиме
проставляет `render_reason = no_attachments` старой записи `xero_render` без причины, если у bill в Xero
нет вложений, и больше ничего в записи не меняет. У bill с вложением причина не ставится (запись
перекачивает оригинал, SO-4613). Повторный Pull ничего не меняет.

Покрывает кейсы прогона 15–16.12: TC1 (бэкфилл причины), TC2 (bill с вложением), TC3 (повторный Pull).

## Среда
Только STAGE (preprod-lightweight, `payout.preprod.olympusmobile.co.za`): там живой Xero. На test живой
Xero не подключить (SO-4878).

## Предусловия
- В `session-run/.env.stage`: `PLATFORM_API_BASE_URL`,
  `PLATFORM_USER_EMAIL`, `PLATFORM_USER_PASSWORD` — пользователь Payout org «lightweight». OTP — `PLATFORM_EMAIL_OTP`
  по Москве, тест считает его сам (или `PLATFORM_EMAIL_OTP`).
- Активная Xero-связка «Payout QA SO-4591» с правом на вложения (`SO4841_XERO_CONNECTION_NAME`). Если она
  `needs_reconnect` — переподключить в Payout → Settings → Integrations (вход в Xero делает QA).
- В Xero этой связки — открытые (AUTHORISED) bills:
  - `QA-SO4595-NOPDF-1211` без вложений (`SO4841_NO_ATTACHMENTS_INVOICE`);
  - `QA4614-EDIT` с PDF-вложением (`SO4841_WITH_ATTACHMENT_INVOICE`).

## Полная проверка бэкфилла (нужна БД)
Без подготовки тест проверяет только, что у записи `QA-SO4595-NOPDF-1211` причина `no_attachments`, а у
`QA4614-EDIT` — `xero_attachment` без причины, и что повторный Pull ничего не меняет. Чтобы проверить сам
бэкфилл, перед запуском в БД preprod-lightweight сделать записи «как до SO-4595» (QA просит DevOps):

```sql
UPDATE invoice_inbox SET render_reason = NULL
 WHERE uuid = '01a26677-71df-7e4c-aa57-66676fb3f9a1' AND file_origin = 'xero_render';      -- NOPDF-1211
UPDATE invoice_inbox SET file_origin = 'xero_render', render_reason = NULL
 WHERE uuid = '01a27520-0de7-7f3e-bb74-eeaa35b8d467' AND file_origin = 'xero_attachment';  -- QA4614-EDIT
```
Тогда TC1 дополнительно сверит, что у записи не изменились статус, `updated_at`, `version`, размер и имя
файла. Отката не нужно: Pull сам возвращает обе записи в рабочее состояние.

## Запуск
```
cd session-run
RUN_SO4841=true PLATFORM_ENV=stage npx playwright test --config=wait-for-merge/SO-4841/playwright.so4841.config.js
```
Тест делает два Pull from Xero и читает `invoice-inbox/list` (с архивными). Денег не двигает, конфиг
организации не меняет. Новые bills, заведённые в Xero во время прогона, уронят TC3 (`imported` > 0).

Не покрыто: закрытые в Xero bills (в листинг Pull не попадают, причину не получат) и записи в батче /
оплаченные / архивные — только юнит-тестами PR #3674.
