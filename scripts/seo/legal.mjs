/**
 * Privacy Policy, Terms of Service and Contact — written from what the code
 * really does (README → Privacy, Operations). Change the code, change these.
 * Not legal advice: have a lawyer read them before relying on them.
 */

export const LEGAL_SLUGS = ['privacy', 'terms', 'contact'];
export const CONTACT = 'contact@lastpick.pro';
export const UPDATED = { en: '23 December 2026', ru: '23 декабря 2026 г.' };

const mail = `<a href="mailto:${CONTACT}">${CONTACT}</a>`;

/** Sections: { h, p?: string[], list?: string[] } — the strings may hold the mail link (trusted, ours). */
export const LEGAL = {
  privacy: {
    en: {
      title: 'Privacy Policy — LastPick',
      description: 'What LastPick stores, what it sends where, Steam sign-in, analytics without cookies, and how to delete your data.',
      h1: 'Privacy Policy',
      lead: 'LastPick works without an account and keeps almost nothing about you. This page says exactly what is stored, where, for how long, and how to remove it.',
      sections: [
        { h: 'Who we are', p: [`LastPick (lastpick.pro) is an independent, free fan-made tool for Dota 2 players. It is not affiliated with or endorsed by Valve Corporation. Questions about your data: ${mail}.`] },
        { h: 'In short', list: [
          'No account is needed. Without signing in, nothing about you is stored on our servers.',
          'What you type (a Dota ID, a match ID, your settings) stays in your browser and is sent only to the public data service OpenDota, straight from your browser.',
          'Signing in with Steam is optional. Then we keep your Dota account number with your favourite heroes, roles and improvement goals, so they follow you to every device.',
          'Statistics are anonymous: no cookies, nothing stored on your device for analytics, no Steam or Dota IDs, no nicknames.',
          'You can delete everything we keep at any time.',
        ] },
        { h: 'In your browser', p: ['Your browser stores (in its local storage) only what makes the site work for you: the language, the player profile you marked as yours, your roles and favourite heroes, the matches and profiles you opened recently (so they open faster), your goals, and the choices you made on the page. It never leaves your device unless the text below says so. Clear it in your browser\'s site data settings; “Sign out” on your profile forgets the saved profile.'] },
        { h: 'Data you look up', p: ['To show a player profile or a match, your browser requests it directly from OpenDota (api.opendota.com): only the Dota ID or match ID is sent, together with what every web request carries (your IP address and browser). Hero, item and avatar images are loaded from Valve\'s Steam image servers. Those services have their own privacy policies; LastPick does not receive or keep these requests.'] },
        { h: 'Signing in with Steam (optional)', list: [
          'Sign-in uses Steam OpenID: you sign in on Steam\'s own page; we never see your password, e-mail, friends or anything else. Steam tells us only your public account number (SteamID64), from which we derive your Dota account ID.',
          'We keep you signed in with one cookie, lp_session: it holds your Dota account ID, signed so it cannot be forged; HttpOnly, Secure, valid 180 days.',
          'On our server (Upstash Redis) we store, under your Dota account ID: your favourite heroes (up to 10), your roles, and the time they changed. Nothing else.',
          'An encrypted copy of this data is made every night and kept for 30 days, to restore it if the database fails.',
        ] },
        { h: 'Anonymous statistics', list: [
          'Visits (Vercel Web Analytics): pages viewed, the referring site, country, and the type of device, browser and operating system. No cookies; visitors are not identified.',
          'Use of features (PostHog, US): which tools were used — for example “counter picks shown for position 2, five enemies” or “a match analysis opened”. If you answer “Was this useful?” under a recommendation, the event says which kind of recommendation it was, yes or no, and the reason picked from a list — no text, match or player. Each event has a random ID that exists only while the page is open and is never stored on your device. No Steam or Dota IDs, match IDs, nicknames or heroes of a particular draft are sent. IP addresses are not stored.',
          'Errors: when the site breaks, an anonymous note of the error type, the file and the line, with numbers and links removed from its text.',
        ] },
        { h: 'Server logs', p: ['Our host, Vercel, keeps short-term technical logs of requests (IP address, browser, time, address requested) to run and protect the service, under its own retention rules.'] },
        { h: 'Why we process data', list: [
          'To provide what you ask for: signing in and keeping your settings (performance of a service you request).',
          'To keep the site working and improve it: anonymous statistics, error reports and security logs (legitimate interest; nothing is used to identify you).',
          'We do not sell data, show targeted ads or build profiles of people.',
        ] },
        { h: 'Who else processes it', list: [
          'Vercel Inc. (USA) — hosting, server logs, visit statistics.',
          'Upstash Inc. — the database with signed-in players\' settings.',
          'PostHog Inc. (USA) — anonymous feature statistics.',
          'Valve Corporation (USA) — Steam sign-in and game images.',
          'OpenDota — match and player data, requested by your browser.',
          'Cloudflare Inc. — domain and DNS.',
          'GitHub Inc. (USA) — the encrypted nightly backup.',
          'Some of them are in the USA; data is transferred there under their standard safeguards.',
        ] },
        { h: 'How long', list: [
          'Browser data: until you clear it or sign out.',
          'The sign-in cookie: 180 days, or until you sign out.',
          'Your server settings: until you delete them; encrypted backups age out within 30 days after that.',
          'Statistics: kept by the providers in anonymous, aggregated form.',
        ] },
        { h: 'Your rights and deleting your data', p: ['You can see, export, correct or delete your data, and object to its processing. To delete everything stored on our server, open <a href="/?privacy">lastpick.pro/?privacy</a> while signed in and press “Delete my data”; signing out removes the cookie. For anything else, write to ' + mail + ' — we answer within 30 days. You can also complain to your data protection authority.'] },
        { h: 'Cookies and consent', p: ['LastPick sets one cookie, lp_session, and only after you sign in with Steam: it is strictly necessary to keep you signed in. Local storage holds only the settings and recent items you use. Analytics uses no cookies and stores nothing on your device. Because nothing non-essential is stored, the site does not ask for cookie consent.'] },
        { h: 'Children', p: ['LastPick is not intended for children under 13. Steam accounts require their own minimum age.'] },
        { h: 'Changes', p: [`When this policy changes, the new version is published here with its date. Last updated: ${UPDATED.en}.`] },
      ],
    },
    ru: {
      title: 'Политика конфиденциальности — LastPick',
      description: 'Что хранит LastPick, что и куда отправляется, вход через Steam, аналитика без cookies и как удалить свои данные.',
      h1: 'Политика конфиденциальности',
      lead: 'LastPick работает без аккаунта и почти ничего о вас не хранит. Здесь точно сказано, что хранится, где, сколько и как это удалить.',
      sections: [
        { h: 'Кто мы', p: [`LastPick (lastpick.pro) — независимый бесплатный фанатский инструмент для игроков в Dota 2. Он не связан с Valve Corporation и не одобрен ею. Вопросы о ваших данных: ${mail}.`] },
        { h: 'Коротко', list: [
          'Аккаунт не нужен. Без входа на наших серверах о вас ничего не хранится.',
          'То, что вы вводите (Dota ID, ID матча, настройки), остаётся в вашем браузере и отправляется только в публичный сервис данных OpenDota — напрямую из браузера.',
          'Вход через Steam — по желанию. Тогда мы храним номер вашего Dota-аккаунта вместе с любимыми героями, ролями и целями, чтобы они были на всех ваших устройствах.',
          'Статистика анонимная: без cookies, на вашем устройстве для аналитики ничего не хранится, без Steam и Dota ID, без ников.',
          'Всё, что мы храним, можно удалить в любой момент.',
        ] },
        { h: 'В вашем браузере', p: ['Браузер хранит (в локальном хранилище) только то, что нужно для работы сайта: язык, профиль игрока, отмеченный как ваш, ваши роли и любимых героев, недавно открытые матчи и профили (чтобы они открывались быстрее), ваши цели и выбор на странице. Это не покидает устройство, кроме случаев, описанных ниже. Очистить всё можно в настройках данных сайтов браузера; кнопка «Выйти» в профиле забывает сохранённый профиль.'] },
        { h: 'Данные, которые вы ищете', p: ['Чтобы показать профиль игрока или матч, ваш браузер запрашивает их напрямую в OpenDota (api.opendota.com): отправляется только Dota ID или ID матча вместе с тем, что содержит любой веб-запрос (ваш IP-адрес и браузер). Изображения героев, предметов и аватары загружаются с серверов изображений Steam (Valve). У этих сервисов свои политики конфиденциальности; LastPick эти запросы не получает и не хранит.'] },
        { h: 'Вход через Steam (по желанию)', list: [
          'Вход работает через Steam OpenID: вы входите на странице самого Steam; мы никогда не видим ваш пароль, почту, друзей или что-либо ещё. Steam сообщает нам только публичный номер аккаунта (SteamID64), из которого мы получаем ваш Dota-аккаунт.',
          'Чтобы вы оставались в аккаунте, используется одна cookie — lp_session: в ней ваш Dota ID, подписанный так, что его нельзя подделать; HttpOnly, Secure, действует 180 дней.',
          'На нашем сервере (Upstash Redis) под вашим Dota ID хранятся: любимые герои (до 10), ваши роли и время изменения. Больше ничего.',
          'Каждую ночь делается зашифрованная копия этих данных; она хранится 30 дней, чтобы восстановить данные при сбое базы.',
        ] },
        { h: 'Анонимная статистика', list: [
          'Посещения (Vercel Web Analytics): просмотренные страницы, сайт, с которого вы пришли, страна, тип устройства, браузера и операционной системы. Без cookies; посетители не идентифицируются.',
          'Использование функций (PostHog, США): какими инструментами пользовались — например, «показаны контрпики для позиции 2, пять врагов» или «открыт разбор матча». Если вы отвечаете «Полезно?» под рекомендацией, событие содержит тип рекомендации, «да» или «нет» и причину из списка — без текста, матча и игрока. У каждого события случайный ID, который существует, только пока открыта страница, и не сохраняется на устройстве. Steam и Dota ID, ID матчей, ники и герои конкретного драфта не отправляются. IP-адреса не хранятся.',
          'Ошибки: если сайт сломался, отправляется анонимная запись о типе ошибки, файле и строке; цифры и ссылки из текста ошибки удаляются.',
        ] },
        { h: 'Журналы сервера', p: ['Наш хостинг, Vercel, хранит краткосрочные технические журналы запросов (IP-адрес, браузер, время, запрошенный адрес), чтобы обеспечивать работу и защиту сервиса, по своим правилам хранения.'] },
        { h: 'Зачем мы обрабатываем данные', list: [
          'Чтобы предоставить то, что вы запросили: вход и хранение ваших настроек (исполнение запрошенной вами услуги).',
          'Чтобы сайт работал и становился лучше: анонимная статистика, отчёты об ошибках и журналы безопасности (законный интерес; ничего не используется для вашей идентификации).',
          'Мы не продаём данные, не показываем таргетированную рекламу и не составляем профили людей.',
        ] },
        { h: 'Кто ещё обрабатывает данные', list: [
          'Vercel Inc. (США) — хостинг, журналы сервера, статистика посещений.',
          'Upstash Inc. — база данных с настройками вошедших игроков.',
          'PostHog Inc. (США) — анонимная статистика использования функций.',
          'Valve Corporation (США) — вход через Steam и игровые изображения.',
          'OpenDota — данные матчей и игроков, их запрашивает ваш браузер.',
          'Cloudflare Inc. — домен и DNS.',
          'GitHub Inc. (США) — зашифрованная ночная копия.',
          'Часть из них находится в США; данные передаются туда с их стандартными мерами защиты.',
        ] },
        { h: 'Сколько хранится', list: [
          'Данные в браузере: пока вы их не очистите или не выйдете.',
          'Cookie входа: 180 дней или до выхода.',
          'Ваши настройки на сервере: пока вы их не удалите; зашифрованные копии исчезают в течение 30 дней после этого.',
          'Статистика: хранится у поставщиков в анонимном, обобщённом виде.',
        ] },
        { h: 'Ваши права и удаление данных', p: ['Вы можете получить, выгрузить, исправить или удалить свои данные и возразить против их обработки. Чтобы удалить всё, что хранится на нашем сервере, откройте <a href="/ru/?privacy">lastpick.pro/ru/?privacy</a>, войдя через Steam, и нажмите «Удалить мои данные»; выход удаляет cookie. По остальным вопросам пишите на ' + mail + ' — ответим в течение 30 дней. Вы также можете обратиться в надзорный орган по защите данных.'] },
        { h: 'Cookies и согласие', p: ['LastPick ставит одну cookie — lp_session, и только после входа через Steam: она строго необходима, чтобы вы оставались в аккаунте. В локальном хранилище — только ваши настройки и недавние элементы. Аналитика не использует cookies и ничего не хранит на устройстве. Поскольку ничего необязательного не сохраняется, сайт не запрашивает согласие на cookies.'] },
        { h: 'Дети', p: ['LastPick не предназначен для детей младше 13 лет. Для аккаунтов Steam действует свой минимальный возраст.'] },
        { h: 'Изменения', p: [`Когда политика меняется, новая версия публикуется здесь с датой. Последнее обновление: ${UPDATED.ru}.`] },
      ],
    },
  },

  terms: {
    en: {
      title: 'Terms of Service — LastPick',
      description: 'The terms for using LastPick: a free statistics tool, no guarantees, fair use, no affiliation with Valve.',
      h1: 'Terms of Service',
      lead: 'By using LastPick you agree to these terms. They are short: the tool is free, its numbers are statistics, not promises, and it should be used fairly.',
      sections: [
        { h: 'The service', p: ['LastPick provides free tools for Dota 2 players: counter picks, draft win chance, match analysis, player comparison and player statistics. Features may change, pause or end at any time. No account is required; signing in with Steam is optional.'] },
        { h: 'Statistics, not guarantees', p: ['Recommendations, win chances, reviews and comparisons are statistical estimates from public match data. They can be wrong or out of date and never guarantee the outcome of a match. Use them as one input among others.'] },
        { h: 'Independence', p: ['LastPick is an independent fan project. It is not affiliated with, endorsed, sponsored or approved by Valve Corporation. Dota 2, Steam, the Dota 2 and Steam logos, hero, item and rank artwork are trademarks and/or property of Valve Corporation.'] },
        { h: 'Data from third parties', p: ['Match and player data come from OpenDota and STRATZ, and from Valve. LastPick does not control them and does not guarantee their accuracy, completeness or availability. Your use of those services is governed by their own terms.'] },
        { h: 'Fair use', list: [
          'Use LastPick for its purpose: looking up and analysing Dota 2 drafts, matches and players.',
          'Do not scrape it or send automated bulk requests, do not try to break, overload or get around its limits and protections, and do not use it to harass anyone.',
          'Do not resell or republish LastPick\'s results or data as your own service.',
        ] },
        { h: 'Steam sign-in', p: ['If you sign in with Steam, you are responsible for your Steam account. We may remove stored settings of accounts that break these terms. You can delete your data at any time (see the Privacy Policy).'] },
        { h: 'Intellectual property', p: ['LastPick\'s code, design, texts, scoring methods and logo belong to LastPick; all rights reserved. Game content belongs to Valve. You may share links, screenshots and the share cards LastPick makes, for personal, non-commercial use.'] },
        { h: 'No warranty, limited liability', p: ['LastPick is provided “as is” and “as available”, without warranties of any kind. To the extent the law allows, LastPick is not liable for any loss arising from its use, including lost matches, rank or time. Nothing here limits liability that cannot be limited by law.'] },
        { h: 'Changes and contact', p: [`We may update these terms; the new version is published here with its date, and using the site after that means you accept it. Questions: ${mail}. Last updated: ${UPDATED.en}.`] },
      ],
    },
    ru: {
      title: 'Условия использования — LastPick',
      description: 'Условия использования LastPick: бесплатный статистический инструмент, без гарантий, честное использование, без связи с Valve.',
      h1: 'Условия использования',
      lead: 'Пользуясь LastPick, вы принимаете эти условия. Они короткие: инструмент бесплатный, его цифры — статистика, а не обещания, и пользоваться им нужно честно.',
      sections: [
        { h: 'Сервис', p: ['LastPick предоставляет бесплатные инструменты для игроков в Dota 2: контрпики, шанс победы по драфту, анализ матчей, сравнение игроков и статистику игрока. Функции могут меняться, приостанавливаться или прекращаться в любой момент. Аккаунт не нужен; вход через Steam — по желанию.'] },
        { h: 'Статистика, а не гарантии', p: ['Рекомендации, шанс победы, разборы и сравнения — статистические оценки по публичным данным матчей. Они могут ошибаться или устаревать и никогда не гарантируют исход матча. Используйте их как один из ориентиров.'] },
        { h: 'Независимость', p: ['LastPick — независимый фанатский проект. Он не связан с Valve Corporation, не одобрен, не спонсируется и не утверждён ею. Dota 2, Steam, логотипы Dota 2 и Steam, изображения героев, предметов и рангов — товарные знаки и/или собственность Valve Corporation.'] },
        { h: 'Данные третьих сторон', p: ['Данные матчей и игроков берутся из OpenDota, STRATZ и от Valve. LastPick их не контролирует и не гарантирует их точность, полноту или доступность. Использование этих сервисов регулируется их собственными условиями.'] },
        { h: 'Честное использование', list: [
          'Используйте LastPick по назначению: для поиска и анализа драфтов, матчей и игроков Dota 2.',
          'Не собирайте данные с сайта автоматически и не отправляйте массовые автоматические запросы, не пытайтесь сломать, перегрузить или обойти его ограничения и защиту, не используйте его для травли.',
          'Не перепродавайте и не публикуйте результаты или данные LastPick как свой сервис.',
        ] },
        { h: 'Вход через Steam', p: ['Если вы входите через Steam, вы отвечаете за свой аккаунт Steam. Мы можем удалить сохранённые настройки аккаунтов, нарушающих эти условия. Вы можете удалить свои данные в любой момент (см. Политику конфиденциальности).'] },
        { h: 'Интеллектуальная собственность', p: ['Код, дизайн, тексты, методы расчёта и логотип LastPick принадлежат LastPick; все права защищены. Игровой контент принадлежит Valve. Вы можете делиться ссылками, скриншотами и карточками, которые создаёт LastPick, для личного некоммерческого использования.'] },
        { h: 'Отказ от гарантий и ограничение ответственности', p: ['LastPick предоставляется «как есть» и «по мере доступности», без каких-либо гарантий. В пределах, допустимых законом, LastPick не отвечает за убытки, связанные с его использованием, включая проигранные матчи, ранг или время. Ничто здесь не ограничивает ответственность, которую закон ограничить не позволяет.'] },
        { h: 'Изменения и связь', p: [`Мы можем обновлять эти условия; новая версия публикуется здесь с датой, и пользование сайтом после этого означает их принятие. Вопросы: ${mail}. Последнее обновление: ${UPDATED.ru}.`] },
      ],
    },
  },

  contact: {
    en: {
      title: 'Contact LastPick',
      description: 'How to reach LastPick: bugs and ideas, questions about your data, and requests from rights holders.',
      h1: 'Contact',
      lead: `Write to ${CONTACT}. LastPick is run by one developer — every message is read, and we answer as soon as we can.`,
      sections: [
        { h: 'E-mail', p: [`${mail}`] },
        { h: 'What to write about', list: [
          'A bug or wrong numbers: the page address (a match or draft link is best), what you expected and what you saw.',
          'An idea or a missing feature.',
          'Your data: a copy, a correction or deletion. You can also delete everything yourself: open lastpick.pro/?privacy while signed in and press “Delete my data”.',
          'Rights holders: if you believe something on LastPick infringes your rights, write with the details and we will look at it promptly.',
        ] },
        { h: 'What we cannot help with', p: ['LastPick is not Valve and has no access to Steam or Dota 2 accounts, bans, matches or purchases. For those, contact Steam Support.'] },
      ],
    },
    ru: {
      title: 'Связаться с LastPick',
      description: 'Как связаться с LastPick: ошибки и идеи, вопросы о ваших данных и обращения правообладателей.',
      h1: 'Контакты',
      lead: `Пишите на ${CONTACT}. LastPick делает один разработчик — каждое письмо читается, отвечаем как можно скорее.`,
      sections: [
        { h: 'Почта', p: [`${mail}`] },
        { h: 'О чём писать', list: [
          'Ошибка или неверные цифры: адрес страницы (лучше всего ссылка на матч или драфт), что вы ожидали и что увидели.',
          'Идея или функция, которой не хватает.',
          'Ваши данные: копия, исправление или удаление. Удалить всё можно и самому: откройте lastpick.pro/ru/?privacy, войдя через Steam, и нажмите «Удалить мои данные».',
          'Правообладатели: если вы считаете, что что-то на LastPick нарушает ваши права, напишите с подробностями — мы быстро разберёмся.',
        ] },
        { h: 'С чем мы не поможем', p: ['LastPick — не Valve и не имеет доступа к аккаунтам Steam и Dota 2, банам, матчам и покупкам. С этим обращайтесь в поддержку Steam.'] },
      ],
    },
  },
};
