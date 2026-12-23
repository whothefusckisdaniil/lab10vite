/**
 * The public pages about each tool: one page = one question it answers.
 * Only what LastPick really does (see README); the limits are said plainly.
 * Screenshots are real (public/shots/<lang>/), taken with players' names,
 * avatars and IDs replaced.
 */

/** Order of the site navigation. */
export const SLUGS = ['features', 'counter-picks', 'match-analysis', 'player-comparison', 'player-stats'];

export const UI = {
  en: {
    nav: { home: 'Home', methodology: 'Methodology', heroes: 'Dota 2 meta heroes', balagan: 'Midway of Madness guide', features: 'Features', 'counter-picks': 'Counter picks', 'match-analysis': 'Match analysis', 'player-comparison': 'Match player comparison', 'player-stats': 'Player stats' },
    /** The header's short labels (the full ones are in the text and the footer). */
    short: { heroes: 'Heroes', balagan: 'Midway of Madness', features: 'Features', 'counter-picks': 'Counter picks', 'match-analysis': 'Match analysis', 'player-comparison': 'Players in a match', 'player-stats': 'Player stats' },
    open: 'Open LastPick',
    openShort: 'Open',
    langSwitch: 'Русский',
    how: 'How it works',
    steps: 'How to use it',
    faq: 'Questions',
    related: 'More in LastPick',
    footer: 'LastPick is a free fan-made tool. Dota 2 is a trademark of Valve Corporation; LastPick is not affiliated with Valve. Match data: OpenDota and STRATZ.',
    privacy: 'Privacy',
    about: 'About',
  },
  ru: {
    nav: { home: 'Главная', methodology: 'Методология', heroes: 'Мета-герои Dota 2', balagan: 'Гайд: Балаган безумия', features: 'Возможности', 'counter-picks': 'Контрпики', 'match-analysis': 'Анализ матча', 'player-comparison': 'Сравнение игроков матча', 'player-stats': 'Статистика игрока' },
    short: { heroes: 'Герои', balagan: 'Балаган безумия', features: 'Возможности', 'counter-picks': 'Контрпики', 'match-analysis': 'Анализ матча', 'player-comparison': 'Игроки матча', 'player-stats': 'Статистика' },
    open: 'Открыть LastPick',
    openShort: 'Открыть',
    langSwitch: 'English',
    how: 'Как это работает',
    steps: 'Как пользоваться',
    faq: 'Вопросы',
    related: 'Ещё в LastPick',
    footer: 'LastPick — бесплатный фанатский инструмент. Dota 2 — товарный знак Valve Corporation; LastPick не связан с Valve. Данные матчей: OpenDota и STRATZ.',
    privacy: 'Приватность',
    about: 'О сайте',
  },
};

export const PAGES = {
  features: {
    en: {
      title: 'LastPick Features — Dota 2 Draft, Match & Player Analytics',
      description: 'Everything LastPick does for Dota 2 players: counter picks by role and rank, match analysis with key moments, player comparison and profile statistics.',
      h1: 'Everything LastPick can do',
      lead: 'LastPick is a set of Dota 2 tools built around one idea: show what the numbers really say about your draft, your matches and your heroes — and say plainly where the data ends.',
      cta: { label: 'Start with the draft', href: '/' },
      shot: { file: 'draft', alt: 'The LastPick draft screen: enemy heroes picked, counter picks for the mid lane' },
      sections: [
        { h: 'Draft: counter picks and win chance', p: ['Pick the enemy heroes and get the heroes that perform best against that exact draft — for your role and your rank bracket. With both teams complete, LastPick estimates the draft win chance and breaks it into hero strength, counters and synergy.'], link: 'counter-picks' },
        { h: 'Match analysis', p: ['Paste a match ID or link. The Overview tells what happened and where the game turned, Moments lists every significant event in order, and Analysis goes topic by topic: players, laning, economy, teamfights, deaths, items, vision and objectives.'], link: 'match-analysis' },
        { h: 'Player vs player', p: ['Put any two players of a match side by side at 10, 20 and 30 minutes and at the end: gold, experience, last hits, kills and item timings, and who was ahead when.'], link: 'player-comparison' },
        { h: 'Player profile and statistics', p: ['Your hero pool, strongest heroes, recent form, a weekly review and goals you can track. Your pool can drive the draft recommendations, so LastPick suggests counters you actually play.'], link: 'player-stats' },
        { h: 'Also', list: ['Popular builds for every hero and role: starting items, boots, core items by game time, skills and talents.', 'Strong supports right now, by rank — no draft needed.', 'Share any draft, match view or profile as a link or a ready image card.', 'English and Russian; works as an app on your phone (add it to the home screen).', 'Free, no registration. Signing in with Steam is optional — it keeps your favourite heroes on every device.'] },
      ],
      faq: [
        ['Is LastPick free?', 'Yes. Every tool is free and works without an account.'],
        ['Where does the data come from?', 'Counter pick statistics come from STRATZ (public matches of the current patch, last 30 days, by rank bracket); matches and player profiles come from OpenDota.'],
        ['Is it affiliated with Valve?', 'No. LastPick is an independent fan-made tool.'],
      ],
    },
    ru: {
      title: 'Возможности LastPick — драфт, матчи и статистика в Dota 2',
      description: 'Всё, что умеет LastPick: контрпики под роль и ранг, анализ матчей с ключевыми моментами, сравнение игроков и статистика профиля в Dota 2.',
      h1: 'Что умеет LastPick',
      lead: 'LastPick — набор инструментов для Dota 2 с одной идеей: показать, что на самом деле говорят цифры о вашем драфте, ваших матчах и ваших героях, и честно сказать, где данные заканчиваются.',
      cta: { label: 'Начать с драфта', href: '/' },
      shot: { file: 'draft', alt: 'Экран драфта LastPick: выбраны герои противника, контрпики для мида' },
      sections: [
        { h: 'Драфт: контрпики и шанс победы', p: ['Выберите героев противника — LastPick покажет героев, которые лучше всего играют именно против этого драфта, под вашу роль и ваш ранг. Когда обе команды собраны, он оценивает шанс победы по драфту и раскладывает его на силу героев, контрпики и связки.'], link: 'counter-picks' },
        { h: 'Анализ матча', p: ['Вставьте ID или ссылку на матч. Обзор расскажет, что произошло и где игра переломилась, «Моменты» — все значимые события по порядку, а «Анализ» — подробно по темам: игроки, лейнинг, экономика, драки, смерти, предметы, обзор карты и объекты.'], link: 'match-analysis' },
        { h: 'Игрок против игрока', p: ['Сравните любых двух игроков матча на 10, 20 и 30 минутах и в конце: золото, опыт, добивания, убийства, тайминги предметов и кто когда был впереди.'], link: 'player-comparison' },
        { h: 'Профиль и статистика игрока', p: ['Ваш пул героев, сильнейшие герои, текущая форма, итоги недели и цели, за которыми можно следить. Пул можно подключить к драфту — тогда LastPick советует контрпики из героев, на которых вы реально играете.'], link: 'player-stats' },
        { h: 'А ещё', list: ['Популярные сборки для каждого героя и роли: стартовые предметы, ботинки, основные предметы по времени, навыки и таланты.', 'Сильные саппорты прямо сейчас по рангам — без драфта.', 'Любой драфт, разбор матча или профиль можно отправить ссылкой или готовой картинкой.', 'Русский и английский; работает как приложение на телефоне (добавьте на главный экран).', 'Бесплатно и без регистрации. Вход через Steam — по желанию: он хранит любимых героев на всех устройствах.'] },
      ],
      faq: [
        ['LastPick бесплатный?', 'Да. Все инструменты бесплатные и работают без аккаунта.'],
        ['Откуда данные?', 'Статистика контрпиков — из STRATZ (публичные матчи текущего патча за последние 30 дней, по группам рангов); матчи и профили игроков — из OpenDota.'],
        ['LastPick связан с Valve?', 'Нет. Это независимый фанатский инструмент.'],
      ],
    },
  },

  'counter-picks': {
    en: {
      title: 'Dota 2 Counter Picks by Role and Rank — LastPick',
      description: 'Pick the enemy heroes and get Dota 2 counter picks for your role and rank, from public matches of the last 30 days, plus the draft win chance.',
      h1: 'Dota 2 counter picks for your role and rank',
      lead: 'Choose up to five enemy heroes. LastPick ranks every hero by how well it does against that exact draft — not one matchup, the whole enemy team — for the position you play and your rank bracket.',
      cta: { label: 'Find counter picks', href: '/' },
      shot: { file: 'draft', alt: 'Counter picks for the mid lane against a five-hero enemy draft' },
      sections: [
        { h: 'What you get', list: ['A ranked list of counter picks for your role (positions 1–5) or for all roles.', 'For each hero: its advantage against this draft, the number of games behind it and its best and worst matchups.', 'Your team and bans taken into account: banned and picked heroes are out, lane partners matter.', 'Counters from your own hero pool, if you connect your profile — ordered by counter strength, comfort or both.', 'With both teams complete: the draft win chance, and what it is made of.'] },
        { h: 'How it works', p: ['The statistics are public ranked matches from STRATZ: only the current patch and only the last 30 days, split by rank bracket — Herald–Guardian, Crusader–Archon, Legend–Ancient and Divine–Immortal. Counters really differ between them.', 'A hero\'s score is its typical (median) advantage against the enemy heroes: how much more often it wins against each of them than both heroes\' usual win rates predict. Small samples are pulled toward zero, so 12 lucky games do not beat 10 000 real ones, and the hero must actually be played in your role.'] },
        { h: 'Draft win chance', p: ['When all ten heroes are picked, LastPick adds up hero strength, all 25 matchups and the synergy inside each team. Each part opens its own breakdown: every hero\'s share, a 5 × 5 matchup grid and the pairs of teammates — and the breakdown adds up to the number you see.'], shot: { file: 'win-chance', alt: 'The draft win chance card with the 5 × 5 matchup grid open' } },
      ],
      steps: ['Tap “Enemies” and pick the heroes the enemy has shown — one is enough to start.', 'Choose your role and rank bracket (or keep “All”).', 'Optionally add your team and the bans.', 'Pick from the list; tap a hero for its matchups and a popular build.'],
      faq: [
        ['How fresh is the data?', 'It is refreshed every day: the window is the last 30 days of the current patch. Right after a big patch the window starts at the patch, so it is short for a few days.'],
        ['Does a counter pick guarantee a win?', 'No. It is a statistically favourable matchup. On about 4 000 real matches, the draft alone predicted the winner about 60% of the time — the rest is the game.'],
        ['What about Turbo?', 'Counter picks are from normal ranked games; Turbo is not mixed in.'],
      ],
      related: ['match-analysis', 'player-stats', 'features'],
    },
    ru: {
      title: 'Контрпики Дота 2 — кого пикнуть против всей вражеской команды | LastPick',
      description: 'Контрпики в Dota 2 против всей вражеской команды, а не одного героя: под твою позицию и ранг, по свежим матчам патча. Плюс шанс на победу драфта.',
      h1: 'Контрпики Дота 2: кого пикнуть против всей вражеской команды',
      lead: 'Враги показали героев, а ты последний пик и не знаешь, кого брать. Накидай вражеских героев — LastPick переберёт всех и покажет, кто лучше всего играет против всех пяти вражеских героев сразу на твоей позиции и твоём ранге.',
      cta: { label: 'Подобрать контрпик', href: '/' },
      shot: { file: 'draft', alt: 'Контрпики на мид против драфта из пяти вражеских героев' },
      sections: [
        { h: 'Почему не «кто контрит одного героя»', p: ['Обычные таблицы контрпиков отвечают на вопрос «кто контрит Pudge». Но в игре против тебя пятеро: герой, который рвёт Pudge, может проигрывать трём другим врагам. LastPick считает каждого кандидата против всех выбранных врагов сразу и показывает типичное противостояние — одна удачная пара не вытянет плохой пик.', 'Контрпики ещё и зависят от ранга: на Рекруте и на Божестве против одного и того же героя работают разные пики. Поэтому всё считается отдельно для каждой группы рангов.'], link: 'heroes' },
        { h: 'Что ты увидишь', list: ['Список контрпиков под твою роль (позиции 1–5) или под все роли сразу.', 'У каждого героя — перевес против этого драфта в процентных пунктах, на скольких играх он посчитан, лучшее и худшее противостояние.', 'Учёт твоей команды и банов: занятые и забаненные герои пропадают, связки с союзниками и напарник по линии влияют на порядок.', 'Контрпики из твоего пула героев, если подключить профиль: можно сортировать по силе контрпика, по комфорту или по обоим.', 'Популярную сборку выбранного героя — в один клик.'] },
        { h: 'Шанс на победу драфта', p: ['Когда обе команды собраны, LastPick показывает шанс на победу по драфту и раскладывает его на три части: сила героев, все 25 противостояний и связки внутри команд. Можно открыть таблицу 5 × 5 и увидеть, какая пара тащит, а какая проседает.', 'Проверено на ~4 000 реальных матчей: один драфт угадывает победителя примерно в 60% игр. Это заметный перевес на дистанции, но остальное решает игра.'], shot: { file: 'win-chance', alt: 'Шанс на победу драфта с раскрытой таблицей противостояний 5 × 5' }, link: 'methodology' },
      ],
      steps: ['Нажми «Враги» и выбери героев, которых показал противник — хватит и одного.', 'Укажи свою позицию и ранг (или оставь «Все»).', 'Если хочешь, добавь свою команду и баны.', 'Бери героя из списка; нажми на него — откроются его противостояния и сборка.'],
      faq: [
        ['Кого пикнуть против конкретного героя?', 'Открой страницу героя в разделе «Мета-герои»: там контрпики к нему на каждом ранге. А если врагов уже несколько — лучше накидать их всех в драфт: контрпик к одному может проигрывать остальным.'],
        ['Насколько свежие данные?', 'Обновляются каждый день: последние 30 дней текущего патча. Сразу после патча окно начинается с его выхода, поэтому первые дни матчей меньше — сайт об этом предупреждает.'],
        ['Контрпик гарантирует победу?', 'Нет. Это статистически выгодное противостояние: на ~4 000 реальных матчей один драфт угадывал победителя примерно в 60% игр — остальное решает игра.'],
        ['А Турбо?', 'Контрпики считаются по обычным рейтинговым играм, Турбо не смешивается.'],
      ],
      related: ['match-analysis', 'player-stats', 'features'],
    },
  },

  'match-analysis': {
    en: {
      title: 'Dota 2 Match Analysis — Key Moments & Replay Breakdown | LastPick',
      description: 'Analyze any Dota 2 match by ID: what happened, the key moments, teamfights, economy, deaths, items and vision, and a personal review of your game.',
      h1: 'Dota 2 match analysis',
      lead: 'Paste a match ID or a link from OpenDota, STRATZ or Dotabuff. LastPick explains the game in three views — what happened, the moments that decided it, and the details by topic.',
      cta: { label: 'Analyze a match', href: '/?match' },
      shot: { file: 'overview', alt: 'Match overview: line-ups, the summary, your performance and the top three moments' },
      sections: [
        { h: 'Overview', p: ['The line-ups, a one-line summary of how the game was won, and — once you pick your hero — a review of your own game against your previous games on that hero: what went well, what to improve, and one focus for the next match that you can track in your profile.'] },
        { h: 'Key moments', p: ['Every significant event of the match in one timeline: teamfights, Roshan, barracks pushes, costly deaths and gold swings, each told from your team\'s side. Filter by type or keep only the moments you took part in; each one opens the place in the analysis that shows it.'], shot: { file: 'moments', alt: 'The key moments timeline with filters' } },
        { h: 'Analysis by topic', p: ['Players, draft, laning, economy, teamfights (who killed whom), deaths and buybacks, items with the doubtful purchases marked, vision on a map, and objectives — one topic at a time, without scrolling through everything.'], shot: { file: 'analysis', alt: 'The Analysis tab: the teamfights section with the topic menu' } },
      ],
      how: ['The match is loaded straight into your browser. If its replay has not been parsed yet, LastPick asks for a parse and waits — the timeline, fights, vision and moments need the replay. Without it you still get the line-ups, totals and the summary.', 'Everything is computed by fixed rules from the match data: the same match always reads the same. Where the data does not show a reason, LastPick says so instead of guessing.'],
      steps: ['Paste the match ID (or a link) and press “Analyze”. With your profile connected, your recent matches are listed — one tap.', 'Pick your hero in “Who are you?” to get the personal review and “My moments”.', 'Open a moment or a topic; share the match or a moment with a link.'],
      faq: [
        ['Why do some sections say there is no data?', 'They need the parsed replay. LastPick requests the parse automatically; it usually takes a minute or two.'],
        ['Is my private profile a problem?', 'The match itself is public. Personal comparisons with your past games need your match history to be public in Dota 2 settings.'],
        ['Does it work for Turbo?', 'Yes, and Turbo is never compared with normal games: its gold, experience and respawns are faster.'],
      ],
      related: ['player-comparison', 'counter-picks', 'player-stats'],
    },
    ru: {
      title: 'Анализ матча Dota 2 — ключевые моменты и разбор игры | LastPick',
      description: 'Разбор любого матча Dota 2 по ID: что произошло, ключевые моменты, драки, экономика, смерти, предметы и обзор карты, плюс личный разбор вашей игры.',
      h1: 'Анализ матчей Dota 2',
      lead: 'Вставьте ID матча или ссылку с OpenDota, STRATZ или Dotabuff. LastPick объяснит игру в трёх видах — что произошло, какие моменты её решили и подробности по темам.',
      cta: { label: 'Разобрать матч', href: '/?match' },
      shot: { file: 'overview', alt: 'Обзор матча: составы, сводка, ваша игра и три главных момента' },
      sections: [
        { h: 'Обзор', p: ['Составы, сводка в одну строку о том, как была выиграна игра, и — когда вы выберете своего героя — разбор вашей игры в сравнении с вашими прошлыми играми на этом герое: что получилось, что улучшить и один фокус на следующий матч, за которым можно следить в профиле.'] },
        { h: 'Ключевые моменты', p: ['Все значимые события матча в одной ленте: драки, Рошан, снос бараков, дорогие смерти и переломы по золоту — с точки зрения вашей команды. Фильтруйте по типу или оставьте только моменты с вашим участием; каждый открывает место в анализе, где он виден подробно.'], shot: { file: 'moments', alt: 'Лента ключевых моментов с фильтрами' } },
        { h: 'Анализ по темам', p: ['Игроки, драфт, лейнинг, экономика, драки (кто кого убил), смерти и выкупы, предметы с отмеченными сомнительными покупками, варды на карте и объекты — по одной теме за раз, без прокрутки всего подряд.'], shot: { file: 'analysis', alt: 'Вкладка «Анализ»: раздел драк и меню тем' } },
      ],
      how: ['Матч загружается прямо в браузер. Если реплей ещё не разобран, LastPick сам запрашивает разбор и ждёт — для поминутных данных, драк, вардов и моментов нужен реплей. Без него вы всё равно получите составы, итоги и сводку.', 'Всё считается по фиксированным правилам из данных матча: один и тот же матч всегда читается одинаково. Где данные не показывают причину, LastPick так и говорит, а не гадает.'],
      steps: ['Вставьте ID матча (или ссылку) и нажмите «Разобрать». С подключённым профилем ваши последние матчи будут в списке — одно нажатие.', 'Выберите своего героя в «Кто из них вы?» — появятся личный разбор и «Мои моменты».', 'Откройте момент или тему; отправьте матч или момент ссылкой.'],
      faq: [
        ['Почему в некоторых разделах нет данных?', 'Им нужен разобранный реплей. LastPick запрашивает разбор автоматически; обычно это минута-две.'],
        ['Мешает ли закрытый профиль?', 'Сам матч публичный. Личные сравнения с прошлыми играми требуют открытой истории матчей в настройках Dota 2.'],
        ['Работает ли с Турбо?', 'Да, и Турбо никогда не сравнивается с обычными играми: золото, опыт и возрождение там быстрее.'],
      ],
      related: ['player-comparison', 'counter-picks', 'player-stats'],
    },
  },

  'player-comparison': {
    en: {
      title: 'Compare Players in a Dota 2 Match — Gold, XP & Items by Minute',
      description: 'Compare two Dota 2 players of the same match at 10, 20 and 30 minutes: gold, experience, last hits, kills, item timings and who was ahead when.',
      h1: 'Compare two players of a Dota 2 match',
      lead: 'Not only who had more net worth at the end — how the game between two players developed: who started better, when the lead changed hands, who got a key item sooner.',
      cta: { label: 'Open a match to compare', href: '/?match' },
      shot: { file: 'compare', alt: 'Comparing two players of one match: the moment selector and the lead chart' },
      sections: [
        { h: 'What you can compare', list: ['Any two of the ten players — your lane opponent, the two carries, or two teammates.', 'Gold earned, gold and experience per minute, last hits, denies, kills, deaths and buybacks at 10, 20 and 30 minutes and at the end.', 'Who was ahead by gold, experience or last hits minute by minute, and every lead change — with the key moments that coincided with it.', 'Key item timings side by side.', 'A few plain findings, for example who had the better start or who got a shared item sooner.'] },
        { h: 'Only real numbers', p: ['A value at a minute comes from the replay\'s per-minute record or from events logged up to that minute. Numbers that exist only as match totals — net worth, damage, assists — are shown at the end only and are never spread over time. A checkpoint the game did not reach is switched off, not filled in.', 'There is no overall “who is better” score: a carry and a support play different games, so LastPick compares, it does not rate.'] },
      ],
      steps: ['Open a match in Match analysis.', 'Go to Analysis → Players → Comparison, or press ⇄ next to a player in the table.', 'Pick the two players and the moment: 10, 20, 30 minutes or the end.'],
      faq: [
        ['Why is net worth not shown at 10 minutes?', 'Match data records gold earned per minute, not net worth. LastPick shows gold earned at each minute and net worth at the end, rather than inventing a number.'],
        ['Can I compare players from different matches?', 'Not yet: the comparison is inside one match.'],
      ],
      related: ['match-analysis', 'player-stats', 'counter-picks'],
    },
    ru: {
      title: 'Сравнение игроков матча Dota 2 — золото, опыт и предметы по минутам',
      description: 'Сравните двух игроков одного матча Dota 2 на 10, 20 и 30 минутах: золото, опыт, добивания, убийства, тайминги предметов и кто когда был впереди.',
      h1: 'Сравнение двух игроков матча Dota 2',
      lead: 'Не только у кого больше нетворс в конце — а как развивалось противостояние двух игроков: кто лучше начал, когда лидерство перешло, кто раньше собрал ключевой предмет.',
      cta: { label: 'Открыть матч для сравнения', href: '/?match' },
      shot: { file: 'compare', alt: 'Сравнение двух игроков одного матча: выбор момента и график лидерства' },
      sections: [
        { h: 'Что можно сравнить', list: ['Любых двух из десяти игроков — соперника по линии, двух керри или двух союзников.', 'Заработанное золото, золото и опыт в минуту, добивания, денаи, убийства, смерти и выкупы на 10, 20 и 30 минутах и в конце.', 'Кто был впереди по золоту, опыту или добиваниям поминутно, и каждую смену лидера — с ключевыми моментами, которые с ней совпали.', 'Тайминги ключевых предметов рядом.', 'Несколько простых выводов: например, кто лучше начал или кто раньше собрал общий предмет.'] },
        { h: 'Только настоящие цифры', p: ['Значение на минуте берётся из поминутной записи реплея или из событий до этой минуты. Цифры, которые есть только итогом матча, — нетворс, урон, помощь — показываются только в конце и никогда не размазываются по времени. Отметка, до которой игра не дошла, отключается, а не заполняется.', 'Общего балла «кто лучше» нет: керри и саппорт играют в разные игры, поэтому LastPick сравнивает, а не оценивает.'] },
      ],
      steps: ['Откройте матч в «Анализе матча».', 'Перейдите в «Анализ» → «Игроки» → «Сравнение» или нажмите ⇄ рядом с игроком в таблице.', 'Выберите двух игроков и момент: 10, 20, 30 минут или конец.'],
      faq: [
        ['Почему нетворс не показан на 10-й минуте?', 'Данные матча записывают поминутно заработанное золото, а не нетворс. LastPick показывает заработанное золото на каждой минуте и нетворс в конце, а не придумывает цифру.'],
        ['Можно ли сравнить игроков из разных матчей?', 'Пока нет: сравнение работает внутри одного матча.'],
      ],
      related: ['match-analysis', 'player-stats', 'counter-picks'],
    },
  },

  'player-stats': {
    en: {
      title: 'Dota 2 Player Stats — Hero Pool, Form & Weekly Review | LastPick',
      description: 'Find any Dota 2 player by ID, link or nickname: rank, win rate, hero pool and strongest heroes, recent form, a weekly review and goals to track.',
      h1: 'Dota 2 player stats and hero pool',
      lead: 'Enter a Dota ID, a Steam, OpenDota, STRATZ or Dotabuff link, or a nickname. LastPick turns the match history into answers: which heroes really work for you, how this week went, and what to work on.',
      cta: { label: 'Find a player', href: '/?profile' },
      shot: { file: 'profile', alt: 'A player profile: the weekly review on the overview tab' },
      sections: [
        { h: 'What the profile shows', list: ['Rank, win rate and recent form: the last 20 games with a streak.', 'A weekly review: this week against the week before.', 'Your hero pool: strongest heroes (win rate against the meta, weighted by games), comfort picks, hidden gems and heroes worth learning.', 'Results by patch, and a comparison with a friend you often play with.', 'Goals: track one improvement from a match review on a hero and see if it holds.'] },
        { h: 'Your pool in the draft', p: ['Connect your profile and the draft can recommend counters only from heroes you actually play — sorted by counter strength, by comfort, or both. Add up to ten favourite heroes to always keep them in the pool.'] },
        { h: 'How it works', p: ['Profiles are loaded straight into your browser. “Strongest” is not raw win rate: a few lucky games do not beat a long record, so the edge over the meta is weighted by the number of games. Turbo is counted separately and never mixed with normal games.'] },
      ],
      steps: ['Open “My profile” and enter your Dota ID, a link or a nickname.', 'Press “This is me” to keep it on this device — or sign in with Steam to have it everywhere.', 'Use the tabs: Overview, Heroes, Patches, Friends and the profile card to share.'],
      faq: [
        ['Why do I see 0 games?', 'Your match data is hidden. In Dota 2 turn on “Expose Public Match Data” (Settings → Options → Social) and play a match: games from then on will show up.'],
        ['Do I need to sign in?', 'No. Signing in with Steam is optional — it keeps your favourite heroes, roles and goals on every device.'],
      ],
      related: ['counter-picks', 'match-analysis', 'player-comparison'],
    },
    ru: {
      title: 'Статистика игрока Dota 2 — пул героев, форма и итоги недели | LastPick',
      description: 'Найдите любого игрока Dota 2 по ID, ссылке или нику: ранг, винрейт, пул и сильнейшие герои, текущая форма, итоги недели и цели для прогресса.',
      h1: 'Статистика игрока и пул героев в Dota 2',
      lead: 'Введите Dota ID, ссылку на Steam, OpenDota, STRATZ или Dotabuff или ник. LastPick превращает историю матчей в ответы: какие герои у вас действительно работают, как прошла неделя и над чем работать.',
      cta: { label: 'Найти игрока', href: '/?profile' },
      shot: { file: 'profile', alt: 'Профиль игрока: итоги недели на вкладке «Обзор»' },
      sections: [
        { h: 'Что показывает профиль', list: ['Ранг, винрейт и текущая форма: последние 20 игр и серия.', 'Итоги недели: эта неделя против предыдущей.', 'Ваш пул героев: сильнейшие (винрейт относительно меты с учётом числа игр), комфортные, недооценённые и герои, которых стоит выучить.', 'Результаты по патчам и сравнение с другом, с которым вы часто играете.', 'Цели: возьмите один пункт из разбора матча на герое и следите, держится ли улучшение.'] },
        { h: 'Ваш пул в драфте', p: ['Подключите профиль — и драфт будет советовать контрпики только из героев, на которых вы реально играете, по силе контрпика, по комфорту или вместе. Добавьте до десяти любимых героев, чтобы они всегда были в пуле.'] },
        { h: 'Как это работает', p: ['Профили загружаются прямо в браузере. «Сильнейшие» — не голый винрейт: несколько удачных игр не перевесят долгую историю, поэтому преимущество над метой взвешивается числом игр. Турбо считается отдельно и не смешивается с обычными играми.'] },
      ],
      steps: ['Откройте «Мой профиль» и введите Dota ID, ссылку или ник.', 'Нажмите «Это я», чтобы запомнить профиль на этом устройстве, — или войдите через Steam, чтобы он был везде.', 'Пользуйтесь вкладками: «Обзор», «Герои», «Патчи», «Друзья» и «Карточка» для отправки.'],
      faq: [
        ['Почему у меня 0 игр?', 'Данные матчей скрыты. В Dota 2 включите «Общедоступная история матчей» (Настройки → Опции → Социальное) и сыграйте матч: игры с этого момента начнут появляться.'],
        ['Нужно ли входить в аккаунт?', 'Нет. Вход через Steam — по желанию: он хранит любимых героев, роли и цели на всех устройствах.'],
      ],
      related: ['counter-picks', 'match-analysis', 'player-comparison'],
    },
  },
};
