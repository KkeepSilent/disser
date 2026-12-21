---
title: Kazakh language
lang: en
permalink: /docs/en/kazakh-language/
---

# Kazakh language

The interface supports Russian, Kazakh and English. The flag button opens a native language list; the choice is stored in `localStorage` (`trademind-language`), and on first visit a `kk-*` browser language selects Kazakh.

## Contents

- [Translated](#translated)
- [Still in Russian](#still-in-russian)
- [Kazakh lesson versions](#kazakh-lesson-versions)
- [Code](#code)

## Translated

- All 699 interface dictionary strings (`src/lib/translations-kk.ts`).
- Built-in quizzes and review texts (`src/lib/assessment.ts`, `src/lib/remediation.ts`).
- Privacy, terms, cookie and data-source pages; getting started, contact, glossary and the error page.
- Dates and numbers use the `kk-KZ` locale.

## Still in Russian

Lessons created in the admin panel (`course_lessons` in Supabase), tournament/class/organization names, and Supabase email templates. When Kazakh text is missing, the Russian version is shown.

## Kazakh lesson versions

A Kazakh lesson version is optional and lives in the same `course_lessons` row (`content.kk` plus `kk` in questions, options and explanations); no migration is needed. In the lesson editor's "Қазақша" tab, staff can machine-translate from the original language, fill it manually or remove it. If present, it must be complete, including the quiz. Kazakh support by the configured free translation provider has not been verified in production.

## Code

`pick(value, language)` in `src/lib/translations.ts` selects `{ ru, en, kk? }` text with a Russian fallback. `scripts/kazakh.test.mjs` fails when a new interface string has no Kazakh translation. The translation should be proofread by a native speaker, and legal texts by a lawyer.
