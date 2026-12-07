# HTTP API

Справочник 12 HTTP-методов в 7 Route Handlers. Все торговые суммы вычисляет Postgres.

## Оглавление

- [Доступ и ошибки](#доступ-и-ошибки)
- [Маршруты](#маршруты)
- [Live-ответ](#live-ответ)
- [Примеры](#примеры)
- [Известные ограничения](#известные-ограничения)

## Доступ и ошибки

Демо-маршруты публичны. Управление пользователями требует `x-admin-key`. Ошибка — объект `{"error":"…"}`. 400 означает валидацию, 403 — отсутствие административного доступа, 409 — конфликт состояния/цены/капитала, 500 — серверную ошибку, 503 — отсутствующее окружение Supabase. Текущие обработчики: [src/app/api](../src/app/api).

## Маршруты

| Метод | Путь | Вход | Успех |
|---|---|---|---|
| GET | `/api/market/live` | Query: scenario_id, необязательный session_id | 200 live-состояние |
| POST | `/api/market/live` | scenario_id, session_id, action: pause/resume/speed; для speed candle_ticks: 1/3/5/15 | 200 live-состояние |
| GET | `/api/trades` | Query как у live; scenario_id обязателен | 200 тот же live-ответ |
| POST | `/api/trades` | scenario_id, session_id, side: buy/sell, quantity, stop_loss или null, expected_price | 201 live-состояние + trade |
| POST | `/api/trades/:id/close` | scenario_id, session_id | 200 live-состояние + trade |
| POST | `/api/simulations/restart` | scenario_id, session_id | 200 новый сеанс; старые позиции закрыты |
| POST | `/api/demo/reset` | Заголовок x-admin-key | 200 `{ok:true,balance}` |
| GET | `/api/demo/reset` | Authorization: Bearer CRON_SECRET | 200 `{ok:true,balance}` |
| GET | `/api/users` | x-admin-key | 200 `{users:[…]}` |
| POST | `/api/users` | x-admin-key; username, password, role, balance | 201 `{user:…}` |
| PATCH | `/api/users/:id` | x-admin-key; необязательные username, password, role, balance | 200 `{user:…}` |
| DELETE | `/api/users/:id` | x-admin-key | 200 `{ok:true}` |

`/api/auth/*`, `/api/market/candles`, `/api/simulations/advance` отсутствуют. Пользователь и актив из запроса не принимаются: демо-имя берётся из окружения, актив — из конфигурации сценария. Ценовые пути и seed в JSON запроса не принимаются.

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

## Известные ограничения

S8: один RPC реализован; локальные сетевые задержки до Сеула нестабильны, порог 800 мс проверяется отдельно после деплоя рядом с БД. S0: торговый API общий, персональной авторизации нет. [Безопасность](auth.md).
