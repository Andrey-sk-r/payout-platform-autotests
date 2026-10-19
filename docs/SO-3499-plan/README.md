# SO-3499 — пакет анализа и Stage test plan

Подготовлен 2026-10-08 по актуальной Jira и локальному исходному коду. **Тесты на Stage не запускались.**

Покрытие: стори + **все 18 дочерних тикетов**, **193 базовых сценария**, а также связанный SO-3562 (On hold) с 3 отдельными сценариями на будущий релиз. Параметризованные сценарии содержат несколько конкретных проверок: перед автоматизацией разворачивать их в test IDs с суффиксами, не выдавать 193 за число уже реализованных автотестов.

## Как использовать

Рабочий принцип: **один дочерний тикет — один отдельный чат**. Общий контекст, реестр всех 18 задач и шаблоны передачи результата находятся в [SO-3499-testing-context.md](SO-3499-testing-context.md). Не переносить в новый чат всю историю стори: передавать только этот общий контекст, план/снимок выбранного тикета и последний относящийся к нему отчёт.

1. [Анализ и конфликты требований](01-analysis.md) — приоритет источников, изменения относительно предварительного анализа, риски.
2. [Фикстуры и исполнение](02-fixtures-and-execution.md) — A/B/C, personas, рецепты состояний, log evidence, отчёт.
3. [Инструкция модели-исполнителю](04-implementation-guide.md) — структура будущих тестов, helpers, точные базовые API, anti-patterns.
4. [Точные HTTP request structs](03-http-contracts.md) — каталог auth/team/Hermes/batch endpoints из checkout, без секретов.
5. [Общая таблица сценариев](05-case-matrix.md) и [машиночитаемый каталог](case-catalog.json).
6. Открыть нужный файл тикета ниже; исходные descriptions/comments доступны в `sources/`.
7. [Шаблон nonsecret manifest](fixture-manifest.example.json) и [вопросы к этапу запуска](06-readiness-and-decisions.md).

## План по каждому тикету

| Тикет | Область | Базовых сценариев |
| --- | --- | --- |
| [SO-3500](tickets/SO-3500.md) | Multi-org — Add DB schema and migration for user-organisation membership | 8 |
| [SO-3501](tickets/SO-3501.md) | Multi-org — Refactor payout auth to identity and membership model | 10 |
| [SO-3502](tickets/SO-3502.md) | Multi-org — Add organisation switcher endpoint and organisations list in me | 8 |
| [SO-3503](tickets/SO-3503.md) | Multi-org — Support multi-membership in user invite flow | 12 |
| [SO-3504](tickets/SO-3504.md) | Multi-org — Add regression tests for multi-organisation membership | 6 |
| [SO-3505](tickets/SO-3505.md) | Multi-org — Keep Hermes admin user list working after schema split | 8 |
| [SO-3506](tickets/SO-3506.md) | Multi-org — Add Hermes admin grid for user-organisation membership table | 7 |
| [SO-3507](tickets/SO-3507.md) | WebApp — Multi-org — Add organisation switcher to payout app | 12 |
| [SO-3508](tickets/SO-3508.md) | Multi-org — Migrate hermes-service organisation-user endpoints to membership | 10 |
| [SO-3515](tickets/SO-3515.md) | Multi-org — Rewrite notification recipient resolution to membership model | 25 |
| [SO-3560](tickets/SO-3560.md) | Multi-org — Payout — Bind batch and approval operations to the session organisation | 19 |
| [SO-3561](tickets/SO-3561.md) | Multi-org — Migration: catch-up membership backfill for the rolling-deploy window | 6 |
| [SO-3600](tickets/SO-3600.md) | Multi-org — Gate person data edits on an accepted invitation | 12 |
| [SO-3601](tickets/SO-3601.md) | Multi-org — Fix login dead-end for a user with no active organisation | 12 |
| [SO-3726](tickets/SO-3726.md) | WebApp — Multi-org — Invitation acceptance in-app and no-active-organisation state | 12 |
| [SO-3727](tickets/SO-3727.md) | WebApp — Multi-org — Team page under the identity edit gate | 10 |
| [SO-3856](tickets/SO-3856.md) | Fix /me invitations list missing re-invited membership after disable/pending/resend cycle | 8 |
| [SO-3893](tickets/SO-3893.md) | Multi-org — Hermes Admin — Link user to another organisation from edit screen | 8 |
| [SO-3562](tickets/SO-3562.md) | Связанный On hold: будущий drop legacy columns | 3 отдельно |

## Основные выводы

- Viewer отсутствует в enum; используются payout_admin/payout_maker/payout_checker.
- No-active бывает допустимой pending-сессией; status и invitation_accepted проверяются независимо.
- JWT A не разрешает B-операции даже если user состоит в B. Accept своего B-invite из A — специально разрешённое персональное действие.
- Старые API токены после switch сохраняются; вкладки одного браузера синхронизируют org. Эти проверки разделены.
- Потенциальные расхождения: routing BeneficiaryApproved, отдельный read-only Hermes membership grid, recovery accepted-pending, миграционный catch-up. До Stage это findings по требованиям/коду, не подтверждённые runtime bugs.
- OpenSearch пока не доступен; доступ будет дан во время тестирования. Plan описывает correlation, поля для discovery и границы доказательства доставки.
- Наличие работающего UI после релиза не доказывает корректность backfill/rolling deploy; эти проверки имеют отдельные зависимости.

## Источники и ограничения

Jira прочитана через connector: SO-3499, 18 subtasks, SO-3562; descriptions и комментарии сохранены. Blob-изображение в SO-3505 не прочитано. Код: `G:\solnova_autotests\olympus_org_fresh`, чистый commit `b1db3ec950a19632801e7fc1a13888194eacea6f` (2026-10-07). Stage build SHA не подтверждён. Старые тесты рассмотрены как примеры API и риски shared session, не как доказательство текущего поведения.

Документация создана в текущем workspace. Тестовые репозитории/продуктовый код, Stage, Jira и TMS не изменялись. Навигационные markdown-ссылки внутри пакета относительные для переносимости.

## Стартовый prompt для следующей модели

```text
Реализуй Stage-тесты SO-3499 по пакету:
C:\Users\Andrey\Documents\payout-platform-tests\docs\SO-3499-plan\README.md

Прочитай analysis, fixtures, implementation-guide и конкретные ticket планы.
Используй G:\solnova_autotests для новой автоматизации. Сначала проверь AGENTS.md,
qa-solnova, Git status, версии приложений и readiness manifest. Подготовь helpers и
разверни все параметры сценариев в отдельные case IDs. Не делай live запуск,
пока я не попрошу начать тестирование. Никаких секретов в отчётах/репозитории.
Jira, реализация и неизвестные условия помечены J/C/Q: не копируй расхождение
кода в expected. Начни с инфраструктуры sessions и auth/switch, затем следуй
порядку из плана. Для отсутствующих данных укажи точный BLOCKED, сохрани все IDs.
```

