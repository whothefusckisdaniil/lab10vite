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
    [2000, ['Это уже не хобби. Это вторая работа без зарплаты.', 'Valve должна тебе как минимум открытку.', 'Где-то грустит непрочитанная книга. Много книг.', 'Ты видел больше драфтов, чем некоторые аналитики.', 'Сервера Valve знают тебя по имени.']],
    [1500, ['Ты точно выходил из дома в этом году?', 'Dota — это не игра. Это место жительства.', 'Кнопка «Найти игру» стёрлась до блеска.', 'Если бы за матчи давали мили — ты облетел бы планету.']],
    [1000, ['Тысяча матчей — это не цифра, это образ жизни.', 'По матчу на каждый вечер. И ещё немного сверху.', 'Твоя мышка заслуживает отпуск.', 'Столько матчей — и каждый «последний».']],
    [700, ['Почти каждый день — матч. Иногда три.', 'Стабильность уровня «работа на полставки».', '«Одну катку» ты говорил примерно {v} {v|раз|раза|раз}.', 'Не много и не мало — ровно столько, чтобы скучать по Dota в выходные.']],
    [400, ['Солидно. Dota явно в списке приоритетов.', 'Пара матчей в день — классический рацион.', 'Хватит, чтобы иметь мнение о каждом патче.', 'Не задрот, но и не турист.']],
    [200, ['Здоровый баланс между Dota и жизнью. Почти.', 'Достаточно, чтобы помнить все патчноуты.', 'Заходишь по настроению — и настроение часто.', 'Dota у тебя по расписанию. Уважаем.']],
    [0, ['Каждый матч — на вес золота.', 'Мало, но с душой.', 'Ты играешь в Dota, а не Dota в тебя.', 'Редкий гость — но каждый раз как праздник.']],
  ],
  hours: [
    [1500, ['Это {v} {v|сутки|суток|суток} без сна и еды. Только Dota.', 'За это время можно было отслужить. Ты отслужил в таверне.', 'Это {f} {f|фильм|фильма|фильмов} подряд. Ты выбрал один длинный.', 'Часы есть. Вопросы есть. Ответов не надо.']],
    [1000, ['Это больше месяца без перерыва. Вода, ты пил воду?', 'За это время можно выучить язык. Ты выучил Dota.', 'Это {v} {v|сутки|суток|суток} подряд — длиннее, чем отпуск у большинства.', 'Сериал на {f} {f|серию|серии|серий}? Нет, Dota.']],
    [600, ['Это {v} {v|сутки|суток|суток} — почти месяц в таверне.', 'Хватило бы на {f} {f|фильм|фильма|фильмов}. Ты выбрал Dota.', 'Можно было пройти пешком полстраны. Но зачем?', 'Солидный стаж. Пора просить надбавку.']],
    [300, ['Это {v} {v|сутки|суток|суток} подряд — как длинный отпуск, только в таверне.', 'Хватило бы на {f} {f|фильм|фильма|фильмов}. Ты выбрал Dota.', 'Пара недель жизни — и ни секунды скуки.', 'Неплохо вложенное время. Наверное.']],
    [100, ['Это {v} {v|сутки|суток|суток} чистой Dota.', 'Примерно {f} {f|фильм|фильма|фильмов}. Только интереснее.', 'Ровно столько, чтобы не забыть, как играть.', 'Хватит на пару хороших историй.']],
    [0, ['Аккуратно и со вкусом.', 'Как раз чтобы не надоело.', 'Меньше, чем сезон сериала. Зато сам.', 'Dota по чуть-чуть — лучшая Dota.']],
  ],
  winrate: [
    [60, ['60%+ — это уже не везение. Это почерк.', 'Тиммейтам с тобой повезло. Противникам — нет.', 'Матчмейкинг, кажется, тебя побаивается.', 'Так побеждают те, кто знает, что делает.']],
    [55, ['Этот год ты провёл в плюсе. Заслуженно.', 'Противники запомнили твой ник.', 'Каждый второй — да, и ещё немного сверху.', 'Ранг растёт не просто так.']],
    [52, ['Стабильно в плюсе. Медленно, но верно.', 'Больше побед, чем поражений — и не случайно.', 'Чуть-чуть сильнее среднего. Это и есть рост.', 'Математика на твоей стороне.']],
    [50, ['Больше побед, чем поражений. Так и держать.', 'Чуть-чуть в плюс — а это главное.', 'На грани, но на правильной стороне.', 'Победы обгоняют на полкорпуса.']],
    [48, ['Почти ровно. Следующий год — твой.', 'Монетка тоже была бы около 50%. Но с монеткой не так весело.', 'Пара удачных драфтов — и было бы в плюс.', 'Ничья с вселенной.']],
    [45, ['Чуть-чуть не хватило. Классический год «почти».', 'Каждое поражение — это опыт. Опыта много.', 'Виноваты тиммейты. Официально.', 'Ещё пара побед — и всё бы выглядело иначе.']],
    [0, ['Главное — не винрейт, а впечатления. Правда же?', 'Характер закаляется именно так.', 'Ты играл не ради побед. Ради историй.', 'Зато каждая победа — праздник.']],
  ],
  kills: [
    [10000, ['Десять тысяч фрагов. Таверна просит пощады.', 'Это население небольшого города. Героев, правда.', 'Противники видят тебя в кошмарах.', 'Полоса убийств длиной в год.']],
    [5000, ['Целая армия героев отправилась в таверну. По твоей вине.', 'Противники называют тебя по имени. Шёпотом.', 'Каждый вечер кто-то из врагов звонил маме.', 'Фраги на любой вкус.']],
    [2500, ['Хватит, чтобы заполнить стадион. Только героями.', 'Ты не ищешь драку. Драка ищет тебя.', 'Солидный счёт. Враги в курсе.', 'Есть что вспомнить на килкаме.']],
    [1000, ['Каждое из них — маленький праздник.', 'Неплохой счёт для одного человека.', 'Тысяча с лишним — и каждая с чувством.', 'Скромно, но со вкусом.']],
    [300, ['Не убийца, а стратег.', 'Каждый фраг на счету. Буквально.', 'Ты больше про пользу, чем про цифры.', 'Убивать — не главное. Главное — выжить.']],
    [0, ['Убийства — не главное. Главное — ассисты. Наверное.', 'Качество важнее количества.', 'Пацифист года.', 'Ты пришёл не убивать. Ты пришёл помочь.']],
  ],
  deaths: [
    [6000, ['Таверна выдала тебе абонемент.', 'Экран смерти — твоя заставка.', 'Ты возрождался чаще, чем феникс.', 'Респаун знает тебя в лицо.']],
    [3000, ['В таверне для тебя держат отдельный столик.', 'Ты знаешь экран смерти лучше, чем рабочий стол.', 'Каждая смерть — шанс посмотреть, как играют другие.', 'Выкуп — твой лучший друг.']],
    [1500, ['Каждая смерть чему-то учит. Ты много учился.', 'Таверна узнаёт тебя по шагам.', 'Умирал часто — зато красиво.', 'Ты первым заходишь в драку. И первым из неё выходишь.']],
    [500, ['Бережёшь себя — и правильно.', 'Иногда умирал, но без фанатизма.', 'Смерть — не повод расстраиваться.', 'Средне по больнице. В хорошем смысле.']],
    [0, ['Умирать — это не твоё.', 'Таверна скучает по тебе.', 'Осторожность — тоже стиль.', 'Ты знаешь, где стоят варды. Почти всегда.']],
  ],
  deathless: [
    [50, ['{v} {v|игра|игры|игр} без смертей. Таверна даже не знает, как ты выглядишь.', 'Неуловимость уровня «призрак».', 'Противники до сих пор ищут тебя на карте.', 'Бессмертие — подтверждено.']],
    [20, ['{v} {v|игра|игры|игр} без единой смерти. Ты вообще смертный?', 'Бессмертие — это навык. У тебя он есть.', 'Врагам стоило бы купить вард. Или два.', 'Сухо. Чисто. Красиво.']],
    [5, ['{v} {v|игра|игры|игр} без единой смерти. Чистая работа.', 'Иногда ты просто неуловим.', 'Когда надо — ты умеешь выживать.', 'Ноль в графе «смерти». Приятно, правда?']],
    [1, ['Был матч без единой смерти. Запомни этот день.', 'Хотя бы раз — но идеально.', 'Один раз ты был неуязвим.', 'Чистый ноль. Хоть разок.']],
    [0, ['Ни одной игры без смерти. Зато какие были драки!', 'Бессмертие — в следующем году.', 'Умирать — часть плана.', 'Ты всегда в гуще событий.']],
  ],
  worst: [
    [20, ['{v} {v|смерть|смерти|смертей} в одном матче. Это рекорд. Не тот, но рекорд.', 'Тот матч лучше забыть. Мы помним за тебя.', 'Противник благодарит за золото.', 'Таверна в тот вечер работала только на тебя.']],
    [15, ['{v} {v|смерть|смерти|смертей} в одном матче. Мы не осуждаем. Почти.', 'Бывает. Главное — ты дошёл до конца.', 'Иногда игра просто не идёт.', 'Неудачный день. С кем не бывает.']],
    [0, ['Тяжёлая игра, но ты остался в ней до конца.', 'Этот матч лучше не пересматривать.', 'Не каждый матч должен быть хорошим.', 'Худший — не значит плохой.']],
  ],
  heroDamage: [
    [100, ['Если урон — это километры, ты слетал до Луны {v} {v|раз|раза|раз}. Космонавты завидуют.', 'Это {v} {v|полёт|полёта|полётов} до Луны. Роскосмос, ты слышишь?', 'Урон межпланетного масштаба.', 'NASA хотело бы такой бюджет топлива.']],
    [30, ['Если считать урон километрами — ты долетел бы до Луны {v} {v|раз|раза|раз}.', 'Если урон — это километры, до Луны ты слетал {v} {v|раз|раза|раз}.', 'Урон, который видно из космоса.', 'Земля — Луна — и обратно. Несколько раз.']],
    [10, ['В километрах это {v} {v|полёт|полёта|полётов} до Луны.', 'До Луны и обратно — и ещё немного.', 'Хватит на пару космических миссий.', 'Урон с орбитальной скоростью.']],
    [0, ['До Луны пока не долетел — но ты в пути.', 'Луна пока далеко. Но ты в пути.', 'Урон по делу, а не ради цифр.', 'Каждая единица — в цель.']],
  ],
  towerDamage: [
    [1000000, ['Миллион по зданиям. Строительная компания Древних разорилась.', 'Башни плачут, когда видят тебя на миникарте.', 'Ты — главная причина ремонта в Radiant и Dire.', 'Сносить — это твоё призвание.']],
    [300000, ['Строители Древних тебя ненавидят.', 'Башни плачут, когда видят тебя на миникарте.', 'Пуш — твой язык любви.', 'Здания падают — ты улыбаешься.']],
    [50000, ['Башни сами себя не снесут. Но ты помогал.', 'Пушить — тоже искусство.', 'Иногда ты вспоминаешь, что цель — трон.', 'В меру разрушительно.']],
    [0, ['Башни? Пусть стоят, им и так тяжело.', 'Ты больше по героям, чем по зданиям.', 'Строения — не твоя война.', 'Пуш оставим другим.']],
  ],
  healing: [
    [1000000, ['Миллион лечения. Минздрав выдал тебе медаль.', 'Тиммейты живы только благодаря тебе. Буквально.', 'Ходячая аптечка Древних.', 'Ты лечил больше, чем некоторые наносили.']],
    [200000, ['Медицинская лицензия — оформлена.', 'Союзники живы благодаря тебе. Им стоит сказать спасибо.', 'Ты — та самая полоска здоровья, которая растёт.', 'Скорая помощь Древних.']],
    [20000, ['Подлечить союзника — святое дело.', 'Немного заботы никому не мешает.', 'Аптечка в рюкзаке — всегда.', 'Иногда ты добрый.']],
    [0, ['Лечение — не твоё. И это нормально.', 'Лучшее лечение — убить врага первым.', 'Пусть лечат саппорты.', 'Регенерация — для слабых.']],
  ],
  gold: [
    [10000000, ['Десять миллионов. Лавка открыла на тебя отдельную кассу.', 'Ты не фармишь. Ты инвестируешь.', 'Экономика Древних держится на тебе одном.', 'Золота хватило бы на целый банк.']],
    [3000000, ['Столько золота — лавка закрылась на переучёт.', 'Ты — главный клиент секретной лавки.', 'Фарм — это не процесс. Это стиль жизни.', 'Курьер еле успевал возить покупки.']],
    [1000000, ['Миллионер. В игровом смысле.', 'Хватило бы скупить лавку. И не раз.', 'Золото течёт рекой.', 'Фарм — это медитация.']],
    [500000, ['Хватило бы скупить лавку целиком. Несколько раз.', 'Экономика держится на тебе.', 'Копейка рубль бережёт.', 'Нормальный такой кошелёк.']],
    [0, ['Каждая монета на счету.', 'Не в золоте счастье. Но и в нём тоже.', 'Ты не за золото играешь.', 'Бедно, но гордо.']],
  ],
  lastHits: [
    [200000, ['Крипов столько, что Древние объявили дефицит.', 'Ни один крип не ушёл живым.', 'Фарм уровня «сельское хозяйство».', 'Лес и линии стоят пустыми — твоя работа.']],
    [50000, ['Это население небольшого города. Крипов, правда.', 'Крипы рассказывают о тебе страшные истории.', 'Добивание — твоё второе имя.', 'Ты ферма. Целая ферма.']],
    [15000, ['Целая армия — и вся тебе в карман.', 'Фарм не ждёт.', 'Крипы на линии тебя узнают.', 'Хороший урожай.']],
    [5000, ['Пара тысяч крипов на счету. Солидно.', 'Фарм по любви.', 'Кто-то же должен их добивать.', 'Скромный, но честный фарм.']],
    [0, ['Крипы — это скучно. Драки — вот где жизнь.', 'Ты фармил героев, а не крипов.', 'Крипы? Пусть живут.', 'Фарм — не твоё. Твоё — драки.']],
  ],
  denies: [
    [15000, ['{v} {v|денай|деная|денаев}. Ты буквально морил врагов голодом.', 'Противники так и не дождались опыта.', 'Жадность как искусство.', 'Мидеры врага до сих пор вздрагивают.']],
    [5000, ['Ты не отдал врагу {v} {v|крипа|крипов|крипов}. Жадность — тоже стратегия.', 'Мидеры противника тебя запомнили.', 'Не тебе — значит никому.', 'Денай — это любовь к деталям.']],
    [1000, ['Денаишь, когда не лень. Иногда не лень.', 'Немного жадности не помешает.', 'Крипы врага — не повод делиться.', 'Иногда ты вредный. В хорошем смысле.']],
    [0, ['Добивать своих — не по-товарищески. Ты так и думал.', 'Денаи — для мидеров. Ты выше этого.', 'Своих не бросаем. И не добиваем.', 'Делиться — это мило.']],
  ],
  pool: [
    [100, ['Почти весь список героев. Ты играл в другую игру — в «собери их всех».', 'Пул героев шире, чем у некоторых команд.', 'Тебя невозможно забанить на драфте.', 'Рандом — это твоя суперсила.']],
    [80, ['Ты попробовал почти всех. Коллекционер.', 'Пул героев шире, чем у некоторых команд.', 'На любой драфт у тебя найдётся ответ.', 'Ты ищешь героя мечты. Пока безуспешно.']],
    [50, ['Разнообразие — твоё второе имя.', 'Широкий пул, крепкий тыл.', 'Полсписка героев — уже знакомые.', 'Тебя сложно прочитать на драфте.']],
    [30, ['Хороший выбор — это когда выбор есть.', 'Пул в самый раз.', 'Есть любимчики, есть запасные.', 'Ровно столько, чтобы не скучать.']],
    [15, ['Немного героев, зато своих.', 'Узкий пул — точный удар.', 'Ты знаешь своих героев наизусть.', 'Зачем много, если есть любимые?']],
    [0, ['Пара героев — и хватит.', 'Мастер нескольких. Остальным не повезло.', 'Специализация — это сила.', 'Меньше героев — больше смысла.']],
  ],
  loyal: [
    [60, ['Это уже не герой. Это брак.', 'Другие герои обижены. Сильно.', 'Если бы его забанили — ты бы ушёл из Dota.', 'Верность, о которой пишут песни.']],
    [40, ['Это уже не герой. Это отношения.', 'Верность уровня «лебеди».', 'Другие герои ревнуют.', 'Вы точно не женаты?']],
    [25, ['Любимчик года определён.', 'У каждого должен быть свой герой.', 'Каждый четвёртый матч — на нём.', 'Есть герой, к которому ты возвращаешься.']],
    [15, ['Любимчик есть, но без фанатизма.', 'Главный герой, но не единственный.', 'Тёплые, но свободные отношения.', 'Любимый — но не единственный.']],
    [0, ['Любимчик есть, но ревновать некому.', 'Ты ровно любишь всех.', 'Сердце открыто для всех героев.', 'Никаких фаворитов. Почти.']],
  ],
  curse: [
    [30, ['Не твой герой. Возможно, никогда.', 'Тот самый герой, которого брать «ещё один разок» не стоило.', 'Вы старались. Оба.', 'Любовь без взаимности.']],
    [0, ['Этот герой тебя проклял. Или ты его.', 'Пора удалить его из памяти.', 'Некоторые отношения лучше закончить.', 'Сколько раз ещё нужно проиграть, чтобы поверить?']],
  ],
  item: [
    [500, ['Без неё ты не выходишь из фонтана.', 'Если бы у предметов были фан-клубы — ты был бы президентом.', 'Это не предмет. Это часть тебя.', 'Лавка держит её специально для тебя.']],
    [100, ['Без неё ты не выходишь из фонтана.', 'Если бы у предметов были фан-клубы — ты был бы президентом.', 'Верный спутник года.', 'Знакомая иконка в каждом инвентаре.']],
    [0, ['Любимая вещь года.', 'Проверенный выбор.', 'Собираешь — и не жалеешь.', 'Иногда хватает одной хорошей вещи.']],
  ],
  trap: [
    [0, ['Собираешь часто, побеждаешь — реже. Может, пора расстаться?', 'Красивая, дорогая и… не помогает.', 'Предмет, который не платит тебе взаимностью.', 'Попробуй без неё. Хотя бы раз.']],
  ],
  rapier: [
    [15, ['Рапира {v} {v|раз|раза|раз}. Ты не играешь в Dota. Ты играешь в казино.', 'Отважный — или безумный. Граница тонкая.', 'Рапира — твой способ сказать «привет».', 'Противники уже ждут, когда ты её уронишь.']],
    [5, ['Рапира — {v} {v|раз|раза|раз}. Ты любишь жить опасно.', 'Риск — твоё второе имя.', 'Всё или ничего — твой девиз.', 'Тиммейты молились каждый раз.']],
    [1, ['Ты собрал Рапиру. Смело. Очень смело.', 'Был момент, когда весь сервер смотрел на тебя.', 'Однажды ты поставил всё на один удар.', 'Рапира в конце матча — это история.']],
  ],
  night: [
    [0, ['Матч в {v}. Почему? Не отвечай.', 'Сон — для слабых. Видимо.', 'В {v} нормальные люди спят. Ты — не нормальные люди.', 'Ночной MMR — самый честный.', 'Соседи слышали, как ты кричал «мид не тот».']],
  ],
  evening: [
    [0, ['Самый поздний старт — {v}. Режим, уважаем.', 'Ты ложишься вовремя. Редкий талант.', 'Dota до полуночи — и баиньки.', 'Здоровый сон дороже ранга.']],
  ],
  marathon: [
    [15, ['{v} {v|матч|матча|матчей} подряд. Кресло вросло в тебя.', 'Это был не вечер. Это была вахта.', 'Солнце успело сесть и встать.', '«Последняя» была примерно {v}-й по счёту.']],
    [10, ['{v} {v|матч|матча|матчей} подряд. Вставать хоть иногда нужно.', 'Это был не вечер. Это была смена.', 'Вода, еда, туалет? Потом.', 'Сессия длиной в рабочий день.']],
    [6, ['{v} {v|матч|матча|матчей} за раз. Хороший вечер.', '«Ещё одну — и спать», — сказал ты {v} {v|раз|раза|раз}.', 'Затянуло. Классика.', 'Вечер удался — судя по количеству.']],
    [0, ['«Ещё одну — и спать», — сказал ты {v} {v|раз|раза|раз}.', '«Последняя катка» — повторено несколько раз.', 'Небольшой марафон — без фанатизма.', 'Пару каток подряд — святое.']],
  ],
  break: [
    [180, ['Полгода без Dota. А потом ты вернулся. Все возвращаются.', '{v} {v|день|дня|дней} в завязке. Рецидив неизбежен.', 'Ты пытался уйти. Dota не отпустила.', 'Долгая разлука — и снова вместе.']],
    [60, ['{v} {v|день|дня|дней} без Dota. А потом ты вернулся. Все возвращаются.', 'Долгая пауза — и снова в бой.', 'Отдохнул — и обратно.', 'Ты пробовал жить без Dota. Не понравилось.']],
    [14, ['{v} {v|день|дня|дней} отдыха. Заслуженно.', 'Даже героям нужен отпуск.', 'Пауза пошла на пользу.', 'Две недели без Dota — почти подвиг.']],
    [0, ['{v} {v|день|дня|дней} перерыва — и снова здесь.', 'Короткая передышка.', 'Отпуск? Не слышал.', 'Перерыв? Это когда сервера лежали?']],
  ],
  fastest: [
    [-15, ['Победа за {v} мин. Противник ещё грузился.', 'Быстрее, чем остывает чай.', 'Вы точно играли, а не просто зашли?', 'Спидран, который хочется повторить.']],
    [-20, ['Победа за {v} мин. Противник не успел понять, что случилось.', 'Быстрее, чем остывает чай.', 'Пришёл, увидел, снёс трон.', 'Короче, чем серия сериала.']],
    [-1000, ['Чисто, без лишней суеты.', 'Пришёл, увидел, снёс трон.', 'Быстро — не значит легко.', 'Без затяжек.']],
  ],
  dayStreak: [
    [60, ['{v} {v|день|дня|дней} подряд. Это не привычка. Это религия.', 'Два месяца без единого выходного от Dota.', 'Даже Новый год не помешал. Наверное.', 'Dota стала частью распорядка — как зубная щётка.']],
    [30, ['{v} {v|день|дня|дней} подряд. Это уже привычка. Хорошая? Решай сам.', 'Ни дня без Dota.', 'Месяц без пропусков. Дисциплина!', 'Будильник? Нет, это напоминание о Dota.']],
    [14, ['{v} {v|день|дня|дней} подряд — две недели без перерыва.', 'Ритм, достойный уважения.', 'Ежедневная тренировка.', 'Стабильность — признак мастерства.']],
    [7, ['{v} {v|день|дня|дней} подряд — целая неделя и больше.', 'Ритм, достойный уважения.', 'Неделя Dota — неделя счастья.', 'Каждый день — как на работу.']],
    [0, ['Ты играешь, когда хочется. Так и надо.', 'Без фанатизма.', 'Dota — по настроению.', 'Свобода выбора.']],
  ],
  solo: [
    [0, ['Одинокий волк. Сам себе команда.', 'Друзья, где вы?', 'Соло — значит виноват только ты. Или тиммейты.', 'Тебе не нужна пати. Тебе нужен мид.']],
  ],
  party: [
    [0, ['С друзьями даже поражения веселее.', 'Командная игра — это про тебя.', 'Дискорд гудит — значит, всё хорошо.', 'Пати — это когда виноват кто-то другой.']],
  ],
  badges: [
    [4, ['Золото со всех сторон. Витрина трещит.', 'Коллекция, которой можно гордиться.', 'Значки уровня «легенда».', 'Такой набор — один на тысячу.']],
    [2, ['Пара золотых — и это не случайность.', 'Есть чем похвастаться.', 'Полка с трофеями заполняется.', 'Хороший улов за год.']],
    [1, ['Одно золото — уже повод для гордости.', 'Есть своя фишка — и это видно.', 'Золото не дают просто так.', 'Начало золотой коллекции.']],
    [0, ['Золото — в следующем году.', 'Значки есть — и каждый заслужен.', 'Начало коллекции положено.', 'Пустые места — это цели на следующий год.']],
  ],
};

const EN: Table = {
  matches: [
    [2000, ['This is not a hobby. It is a second job without pay.', 'Valve owes you a postcard at least.', 'Somewhere a book sits unread. Many books.', 'You have seen more drafts than some analysts.', 'Valve’s servers know you by name.']],
    [1500, ['Did you leave the house at all this year?', 'Dota is not a game. It is an address.', 'The “Find match” button is worn smooth.', 'If matches were air miles, you would have circled the planet.']],
    [1000, ['A thousand matches is not a number. It is a lifestyle.', 'A match every evening. And then some.', 'Your mouse deserves a holiday.', 'So many matches — every one of them “the last”.']],
    [700, ['A match almost every day. Sometimes three.', 'Part-time-job levels of commitment.', '“Just one game” — said roughly {v} {v|time|times}.', 'Just enough to miss Dota on weekends.']],
    [400, ['Solid. Dota is clearly a priority.', 'A couple of games a day — the classic diet.', 'Enough to have an opinion on every patch.', 'Not a no-lifer, not a tourist.']],
    [200, ['A healthy Dota-life balance. Almost.', 'Enough to remember every patch note.', 'You play when in the mood — and the mood comes often.', 'Dota on a schedule. Respect.']],
    [0, ['Every match counts.', 'Few, but with heart.', 'You play Dota; Dota does not play you.', 'A rare guest — and a party every time.']],
  ],
  hours: [
    [1500, ['That is {v} {v|day|days} without sleep or food. Just Dota.', 'People serve in the army for that long. You served in the tavern.', 'That is {f} {f|film|films} in a row. You chose one long one.', 'The hours are there. Questions too. No answers needed.']],
    [1000, ['That is over a month non-stop. Did you drink water?', 'People learn languages in that time. You learned Dota.', 'That is {v} {v|day|days} straight — longer than most holidays.', 'A show with {f} {f|episode|episodes}? No, Dota.']],
    [600, ['That is {v} {v|day|days} — nearly a month in the tavern.', 'Enough for {f} {f|film|films}. You chose Dota.', 'You could have walked across a country. But why?', 'Solid seniority. Ask for a raise.']],
    [300, ['That is {v} {v|day|days} straight — a long holiday, in the tavern.', 'Enough for {f} {f|film|films}. You chose Dota.', 'A couple of weeks of life — not a second of boredom.', 'Time well invested. Probably.']],
    [100, ['That is {v} {v|day|days} of pure Dota.', 'About {f} {f|film|films}. Only better.', 'Just enough not to forget how to play.', 'Enough for a couple of good stories.']],
    [0, ['Neat and tasteful.', 'Just enough not to get bored.', 'Less than a season of a show. But you played it.', 'Dota in small doses is the best Dota.']],
  ],
  winrate: [
    [60, ['60%+ is not luck any more. It is a signature.', 'Your teammates got lucky. Your enemies did not.', 'Matchmaking seems a little scared of you.', 'This is how people who know what they are doing win.']],
    [55, ['You spent this year in the green. Deservedly.', 'Opponents remember your name.', 'Every other game, and then some.', 'Your rank does not climb by accident.']],
    [52, ['Steadily in the plus. Slow and sure.', 'More wins than losses — and not by chance.', 'A little stronger than average. That is growth.', 'Maths is on your side.']],
    [50, ['More wins than losses. Keep it up.', 'A little in the plus — that is what counts.', 'On the edge, but the right side of it.', 'Wins ahead by half a length.']],
    [48, ['Nearly even. Next year is yours.', 'A coin would be near 50% too. Less fun though.', 'A couple of better drafts and it would be green.', 'A draw with the universe.']],
    [45, ['Just short. A classic “almost” year.', 'Every loss is experience. Lots of experience.', 'The teammates are to blame. Officially.', 'A few more wins and it would all look different.']],
    [0, ['It is not the win rate, it is the memories. Right?', 'This is how character is built.', 'You played for the stories, not the wins.', 'But every win felt like a holiday.']],
  ],
  kills: [
    [10000, ['Ten thousand kills. The tavern begs for mercy.', 'That is a small town’s population. Of heroes.', 'Enemies see you in their nightmares.', 'A kill streak a year long.']],
    [5000, ['A whole army of heroes went to the tavern. Your fault.', 'Enemies say your name. Quietly.', 'Every evening some enemy called their mum.', 'Kills for every taste.']],
    [2500, ['Enough to fill a stadium. With heroes.', 'You do not look for fights. Fights look for you.', 'A solid count. The enemies know.', 'Plenty for a highlight reel.']],
    [1000, ['Each one a small celebration.', 'Not bad for one person.', 'A thousand and more — each with feeling.', 'Modest, but tasteful.']],
    [300, ['Not a killer — a strategist.', 'Every kill counts. Literally.', 'More about impact than numbers.', 'Killing is not the point. Surviving is.']],
    [0, ['Kills are not everything. Assists are. Probably.', 'Quality over quantity.', 'Pacifist of the year.', 'You came to help, not to kill.']],
  ],
  deaths: [
    [6000, ['The tavern gave you a season pass.', 'The death screen is your wallpaper.', 'You respawned more often than a phoenix.', 'The fountain knows your face.']],
    [3000, ['The tavern keeps a table for you.', 'You know the death screen better than your desktop.', 'Every death is a chance to watch others play.', 'Buyback is your best friend.']],
    [1500, ['Every death teaches something. You studied a lot.', 'The tavern knows your footsteps.', 'Died often — but in style.', 'First into the fight. First out of it.']],
    [500, ['You take care of yourself. Good.', 'Died sometimes, without fanaticism.', 'Death is no reason to be sad.', 'Perfectly average. In a good way.']],
    [0, ['Dying is not your thing.', 'The tavern misses you.', 'Caution is a style too.', 'You know where the wards are. Almost always.']],
  ],
  deathless: [
    [50, ['{v} {v|game|games} without dying. The tavern does not know your face.', 'Ghost-level elusiveness.', 'The enemies are still looking for you on the map.', 'Immortality — confirmed.']],
    [20, ['{v} {v|game|games} without a single death. Are you even mortal?', 'Immortality is a skill. You have it.', 'The enemies should have bought a ward. Or two.', 'Clean. Dry. Beautiful.']],
    [5, ['{v} {v|game|games} without a single death. Clean work.', 'Sometimes you are just untouchable.', 'When it matters, you know how to survive.', 'A zero under deaths. Nice, right?']],
    [1, ['There was a match without a single death. Remember that day.', 'At least once — but perfectly.', 'Once, you were untouchable.', 'A clean zero. At least once.']],
    [0, ['Not one deathless game. But what fights!', 'Immortality — next year.', 'Dying is part of the plan.', 'Always in the thick of it.']],
  ],
  worst: [
    [20, ['{v} {v|death|deaths} in one match. A record. Not that one, but a record.', 'Best forgotten. We remember for you.', 'The enemy thanks you for the gold.', 'That night the tavern worked just for you.']],
    [15, ['{v} {v|death|deaths} in one match. No judgement. Almost.', 'It happens. You stayed till the end.', 'Some games just do not go.', 'A bad day. Happens to everyone.']],
    [0, ['A rough one, but you stayed till the end.', 'Maybe do not rewatch this one.', 'Not every match has to be good.', 'The worst is not the same as bad.']],
  ],
  heroDamage: [
    [100, ['If damage were kilometres, you flew to the Moon {v} {v|time|times}. Astronauts are jealous.', 'That is {v} {v|trip|trips} to the Moon. NASA, are you listening?', 'Interplanetary damage.', 'NASA would love that fuel budget.']],
    [30, ['If damage were kilometres, you would have flown to the Moon {v} {v|time|times}.', 'Damage as kilometres: to the Moon, {v} {v|time|times}.', 'Damage you can see from space.', 'Earth — Moon — and back. Several times.']],
    [10, ['In kilometres that is {v} {v|trip|trips} to the Moon.', 'To the Moon and back — and a bit more.', 'Enough for a couple of space missions.', 'Damage at orbital speed.']],
    [0, ['Not at the Moon yet — but on your way.', 'The Moon is still far. But you are on your way.', 'Damage that mattered, not damage for show.', 'Every point on target.']],
  ],
  towerDamage: [
    [1000000, ['A million on buildings. The Ancients’ builders went bankrupt.', 'Towers cry when they see you on the minimap.', 'You are why Radiant and Dire keep renovating.', 'Demolition is your calling.']],
    [300000, ['Ancient builders hate you.', 'Towers cry when they see you on the minimap.', 'Pushing is your love language.', 'Buildings fall — you smile.']],
    [50000, ['Towers do not take themselves. You helped.', 'Pushing is an art too.', 'Sometimes you remember the goal is the throne.', 'Moderately destructive.']],
    [0, ['Towers? Let them stand, they have it hard enough.', 'More into heroes than buildings.', 'Buildings are not your war.', 'Leave pushing to others.']],
  ],
  healing: [
    [1000000, ['A million healed. The health ministry sends a medal.', 'Your teammates are alive because of you. Literally.', 'The Ancients’ walking first-aid kit.', 'You healed more than some people dealt.']],
    [200000, ['Medical licence — granted.', 'Your allies are alive thanks to you. They should say so.', 'You are the health bar that goes up.', 'The Ancients’ ambulance.']],
    [20000, ['Healing an ally is a sacred duty.', 'A little care never hurts.', 'A first-aid kit in the backpack, always.', 'Sometimes you are kind.']],
    [0, ['Healing is not your thing. That is fine.', 'The best heal is killing the enemy first.', 'Let the supports heal.', 'Regeneration is for the weak.']],
  ],
  gold: [
    [10000000, ['Ten million. The shop opened a till just for you.', 'You do not farm. You invest.', 'The Ancients’ economy rests on you alone.', 'Enough gold for a whole bank.']],
    [3000000, ['So much gold the shop closed for stocktaking.', 'The secret shop’s best customer.', 'Farming is not a process. It is a lifestyle.', 'The courier could barely keep up.']],
    [1000000, ['A millionaire. In game terms.', 'Enough to buy the shop. More than once.', 'Gold flows like a river.', 'Farming is meditation.']],
    [500000, ['Enough to buy the whole shop. Several times.', 'The economy runs on you.', 'A penny saved is a penny earned.', 'A decent wallet.']],
    [0, ['Every coin counts.', 'Money is not everything. But it helps.', 'You do not play for gold.', 'Poor but proud.']],
  ],
  lastHits: [
    [200000, ['So many creeps the Ancients declared a shortage.', 'No creep left alive.', 'Farming at agricultural scale.', 'Empty lanes and jungle — your work.']],
    [50000, ['That is the population of a small town. Of creeps.', 'Creeps tell scary stories about you.', 'Last-hitting is your middle name.', 'You are a farm. A whole farm.']],
    [15000, ['A whole army — straight into your pocket.', 'The farm waits for no one.', 'Lane creeps recognise you.', 'A good harvest.']],
    [5000, ['A few thousand creeps. Solid.', 'Farming with love.', 'Someone has to last-hit them.', 'Modest but honest farm.']],
    [0, ['Creeps are boring. Fights are where it is at.', 'You farmed heroes, not creeps.', 'Creeps? Let them live.', 'Farming is not your thing. Fights are.']],
  ],
  denies: [
    [15000, ['{v} {v|deny|denies}. You literally starved the enemy.', 'The enemy never got their experience.', 'Greed as an art form.', 'Enemy mid players still flinch.']],
    [5000, ['You denied the enemy {v} {v|creep|creeps}. Greed is a strategy too.', 'Enemy mid players remember you.', 'Not for you — so for no one.', 'A deny is a love of detail.']],
    [1000, ['You deny when you can be bothered. Sometimes you can.', 'A little greed never hurts.', 'Enemy creeps are no reason to share.', 'Sometimes you are mean. In a good way.']],
    [0, ['Killing your own is not very friendly. You agreed.', 'Denies are for mid players. You are above that.', 'No ally left behind. Or killed.', 'Sharing is caring.']],
  ],
  pool: [
    [100, ['Nearly the whole roster. You were playing “collect them all”.', 'A hero pool wider than some teams’.', 'Impossible to ban you out in a draft.', 'Random is your superpower.']],
    [80, ['You tried almost everyone. A collector.', 'A hero pool wider than some teams’.', 'An answer to any draft.', 'Still looking for the hero of your dreams.']],
    [50, ['Variety is your middle name.', 'A wide pool, a solid back line.', 'Half the roster already feels familiar.', 'Hard to read in a draft.']],
    [30, ['A good choice is having a choice.', 'Just the right pool.', 'Favourites and backups.', 'Just enough not to get bored.']],
    [15, ['Few heroes, but your own.', 'A narrow pool, a precise strike.', 'You know your heroes by heart.', 'Why many when you have favourites?']],
    [0, ['A couple of heroes — that will do.', 'Master of a few. Bad luck for the rest.', 'Specialisation is strength.', 'Fewer heroes, more meaning.']],
  ],
  loyal: [
    [60, ['This is not a hero any more. It is a marriage.', 'The other heroes are offended. Deeply.', 'If it got banned, you would quit Dota.', 'Loyalty they write songs about.']],
    [40, ['This is not a hero any more. It is a relationship.', 'Swan-level loyalty.', 'The other heroes are jealous.', 'Are you two married?']],
    [25, ['The favourite of the year is decided.', 'Everyone needs their hero.', 'Every fourth match — on this one.', 'The hero you keep coming back to.']],
    [15, ['A favourite, without fanaticism.', 'The main hero, not the only one.', 'Warm but open relationship.', 'Loved — but not the only one.']],
    [0, ['A favourite, but nobody gets jealous.', 'You love them all equally.', 'A heart open to every hero.', 'No favourites. Almost.']],
  ],
  curse: [
    [30, ['Not your hero. Maybe never.', 'The one you should not have picked “one more time”.', 'You both tried.', 'Unrequited love.']],
    [0, ['This hero cursed you. Or you cursed it.', 'Time to delete it from memory.', 'Some relationships are better ended.', 'How many more losses until you believe it?']],
  ],
  item: [
    [500, ['You do not leave the fountain without it.', 'If items had fan clubs, you would be president.', 'Not an item. A part of you.', 'The shop keeps it in stock just for you.']],
    [100, ['You do not leave the fountain without it.', 'If items had fan clubs, you would be president.', 'The faithful companion of the year.', 'A familiar icon in every inventory.']],
    [0, ['The favourite thing of the year.', 'A proven choice.', 'You build it and never regret it.', 'Sometimes one good item is enough.']],
  ],
  trap: [
    [0, ['Built often, won less. Maybe time to break up?', 'Pretty, pricey and… not helping.', 'An item that does not love you back.', 'Try without it. Just once.']],
  ],
  rapier: [
    [15, ['Rapier {v} {v|time|times}. You do not play Dota. You play the casino.', 'Brave — or mad. The line is thin.', 'Rapier is how you say hello.', 'The enemies are waiting for you to drop it.']],
    [5, ['Rapier {v} {v|time|times}. You like living dangerously.', 'Risk is your middle name.', 'All or nothing is your motto.', 'Your teammates prayed every time.']],
    [1, ['You built a Rapier. Bold. Very bold.', 'There was a moment the whole server watched you.', 'Once, you bet everything on one blow.', 'A Rapier at the end of a match is a story.']],
  ],
  night: [
    [0, ['A match at {v}. Why? Do not answer.', 'Sleep is for the weak. Apparently.', 'At {v} normal people sleep. You are not normal people.', 'Night MMR is the most honest one.', 'The neighbours heard you shout about mid.']],
  ],
  evening: [
    [0, ['Latest start: {v}. A healthy schedule, respect.', 'You go to bed on time. A rare talent.', 'Dota till midnight, then bed.', 'Good sleep beats rank.']],
  ],
  marathon: [
    [15, ['{v} {v|match|matches} in a row. The chair grew into you.', 'That was not an evening. That was a tour of duty.', 'The sun managed to set and rise.', 'The “last one” was roughly number {v}.']],
    [10, ['{v} {v|match|matches} in a row. Standing up is allowed.', 'That was not an evening. That was a shift.', 'Water, food, bathroom? Later.', 'A session as long as a working day.']],
    [6, ['{v} {v|match|matches} in one go. A good evening.', '“One more and bed”, you said {v} {v|time|times}.', 'Got sucked in. Classic.', 'The evening went well — judging by the count.']],
    [0, ['“One more and bed”, you said {v} {v|time|times}.', '“Last game” — repeated several times.', 'A small marathon, no fanaticism.', 'A few in a row — sacred.']],
  ],
  break: [
    [180, ['Half a year without Dota. Then you came back. Everyone does.', '{v} {v|day|days} clean. Relapse was inevitable.', 'You tried to leave. Dota would not let you.', 'A long separation — together again.']],
    [60, ['{v} {v|day|days} without Dota. Then you came back. Everyone does.', 'A long pause — and back into battle.', 'Rested — and back.', 'You tried life without Dota. Did not like it.']],
    [14, ['{v} {v|day|days} off. Well earned.', 'Even heroes need a holiday.', 'The pause did you good.', 'Two weeks without Dota — nearly heroic.']],
    [0, ['{v} {v|day|days} off — and back again.', 'A short breather.', 'Holiday? Never heard of it.', 'A break? You mean when the servers were down?']],
  ],
  fastest: [
    [-15, ['A win in {v} min. The enemy was still loading.', 'Faster than a cup of tea cools down.', 'Did you even play, or just drop by?', 'A speedrun worth repeating.']],
    [-20, ['A win in {v} min. The enemy did not get what happened.', 'Faster than a cup of tea cools down.', 'Came, saw, took the throne.', 'Shorter than an episode of a show.']],
    [-1000, ['Clean, no fuss.', 'Came, saw, took the throne.', 'Fast is not the same as easy.', 'No dragging it out.']],
  ],
  dayStreak: [
    [60, ['{v} {v|day|days} in a row. Not a habit. A religion.', 'Two months without a day off from Dota.', 'Not even New Year got in the way. Probably.', 'Dota is part of the routine — like a toothbrush.']],
    [30, ['{v} {v|day|days} in a row. A habit now. A good one? Your call.', 'Not a day without Dota.', 'A month without missing one. Discipline!', 'An alarm? No, a Dota reminder.']],
    [14, ['{v} {v|day|days} in a row — two weeks without a break.', 'A rhythm worth respect.', 'Daily training.', 'Consistency is a sign of mastery.']],
    [7, ['{v} {v|day|days} in a row — over a week.', 'A rhythm worth respect.', 'A week of Dota, a week of joy.', 'Every day, like clockwork.']],
    [0, ['You play when you feel like it. As you should.', 'No fanaticism.', 'Dota by mood.', 'Freedom of choice.']],
  ],
  solo: [
    [0, ['A lone wolf. A team of one.', 'Friends, where are you?', 'Solo means only you are to blame. Or the teammates.', 'You do not need a party. You need mid.']],
  ],
  party: [
    [0, ['With friends, even losses are more fun.', 'Team play is your thing.', 'Discord is buzzing — all is well.', 'A party means someone else is to blame.']],
  ],
  badges: [
    [4, ['Gold everywhere. The shelf is creaking.', 'A collection to be proud of.', 'Legend-tier badges.', 'A set like this is one in a thousand.']],
    [2, ['A couple of golds — no accident.', 'Something to show off.', 'The trophy shelf is filling up.', 'A good haul for a year.']],
    [1, ['One gold is already something to be proud of.', 'You have your thing — and it shows.', 'Gold is not given for nothing.', 'The start of a gold collection.']],
    [0, ['Gold — next year.', 'Every badge here is earned.', 'The collection has begun.', 'Empty spots are next year’s goals.']],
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
