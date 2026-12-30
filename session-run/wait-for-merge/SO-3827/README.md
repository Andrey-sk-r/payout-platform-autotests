# WAIT FOR MERGE: SO-3827

Дата запуска батча: `batch/update` с тремя состояниями `scheduled_at_sast`, возврат из submitted, формат даты.

**Почему ждёт:** код (`84d70d42e`) только в ветке эпика SO-2705 (PR 2943), в master и на test его нет.

**Что проверяет**
* В draft, submitted и returned_for_edit: поле не передано — дата остаётся, значение — меняется, `null` или `""` — снимается. Каждый случай с переименованием и без.
* Возврат из submitted и повторный Submit сохраняют дату, `previous_scheduled_at_sast` пуст.
* Неверный формат и отказ по имени не меняют дату.

**Не покрывает:** возврат из approved, отказ Approve по прошедшему времени, письмо дайджеста.

**Предусловия:** корневой `.env.<env>`: `PLATFORM_API_BASE_URL`, `PLATFORM_USER_EMAIL`, `PLATFORM_USER_PASSWORD`,
`SOLMATE_ORGANISATION_UUID`. Батч не одобряется, денег нет. Свои данные `qa-SO-3827-…` в конце удаляются.

**Запуск** из `session-run`:

    RUN_SO3827=true ALLOW_MUTATING_BATCH_TESTS=true PLATFORM_ENV=dev npx playwright test -c wait-for-merge/SO-3827/playwright.config.js

**Результат:** вживую не проходил. На test кода нет, на стенд эпика отдельный вход скриптом запрещён.
