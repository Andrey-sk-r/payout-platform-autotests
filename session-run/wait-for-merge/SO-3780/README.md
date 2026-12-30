# WAIT FOR MERGE: SO-3780

Коды в окне Approve при отказе сервера.

**Почему ждёт:** правка (PR 3558) только в ветке эпика SO-2705, в master и на test её нет.

**Что проверяет**
* TC2: ошибка строки — оба кода остаются в полях, таймер идёт, новый код не просят, повтор уходит без ввода.
* TC3: `not_enough_money` — то же.
* TC4: `otp_invalid` — Resend активен сразу; ответ `wait_timeout` на Resend возвращает таймер.

Ответы `batch/approve` и `batch/otp/request` всегда подставляются в браузере: батч не одобряется, коды не уходят.
Порядок проверок на бэкенде (`otp_consumed=false`) покрывает `wait-for-merge/SO-4713`.

**Предусловия:** `PLATFORM_ENV=dev`, корневой `.env.dev`: `PLATFORM_BASE_URL`, `PLATFORM_API_BASE_URL`,
`PLATFORM_USER_EMAIL`, `PLATFORM_USER_PASSWORD`. Тест создаёт батч на R10 с датой через 30 дней и удаляет его.
Код входа можно просить раз в 6 минут, поэтому между запусками нужна пауза.

**Запуск** из `session-run`:

    RUN_SO3780=true ALLOW_MUTATING_BATCH_TESTS=true PLATFORM_ENV=dev npx playwright test -c wait-for-merge/SO-3780/playwright.config.js

**Результат:** Запуск 24.12 на test, где правки ещё нет: все три сценария упали, как и должны. В TC2 и TC3 коды стираются, в TC4 Resend остаётся выключенным. Успешного прохождения ещё не было: на test нет правки, а на стенде эпика тест не запускали. После мержа запустить ещё раз.
