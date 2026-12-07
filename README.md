# TradeMind Education

Учебный тренажёр: случайный живой рынок, японские свечи, виртуальные сделки, Supabase и наставник.
Next.js 15 · React 19 · TypeScript · Tailwind 3 · Recharts. Демо без входа, один общий счёт.

## Быстрый старт

1. Откройте корень `disser`, установите Node 24.
2. Выполните `corepack pnpm install --frozen-lockfile` (pnpm 12.18.0).
3. Настройте `.env.local` по `.env.example`, серверные ключи не публикуйте.
4. Новый Supabase: выполните `supabase-schema.sql`. Существующий: только отсутствующие миграции.
5. Выполните `corepack pnpm dev` и откройте http://127.0.0.1:3000.

## Документы

| Документ | Содержание |
|---|---|
| [Индекс](docs/README.md) | Все руководства |
| [Старт](docs/getting-started.md) | Окружение и команды |
| [Архитектура](docs/architecture.md) | Компоненты и потоки |
| [API](docs/api.md) / [БД](docs/database.md) | Контракты и транзакции |
| [Рынок](docs/market-data.md) / [График](docs/chart.md) | Тики, свечи, защита будущего |
| [Симулятор](docs/simulator.md) / [Доступ](docs/auth.md) | Сделки, наставник, админка |
| [Деплой](docs/deployment.md) | Vercel и ограничения |
| [Диагностика](docs/troubleshooting.md) | Ошибки и проверка |
| [Roadmap](docs/roadmap.md) | Следующие этапы |

Проверка: `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm build`.
Тесты: `node --test scripts/price-path.test.mjs`, `supabase/tests/live-market.sql` (SQL Editor).

## Известные ограничения

Общие баланс, позиции, пауза и скорость. Стопы обрабатываются при запросах с проверкой пропущенных тиков.
Нет equity, полноценной маржи, комиссий, сохранения фидбека и прогресса уроков. Цены демонстрационные.
