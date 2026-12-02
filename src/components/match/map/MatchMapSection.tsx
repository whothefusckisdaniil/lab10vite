import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '../../../i18n';
import { trackOnce } from '../../../analytics';
import { reportError } from '../../../analytics/errors';
import type { MatchModel } from '../../../match/model';
import type { KeyMoment } from '../../../match/summary';
import type { Hero } from '../../../types';

// its own chunk: nothing of the map is in the page's bundle until the block is near the screen
const MatchMap = lazy(() => import('./MatchMap'));

/** A failure inside the map (or its chunk) stays inside the block. */
class MapBoundary extends Component<{ children: ReactNode; fallback: (retry: () => void) => ReactNode }, { error: boolean }> {
  state = { error: false };
  static getDerivedStateFromError() { return { error: true }; }
  componentDidCatch(error: unknown) { reportError('boundary', error); }
  render() { return this.state.error ? this.props.fallback(() => this.setState({ error: false })) : this.props.children; }
}

/**
 * Interactive Match Map block on the match overview, after the key moments:
 * the header is always there; the map loads when the block comes near the
 * screen, into a box of its size (no jump), and can be folded away.
 */
export function MatchMapSection({ m, moments, heroOf, me, onOpenMoment }: {
  m: MatchModel;
  moments: KeyMoment[];
  heroOf: (slot: number) => Hero | undefined;
  me: number | null;
  onOpenMoment: (k: KeyMoment) => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(true);
  const [near, setNear] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    if (near || !open) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setNear(true); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setNear(true); }, { rootMargin: '400px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [near, open]);

  useEffect(() => {
    if (near && open) trackOnce(`map:${m.id}`, 'match_map_opened', { parsed: m.parsed });
  }, [near, open, m.id, m.parsed]);

  return (
    <section ref={ref} className="panel p-4 sm:p-6" aria-labelledby="match-map-title">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="match-map-title" className="label">{t('mm.title')}</h2>
          {open && m.parsed && <p className="mt-1 text-[13px] leading-[18px] text-muted">{t('mm.sub')}</p>}
        </div>
        <button type="button" onClick={() => setOpen((x) => !x)} aria-expanded={open} aria-controls="match-map-body"
          className="flex-none text-[12px] font-semibold text-accent hover:underline">{open ? t('mm.hide') : t('mm.show')}</button>
      </div>
      {open && (
        <div id="match-map-body" className="mt-3">
          {!m.parsed ? <p className="text-[13px] leading-[18px] text-muted">{t('mm.unparsed')}</p> : (
            <MapBoundary key={attempt} fallback={(retry) => (
              <div className="notice flex-col !items-start gap-2" role="alert">
                <span className="text-ink">{t('mm.failed')}</span>
                <button type="button" onClick={() => { setAttempt((x) => x + 1); retry(); }} className="btn btn-ghost btn-sm">{t('mm.retry')}</button>
              </div>
            )}>
              {near ? (
                <Suspense fallback={<Placeholder label={t('mm.loading')} />}>
                  <MatchMap m={m} moments={moments} heroOf={heroOf} me={me} onOpenMoment={onOpenMoment} />
                </Suspense>
              ) : <Placeholder label={t('mm.loading')} />}
            </MapBoundary>
          )}
        </div>
      )}
    </section>
  );
}

/** The map's own size while it loads: the page below does not move when it appears. */
function Placeholder({ label }: { label: string }) {
  return (
    <div className="grid gap-3" aria-busy="true" aria-label={label}>
      <div className="skeleton h-[72px] w-full" />
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_260px]">
        <div className="skeleton mx-auto aspect-square w-full max-w-[620px]" />
        <div className="skeleton hidden h-[200px] md:block" />
      </div>
      <div className="skeleton h-[100px] w-full" />
    </div>
  );
}
