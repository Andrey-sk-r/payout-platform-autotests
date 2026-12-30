# WAIT FOR MERGE: SO-3769

Регресс для [SO-3769](https://netwell.atlassian.net/browse/SO-3769): строка батча показывает, разошлись ли замороженные
реквизиты (`payment_snapshot`) с каталогом (`catalog_diff`). Тест написан по контракту эпик-ветки
`feature-SO-2705-beneficiary-centric-flow` (`b335343a8`). Пока PR #2943 не влит, TC1 на test падает: поля `catalog_diff` нет.

## Что проверяется
- TC1 (чтение) — org-wide список строк: `catalog_diff` у каждой строки получателя, у карточных строк его нет, `null`
  и `bool` согласованы с `source` и статусом строки, `unchanged` только при полном совпадении.
- TC2 (чтение) — те же правила в деталях батча, по одному батчу на каждый статус организации.
- TC3 (мутирующий) — draft: `source = draft` без diff; новая submitted-строка: `unchanged`, approve не заблокирован.
- TC4 (мутирующий) — получатель переименован: `catalog_changed = true`, снапшот хранит старое имя.
- TC5 (мутирующий) — реквизит удалён: `catalog_data_status = deleted`, данные те же. Если строка перешла на
  замороженную копию, approve не заблокирован, иначе заблокирован.
- TC6 (мутирующий) — реквизит изменён: было/стало, `pending` блокирует approve, после одобрения правки остаётся
  `catalog_changed = true`. Без «editable destinations» у организации пропускается.

Открытый вопрос: по коду ветки после одобренной правки или переименования approve без force отказывает («Payment data of
a line changed after submit»), а `approve_blocked` остаётся `false`. Тест это не закрепляет, пока нет ответа разработчика.

Не покрыто: число SQL-запросов (N+1), `missing`, `snapshot_unreadable`, `no_snapshot` (нужна правка БД),
`insufficient_balance`, рельсы кроме e-wallet.

Правила TC1–TC6 сверены вручную на стенде эпика 22.12 (через браузер). Сам автотест там не запускался.

## Среда и предусловия
test (`PLATFORM_ENV=dev`, `session-run/.env.dev`, org SOLmate, пользователь `PLATFORM_USER_EMAIL`), бэкенд с эпиком SO-2705.
OTP просится раз в ~6 минут, готовый токен можно передать в `PLATFORM_ACCESS_TOKEN`. Батчи не одобряются, деньги не
уходят. Тест в конце отменяет свои батчи, удаляет реквизиты и архивирует получателей `qa-SO-3769-…`.

## Запуск
```
cd session-run
RUN_SO3769=true PLATFORM_ENV=dev npx playwright test --config=wait-for-merge/SO-3769/playwright.config.js
```
Мутирующие TC3–TC6: добавить `ALLOW_MUTATING_BATCH_TESTS=true`.
