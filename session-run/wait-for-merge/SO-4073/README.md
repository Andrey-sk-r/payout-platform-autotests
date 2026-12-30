# WAIT FOR MERGE: SO-4073

Сценарий регресса для [SO-4073](https://netwell.atlassian.net/browse/SO-4073): грид Hermes → Payout Platform
→ Invoice Inbox показывает запись без файла (`parse_status = awaiting_file`, пустой `file_path`).
Автотеста нет: вход в Hermes — по OTP на почту QA, а запись без файла живёт 1–2 с после Pull или
готовится правкой БД. Проверка ручная.

## Среда
STAGE: Hermes lightweight (`HERMES_BASE_URL` из `.env.stage`), org «lightweight».

## Подготовка (БД preprod-lightweight, делают DevOps)
Взять запись старого подключения, которого Pull не коснётся (16.12 — PO-0004
`01a168b8-5d81-750b-9f1d-819cce75f5ec`, подключение «one more org» с истёкшим триалом Xero):
```sql
CREATE TABLE qa_so4073_invoice_inbox_bak AS
SELECT uuid, file_path, file_origin, render_reason, parse_status, updated_at
  FROM invoice_inbox WHERE uuid = '01a168b8-5d81-750b-9f1d-819cce75f5ec';
UPDATE invoice_inbox SET parse_status = 'awaiting_file', file_path = '', file_origin = NULL, render_reason = NULL
 WHERE uuid = '01a168b8-5d81-750b-9f1d-819cce75f5ec' AND file_origin = 'xero_render';
```

## Проверки (16.12 — PASSED)
1. Фильтр Parse Status = Awaiting file → одна запись.
2. Parse Status — жёлтый бейдж «Awaiting file», подсказка «Waiting for its file from Xero».
3. Document Name — метка «No file» вместо 👁️; Actions — «No file» вместо View / Download; File Origin — «—».
4. `/admin/payout-platform/invoice-inbox/{view,raw,download}?invoice_inbox_uuid=<uuid>&organisation_uuid=<org>`
   → 404; для записи с файлом — 200 (`raw`, `download` — `application/pdf`).

## Откат (сразу после проверки)
```sql
UPDATE invoice_inbox i SET file_path = b.file_path, file_origin = b.file_origin, render_reason = b.render_reason,
       parse_status = b.parse_status, updated_at = b.updated_at
  FROM qa_so4073_invoice_inbox_bak b WHERE i.uuid = b.uuid AND i.parse_status = 'awaiting_file';
DROP TABLE qa_so4073_invoice_inbox_bak;
```
