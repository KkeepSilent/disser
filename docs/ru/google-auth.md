# Вход через Google

Кнопка «Войти через Google» есть на страницах `/login` и `/auth/signup`. Отдельной регистрации нет: при первом входе через Google учебный аккаунт создаётся автоматически (баланс $25 000, роль user). Повторные входы открывают тот же аккаунт. Подтверждать email не нужно — Google уже подтвердил адрес.

## Оглавление

- [Как это работает](#как-это-работает)
- [Что осталось сделать](#что-осталось-сделать)
- [Шаг 1. Google Cloud](#шаг-1-google-cloud)
- [Шаг 2. Supabase](#шаг-2-supabase)
- [Шаг 3. Миграция базы](#шаг-3-миграция-базы)
- [Шаг 4. Vercel](#шаг-4-vercel)
- [Шаг 5. Проверка](#шаг-5-проверка)
- [Ошибки](#ошибки)
- [Ограничения](#ограничения)

## Как это работает

```mermaid
sequenceDiagram
    participant B as Браузер
    participant S as Сайт (Next.js)
    participant A as Supabase Auth
    participant G as Google
    B->>S: GET /api/auth/google
    S->>S: PKCE: verifier в httpOnly-cookie на 10 минут
    S-->>B: 303 на Supabase /auth/v1/authorize
    B->>A: provider=google, code_challenge
    A->>G: Вход и согласие
    G-->>A: Профиль (email, имя)
    A-->>B: 303 на /api/auth/google/callback?code=...
    B->>S: code + cookie с verifier
    S->>A: POST /auth/v1/token?grant_type=pkce
    A-->>S: Пользователь Supabase
    S->>A: Выход из сессии Supabase
    S->>S: RPC create_oauth_session: аккаунт при первом входе + сессия сайта
    S-->>B: 303 на /, httpOnly-cookie trademind_user
```

| Файл | Назначение |
|---|---|
| [src/app/api/auth/google/route.ts](../../src/app/api/auth/google/route.ts) | Старт входа: проверка настроек, лимит, PKCE, переход к Supabase |
| [src/app/api/auth/google/callback/route.ts](../../src/app/api/auth/google/callback/route.ts) | Возврат от Supabase: обмен кода, создание сессии сайта |
| [src/lib/server/google-auth.ts](../../src/lib/server/google-auth.ts) | Запросы к Supabase Auth и вызов RPC |
| [src/lib/oauth.ts](../../src/lib/oauth.ts), [oauth-errors.ts](../../src/lib/oauth-errors.ts) | PKCE, адреса, разбор ответа, тексты ошибок |
| [src/components/GoogleSignInButton.tsx](../../src/components/GoogleSignInButton.tsx) | Кнопка на входе и регистрации |
| [20261215120000_google_oauth_accounts.sql](../../supabase/migrations/20261215120000_google_oauth_accounts.sql) | Триггер пропускает Google-пользователей, `create_oauth_session` |

Безопасность:

- Код Google привязан к браузеру через PKCE: verifier хранится только в httpOnly-cookie. Чужой код, подброшенный по ссылке, обменять нельзя.
- Сессия Supabase сразу закрывается. Сайт хранит только свою httpOnly-сессию `trademind_user`, как при входе по паролю. Токены Supabase не попадают в браузер и localStorage.
- Аккаунт создаётся только для пользователя, у которого в Supabase есть подтверждённая Google-идентичность. Роль и баланс не берутся из данных Google.
- Новые аккаунты через Google входят в тот же лимит, что и email-регистрация: не больше 10 в сутки с одного IP.
- Если email Google совпадает с уже подтверждённым email-аккаунтом, Supabase связывает их, и человек попадает в свой прежний аккаунт с балансом и историей.

Логин нового аккаунта берётся из адреса Google: `anna.smith@gmail.com` → `annasmith`. Если имя занято, добавляется суффикс (`annasmith-5ae0f`); для коротких и нелатинских адресов — `ab-user` или `google-user`.

## Что осталось сделать

Код готов, но вход заработает только после настройки. Без неё кнопка возвращает на `/login` с сообщением «Вход через Google пока не настроен» — сайт ничего не ломает.

| # | Где | Что сделать | Кто |
|---|---|---|---|
| 1 | Google Cloud Console | Создать OAuth-клиент, получить Client ID и Client Secret | Владелец Google-аккаунта проекта |
| 2 | Supabase → Authentication → Providers → Google | Включить Google, вставить Client ID и Client Secret | Владелец Supabase-проекта |
| 3 | Supabase → Authentication → URL Configuration | Добавить адреса возврата сайта | Владелец Supabase-проекта |
| 4 | Supabase → SQL Editor | Применить миграцию `20261215120000_google_oauth_accounts.sql` | Владелец Supabase-проекта |
| 5 | Vercel → Settings → Environment Variables | Проверить `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` и `SUPABASE_URL` | Владелец Vercel-проекта |
| 6 | Google Cloud → OAuth consent screen | Опубликовать приложение (выйти из режима Testing) | Владелец Google-аккаунта проекта |

Новых переменных окружения нет. Client Secret хранится только в Supabase — не в коде, не в Vercel и не в переписке.

## Шаг 1. Google Cloud

1. Откройте [console.cloud.google.com](https://console.cloud.google.com/) и создайте проект, например `TradeMind Education` (или выберите существующий).
2. **APIs & Services → OAuth consent screen** (в новой консоли: **Google Auth Platform → Branding**):
   - User type: **External**;
   - App name: `TradeMind Education`;
   - User support email и Developer contact: ваш email;
   - App domain: адрес сайта, ссылки на `/privacy` и `/terms` (например `https://disser-omega.vercel.app/privacy`);
   - Authorized domains: домен сайта (`disser-omega.vercel.app`) и `supabase.co`;
   - Scopes (**Data Access**): `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`. Других не нужно.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID** (или **Google Auth Platform → Clients → Create client**):
   - Application type: **Web application**;
   - Name: `TradeMind Supabase`;
   - Authorized JavaScript origins: адрес сайта (`https://disser-omega.vercel.app`) и для локальной разработки `http://localhost:3000`;
   - **Authorized redirect URIs: `https://<project-ref>.supabase.co/auth/v1/callback`**. Это адрес Supabase, а не сайта. Точное значение показано в Supabase на странице провайдера Google (поле «Callback URL (for OAuth)»).
4. Скопируйте **Client ID** и **Client Secret**.

Пока приложение в режиме **Testing**, войти смогут только адреса из списка **Test users** (до 100). Для всех пользователей нажмите **Publish app** (**Audience → Publish**). Для scopes `email` и `profile` проверка Google обычно не требуется.

## Шаг 2. Supabase

1. **Authentication → Sign In / Providers → Google**: включите **Enable Sign in with Google**, вставьте **Client ID** и **Client Secret**, сохраните.
2. **Authentication → URL Configuration → Redirect URLs** — добавьте адреса возврата на сайт:
   - `https://disser-omega.vercel.app/api/auth/google/callback` (или ваш production-домен);
   - `http://localhost:3000/api/auth/google/callback`;
   - `http://127.0.0.1:3000/api/auth/google/callback`.

   Адрес должен совпадать полностью. Если его нет в списке, Supabase вернёт пользователя на Site URL без кода, и сайт покажет «Не удалось войти через Google».
3. Оставьте включённым **Confirm email** для email-регистрации — Google-вход его не затрагивает.
4. По желанию: **Authentication → Sign In / Providers → Allow manual linking** не нужен; автоматическое связывание по подтверждённому email Supabase выполняет сам.

## Шаг 3. Миграция базы

В **SQL Editor** выполните содержимое [20261215120000_google_oauth_accounts.sql](../../supabase/migrations/20261215120000_google_oauth_accounts.sql). Миграция:

- меняет триггер `accept_email_signup`: Google-пользователи создаются в `auth.users` без билета email-регистрации (раньше триггер отклонял их, и Supabase отвечал «Database error saving new user»);
- добавляет `create_oauth_session`, доступную только service_role.

Без миграции вход через Google завершится ошибкой «Не удалось войти через Google». Миграция проверена на PostgreSQL 16 с полной схемой: блокировка email-регистрации без билета сохраняется, повторный вход не создаёт второй аккаунт, занятые имена получают суффикс, лимит в 10 аккаунтов в сутки срабатывает на 11-м.

## Шаг 4. Vercel

Новых переменных нет. Проверьте, что в **Settings → Environment Variables** (Production) заданы:

| Переменная | Значение |
|---|---|
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key из Supabase → Project Settings → API Keys (или `NEXT_PUBLIC_SUPABASE_ANON_KEY`) |
| `SUPABASE_SECRET_KEY` | Secret key (уже используется сайтом) |

После слияния PR Vercel пересоберёт сайт автоматически.

## Шаг 5. Проверка

- [ ] На `/login` нажмите «Войти через Google», выберите аккаунт, согласитесь. Вас вернёт на главную уже под новым логином.
- [ ] В Supabase → Table Editor → `app_users` появилась строка с `auth_user_id` и балансом 25000.
- [ ] Выйдите и войдите через Google снова — тот же аккаунт, сделки на месте.
- [ ] Нажмите «Отмена» на экране Google — `/login` покажет «Вход через Google отменён».
- [ ] Войдите через Google с email уже подтверждённого email-аккаунта — откроется прежний аккаунт.
- [ ] Модульные тесты: `node --test scripts/google-auth.test.mjs`.

## Ошибки

| Сообщение на `/login` | Причина | Что проверить |
|---|---|---|
| Вход через Google пока не настроен | Провайдер Google выключен в Supabase или нет `SUPABASE_URL` / publishable key | Шаг 2.1, шаг 4 |
| Вход через Google отменён | Пользователь нажал «Отмена» у Google | — |
| Сеанс входа через Google истёк | Прошло больше 10 минут, cookie удалена или код уже использован | Повторить вход |
| Не удалось войти через Google | Нет миграции, адрес возврата не в Redirect URLs, Google-аккаунт заблокирован в Supabase | Шаги 2.2 и 3, логи Vercel |
| Слишком много запросов | Больше 10 попыток в минуту или 10 новых аккаунтов в сутки с IP | Подождать |
| Ошибка Google `redirect_uri_mismatch` | В Google не указан `https://<ref>.supabase.co/auth/v1/callback` | Шаг 1.3 |
| Ошибка Google `access_denied` / «приложение не проверено» | Приложение в режиме Testing, адреса нет в Test users | Шаг 1, Publish app |

## Ограничения

- У Google-аккаунта нет пароля сайта: вход по логину и паролю для него не работает, только кнопкой Google.
- Логин создаётся автоматически; смена логина пока не предусмотрена.
- Учебный класс за одним IP может создать не больше 10 новых аккаунтов в сутки (общий лимит с email-регистрацией).
- Политика данных дополнена: при входе через Google сайт получает email, имя и идентификатор аккаунта Google.

Источники: [Supabase: Login with Google](https://supabase.com/docs/guides/auth/social-login/auth-google), [Supabase: PKCE flow](https://supabase.com/docs/guides/auth/sessions/pkce-flow), [Supabase: Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls), [Google: OAuth 2.0 для веб-приложений](https://developers.google.com/identity/protocols/oauth2/web-server).
