# Архитектура

Один сервер на Rust (Axum) отдаёт HTML-страницы и JSON API. Состояние рынка и денег находится в Supabase; сервер обращается к нему через PostgREST с секретным ключом.

## Оглавление

- [Слои](#слои)
- [Открытие сделки](#открытие-сделки)
- [Опрос](#опрос)
- [Модули](#модули)
- [Тесты](#тесты)
- [Известные ограничения](#известные-ограничения)

## Слои

```mermaid
flowchart LR
    Browser["Браузер: HTML + app.js"] --> Pages["Axum: страницы и формы (maud)"]
    Browser --> Api["Axum: JSON API"]
    Pages --> Api
    Api --> Generator["HMAC-SHA-256: случайный путь"]
    Api --> DB["Supabase: один live RPC"]
    Generator --> DB
    DB --> Projection["Только прошлое, цена, баланс, журнал"]
    Projection --> Chart["SVG-график и HTML-фрагменты"]
    Chart --> Browser
```

Страницы рендерятся на сервере. Браузер не обращается к Supabase напрямую; секретный ключ есть только у сервера. Главная проверяет пользовательскую сессию и без неё перенаправляет на `/login`. Вход, обучение, тесты и кабинет управления работают обычными HTML-формами, без JavaScript.

## Открытие сделки

```mermaid
sequenceDiagram
    participant B as Браузер
    participant R as Rust-сервер
    participant D as Postgres
    B->>R: POST /ui/simulator (или /api/trades), expected_price
    R->>D: get_authenticated_live_state, action buy или sell
    D->>D: FOR UPDATE пользователя и сессии
    D->>D: Пропущенные тики и стопы
    D->>D: Проверка цены, размера и капитала
    D->>D: Сделка и баланс одной транзакцией
    D-->>R: Безопасная проекция live
    R->>R: Наставник, SVG-график, журнал
    R-->>B: JSON с HTML-фрагментами (201 или ошибка)
```

## Опрос

Раз в секунду [app.js](https://github.com/KkeepSilent/disser/blob/main/assets/app.js) отправляет `POST /ui/simulator`. Сервер делает один RPC и возвращает готовые фрагменты: график, статус, журнал, а также баланс и размер позиции по умолчанию. Начальная инициализация выполняется этим же вызовом; при запросе с `session_id` новый путь не генерируется. Если сброс удалил активный цикл, ответ содержит `needs_initialization`, и следующий опрос создаёт новый путь.

Клиент держит не больше одного опроса одновременно, не опрашивает во время действия пользователя и повторяет запрос при возвращении на вкладку. Поля ввода не перерисовываются, поэтому опрос не сбивает набор текста.

## Модули

| Файл | Ответственность |
|---|---|
| [src/main.rs](https://github.com/KkeepSilent/disser/blob/main/src/main.rs) | Запуск сервера, команда `bootstrap-admin` |
| [src/lib.rs](https://github.com/KkeepSilent/disser/blob/main/src/lib.rs) | Сборка маршрутов, заголовки безопасности, статические файлы |
| [src/routes/api.rs](https://github.com/KkeepSilent/disser/blob/main/src/routes/api.rs) | JSON API; контракт в [API](api.md) |
| [src/routes/ui.rs](https://github.com/KkeepSilent/disser/blob/main/src/routes/ui.rs) | Страницы, HTML-формы, фрагменты симулятора |
| [src/pages.rs](https://github.com/KkeepSilent/disser/blob/main/src/pages.rs) | Разметка страниц: вход, симулятор, обучение, 404 |
| [src/admin.rs](https://github.com/KkeepSilent/disser/blob/main/src/admin.rs) | Кабинет управления и редактор уроков |
| [src/chart.rs](https://github.com/KkeepSilent/disser/blob/main/src/chart.rs) | Шкала цены и SVG-график свечей с объёмом |
| [src/market.rs](https://github.com/KkeepSilent/disser/blob/main/src/market.rs) | Сценарии, генератор пути, вызов live RPC |
| [src/mentor.rs](https://github.com/KkeepSilent/disser/blob/main/src/mentor.rs) | Правила учебного риска |
| [src/auth.rs](https://github.com/KkeepSilent/disser/blob/main/src/auth.rs) | Сессии пользователей и сотрудников, scrypt, демо-счёт |
| [src/learning.rs](https://github.com/KkeepSilent/disser/blob/main/src/learning.rs) | Модель урока, валидация, скрытие ответов |
| [src/db.rs](https://github.com/KkeepSilent/disser/blob/main/src/db.rs) | Клиент PostgREST |
| [src/web.rs](https://github.com/KkeepSilent/disser/blob/main/src/web.rs) | Ошибки API, cookie, проверка Origin |
| [src/i18n.rs](https://github.com/KkeepSilent/disser/blob/main/src/i18n.rs) | Перевод RU/EN и формат чисел |
| [src/tools.rs](https://github.com/KkeepSilent/disser/blob/main/src/tools.rs) | Первый администратор, подготовка GitHub Pages |
| [assets/](https://github.com/KkeepSilent/disser/tree/main/assets) | Стили, клиентский скрипт, иконка, словарь переводов |

## Управление обучением

Страницы `/obuchenie`, `/admin`, `/admin/login` используют те же функции, что и API `/api/lessons*` и `/api/staff/*`. Пароли и сессии сотрудников отделены от демо-счёта. Материалы, вопросы и прогресс находятся в Supabase. Подробности — [управление обучением](learning-management.md).

## Тесты

| Набор | Что проверяет |
|---|---|
| Модульные тесты в `src/` | Форматирование, шкала графика, наставник, валидация уроков, scrypt, Origin |
| `tests/api.rs` | Все JSON-маршруты против имитации PostgREST: роли, CSRF, ошибки базы, коды ответов |
| `tests/pages.rs` | Страницы, формы, фрагменты симулятора, языки, редактор уроков |
| `tests/node_parity.rs` | Совпадение генератора цен и хешей паролей с прежней реализацией на Node.js |
| `tests/binary.rs` | Запуск сервера, остановка по SIGINT, `bootstrap-admin`, `prepare-pages` |

CI запускает `cargo fmt`, `clippy` и тесты, а также проверяет 100% покрытия строк через `cargo tarpaulin`.

## Известные ограничения

S13/S12.11: один active-цикл на сценарий для каждого аккаунта; вкладки одного аккаунта используют общий рынок. S12.9: нет постоянного фонового процесса; catch-up выполняется при запросе. [Развёртывание](deployment.md).
