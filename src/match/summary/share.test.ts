import { describe, expect, it } from 'vitest';
import { findSharedMoment, parseMomentId } from './share';
import type { KeyMoment } from './types';

const ev = (id: string, kind: KeyMoment['kind'], time: number, slot?: number) =>
  ({ id, kind, time, ...(slot != null ? { death: { slot, noBuyback: null } } : {}) }) as KeyMoment;

describe('shared moment links', () => {
  const events = [ev('fight-1361', 'fight', 1361), ev('fight-1500', 'fight', 1500), ev('roshan-1400', 'roshan', 1400), ev('death-1832-7', 'death', 1832, 7)];

  it('reads only well-formed ids', () => {
    expect(parseMomentId('fight-1361')).toEqual({ kind: 'fight', time: 1361, slot: null });
    expect(parseMomentId('death-1832-7')).toEqual({ kind: 'death', time: 1832, slot: 7 });
    for (const bad of [null, '', 'fight', 'fight-', 'kill-12', 'fight-12x', 'death-12', '<script>', 'fight-123456']) expect(parseMomentId(bad)).toBeNull();
  });

  it('the exact event when it is there', () => {
    expect(findSharedMoment(events, 'roshan-1400')).toEqual({ status: 'exact', moment: events[2] });
  });

  it('a moment moved by a few seconds: the closest of the same kind, said so', () => {
    expect(findSharedMoment(events, 'fight-1370')).toEqual({ status: 'nearest', moment: events[0] });
    expect(findSharedMoment(events, 'fight-1490')).toEqual({ status: 'nearest', moment: events[1] });
    // another kind nearby is not a stand-in
    expect(findSharedMoment(events, 'push-1400')).toEqual({ status: 'missing', kind: 'push' });
  });

  it('a death stands in only for the same player', () => {
    expect(findSharedMoment(events, 'death-1840-7').status).toBe('nearest');
    expect(findSharedMoment(events, 'death-1832-3')).toEqual({ status: 'missing', kind: 'death' });
  });

  it('too far, unknown or broken: missing', () => {
    expect(findSharedMoment(events, 'fight-1200')).toEqual({ status: 'missing', kind: 'fight' });
    expect(findSharedMoment(events, 'nonsense')).toEqual({ status: 'missing', kind: null });
    expect(findSharedMoment([], 'fight-1361')).toEqual({ status: 'missing', kind: 'fight' });
  });
});
