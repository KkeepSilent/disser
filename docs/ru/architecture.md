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
    N->>D: get_learning_live_state, action buy или sell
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
| [src/app/api/demo/reset/route.ts](../../src/app/api/demo/reset/route.ts) | Route Handler; контракт в [API](api.md) |
| [src/app/api/market/live/route.ts](../../src/app/api/market/live/route.ts) | Route Handler; контракт в [API](api.md) |
| [src/app/api/simulations/restart/route.ts](../../src/app/api/simulations/restart/route.ts) | Route Handler; контракт в [API](api.md) |
| [src/app/api/trades/route.ts](../../src/app/api/trades/route.ts) | Route Handler; контракт в [API](api.md) |
| [src/app/api/trades/[id]/close/route.ts](../../src/app/api/trades/%5Bid%5D/close/route.ts) | Route Handler; контракт в [API](api.md) |
| [src/app/api/users/route.ts](../../src/app/api/users/route.ts) | Route Handler; контракт в [API](api.md) |
| [src/app/api/users/[id]/route.ts](../../src/app/api/users/%5Bid%5D/route.ts) | Route Handler; контракт в [API](api.md) |
| [src/app/error.tsx](../../src/app/error.tsx) | Граница ошибки и повторная попытка |
| [src/app/globals.css](../../src/app/globals.css) | Глобальные стили и Tailwind |
| [src/app/icon.svg](../../src/app/icon.svg) | Иконка сайта |
| [src/app/layout.tsx](../../src/app/layout.tsx) | Корневая разметка, язык и metadata |
| [src/app/not-found.tsx](../../src/app/not-found.tsx) | Страница 404 |
| [src/app/page.tsx](../../src/app/page.tsx) | Главная: проверка сессии и TradeApp |
| [src/app/robots.ts](../../src/app/robots.ts) | Правила индексации |
| [src/components/LessonList.tsx](../../src/components/LessonList.tsx) | Карточки учебного маршрута |
| [src/components/MentorPanel.tsx](../../src/components/MentorPanel.tsx) | Обратная связь и доступная шкала риска |
| [src/components/Simulator.tsx](../../src/components/Simulator.tsx) | Опрос, свечной график, сделки и журнал |
| [src/components/TradeApp.tsx](../../src/components/TradeApp.tsx) | Оболочка, баланс, накопление фидбека, демо-сброс |
| [src/data/lessons.ts](../../src/data/lessons.ts) | Четыре учебных модуля |
| [src/data/scenarios.ts](../../src/data/scenarios.ts) | Вероятностные параметры трёх рынков |
| [src/lib/format-money.ts](../../src/lib/format-money.ts) | Совместимый реэкспорт форматтера |
| [src/lib/format.ts](../../src/lib/format.ts) | Деньги, проценты и знаковый P&L |
| [src/lib/mentor.ts](../../src/lib/mentor.ts) | Правила учебного риска |
| [src/lib/server/auth.ts](../../src/lib/server/auth.ts) | Пользовательские сессии, роли и cron |
| [src/lib/server/live-market.ts](../../src/lib/server/live-market.ts) | Валидация API и единственный live RPC |
| [src/lib/server/market-data.ts](../../src/lib/server/market-data.ts) | Разбор исторического снимка; не источник live |
| [src/lib/server/price-path.ts](../../src/lib/server/price-path.ts) | Криптографический генератор пути и объёма |
| [src/lib/server/supabase-admin.ts](../../src/lib/server/supabase-admin.ts) | Серверный клиент Supabase |
| [src/lib/types.ts](../../src/lib/types.ts) | Общие модели |
| [src/components/LanguageProvider.tsx](../../src/components/LanguageProvider.tsx) | Язык RU/EN, локальная настройка и формат чисел |
| [src/lib/translations.ts](../../src/lib/translations.ts) | Словарь интерфейса и сообщений наставника |
| [src/data/lesson-materials.ts](../../src/data/lesson-materials.ts) | Четыре лекции на двух языках, примеры и упражнения |

## Управление обучением

Новые страницы `/obuchenie`, `/admin`, `/admin/login` используют отдельные API `/api/lessons*` и `/api/staff/*`. Пароли и сессии сотрудников отделены от демо-счёта. Материалы, вопросы и прогресс находятся в Supabase. Контракты и файлы — [управление обучением](learning-management.md).

## Известные ограничения

S13/S12.11: один active-цикл на сценарий для каждого аккаунта; вкладки одного аккаунта используют общий рынок. S12.9: нет постоянного фонового сервиса; catch-up выполняется при запросе. [Развёртывание](deployment.md).


## Архитектура S14–S34

Содержание: [учебный поток](#учебный-поток), [все-файлы](#все-файлы).

### Учебный поток

`get_learning_live_state` оборачивает авторизованный live RPC: проверяет учебные условия, вызывает денежную транзакцию, отмечает практику. Один сетевой вызов к Postgres сохраняется. Внутренние вызовы SQL-функций дополнительными HTTP-запросами не являются.

`src/middleware.ts` отсекает отсутствие cookie; её содержимое обязательно проверяет сервер/БД. Счётчик лимита торгового API встроен в live RPC, вход/контакт используют атомарный отдельный счётчик. Ошибки клиентского рендера перехватываются границами; необязательная телеметрия идёт через собственный API к Sentry.

```mermaid
flowchart LR
  Pre[Начальный тест] --> Lesson[Открытый урок]
  Lesson --> Quiz[Серверная оценка]
  Quiz -->|Ошибка| Review[Повторение]
  Review --> Quiz
  Quiz -->|Пройден| Practice[План и сделка]
  Practice --> Next[Следующий этап]
  Next --> Final[Итоговый тест и метрики]
```

### Все файлы

Инвентаризация фактических файлов src/ на 14.12.2026 (проект вырос относительно исходных 12 файлов):

| Файл | Ответственность |
|---|---|
| [src/app/admin/error.tsx](../../src/app/admin/error.tsx) | Маршрут, metadata или оболочка Next.js |
| [src/app/admin/loading.tsx](../../src/app/admin/loading.tsx) | Маршрут, metadata или оболочка Next.js |
| [src/app/admin/login/page.tsx](../../src/app/admin/login/page.tsx) | Маршрут, metadata или оболочка Next.js |
| [src/app/admin/page.tsx](../../src/app/admin/page.tsx) | Маршрут, metadata или оболочка Next.js |
| [src/app/api/auth/login/route.ts](../../src/app/api/auth/login/route.ts) | HTTP-контракт и серверная авторизация |
| [src/app/api/auth/logout/route.ts](../../src/app/api/auth/logout/route.ts) | HTTP-контракт и серверная авторизация |
| [src/app/api/auth/me/route.ts](../../src/app/api/auth/me/route.ts) | HTTP-контракт и серверная авторизация |
| [src/app/api/auth/signup/route.ts](../../src/app/api/auth/signup/route.ts) | Самостоятельная регистрация учебного аккаунта |
| [src/app/api/contact/route.ts](../../src/app/api/contact/route.ts) | HTTP-контракт и серверная авторизация |
| [src/app/api/demo/reset/route.ts](../../src/app/api/demo/reset/route.ts) | HTTP-контракт и серверная авторизация |
| [src/app/api/learning/assessment/route.ts](../../src/app/api/learning/assessment/route.ts) | HTTP-контракт и серверная авторизация |
| [src/app/api/learning/remediation/route.ts](../../src/app/api/learning/remediation/route.ts) | HTTP-контракт и серверная авторизация |
| [src/app/api/lessons/route.ts](../../src/app/api/lessons/route.ts) | HTTP-контракт и серверная авторизация |
| [src/app/api/lessons/[id]/attempts/route.ts](../../src/app/api/lessons/%5Bid%5D/attempts/route.ts) | HTTP-контракт и серверная авторизация |
| [src/app/api/lessons/[id]/progress/route.ts](../../src/app/api/lessons/%5Bid%5D/progress/route.ts) | HTTP-контракт и серверная авторизация |
| [src/app/api/market/live/route.ts](../../src/app/api/market/live/route.ts) | HTTP-контракт и серверная авторизация |
| [src/app/api/simulations/restart/route.ts](../../src/app/api/simulations/restart/route.ts) | HTTP-контракт и серверная авторизация |
| [src/app/api/staff/accounts/route.ts](../../src/app/api/staff/accounts/route.ts) | HTTP-контракт и серверная авторизация |
| [src/app/api/staff/accounts/[id]/route.ts](../../src/app/api/staff/accounts/%5Bid%5D/route.ts) | HTTP-контракт и серверная авторизация |
| [src/app/api/staff/learning-results/route.ts](../../src/app/api/staff/learning-results/route.ts) | HTTP-контракт и серверная авторизация |
| [src/app/api/staff/lessons/route.ts](../../src/app/api/staff/lessons/route.ts) | HTTP-контракт и серверная авторизация |
| [src/app/api/staff/lessons/translate/route.ts](../../src/app/api/staff/lessons/translate/route.ts) | HTTP-контракт и серверная авторизация |
| [src/app/api/staff/lessons/[id]/route.ts](../../src/app/api/staff/lessons/%5Bid%5D/route.ts) | HTTP-контракт и серверная авторизация |
| [src/app/api/staff/login/route.ts](../../src/app/api/staff/login/route.ts) | HTTP-контракт и серверная авторизация |
| [src/app/api/staff/logout/route.ts](../../src/app/api/staff/logout/route.ts) | HTTP-контракт и серверная авторизация |
| [src/app/api/staff/password/route.ts](../../src/app/api/staff/password/route.ts) | HTTP-контракт и серверная авторизация |
| [src/app/api/telemetry/route.ts](../../src/app/api/telemetry/route.ts) | HTTP-контракт и серверная авторизация |
| [src/app/api/trades/route.ts](../../src/app/api/trades/route.ts) | HTTP-контракт и серверная авторизация |
| [src/app/api/trades/[id]/close/route.ts](../../src/app/api/trades/%5Bid%5D/close/route.ts) | HTTP-контракт и серверная авторизация |
| [src/app/api/users/route.ts](../../src/app/api/users/route.ts) | HTTP-контракт и серверная авторизация |
| [src/app/api/users/[id]/route.ts](../../src/app/api/users/%5Bid%5D/route.ts) | HTTP-контракт и серверная авторизация |
| [src/app/auth/signin/page.tsx](../../src/app/auth/signin/page.tsx) | Маршрут, metadata или оболочка Next.js |
| [src/app/auth/signup/page.tsx](../../src/app/auth/signup/page.tsx) | Маршрут, metadata или оболочка Next.js |
| [src/app/contact/page.tsx](../../src/app/contact/page.tsx) | Маршрут, metadata или оболочка Next.js |
| [src/app/cookies/page.tsx](../../src/app/cookies/page.tsx) | Публичная политика cookie, таблицы хранения и metadata |
| [src/app/data-sources/page.tsx](../../src/app/data-sources/page.tsx) | Маршрут, metadata или оболочка Next.js |
| [src/app/demo/page.tsx](../../src/app/demo/page.tsx) | Маршрут, metadata или оболочка Next.js |
| [src/app/error.tsx](../../src/app/error.tsx) | Маршрут, metadata или оболочка Next.js |
| [src/app/globals.css](../../src/app/globals.css) | Маршрут, metadata или оболочка Next.js |
| [src/app/layout.tsx](../../src/app/layout.tsx) | Маршрут, metadata или оболочка Next.js |
| [src/app/loading.tsx](../../src/app/loading.tsx) | Маршрут, metadata или оболочка Next.js |
| [src/app/login/page.tsx](../../src/app/login/page.tsx) | Маршрут, metadata или оболочка Next.js |
| [src/app/not-found.tsx](../../src/app/not-found.tsx) | Маршрут, metadata или оболочка Next.js |
| [src/app/obuchenie/error.tsx](../../src/app/obuchenie/error.tsx) | Маршрут, metadata или оболочка Next.js |
| [src/app/obuchenie/loading.tsx](../../src/app/obuchenie/loading.tsx) | Маршрут, metadata или оболочка Next.js |
| [src/app/obuchenie/page.tsx](../../src/app/obuchenie/page.tsx) | Маршрут, metadata или оболочка Next.js |
| [src/app/opengraph-image.tsx](../../src/app/opengraph-image.tsx) | Маршрут, metadata или оболочка Next.js |
| [src/app/page.tsx](../../src/app/page.tsx) | Маршрут, metadata или оболочка Next.js |
| [src/app/privacy/page.tsx](../../src/app/privacy/page.tsx) | Маршрут, metadata или оболочка Next.js |
| [src/app/robots.ts](../../src/app/robots.ts) | Маршрут, metadata или оболочка Next.js |
| [src/app/simulator/page.tsx](../../src/app/simulator/page.tsx) | Маршрут, metadata или оболочка Next.js |
| [src/app/sitemap.ts](../../src/app/sitemap.ts) | Маршрут, metadata или оболочка Next.js |
| [src/app/terms/page.tsx](../../src/app/terms/page.tsx) | Маршрут, metadata или оболочка Next.js |
| [src/components/AdaptiveReview.tsx](../../src/components/AdaptiveReview.tsx) | Интерфейс и взаимодействие |
| [src/components/AppHeader.tsx](../../src/components/AppHeader.tsx) | Интерфейс и взаимодействие |
| [src/components/AppInstallation.tsx](../../src/components/AppInstallation.tsx) | Регистрация service worker без кнопки установки |
| [src/components/AppNavigation.tsx](../../src/components/AppNavigation.tsx) | Интерфейс и взаимодействие |
| [src/components/AssessmentPanel.tsx](../../src/components/AssessmentPanel.tsx) | Интерфейс и взаимодействие |
| [src/components/ContactDetails.tsx](../../src/components/ContactDetails.tsx) | Контакт автора по email и форма обращений |
| [src/components/ContactMessageForm.tsx](../../src/components/ContactMessageForm.tsx) | Сохранение обращения для администратора |
| [src/components/SignupForm.tsx](../../src/components/SignupForm.tsx) | Форма регистрации RU/EN |
| [src/components/ContactInbox.tsx](../../src/components/ContactInbox.tsx) | Интерфейс и взаимодействие |
| [src/components/CookieBanner.tsx](../../src/components/CookieBanner.tsx) | Интерфейс и взаимодействие |
| [src/components/CourseLessonList.tsx](../../src/components/CourseLessonList.tsx) | Интерфейс и взаимодействие |
| [src/components/DemoExperience.tsx](../../src/components/DemoExperience.tsx) | Интерфейс и взаимодействие |
| [src/components/ErrorMonitoring.tsx](../../src/components/ErrorMonitoring.tsx) | Интерфейс и взаимодействие |
| [src/components/GettingStarted.tsx](../../src/components/GettingStarted.tsx) | Интерфейс и взаимодействие |
| [src/components/LanguageProvider.tsx](../../src/components/LanguageProvider.tsx) | Интерфейс и взаимодействие |
| [src/components/LanguageToggle.tsx](../../src/components/LanguageToggle.tsx) | Интерфейс и взаимодействие |
| [src/components/LearningPage.tsx](../../src/components/LearningPage.tsx) | Интерфейс и взаимодействие |
| [src/components/LessonDialog.tsx](../../src/components/LessonDialog.tsx) | Интерфейс и взаимодействие |
| [src/components/LessonEditor.tsx](../../src/components/LessonEditor.tsx) | Интерфейс и взаимодействие |
| [src/components/LessonList.tsx](../../src/components/LessonList.tsx) | Интерфейс и взаимодействие |
| [src/components/LoginForm.tsx](../../src/components/LoginForm.tsx) | Интерфейс и взаимодействие |
| [src/components/MentorPanel.tsx](../../src/components/MentorPanel.tsx) | Интерфейс и взаимодействие |
| [src/components/PublicInformation.tsx](../../src/components/PublicInformation.tsx) | Интерфейс и взаимодействие |
| [src/components/Simulator.tsx](../../src/components/Simulator.tsx) | Интерфейс и взаимодействие |
| [src/components/SimulatorBoundary.tsx](../../src/components/SimulatorBoundary.tsx) | Интерфейс и взаимодействие |
| [src/components/SiteFooter.tsx](../../src/components/SiteFooter.tsx) | Интерфейс и взаимодействие |
| [src/components/StaffDashboard.tsx](../../src/components/StaffDashboard.tsx) | Интерфейс и взаимодействие |
| [src/components/StaffLogin.tsx](../../src/components/StaffLogin.tsx) | Интерфейс и взаимодействие |
| [src/components/StaffPasswordForm.tsx](../../src/components/StaffPasswordForm.tsx) | Интерфейс и взаимодействие |
| [src/components/StaffSessionControls.tsx](../../src/components/StaffSessionControls.tsx) | Интерфейс и взаимодействие |
| [src/components/ThemeToggle.tsx](../../src/components/ThemeToggle.tsx) | Интерфейс и взаимодействие |
| [src/components/TradeApp.tsx](../../src/components/TradeApp.tsx) | Интерфейс и взаимодействие |
| [src/components/TradingChart.tsx](../../src/components/TradingChart.tsx) | Интерфейс и взаимодействие |
| [src/components/TradingTerms.tsx](../../src/components/TradingTerms.tsx) | Интерфейс и взаимодействие |
| [src/data/lesson-materials.ts](../../src/data/lesson-materials.ts) | Исходные учебные материалы или параметры |
| [src/data/lessons.ts](../../src/data/lessons.ts) | Исходные учебные материалы или параметры |
| [src/data/quiz-seed.ts](../../src/data/quiz-seed.ts) | Исходные учебные материалы или параметры |
| [src/data/scenarios.ts](../../src/data/scenarios.ts) | Исходные учебные материалы или параметры |
| [src/instrumentation.ts](../../src/instrumentation.ts) | Маршрут, metadata или оболочка Next.js |
| [src/lib/assessment.ts](../../src/lib/assessment.ts) | Типы и общие правила |
| [src/lib/chart-viewport.ts](../../src/lib/chart-viewport.ts) | Типы и общие правила |
| [src/lib/chart.ts](../../src/lib/chart.ts) | Типы и общие правила |
| [src/lib/format-money.ts](../../src/lib/format-money.ts) | Типы и общие правила |
| [src/lib/format.ts](../../src/lib/format.ts) | Типы и общие правила |
| [src/lib/learning.ts](../../src/lib/learning.ts) | Типы и общие правила |
| [src/lib/registration.ts](../../src/lib/registration.ts) | Валидация данных регистрации |
| [src/lib/legal-content.ts](../../src/lib/legal-content.ts) | Условия, конфиденциальность и cookie на двух языках |
| [src/lib/public-contact.ts](../../src/lib/public-contact.ts) | Общий контактный email и mailto-ссылка |
| [src/lib/lesson-translation.ts](../../src/lib/lesson-translation.ts) | Типы и общие правила |
| [src/lib/mentor.ts](../../src/lib/mentor.ts) | Типы и общие правила |
| [src/lib/remediation.ts](../../src/lib/remediation.ts) | Типы и общие правила |
| [src/lib/sentry.ts](../../src/lib/sentry.ts) | Типы и общие правила |
| [src/lib/server/auth.ts](../../src/lib/server/auth.ts) | Серверная логика, БД или проверка доступа |
| [src/lib/server/course.ts](../../src/lib/server/course.ts) | Серверная логика, БД или проверка доступа |
| [src/lib/server/live-market.ts](../../src/lib/server/live-market.ts) | Серверная логика, БД или проверка доступа |
| [src/lib/server/market-data.ts](../../src/lib/server/market-data.ts) | Серверная логика, БД или проверка доступа |
| [src/lib/server/price-path.ts](../../src/lib/server/price-path.ts) | Серверная логика, БД или проверка доступа |
| [src/lib/server/rate-limit.ts](../../src/lib/server/rate-limit.ts) | Серверная логика, БД или проверка доступа |
| [src/lib/server/remediation.ts](../../src/lib/server/remediation.ts) | Серверная логика, БД или проверка доступа |
| [src/lib/server/staff-auth.ts](../../src/lib/server/staff-auth.ts) | Серверная логика, БД или проверка доступа |
| [src/lib/server/staff-password.ts](../../src/lib/server/staff-password.ts) | Серверная логика, БД или проверка доступа |
| [src/lib/server/supabase-admin.ts](../../src/lib/server/supabase-admin.ts) | Серверная логика, БД или проверка доступа |
| [src/lib/server/translate-lesson.ts](../../src/lib/server/translate-lesson.ts) | Серверная логика, БД или проверка доступа |
| [src/lib/site.ts](../../src/lib/site.ts) | Типы и общие правила |
| [src/lib/translations.ts](../../src/lib/translations.ts) | Типы и общие правила |
| [src/lib/types.ts](../../src/lib/types.ts) | Типы и общие правила |
| [src/middleware.ts](../../src/middleware.ts) | Маршрут, metadata или оболочка Next.js |

S20/S29: мониторинг требует DSN; фонового исполнения нет. Общий учебный аккаунт смешивает результаты. Каталог файлов фиксирует состояние на дату, не заменяет документацию API.
