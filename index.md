---
layout: default
title: Документация TradeMind Education
lang: ru
permalink: /
---

<!-- Generated from docs/ru/README.md; run cargo run --bin prepare-pages after updating it. -->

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
| [market-data](docs/ru/market-data.md) | Серверный случайный путь, тики и свечи |
| [simulator](docs/ru/simulator.md) | Сценарии, сделки и наставник |
| [chart](docs/ru/chart.md) | Свечи, объём, оси и стопы |
| [deployment](docs/ru/deployment.md) | Сборка и развёртывание |
| [troubleshooting](docs/ru/troubleshooting.md) | Диагностика сбоев |
| [glossary](docs/ru/glossary.md) | Термины |
| [Управление обучением](docs/ru/learning-management.md) | Роли, кабинет, редактор, тесты и прогресс |
| [roadmap](docs/ru/roadmap.md) | План до мая 2027 |

### Language / Язык

- [English](en/index.md)
- [Русский](index.md)

## Карта проекта

~~~mermaid
flowchart LR
    A["src/routes: страницы и API"] --> B["src/pages.rs, src/admin.rs: HTML"]
    A --> C["src/auth.rs, src/db.rs: доступ и данные"]
    B --> D["src/chart.rs, src/mentor.rs: график и правила"]
    A --> E["src/market.rs, src/learning.rs: рынок и уроки"]
    C --> F["Supabase: таблицы и RPC"]
~~~

## Известные ограничения

S0/S12: общий счёт, глобальные пауза и скорость; стопы исполняются при запросах. Дальнейшие задачи — [roadmap](docs/ru/roadmap.md).
