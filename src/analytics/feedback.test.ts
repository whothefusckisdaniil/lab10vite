import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetTracking, setProviders } from './index';
import { feedbackState, validFeedback, VARIANTS, flushPending, giveReason, rateNegative, ratePositive, resetFeedback, type FeedbackTarget } from './feedback';
import type { AnalyticsProvider } from './types';

describe('recommendation feedback', () => {
  let calls: { event: string; props: Record<string, unknown> }[];
  const focus: FeedbackTarget = { type: 'next_focus', variant: 'deaths', key: '9100000001|3' };
  const review: FeedbackTarget = { type: 'match_review', variant: 'mixed', key: '9100000001|3' };

  beforeEach(() => {
    calls = [];
    const p: AnalyticsProvider = { name: 't', track: (event, props) => calls.push({ event, props }) };
    setProviders([p]); resetTracking(); resetFeedback();
  });
  afterEach(() => setProviders(null));

  it('Yes: one positive event with the type and variant — no match or player', () => {
    expect(ratePositive(focus)).toEqual({ step: 'done', rating: 'positive' });
    expect(calls).toEqual([{ event: 'recommendation_feedback_submitted', props: { recommendationType: 'next_focus', variant: 'deaths', rating: 'positive' } }]);
    expect(JSON.stringify(calls)).not.toContain('91000000');
  });

  it('No: asks why first, then sends the reason', () => {
    expect(rateNegative(focus)).toEqual({ step: 'why' });
    expect(calls).toHaveLength(0);
    expect(feedbackState(focus)).toEqual({ step: 'why' });
    giveReason(focus, 'missing_context');
    expect(calls[0].props).toEqual({ recommendationType: 'next_focus', variant: 'deaths', rating: 'negative', reason: 'missing_context' });
  });

  it('No + skip: negative without a reason', () => {
    rateNegative(review); giveReason(review);
    expect(calls[0].props).toEqual({ recommendationType: 'match_review', variant: 'mixed', rating: 'negative' });
  });

  it('No, then the card goes away: still counted once, without a reason', () => {
    rateNegative(review);
    flushPending(review); flushPending(review);
    expect(calls).toHaveLength(1);
    expect(calls[0].props.rating).toBe('negative');
    expect(calls[0].props).not.toHaveProperty('reason');
  });

  it('one rating per recommendation: repeats and changes of mind are not sent', () => {
    ratePositive(focus); ratePositive(focus);
    rateNegative(focus); giveReason(focus, 'unclear');
    expect(calls).toHaveLength(1);
    expect(feedbackState(focus)).toEqual({ step: 'done', rating: 'positive' });
    // another recommendation (another match, another type) is rated on its own
    ratePositive({ ...focus, key: '9100000002|3' });
    ratePositive(review);
    expect(calls).toHaveLength(3);
  });

  it('only known values leave: an unknown type, variant or reason is not sent', () => {
    ratePositive({ type: 'next_focus', variant: 'Some Player Name', key: 'x' });
    ratePositive({ type: 'other' as never, variant: 'deaths', key: 'x' });
    rateNegative(focus); giveReason(focus, 'free text' as never);
    expect(calls).toEqual([]);
    expect(validFeedback('next_focus', 'deaths', 'positive', 'unclear')).toBe(false); // a reason only with No
    expect(validFeedback('player_insight', 'kp', 'negative', 'unclear')).toBe(true);
    expect(validFeedback('toString', 'x', 'positive')).toBe(false);
    for (const list of Object.values(VARIANTS)) for (const v of list) expect(v.length).toBeLessThanOrEqual(40);
  });

  it('nothing is written to the browser', () => {
    const writes: string[] = [];
    const store = { setItem: (k: string) => writes.push(k), getItem: () => null, removeItem: () => {}, clear: () => {}, key: () => null, length: 0 };
    vi.stubGlobal('localStorage', store); vi.stubGlobal('sessionStorage', store);
    try {
      ratePositive(focus); rateNegative(review); giveReason(review, 'wrong_data');
      expect(writes).toEqual([]);
    } finally { vi.unstubAllGlobals(); }
  });
});
