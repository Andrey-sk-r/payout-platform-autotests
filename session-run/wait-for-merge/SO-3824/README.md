# WAIT FOR MERGE: SO-3824

Контракт `beneficiary/approve` и `beneficiary/reject` и устаревшая `beneficiary/destination-change-status`.

**Почему ждёт:** код (`ae93e5815`) только в ветке эпика SO-2705 (PR 2943), в master и на test его нет.

**Что проверяет**
* Обязательные поля, версии, неизвестный uuid, метод GET: код, `sub_code` и поле ошибки. Отказ ничего не меняет.
* Решение без OTP, форма ответа, отказ на повтор.
* Одновременные Approve и Reject: проходит ровно один.
* Старая ручка работает, проверяет версию и даёт тот же итог, что пакетная.

**Не проверяет:** пометку deprecated в ответах старой ручки. Её пока нет, формат не определён (баг 1 отчёта SO-3824).
Логика пакета — в `../SO-3823`.

**Предусловия:** корневой `.env.<env>`: `PLATFORM_API_BASE_URL`, `PLATFORM_USER_EMAIL`, `PLATFORM_USER_PASSWORD`,
`SOLMATE_ORGANISATION_UUID`. Роль admin или maker + checker. Батчей и денег нет. Свои получатели `qa-SO-3824-…` в конце архивируются.

**Запуск** из `session-run`:

    RUN_SO3824=true ALLOW_MUTATING_BATCH_TESTS=true PLATFORM_ENV=dev npx playwright test -c wait-for-merge/SO-3824/playwright.config.js

**Результат:** вживую не запускался. На test кода нет, на стенд эпика отдельный вход скриптом запрещён.
