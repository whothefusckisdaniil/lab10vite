import { describe, expect, it } from 'vitest';
import { greetingYear, inNewYearSeason, newYearOn } from './season';

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12);

describe('New Year season', () => {
  it('runs from 15 December to 16 January, both included', () => {
    expect(inNewYearSeason(day(2026, 12, 14))).toBe(false);
    expect(inNewYearSeason(day(2026, 12, 15))).toBe(true);
    expect(inNewYearSeason(day(2026, 12, 31))).toBe(true);
    expect(inNewYearSeason(day(2027, 1, 1))).toBe(true);
    expect(inNewYearSeason(day(2027, 1, 16))).toBe(true);
    expect(inNewYearSeason(day(2027, 1, 17))).toBe(false);
    expect(inNewYearSeason(day(2027, 6, 1))).toBe(false);
  });

  it('?ny=1 turns it on any day, ?ny=0 off in season', () => {
    expect(newYearOn('?ny=1', day(2026, 7, 1))).toBe(true);
    expect(newYearOn('?ny=0', day(2026, 12, 20))).toBe(false);
    expect(newYearOn('', day(2026, 12, 20))).toBe(true);
    expect(newYearOn('?match=1', day(2026, 7, 1))).toBe(false);
  });

  it('greets the coming year in December, the new one in January', () => {
    expect(greetingYear(day(2026, 12, 20))).toEqual({ year: 2027, arrived: false });
    expect(greetingYear(day(2027, 1, 5))).toEqual({ year: 2027, arrived: true });
  });
});
