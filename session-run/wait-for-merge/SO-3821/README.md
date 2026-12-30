# WAIT FOR MERGE: SO-3821

Реквизит получателя как редактируемый шаблон: `beneficiary/update-destination`, `edit-or-create-destination`,
`destination-change-status`, `destination/approve|reject-pending-bulk-by-beneficiary`.

**Почему ждёт:** код (`75f7bda5a`) только в ветке эпика SO-2705 (PR 2943), в master и на test его нет.

**Что проверяет**
* Правка pending, approved и rejected; удалённый не правится. `approved_at` сохраняется, получатель — `pending_changes`.
* Способ выплаты у одобренного и одобрявшегося не меняется, у ни разу не одобренного меняется.
* Дубли счёта при правке: другой получатель, тот же получатель.
* Решение со старой версией: одиночное и массовое, без версии, пустой и повторяющийся список, атомарность.
* Архивирование после правки одобренного запрещено.
* Submitted-батч: правка не меняет снимок строки. Одноразовый реквизит правится только через строку, для e-wallet сумма кратна R10.

**Не покрывает:** одобренный батч (стоп по отклонённому реквизиту, удаление из-под строки), гонки, роли, Continue.

**Предусловия:** у организации включён `editable_destination`. Корневой `.env.<env>`: `PLATFORM_API_BASE_URL`,
`PLATFORM_USER_EMAIL`, `PLATFORM_USER_PASSWORD`, `SOLMATE_ORGANISATION_UUID`. Роль admin (maker + checker).
Батчи не одобряются, денег нет. Свои данные `qa-SO-3821-…` в конце удаляются или уходят в архив.

**Запуск** из `session-run`:

    RUN_SO3821=true ALLOW_MUTATING_BATCH_TESTS=true PLATFORM_ENV=dev npx playwright test -c wait-for-merge/SO-3821/playwright.config.js

**Результат:** вживую не проходил. На test кода нет, на стенд эпика отдельный вход скриптом запрещён.
