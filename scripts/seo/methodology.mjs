import { absUrl, appLink, esc, frame, pageUrl, SITE } from './render.mjs';

/**
 * /methodology: how every number on LastPick is computed — the page to link to
 * (and to be linked from). Written from the code, not from marketing: the
 * constants are the ones in src/config.ts, src/scoring/*, scripts/seo/heroes.mjs;
 * the live figures (matches, window, date) come from the dataset of the build.
 * The Russian text is written for Russian-speaking players, not translated.
 */

const fmtN = (lang, n) => Math.round(n).toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-GB');
const fmtD = (lang, d) => new Date(d).toLocaleDateString(lang === 'ru' ? 'ru-RU' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

const TEXT = {
  en: (x) => ({
    title: 'Methodology — How LastPick Calculates Dota 2 Counters and Win Chance',
    description: 'How LastPick computes counter picks, the draft win chance (about 60% accurate on real matches), tier lists, builds and lane partners: data, formulas and limits.',
    h1: 'How LastPick calculates counters, tiers and draft win chance',
    lead: 'Every number on LastPick comes from public match statistics and a few plain formulas. This page lists them all, with the limits: what the data can say and what it cannot.',
    toc: 'On this page',
    sections: [
      { id: 'data', h: 'The data', p: [
        `Hero-vs-hero and same-team statistics, positions and builds come from STRATZ; hero names, roles and attributes from OpenDota. Right now the dataset covers ${x.matches} matches of patch ${x.patch}, updated ${x.date}.`,
        'The window is the last 30 days, but never before the current patch: old matches of another balance would mix two different games. For the first 7 days of a patch the window is filled up with pre-patch days at a quarter of their weight, so the new meta dominates while the sample stays usable.',
        'Matches are split into four rank brackets — Herald–Guardian, Crusader–Archon, Legend–Ancient and Divine–Immortal — and every number can be read for one bracket or for all ranks.',
        'The data is refreshed every day. Each refresh passes 13 consistency checks (games add up, both sides of a pair agree, no missing heroes); if anything fails, the previous day\'s data stays online unchanged.',
      ] },
      { id: 'advantage', h: 'Matchup advantage', p: [
        'A raw win rate against a hero mixes two things: how strong a hero is in general and how it does against this particular opponent. A hero with a 55% win rate looks like a "counter" to everyone. LastPick removes the general part:',
      ], formula: ['expected(A vs B) = winrate(A) − (winrate(B) − 50)', 'advantage(A vs B) = winrate(A vs B) − expected(A vs B)'], after: [
        'So +3 means "A wins 3 percentage points more against B than both heroes\' usual win rates predict". Small samples are pulled toward zero: the advantage is multiplied by games / (games + 60), so a pair seen 60 times keeps half of its value and a pair seen 6 000 times keeps 99%. Pairs with fewer than 20 games are not used at all.',
      ] },
      { id: 'counters', h: 'Counter picks against the whole enemy team', p: [
        'Most sites show counters to one hero. LastPick ranks every hero against the whole enemy draft at once — up to five heroes — for your position and rank:',
      ], list: [
        'the score is the median of the matchup advantages against the enemies: the typical matchup, so one extreme pair cannot carry or sink a hero on its own;',
        'a candidate must have data against every enemy, otherwise it is not shown — a hero that looks good against three enemies and unknown against two would win unfairly;',
        'with allies picked, the median teammate synergy is added at half weight, and the laning result with your lane partner at 0.15;',
        'how typical the hero is for the position adds or takes at most 0.8 points — too little to override the matchups;',
        'finally the score is scaled by 0.3 + 0.7 × confidence, where confidence = √(average games / 400), capped at 1: a hero with thin data is pulled toward zero.',
      ], after: ['A hero is offered for a position only if players really play it there: at least 8% of its games and 500 games at that position in the window.'] },
      { id: 'win-chance', h: 'Draft win chance', p: [
        'With both teams complete, LastPick estimates each team\'s chance from three parts, each in win-rate points: hero strength (every hero\'s win rate minus 50, yours minus theirs), all 25 matchup advantages between the teams, and teammate synergy (your 10 pairs minus theirs). The sum becomes a probability:',
      ], formula: ['chance = 1 / (1 + e^(−0.0345 × edge))'], after: [
        'The slope 0.0345 was fitted on about 4 000 public ranked matches; the three parts got nearly equal weights. On matches the fit had not seen, the draft alone picked the winner about 60% of the time.',
        '60% is the honest ceiling of a draft: it is clearly better than a coin, and far from certain. The other 40% is the game — laning, timings, mistakes, who plays better. A 58% draft is a real edge over many games, not a promise for this one.',
      ] },
      { id: 'tiers', h: 'Tier list and the rank curve', p: [
        'The meta table ranks heroes in the chosen rank and position by win rate pulled toward 50% by 1 000 games: (wins + 500) / (games + 1 000). That keeps a rarely picked hero with a lucky streak out of the top. Tiers are shares of the listed heroes: S is the top 10%, then A 20%, B 35%, C 20% and D the rest.',
        'Pick rate is the share of matches with the hero (in the chosen role). The rank curve is the hero\'s win rate in each of the four brackets; a difference of 1.5 points or more between Herald–Guardian and Divine–Immortal is called a trend.',
      ] },
      { id: 'builds', h: 'Builds, teammates and lane partners', p: [
        'A build is what players buy and pick on the hero at a position: starting items, boots, the core items bought in at least 35% of games in the order of their typical minute, situational items, skill order and talents. It is one build for every rank, taken from strong players\' games when there are enough of them.',
        'Best teammates are measured like counters but on the same team: the win rate of a team with both heroes against both heroes\' usual win rates. Lane partners use the laning-stage result (won or lost lane) of the two heroes on the same lane, against the hero\'s usual lane win share, shrunk by lanes / (lanes + 150).',
      ] },
      { id: 'limits', h: 'What the numbers cannot tell', list: [
        'Statistics describe the average player of a bracket, not you: a hero you have played 300 times is worth more than a +2 counter you never played. Your profile\'s hero pool can be fed into the draft for exactly this reason.',
        'A bracket is wide: Crusader–Archon covers thousands of MMR.',
        'In the first days of a patch the sample is small and the pre-patch days still count a little.',
        'The numbers say what tends to happen, not why: a matchup can be good because of a spell interaction or because the heroes are picked by different kinds of players.',
        'Pro matches are not in the data: this is public-match Dota.',
      ] },
    ],
    cta: 'Try it on your next draft',
    ctaBtn: 'Open the draft',
    seeAlso: 'See it in action',
    links: [['heroes', 'Dota 2 meta heroes — tiers by rank and role'], ['counter-picks', 'Counter picks for your draft']],
  }),
  ru: (x) => ({
    title: 'Методология LastPick — как считаются контрпики и шанс на победу',
    description: 'Как LastPick считает контрпики в Dota 2, шанс на победу драфта (около 60% точности на реальных матчах), тир-лист, сборки и напарников по линии: данные, формулы, ограничения.',
    h1: 'Как LastPick считает контрпики, тиры и шанс на победу драфта',
    lead: 'Все цифры на сайте — это статистика публичных матчей и несколько простых формул. Здесь собраны все формулы и честно сказано, где данные заканчиваются.',
    toc: 'Содержание',
    sections: [
      { id: 'data', h: 'Откуда данные', p: [
        `Противостояния героев, связки, позиции и сборки — из STRATZ; имена, роли и атрибуты героев — из OpenDota. Сейчас в базе ${x.matches} матчей патча ${x.patch}, последнее обновление — ${x.date.replace(/\.$/, '')}.`,
        'Берём последние 30 дней, но не раньше выхода текущего патча: матчи на другом балансе — это по сути другая игра. Первую неделю после патча, пока свежих игр мало, окно добирается днями до патча с весом в четверть — новая мета всё равно перевешивает.',
        'Матчи разбиты на четыре группы рангов: Рекрут–Страж, Рыцарь–Герой, Легенда–Властелин и Божество–Титан. Любую цифру можно смотреть по своему рангу или по всем сразу.',
        'Данные обновляются каждый день. Перед публикацией они проходят 13 проверок (сходятся ли игры, совпадают ли обе стороны пары, нет ли пропавших героев). Если хоть одна не прошла — на сайте остаются вчерашние данные.',
      ] },
      { id: 'advantage', h: 'Преимущество в противостоянии', p: [
        'Голый винрейт против героя смешивает две вещи: насколько герой силён вообще и как он играет именно против этого соперника. Герой с винрейтом 55% «контрит» всех подряд. Поэтому мы вычитаем общую силу:',
      ], formula: ['ожидаемый(A против B) = винрейт(A) − (винрейт(B) − 50)', 'преимущество(A против B) = винрейт(A против B) − ожидаемый(A против B)'], after: [
        '+3 значит: A побеждает B на 3 процентных пункта чаще, чем предсказывают обычные винрейты обоих героев. Маленькие выборки прижимаются к нулю — преимущество умножается на игры / (игры + 60): у пары с 60 играми остаётся половина значения, у пары с 6 000 играми — 99%. Пары меньше чем с 20 играми не учитываются вовсе.',
      ] },
      { id: 'counters', h: 'Контрпики против всей вражеской пятёрки', p: [
        'Большинство сайтов показывают контрпики к одному герою. LastPick оценивает каждого героя сразу против всего вражеского драфта — до пяти героев — под твою позицию и твой ранг:',
      ], list: [
        'оценка — медиана преимуществ против врагов, то есть типичное противостояние: одна крайняя пара не может в одиночку вытащить или утопить героя;',
        'у кандидата должны быть данные против каждого врага, иначе он не показывается — иначе герой, неплохой против троих и неизвестный против двоих, выигрывал бы нечестно;',
        'если союзники уже выбраны, добавляется медианная связка с ними (с половинным весом) и то, как кандидат стоит на линии с напарником (вес 0,15);',
        'насколько герой типичен для позиции, добавляет или отнимает максимум 0,8 пункта — слишком мало, чтобы перебить противостояния;',
        'в конце оценка умножается на 0,3 + 0,7 × уверенность, где уверенность = √(среднее число игр / 400), не больше 1: герой с тонкими данными прижимается к нулю.',
      ], after: ['На позицию предлагаются только герои, которых там реально играют: не меньше 8% их игр и 500 матчей на этой позиции за окно.'] },
      { id: 'win-chance', h: 'Шанс на победу драфта', p: [
        'Когда обе команды собраны, LastPick считает шанс каждой из трёх частей, каждая в пунктах винрейта: сила героев (винрейт каждого минус 50, ваши минус их), все 25 противостояний между командами и связки внутри команд (ваши 10 пар минус их). Сумма переводится в вероятность:',
      ], formula: ['шанс = 1 / (1 + e^(−0,0345 × перевес))'], after: [
        'Коэффициент 0,0345 подобран на ~4 000 публичных рейтинговых матчей, и три части получили почти равные веса. На матчах, которых подбор не видел, один только драфт угадывал победителя примерно в 60% игр.',
        '60% — честный потолок драфта: заметно лучше монетки, но далеко не гарантия. Остальные 40% решает игра — линии, тайминги, ошибки, кто сильнее играет. Драфт на 58% даёт реальный перевес на дистанции, а не обещание победы в конкретной катке.',
      ] },
      { id: 'tiers', h: 'Тир-лист и кривая по рангам', p: [
        'В таблице меты герои выбранного ранга и позиции ранжируются по винрейту, подтянутому к 50% на 1 000 игр: (победы + 500) / (игры + 1 000). Так редкий герой с удачной серией не попадает в топ. Тиры — доли списка: S — лучшие 10%, затем A 20%, B 35%, C 20% и D остальные.',
        'Пикрейт — доля матчей с героем (в выбранной роли). Кривая по рангам — винрейт героя на каждой из четырёх групп рангов; разница от 1,5 пункта между Рекрутом–Стражем и Божеством–Титаном считается трендом: герой «растёт с рангом» или «сильнее внизу».',
      ] },
      { id: 'builds', h: 'Сборки, союзники и напарники по линии', p: [
        'Сборка — то, что игроки покупают и берут на герое на этой позиции: стартовые предметы, сапоги, основные предметы (их покупают хотя бы в 35% игр) в порядке типичной минуты, ситуативные предметы, порядок навыков и таланты. Сборка одна для всех рангов — по играм сильных игроков, когда их достаточно.',
        'Лучшие союзники считаются как контрпики, только в одной команде: винрейт команды с обоими героями против их обычных винрейтов. Напарники по линии — по итогу лайнинга (выиграна или проиграна линия) двух героев на одной линии против того, как герой обычно стоит на линии; с поправкой линии / (линии + 150).',
      ] },
      { id: 'limits', h: 'Чего цифры не скажут', list: [
        'Статистика описывает среднего игрока ранга, а не тебя: герой, на котором у тебя 300 игр, стоит больше контрпика на +2, который ты ни разу не играл. Именно поэтому в драфт можно подключить свой пул героев из профиля.',
        'Группа рангов широкая: Рыцарь–Герой — это тысячи MMR.',
        'В первые дни патча выборка маленькая, а дни до патча ещё немного учитываются.',
        'Цифры говорят, что обычно происходит, но не почему: противостояние может быть хорошим из-за взаимодействия способностей, а может — потому что этих героев берут разные игроки.',
        'Про-матчей в данных нет: это статистика публичной Доты.',
      ] },
    ],
    cta: 'Проверь на своём следующем драфте',
    ctaBtn: 'Открыть драфт',
    seeAlso: 'Посмотреть в деле',
    links: [['heroes', 'Мета-герои Dota 2 — тиры по рангу и роли'], ['counter-picks', 'Контрпики под твой драфт']],
  }),
};

export function renderMethodology(lang, facts) {
  const x = { matches: fmtN(lang, facts.matches), patch: facts.patch, date: fmtD(lang, facts.generatedAt) };
  const c = TEXT[lang](x);
  const slug = 'methodology';
  const body = `<main class="wrap legal method">
<div class="hero">
<h1>${esc(c.h1)}</h1>
<p class="lead">${esc(c.lead)}</p>
</div>
<nav class="toc" aria-label="${esc(c.toc)}"><b>${esc(c.toc)}</b>${c.sections.map((s) => `<a href="#${s.id}">${esc(s.h)}</a>`).join('')}</nav>
${c.sections.map((s) => `<section id="${s.id}">
<h2>${esc(s.h)}</h2>
${(s.p ?? []).map((t) => `<p>${esc(t)}</p>`).join('\n')}
${s.formula ? `<pre class="formula">${s.formula.map(esc).join('\n')}</pre>` : ''}
${s.list ? `<ul>${s.list.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
${(s.after ?? []).map((t) => `<p>${esc(t)}</p>`).join('\n')}
</section>`).join('\n')}
<section><h2>${esc(c.seeAlso)}</h2><div class="cards">${c.links.map(([s, t]) => `<a href="${pageUrl(s, lang)}">${esc(t)}</a>`).join('')}</div></section>
<div class="cta"><p>${esc(c.cta)}</p><a class="btn" href="${esc(appLink('/', lang))}">${esc(c.ctaBtn)}</a></div>
</main>`;
  const ld = [
    { '@context': 'https://schema.org', '@type': 'TechArticle', headline: c.h1, description: c.description, url: absUrl(slug, lang), inLanguage: lang, dateModified: facts.generatedAt, author: { '@type': 'Organization', name: 'LastPick', url: `${SITE}/` }, publisher: { '@type': 'Organization', name: 'LastPick', url: `${SITE}/` } },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'LastPick', item: absUrl(null, lang) },
      { '@type': 'ListItem', position: 2, name: c.h1, item: absUrl(slug, lang) },
    ] },
  ];
  return frame({ lang, slug, section: null, title: c.title, description: c.description, ld, body });
}
