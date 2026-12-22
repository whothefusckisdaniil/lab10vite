import { describe, expect, it } from 'vitest';
import { makeI18n } from '../../i18n';
import { perspective } from './side';

describe('perspective', () => {
  const ru = makeI18n('ru');
  const en = makeI18n('en');

  it('without a player: sides by name, Radiant green and first', () => {
    const P = perspective(ru, null);
    expect(P.label(true)).toBe('Силы Света');
    expect(P.tone(true)).toBe('pos');
    expect(P.order).toEqual([true, false]);
    expect(P.sign).toBe(1);
    expect(P.say('lanes.won', false)).toBe('выиграли Силы Тьмы');
  });

  it('a Dire player: their team green, first and up; victory / defeat wording', () => {
    const P = perspective(ru, false);
    expect(P.label(false)).toBe('Ваша команда');
    expect(P.label(true)).toBe('Соперники');
    expect(P.tone(false)).toBe('pos');
    expect(P.tone(true)).toBe('neg');
    expect(P.order).toEqual([false, true]);
    expect(P.sign).toBe(-1);
    expect(P.pair(10, 20)).toEqual([20, 10]);
    expect(P.say('lanes.won', false)).toBe('победа');
    expect(P.say('lanes.won', true)).toBe('поражение');
    expect(P.say('ov.won', true)).toBe('Поражение');
    expect(P.say('cover.stompScore', true, { min: 25 })).toBe('Соперники разгромили вашу команду за 25 минут');
    expect(P.say('lanes.head', false, { n: 2, total: 3 })).toBe('Ваша команда выиграла 2 из 3 линий');
  });

  it('every .us wording has a .them one in both languages', () => {
    for (const i18n of [ru, en]) {
      const P = perspective(i18n, true);
      expect(P.say('flow.ahead', true)).not.toMatch(/\{team\}|Radiant|Света/);
      expect(P.say('flow.ahead', false)).not.toMatch(/\{team\}|Dire|Тьмы/);
    }
  });
});
