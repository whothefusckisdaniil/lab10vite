import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../i18n';
import type { StringKey } from '../../i18n/strings';
import type { CardFormat } from '../../share/shareCard';
import { deliverImages, renderRecapCard } from '../../share/matchCards';
import { trackEvent } from '../../analytics';
import type { Slide } from './slides';
import type { Section, SectionId } from './sections';
export { isSectionId, sectionsOf, SECTION_BLOCKS, SECTION_ORDER, type Section, type SectionId } from './sections';

/**
 * Analysis: one topic per section, one section on screen. The blocks are the
 * existing analysis slides (same charts, same numbers), grouped by topic —
 * a vertical page per section, no carousel. Desktop: a side menu; phones:
 * a row of categories (MatchPage puts it in the sticky bar).
 */
/** Phones: the categories as a row of chips (scrolls sideways — the only thing that does). */
export function SectionChips({ sections, current, onPick }: { sections: Section[]; current: SectionId; onPick: (id: SectionId) => void }) {
  const { t } = useI18n();
  const row = useRef<HTMLElement>(null);
  // the chosen chip in sight — scrolling the row only, never the page
  useEffect(() => {
    const r = row.current;
    const chip = r?.querySelector<HTMLElement>(`#chip-${current}`);
    if (r && chip) r.scrollTo({ left: chip.offsetLeft - (r.clientWidth - chip.offsetWidth) / 2, behavior: 'smooth' });
  }, [current]);
  return (
    <nav ref={row} className="no-scrollbar relative flex gap-1.5 overflow-x-auto pb-0.5 md:hidden" aria-label={t('tabs.analysis')}>
      {sections.map((s) => (
        <button key={s.id} id={`chip-${s.id}`} type="button" onClick={() => onPick(s.id)} aria-current={s.id === current ? 'page' : undefined}
          className={`h-8 flex-none rounded-full border px-3 text-[12px] font-semibold transition-colors ${s.id === current ? 'border-accent bg-accent text-[#14100A]' : 'border-line-2 text-muted hover:text-ink'}`}>
          {t(`section.${s.id}` as StringKey)}
        </button>
      ))}
    </nav>
  );
}

export function MatchAnalysis({ sections, current, onPick, players }: {
  sections: Section[];
  current: SectionId;
  onPick: (id: SectionId) => void;
  /** Players: the scoreboard or the comparison of two players. */
  players?: { compare: boolean; onMode: (compare: boolean) => void; node: React.ReactNode };
}) {
  const { t } = useI18n();
  const section = sections.find((s) => s.id === current) ?? sections[0];
  if (!section) return null;
  return (
    <div className="md:grid md:grid-cols-[176px_minmax(0,1fr)] md:items-start md:gap-5">
      {/* desktop: the side menu */}
      <nav className="analysis-nav hidden md:block" aria-label={t('tabs.analysis')}>
        <ul className="grid gap-0.5">
          {sections.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => onPick(s.id)} aria-current={s.id === section.id ? 'page' : undefined}
                className={`flex h-9 w-full items-center rounded-lg px-3 text-left text-[13px] font-semibold transition-colors ${s.id === section.id ? 'bg-accent/15 text-accent' : 'text-muted hover:bg-surface-2 hover:text-ink'}`}>
                {t(`section.${s.id}` as StringKey)}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      {/* only the chosen section is mounted */}
      <div key={section.id} className="tab-in min-w-0">
        <div className="mb-3">
          <h2 className="font-display text-[20px] font-bold leading-6 text-ink">{t(`section.${section.id}` as StringKey)}</h2>
          <p className="mt-0.5 text-[13px] leading-[18px] text-muted">{t(`section.${section.id}.lead` as StringKey)}</p>
        </div>
        {section.id === 'players' && players && (
          <div className="seg mb-3 w-full sm:w-fit" role="tablist" aria-label={t('section.players')}>
            {([false, true] as const).map((cmp) => (
              <button key={String(cmp)} type="button" role="tab" aria-selected={players.compare === cmp} onClick={() => players.compare !== cmp && players.onMode(cmp)}
                className={`seg-btn ${players.compare === cmp ? 'is-active' : ''}`}>{t(cmp ? 'pvp.tab' : 'pvp.board')}</button>
            ))}
          </div>
        )}
        {section.id === 'players' && players?.compare ? players.node : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
          {section.blocks.map((b) => <section key={b.id} id={`block-${b.id}`} className="panel p-4 sm:p-6" aria-label={b.title}>{b.node}</section>)}
        </div>
        )}
      </div>
    </div>
  );
}

type ShareStatus = 'idle' | 'making' | 'copied' | 'failed';

/** Share: the match link, the link to this view / moment, the section's blocks as images, or every card of the match. */
export function ShareMenu({ all, section, matchId, shareUrl, viewUrl = null, viewIsMoment = false, compact = false, onShareMoment }: {
  all: Slide[]; section: Slide[] | null; matchId: number;
  /** The match (and player, language). */
  shareUrl: string;
  /** Where the viewer is: tab, section, opened moment (none on Overview). */
  viewUrl?: string | null;
  viewIsMoment?: boolean;
  compact?: boolean;
  /** The opened moment's Share window (link, card, share menu) — instead of a bare link copy. */
  onShareMoment?: () => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<ShareStatus>('idle');
  useEffect(() => {
    if (status === 'idle' || status === 'making') return;
    const id = window.setTimeout(() => setStatus('idle'), 2200);
    return () => window.clearTimeout(id);
  }, [status]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('[data-share-menu]')) setOpen(false); };
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [open]);

  async function exportCards(list: Slide[], format: CardFormat) {
    setOpen(false);
    setStatus('making');
    try {
      const files: File[] = [];
      for (const s of list) {
        const blob = await renderRecapCard(format, s.card());
        files.push(new File([blob], `lastpick-${matchId}-${s.id}-${format}.png`, { type: 'image/png' }));
      }
      const result = await deliverImages(files, shareUrl);
      setStatus('idle');
      if (result !== 'cancelled') trackEvent('share_created', { surface: 'match', kind: 'image', format });
    } catch (e) {
      console.error(e);
      setStatus('failed');
    }
  }
  async function copyLink(url: string) {
    setOpen(false);
    let ok = false;
    try { await navigator.clipboard.writeText(url); ok = true; } catch { /* ignore */ }
    setStatus(ok ? 'copied' : 'failed');
    if (ok) trackEvent('share_created', { surface: 'match', kind: 'link', format: 'none' });
  }

  const label = status === 'making' ? t('recap.making') : status === 'copied' ? t('recap.copied') : status === 'failed' ? t('recap.failed') : t('recap.share');
  return (
    <div className="relative flex-none" data-share-menu>
      <button type="button" onClick={() => setOpen((v) => !v)} disabled={status === 'making'} aria-haspopup="menu" aria-expanded={open} aria-live="polite"
        className={`btn btn-ghost btn-sm ${status === 'copied' ? '!text-accent' : ''}`} aria-label={compact ? label : undefined}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" /></svg>
        <span className={compact ? 'hidden sm:inline' : ''}>{label}</span>
      </button>
      {open && (
        <div className="menu right-0 !w-[290px]" role="menu">
          <button type="button" role="menuitem" className="menu-item" onClick={() => copyLink(shareUrl)}>{t('recap.link')}</button>
          {onShareMoment
            ? <button type="button" role="menuitem" className="menu-item !text-accent" onClick={() => { setOpen(false); onShareMoment(); }}>{t('ms.title')}…</button>
            : viewUrl && <button type="button" role="menuitem" className="menu-item" onClick={() => copyLink(viewUrl)}>{t(viewIsMoment ? 'share.moment' : 'share.view')}</button>}
          {section && section.length > 0 && <button type="button" role="menuitem" className="menu-item" onClick={() => exportCards(section, 'story')}>{t('share.section')} · 1080×1920</button>}
          {section && section.length > 0 && <button type="button" role="menuitem" className="menu-item" onClick={() => exportCards(section, 'post')}>{t('share.section')} · 1200×630</button>}
          <button type="button" role="menuitem" className="menu-item" onClick={() => exportCards(all, 'story')}>{t('recap.shareAll')} · 1080×1920</button>
        </div>
      )}
    </div>
  );
}
