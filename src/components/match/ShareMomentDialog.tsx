import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '../../i18n';
import { trackEvent } from '../../analytics';
import type { MomentShareProps } from '../../analytics/types';
import type { KeyMoment } from '../../match/summary';
import { renderRecapCard, type RecapCard } from '../../share/matchCards';
import { clock } from './momentText';

type Status = 'idle' | 'copied' | 'failed';

/**
 * Share one key moment: a preview of its card, then three actions — copy the
 * link, download the card, or the device's share menu (only where the
 * browser has one). The same window from Key Moments and from Analysis.
 */
export function ShareMomentDialog({ moment, card, url, matchId, surface, onClose }: {
  moment: KeyMoment;
  card: RecapCard;
  url: string;
  matchId: number;
  surface: MomentShareProps['surface'];
  onClose: () => void;
}) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const [img, setImg] = useState<{ blob: Blob; src: string } | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const props: MomentShareProps = { kind: moment.kind, surface };
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) { try { d.showModal(); } catch { d.setAttribute('open', ''); } }
    trackEvent('moment_share_opened', props);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = overflow; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // the card is drawn once per moment; the preview is the very image that downloads
  useEffect(() => {
    let src: string | null = null;
    let live = true;
    renderRecapCard('post', card)
      .then((blob) => { if (!live) return; src = URL.createObjectURL(blob); setImg({ blob, src }); })
      .catch(() => live && setImgFailed(true));
    return () => { live = false; if (src) URL.revokeObjectURL(src); };
  }, [moment.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (status === 'idle') return;
    const id = window.setTimeout(() => setStatus('idle'), 2400);
    return () => window.clearTimeout(id);
  }, [status]);

  async function copy() {
    let ok = false;
    try { await navigator.clipboard.writeText(url); ok = true; } catch { /* no clipboard: the field below can be copied by hand */ }
    setStatus(ok ? 'copied' : 'failed');
    if (ok) trackEvent('moment_share_link_copied', props);
  }
  function download() {
    if (!img) return;
    const a = document.createElement('a');
    a.href = img.src;
    a.download = `lastpick-${matchId}-${moment.id}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    trackEvent('moment_share_image_downloaded', props);
  }
  async function native() {
    try {
      await navigator.share({ title: card.title, text: `${clock(moment.time)} · ${card.title}`, url });
      trackEvent('moment_share_native', props);
    } catch (e) {
      if ((e as DOMException)?.name !== 'AbortError') setStatus('failed');
    }
  }

  return (
    <dialog ref={ref} className="share-dialog" aria-labelledby="ms-title" onClose={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) ref.current?.close(); }}>
      <div className="p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 id="ms-title" className="font-display text-[17px] font-bold leading-6 text-ink">{t('ms.title')}</h2>
          <button type="button" onClick={() => ref.current?.close()} className="btn btn-ghost btn-sm !min-h-[32px] !px-2" aria-label={t('ms.close')}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>

        <div className="mt-3 overflow-hidden rounded-xl border border-line bg-surface-2" style={{ aspectRatio: '1200 / 630' }}>
          {img ? <img src={img.src} alt={`${card.kicker} — ${card.title}`} className="block h-full w-full" />
            : imgFailed ? <div className="grid h-full place-items-center p-4 text-center text-[13px] text-muted">{t('ms.failed')}</div>
              : <div className="skeleton h-full w-full !rounded-none" aria-label={t('ms.making')} />}
        </div>

        <div className="mt-3 grid gap-2">
          <Action onClick={copy} title={status === 'copied' ? t('ms.copied') : t('ms.copy')} sub={t('ms.copy.sub')} active={status === 'copied'}
            icon={<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1" />} />
          <Action onClick={download} disabled={!img} title={t('ms.download')} sub={img ? t('ms.download.sub') : imgFailed ? t('ms.failed') : t('ms.making')}
            icon={<path d="M12 4v11M7 10l5 5 5-5M5 20h14" />} />
          {canShare && (
            <Action onClick={native} title={t('ms.native')} sub={t('ms.native.sub')}
              icon={<path d="M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" />} />
          )}
        </div>

        <div className="mt-3">
          <div className="label">{t('ms.link')}</div>
          {/* selectable by hand when the clipboard is blocked */}
          <p className="tnum mt-1 select-all break-all rounded-lg border border-line bg-bg-2 px-3 py-2 text-[12px] leading-4 text-muted">{url}</p>
        </div>
        <p className="mt-2 text-[11px] leading-[14px] text-muted" aria-live="polite">{status === 'failed' ? t('ms.failed') : t('ms.note')}</p>
      </div>
    </dialog>
  );
}

function Action({ onClick, title, sub, icon, disabled = false, active = false }: { onClick: () => void; title: string; sub: string; icon: ReactNode; disabled?: boolean; active?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors disabled:opacity-60 ${active ? 'border-accent bg-accent/10' : 'border-line-2 hover:border-accent'}`}>
      <span className={`grid h-9 w-9 flex-none place-items-center rounded-lg bg-surface-2 ${active ? 'text-accent' : 'text-ink'}`}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icon}</svg>
      </span>
      <span className="min-w-0">
        <span className={`block text-[14px] font-semibold leading-5 ${active ? 'text-accent' : 'text-ink'}`}>{title}</span>
        <span className="block text-[12px] leading-4 text-muted">{sub}</span>
      </span>
    </button>
  );
}
