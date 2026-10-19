# Каталог базовых сценариев

193 сценария для 18 дочерних тикетов + 3 отложенных сценария связанного SO-3562. Это не результат прогона. Матрицы внутри сценариев развернуть до отдельных test ID suffix перед запуском; затем число конкретных tests пересчитать. Все строки сейчас NOT_RUN.

| ID | Что проверяем | Метод | Приоритет | Статус |
| --- | --- | --- | --- | --- |
| SO-3500-001 | Одна identity, три независимые membership | API+Hermes UI | P0 | NOT_RUN |
| SO-3500-002 | UNIQUE user/org при повторе и двух одновременных create | API | P0 | NOT_RUN |
| SO-3500-003 | Baseline legacy active/pending/disabled | API+операторские доказательства | P0 | NOT_RUN |
| SO-3500-004 | Аудит до split читается после disable актору | API+UI | P1 | NOT_RUN |
| SO-3500-005 | Физическая схема и индексы | Операторский read-only | P1 | NOT_RUN |
| SO-3500-006 | Поля identity глобальные, status/roles локальные | API | P0 | NOT_RUN |
| SO-3500-007 | Новые identity создаются при сохранённых legacy колонках | API | P1 | NOT_RUN |
| SO-3500-008 | Отклонение несуществующего org и неизвестных ролей/status | API | P1 | NOT_RUN |
| SO-3501-001 | Login выбирает последний active | API | P0 | NOT_RUN |
| SO-3501-002 | Fallback если last_selected отключён | API | P0 | NOT_RUN |
| SO-3501-003 | Первый active без last_selected | API | P1 | NOT_RUN |
| SO-3501-004 | Неправильный первый/второй фактор | API | P0 | NOT_RUN |
| SO-3501-005 | JWT core claims на login/refresh/switch | API | P0 | NOT_RUN |
| SO-3501-006 | Downgrade role с живым старым access | API | P0 | NOT_RUN |
| SO-3501-007 | Disable A отзывает A, оставляет B | API | P0 | NOT_RUN |
| SO-3501-008 | Refresh сохраняет org исходного токена | API | P0 | NOT_RUN |
| SO-3501-009 | Ротация refresh, повтор и неправильный тип токена | API | P1 | NOT_RUN |
| SO-3501-010 | Audit actors после switch | API+UI | P1 | NOT_RUN |
| SO-3502-001 | Три организации и только одна current | API | P0 | NOT_RUN |
| SO-3502-002 | Список active/pending/disabled | API | P0 | NOT_RUN |
| SO-3502-003 | Switch в pending, disabled и отсутствующий membership | API | P0 | NOT_RUN |
| SO-3502-004 | Валидация и авторизация switch | API | P1 | NOT_RUN |
| SO-3502-005 | Same-org switch | API | P1 | NOT_RUN |
| SO-3502-006 | Независимые API-сессии A/B после switch | API | P0 | NOT_RUN |
| SO-3502-007 | Accept B не является switch | API | P0 | NOT_RUN |
| SO-3502-008 | Чужой body org не меняет scope бизнес-запроса | API | P0 | NOT_RUN |
| SO-3503-001 | Новый email: invite → первый пароль → login | API+mail+UI | P0 | NOT_RUN |
| SO-3503-002 | Существующий email: игнорирование чужих PII | API+mail | P0 | NOT_RUN |
| SO-3503-003 | Авторизованный accept владельцем из A | API | P0 | NOT_RUN |
| SO-3503-004 | Чужой invite_token и неизвестный токен | API | P0 | NOT_RUN |
| SO-3503-005 | XOR body и границы invite_token | API | P1 | NOT_RUN |
| SO-3503-006 | Дубли active/pending/disabled при invite | API+UI | P1 | NOT_RUN |
| SO-3503-007 | Resend вращает только приглашение B | API+mail | P0 | NOT_RUN |
| SO-3503-008 | Bootstrap не сбрасывает существующий пароль | API+UI | P0 | NOT_RUN |
| SO-3503-009 | Старая/disabled invitation и recovery | API | P0 | NOT_RUN |
| SO-3503-010 | Повтор и два одновременных accept | API | P0 | NOT_RUN |
| SO-3503-011 | Login не принимает live pending | API | P0 | NOT_RUN |
| SO-3503-012 | Disable против accept / resend против accept | API | P1 | NOT_RUN |
| SO-3504-001 | Traceability каждого требования в тест и результат | Статическая проверка | P0 | NOT_RUN |
| SO-3504-002 | Независимость тестов и повторяемость | API+UI | P1 | NOT_RUN |
| SO-3504-003 | Негативный scope с положительным контролем | Статическая проверка+API | P0 | NOT_RUN |
| SO-3504-004 | Аудит существующих Go/FE tests и CI | Статическая проверка+CI evidence | P1 | NOT_RUN |
| SO-3504-005 | Полный пользовательский journey A→B→C | API+UI+mail | P0 | NOT_RUN |
| SO-3504-006 | Регресс одного org и legacy audit | API+UI | P1 | NOT_RUN |
| SO-3505-001 | Три строки одного человека | Hermes UI+API | P0 | NOT_RUN |
| SO-3505-002 | Фильтры org/status/roles и пагинация | Hermes UI | P1 | NOT_RUN |
| SO-3505-003 | CSV export membership данных | Hermes UI+файл | P1 | NOT_RUN |
| SO-3505-004 | Edit A не меняет B/C | Hermes UI+API | P0 | NOT_RUN |
| SO-3505-005 | Открытие edit без org и с несуществующим membership | Hermes UI | P1 | NOT_RUN |
| SO-3505-006 | Create известного email | Hermes UI+API | P0 | NOT_RUN |
| SO-3505-007 | Identity edit gate в Hermes | Hermes UI+API | P0 | NOT_RUN |
| SO-3505-008 | Permissions и отсутствие N+1 | Hermes UI+логи | P1 | NOT_RUN |
| SO-3506-001 | Меню и доступ к grid | Hermes UI | P1 | NOT_RUN |
| SO-3506-002 | Все колонки по membership | Hermes UI+API | P1 | NOT_RUN |
| SO-3506-003 | Фильтр точного пользователя | Hermes UI | P1 | NOT_RUN |
| SO-3506-004 | Org и status фильтры в комбинации | Hermes UI | P1 | NOT_RUN |
| SO-3506-005 | Grid остаётся read-only | Hermes UI+network | P0 | NOT_RUN |
| SO-3506-006 | Freshness после внешней правки | Hermes UI+API | P1 | NOT_RUN |
| SO-3506-007 | Permission и загрузка большого списка | Hermes UI+логи | P1 | NOT_RUN |
| SO-3507-001 | Switcher A/B/C и новая роль | UI+API | P0 | NOT_RUN |
| SO-3507-002 | Single-org hidden, single+invite доступен | UI | P1 | NOT_RUN |
| SO-3507-003 | Контекст всех разделов очищается | UI+API | P0 | NOT_RUN |
| SO-3507-004 | Две вкладки одного browser context | UI+network | P0 | NOT_RUN |
| SO-3507-005 | Два независимых context могут остаться A/B | UI+API | P1 | NOT_RUN |
| SO-3507-006 | Reload/relogin запоминает B | UI | P0 | NOT_RUN |
| SO-3507-007 | Чужой deep link после switch | UI+API | P0 | NOT_RUN |
| SO-3507-008 | Failed switch и восстановление | UI+API | P1 | NOT_RUN |
| SO-3507-009 | Поздний A response после switch B | UI+network fault injection | P0 | NOT_RUN |
| SO-3507-010 | Refresh пересекается со switch | UI+network fault injection | P0 | NOT_RUN |
| SO-3507-011 | Смена current org прав во время открытой формы | UI+API | P0 | NOT_RUN |
| SO-3507-012 | Login redirect и single-org smoke | UI | P1 | NOT_RUN |
| SO-3508-001 | Create новой identity | Hermes API+UI | P0 | NOT_RUN |
| SO-3508-002 | Create существующей identity в B | Hermes API | P0 | NOT_RUN |
| SO-3508-003 | Duplicate active/pending/disabled | Hermes API | P1 | NOT_RUN |
| SO-3508-004 | Update маршрутизирует identity и membership | Hermes API | P0 | NOT_RUN |
| SO-3508-005 | Update отсутствующей пары не выдаёт доступ | Hermes API | P0 | NOT_RUN |
| SO-3508-006 | Неизвестная organisation и некорректные поля | Hermes API | P1 | NOT_RUN |
| SO-3508-007 | Set email verified глобально | Hermes API+API | P0 | NOT_RUN |
| SO-3508-008 | Service auth и privilege boundary | API | P0 | NOT_RUN |
| SO-3508-009 | Typo exception только unclaimed single membership | Hermes API | P0 | NOT_RUN |
| SO-3508-010 | Hermes direct password edit — отдельная административная операция | Hermes API+API | P1 | NOT_RUN |
| SO-3515-001 | Пул использует status/roles org события | API+OpenSearch | P0 | NOT_RUN |
| SO-3515-002 | Изменение роли/disable отражается на следующем событии | API+OpenSearch | P0 | NOT_RUN |
| SO-3515-003 | BeneficiaryApproved single и bulk | API+UI+OpenSearch | P0 | NOT_RUN |
| SO-3515-004 | Fallback при пустом eligible пуле | API+OpenSearch | P1 | NOT_RUN |
| SO-3515-005 | Dedup overlap ролей и privacy recipient headers | API+OpenSearch | P1 | NOT_RUN |
| SO-3515-006 | Shared identity email update меняет routing в A/B | API+OpenSearch | P1 | NOT_RUN |
| SO-3515-007 | Закрытие approval thread actor vs system | API+OpenSearch | P1 | NOT_RUN |
| SO-3515-008 | Реальный inbox delivery отделён от routing | Mail provider/inbox evidence | P2 | NOT_RUN |
| SO-3515-009 | Routing batch_submitted | API+OpenSearch | P1 | NOT_RUN |
| SO-3515-010 | Routing beneficiary_created | API+OpenSearch | P1 | NOT_RUN |
| SO-3515-011 | Routing batch_approved | API+OpenSearch | P1 | NOT_RUN |
| SO-3515-012 | Routing batch_returned_for_edit | API+OpenSearch | P1 | NOT_RUN |
| SO-3515-013 | Routing batch_insufficient_funds | API+OpenSearch | P1 | NOT_RUN |
| SO-3515-014 | Routing batch_approval_reminder | API+OpenSearch | P1 | NOT_RUN |
| SO-3515-015 | Routing batch_approval_escalation | API+OpenSearch | P1 | NOT_RUN |
| SO-3515-016 | Routing batch_approval_overdue_maker | API+OpenSearch | P1 | NOT_RUN |
| SO-3515-017 | Routing batch_execution_started | API+OpenSearch | P1 | NOT_RUN |
| SO-3515-018 | Routing batch_execution_completed | API+OpenSearch | P1 | NOT_RUN |
| SO-3515-019 | Routing batch_partial_failure | API+OpenSearch | P1 | NOT_RUN |
| SO-3515-020 | Routing batch_failed | API+OpenSearch | P1 | NOT_RUN |
| SO-3515-021 | Routing line_marked_for_edit | API+OpenSearch | P1 | NOT_RUN |
| SO-3515-022 | Routing batch_lines_marked_for_edit | API+OpenSearch | P1 | NOT_RUN |
| SO-3515-023 | Routing line_execution_failed | API+OpenSearch | P1 | NOT_RUN |
| SO-3515-024 | Routing line_execution_reversed | API+OpenSearch | P1 | NOT_RUN |
| SO-3515-025 | Routing daily_scheduled_batches_digest | API+OpenSearch | P1 | NOT_RUN |
| SO-3560-001 | Submit: запрет A→B и успешный B | API | P0 | NOT_RUN |
| SO-3560-002 | Approve: запрет A→B и успешный B | API | P0 | NOT_RUN |
| SO-3560-003 | Cancel: запрет A→B и успешный B | API | P0 | NOT_RUN |
| SO-3560-004 | Scheduled cancel: запрет A→B и успешный B | API | P0 | NOT_RUN |
| SO-3560-005 | Continue execution: запрет A→B и успешный B | API | P0 | NOT_RUN |
| SO-3560-006 | Update batch: запрет A→B и успешный B | API | P0 | NOT_RUN |
| SO-3560-007 | Draft line add: запрет A→B и успешный B | API | P0 | NOT_RUN |
| SO-3560-008 | Draft line update: запрет A→B и успешный B | API | P0 | NOT_RUN |
| SO-3560-009 | Draft line delete: запрет A→B и успешный B | API | P0 | NOT_RUN |
| SO-3560-010 | Regular line add: запрет A→B и успешный B | API | P0 | NOT_RUN |
| SO-3560-011 | Regular line update: запрет A→B и успешный B | API | P0 | NOT_RUN |
| SO-3560-012 | Regular line delete: запрет A→B и успешный B | API | P0 | NOT_RUN |
| SO-3560-013 | OTP request: запрет A→B и успешный B | API+mail | P0 | NOT_RUN |
| SO-3560-014 | Approve с OTP другой org / batch / actor | API+mail | P0 | NOT_RUN |
| SO-3560-015 | Line add не создаёт строку при отказе и retry | API | P0 | NOT_RUN |
| SO-3560-016 | Read isolation batch/lines/audit/download | API+UI | P0 | NOT_RUN |
| SO-3560-017 | Sibling resources isolation и третья org | API | P0 | NOT_RUN |
| SO-3560-018 | Уведомление события B при last_selected A | API+logs | P1 | NOT_RUN |
| SO-3560-019 | Расширенный perimeter новых batch endpoints | API | P1 | NOT_RUN |
| SO-3561-001 | Определить утверждённый rollout contract | Документы/оператор | P0 | NOT_RUN |
| SO-3561-002 | Изменения old writer не потерялись | Операторские доказательства+API | P0 | NOT_RUN |
| SO-3561-003 | Новая запись совместима со старым reader | Операторские доказательства | P0 | NOT_RUN |
| SO-3561-004 | Backfill не перезапускался после новых login/disable | Операторские доказательства+статический анализ | P0 | NOT_RUN |
| SO-3561-005 | Post-rollout orphan/stale audit | Операторский read-only | P1 | NOT_RUN |
| SO-3561-006 | Rollback boundary документирован | Документы/оператор | P1 | NOT_RUN |
| SO-3600-001 | PII masked в invite/list/detail | API | P0 | NOT_RUN |
| SO-3600-002 | Каждое identity поле запрещено до acceptance | API | P0 | NOT_RUN |
| SO-3600-003 | Roles-only update не шлёт masked поля | API | P0 | NOT_RUN |
| SO-3600-004 | Active вручную не значит accepted | API+Hermes | P0 | NOT_RUN |
| SO-3600-005 | Enable/resend не создают acceptance | API+Hermes | P0 | NOT_RUN |
| SO-3600-006 | После accept глобальная правка имени и телефона | API+UI | P0 | NOT_RUN |
| SO-3600-007 | Email change: старый адрес, verification и audit | API+mail | P0 | NOT_RUN |
| SO-3600-008 | Занятый email не оставляет partial write | API | P0 | NOT_RUN |
| SO-3600-009 | Earliest live bootstrap и recovery после disable | API+mail | P0 | NOT_RUN |
| SO-3600-010 | Принятие не даёт B скрытую запись identity | API | P0 | NOT_RUN |
| SO-3600-011 | Expiry/disable и подмена bootstrap tokens | API | P0 | NOT_RUN |
| SO-3600-012 | Legacy acceptance backfill active only | Операторские доказательства+API | P1 | NOT_RUN |
| SO-3601-001 | No-active live B/C: login и /me | API | P0 | NOT_RUN |
| SO-3601-002 | Разрешённые личные endpoints в pending | API | P0 | NOT_RUN |
| SO-3601-003 | Все выбранные business endpoints закрыты pending | API | P0 | NOT_RUN |
| SO-3601-004 | Приём current pending без нового login | API+UI | P0 | NOT_RUN |
| SO-3601-005 | No-active и нет живых invitations | API+UI | P0 | NOT_RUN |
| SO-3601-006 | Active предпочтительнее tokenless pending | API | P1 | NOT_RUN |
| SO-3601-007 | Tokenless pending предпочтительнее invited pending | API | P1 | NOT_RUN |
| SO-3601-008 | Pending refresh и ротация | API | P0 | NOT_RUN |
| SO-3601-009 | Expired pending refresh и recovery resend | API | P1 | NOT_RUN |
| SO-3601-010 | Failed refresh по disabled расходуется, transient не симулировать ложным 500 | API+статическая граница | P1 | NOT_RUN |
| SO-3601-011 | Отзыв текущего active при оставшейся B | UI+API | P0 | NOT_RUN |
| SO-3601-012 | No-active last_selected не портится | API | P1 | NOT_RUN |
| SO-3726-001 | Ссылка existing invite в авторизованной A | UI+API+mail | P0 | NOT_RUN |
| SO-3726-002 | Ссылка разлогиненным переживает OTP | UI+API+mail | P0 | NOT_RUN |
| SO-3726-003 | Приглашение из header без письма | UI+API | P0 | NOT_RUN |
| SO-3726-004 | No-active выбор B/C до бизнес loaders | UI+network | P0 | NOT_RUN |
| SO-3726-005 | Приглашение без inviter/expiry | UI | P1 | NOT_RUN |
| SO-3726-006 | Чужой/unknown/spent/expired token | UI+API | P0 | NOT_RUN |
| SO-3726-007 | Activate existing password и earliest error | UI+API | P0 | NOT_RUN |
| SO-3726-008 | Token удалён URL и back history | UI | P0 | NOT_RUN |
| SO-3726-009 | Accept успех, switch ошибка | UI+API | P1 | NOT_RUN |
| SO-3726-010 | Двойной click и повтор открытия | UI+API | P1 | NOT_RUN |
| SO-3726-011 | Пустой org выбор и утрата доступа в открытой сессии | UI+API | P0 | NOT_RUN |
| SO-3726-012 | Безопасный redirect после login | UI | P1 | NOT_RUN |
| SO-3727-001 | Маскировка pending в таблице и карточке | UI+API | P0 | NOT_RUN |
| SO-3727-002 | Roles-only Save pending | UI+network+API | P0 | NOT_RUN |
| SO-3727-003 | Identity read-only, статус active false | UI+API | P0 | NOT_RUN |
| SO-3727-004 | После acceptance форма открывает PII | UI+API | P0 | NOT_RUN |
| SO-3727-005 | Ошибка повторного invite active/pending/disabled | UI+API | P1 | NOT_RUN |
| SO-3727-006 | Disable → Enable → Re-Invite через Team | UI+API+mail | P0 | NOT_RUN |
| SO-3727-007 | Accepted disabled и pending true — не путать с false | UI+API | P1 | NOT_RUN |
| SO-3727-008 | Права non-admin и свежие роли после switch | UI+API | P0 | NOT_RUN |
| SO-3727-009 | Полный invite payload и ошибки формы | UI+API | P1 | NOT_RUN |
| SO-3727-010 | Сбой update и retry не стирает профиль | UI+API fault injection | P1 | NOT_RUN |
| SO-3856-001 | Главный баг: повторное B приглашение видно из A | API+UI+mail | P0 | NOT_RUN |
| SO-3856-002 | Принять reinvite по organisation_uuid | API+UI | P0 | NOT_RUN |
| SO-3856-003 | Принять reinvite по mail link | API+UI+mail | P0 | NOT_RUN |
| SO-3856-004 | Просроченный reinvite исключён | API | P1 | NOT_RUN |
| SO-3856-005 | Current accepted pending с live token | API+UI | P0 | NOT_RUN |
| SO-3856-006 | Other accepted tokenless pending | API+UI | P1 | NOT_RUN |
| SO-3856-007 | Never-accepted tokenless, current и other | API | P1 | NOT_RUN |
| SO-3856-008 | После активации, disable и независимый C | API | P1 | NOT_RUN |
| SO-3893-001 | Link A→B без повторного ввода identity | Hermes UI+API | P0 | NOT_RUN |
| SO-3893-002 | Selector исключает active/pending/disabled org | Hermes UI | P0 | NOT_RUN |
| SO-3893-003 | Redirect в тот же user и новую org | Hermes UI+API | P1 | NOT_RUN |
| SO-3893-004 | Link с каждым допустимым status | Hermes UI+API | P1 | NOT_RUN |
| SO-3893-005 | Required fields и cancel | Hermes UI | P1 | NOT_RUN |
| SO-3893-006 | Stale selector после параллельного link | Hermes UI+API | P1 | NOT_RUN |
| SO-3893-007 | Нет доступных целей | Hermes UI | P2 | NOT_RUN |
| SO-3893-008 | Permissions и scope сохранения | Hermes UI+API | P0 | NOT_RUN |
| SO-3562-001 | Условия снятия hold и версия PR | Документы/оператор | P1 | NOT_RUN |
| SO-3562-002 | Внешние readers старых колонок | Операторский read-only+статический | P1 | NOT_RUN |
| SO-3562-003 | Будущий drop и регресс | Операторские доказательства+API/UI | P0 | NOT_RUN |

