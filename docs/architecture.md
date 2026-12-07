# Архитектура

Next.js App Router объединяет UI и серверные API. Состояние рынка и денег находится в Supabase.

## Оглавление

- [Слои](#слои)
- [Открытие сделки](#открытие-сделки)
- [Опрос](#опрос)
- [Файлы](#файлы)
- [Известные ограничения](#известные-ограничения)

## Слои

```mermaid
flowchart LR
    Browser["React: Simulator, TradeApp"] --> API["Next.js Route Handlers"]
    API --> Generator["Node crypto: случайный путь"]
    API --> DB["Supabase: один live RPC"]
    Generator --> DB
    DB --> Projection["Только прошлое, цена, баланс, журнал"]
    Projection --> Browser
```

Серверные модули помечены `server-only`. Браузер не обращается к таблицам Supabase напрямую. Главная проверяет пользовательскую сессию и без неё перенаправляет на /login. Привилегированный ключ используется только на сервере.

## Открытие сделки

```mermaid
sequenceDiagram
    participant B as Браузер
    participant N as Next.js
    participant D as Postgres
    B->>N: POST /api/trades, expected_price
    N->>D: get_authenticated_live_state, action buy или sell
    D->>D: FOR UPDATE пользователя и сессии
    D->>D: Пропущенные тики и стопы
    D->>D: Проверка цены, размера и капитала
    D->>D: Сделка и баланс одной транзакцией
    D-->>N: Безопасная проекция live
    N-->>B: 201 или ошибка
```

## Опрос

Раз в секунду один GET вызывает один RPC: пользователя, текущую сессию, часы, обработку стопов, OHLCV и баланс сервер читает внутри Postgres. Начальная инициализация также выполняется этим вызовом. При запросе с session_id новый путь не генерируется. Если сброс удалил активный цикл, следующий опрос повторяет инициализацию.

Клиент ограничивает запросы одним выполняющимся опросом, отменяет запрос при смене сценария и перед изменением состояния, очищает interval на размонтировании. Ответы упорядочены по серверному snapshot_at; старый ответ не заменяет свежий. При возвращении вкладки выполняется дополнительная попытка опроса.

## Файлы

| Файл | Ответственность |
|---|---|
| [src/app/api/demo/reset/route.ts](../src/app/api/demo/reset/route.ts) | Route Handler; контракт в [API](api.md) |
| [src/app/api/market/live/route.ts](../src/app/api/market/live/route.ts) | Route Handler; контракт в [API](api.md) |
| [src/app/api/simulations/restart/route.ts](../src/app/api/simulations/restart/route.ts) | Route Handler; контракт в [API](api.md) |
| [src/app/api/trades/route.ts](../src/app/api/trades/route.ts) | Route Handler; контракт в [API](api.md) |
| [src/app/api/trades/[id]/close/route.ts](../src/app/api/trades/%5Bid%5D/close/route.ts) | Route Handler; контракт в [API](api.md) |
| [src/app/api/users/route.ts](../src/app/api/users/route.ts) | Route Handler; контракт в [API](api.md) |
| [src/app/api/users/[id]/route.ts](../src/app/api/users/%5Bid%5D/route.ts) | Route Handler; контракт в [API](api.md) |
| [src/app/error.tsx](../src/app/error.tsx) | Граница ошибки и повторная попытка |
| [src/app/globals.css](../src/app/globals.css) | Глобальные стили и Tailwind |
| [src/app/icon.svg](../src/app/icon.svg) | Иконка сайта |
| [src/app/layout.tsx](../src/app/layout.tsx) | Корневая разметка, язык и metadata |
| [src/app/not-found.tsx](../src/app/not-found.tsx) | Страница 404 |
| [src/app/page.tsx](../src/app/page.tsx) | Главная: демо-пользователь и TradeApp |
| [src/app/robots.ts](../src/app/robots.ts) | Правила индексации |
| [src/components/LessonList.tsx](../src/components/LessonList.tsx) | Карточки учебного маршрута |
| [src/components/MentorPanel.tsx](../src/components/MentorPanel.tsx) | Обратная связь и доступная шкала риска |
| [src/components/Simulator.tsx](../src/components/Simulator.tsx) | Опрос, свечной график, сделки и журнал |
| [src/components/TradeApp.tsx](../src/components/TradeApp.tsx) | Оболочка, баланс, накопление фидбека, демо-сброс |
| [src/data/lessons.ts](../src/data/lessons.ts) | Четыре учебных модуля |
| [src/data/scenarios.ts](../src/data/scenarios.ts) | Вероятностные параметры трёх рынков |
| [src/lib/format-money.ts](../src/lib/format-money.ts) | Совместимый реэкспорт форматтера |
| [src/lib/format.ts](../src/lib/format.ts) | Деньги, проценты и знаковый P&L |
| [src/lib/mentor.ts](../src/lib/mentor.ts) | Правила учебного риска |
| [src/lib/server/auth.ts](../src/lib/server/auth.ts) | Создание демо, проверка admin/cron ключей, API-ошибки |
| [src/lib/server/live-market.ts](../src/lib/server/live-market.ts) | Валидация API и единственный live RPC |
| [src/lib/server/market-data.ts](../src/lib/server/market-data.ts) | Разбор исторического снимка; не источник live |
| [src/lib/server/price-path.ts](../src/lib/server/price-path.ts) | Криптографический генератор пути и объёма |
| [src/lib/server/supabase-admin.ts](../src/lib/server/supabase-admin.ts) | Серверный клиент Supabase |
| [src/lib/types.ts](../src/lib/types.ts) | Общие модели |
| [src/components/LanguageProvider.tsx](../src/components/LanguageProvider.tsx) | Язык RU/EN, локальная настройка и формат чисел |
| [src/lib/translations.ts](../src/lib/translations.ts) | Словарь интерфейса и сообщений наставника |
| [src/data/lesson-materials.ts](../src/data/lesson-materials.ts) | Четыре лекции на двух языках, примеры и упражнения |

## Управление обучением

Новые страницы `/obuchenie`, `/admin`, `/admin/login` используют отдельные API `/api/lessons*` и `/api/staff/*`. Пароли и сессии сотрудников отделены от демо-счёта. Материалы, вопросы и прогресс находятся в Supabase. Контракты и файлы — [управление обучением](learning-management.md).

## Известные ограничения

S13/S12.11: один active-цикл на сценарий для каждого аккаунта; вкладки одного аккаунта используют общий рынок. S12.9: нет постоянного фонового сервиса; catch-up выполняется при запросе. [Развёртывание](deployment.md).
