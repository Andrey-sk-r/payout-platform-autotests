# WAIT FOR MERGE: SO-3814

Выплата eWallet и PayShap по снимку строки. Код есть только в ветке эпика SO-2705 (PR 2943).

**Что проверяет**
* Approve → правка телефона, PayShap ID и имени → запуск: операция ушла на реквизит из снимка. Реквизит, сумма и имя PayShap читаются в Org API.
* Ключ операции = UUID строки + отпечаток снимка: операция находится по ключу, который посчитал тест.
* Реквизит отклонён после Approve: строка `failed`, операции нет, на обоих рельсах.

**Не покрывает**
* Имя в операции eWallet: Org API его не отдаёт, смотреть в Hermes.
* Строка без снимка и сбой привязки операции: через API такое состояние не создать.
* EFT и RTC: это SO-3768.

**Предусловия:** `editable_destination` включён у SOLmate, провайдеры на среде — моки. Переменные `PLATFORM_*`, `ORG_API_*` и
`SOLMATE_ORGANISATION_UUID` — в `session-run/.env.<env>`. Списывается R20 + комиссии, длится около 20 минут.

**Запуск** из `session-run`:

    RUN_SO3814=true ALLOW_MUTATING_BATCH_TESTS=true PLATFORM_ENV=dev npx playwright test -c wait-for-merge/SO-3814/playwright.config.js

**Результат:** вживую не проходил. На test кода нет, на стенд эпика отдельный вход скриптом запрещён.
