import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import type { StringKey } from '../i18n/strings';
import { feedbackState, flushPending, giveReason, rateNegative, ratePositive, REASONS, type FeedbackTarget } from '../analytics/feedback';
import type { RecommendationType } from '../analytics/types';

function Thumb({ down = false }: { down?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
      style={down ? { transform: 'rotate(180deg)' } : undefined}>
      <path d="M7 10v11H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h3Zm0 0 4-7a2.5 2.5 0 0 1 2.5 2.7L13 9h5.6a2 2 0 0 1 2 2.4l-1.4 7A2 2 0 0 1 17.2 20H7" />
    </svg>
  );
}

const btn = 'inline-flex items-center gap-1 rounded-md border border-line-2 px-2 py-1 text-[11px] font-semibold text-muted transition-colors hover:border-accent hover:text-ink';

/**
 * "Was this useful? Yes / No" under one of the site's conclusions; "No" asks
 * why (one tap, or skip). One rating per recommendation in a page session.
 * `matchKey` is local only (it may hold a match ID) and never sent.
 */
export function RecommendationFeedback({ type, variant, matchKey, compact = false, className = '' }: {
  type: RecommendationType;
  /** Which conclusion of the type — the focus metric, the verdict, the insight kind. */
  variant: string;
  matchKey: string;
  /** A short question, for rows. */
  compact?: boolean;
  className?: string;
}) {
  const { t } = useI18n();
  const target: FeedbackTarget = { type, variant, key: matchKey };
  const [state, setState] = useState(() => feedbackState(target));
  const ref = useRef(target);
  ref.current = target;
  const k = `${type}|${variant}|${matchKey}`;

  // another recommendation in the same place (a new match, another pair)
  useEffect(() => { setState(feedbackState(ref.current)); }, [k]);
  // "No" pressed and the card went away before a reason: still counted
  useEffect(() => { const was = ref.current; return () => flushPending(was); }, [k]);

  if (state.step === 'done') {
    return <p className={`text-[11px] leading-4 text-muted ${className}`} role="status">{t('fb.thanks')}</p>;
  }

  return (
    <div className={className}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] leading-4 text-muted">{t(compact ? 'fb.q.short' : (`fb.q.${type}` as StringKey))}</span>
        <button type="button" className={btn} onClick={() => setState(ratePositive(target))}><Thumb />{t('fb.yes')}</button>
        <button type="button" className={`${btn} ${state.step === 'why' ? '!border-neg/60 !text-ink' : ''}`} aria-pressed={state.step === 'why'} aria-expanded={state.step === 'why'}
          onClick={() => setState(rateNegative(target))}><Thumb down />{t('fb.no')}</button>
      </div>
      {state.step === 'why' && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5" role="group" aria-label={t('fb.why')}>
          <span className="text-[11px] leading-4 text-muted">{t('fb.why')}</span>
          {REASONS.map((r) => (
            <button key={r} type="button" className={btn} onClick={() => setState(giveReason(target, r))}>{t(`fb.r.${r}` as StringKey)}</button>
          ))}
          <button type="button" className="px-1 text-[11px] font-semibold text-muted underline-offset-2 hover:text-ink hover:underline" onClick={() => setState(giveReason(target))}>{t('fb.skip')}</button>
        </div>
      )}
    </div>
  );
}
