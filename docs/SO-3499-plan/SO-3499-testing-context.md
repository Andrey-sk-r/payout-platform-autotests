# SO-3499 — единый контекст для тестирования стори

Актуально на 2026-10-12. Этот файл — стартовая точка для **отдельного чата по каждому дочернему тикету** SO-3499. Он не заменяет Jira: при расхождении приоритет имеют описание и acceptance criteria конкретного тикета, затем стори и согласованное решение продукта.

## Рабочая модель: один тикет — один чат

Эта стори намеренно ведётся не в одном длинном диалоге. **Один дочерний тикет = один отдельный чат.** Это снижает расход контекста и не смешивает доказательства, фикстуры и итог одного контракта с другим.

Общий источник правды между чатами — этот файл, подробный план конкретного тикета и отчёт его запуска. Новый чат не обязан читать 18 описаний или весь предыдущий диалог: ему передаются только общие инварианты, его тикет и релевантный handoff.

## Как работать с отдельными чатами

1. Один чат = один дочерний тикет. В первый запрос передать ссылку на этот файл, Jira-тикет и попросить сначала кратко пересказать требования, бизнес-логику и план проверок.
2. До явной команды «тестируй» чат не создаёт данные, не запускает тесты и не меняет Jira/TMS.
3. Для выполнения использовать только актуальный тикет и нужные разделы этого файла; не считать результаты другого тикета доказательством Passed.
4. В конце каждого тикета сохранить отчёт `runs/<тикет>-<env>-<date>.md`, обновить его статус ниже и подготовить Jira-комментарий. Не отправлять комментарий без отдельного подтверждения.
5. Затем открыть новый чат для следующего тикета и передать ему этот файл плюс последний отчёт. Так контекст остаётся небольшим, а доказательства — непрерывными.

### Шаблон стартового запроса в новый чат

```text
Тестируем только SO-XXXX как часть SO-3499 на DEV/STG.
Сначала прочитай:
- docs/SO-3499-plan/SO-3499-testing-context.md
- docs/SO-3499-plan/tickets/SO-XXXX.md
- docs/SO-3499-plan/sources/SO-XXXX.md

Не начинай живые проверки, пока я явно не скажу «тестируй». Сначала дай:
1) требования из тикета;
2) бизнес-логику;
3) точный набор API/UI/операторских проверок;
4) требуемые фикстуры и возможные блокеры.
После запуска веди case-by-case отчёт и не называй тикет Passed при BLOCKED обязательном сценарии.
```

### Шаблон передачи результата следующему чату

```text
SO-XXXX: <PASS / FAIL / BLOCKED / INCONCLUSIVE> на <DEV/STG>.
Проверено: <case IDs и краткий итог>.
Фикстуры: <только non-secret адреса, роли, org и финальное состояние>.
Evidence: <пути к отчёту, скринам, trace; без токенов/паролей>.
Дефекты/блокеры: <ссылка и точная причина>.
Не проверено: <case IDs, причина и путь разблокировки>.
Jira-комментарий: <draft / posted / не нужен>.
```

## Границы стори

SO-3499 переводит платформу на модель **одна глобальная identity + несколько organisation memberships**.

| Сущность | Что ей принадлежит |
| --- | --- |
| Identity | email, пароль, OTP/верификация email, имя, фамилия, телефон |
| Membership (`User ↔ Organisation`) | организация, роли, статус, приглашение, принятие приглашения, доступ |
| Session/JWT | всегда имеет текущую организацию; токен A не даёт читать или изменять бизнес-данные B |

Обязательные сквозные правила:

- Один человек может иметь разные роли и статусы в A, B и C без второго аккаунта.
- Switch меняет текущий контекст и права; личные данные остаются общими.
- Invite существующей identity не меняет пароль и не перезаписывает её PII.
- До acceptance новой membership PII не раскрывается и не редактируется из приглашённой организации; роли и статус — отдельный маршрут данных.
- При отсутствии active organisation, но при наличии живого invite, пользователь получает путь принять приглашение, а не «мёртвую» сессию.
- Для каждой негативной записи обязателен positive recovery: доказать отсутствие частичной записи, исправить условие и выполнить допустимый запрос.

## Среда и доступные организации

Основная среда текущего ручного тестирования — **DEV**. Stage использовать только когда это явно требуется конкретным тикетом или целью запуска.

| Обозначение | Организация | Назначение |
| --- | --- | --- |
| A | `lightweight` | базовая organisation для existing identity и Admin-подготовки |
| B | `2nd test organisation` | вторая membership, switch и org-isolation |
| C | `3rd test organisation` | третья membership, selector и negative scope |

Перед любой мутацией сверить в UI/API точное имя, UUID и окружение: имя организации не заменяет UUID. Общую конфигурацию организаций самостоятельно не изменять.

Доступные каналы доказательств: Payout UI/API, Hermes UI/API, браузерный OpenSearch/Grafana и Jira. OpenSearch/Grafana дают наблюдаемое событие отправки/маршрутизации, но не являются доказательством доставки письма в inbox, если эта стадия не видна в логах.

## Почта и безопасное хранение

- Выделенный QA-inbox: `legendapivas@gmail.com`; его использовать только для тестовых приглашений и login/OTP-проверок.
- Пароли, OTP, cookies, bearer tokens, HMAC и invite links **не записывать** в этот файл, Jira, Git, скриншоты или опубликованные отчёты.
- Новые адреса создавать по шаблону `MultiOrg.<Persona>.<runId>@example.test` или на согласованном QA-домене. Каждый адрес начинается с заглавной буквы; для необратимого перехода добавлять suffix case ID.
- При чтении писем/логов фильтровать точного recipient и временное окно текущего прогона; не брать «последнее письмо в индексе».

## Набор фиксированных персон

Создавать независимые семьи фикстур; не прогонять все сценарии на одном изменяемом пользователе.

| Persona | Состояние | Для чего |
| --- | --- | --- |
| Alice | A active admin+maker; B active checker; C active maker | switch, RBAC, last selected org |
| Scope | A и B active maker+checker; C отсутствует | строгая изоляция объектов и positive control |
| Boris | A active maker; B pending, existing identity | accept invite без смены пароля |
| Clara | новая identity; C pending, без пароля | bootstrap invite → пароль → login |
| Dmitry | A disabled; B/C pending | no-active organisation и recovery |
| Elena | A active; B accepted → disabled → pending → resend | SO-3856 reinvite |
| Frank | A active; B pending; узнаваемые PII | PII edit gate и маскировка |
| Grace | все membership disabled, живого invite нет | корректный отказ login |
| Mail pool | отдельные maker/checker/admin, в том числе disabled и unverified | routing уведомлений |
| Legacy | пользователь, существовавший до миграции | backfill/migration; новый пользователь его не заменяет |

Для batch/invoice сценариев подготовить по каждой organisation отдельные beneficiary, invoice и batch с узнаваемыми суффиксами `SO3499-<run>-A/B/C`. Состояния draft, pending approval, scheduled и resumable создавать раздельно.

## Каталог тикетов и стартовый статус

Полный каталог: [README](README.md), [матрица 193 сценариев](05-case-matrix.md), [машиночитаемый каталог](case-catalog.json). Связанный SO-3562 имеет ещё 3 отложенных сценария и не входит в 18 обязательных child tickets.

| Блок | Тикеты | Что проверяется | Статус на 2026-10-12 |
| --- | --- | --- | --- |
| Schema/migration | SO-3500, SO-3561 | split identity/membership, legacy/backfill, rolling deployment | Не начато; нужна операторская evidence |
| Auth/switch | SO-3501, SO-3502 | login, refresh, JWT, `/me`, switch organisation | SO-3501: Stage partial — login recovery, persisted selection of B and refresh rotation confirmed; JWT, `/me`, disable and remaining negative branches are still open. [Отчёт](runs/SO-3501-stage-20261012.md). SO-3502 не начат |
| Invitation/security | SO-3503, SO-3600, SO-3601, SO-3856 | invite, acceptance, PII gate, no-active state, reinvite | Не начато |
| Payout/notification | SO-3515, SO-3560 | routing уведомлений, batch/approval isolation | Не начато |
| Payout WebApp | SO-3507, SO-3726, SO-3727 | switcher, invite/no-active UI, Team identity gate | Не начато |
| Hermes | SO-3505, SO-3506, SO-3508, SO-3893 | list/grid, membership endpoint migration, link to organisation | SO-3506 и SO-3508 — Jira `TEST PASSED`; SO-3505 и SO-3893 не начаты |
| Regression coverage | SO-3504 | traceability, независимость, journey, CI/test evidence | Не начато |
| Связанный hold | SO-3562 | будущий drop legacy columns | Отдельно, не начинать без снятия hold |

## Подтверждённые результаты

В Jira на 2026-10-12 `TEST PASSED`: **SO-3506** и **SO-3508**. Для SO-3508 в пакете есть полное локальное доказательство; для SO-3506 перед использованием статуса как входа в зависимый тест открыть Jira и проверить приложенное evidence/комментарий.

SO-3508 проверен на DEV 2026-10-10/11 и может считаться **Passed по своим явным требованиям**. Полный case-by-case отчёт: [SO-3508 DEV execution](runs/SO-3508-dev-20261010.md).

Подтверждено: создание новой identity; link существующей identity без дублирования; unique user/org для active/pending/disabled; маршрутизация global PII против membership roles/status; global email verification; error contracts и отсутствие orphan identity; service-auth boundary; PII gate pending membership; password edit и recovery. Audit logging не был требованием SO-3508 и не является условием его Passed.

Ранее в Hermes UI был обнаружен SO-4492: phone уходил числом вместо строки при link existing user. Пользователь сообщил, что дефект исправлен; перед опорой на этот путь в новом тикете выполнить короткий smoke link и зафиксировать фактический результат.

## Все дочерние тикеты: реестр для передачи в отдельный чат

Сверено с Jira 2026-10-12: в SO-3499 ровно **18** дочерних тикетов. Ниже — компактный контекст каждого. Полные требования, кейсы и сохранённый снимок Jira находятся рядом; новый чат читает только строку своего тикета и две указанные ссылки.

| Тикет | Jira-статус | Контракт для проверки | Материалы нового чата |
| --- | --- | --- | --- |
| [SO-3500](https://netwell.atlassian.net/browse/SO-3500) | Ready For Test | Схема identity/membership, backfill, уникальность и сохранность legacy-аудита | [план](tickets/SO-3500.md) · [Jira snapshot](sources/SO-3500.md) |
| [SO-3501](https://netwell.atlassian.net/browse/SO-3501) | Ready For Test | OTP login, active membership, refresh, JWT и identity-аудит | [план](tickets/SO-3501.md) · [Jira snapshot](sources/SO-3501.md) |
| [SO-3502](https://netwell.atlassian.net/browse/SO-3502) | Ready For Test | `/me`, список organisations/invitations и переключение текущей org | [план](tickets/SO-3502.md) · [Jira snapshot](sources/SO-3502.md) |
| [SO-3503](https://netwell.atlassian.net/browse/SO-3503) | Ready For Test | Приглашения новой/существующей identity, ownership и recovery | [план](tickets/SO-3503.md) · [Jira snapshot](sources/SO-3503.md) |
| [SO-3504](https://netwell.atlassian.net/browse/SO-3504) | Ready For Test | Регрессионное покрытие multi-membership и traceability | [план](tickets/SO-3504.md) · [Jira snapshot](sources/SO-3504.md) |
| [SO-3505](https://netwell.atlassian.net/browse/SO-3505) | Ready For Test | Hermes user list после schema split | [план](tickets/SO-3505.md) · [Jira snapshot](sources/SO-3505.md) |
| [SO-3506](https://netwell.atlassian.net/browse/SO-3506) | TEST PASSED | Read-only Hermes grid membership | [план](tickets/SO-3506.md) · [Jira snapshot](sources/SO-3506.md) |
| [SO-3507](https://netwell.atlassian.net/browse/SO-3507) | Ready For Test | WebApp organisation switcher, сессии и recovery | [план](tickets/SO-3507.md) · [Jira snapshot](sources/SO-3507.md) |
| [SO-3508](https://netwell.atlassian.net/browse/SO-3508) | TEST PASSED | Hermes-service create/update/verification в модели membership | [план](tickets/SO-3508.md) · [Jira snapshot](sources/SO-3508.md) · [DEV report](runs/SO-3508-dev-20261010.md) |
| [SO-3515](https://netwell.atlassian.net/browse/SO-3515) | Ready For Test | Получатели уведомлений по membership и организации события | [план](tickets/SO-3515.md) · [Jira snapshot](sources/SO-3515.md) |
| [SO-3560](https://netwell.atlassian.net/browse/SO-3560) | Ready For Test | Изоляция batch/approval по session organisation | [план](tickets/SO-3560.md) · [Jira snapshot](sources/SO-3560.md) |
| [SO-3561](https://netwell.atlassian.net/browse/SO-3561) | Ready For Test | Catch-up backfill в окне rolling deploy; нужна operator evidence | [план](tickets/SO-3561.md) · [Jira snapshot](sources/SO-3561.md) |
| [SO-3600](https://netwell.atlassian.net/browse/SO-3600) | Ready For Test | PII edit gate до acceptance invitation | [план](tickets/SO-3600.md) · [Jira snapshot](sources/SO-3600.md) |
| [SO-3601](https://netwell.atlassian.net/browse/SO-3601) | Ready For Test | No-active-org login/recovery при живом invitation | [план](tickets/SO-3601.md) · [Jira snapshot](sources/SO-3601.md) |
| [SO-3726](https://netwell.atlassian.net/browse/SO-3726) | Ready For Test | In-app acceptance и UI состояния без active org | [план](tickets/SO-3726.md) · [Jira snapshot](sources/SO-3726.md) |
| [SO-3727](https://netwell.atlassian.net/browse/SO-3727) | Ready For Test | Team UI и identity edit gate | [план](tickets/SO-3727.md) · [Jira snapshot](sources/SO-3727.md) |
| [SO-3856](https://netwell.atlassian.net/browse/SO-3856) | Ready For Test | Reinvite: accepted → disabled → pending → resend | [план](tickets/SO-3856.md) · [Jira snapshot](sources/SO-3856.md) |
| [SO-3893](https://netwell.atlassian.net/browse/SO-3893) | Ready For Test | Link existing user to another org из Hermes edit screen | [план](tickets/SO-3893.md) · [Jira snapshot](sources/SO-3893.md) |

Связанный [SO-3562](https://netwell.atlassian.net/browse/SO-3562) — не дочерний тикет, а отдельная связанная задача в `On hold`: drop legacy columns. Не начинать без явного снятия hold и release-решения.

## Порядок и зависимости

Рекомендуемый порядок: preflight → SO-3500/3508 → SO-3501/3502 → SO-3503/3600/3601/3856 → SO-3560 → SO-3515 → SO-3505/3506/3893/3507/3726/3727 → SO-3504 → migration evidence для SO-3561.

Необходимые зависимости и честный статус:

| Зависимость | Для чего | Если отсутствует |
| --- | --- | --- |
| Точные DEV/STG origins, версии и роли | отделить дефект от старого деплоя/недостатка прав | BLOCKED конкретных cases |
| Hermes admin и ограниченный actor | CRUD и negative permissions | BLOCKED только затронутых cases |
| Mail/OTP с доступом к нужному окну | invite, bootstrap, mail routing | BLOCKED mail-dependent cases, не весь тикет |
| OpenSearch data view и типы mail events | routing и evidence уведомлений | INCONCLUSIVE/BLOCKED notification cases |
| Valid rails, destinations, funds и approval policy | жизненный цикл batch | BLOCKED money-state cases |
| Legacy baseline/read-only migration evidence | SO-3500 | BLOCKED migration cases |
| Rollout evidence/решение команды | SO-3561 | BLOCKED, работающий UI не заменяет доказательство |

## Правила результата и evidence

Допустимые результаты: `PASS`, `FAIL`, `BLOCKED`, `INCONCLUSIVE`, `NOT_RUN`.

- Не использовать `SKIP` вместо отсутствующей зависимости: в итоговом отчёте это `BLOCKED` с точной причиной и способом разблокировки.
- `PASS` только когда выполнены все обязательные проверки тикета и собраны evidence.
- `INCONCLUSIVE` — попытка была, но доказательство неполное (например, неполный поиск логов).
- После 429 остановить затронутый запуск и сохранить частичный отчёт; не делать массовые retry.
- API evidence: redacted request/response, HTTP status, error code/subcode, before/after read-back.
- UI evidence: screenshot на ключевом checkpoint/failure и trace/network при воспроизведении.
- Для org-scope negative write: владелец B фиксирует before → session A делает запрос к B → точный отказ → владелец B фиксирует after → session B выполняет допустимый positive control.

## Ссылки на детальные материалы

- [Анализ и конфликты требований](01-analysis.md)
- [Фикстуры и исполнение](02-fixtures-and-execution.md)
- [HTTP-контракты](03-http-contracts.md)
- [Инструкция по реализации тестов](04-implementation-guide.md)
- [Readiness и открытые решения](06-readiness-and-decisions.md)
- [Планы по каждому тикету](tickets/)
- [Сохранённые Jira sources](sources/)

## Финальный критерий для стори

SO-3499 нельзя назвать полностью Passed, пока не отражены все 193 базовых сценария, не закрыты обязательные child-ticket критерии и не оформлены обязательные `BLOCKED`/`FAIL` с причинами. Security FAIL, не доказанная обязательная миграция или молча пропущенная зависимость не могут быть заменены общим зелёным smoke-тестом.
