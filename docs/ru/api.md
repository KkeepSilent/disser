# HTTP API

Справочник торговых, учебных и служебных HTTP API. Все торговые суммы вычисляет Postgres.

## Оглавление

- [Доступ и ошибки](#доступ-и-ошибки)
- [Маршруты](#маршруты)
- [Live-ответ](#live-ответ)
- [Примеры](#примеры)
- [Известные ограничения](#известные-ограничения)

## Доступ и ошибки

Торговые маршруты требуют пользовательскую сессию: без неё 401. Управление пользователями требует сессию главного администратора. Ошибка — объект `{"error":"…"}`. 400 означает валидацию, 401 — отсутствие сессии, 403 — недостаточно прав, 409 — конфликт состояния/цены/капитала, 500 — серверную ошибку, 503 — отсутствующее окружение Supabase. Текущие обработчики: [src/app/api](https://github.com/KkeepSilent/disser/tree/main/src/app/api).

## Маршруты

| Метод | Путь | Вход | Успех |
|---|---|---|---|
| POST | `/api/auth/login` | username, password; обязательны | 200 user + httpOnly-cookie |
| POST | `/api/auth/logout` | Cookie; проверка Origin | 200; обе сессии отозваны |
| GET | `/api/auth/me` | Пользовательская cookie | 200 user и balance |
| GET | `/api/market/live` | Query: scenario_id, необязательный session_id | 200 live-состояние |
| POST | `/api/market/live` | scenario_id, session_id, action: pause/resume/speed; для speed candle_ticks: 1/3/5/15 | 200 live-состояние |
| GET | `/api/trades` | Query как у live; scenario_id обязателен | 200 тот же live-ответ |
| POST | `/api/trades` | scenario_id, session_id, side: buy/sell, quantity, stop_loss или null, expected_price | 201 live-состояние + trade |
| POST | `/api/trades/:id/close` | scenario_id, session_id | 200 live-состояние + trade |
| POST | `/api/simulations/restart` | scenario_id, session_id | 200 новый сеанс; старые позиции закрыты |
| POST | `/api/demo/reset` | Служебная сессия главного администратора | 200 `{ok:true,balance}` |
| GET | `/api/demo/reset` | Authorization: Bearer CRON_SECRET | 200 `{ok:true,balance}` |
| GET | `/api/users` | сессия администратора | 200 `{users:[…]}` |
| POST | `/api/users` | сессия администратора; username, password, role, balance | 201 `{user:…}` |
| PATCH | `/api/users/:id` | сессия администратора; необязательные username, password, role, balance | 200 `{user:…}` |
| DELETE | `/api/users/:id` | сессия администратора | 200 `{ok:true}` |

`/api/market/candles` и `/api/simulations/advance` отсутствуют. Пользователь выбирается по сессии в БД; клиентские username/user_id не определяют торговый счёт.

## Live-ответ

| Поле | Содержимое |
|---|---|
| session_id, scenario_id | Текущий общий цикл |
| current_price, current_tick, total_ticks | Цена и прошедший индекс; полный путь отсутствует |
| forming_candle, closed_candles, candles | Текущая свеча, закрытые свечи и их объединение, максимум 120 |
| candle_index, total_candles, candle_ticks | Индекс, оценка количества свечей до конца, длительность |
| trades, open_trades | Журнал сценария после demo_reset_at и открытые позиции |
| balance | Свежий денежный остаток |
| paused, status | Пауза; active/completed |
| market_source, snapshot_at | random и время обработки на сервере |
| trade, restarted | Изменённая сделка или null; признак создания нового пути |

Числовые SQL-поля могут приходить строками; клиент явно преобразует их перед расчётами. `expected_price` отличается больше чем на 0.5% от цены исполнения → 409. `session_id` другого цикла для изменения состояния → 409. Если путь после сброса нужно инициализировать, ответ содержит `needs_initialization:true`.

## Примеры

```http
POST /api/trades HTTP/1.1
Content-Type: application/json

{"scenario_id":"uptrend-basics","session_id":"<uuid>","side":"buy","quantity":0.01,"stop_loss":65000,"expected_price":67000}
```

```http
POST /api/market/live HTTP/1.1
Content-Type: application/json

{"scenario_id":"uptrend-basics","session_id":"<uuid>","action":"speed","candle_ticks":3}
```

## Обучение и сотрудники

Все ответы — no-store. Изменяющие запросы проверяют Origin. Без сессии сотрудника — 401, недостаточная роль — 403, конфликт версии — 409, лимит входов — 429. Тело ошибки: объект с полем error.

| Метод | Путь | Доступ и назначение |
|---|---|---|
| GET | /api/lessons | Опубликованные материалы и вопросы без ответов; прогресс текущего браузера |
| POST | /api/lessons/:id/progress | Отметка чтения, создание httpOnly-cookie посетителя |
| POST | /api/lessons/:id/attempts | version, answers: question_id + option_id; оценка и сохранение в БД |
| POST | /api/staff/login | username + password; сессия сотрудника |
| POST | /api/staff/logout | Отзыв сессии и cookie |
| POST | /api/staff/password | Сотрудник меняет свой пароль: currentPassword, newPassword, confirmPassword; новый хэш и отзыв всех его служебных сессий атомарны |
| GET | /api/staff/accounts | Только администратор; список без хэшей паролей |
| POST | /api/staff/accounts | Только администратор; создание модератора |
| PATCH | /api/staff/accounts/:id | Только администратор; disabled: boolean для модератора |
| GET | /api/staff/lessons | Администратор или модератор; материалы с ключами ответов для редактора |
| POST | /api/staff/lessons | Администратор или модератор; новый урок |
| PUT | /api/staff/lessons/:id | Администратор или модератор; полная запись с ожидаемой version |

Описание структуры — [управление обучением](learning-management.md), типы — [learning.ts](https://github.com/KkeepSilent/disser/blob/main/src/lib/learning.ts).

## Известные ограничения

S8: один RPC реализован; локальные сетевые задержки до Сеула нестабильны, порог 800 мс проверяется отдельно после деплоя рядом с БД. S0: торговый API общий, персональной авторизации нет. [Безопасность](auth.md).

