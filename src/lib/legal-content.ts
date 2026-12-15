import type { InformationSection } from "@/components/PublicInformation";
import { SUPPORT_EMAIL } from "@/lib/public-contact";

const text = (ru: string, en: string) => ({ ru, en });
const relatedPolicies = [
  { href: "/privacy", label: text("Политика конфиденциальности", "Privacy policy") },
  { href: "/terms", label: text("Условия использования", "Terms of use") },
  { href: "/cookies", label: text("Политика cookie", "Cookie policy") }
];

export const privacySections: InformationSection[] = [
  {
    id: "general", title: text("1. Общие положения", "1. General information"),
    text: text(`Настоящая политика описывает обработку информации в учебном веб-приложении TradeMind Education. Проектом управляет его автор KkeepSilent. Контакт по вопросам данных и работы приложения: ${SUPPORT_EMAIL}.\n\nПолитика распространяется на посетителей открытого демо, пользователей учебных аккаунтов и сотрудников, которые редактируют материалы. Приложение использует собственные аккаунты и сессии.`, `This policy explains how information is processed in the TradeMind Education learning application. The project is operated by its author, KkeepSilent. Contact for data and service enquiries: ${SUPPORT_EMAIL}.\n\nIt covers visitors to the public demo, learners with accounts and staff who edit course materials. The application uses its own accounts and sessions.`)
  },
  {
    id: "data", title: text("2. Какие сведения обрабатываются", "2. Information processed"),
    text: text("Состав сведений зависит от используемых функций. В приложении могут сохраняться:", "The information stored depends on the features you use:"),
    items: [
      text("Данные аккаунта: логин, email для входа и отметка его подтверждения, хэш пароля, роль, даты создания и изменения. Новые пароли проверяет Supabase Auth. Для доступа хранятся хэши токенов сессий и сроки их действия; пароль в открытом виде не сохраняется.", "Account information: username, sign-in email and its confirmation status, password hash, role and creation/update dates. Supabase Auth verifies new passwords. Session-token hashes and expiry times are stored for access control; plain-text passwords are not stored."),
      text("Учебная история: виртуальный баланс, параметры и результаты сделок, план входа, прогресс чтения, ответы и оценки тестов, дополнительные задания, начальная и итоговая проверки и связанные учебные метрики.", "Learning history: virtual balance, trade parameters and results, entry plans, reading progress, quiz answers and scores, review tasks, initial/final assessments and related learning metrics."),
      text("Обращения: имя, email и текст, которые вы вводите в форму, либо адрес отправителя и содержимое письма автору.", "Enquiries: the name, email and message entered in the form, or the sender's address and contents of an email sent to the author."),
      text("Технические сведения: настройки браузерного хранилища, хэш сетевого адреса для ограничения запросов, время запросов и сообщения об ошибках. Хостинг и почтовые провайдеры могут обрабатывать сетевые и служебные данные в рамках работы своих сервисов.", "Technical information: browser-storage preferences, a network-address hash for rate limiting, request times and error messages. Hosting and email providers may process network and operational data when providing their services.")
    ]
  },
  {
    id: "purposes", title: text("3. Цели обработки", "3. Purposes of processing"),
    text: text("Информация используется для входа и проверки прав, сохранения учебных результатов между посещениями, исполнения виртуальных сделок, проверки ответов и подбора повторения, защиты от злоупотреблений, диагностики ошибок и ответа на обращения.\n\nПредоставляйте только сведения, необходимые для обучения или решения вашего вопроса. Не вводите платёжные реквизиты, документы, пароли от других сервисов или конфиденциальную информацию в план сделки и сообщения. Общий аккаунт edu делит баланс и прогресс между посетителями; для личной учебной истории нужен отдельный аккаунт.", "Information is used to sign users in and check permissions, preserve learning results between visits, execute virtual trades, grade answers and provide review tasks, prevent abuse, diagnose errors and respond to enquiries.\n\nProvide only information needed for learning or resolving your enquiry. Do not enter payment details, identity documents, passwords for other services or confidential information in trade plans or messages. The shared edu account shares its balance and progress among visitors; a separate account is needed for an individual learning history.")
  },
  {
    id: "providers", title: text("4. Доступ и сторонние сервисы", "4. Access and service providers"),
    text: text("Доступ к сведениям ограничивается назначением аккаунта и серверными проверками. Администратор управляет доступом, просматривает обращения и может экспортировать учебные результаты. Модератор работает с уроками и тестами; его роль не даёт доступа к управлению аккаунтами, обращениям и общему экспорту результатов.", "Access is restricted by account purpose and server-side checks. The administrator manages access, reads enquiries and can export learning results. A moderator edits lessons and quizzes; that role does not grant account management, enquiry access or the overall results export."),
    items: [
      text("Supabase хранит данные приложения. При размещении на Vercel этот провайдер обслуживает веб-приложение и запросы к нему.", "Supabase stores application data. When deployed on Vercel, that provider hosts the application and handles requests."),
      text("При автопереводе сотрудник передаёт текст учебного материала и теста MyMemory либо Google, если настроен его сервис перевода. Не включайте персональные сведения учащихся в переводимый материал.", "Automatic translation sends the staff member's lesson and quiz text to MyMemory, or Google if its translation service is configured. Learners' personal information should not be included in material submitted for translation."),
      text("Если подключён Sentry, ему передаются технические сообщения об ошибках. Механизм отправки маскирует очевидные email и секреты и не добавляет содержимое форм, cookie и заголовки запроса в пакет события.", "If Sentry is enabled, technical error messages are sent to it. The reporting mechanism masks obvious email addresses and secrets and does not add form contents, cookies or request headers to the event payload."),
      text(`Подтверждение регистрации выполняет Supabase Auth. При настроенном SMTP email и письмо подтверждения обрабатывает подключённый почтовый провайдер. Письма на ${SUPPORT_EMAIL} доставляются через почтовый сервис отправителя и Gmail. Форма на сайте сохраняет обращение в кабинете администратора; для прямого письма используйте контактный email.`, `Supabase Auth confirms registration. When SMTP is configured, the connected email provider processes the address and confirmation message. Emails to ${SUPPORT_EMAIL} are delivered through the sender's email provider and Gmail. The website form stores an enquiry in the administrator's dashboard; use the contact email to send an email directly.`)
    ]
  },
  {
    id: "storage", title: text("5. Хранение и передача", "5. Storage and transfers"),
    text: text("Инфраструктура сторонних провайдеров может находиться за пределами страны пользователя. Передача происходит для предоставления соответствующей функции: хранения, работы приложения, перевода, диагностики или переписки. У внешних сервисов действуют собственные правила обработки данных.\n\nПроект не использует сведения для рекламного профилирования или продажи рекламных аудиторий. Передача по обязательному законному требованию рассматривается в соответствии с применимыми правилами и характером запроса.", "Service-provider infrastructure may be located outside the user's country. Transfers support the relevant function: storage, application delivery, translation, diagnostics or correspondence. External services apply their own data-processing rules.\n\nThe project does not use information for advertising profiles or sell advertising audiences. Any mandatory lawful request for disclosure is considered under the applicable rules and the nature of the request.")
  },
  {
    id: "retention", title: text("6. Сроки хранения", "6. Retention"),
    text: text("Данные аккаунта, сделки и учебная история сохраняются для продолжения обучения до удаления аккаунта или обработки запроса автору. Прекращение действия сессии блокирует доступ по её токену, но не удаляет автоматически учебную историю.\n\nПереписка по email сохраняется, пока необходима для рассмотрения вопроса и связанных обращений; запрос об удалении можно направить на контактный адрес. Обращения из формы доступны администратору до 30 дней. Просроченные записи удаляются при очередной очистке: плановом запуске, если он настроен, либо при новом обращении.", "Account information, trades and learning history are kept to support continued learning until account deletion or handling of a request to the author. Session expiry prevents use of its token but does not automatically erase learning history.\n\nEmail correspondence is retained while needed to handle the enquiry and related matters; deletion requests can be sent to the contact address. Website-form enquiries are available to the administrator for up to 30 days. Expired records are removed at the next cleanup: a scheduled run if configured, or a new form submission.")
  },
  {
    id: "cookies", title: text("7. Cookie и локальные настройки", "7. Cookies and local preferences"),
    text: text("Для входа используются необходимые cookie сессий. Язык, тема и отметка о просмотре вводной подсказки сохраняются в браузере. Рекламные cookie, Google Analytics и Яндекс.Метрика в текущую версию не подключены. Подробные названия, назначение, сроки и способы удаления приведены в отдельной политике cookie.", "Essential session cookies support sign-in. Language, theme and the introduction-dismissal preference are stored in the browser. Advertising cookies, Google Analytics and Yandex.Metrika are not connected in the current version. Cookie names, purposes, lifetimes and removal options are described in the separate cookie policy."),
    links: [relatedPolicies[2]]
  },
  {
    id: "security", title: text("8. Защита сведений", "8. Information security"),
    text: text(`Приложение хранит хэши паролей, проверяет права на сервере и ограничивает частоту запросов. Cookie входа недоступны клиентскому JavaScript; при HTTPS они передаются с атрибутом Secure. Прямой анонимный доступ к рабочим таблицам базы закрыт.\n\nНе передавайте персональные пароли другим людям и выходите из аккаунта на общем устройстве. Если вы обнаружили подозрительный доступ или ошибку, сообщите на ${SUPPORT_EMAIL}; не отправляйте пароль или токен сессии.`, `The application stores password hashes, checks permissions on the server and limits request rates. Sign-in cookies cannot be read by client JavaScript and use the Secure attribute over HTTPS. Direct anonymous access to the operational database tables is blocked.\n\nDo not share individual passwords and sign out on shared devices. Report suspected unauthorised access or an error to ${SUPPORT_EMAIL}; do not send your password or session token.`)
  },
  {
    id: "requests", title: text("9. Обращения о ваших данных", "9. Requests about your information"),
    text: text(`Для запроса информации о сохранённых данных, исправления, удаления или прекращения обработки в применимых случаях напишите на ${SUPPORT_EMAIL}. Укажите логин и суть запроса. Для защиты данных автор может уточнить, что аккаунт принадлежит вам; пароль для этого не требуется.\n\nВы можете прекратить использование приложения и удалить его данные из браузера. Это не удаляет записи в базе и письма: для их рассмотрения нужен отдельный запрос. Возможность и порядок исполнения зависят от принадлежности данных и применимых требований.`, `For information about stored data, correction, deletion or an applicable request to stop processing, write to ${SUPPORT_EMAIL}. Include your username and the request. To protect your information, the author may need to verify that the account belongs to you; your password is not required.\n\nYou can stop using the application and clear its browser data. This does not erase database records or emails: those require a separate request. Handling depends on ownership of the information and applicable requirements.`)
  },
  {
    id: "updates", title: text("10. Изменения политики", "10. Policy updates"),
    text: text(`Актуальная редакция размещается на этой странице с датой обновления. При изменении состава данных, подключении новых сервисов или аналитики описание обновляется. Если для дополнительной обработки потребуется отдельный выбор пользователя, простое размещение новой политики не заменяет такой выбор. Вопросы направляйте на ${SUPPORT_EMAIL}.`, `The current version is published on this page with an update date. It is revised when the information processed, connected services or analytics change. Where additional processing requires a separate user choice, publishing a revised policy does not replace that choice. Send questions to ${SUPPORT_EMAIL}.`),
    links: [relatedPolicies[1], relatedPolicies[2]]
  }
];

export const termsSections: InformationSection[] = [
  {
    id: "general", title: text("1. Предмет и участники", "1. Scope and participants"),
    text: text(`Эти условия определяют порядок использования TradeMind Education — учебного веб-приложения автора KkeepSilent. Пользователь — посетитель открытых страниц или владелец предоставленного ему учебного либо служебного аккаунта. Контакт автора: ${SUPPORT_EMAIL}.\n\nПеред работой с приложением ознакомьтесь с условиями, политикой конфиденциальности и политикой cookie. Используйте сервис в пределах предоставленного доступа и описанных учебных возможностей.`, `These terms describe use of TradeMind Education, an educational web application by KkeepSilent. A user is a visitor to public pages or the holder of a learner or staff account provided to them. Contact the author at ${SUPPORT_EMAIL}.\n\nRead these terms, the privacy policy and the cookie policy before using the application. Use the service within the access granted to you and its described educational scope.`),
    links: [relatedPolicies[0], relatedPolicies[2]]
  },
  {
    id: "education", title: text("2. Назначение сервиса", "2. Purpose of the service"),
    text: text("TradeMind Education помогает изучать риск виртуальных позиций BTC, ETH и SOL: размер сделки, защитный стоп, издержки и дисциплину. Пользователь читает материалы, отвечает на вопросы и выполняет практику. Открытое демо позволяет ознакомиться с одним уроком, вопросом и виртуальной сделкой без входа.\n\nСредства, позиции и результаты виртуальные. Сервис не принимает депозиты, не исполняет ордера на биржах, не управляет реальными активами и не предоставляет брокерских услуг. Цены и объёмы генерируются для обучения и не являются рыночными котировками.", "TradeMind Education teaches risk management of virtual BTC, ETH and SOL positions: trade size, protective stops, costs and discipline. Users study materials, answer questions and complete practice tasks. The public demo offers a lesson, question and virtual trade without sign-in.\n\nFunds, positions and results are virtual. The service does not accept deposits, execute exchange orders, manage real assets or provide brokerage services. Prices and volumes are generated for education and are not market quotes.")
  },
  {
    id: "accounts", title: text("3. Аккаунты и доступ", "3. Accounts and access"),
    text: text("Полный курс и сохранённый торговый счёт доступны после входа. Учебные и служебные аккаунты имеют разные права; учётная запись модератора предназначена для работы с материалами, а не для управления другими аккаунтами. Личный учебный аккаунт можно создать на странице регистрации по логину и паролю. При регистрации открывается отдельный виртуальный счёт с $25 000. Служебные аккаунты назначает администратор; самостоятельная регистрация служебных прав не даёт.\n\nАккаунт edu является общим учебным доступом: все вошедшие под ним используют одну историю и баланс. Для индивидуального прогресса и оценки нужен отдельный аккаунт. Сохраняйте персональный пароль в тайне и уведомляйте автора о его возможной компрометации.", "The full course and saved trading account require sign-in. Learner and staff accounts have different permissions; a moderator account is for course content rather than management of other accounts. A personal learning account can be created with a username and password on the sign-up page. Registration provides a separate virtual account with $25,000. Staff accounts are assigned by the administrator; self-service registration grants no staff permissions.\n\nThe edu account is a shared training login: everyone using it shares history and balance. An individual account is needed for personal progress and assessment. Keep individual passwords private and notify the author if they may have been compromised.")
  },
  {
    id: "user-rules", title: text("4. Правила поведения пользователя", "4. User responsibilities"),
    text: text("Пользователь соблюдает предоставленные права доступа и указывает сведения, необходимые для обращения или обучения. Не допускается:", "Users must respect the access granted to them and provide information needed for enquiries or learning. The following are not permitted:"),
    items: [
      text("Получать доступ к чужим аккаунтам и данным, обходить проверки, ограничения запросов или защиту сервиса.", "Accessing other people's accounts or information, bypassing checks, rate limits or service protections."),
      text("Намеренно нарушать работу приложения, распространять вредоносный код или создавать чрезмерную нагрузку.", "Deliberately disrupting the application, distributing malicious code or creating excessive load."),
      text("Загружать чужие конфиденциальные сведения либо материалы, на публикацию и перевод которых у вас нет необходимых прав.", "Uploading someone else's confidential information or materials you lack the necessary rights to publish or translate."),
      text("Выдавать демонстрационные результаты за подтверждение реальной доходности или использовать материалы проекта с нарушением прав автора.", "Presenting demonstration results as evidence of real-world profitability or using project materials in violation of the author's rights.")
    ]
  },
  {
    id: "user-rights", title: text("5. Возможности пользователя", "5. User options"),
    text: text(`В пределах доступных функций пользователь может изучать материалы, выполнять задания, просматривать сохранённый прогресс и виртуальные сделки, сообщать об ошибках и предлагать улучшения. Можно прекратить использование сервиса, выйти из аккаунта и обратиться по поводу доступа или своих данных на ${SUPPORT_EMAIL}.\n\nЗачёт практики и тестов определяется проверками приложения. Учебная оценка не является аттестацией профессиональной квалификации, допуском к реальной торговле или обещанием финансового результата.`, `Within the available features, users can study materials, complete tasks, view saved progress and virtual trades, report errors and suggest improvements. You can stop using the service, sign out and contact ${SUPPORT_EMAIL} about access or your information.\n\nPractice and quiz completion are determined by application checks. A learning score is not a professional qualification, authorisation to trade in real markets or a promise of financial performance.`)
  },
  {
    id: "operation", title: text("6. Работа приложения и полномочия автора", "6. Operation and author responsibilities"),
    text: text("Автор поддерживает учебные функции, обрабатывает обращения и принимает меры для защиты приложения. Материалы, интерфейс и правила симуляции могут уточняться; технические работы и ошибки могут временно ограничивать доступ. Бесперебойная работа и конкретный срок ответа не заявляются как отдельная гарантия сервиса.\n\nПри нарушении правил или угрозе безопасности доступ может быть ограничен для защиты пользователей и данных. Вопросы об ограничении можно направить автору. При существенном изменении правил использования актуальная редакция публикуется с новой датой.", "The author maintains educational features, handles enquiries and takes steps to protect the application. Materials, interface and simulation rules may be revised; maintenance and errors can temporarily affect access. Uninterrupted operation and a specific response time are not offered as separate service guarantees.\n\nAccess may be restricted in response to misuse or a security threat to protect users and information. Questions about a restriction can be sent to the author. Material changes to the usage rules are published in a dated revision.")
  },
  {
    id: "ownership", title: text("7. Авторские права и использование кода", "7. Copyright and source-code use"),
    text: text(`Права на оригинальный код, документацию и авторские материалы TradeMind Education принадлежат KkeepSilent. Условия исходного кода определяет LICENSE.md в репозитории проекта: допускается личная некоммерческая оценка, учебная и академическая проверка с сохранением авторства.\n\nКоммерческое использование, включение кода в другие продукты, распространение изменённых версий и иное использование за пределами разрешённой проверки требуют предварительного письменного разрешения автора. Открытый репозиторий не означает свободную лицензию. Исключения, предусмотренные применимым правом и условиями GitHub, сохраняются; сторонние зависимости регулируются собственными лицензиями. Запрос разрешения: ${SUPPORT_EMAIL}.`, `Rights to TradeMind Education's original code, documentation and authored materials belong to KkeepSilent. Source-code use is governed by LICENSE.md in the project repository: personal non-commercial evaluation, educational and academic review are permitted with attribution retained.\n\nCommercial use, incorporation into other products, redistribution of modified versions and uses beyond permitted evaluation require the author's prior written permission. A public repository does not imply an open-source licence. Exceptions required by applicable law and GitHub's terms remain unaffected; third-party dependencies retain their own licences. Request permission at ${SUPPORT_EMAIL}.`)
  },
  {
    id: "limitations", title: text("8. Ограничения учебной модели", "8. Educational-model limitations"),
    text: text("Случайный рынок и упрощённые правила исполнения не воспроизводят все особенности реальной биржи. Виртуальная прибыль или прохождение теста не гарантируют результата в реальной торговле. Сообщения наставника основаны на учебных правилах, могут не учитывать контекст и не являются индивидуальной инвестиционной рекомендацией.\n\nПользователь самостоятельно оценивает применимость учебных материалов к своим задачам. Эти условия не отменяют обязательные права пользователя и ответственность, которую нельзя исключить по применимому законодательству.", "The random market and simplified execution rules do not reproduce every aspect of a real exchange. Virtual profits or passing a quiz do not guarantee real trading results. Mentor feedback is based on educational rules, may miss context and is not personalised investment advice.\n\nUsers must assess how learning materials apply to their own tasks. These terms do not override mandatory user rights or liability that cannot be excluded under applicable law."),
    links: [{ href: "/data-sources", label: text("Источник и ограничения данных", "Data source and limitations") }]
  },
  {
    id: "data", title: text("9. Данные и конфиденциальность", "9. Data and privacy"),
    text: text("Состав сведений, цели обработки, доступ, сроки хранения и порядок обращений описаны в политике конфиденциальности. Сессионные cookie и локальные настройки описаны в политике cookie. Использование учебной функции не является разрешением на любую дополнительную рекламную обработку: если такая функция появится, сведения и необходимые настройки должны быть представлены отдельно.", "The information processed, its purposes, access, retention and request handling are described in the privacy policy. Session cookies and local preferences are explained in the cookie policy. Using an educational feature does not authorise arbitrary additional advertising processing: any such future feature requires separate information and the necessary controls."),
    links: [relatedPolicies[0], relatedPolicies[2]]
  },
  {
    id: "contact", title: text("10. Обратная связь и изменения условий", "10. Enquiries and revisions"),
    text: text(`По вопросам использования, доступа, ошибок, авторских прав и обращений о данных пишите на ${SUPPORT_EMAIL}. Укажите тему, логин при необходимости и описание ситуации; не присылайте пароль. Сначала можно обсудить вопрос с автором по email. Это не ограничивает способы защиты прав, предусмотренные применимыми правилами.\n\nАктуальные условия и дата редакции доступны на этой странице. Если вы не принимаете обновлённые условия, можно прекратить использование приложения и направить запрос о своих данных.`, `For questions about usage, access, errors, copyright or data, write to ${SUPPORT_EMAIL}. Include a subject, your username if relevant and a description; do not send your password. You may first discuss the matter with the author by email. This does not restrict remedies available under applicable rules.\n\nThe current terms and revision date are available on this page. If you do not accept revised terms, you can stop using the application and make a request about your information.`)
  }
];

export const cookieSections: InformationSection[] = [
  {
    id: "general", title: text("1. Cookie и другие способы хранения", "1. Cookies and other storage"),
    text: text("Cookie — небольшие значения, которые браузер сохраняет для сайта и передаёт ему при запросах. TradeMind Education использует их прежде всего для входа и переноса прежнего учебного прогресса. Настройки языка, темы и вводной подсказки находятся отдельно в localStorage; это не сессионные cookie.\n\nЭта страница описывает текущие механизмы приложения. Она дополняет политику конфиденциальности и условия использования.", "Cookies are small values a browser stores for a site and sends with requests to it. TradeMind Education primarily uses them for sign-in and migration of earlier learning progress. Language, theme and introduction preferences are stored separately in localStorage; they are not session cookies.\n\nThis page describes the application's current mechanisms and supplements the privacy policy and terms of use."),
    links: [relatedPolicies[0], relatedPolicies[1]]
  },
  {
    id: "necessary", title: text("2. Необходимые cookie", "2. Essential cookies"),
    text: text("Cookie входа содержат непрозрачный токен, а не пароль. В базе для сессии хранится хэш токена. Cookie устанавливаются для домена приложения, имеют атрибут httpOnly; при HTTPS используется Secure. Для пользовательской сессии применяется SameSite=Lax, для служебной — SameSite=Strict.", "Sign-in cookies contain an opaque token rather than a password. The database stores a hash of the session token. Cookies belong to the application domain and are httpOnly; Secure is used over HTTPS. Learner sessions use SameSite=Lax and staff sessions use SameSite=Strict."),
    table: {
      caption: text("Необходимые cookie TradeMind Education", "TradeMind Education essential cookies"),
      headers: [text("Название", "Name"), text("Назначение", "Purpose"), text("Срок", "Lifetime")],
      rows: [
        [text("trademind_user", "trademind_user"), text("Вход в учебный аккаунт и доступ к его данным", "Learner sign-in and access to account data"), text("До 7 дней; активная сессия может продлеваться ещё на 7 дней", "Up to 7 days; an active session may be renewed for another 7 days")],
        [text("trademind_staff", "trademind_staff"), text("Доступ администратора или модератора", "Administrator or moderator access"), text("До 8 часов", "Up to 8 hours")],
        [text("trademind_learner", "trademind_learner"), text("Прежний идентификатор браузерного прогресса; может оставаться от ранней версии", "Legacy browser-progress identifier; may remain from an earlier version"), text("До 1 года", "Up to 1 year")],
        [text("trademind_course_linked", "trademind_course_linked"), text("Отметка об однократном переносе старого прогресса в аккаунт", "Records the one-time migration of earlier progress into an account"), text("До 1 года", "Up to 1 year")]
      ]
    }
  },
  {
    id: "preferences", title: text("3. Настройки localStorage", "3. localStorage preferences"),
    text: text("Эти записи помогают запоминать выбранный интерфейс. Они не содержат пароль или токен входа. Автоматический срок удаления для них не установлен: запись остаётся до удаления данных сайта или изменения настройки.", "These entries remember interface choices. They contain neither a password nor a sign-in token. No automatic expiry is set: an entry remains until site data is cleared or the preference is changed."),
    table: {
      caption: text("Локальные настройки TradeMind Education", "TradeMind Education local preferences"),
      headers: [text("Ключ", "Key"), text("Содержимое", "Contents"), text("Управление", "Control")],
      rows: [
        [text("trademind-language", "trademind-language"), text("Выбор русского или английского языка", "Russian or English language choice"), text("Переключатель языка или очистка данных сайта", "Language switch or clearing site data")],
        [text("trademind_theme", "trademind_theme"), text("Светлая или тёмная тема", "Light or dark theme"), text("Переключатель темы или очистка данных сайта", "Theme switch or clearing site data")],
        [text("trademind-introduction:<id>", "trademind-introduction:<id>"), text("Отметка о закрытии вводной подсказки для аккаунта", "Introduction-dismissal preference for an account"), text("Очистка данных сайта; отметка может различаться для разных аккаунтов", "Clearing site data; the preference may differ between accounts")]
      ]
    }
  },
  {
    id: "analytics", title: text("4. Аналитика и внешние сервисы", "4. Analytics and external services"),
    text: text("Рекламные cookie, Google Analytics и Яндекс.Метрика сейчас не подключены. Баннер выбора необязательной аналитики в текущей версии не показывается. При появлении таких инструментов политика и необходимые настройки выбора должны быть обновлены до их использования.\n\nПри переходе на внешний сайт или открытии почтового сервиса начинают действовать его правила. Его собственные cookie относятся к этому сервису, а не к учебной сессии TradeMind.", "Advertising cookies, Google Analytics and Yandex.Metrika are not currently connected. No optional-analytics consent banner is shown in this version. If such tools are introduced, the policy and necessary choice controls must be updated before they are used.\n\nWhen you follow an external link or open an email service, that service's rules apply. Its own cookies belong to that service rather than to your TradeMind learning session.")
  },
  {
    id: "cache", title: text("5. Кэш приложения", "5. Application cache"),
    text: text("Service worker может сохранять публичную страницу отсутствия сети и иконки. Это отдельный браузерный кэш, а не cookie. Приватные страницы, API, баланс и история сделок этим механизмом не сохраняются для работы без сети. Для входа и торговли требуется соединение с сервером.", "A service worker may cache the public offline page and icons. This is a separate browser cache rather than a cookie. This mechanism does not cache private pages, APIs, balances or trade history for offline use. Sign-in and trading require a server connection.")
  },
  {
    id: "controls", title: text("6. Как управлять хранением", "6. Managing storage"),
    text: text("Для выхода используйте кнопку «Выйти». Она отзывает текущие сессии и очищает cookie входа, но не удаляет учебную историю в базе. Для удаления остальных cookie, localStorage и кэша откройте настройки браузера, найдите данные сайта TradeMind Education и удалите их.\n\nПосле очистки потребуется повторный вход, выбор языка и темы. Блокирование необходимых cookie делает защищённые страницы недоступными. Удаление данных браузера не удаляет серверные записи: для обращения об аккаунте и его истории свяжитесь с автором.", "Use Sign out to revoke the current sessions and clear sign-in cookies; this does not erase learning history from the database. To remove other cookies, localStorage and cache, open your browser's settings, find TradeMind Education's site data and clear it.\n\nAfter clearing, you will need to sign in again and select language and theme preferences. Blocking essential cookies prevents access to protected pages. Clearing browser data does not delete server records: contact the author about your account and its history.")
  },
  {
    id: "contact", title: text("7. Связь и актуальность", "7. Contact and updates"),
    text: text(`Вопросы о cookie, настройках и данных направляйте на ${SUPPORT_EMAIL}. Автор проекта — KkeepSilent. Дата редакции указана в начале документа; при изменении механизмов хранения или подключении новых инструментов эта страница обновляется.`, `Send questions about cookies, preferences and information to ${SUPPORT_EMAIL}. The project author is KkeepSilent. The revision date appears at the start of this document; this page is updated when storage mechanisms change or new tools are connected.`)
  }
];
