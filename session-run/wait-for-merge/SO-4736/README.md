# WAIT FOR MERGE: SO-4736

API-регресс для [SO-4736](https://netwell.atlassian.net/browse/SO-4736): статус загрузки зарплаты в черновик батча
(`payroll-import/get-action-status`) отдаёт счётчики всей загрузки, а не нули. Код задачи (PR #3907) на 22.12.2026
есть только в ветке эпика `feature-SO-2705-beneficiary-centric-flow`, на dev тест должен падать.

- TC1 — два pay run одним запросом: один загружен, второго в SimplePay нет. Счётчики: всего 2, упал 1, загруженный
  учтён в `completed_count` или `completed_with_errors_count`. Успешный job отдаёт свой результат, упавший — `null`.
- TC2 — оба pay run упали. Счётчики: всего 2, упало 2. Хватает ключа, который SimplePay отклоняет.
- TC4 — оба pay run загружены. Счётчики: всего 2, упало 0, статус загрузки `completed`. Нужны два pay run.

Во всех тестах счётчики сверяются с записями импорта батча (`payroll_imports`), набор полей `result` — точный.

## Предусловия
- На стенде развёрнут код эпика SO-2705.
- У организации есть активный ключ SimplePay. Для TC1 и TC4 ключ рабочий и по нему есть хотя бы один pay run, для TC4 —
  хотя бы два, иначе тест пропускается.
- OTP одного пользователя можно просить раз в ~6 мин. Чтобы не входить заново, передай `PLATFORM_ACCESS_TOKEN`.

## Запуск
```
cd session-run
RUN_SO4736=true ALLOW_MUTATING_BATCH_TESTS=true PLATFORM_ENV=dev npx playwright test --config=wait-for-merge/SO-4736/playwright.config.js
```
Тест создаёт черновик `qa-SO-4736-…`, потом удаляет его строки и помечает его удалённым. Денег не двигает, конфиг организации не меняет.
