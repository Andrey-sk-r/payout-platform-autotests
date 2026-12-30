# WAIT FOR MERGE: SO-5029

API-тест для [SO-5029](https://netwell.atlassian.net/browse/SO-5029): ключ SimplePay принимает только числовой client_id.

## Что проверяет
- Создание и правка с нечисловым, отрицательным, нулевым, дробным, слишком большим id или ведущим нулём: `invalid_value`, поле `client_id`.
- Числовой id принимается, переименование работает.

## Предусловия и ограничения
Старый ключ с нечисловым id (`pay-run-list`, `preview`) не проверяется: через API такой ключ больше не создать.

## Запуск
Переменные — из `session-run/.env.dev`. OTP входа можно просить раз в 6 минут.
```
cd session-run
RUN_SO5029=true PLATFORM_ENV=dev npx playwright test --config wait-for-merge/SO-5029/playwright.config.js
```

## Последний запуск
28.12.2026, test: 1 passed (4,4 с).
