# WAIT FOR MERGE: SO-3772

API-тест для [SO-3772](https://netwell.atlassian.net/browse/SO-3772): Approve батча решает по снимку строки, а не по живому статусу реквизита.
Ждёт мержа эпика SO-2705 (PR 2943) в master: PR задачи 3036 влит только в ветку эпика.

## Что проверяет
- TC1, TC9, TC12: реквизит снова `pending` с теми же данными → Approve без force проходит, снимок остаётся `submit`, в аудите одна запись `payment_snapshot_preserved_at_approve`. Реквизит одобрен после Submit → проходит.
- TC2–TC5: другие данные в `pending`, `rejected`, никогда не одобрялся → отказ по каждой строке, `bypassable=false`, `force_approve` не помогает.
- TC10: данные изменены и одобрены после Submit → `batch_payment_data_changed`, с force и причиной проходит.
- TC13: правка каталога после Approve не меняет батч и снимок.

## Чего не проверяет
- Одноразовых получателей, имя получателя, PayShap и e-wallet, блокировку строк: проверены вручную на стенде эпика.
- Расход кодов: зависит от настройки стенда.

## Предусловия
- У организации включена правка одобренных реквизитов (`editable_destination`).
- Перед каждым Approve тест сверяет дату запуска: батчи запланированы через 30 дней, выплат нет. В конце расписание снимается, батчи и реквизиты удаляются, получатели уходят в архив.

## Запуск
Среда test, переменные — из `session-run/.env.dev`. OTP входа можно просить раз в 6 минут.
```
cd session-run
RUN_SO3772=true ALLOW_MUTATING_BATCH_TESTS=true PLATFORM_ENV=dev npx playwright test --config wait-for-merge/SO-3772/playwright.config.js
```
`SO3772_EVIDENCE_DIR=<папка>` сохраняет ответы в `approve_gate_facts.json`.

## Запуск 23.12.2026 (dev)
Failed, как и ожидалось: на dev нет кода эпика, правка одобренного реквизита отклонена («Only pending or rejected destinations can be edited»). До Approve тест не дошёл, данные убраны.
На стенде эпика сам тест не запускался: нужен отдельный вход, QA разрешил только браузер.
