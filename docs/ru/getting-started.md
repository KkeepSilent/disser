# Быстрый старт

Локальный запуск TradeMind Education (версия на Rust).

## Оглавление

- [Подготовка](#подготовка)
- [Окружение](#окружение)
- [Команды](#команды)
- [Управление уроками](#управление-уроками)
- [Проверка](#проверка)
- [Известные ограничения](#известные-ограничения)

## Подготовка

1. Установите Rust 1.85 или новее через [rustup](https://rustup.rs).
2. Создайте `.env.local` по [.env.example](https://github.com/KkeepSilent/disser/blob/main/.env.example). Существующий файл с ключами не перезаписывайте.
3. В новом Supabase-проекте выполните [supabase-schema.sql](https://github.com/KkeepSilent/disser/blob/main/supabase-schema.sql) в SQL Editor. В существующем примените только отсутствующие [миграции](https://github.com/KkeepSilent/disser/tree/main/supabase/migrations) по имени, по возрастанию. Схема базы не изменилась: Rust-версия работает с той же базой, что и прежняя.
4. Полная схема создаёт `edu` / `123` с bcrypt-хэшем. Для SQL Editor есть [seed-editor.sql](https://github.com/KkeepSilent/disser/blob/main/supabase/seed-editor.sql), для psql — [seed.sql](https://github.com/KkeepSilent/disser/blob/main/supabase/seed.sql). Оба сохраняют существующий баланс.
5. Выполните `cargo run`, откройте http://127.0.0.1:3000 и войдите под `edu` / `123`.

## Окружение

| Переменная | Назначение | Доступ |
|---|---|---|
| `SUPABASE_URL` | URL проекта `https://<ref>.supabase.co` | Сервер |
| `SUPABASE_SECRET_KEY` | Secret key для серверных запросов | Только сервер |
| `SUPABASE_SERVICE_ROLE_KEY` | Альтернатива предыдущему ключу, используется, если secret не задан | Только сервер |
| `DEMO_USERNAME` | Учебный счёт для административного/cron-сброса, по умолчанию `edu` | Сервер |
| `DEMO_BALANCE` | Начальный баланс и сумма сброса, по умолчанию 25000 | Сервер |
| `CRON_SECRET` | Bearer-ключ для `GET /api/demo/reset` | Только сервер |
| `HOST`, `PORT` | Адрес сервера, по умолчанию `127.0.0.1:3000` | Сервер |
| `RUST_LOG` | Уровень журнала, по умолчанию `info` | Сервер |

Переменные читаются из окружения, `.env.local` и `.env`.

## Команды

| Команда | Результат |
|---|---|
| `cargo run` | Разработка, порт 3000 |
| `cargo build --release` | Оптимизированная сборка `target/release/trademind` |
| `cargo run -- bootstrap-admin` | Создание первого администратора |
| `cargo run --bin prepare-pages` | Подготовка страниц GitHub Pages из `docs/*/README.md` |
| `cargo test` | Все тесты, Supabase не нужен |
| `cargo clippy --all-targets -- -D warnings` | Статический анализ |
| `cargo tarpaulin --follow-exec --exclude-files 'tests/*'` | Отчёт о покрытии |

## Управление уроками

Примените [seed-learning.sql](https://github.com/KkeepSilent/disser/blob/main/supabase/seed-learning.sql) в SQL Editor: четыре лекции RU/EN и двенадцать вопросов добавятся, существующие уроки не перезаписываются. Затем выполните `cargo run -- bootstrap-admin`. Вход сотрудников: `/admin/login`. Данные первого администратора находятся в локальном `.local/admin-credentials.json`. Подробности — [управление обучением](learning-management.md).

## Проверка

Проверьте вход `edu` / `123`, цену, паузу, Buy/Sell, сохранение сессии после перезагрузки и выход. Торговые API без cookie отвечают 401. `/api/users` без входа отвечает 401, учебному пользователю и модератору — 403. [SQL-проверка](https://github.com/KkeepSilent/disser/blob/main/supabase/tests/live-market.sql) выполняется в SQL Editor и откатывает тестовые данные через `rollback`.

## Известные ограничения

S13: вошедшие под одним edu используют один счёт; разные пользователи изолированы. S12: стопы обрабатываются при запросах; постоянного фонового процесса нет. Подробности — [deployment](deployment.md).
