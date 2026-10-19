# Подготовка Stage, данные и правила исполнения

## Входные данные до первого живого запуска

Три организации уже подготовлены пользователем: A — `lightweight`, B — `2nd test organisation`, C — `3rd test organisation`. Заполнить их UUID, payout API origin, payout UI origin и Hermes origin в локальном manifest. Названия не подменяют UUID. Зафиксировать версии трёх приложений, UTC-время, доступные rails, approval policy/OTP/SLA/timezone и уведомления, read-only снимок конфигурации. Проверить, что все три организации тестовые и их средства/получатели предназначены для тестов. Общую конфигурацию самовольно не менять.

Нужны: независимые AdminA/AdminB/AdminC для подготовки; Hermes оператор с нужными permissions; отдельный Hermes без прав для отрицательных UI проверок; валидные maker/checker для батчей; разрешённый тестовый email-domain. Не отправлять письма на случайные реальные чужие домены. Если домен технический и не принимает почту, доказательство ограничено формированием/передачей письма.

OpenSearch будет предоставлен во время тестирования. Узнать index/data view, Stage filter, timezone полей, mail service/event types, возможный lag и read-only способ доступа. Browser-only доступ позволяет ручную проверку и сохранение evidence, но не unattended CI. Для автоматизации нужен отдельно настроенный API-доступ. Наличие секретов проверить по именам/наличию, не выводить значения.

## Независимые семейства фикстур

Адреса — шаблоны, не уже созданные пользователи: `MultiOrg.<Persona>.<runId>@<QA_DOMAIN>`. Все начинаются с заглавной буквы. runId один на прогон; suffix caseId при необратимом переходе. Не использовать один mutable пользователь во всех тестах. Роли ниже — точные enum, без Viewer.

| Persona | A | B | C | Пароль / назначение |
| --- | --- | --- | --- | --- |
| Alice | active admin+maker | active checker | active maker | Есть, все accepted; switch/RBAC/last_selected |
| Scope | active maker+checker | active maker+checker | нет | Есть; одинаковые права A/B для проверки org isolation |
| Boris | active maker | pending live, accepted=false | нет | Есть; accept существующего identity |
| Clara | нет | нет | pending live, accepted=false | Нет; bootstrap-фикстура создаётся через org-user/invite |
| Dmitry | disabled | pending live | pending live | Есть; no-active, выбор другого invite |
| Elena | active maker | accepted active → disabled → pending → resend | нет | Есть; SO-3856 |
| Frank | active maker | pending live, accepted=false | нет | Есть, узнаваемые PII; gate/маскировка; отдельный от Boris |
| Grace | disabled | disabled | нет | Есть, нет live pending; отказ login |
| HermesPending | нет | pending tokenless | нет | Есть; создан Hermes, first login activation |
| DualBootstrap | pending live (раньше) | pending live (позже) | нет | Нет; earliest invitation gate, отдельные клоны для expire/disable |
| Untouched | active admin/maker в одной org | нет | нет | Одноорганизационный регресс |
| EmailEdit | active accepted | active accepted | pending false | Есть; отдельная identity для глобального email edit |
| MailMaker | active maker | active maker | нет | Verified; автор событий |
| MailChecker1 | active checker | disabled checker | нет | Verified; различие статуса по org |
| MailChecker2 | active checker | active maker | active checker | Verified; различие роли по org |
| MailUnverified | active checker | active checker | нет | email_verified=false; не логинить после выставления false |
| MailAdmin | active admin+checker | active admin | нет | Verified; overlap/dedup |
| Outsider | нет | нет | active maker | Чужой invite_token, чужие UUID, отрицательные права |

Админы подготовки не совпадают с пользователями, которым отключается доступ. Для проверки отсутствующего membership использовать Scope→C и Outsider→A/B. Legacy — отдельный существовавший до миграции пользователь с достоверным baseline; вновь созданный не доказывает backfill.

## Рецепты подготовки через наблюдаемые интерфейсы

- **F1 Active accepted:** Hermes create с непустым тестовым паролем и целевыми ролями/status; самостоятельный OTP login именно в нужную org либо switch в active membership; после проверить invitation_accepted через org-user/get-by-uuid. Вход не делать, когда проверяется active+false.
- **F2 Existing invited:** F1 в A; AdminB вызывает org-user/invite тем же email и намеренно отличными тестовыми first_name/phone; сохранить user_uuid и проверить, что он совпадает с A; B pending, accepted=false. При необходимости повторить в C.
- **F3 New invited/no password:** совершенно новый email; только org-user/invite, не Hermes create (тот задаёт пароль). Ссылку взять из mail event; проверить branch /activate и принадлежность recipient/org.
- **F4 Tokenless pending:** Hermes create/link c pending для identity с паролем, без resend; сначала прочитать membership, затем логин отдельным шагом теста. Если есть active A, login выберет A — для forced pending-family active отсутствует.
- **F5 Disabled:** отдельный AdminX вызывает org-user/disable `{user_uuid, reason}`; прочитать row. Enable `{user_uuid}` даёт pending, не гарантирует active; дальнейшее действие зависит от token/accepted.
- **F6 Reinvite:** accepted B → disable B → Hermes update status=pending с сохранением всех остальных полей → AdminB resend-invite; не делать промежуточный login тестовым пользователем. После каждого шага сохранить row, UUID, accepted flag.
- **F7 Expired:** заранее подготовленная просроченная invitation с подтверждённым сроком UTC либо дождаться реального срока. В локальном коде invite=7 дней. Нельзя сделать просрочку сменой часов браузера, поддельным JWT, новым token или прямой правкой БД. Нет fixture — BLOCKED конкретного expired-кейса; тест реализуется с явной зависимостью.
- **F8 Earliest bootstrap recovery:** создать A-invite, затем B-invite для одного нового email; отказ B пока A live; disable A как публично достижимая remediation; B становится earliest claimable. Отдельно F7 для expiry A. Password fixture не переиспользовать после успеха.
- **F9 Mail pool:** назначить роли/status/verified на disposable identities. False email_verified выставить через Hermes после последнего login, затем этот пользователь не логинится: OTP login снова верифицирует email.

## Данные A/B/C для UI и денежных проверок

Создать отдельно в каждой org beneficiary с узнаваемым `SO3499-<run>-A/B/C`, approved destination на разрешённом тестовом rail; отдельные invoice и batch. Отличающиеся имена/суммы/UUID, валидные реквизиты, валюта и precision по текущему контракту. Один batch не подходит для всех действий: draft для update/line/submit; pending approval для approve/OTP/return; scheduled для scheduled-cancel; resumable для continue-execution. Перед каждой попыткой зафиксировать статус, line UUID/count, amounts, audit и связанные operation IDs. Локальный код содержит новые invoice amount gates: использовать валидные invoices или batch без invoice, чтобы они не маскировали org scope.

Для каждого write-negative: 1) владелец B читает before; 2) Scope-A отправляет валидное B-тело; 3) проверить точный отказ; 4) владелец B читает after и сравнивает существенные поля; 5) запрос тем же Scope-B и валидным состоянием должен пройти. Для необратимого действия сначала чужая попытка на исходном объекте, затем корректная; после успеха не повторять его слепо.

## Исполнение и зависимости

Порядок: preflight → инфраструктура identities/session/log-reader → SO-3508 и базовая схема → SO-3501/3502 → SO-3503/3600/3601/3856 → SO-3560 → SO-3515 → UI 3505/3506/3893/3507/3726/3727 → общий story journey → migration evidence. Каждый этап может строиться без выполнения следующего. Ожидание OpenSearch блокирует только кейсы, которым необходимы mail URL/OTP/recipient evidence; acceptance по organisation_uuid остаётся отдельным полноценным путём.

Запускать одним worker, retries=0 для stateful suite, управляемая пауза/backoff по реальному Retry-After. Не перенаправлять scope автоматически после 401/403. После 429 — инфраструктурный статус; не считать его ожидаемым RBAC-отказом. OTP у одного email не запрашивать параллельно: новый запрос может инвалидировать предыдущий temp token. Гонки — отдельные двухзапросные кейсы на своих fixtures, не массовая нагрузка.

Timeout UI/action задавать ограниченно; readiness ждать polling конкретного состояния. Mail timeout согласовать по observed lag, стартовое значение 120s, interval 3s, отрицательное окно полноты после подтверждения event processing. Таймеры SLA/digest брать из read-only config, не из произвольных 90s. Долгое ожидание имеет статус WAITING/BLOCKED до доказательства.

## Отчёт и доказательства

Каждый case: ID, Jira, environment/build, UTC start/end/duration, fixture IDs, способ API/UI/log/manual, expected, actual, result, defect/blocker, evidence paths. Результаты: NOT_RUN, PASS, FAIL, BLOCKED, INCONCLUSIVE. SKIP не маскирует отсутствие fixture: в human report такой case BLOCKED. Не удалять строки из inventory из-за недоступности.

UI: screenshot на ключевой checkpoint и failure, trace с network для воспроизведения; логин/письма/токены требуют редактирования перед публикацией. API: redacted request/response, HTTP status, error.code/sub_code, before/after. Логи: event/message/trace IDs, recipient/org/template/time и стадия queued/provider-accepted/delivered — именно наблюдаемая. Отсутствие письма не доказано, если поиск не покрывает окно, lag, пагинацию или log access не работает. Password, Authorization, invite/reset/OTP tokens и cookies в публикуемый отчёт не включать.

Все fixtures сохранять в manifest с конечным состоянием. Восстановить изменённые roles/verified/profile только у тестовых identities по baseline. Для spent/accepted/renamed identities повторный прогон создаёт новый case suffix. Не возвращать accepted в false через БД ради переиспользования.
