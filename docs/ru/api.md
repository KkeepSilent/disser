# API

Контракт на 14.12.2026. Секреты Supabase браузеру не выдаются, ответы с данными аккаунта — private, no-store.

Содержание: [маршруты](#маршруты), [торговля](#торговля), [обучение](#обучение), [ошибки](#ошибки), [ограничения](#известные-ограничения).

## Маршруты

| Метод | Путь | Доступ | Реализация |
|---|---|---|---|
| POST | `/api/auth/signup` | Публичный, same-origin; 5 попыток/min, 20/h и 3 аккаунта/h, 10/24h на IP | [route.ts](../../src/app/api/auth/signup/route.ts) |
| POST | `/api/auth/login` | Публичный, 5/min/IP | [route.ts](../../src/app/api/auth/login/route.ts) |
| POST | `/api/auth/google/start` | Публичный, same-origin, 5/min/IP, PKCE-cookie | [route.ts](../../src/app/api/auth/google/start/route.ts) |
| GET | `/api/auth/google/callback` | PKCE + состояние браузера, только Google identity | [route.ts](../../src/app/api/auth/google/callback/route.ts) |
| POST | `/api/auth/google/signup` | Временное Google-разрешение, same-origin, 5/min/IP; выбор логина и создание профиля | [route.ts](../../src/app/api/auth/google/signup/route.ts) |
| POST | `/api/auth/verify` | Публичный, same-origin, 5/min/IP и 5/10min/email | [route.ts](../../src/app/api/auth/verify/route.ts) |
| POST | `/api/auth/resend` | Публичный, same-origin; лимиты отправки по IP/email | [route.ts](../../src/app/api/auth/resend/route.ts) |
| POST | `/api/auth/logout` | Учебная сессия; запись same-origin | [route.ts](../../src/app/api/auth/logout/route.ts) |
| GET | `/api/auth/me` | Учебная сессия; запись same-origin | [route.ts](../../src/app/api/auth/me/route.ts) |
| POST, GET, PATCH | `/api/contact` | POST публичный, 5/min/IP; GET/PATCH только admin | [route.ts](../../src/app/api/contact/route.ts) |
| POST, GET | `/api/demo/reset` | POST admin; GET Bearer CRON_SECRET | [route.ts](../../src/app/api/demo/reset/route.ts) |
| GET, POST | `/api/learning/assessment` | Учебная сессия; запись same-origin | [route.ts](../../src/app/api/learning/assessment/route.ts) |
| POST | `/api/learning/remediation` | Учебная сессия; запись same-origin | [route.ts](../../src/app/api/learning/remediation/route.ts) |
| GET | `/api/lessons` | Учебная сессия; запись same-origin | [route.ts](../../src/app/api/lessons/route.ts) |
| POST | `/api/lessons/[id]/attempts` | Учебная сессия; запись same-origin | [route.ts](../../src/app/api/lessons/%5Bid%5D/attempts/route.ts) |
| POST | `/api/lessons/[id]/progress` | Учебная сессия; запись same-origin | [route.ts](../../src/app/api/lessons/%5Bid%5D/progress/route.ts) |
| GET, POST | `/api/market/live` | Учебная сессия; запись same-origin | [route.ts](../../src/app/api/market/live/route.ts) |
| POST | `/api/simulations/restart` | Учебная сессия; запись same-origin | [route.ts](../../src/app/api/simulations/restart/route.ts) |
| GET, POST | `/api/staff/accounts` | Только главный администратор | [route.ts](../../src/app/api/staff/accounts/route.ts) |
| PATCH | `/api/staff/accounts/[id]` | Только главный администратор | [route.ts](../../src/app/api/staff/accounts/%5Bid%5D/route.ts) |
| GET | `/api/staff/learning-results` | Только главный администратор | [route.ts](../../src/app/api/staff/learning-results/route.ts) |
| GET, POST | `/api/staff/lessons` | Сотрудник; отдельные действия admin-only | [route.ts](../../src/app/api/staff/lessons/route.ts) |
| POST | `/api/staff/lessons/translate` | Сотрудник; отдельные действия admin-only | [route.ts](../../src/app/api/staff/lessons/translate/route.ts) |
| PUT | `/api/staff/lessons/[id]` | Сотрудник; отдельные действия admin-only | [route.ts](../../src/app/api/staff/lessons/%5Bid%5D/route.ts) |
| POST | `/api/staff/login` | Публичный вход сотрудника | [route.ts](../../src/app/api/staff/login/route.ts) |
| POST | `/api/staff/logout` | Сотрудник; отдельные действия admin-only | [route.ts](../../src/app/api/staff/logout/route.ts) |
| POST | `/api/staff/password` | Сотрудник; отдельные действия admin-only | [route.ts](../../src/app/api/staff/password/route.ts) |
| POST | `/api/telemetry` | Публичный, same-origin, DSN optional | [route.ts](../../src/app/api/telemetry/route.ts) |
| GET, POST | `/api/trades` | Учебная сессия; запись same-origin | [route.ts](../../src/app/api/trades/route.ts) |
| POST | `/api/trades/[id]/close` | Учебная сессия; запись same-origin | [route.ts](../../src/app/api/trades/%5Bid%5D/close/route.ts) |
| GET, POST | `/api/users` | Только главный администратор | [route.ts](../../src/app/api/users/route.ts) |
| PATCH, DELETE | `/api/users/[id]` | Только главный администратор | [route.ts](../../src/app/api/users/%5Bid%5D/route.ts) |

## Торговля

GET /api/market/live?scenario_id=uptrend-basics и GET /api/trades?scenario_id=... возвращают текущий снимок, историю, баланс и execution_terms одним RPC. Не возвращают seed или будущее. Для инициализации session_id не нужен; последующие изменения передают его.

```json
{
  "scenario_id": "uptrend-basics",
  "session_id": "UUID из последнего снимка",
  "side": "buy",
  "quantity": 0.01,
  "expected_price": 68000,
  "stop_loss": 67320,
  "lesson_id": "UUID только для учебной практики",
  "entry_reason": "Стоп ниже входа, размер ограничен бюджетом риска."
}
```

POST /api/trades → 201 с trade и обновлённым live-состоянием. Числа должны быть JSON numbers, не строками/boolean. Количество ≥0.01, стоп положительный и с правильной стороны, текущая цена не дальше 0,5% от expected_price. Проверяются капитал, комиссия, лимит $50 000 и 10% объёма тика. Для обычной сделки lesson_id можно опустить. Для практики нужны успешный тест, причина ≥10 символов, стоп и риск с издержками ≤3%.

POST /api/trades/{id}/close передаёт scenario_id, session_id и при практике lesson_id. Возвращает баланс и trade с exit_price, fee_exit, gross_pnl, realized_pnl; practice_completed при зачёте. Повторное закрытие не меняет баланс.

POST /api/market/live: action pause/resume/speed; для speed candle_ticks = 1, 3, 5 или 15. POST /api/simulations/restart закрывает старые позиции и создаёт новый путь, сохраняя баланс/журнал.

## Обучение

GET /api/lessons → lessons, progress, remediations, assessments. У закрытых уроков нет лекции и вопросов. У открытых нет correct_option_id и объяснений до ответа.

POST /api/lessons/{id}/attempts: version и answers [{question_id, option_id}]. Ответ: score, total, passed, feedback, remediation. Клиентский score игнорируется. POST /progress отмечает чтение.

GET /api/learning/assessment?kind=pre или post выдаёт неизменяемый снимок из шести вопросов без ключей. POST: kind, answers. Итоговый тест защищён прохождением курса в БД, повторная отправка возвращает сохранённый результат. POST /api/learning/remediation: id, answers; итог вычисляется сервером.

POST /api/contact принимает name (2–80), email (≤254), message (20–5000) и пустое website. Ответ 201 {ok:true} означает сохранение в БД, не отправку email. GET доступен только admin, PATCH {id} помечает обработанным. Обращения доступны до 30 дней; список ограничен 50 последними. Прямой email также доступен на /contact.

POST /api/auth/signup принимает username, password и password_confirmation. Создаёт только учебный аккаунт user с балансом 25000 и сразу устанавливает сессионную cookie. Переданные role/balance игнорируются. Ответ 201 {user}; 400 при некорректных данных, 409 при занятом логине или уже открытой сессии, 429 при превышении лимита. Ключ БД и пароль в ответ не попадают.

## Ошибки

| Код | Значение |
|---|---|
| 400 | Неверное тело, числа, стоп, ответы или лимит исполнения |
| 401 | Нет действующей сессии |
| 403 | Недостаточно прав, закрытый этап или чужой Origin |
| 404 | Ресурс не найден; старый /api/market/candles удалён |
| 409 | Конфликт версии, сменившаяся сессия или цена |
| 429 | 5 попыток входа либо 30 торговых запросов в минутном окне/IP |
| 500 / 503 | Серверная ошибка / отсутствующая конфигурация БД |

## Известные ограничения

S15/S17: лимиты фиксированными минутными окнами. Валидация реализована TypeScript и Postgres без новой зависимости Zod. Торговый RPC ограничивает запросы к БД; синтаксически отклонённые запросы не выполняют денежную транзакцию. S20: /api/telemetry без DSN отвечает 204 и ничего не отправляет. Полный пример сигнатур — [БД](database.md).
