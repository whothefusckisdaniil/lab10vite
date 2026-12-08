import type { Lang } from '../i18n';
import { plural } from './strings';

/**
 * Captions with a wink: a few variants per threshold, picked by the player's
 * id so the same story reads the same on every visit. `{v}` is filled in by
 * the caller (already formatted); `{v|a|b|c}` is the plural of the number v
 * (as in strings.ts). Comparisons are with things that do not
 * change between patches (the Moon, days, films) — never game prices.
 */

export type JokeFamily =
  | 'matches' | 'hours' | 'winrate' | 'kills' | 'deaths' | 'deathless' | 'worst'
  | 'heroDamage' | 'towerDamage' | 'healing' | 'gold' | 'lastHits' | 'denies'
  | 'pool' | 'loyal' | 'curse' | 'item' | 'trap' | 'rapier'
  | 'night' | 'evening' | 'marathon' | 'break' | 'fastest' | 'dayStreak'
  | 'solo' | 'party' | 'badges';

/** [from value, variants] — the first bucket whose bar the value reaches wins; order high → low. */
type Table = Record<JokeFamily, [number, string[]][]>;

const RU: Table = {
  matches: [
    [1500, ['Ты точно выходил из дома в этом году?', 'Dota — это не игра. Это место жительства.']],
    [700, ['Почти каждый день — матч. Иногда три.', 'Стабильность уровня «работа на полставки».']],
    [200, ['Здоровый баланс между Dota и жизнью. Почти.', 'Достаточно, чтобы помнить все патчноуты.']],
    [0, ['Каждый матч — на вес золота.', 'Мало, но с душой.']],
  ],
  hours: [
    [1000, ['Это больше месяца без перерыва. Вода, ты пил воду?', 'За это время можно выучить язык. Ты выучил Dota.']],
    [300, ['Это {v} {v|сутки|суток|суток} подряд — как длинный отпуск, только в таверне.', 'Хватило бы на {f} {f|фильм|фильма|фильмов}. Ты выбрал Dota.']],
    [0, ['Аккуратно и со вкусом.', 'Как раз чтобы не надоело.']],
  ],
  winrate: [
    [55, ['Этот год ты провёл в плюсе. Заслуженно.', 'Противники запомнили твой ник.']],
    [50, ['Больше побед, чем поражений. Так и держать.', 'Чуть-чуть в плюс — а это главное.']],
    [45, ['Почти ровно. Следующий год — твой.', 'Монетка тоже была бы около 50%. Но с монеткой не так весело.']],
    [0, ['Главное — не винрейт, а впечатления. Правда же?', 'Характер закаляется именно так.']],
  ],
  kills: [
    [5000, ['Целая армия героев отправилась в таверну. По твоей вине.', 'Противники называют тебя по имени. Шёпотом.']],
    [1000, ['Каждое из них — маленький праздник.', 'Неплохой счёт для одного человека.']],
    [0, ['Убийства — не главное. Главное — ассисты. Наверное.', 'Качество важнее количества.']],
  ],
  deaths: [
    [3000, ['В таверне для тебя держат отдельный столик.', 'Ты знаешь экран смерти лучше, чем рабочий стол.']],
    [1000, ['Каждая смерть чему-то учит. Ты много учился.', 'Таверна узнаёт тебя по шагам.']],
    [0, ['Бережёшь себя — и правильно.', 'Умирать — это не твоё.']],
  ],
  deathless: [
    [20, ['{v} {v|игра|игры|игр} без единой смерти. Ты вообще смертный?', 'Бессмертие — это навык. У тебя он есть.']],
    [1, ['{v} {v|игра|игры|игр} без единой смерти. Чистая работа.', 'Иногда ты просто неуловим.']],
    [0, ['Ни одной игры без смерти. Зато какие были драки!', 'Бессмертие — в следующем году.']],
  ],
  worst: [
    [15, ['{v} {v|смерть|смерти|смертей} в одном матче. Мы не осуждаем. Почти.', 'Бывает. Главное — ты дошёл до конца.']],
    [0, ['Тяжёлая игра, но ты остался в ней до конца.', 'Этот матч лучше не пересматривать.']],
  ],
  heroDamage: [
    [0, ['Если считать урон километрами — ты долетел бы до Луны {v} {v|раз|раза|раз}.', 'Если урон — это километры, до Луны ты слетал {v} {v|раз|раза|раз}.']],
  ],
  towerDamage: [
    [300000, ['Строители Древних тебя ненавидят.', 'Башни плачут, когда видят тебя на миникарте.']],
    [50000, ['Башни сами себя не снесут. Но ты помогал.', 'Пушить — тоже искусство.']],
    [0, ['Башни? Пусть стоят, им и так тяжело.', 'Ты больше по героям, чем по зданиям.']],
  ],
  healing: [
    [200000, ['Медицинская лицензия — оформлена.', 'Союзники живы благодаря тебе. Им стоит сказать спасибо.']],
    [20000, ['Подлечить союзника — святое дело.', 'Немного заботы никому не мешает.']],
    [0, ['Лечение — не твоё. И это нормально.', 'Лучшее лечение — убить врага первым.']],
  ],
  gold: [
    [3000000, ['Столько золота — лавка закрылась на переучёт.', 'Ты — главный клиент секретной лавки.']],
    [500000, ['Хватило бы скупить лавку целиком. Несколько раз.', 'Экономика держится на тебе.']],
    [0, ['Каждая монета на счету.', 'Не в золоте счастье. Но и в нём тоже.']],
  ],
  lastHits: [
    [50000, ['Это население небольшого города. Крипов, правда.', 'Крипы рассказывают о тебе страшные истории.']],
    [5000, ['Целая армия — и вся тебе в карман.', 'Фарм не ждёт.']],
    [0, ['Крипы — это скучно. Драки — вот где жизнь.', 'Ты фармил героев, а не крипов.']],
  ],
  denies: [
    [5000, ['Ты не отдал врагу {v} {v|крипа|крипов|крипов}. Жадность — тоже стратегия.', 'Мидеры противника тебя запомнили.']],
    [0, ['Добивать своих — не по-товарищески. Ты так и думал.', 'Денаи — для мидеров. Ты выше этого.']],
  ],
  pool: [
    [80, ['Ты попробовал почти всех. Коллекционер.', 'Пул героев шире, чем у некоторых команд.']],
    [30, ['Разнообразие — твоё второе имя.', 'Хороший выбор — это когда выбор есть.']],
    [0, ['Немного героев, зато своих.', 'Зачем много, если есть любимые?']],
  ],
  loyal: [
    [40, ['Это уже не герой. Это отношения.', 'Верность уровня «лебеди».']],
    [20, ['Любимчик года определён.', 'У каждого должен быть свой герой.']],
    [0, ['Любимчик есть, но ревновать некому.', 'Ты ровно любишь всех.']],
  ],
  curse: [
    [0, ['Не твой герой. Возможно, никогда.', 'Тот самый герой, которого брать «ещё один разок» не стоило.']],
  ],
  item: [
    [0, ['Без неё ты не выходишь из фонтана.', 'Если бы у предметов были фан-клубы — ты был бы президентом.']],
  ],
  trap: [
    [0, ['Собираешь часто, побеждаешь — реже. Может, пора расстаться?', 'Красивая, дорогая и… не помогает.']],
  ],
  rapier: [
    [5, ['Рапира — {v} {v|раз|раза|раз}. Ты любишь жить опасно.', 'Риск — твоё второе имя.']],
    [1, ['Ты собрал Рапиру. Смело. Очень смело.', 'Был момент, когда весь сервер смотрел на тебя.']],
  ],
  night: [
    [0, ['Матч в {v}. Почему? Не отвечай.', 'Сон — для слабых. Видимо.']],
  ],
  evening: [
    [0, ['Самый поздний старт — {v}. Режим, уважаем.', 'Ты ложишься вовремя. Редкий талант.']],
  ],
  marathon: [
    [10, ['{v} {v|матч|матча|матчей} подряд. Вставать хоть иногда нужно.', 'Это был не вечер. Это была смена.']],
    [0, ['«Ещё одну — и спать», — сказал ты {v} {v|раз|раза|раз}.', '«Последняя катка» — повторено несколько раз.']],
  ],
  break: [
    [60, ['{v} {v|день|дня|дней} без Dota. А потом ты вернулся. Все возвращаются.', 'Долгая пауза — и снова в бой.']],
    [0, ['{v} {v|день|дня|дней} отдыха. Заслуженно.', 'Даже героям нужен отпуск.']],
  ],
  fastest: [
    [-20, ['Победа за {v} мин. Противник не успел понять, что случилось.', 'Быстрее, чем остывает чай.']],
    [-1000, ['Чисто, без лишней суеты.', 'Пришёл, увидел, снёс трон.']],
  ],
  dayStreak: [
    [30, ['{v} {v|день|дня|дней} подряд. Это уже привычка. Хорошая? Решай сам.', 'Ни дня без Dota.']],
    [7, ['{v} {v|день|дня|дней} подряд — целая неделя и больше.', 'Ритм, достойный уважения.']],
    [0, ['Ты играешь, когда хочется. Так и надо.', 'Без фанатизма.']],
  ],
  solo: [
    [0, ['Одинокий волк. Сам себе команда.', 'Друзья, где вы?']],
  ],
  party: [
    [0, ['С друзьями даже поражения веселее.', 'Командная игра — это про тебя.']],
  ],
  badges: [
    [10, ['Полка с трофеями почти заполнена.', 'Коллекция, которой можно гордиться.']],
    [4, ['Хороший улов за год.', 'Есть чем похвастаться.']],
    [0, ['Пустые места — это цели на следующий год.', 'Начало коллекции положено.']],
  ],
};

const EN: Table = {
  matches: [
    [1500, ['Did you leave the house at all this year?', 'Dota is not a game. It is an address.']],
    [700, ['A match almost every day. Sometimes three.', 'Part-time-job levels of commitment.']],
    [200, ['A healthy Dota-life balance. Almost.', 'Enough to remember every patch note.']],
    [0, ['Every match counts.', 'Few, but with heart.']],
  ],
  hours: [
    [1000, ['That is over a month non-stop. Did you drink water?', 'People learn languages in that time. You learned Dota.']],
    [300, ['That is {v} {v|day|days} straight — a long holiday, in the tavern.', 'Enough for {f} {f|film|films}. You chose Dota.']],
    [0, ['Neat and tasteful.', 'Just enough not to get bored.']],
  ],
  winrate: [
    [55, ['You spent this year in the green. Deservedly.', 'Opponents remember your name.']],
    [50, ['More wins than losses. Keep it up.', 'A little in the plus — that is what counts.']],
    [45, ['Nearly even. Next year is yours.', 'A coin would be near 50% too. Less fun though.']],
    [0, ['It is not the win rate, it is the memories. Right?', 'This is how character is built.']],
  ],
  kills: [
    [5000, ['A whole army of heroes went to the tavern. Your fault.', 'Enemies say your name. Quietly.']],
    [1000, ['Each one a small celebration.', 'Not bad for one person.']],
    [0, ['Kills are not everything. Assists are. Probably.', 'Quality over quantity.']],
  ],
  deaths: [
    [3000, ['The tavern keeps a table for you.', 'You know the death screen better than your desktop.']],
    [1000, ['Every death teaches something. You studied a lot.', 'The tavern knows your footsteps.']],
    [0, ['You take care of yourself. Good.', 'Dying is not your thing.']],
  ],
  deathless: [
    [20, ['{v} {v|game|games} without a single death. Are you even mortal?', 'Immortality is a skill. You have it.']],
    [1, ['{v} {v|game|games} without a single death. Clean work.', 'Sometimes you are just untouchable.']],
    [0, ['Not one deathless game. But what fights!', 'Immortality — next year.']],
  ],
  worst: [
    [15, ['{v} {v|death|deaths} in one match. No judgement. Almost.', 'It happens. You stayed till the end.']],
    [0, ['A rough one, but you stayed till the end.', 'Maybe do not rewatch this one.']],
  ],
  heroDamage: [
    [0, ['If damage were kilometres, you would have flown to the Moon {v} {v|time|times}.', 'Damage as kilometres: to the Moon, {v} {v|time|times}.']],
  ],
  towerDamage: [
    [300000, ['Ancient builders hate you.', 'Towers cry when they see you on the minimap.']],
    [50000, ['Towers do not take themselves. You helped.', 'Pushing is an art too.']],
    [0, ['Towers? Let them stand, they have it hard enough.', 'More into heroes than buildings.']],
  ],
  healing: [
    [200000, ['Medical licence — granted.', 'Your allies are alive thanks to you. They should say so.']],
    [20000, ['Healing an ally is a sacred duty.', 'A little care never hurts.']],
    [0, ['Healing is not your thing. That is fine.', 'The best heal is killing the enemy first.']],
  ],
  gold: [
    [3000000, ['So much gold the shop closed for stocktaking.', 'The secret shop’s best customer.']],
    [500000, ['Enough to buy the whole shop. Several times.', 'The economy runs on you.']],
    [0, ['Every coin counts.', 'Money is not everything. But it helps.']],
  ],
  lastHits: [
    [50000, ['That is the population of a small town. Of creeps.', 'Creeps tell scary stories about you.']],
    [5000, ['A whole army — straight into your pocket.', 'The farm waits for no one.']],
    [0, ['Creeps are boring. Fights are where it is at.', 'You farmed heroes, not creeps.']],
  ],
  denies: [
    [5000, ['You denied the enemy {v} {v|creep|creeps}. Greed is a strategy too.', 'Enemy mid players remember you.']],
    [0, ['Killing your own is not very friendly. You agreed.', 'Denies are for mid players. You are above that.']],
  ],
  pool: [
    [80, ['You tried almost everyone. A collector.', 'A hero pool wider than some teams’.']],
    [30, ['Variety is your middle name.', 'A good choice is having a choice.']],
    [0, ['Few heroes, but your own.', 'Why many when you have favourites?']],
  ],
  loyal: [
    [40, ['This is not a hero any more. It is a relationship.', 'Swan-level loyalty.']],
    [20, ['The favourite of the year is decided.', 'Everyone needs their hero.']],
    [0, ['A favourite, but nobody gets jealous.', 'You love them all equally.']],
  ],
  curse: [
    [0, ['Not your hero. Maybe never.', 'The one you should not have picked “one more time”.']],
  ],
  item: [
    [0, ['You do not leave the fountain without it.', 'If items had fan clubs, you would be president.']],
  ],
  trap: [
    [0, ['Built often, won less. Maybe time to break up?', 'Pretty, pricey and… not helping.']],
  ],
  rapier: [
    [5, ['Rapier {v} {v|time|times}. You like living dangerously.', 'Risk is your middle name.']],
    [1, ['You built a Rapier. Bold. Very bold.', 'There was a moment the whole server watched you.']],
  ],
  night: [
    [0, ['A match at {v}. Why? Do not answer.', 'Sleep is for the weak. Apparently.']],
  ],
  evening: [
    [0, ['Latest start: {v}. A healthy schedule, respect.', 'You go to bed on time. A rare talent.']],
  ],
  marathon: [
    [10, ['{v} {v|match|matches} in a row. Standing up is allowed.', 'That was not an evening. That was a shift.']],
    [0, ['“One more and bed”, you said {v} {v|time|times}.', '“Last game” — repeated several times.']],
  ],
  break: [
    [60, ['{v} {v|day|days} without Dota. Then you came back. Everyone does.', 'A long pause — and back into battle.']],
    [0, ['{v} {v|day|days} off. Well earned.', 'Even heroes need a holiday.']],
  ],
  fastest: [
    [-20, ['A win in {v} min. The enemy did not get what happened.', 'Faster than a cup of tea cools down.']],
    [-1000, ['Clean, no fuss.', 'Came, saw, took the throne.']],
  ],
  dayStreak: [
    [30, ['{v} {v|day|days} in a row. A habit now. A good one? Your call.', 'Not a day without Dota.']],
    [7, ['{v} {v|day|days} in a row — over a week.', 'A rhythm worth respect.']],
    [0, ['You play when you feel like it. As you should.', 'No fanaticism.']],
  ],
  solo: [
    [0, ['A lone wolf. A team of one.', 'Friends, where are you?']],
  ],
  party: [
    [0, ['With friends, even losses are more fun.', 'Team play is your thing.']],
  ],
  badges: [
    [10, ['The trophy shelf is nearly full.', 'A collection to be proud of.']],
    [4, ['A good haul for a year.', 'Something to show off.']],
    [0, ['Empty spots are next year’s goals.', 'The collection has begun.']],
  ],
};

const TABLES: Record<Lang, Table> = { ru: RU, en: EN };
const FAMILIES = Object.keys(RU) as JokeFamily[];

/**
 * A caption for the value, or null when none fits. `vars` fill `{v}`, `{f}`…;
 * `nums` are the numbers behind them for plurals (default: v = value).
 * `fastest` takes minus the minutes: shorter wins rank higher.
 */
export function quip(lang: Lang, family: JokeFamily, value: number, seed: number, vars: Record<string, string> = {}, nums: Record<string, number> = {}): string | null {
  const bucket = TABLES[lang][family].find(([min]) => value >= min);
  if (!bucket) return null;
  const variants = bucket[1];
  const text = variants[(Math.abs(seed) + FAMILIES.indexOf(family)) % variants.length];
  const n: Record<string, number> = { v: value, ...nums };
  return text
    .replace(/\{(\w+)\|([^}]+)\}/g, (_, k: string, forms: string) => plural(lang, n[k] ?? 0, forms.split('|')))
    .replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? `{${k}}`);
}

/** Both languages have every family with the same buckets (for tests). */
export function jokeTables() { return TABLES; }
