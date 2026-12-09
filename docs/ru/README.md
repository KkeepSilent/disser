---
title: Документация TradeMind Education
lang: ru
permalink: /docs/ru/
---

# Документация TradeMind Education

TradeMind Education — учебный симулятор с виртуальным балансом, случайным живым рынком и журналом сделок.

## Оглавление

- [Документы](#документы)
- [Карта проекта](#карта-проекта)
- [Известные ограничения](#известные-ограничения)

## Документы

| Документ | Содержание |
|---|---|
| [README](README.md) | Карта проекта |
| [getting-started](getting-started.md) | Установка, env, Supabase и запуск |
| [architecture](architecture.md) | Слои, файлы и потоки запросов |
| [database](database.md) | Таблицы, RPC и миграции |
| [api](api.md) | HTTP-методы и примеры |
| [auth](auth.md) | Вход, сессии и кабинет сотрудников |
| [market-data](market-data.md) | Серверный случайный путь, тики и свечи |
| [simulator](simulator.md) | Сценарии, сделки и наставник |
| [chart](chart.md) | Свечи, объём, оси и стопы |
| [deployment](deployment.md) | Сборка и развёртывание |
| [troubleshooting](troubleshooting.md) | Диагностика сбоев |
| [glossary](glossary.md) | Термины |
| [Управление обучением](learning-management.md) | Роли, кабинет, редактор, тесты и прогресс |
| [roadmap](roadmap.md) | План до мая 2027 |

### Language / Язык

- [English](../en/README.md)
- [Русский](README.md)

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

S0/S12: общий счёт, глобальные пауза и скорость; стопы исполняются при запросах. Дальнейшие задачи — [roadmap](roadmap.md).

