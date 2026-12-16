# Вход через Google

Кнопка «Войти через Google» есть на входе и регистрации. Пользователь выбирает Google-аккаунт; вводить пароль Google на нашем сайте не требуется. Google OAuth не использует SMTP и пароль приложения Gmail.

## 1. Создать OAuth-клиент Google

1. Откройте [Google Auth Platform](https://console.cloud.google.com/auth/overview) и выберите или создайте проект для TradeMind.
2. Настройте Branding: имя TradeMind Education, контактный email и email разработчика. Для публичного проекта выберите External. Для первой проверки можно оставить Testing и добавить свои адреса в Test users.
3. Откройте Clients → Create client → Web application.
4. В Authorized JavaScript origins добавьте адреса без путей:

```text
https://disser-disser.vercel.app
http://localhost:3000
http://127.0.0.1:3000
```

5. В Authorized redirect URIs укажите callback именно Supabase:

```text
https://pvsrtkamnbfycxfizlza.supabase.co/auth/v1/callback
```

6. Сохраните Client ID и Client Secret. Secret вводится в Supabase, не в переписку и не в репозиторий. При добавлении другого production-домена обновите Google origins и Supabase Redirect URLs.

## 2. Включить провайдер в Supabase

В [Authentication → Sign In / Providers → Google](https://supabase.com/dashboard/project/pvsrtkamnbfycxfizlza/auth/providers?provider=Google):

- включите Google;
- вставьте Client ID и Client Secret созданного Web application;
- сохраните настройки;
- оставьте Skip nonce check и Allow users without an email address выключенными.

Новые переменные окружения приложения не нужны: OAuth-секрет хранится в Supabase. Для работы сервер использует существующий publishable key. Если Google выключен, кнопка показывает сообщение о незавершённой настройке и не создаёт профиль.

## 3. Разрешить возврат на наш сервер

В Supabase → Authentication → URL Configuration → Redirect URLs добавьте:

```text
https://disser-disser.vercel.app/api/auth/google/callback**
http://localhost:3000/api/auth/google/callback**
http://127.0.0.1:3000/api/auth/google/callback**
```

Завершающие ** разрешают параметр flow для защиты входа. Для домена с уже разрешённым /** отдельная строка не обязательна. Site URL для production остаётся https://disser-disser.vercel.app. Адрес Supabase /auth/v1/callback и callback приложения /api/auth/google/callback — разные этапы, не меняйте их местами.

## Что происходит с аккаунтом

POST /api/auth/google/start проверяет Origin и лимит 5/min/IP. Сервер генерирует PKCE S256 и случайное состояние, сохраняет их в httpOnly-cookie на 10 минут и возвращает URL Supabase Auth. Токены Google/Supabase в localStorage не сохраняются.

GET /api/auth/google/callback проверяет привязку к браузеру и срок состояния, обменивает одноразовый код на сервере и отзывает временную Supabase-сессию. Существующий учебный профиль получает обычную сессионную cookie и переходит на /. Новый пользователь переходит на /auth/signup/google. Произвольный next/redirect URL не принимается. Неудачный или отменённый вход возвращает понятное сообщение на /login.

RPC complete_google_login доступен только service_role и требует подтверждённую почту, незаблокированный Auth-аккаунт и реальную Google-identity с подтверждённым email. Если Supabase связал Google с существующим подтверждённым аккаунтом той же почты, используется прежний профиль, баланс и прогресс. Мы не объединяем аккаунты по имени и не используем user_metadata для ролей или денег.

Новый пользователь видит подтверждённый Google email и выбирает логин: 6–32 символа, латинские буквы, цифры, дефис или подчёркивание. Пароль Google вводить не нужно. До отправки формы учебный профиль, баланс и сессия не создаются. Временная httpOnly-cookie trademind_google_signup действует 10 минут; в таблице google_signup_requests хранится только её хэш. После регистрации или выхода разрешение удаляется.

POST /api/auth/google/signup принимает только выбранный username. Сервер получает подтверждённую личность из временного разрешения, проверяет свободный логин и создаёт роль user, виртуальный баланс 25000 и сессию одной транзакцией. Создание ограничено общими квотами 3/h и 10/24h/IP. Занятый логин можно заменить без повторного Google-входа. Разрешение одноразовое; одновременные регистрации одного Auth-пользователя сериализуются блокировкой. Повторный Google-вход в существующий профиль сразу открывает симулятор, сохраняет баланс и не расходует квоту регистрации.

Триггер разрешает Supabase Auth сначала создать Google-identity, но не создаёт учебный профиль до завершения формы регистрации. Поэтому прямой OAuth-вход в Supabase может оставить техническую запись Auth, однако не даёт баланс, торговую сессию или обход квоты профилей. Для email-регистрации обязательное одноразовое разрешение остаётся. Служебные аккаунты не меняются.

## Проверки и готовность

- node scripts/check-google-auth.mjs: PKCE S256, cookie-состояние, срок действия, CSRF, отмена и ошибки настройки. Реальное согласие Google тест не выполняет.
- scripts/check-google-database.sql: синтетические записи провайдера в транзакции с rollback — подтверждение, роль/баланс, повторный вход, квоты и запрет поддельных metadata. Все записи откатываются.
- scripts/check-google-registration.mjs: HTTP-проверки формы, занятого логина, одноразового разрешения и повторного входа. prepare печатает SQL тестовых записей; после выполнения проверки примените напечатанный файл очистки и удалите временные файлы из .local.
- node scripts/check-email-auth.mjs: прежняя регистрация и вход по логину/email сохраняются.

После настройки провайдера вручную проверьте: Google-вход с новой почтой, выход и повторный вход в тот же профиль; Google-вход с уже существующим подтверждённым email; отмену выбора аккаунта. При статусе Testing Google допускает только настроенных тестовых пользователей. До этой проверки нельзя считать полный OAuth-проход подтверждённым.

Источники: [Google-вход в Supabase](https://supabase.com/docs/guides/auth/social-sign-in/auth-google), [PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow), [связывание идентичностей](https://supabase.com/docs/guides/auth/auth-identity-linking).
