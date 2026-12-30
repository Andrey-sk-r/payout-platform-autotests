# WAIT FOR MERGE: SO-4614

API-регресс для [SO-4614](https://netwell.atlassian.net/browse/SO-4614): Xero-запись инбокса, у которой
сумма приложенного PDF не совпала с суммой bill (и с Amount Due, допуск 1 цент), получает
`ml_total_mismatch` и ничего из PDF; при совпадении суммы пустые поля заполняются из PDF.

Покрывает кейсы прогона: TC1/TC5 (PDF на другую сумму, банк у контакта в Xero), TC2 (совпадение),
TC3 (PDF на остаток частично оплаченного bill), TC4 (разница в цент).

## Среда
Только STAGE (preprod-lightweight, `payout.preprod.olympusmobile.co.za`): там живой Xero и настоящий
ML. На test живой Xero не подключить (SO-4878), ML там — мок.

## Предусловия
- В `session-run/.env.stage`: `PLATFORM_API_BASE_URL`,
  `PLATFORM_USER_EMAIL`, `PLATFORM_USER_PASSWORD` — пользователь Payout org «lightweight». OTP — `PLATFORM_EMAIL_OTP`
  по Москве, тест считает его сам (или `PLATFORM_EMAIL_OTP`).
- Активная Xero-связка «Payout QA SO-4591» с правом на вложения (`SO4614_XERO_CONNECTION_NAME`, если другая).
- В Xero этой связки — bills с PDF-вложениями (PDF — `runs/SO-4614/.../xero_pdfs/` агента QA), No Tax:
  - контакт «QA4614 Cedar Bank» (банк 1100446140, без Tax ID), bill `QA4614-BANK` 400.00 + `QA4614-BANK.pdf` (450.00);
  - контакт «QA4614 Cedar» (без Tax ID и банка): `QA4614-MATCH` 230.00 + PDF 230.00,
    `QA4614-DUE` 1000.00 с оплатой 400.00 + PDF 600.00, `QA4614-CENT` 300.00 + PDF 300.01.
- Bills заведены 14.12.2026. Если их поменяют или оплатят в Xero, ожидания теста надо обновить.

## Запуск
```
cd session-run
RUN_SO4614=true PLATFORM_ENV=stage npx playwright test --config=wait-for-merge/SO-4614/playwright.so4614.config.js
```
Тест делает один Pull from Xero (импорт без изменений в Xero ничего не перекачивает), ждёт распознавания
и проверяет записи через `invoice-inbox/list`. Денег не двигает, конфиг организации не меняет.
Ответ ML — от настоящей модели: при флаке по VAT-номеру перезапусти и сверь PDF.
