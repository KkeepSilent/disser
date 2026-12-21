---
layout: default
title: Документация TradeMind Education
lang: ru
permalink: /
---

<!-- Generated from docs/ru/README.md; run node scripts/prepare-pages.mjs after updating it. -->

# Документация TradeMind Education

TradeMind Education — учебный симулятор с виртуальным балансом, случайным живым рынком и журналом сделок.

## Оглавление

- [Документы](#документы)
- [Карта проекта](#карта-проекта)
- [Известные ограничения](#известные-ограничения)

## Документы

| Документ | Содержание |
|---|---|
| [README](index.md) | Карта проекта |
| [getting-started](docs/ru/getting-started.md) | Установка, env, Supabase и запуск |
| [architecture](docs/ru/architecture.md) | Слои, файлы и потоки запросов |
| [database](docs/ru/database.md) | Таблицы, RPC и миграции |
| [api](docs/ru/api.md) | HTTP-методы и примеры |
| [auth](docs/ru/auth.md) | Вход, сессии и кабинет сотрудников |
| [Личный кабинет](docs/ru/account.md) | S35–S39: статистика, достижения, награды, курсы и настройки |
| [Роли и турниры](docs/ru/staff-tournaments.md) | S40–S46: сотрудники, поддержка, рейтинг, турниры, оформление |
| [market-data](docs/ru/market-data.md) | Серверный случайный путь, тики и свечи |
| [simulator](docs/ru/simulator.md) | Сценарии, сделки и наставник |
| [chart](docs/ru/chart.md) | Свечи, объём, оси и стопы |
| [deployment](docs/ru/deployment.md) | Сборка и развёртывание |
| [troubleshooting](docs/ru/troubleshooting.md) | Диагностика сбоев |
| [glossary](docs/ru/glossary.md) | Термины |
| [Управление обучением](docs/ru/learning-management.md) | Роли, кабинет, редактор, тесты и прогресс |
| [Казахский язык](docs/ru/kazakh-language.md) | Что переведено, что нет, казахская версия уроков |
| [roadmap](docs/ru/roadmap.md) | План до мая 2027 |

### Language / Язык

- [English](en/index.md)
- [Русский](index.md)

## Карта проекта

~~~mermaid
flowchart LR
    A["src/app: страницы и API"] --> B["src/components: интерфейс"]
    A --> C["src/lib/server: авторизация и данные"]
    B --> D["src/lib: модели и правила"]
    B --> E["src/data: сценарии и уроки"]
    C --> F["Supabase: таблицы и RPC"]
~~~

## Известные ограничения

S0/S12: общий счёт, глобальные пауза и скорость; стопы исполняются при запросах. Дальнейшие задачи — [roadmap](docs/ru/roadmap.md).



## Обновление 14 декабря 2026

Маршрут ограничен виртуальными криптовалютными позициями BTC/ETH/SOL и управлением риском. Рынок синтетический, торговля реальными активами отсутствует. Сначала начальный тест, затем урок, тест урока и практика, после всех этапов — итоговый тест.

- [Управление обучением](docs/ru/learning-management.md)
- [Выполнение S14–S34 и следующие задачи](docs/ru/implementation-2026-12-14.md)

Матрица полноты: файлы — [архитектура](docs/ru/architecture.md), все Route Handlers — [API](docs/ru/api.md), таблицы/RPC — [БД](docs/ru/database.md), env/команды — [запуск](docs/ru/getting-started.md), сценарии/формулы/наставник — [симулятор](docs/ru/simulator.md).
