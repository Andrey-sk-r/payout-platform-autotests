# Инструкция модели, которая будет строить тесты

## Задание и границы

Создать Stage-регрессию SO-3499 по каталогу этого пакета. Сначала прочитать README, 01-analysis, 02-fixtures-and-execution, этот документ, затем файл конкретного тикета и его Jira source. Не реализовывать всё одним большим последовательным test. Один наблюдаемый исход — отдельный Playwright test; несколько шагов внутри допустимы для проверки перехода и восстановления. Каталог содержит сценарии и матрицы: параметризованный scenario разворачивается в отдельные caseId.variant до запуска. Число запусков после развёртки будет больше числа базовых сценариев.

Текущая задача была только анализом: данные на Stage не создавались, тесты не запускались. Перед первым выполнением получить реальные organisation UUIDs/URLs/доступы и сверить deploy versions. Не считать placeholder действительным UUID. Все новые автотесты создавать в `G:\solnova_autotests` согласно qa-solnova. Этот пакет документации лежит в `C:\Users\Andrey\Documents\payout-platform-tests\docs\SO-3499-plan`.

## Что переиспользовать и что адаптировать

В `G:\solnova_autotests` сейчас ESM (`type: module`), Playwright JS, единственный основной project solnova-api-tests. По поиску в tests/src отдельного multi-org payout API suite не найдено. `src/api/solnova/payout-employee.api.js` — не готовый session client payout web portal. Не использовать org API auth-token вместо payout-platform JWT.

Старый `C:\Users\Andrey\Documents\payout-platform-tests\session-run` содержит CommonJS client `src/api/payout-api-client.js`, `tests/api/settings/team.api.spec.js`, auth refresh test и UI Team. Методы и валидные payload можно использовать как справочник, предварительно сверив новый контракт. Нельзя копировать без изменений:

- `tests/fixtures/payout-api-fixture.js` имеет один cachedTokenPair на процесс;
- `tests/fixtures/session-auth.js` делит sharedContext/sharedPage и общий файл tokens;
- client повторяет POST после socket/timeout/429 — опасно для двойной мутации;
- Team negative tests часто утверждают лишь `!response.ok()`; это недостаточно для security scope;
- старый flow редактирует PII непринятого invite — теперь ожидается gate;
- предустановленный OTP формата даты работает лишь при подтверждённой настройке GenerateTestSmsCode. В коде при false OTP случайный. Stage-письма сами по себе не доказывают true/false этой настройки. Беречь пользовательский алгоритм, но verify environment прежде применения.

## Предлагаемая структура реализации

В `G:\solnova_autotests` (файлы пока НЕ созданы):

```text
playwright.multi-org.config.js
src/api/payout-platform/session-client.js
src/api/payout-platform/team-client.js
src/api/payout-platform/batch-client.js
src/api/payout-platform/hermes-user-client.js
src/fixtures/multi-org/manifest.js
src/fixtures/multi-org/users.js
src/fixtures/multi-org/batches.js
src/fixtures/multi-org/log-reader.js
src/fixtures/multi-org/assertions.js
tests/payout_multi_org/api/auth-switch.spec.js
tests/payout_multi_org/api/invitation.spec.js
tests/payout_multi_org/api/identity-gate.spec.js
tests/payout_multi_org/api/no-active.spec.js
tests/payout_multi_org/api/reinvite.spec.js
tests/payout_multi_org/api/hermes-membership.spec.js
tests/payout_multi_org/api/batch-scope.spec.js
tests/payout_multi_org/api/notification-routing.spec.js
tests/payout_multi_org/ui/switcher.spec.js
tests/payout_multi_org/ui/invitation.spec.js
tests/payout_multi_org/ui/team.spec.js
tests/payout_multi_org/ui/hermes.spec.js
tests/payout_multi_org/ui/story-journey.spec.js
```

Отдельный config должен читать ровно эту suite, Stage API/UI/Hermes origins раздельно, workers=1, retries=0, fullyParallel=false. До реального запуска проверить `--list` и lint. Не запускать обычный `npm test` на все SOLnova тесты ради SO-3499. Go и PHP продуктовые tests не добавлять. UI на Chromium, дополнительные browsers только по отдельному требованию.

## Контракты helper-ов

| Helper | Что обязан делать |
| --- | --- |
| createSession(identity, org) | Отдельный client на identity+org+sessionId; login со своим temp token/OTP, проверка /me и реального org. Не менять чужие clients |
| rawRequest(token, method, path, body) | Без auto-refresh, auto-switch и mutation retry. Возвращает HTTP/body даже на отказе. Authorization format сверить с текущим frontend HTTP client |
| switchOrganisation(client,target) | Выдаёт отдельную пару; старую копию сохранять только для специальных tests. Проверяет claims и /me; identity та же |
| ensureMembership(persona,org,state) | Через Hermes/Team, после каждого шага readback. Если state не достижим без новой identity, создать новый suffix. Не исправлять setup внутри asserted action |
| readMembership(admin,user,org) | Точный user_uuid + target org; PII masked и accepted независимы от status. Hermes form full-body restore использует baseline, не masked org response |
| assertNoMutation(before,after) | Сравнивать business fields, count/totals/status/operation IDs/audit side effects; исключать только обоснованные volatile поля, не весь nested объект |
| assertApiError(response,contract) | Точный HTTP, body error.code/sub_code/field по handler и проверенному runtime; исключить 429/5xx/transport как допустимую auth validation |
| waitForMailEvent(criteria) | stage+recipient+org+event/entity+after checkpoint+pagination; bounded polling; отличает mail-render/queue/provider-accepted/delivery |
| evidence.attachRedacted | Все артефакты с caseId; strip credentials/tokens/OTP/cookies, оставить trace ID и бизнес UUID |
| fixture ledger | Сохраняет nonsecret IDs/статус всех созданных сущностей, steps завершения; recovery после аварии не повторяет денежную операцию вслепую |

## Точные базовые запросы

Префикс payout: `/v1/payout-platform`. POST JSON — плоский объект, без `body` wrapper.

```json
{"email":"MultiOrg.Example.<run>@<QA_DOMAIN>","password":"<secret>"}
```

`POST /auth/request-otp-email` → `result.temp_token`. Затем:

```json
{"email":"MultiOrg.Example.<run>@<QA_DOMAIN>","temp_token":"<secret>","otp_code":"<secret>"}
```

`POST /auth/login` → `result.access_token`, `result.refresh_token`, `result.expires_at`. `POST /auth/refresh-token` принимает `{refresh_token}`. Не выдумывать `/auth/refresh`.

`GET /settings/me` → `result.user`, `result.organisations[]`, `result.invitations[]`. `result.user.user_uuid` — identity; JWT claims называются `user_uuid`, **`org_uuid`**, `roles`. Поле тела switch называется **`organisation_uuid`**. Не смешивать эти два имени.

`POST /auth/switch-organisation {organisation_uuid}` → token pair. `POST /auth/accept-invitation` принимает ровно один ключ: `{invite_token}` или `{organisation_uuid}`, возвращает `result.organisation`, не токены. `POST /auth/set-password-by-invite-token {invite_token,password}` только для первого пароля.

`GET /org-user/get-list` → `result.list`; `GET /org-user/get-by-uuid?user_uuid=...` → `result.user`. Update `{user_uuid,roles, ...optionalIdentityFields}`. Invite `{email,first_name,last_name,phone,roles}`; role enum только admin/maker/checker с `payout_` prefix. Enable/resend `{user_uuid}`; disable `{user_uuid,reason}`.

Hermes prefix `/v1/hermes-service/organisation/organisation-user`. Create: `organisation_uuid,email,first_name,last_name,phone,roles,status,password,admin_email`; result `uuid,identity_existed`. Update uses **`uuid`**, не `user_uuid`, плюс organisation_uuid и полный контракт формы. Set-email-verified: `{uuid,organisation_uuid,email_verified,admin_email}`. Не допускать missing false из-за truthy filter.

Остальные точные поля и endpoints — 03-http-contracts. Он автоматически извлечён из RequestParams указанного checkout и не содержит live secrets. Required/validation правила дополнительно читать в ValidateRequestParams; наличие поля в struct не делает его обязательным.

## Алгоритм cross-org теста

1. Подготовить Scope с одинаково достаточными A/B ролями, и B batch в правильном состоянии. Прочитать B владельцем. Подготовить валидное полное тело.
2. Проверить A token через /me — active A. Зафиксировать digest token, не token в отчёте. Никакого auto-switch внутри запросов.
3. Отправить B payload с A token. Ошибка missing amount/OTP/invalid status не доказывает scope. Определить точный security отказ по handler: многие batch usecases возвращают `not_found` с `Batch not found` и отдельным cross-org log.
4. B-владельцем прочитать after; доказать нулевую мутацию. Для OTP отдельно отсутствие отправки в полном log window.
5. Выполнить B-positive на том же ещё валидном объекте. Если состояние меняется необратимо — сначала negative, потом positive; не наоборот.
6. Отдельно проверить C outsider: он доказывает отсутствие membership, но не заменяет главный multi-membership A→B case.

## OpenSearch: реализация после предоставления доступа

Не фиксировать пока имена index/fields: они не были предоставлены и не проверены. При первом доступе найти одно известное тестовое событие, составить mapping реальных полей `timestamp/environment/recipient/organisation/entity/event/trace/message/template/body/status`. Сохранить mapping без секретов. Поддержать keyword fields и UTC, пагинацию/search_after, ingest lag и дубликаты нескольких стадий одного message.

Для positive: checkpoint перед действием, event подтверждён, message относится именно к recipient+org+entity. Для negative: сначала подтверждена обработка события/очереди, потом выдержано обоснованное окно ingest; сравнить полный recipient set, а не только отсутствие одного hit. 403/timeout поиска означает BLOCKED observer, не «письмо не ушло».

Если content/URL замаскирован: by-organisation acceptance выполняется отдельно; mail-link/activation/OTP tests BLOCKED до разрешённого mail-catcher/provider/inbox источника. Не требовать включить незамаскированные bearer tokens в общие логи. Browser-only доступ пригоден для ручного этапа; не представлять ручное копирование URL как unattended test.

## Блокировки, которые нельзя обойти фиктивным тестом

- Expired invite требует серверной просрочки; client clock не подходит.
- Old/new deploy race требует доказательств rollout; текущий login недостаточен.
- Unique/FK/transaction isolation физической БД нельзя доказать одной UI строкой; нужны operator evidence или product CI на соответствующем commit.
- Scheduler/SLA не ускорять прямым DB timestamp edit; ждать config либо использовать предоставленный публичный test flow.
- Notification routing не тестировать одним mocked body. FE route.abort/delay допустимы для UI resilience и обозначаются fault-injection.
- Нет доступа к логам — не превращать email scenario в безусловный skip(true). Реализовать dependency preflight, явный BLOCKED в отчёте, сохранить ID.
- Не копировать текущую реализацию в expected там, где Jira требует другое: Q01/Q09 особенно важны.

## Definition of done для исполнителя

Все варианты имеют уникальный ID, test file, явное expected и runtime result. Suite проходит static/discovery до Stage. Первый Stage запуск узкий: setup/auth/switch, затем остальные блоки. После исправления теста повторно выполнен весь соответствующий targeted scope. Отчёт включает все запланированные кейсы, даже blocked/not-run, duration и ссылки evidence; автоматическое «всё зелёное» по executed subset запрещено.

Проектное правило qa-solnova направляет автоматизацию в G:\solnova_autotests и запрещает добавление backend Go-тестов ради недостижимой Stage-фикстуры. Поэтому package-level критерий SO-3504 требует отдельного CI evidence, а не подмены unit тестом в QA репозитории.
