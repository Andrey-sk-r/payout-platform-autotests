# WAIT FOR MERGE: SO-5127

Регресс для [SO-5127](https://netwell.atlassian.net/browse/SO-5127): вкладка From Payroll Payout App выбирает
источник по активным ключам payroll-провайдеров (SimplePay, PaySpace за флагом организации `pay_space`), пикер ранов
общий, `payment_run_id` приходит числом или строкой и уходит обратно в том же виде.

## Что проверяется

`payroll-source-picker.ui.spec.js` — браузер (headless Chromium) на Payout App. Ответы, которых test дать не может
(раны SimplePay, ключи PaySpace, странные id), подменяются в браузере `page.route`; бэкенд не трогается,
`load-into-draft-batch` в пикере только `fulfill`.
- TC2/TC3 — без `pay_space`: панель «Import from a connected SimplePay account», в селекте только активные ключи
  SimplePay, о PaySpace ни слова; ключ, который SimplePay отвергает (401), даёт ошибку и Retry внутри модалки,
  батч остаётся пустым (живьём).
- TC6 — старый draft-батч с импортами SimplePay без имени рана: «Payment run #<id>» у каждого импорта (живьём).
- TC7/TC9 — экран батча с импортом числом, строкой, с именем рана, имя из пробелов, `failed` с `error_code`;
  пустой `payment_run_id` в ответе батча (фиксируется, бэкенд такой не отдаёт).
- TC7/TC8/TC15 — пикер: сортировка по `period_end_date`, блокировка загруженных ранов (всё, кроме `failed`, и
  неизвестный статус; сопоставление `42` и `"42"`; импорт под другим ключом не блокирует), тело load:
  `payment_run_id` того же типа, `add_other_payment_method_lines: true`; двойной клик (записывается число запросов).
- TC9 — список ранов с id `""`, `" 42"`, `1.5`, `null`, `"a b"`: ошибка только в модалке.
- TC4/TC10 — с `pay_space` (флаг подменён в `settings/me`): PaySpace не подключён, активен, неактивен, 500 PaySpace,
  500 SimplePay, оба 500, ключей нет, медленный PaySpace (один спиннер), «Connect PaySpace» → `/settings/integrations`
  с `returnTo`; TC14 — 390 px и имя ключа на 80 символов.
- TC4/TC5 (мутирующий, `ALLOW_ORG_CONFIG_OVERRIDE=true`) — `pay_space` включается организации override-ом
  (`integration-test/organisation/update-config`, только этот ключ), живая панель общего выбора, затем
  `restore-config` в `finally`, сверка `hermes-service/organisation/get-config` и возврат старой панели после reload.

`payroll-import-contract.api.spec.js` — API:
- TC1 — у импортов батча есть `payment_run_name`, `error_code`, `error_sub_code`, `error_field`, `payment_run_id` строкой;
- TC4 — `provider-credential/get-list?provider_code=` отдаёт ключи только этого провайдера;
- TC11 (мутирующий, `ALLOW_MUTATING_BATCH_TESTS=true`) — `add_other_payment_method_lines` не bool → 400
  `malformed_body`; `false`/`null`/без поля → импорт ставится; при отказе SimplePay (401) импорт `failed` без
  публичного кода, повторная загрузка failed-рана — та же запись. Батч теста в конце помечается удалённым.

Не покрыто (нужен рабочий ключ или мок SimplePay/PaySpace): живой список ранов, превью, строки «на исправление»,
`add_other_payment_method_lines=false` на строках, имя рана PaySpace, частоты PaySpace.

## Среда
test (`PLATFORM_ENV=dev`, `session-run/.env.dev`, org SOLmate, пользователь `PLATFORM_USER_EMAIL`, роль payout_admin;
override — `ORG_API_*`, `HERMES_SERVICE_SECRET`, `SOLMATE_ORGANISATION_UUID`).

## Предусловия
- У организации есть хотя бы один активный ключ SimplePay; для TC11 SimplePay должен отвергать ключ (на test — так).
- OTP — `PLATFORM_EMAIL_OTP`, его можно просить раз в ~6 мин. API берёт живой токен из
  `PLATFORM_ACCESS_TOKEN` (`Bearer …`), браузер — свой refresh-токен из `PLATFORM_BROWSER_REFRESH_TOKEN` или сам
  логинится. Приложение меняет refresh-токен при обновлении: `PLATFORM_BROWSER_STATE=<файл>` сохраняет его между
  запусками.
- Override конфигурации делает только владелец org в текущем прогоне; окно — около минуты.

## Запуск
```
cd session-run
RUN_SO5127=true PLATFORM_ENV=dev npx playwright test --config=wait-for-merge/SO-5127/playwright.so5127.config.js
```
Мутирующие части: `ALLOW_MUTATING_BATCH_TESTS=true` (TC11), `ALLOW_ORG_CONFIG_OVERRIDE=true` (TC4/TC5). UI-тест
сам создаёт свой draft batch и в конце помечает его удалённым. `SO5127_EVIDENCE_DIR=<папка>` — скриншоты и
`so5127_ui_facts.json` с наблюдениями.
