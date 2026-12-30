# WAIT FOR MERGE: SO-3823

Approve / reject пакета получателя: `beneficiary/approve` и `beneficiary/reject`.

**Почему ждёт:** код (`ae93e5815`) только в ветке эпика SO-2705 (PR 2943), в master и на test его нет.

**Что проверяет**
* Approve и Reject пакета целиком (имя + все pending-реквизиты), итоговый статус и флаги имени.
* Частичный состав: без одного pending-реквизита отказ, пакет не изменился.
* Правка во время согласования: имя, реквизит, новый реквизит.
* Повторное решение, правка после Reject, негативные тела запроса.
* Документ не меняет статус и версию пакета, виден в истории решения. Нужен рабочий S3.

**Предусловия:** у организации включён `editable_destination`. Корневой `.env.<env>`: `PLATFORM_API_BASE_URL`,
`PLATFORM_USER_EMAIL`, `PLATFORM_USER_PASSWORD`, `SOLMATE_ORGANISATION_UUID`. Роль admin (maker + checker).
Батчей и денег нет. Свои получатели `qa-SO-3823-…` в конце удаляются в архив.

**Запуск** из `session-run`:

    RUN_SO3823=true ALLOW_MUTATING_BATCH_TESTS=true PLATFORM_ENV=dev npx playwright test -c wait-for-merge/SO-3823/playwright.config.js

**Результат:** вживую не запускался. На test кода нет, на стенд эпика отдельный вход скриптом запрещён.
