# База данных

Снимок схемы — [supabase-schema.sql](../../supabase-schema.sql), обновления — [migrations](https://github.com/KkeepSilent/disser/tree/main/supabase/migrations). Для чистой установки используйте генератор из раздела «Миграции».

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
| google_signup_requests | Хэш одноразового разрешения завершить Google-регистрацию, auth_user_id с каскадом, TTL 10 минут; доступ только service_role |
| user_stats | Агрегаты собственных сделок и обучения, последний активный день UTC |
| user_achievements | user_id + achievement_id — уникальное достижение, дата получения |
| user_streak | Текущая и лучшая серия, последний активный день UTC |
| user_daily_rewards | user_id + reward_key — уникальная награда; day_number задан только для дней 1/7/30; семь косметических наград без денежного начисления |
| user_preferences | Валюта отображения, тема, период статистики и интервал опроса; enum CHECK, user_id с каскадом |
| tournaments | Название, event_date по UTC, created_by сотрудника; RLS, только service_role |
| tournament_registrations | Уникальная пара tournament_id + user_id, каскадное удаление; RLS, только service_role |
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

Текущий пользователь определяется в авторизованной обёртке RPC по хэшу токена сессии, а не по DEMO_USERNAME или user_id из тела. Имя из env используется только при целевом демо-сбросе. Отдельный get_trades_dashboard не нужен: S8 закрывает live RPC.

## Атомарность и доступ

Каждое live-действие блокирует строку `app_users` через `for update`, затем сессию. Обработка пропущенных стопов, проверка цены/капитала, сделка и баланс находятся в одной транзакции. Одновременные посетители сериализуются на общем счёте. Ошибка откатывает весь вызов. Время live-операции берётся после получения блокировки.

RLS включена. У anon/authenticated нет прямого доступа к таблицам и прикладным RPC. `get_live_state` доступен только service_role, внутренние helpers — владельцу функции. SECURITY DEFINER использует пустой search_path и полные имена таблиц. Серверный ключ не передаётся браузеру.

## Миграции

Применяйте отсутствующие файлы по имени. Обновление S12 завершает старые active-сессии и закрывает их позиции по последнему close сохранённого снимка, не удаляя историю. Затем добавляет live-функции. Последующие миграции уточняют ссылку на balance и расчёт индексов/общего числа свечей после смены скорости. Полная схема уже содержит исправленную функцию.

[SQL-проверка](../../supabase/tests/live-market.sql) создаёт изолированного тестового пользователя внутри транзакции и завершает её rollback. Проверяет пропущенный стоп, деньги, валидацию, свежесть, рестарт, паузу, группировку свечей, конец пути и закрытый RPC.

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



## Схема S14–S30 на 14 декабря 2026

Содержание: [таблицы](#новые-таблицы), [функции](#сигнатуры-функций), [миграции](#миграции-и-права).

### Новые таблицы

| Таблица/поля | Назначение |
|---|---|
| request_rate_limits | SHA-256 ключ адреса/области, окно и число запросов |
| contact_messages | Форма связи, processed, expires_at (30 дней) |
| course_identity_claims | Однократный перенос старого браузерного прогресса |
| course_progress.practice_completed_at | Зачёт практики текущей версии |
| course_remediation | Снимки адаптивных заданий, ответы и оценка |
| learning_assessments | pre/post, шесть вопросов, ответы, результат и метрики |
| trades.lesson_id / lesson_version / entry_reason | Связь сделки с учебной практикой |
| trades.execution_model / quoted_entry_price / quoted_exit_price | Версия исполнения и средние цены до издержек |
| trades.fee_entry / fee_exit / gross_pnl / spread_bps / slippage_*_bps | Издержки и валовой результат |

### Сигнатуры функций

Справочник объявлений из полного SQL; повторные CREATE OR REPLACE сведены к последнему объявлению. Внутренние функции не являются публичным API.

| Функция | Параметры |
|---|---|
| `set_app_user_password` | `p_username text, p_password text, p_balance numeric default 0, p_role text default 'user'` |
| `authenticate_app_user` | `p_username text, p_password text` |
| `create_app_user` | `p_username text, p_password text, p_balance numeric, p_role text` |
| `update_app_user` | `p_user_id uuid, p_username text default null, p_password text default null, p_balance numeric default null, p_role text default null` |
| `place_trade` | `p_user_id uuid, p_session_id uuid, p_scenario_id text, p_asset text, p_side text, p_entry numeric, p_quantity numeric, p_stop numeric, p_candle_index integer` |
| `advance_simulation_session` | `p_user_id uuid, p_session_id uuid, p_last_candle_index integer` |
| `restart_simulation_session` | `p_user_id uuid, p_session_id uuid, p_candles jsonb, p_market_source text` |
| `close_trade` | `p_user_id uuid,p_trade_id uuid,p_exit numeric` |
| `advance_simulation_session_atomic` | `p_user_id uuid, p_session_id uuid` |
| `reset_demo_account` | `p_user_id uuid, p_balance numeric` |
| `live_tick` | `p_session public.simulation_sessions, p_now timestamptz` |
| `process_live_session` | `p_user_id uuid, p_session_id uuid, p_now timestamptz` |
| `get_live_state` | `p_username text, p_scenario_id text, p_prices jsonb default null, p_volumes jsonb default null, p_initial_balance numeric default 25000, p_action text default 'get', p_session_id uuid default null, p_candle_ticks integer default null, p_asset text default null, p_quantity numeric default null, p_stop numeric default null, p_expected_price numeric default null, p_trade_id uuid default null` |
| `staff_login_guard` | `p_key_hash text` |
| `valid_course_quiz` | `p_quiz jsonb` |
| `submit_course_quiz` | `p_learner_hash text,p_lesson_id uuid,p_version integer,p_answers jsonb` |
| `login_app_session` | `p_username text,p_password text,p_token_hash text,p_source_hash text` |
| `get_app_session` | `p_token_hash text,p_renew boolean default false` |
| `get_authenticated_live_state` | `p_token_hash text,p_scenario_id text,p_prices jsonb default null,p_volumes jsonb default null, p_action text default 'get',p_session_id uuid default null,p_candle_ticks integer default null, p_asset text default null,p_quantity numeric default null,p_stop numeric default null, p_expected_price numeric default null,p_trade_id uuid default null,p_rate_key text default null` |
| `logout_app_sessions` | `p_app_token_hash text,p_staff_token_hash text` |
| `create_staff_session` | `p_staff_id uuid, p_password_hash text, p_token_hash text` |
| `change_staff_password` | `p_token_hash text, p_expected_hash text, p_new_hash text` |
| `take_request_slot` | `p_key text,p_limit integer,p_seconds integer default 60` |
| `claim_course_progress` | `p_user_id uuid,p_legacy_hash text` |
| `can_access_course_lesson` | `p_user_id uuid,p_lesson_id uuid` |
| `invalidate_course_practice` | `` |
| `get_learning_live_state` | `p_token_hash text,p_scenario_id text,p_prices jsonb default null,p_volumes jsonb default null, p_action text default 'get',p_session_id uuid default null,p_candle_ticks integer default null, p_asset text default null,p_quantity numeric default null,p_stop numeric default null, p_expected_price numeric default null,p_trade_id uuid default null,p_rate_key text default null, p_lesson_id uuid default null,p_entry_reason text default null` |
| `grade_learning_answers` | `p_quiz jsonb,p_answers jsonb` |
| `submit_course_remediation` | `p_user_id uuid,p_id uuid,p_answers jsonb` |
| `get_learning_assessment` | `p_user_id uuid,p_kind text,p_questions jsonb` |
| `submit_learning_assessment` | `p_user_id uuid,p_kind text,p_answers jsonb` |

get_authenticated_live_state_core — переименованная базовая авторизованная функция; get_learning_live_state оборачивает её проверками курса. place_trade — прежний сценарный механизм; активные сделки выполняет get_live_state через обёртки.

### Миграции и права

Миграция `20261214225813_verified_email_accounts.sql` переводит новую регистрацию на Supabase Auth с подтверждением email. app_users.auth_user_id связан с auth.users; старый edu остаётся без этой связи. Таблица email_signup_tickets закрыта RLS и правами, хранит хэш одноразового разрешения на 10 минут. reserve_email_signup проверяет имя и квоты; триггер accept_email_signup атомарно создаёт профиль с ролью user и балансом 25000 и потребляет разрешение. Прямое создание Auth-пользователя без разрешения отклоняется. create_verified_email_session выдаёт семидневную учебную сессию только после подтверждения email, get_app_session учитывает блокировку Auth-аккаунта. Старый register_app_session удалён. Полная схема включает последовательность миграций; [настройка отправки](email-auth.md).

**Новая пустая БД:** из корня того checkout, который будет развёрнут, запустите `node scripts/prepare-schema.mjs --output marketlab-install.sql`. Выполните полученный SQL один раз в SQL Editor новой Supabase БД (или `psql -v ON_ERROR_STOP=1 -1 -f marketlab-install.sql` с подключением к новой БД). Затем seed-editor и seed-learning. Генератор не подключается к Supabase, не читает ключи и не выполняет DDL; он создаёт новый UTF-8 файл (если файл уже существует, выберите другое имя).

Снимок зафиксирован по `20261222152805` включительно: Telegram, ограничение минимальной покупки Storage и отдельные классные кошельки/позиции уже входят в него. [Манифест](../../supabase/schema-snapshot.json) фиксирует имена и хеши всех миграций на этой границе; три последних изменения включены в снимок дословно. Генератор добавляет все более новые миграции строго по timestamp, ровно один раз, и останавливается при изменении истории, вставке задним числом или нарушении границы. Не выполняйте миграции, уже включённые в сгенерированный SQL, повторно. Новые миграции должны иметь timestamp новее снимка; исторические миграции не переписывать.

**Действующая БД:** полный снимок и сгенерированный SQL здесь не запускать. Перед развёртыванием определите применённые миграции по журналу деплоя/миграций (ручное выполнение SQL Editor не регистрирует их автоматически); сверяйте неизвестное состояние с каталогом БД, не угадывайте и не отмечайте миграции как применённые без проверки. Применяйте только отсутствующие миграции по имени/возрастанию timestamp, сначала к копии тестовой БД. Для БД на версии `20261220212043` недостающие файлы: `20261221000100_telegram_link.sql`, `20261222000100_storage_minimum.sql`, `20261222152805_isolated_class_practice.sql`, затем более новые. Сохраните резервную копию и журнал применённых версий.

**Регрессия перед развёртыванием:** выполните `node --test scripts/schema-bootstrap.test.mjs` (без БД); на одноразовой локальной или staging БД выполните [bootstrap-schema.sql](../../supabase/tests/bootstrap-schema.sql) один раз после новой установки и один раз после обновления копии предыдущей версии. Тест использует фиктивные данные и транзакцию с rollback; проверяет серверную роль, auth, отсутствие доступа `anon`/`authenticated`, обучение/торговлю класса, изоляцию личных и соседних классов, минимальную сумму Storage и повтор запроса, одноразовую Telegram-привязку. Тест SQL проверяет БД, а не HTTP delivery, Supabase Auth email/OAuth или Telegram webhook; отдельно выполните интеграционные проверки на staging.

Новые таблицы имеют RLS без anon/authenticated-политик. SECURITY DEFINER функции с пустым search_path, EXECUTE отозван у PUBLIC/anon/authenticated и выдан service_role; проверки пользователя выполняются в SQL/Route Handler. Не открывайте таблицы анонимному ключу для исправления 401.

S28: старые сделки помечены legacy, им не начисляются новые комиссии задним числом. Сброс/удаление пользователя каскадно удаляет его связанные записи согласно FK; наследуемые course_progress/course_attempts используют хэш и требуют отдельной целевой очистки. S30: публичные ответы не содержат ключей оценки.
