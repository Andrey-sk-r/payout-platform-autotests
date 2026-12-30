# WAIT FOR MERGE: SO-4880

API-тест для [SO-4880](https://netwell.atlassian.net/browse/SO-4880): шаг пароля отвечает 429 сверх бюджета e-mail.

## Что проверяет
- 100 неверных паролей за минуту дают `auth`, следующие — 429 `rate_limit_exceeded` с `Retry-After`.
- Регистр адреса бюджет не сбрасывает, другой e-mail не блокируется.

## Предусловия и ограничения
Адрес вымышленный, живой пользователь не блокируется. Верный пароль после исчерпания проверен вручную. Бюджет другого стенда — `SO4880_BUDGET`. Тест идёт до 2 минут: ждёт начала минуты.

## Запуск
Переменные — из `session-run/.env.dev`. OTP входа можно просить раз в 6 минут.
```
cd session-run
RUN_SO4880=true PLATFORM_ENV=dev npx playwright test --config wait-for-merge/SO-4880/playwright.config.js
```

## Последний запуск
28.12.2026, test: 1 passed (1,3 мин).
