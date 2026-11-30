import { describe, expect, it } from 'vitest';
import type { I18n } from '../../i18n';
import type { KeyMoment } from '../../match/summary';
import { momentText } from './momentText';

const i18n = { t: (k: string) => k, lang: 'en', heroName: () => 'Hero' } as unknown as I18n;
const death = (noBuyback: boolean | null) => ({
  id: 'death-1900-0', time: 1900, kind: 'death', side: 'dire', radiantDeaths: 1, direDeaths: 0, gold: null,
  followUp: { roshan: 0, towers: 0, barracks: 1, ancient: false }, coreDeaths: [], buybacks: [], dead: [0], killers: [],
  dealt: [], lastHit: [], involved: [0], impact: 5, confidence: 0.75, followUntil: 1990, death: { slot: 0, noBuyback }, target: { slide: 'deaths', time: 1900 },
}) as unknown as KeyMoment;
const view = { mySide: null, me: null, heroOf: () => undefined };

describe('a costly death in words', () => {
  it('"no buyback in time" only when the log shows none — not for unknown, not for bought back', () => {
    expect(momentText(death(true), i18n, view)).toContain('moment.death.noBuyback');
    expect(momentText(death(null), i18n, view)).not.toContain('moment.death.noBuyback');
    expect(momentText(death(false), i18n, view)).not.toContain('moment.death.noBuyback');
  });
});
