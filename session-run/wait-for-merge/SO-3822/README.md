# WAIT FOR MERGE: SO-3822

Блокировка строки `batch/line/block` и `batch/line/unblock`, аудит правки одобренного реквизита.

**Почему ждёт:** код (`ae93e5815`) только в ветке эпика SO-2705 (PR 2943), в master и на test его нет.

**Что проверяет**
* 001: отказ в submitted, returned_for_edit, cancelled и удалённом батче, проверка полей, батч после отказов не меняется.
* 002: история реквизита хранит прежние и новые данные, история получателя — прежнее и новое имя.
* 003 (`ALLOW_SCHEDULED_APPROVE=true`): одобренный батч с датой через 30 дней. Блокировка, повтор, снятие, соседняя строка,
  итоги, история, отказ снять блокировку при отклонённом реквизите, переход в `marked_for_edit` после отмены запуска.

**Не покрывает:** processing, insufficient_balance, письмо, роли, пустой old-value.

**Предусловия:** корневой `.env.<env>`: `PLATFORM_API_BASE_URL`, `PLATFORM_USER_EMAIL`, `PLATFORM_USER_PASSWORD`,
`SOLMATE_ORGANISATION_UUID`. Для 003 ещё `PLATFORM_PHONE_OTP`. Роль admin. Включён `editable_destination`. Выплат нет.

**Запуск** из `session-run`:

    RUN_SO3822=true ALLOW_MUTATING_BATCH_TESTS=true PLATFORM_ENV=dev npx playwright test -c wait-for-merge/SO-3822/playwright.config.js

**Результат:** вживую не проходил. На test кода нет, на стенд эпика отдельный вход скриптом запрещён.
Получатели с удалённым или отменённым батчем не архивируются (SO-5523), тест этого не требует.
