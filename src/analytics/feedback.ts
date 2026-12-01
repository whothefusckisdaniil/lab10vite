import { trackEvent } from './index';
import type { FeedbackReason, RecommendationType } from './types';

/**
 * Recommendation feedback: one rating per recommendation in a page session.
 *
 * The key (match, players, recommendation) stays in memory on this page and
 * is never sent or stored on the device — the event carries only the type,
 * the variant, the rating and the reason. A reload may rate again; that is
 * rare and keeps the privacy promise (nothing written to the browser).
 */
export type FeedbackState =
  | { step: 'ask' }
  | { step: 'why' }
  | { step: 'done'; rating: 'positive' | 'negative' };

export const REASONS: readonly FeedbackReason[] = ['wrong_data', 'missing_context', 'unclear', 'irrelevant', 'other'];

const sent = new Map<string, 'positive' | 'negative'>();
/** "No" pressed, reason not chosen yet. */
const pending = new Set<string>();

export interface FeedbackTarget { type: RecommendationType; variant: string; key: string }

const id = (t: FeedbackTarget) => `${t.type}|${t.variant}|${t.key}`;

export function feedbackState(t: FeedbackTarget): FeedbackState {
  const r = sent.get(id(t));
  if (r) return { step: 'done', rating: r };
  return pending.has(id(t)) ? { step: 'why' } : { step: 'ask' };
}

function submit(t: FeedbackTarget, rating: 'positive' | 'negative', reason?: FeedbackReason): FeedbackState {
  const k = id(t);
  pending.delete(k);
  if (!sent.has(k)) {
    sent.set(k, rating);
    trackEvent('recommendation_feedback_submitted', { recommendationType: t.type, variant: t.variant, rating, ...(reason ? { reason } : {}) });
  }
  return { step: 'done', rating: sent.get(k)! };
}

/** Yes: sent at once. */
export const ratePositive = (t: FeedbackTarget) => submit(t, 'positive');

/** No: asks why first; nothing is sent until a reason is chosen, skipped or the card goes away. */
export function rateNegative(t: FeedbackTarget): FeedbackState {
  if (sent.has(id(t))) return feedbackState(t);
  pending.add(id(t));
  return { step: 'why' };
}

/** A reason chosen, or skipped (undefined). */
export const giveReason = (t: FeedbackTarget, reason?: FeedbackReason) => submit(t, 'negative', reason);

/** The card left the screen with the reason question open: the "No" still counts, without a reason. */
export function flushPending(t: FeedbackTarget) {
  if (pending.has(id(t))) submit(t, 'negative');
}

/** Test hook. */
export function resetFeedback() { sent.clear(); pending.clear(); }
