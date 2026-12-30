# WAIT FOR MERGE: SO-4742

API-тест для [SO-4742](https://netwell.atlassian.net/browse/SO-4742): одна пара кодов approve подтверждает один батч.

## Что проверяет
- Два одновременных approve разных батчей с одними кодами: один проходит, второй получает `otp_invalid`, его батч остаётся submitted.
- Те же коды на третьем батче: `otp_invalid`.

## Предусловия и ограничения
Только стенд, где коды approve включены, сейчас это preprod-lightweight. Батчи на R1 запланированы на +30 дней, одобренный отменяется в `finally`, выплаты нет.

## Запуск
Переменные — из `session-run/.env.stage`. OTP входа можно просить раз в 6 минут.
```
cd session-run
RUN_SO4742=true ALLOW_MUTATING_BATCH_TESTS=true PLATFORM_ENV=stage npx playwright test --config wait-for-merge/SO-4742/playwright.config.js
```

## Последний запуск
28.12.2026, preprod-lightweight (`4c626690`): 1 passed (7,1 с).
