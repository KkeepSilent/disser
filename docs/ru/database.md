# База данных

Полная схема — [supabase-schema.sql](https://github.com/KkeepSilent/disser/blob/main/supabase-schema.sql), обновления — [migrations](https://github.com/KkeepSilent/disser/tree/main/supabase/migrations).

## Оглавление

- [Модель](#модель)
- [Таблицы](#таблицы)
- [Функции](#функции)
- [Атомарность и доступ](#атомарность-и-доступ)
- [Миграции](#миграции)
- [Известные ограничения](#известные-ограничения)

## Модель

```mermaid
erDiagram
    app_users ||--o{ app_sessions : legacy
    app_users ||--o{ simulation_sessions : owns
    app_users ||--o{ trades : owns
    simulation_sessions ||--o{ trades : contains
```

## Таблицы

| Таблица | Основные поля и ограничения |
|---|---|
| app_users | UUID, уникальный username, bcrypt password_hash, role user/admin, неотрицательный balance numeric(18,2), created_at, updated_at, demo_reset_at |
| app_sessions | UUID, user_id с каскадом, уникальный token_hash, expires_at; используется S13: SHA-256 токена, TTL 7 дней и скользящее продление |
| simulation_sessions | user_id, scenario_id, starting_balance/current_balance, status active/closed/completed, даты; один active на пользователя и сценарий |
| trades | user_id, session_id, scenario_id, asset_symbol, side, положительные entry_price/quantity, stop_loss, risk_percent, status open/closed/cancelled, exit_price, realized_pnl, entry_candle_index, даты |

| Поле live-сессии | Назначение |
|---|---|
| price_path / volume_path jsonb | Полный серверный путь из 1800 цен и объёмов, клиентам запрещён |
| path_started_at | Начало рыночных часов |
| path_paused_at / path_paused_seconds | Текущая пауза и накопленные секунды numeric с дробной частью |
| candle_ticks | 1, 3, 5 или 15 тиков в свече |
| candle_segments | История границ группировки: start_tick, start_index, candle_ticks |
| last_processed_tick | Последний проверенный на стопы тик |
| candles / current_candle_index / market_source | Исторические поля сохранены; новый источник random, индекс отражает текущую свечу |

## Функции

| RPC / функция | Использование |
|---|---|
| set_app_user_password(text,text,numeric,text) | Сид владельцем проекта; устанавливает bcrypt и баланс |
| authenticate_app_user(text,text) | Исторический парольный вход; приложение не вызывает |
| create_app_user(text,text,numeric,text) | Создание пользователя администратором и начальное создание демо |
| update_app_user(uuid,text,text,numeric,text) | Изменение переданных полей пользователя |
| place_trade(uuid,uuid,text,text,text,numeric,numeric,numeric,integer) | Историческое открытие по свечному снимку; HTTP API больше не вызывает |
| close_trade(uuid,uuid,numeric) | Внутреннее атомарное закрытие и P&L, вызывается live-функциями |
| advance_simulation_session(uuid,uuid,integer) | Исторический шаг, не вызывается |
| advance_simulation_session_atomic(uuid,uuid) | Исторический шаг со стопами, не вызывается |
| restart_simulation_session(uuid,uuid), вариант с jsonb/text | Исторический рестарт снимка, не вызывается |
| reset_demo_account(uuid,numeric) | Отмена открытых сделок, закрытие сессий, баланс и demo_reset_at |
| live_tick(session,timestamptz) | Индекс по серверным часам с учётом пауз, внутренний helper |
| process_live_session(uuid,uuid,timestamptz) | Блокировка и последовательная обработка пропущенных тиков/стопов |
| get_live_state(text,text,jsonb,jsonb,numeric,text,uuid,integer,text,numeric,numeric,numeric,uuid) | Один RPC для чтения, pause/resume/speed, buy/sell/close/restart; возвращает только безопасную проекцию состояния |

Имя демо-пользователя берётся из серверного env и передаётся параметром RPC. Не используется `current_setting('app.demo_username')`: настройки соединения не сохраняются между REST-запросами. Отдельный `get_trades_dashboard` не нужен: S8 закрывает тот же `get_live_state`.

## Атомарность и доступ

Каждое live-действие блокирует строку `app_users` через `for update`, затем сессию. Обработка пропущенных стопов, проверка цены/капитала, сделка и баланс находятся в одной транзакции. Одновременные посетители сериализуются на общем счёте. Ошибка откатывает весь вызов. Время live-операции берётся после получения блокировки.

RLS включена. У anon/authenticated нет прямого доступа к таблицам и прикладным RPC. `get_live_state` доступен только service_role, внутренние helpers — владельцу функции. SECURITY DEFINER использует пустой search_path и полные имена таблиц. Серверный ключ не передаётся браузеру.

## Миграции

Применяйте отсутствующие файлы по имени. Обновление S12 завершает старые active-сессии и закрывает их позиции по последнему close сохранённого снимка, не удаляя историю. Затем добавляет live-функции. Последующие миграции уточняют ссылку на balance и расчёт индексов/общего числа свечей после смены скорости. Полная схема уже содержит исправленную функцию.

[SQL-проверка](https://github.com/KkeepSilent/disser/blob/main/supabase/tests/live-market.sql) создаёт изолированного тестового пользователя внутри транзакции и завершает её rollback. Проверяет пропущенный стоп, деньги, валидацию, свежесть, рестарт, паузу, группировку свечей, конец пути и закрытый RPC.

## Таблицы обучения и сотрудников

| Таблица | Назначение |
|---|---|
| staff_accounts | Единственный администратор и модераторы, scrypt-хэш пароля, disabled |
| staff_sessions | Хэш токена сотрудника, срок 8 часов, каскад при удалении сотрудника |
| staff_login_limits | Атомарный счётчик попыток входа на 15 минут |
| course_lessons | Материал RU/EN, тест JSONB, опубликованность, version, редактор |
| course_progress | Текущее чтение и результат по хэшу браузера и уроку |
| course_attempts | История попыток с версией материала, ответами и оценкой |

RLS включён, anon/authenticated не имеют прямых прав. Сервер использует service_role. Функции staff_login_guard, valid_course_quiz, submit_course_quiz работают как security invoker и не доступны публичным ролям. Версия и вопросы проверяются в транзакции submit_course_quiz. Подробности — [управление обучением](learning-management.md).

## Пользовательские сессии S13

login_app_session проверяет bcrypt и создаёт сессию. get_app_session читает пользователя и при необходимости продлевает TTL. get_authenticated_live_state проверяет сессию и рынок одним сетевым RPC. logout_app_sessions отзывает текущие пользовательский и служебный токены. Все новые функции доступны только service_role. Seed обновляет пароль edu, сохраняя баланс и сделки.

## Известные ограничения

S13: app_sessions используется для входа пользователей. В существующем проекте могут остаться исторические users/lessons/learning_modules/user_progress/ai_feedback; свежая схема их не создаёт. S12: пути конечные, автоматического фонового обработчика нет. [Развёртывание](deployment.md).

