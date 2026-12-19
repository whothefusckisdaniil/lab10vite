import { useEffect, useState, type ReactNode } from 'react';

/**
 * The draft page in grey while the data loads: the same grid (.layout) as the
 * real page, so nothing jumps when it arrives. One sheen runs across every
 * block at once (background-attachment: fixed). After a few seconds a line
 * says it is taking longer than usual.
 */
export function DraftSkeleton({ slowText }: { slowText: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const id = window.setTimeout(() => setSlow(true), 4500); return () => window.clearTimeout(id); }, []);
  const b = (cls: string, key?: number) => <div key={key} className={`sk ${cls}`} />;
  const slots = (n: number, size: string) => <div className="flex gap-2">{Array.from({ length: n }, (_, i) => b(`${size} !rounded-[10px] sk-diamond`, i))}</div>;
  return (
    <div className="layout sk-layout" aria-hidden="true">
      <div className="pool-col rounded-[14px] border border-line bg-surface p-3" style={{ height: 'calc(100vh - 96px)' }}>
        {b('h-9 w-full !rounded-full')}
        {b('mt-3 h-10 w-full !rounded-xl')}
        <div className="mt-3 flex gap-2">{[0, 1, 2, 3, 4].map((i) => b('h-7 w-14 !rounded-full', i))}</div>
        <div className="mt-3 grid grid-cols-5 gap-1.5">{Array.from({ length: 40 }, (_, i) => b('aspect-[16/10] !rounded-md', i))}</div>
      </div>
      <div className="draft-col md:rounded-[14px] md:border md:border-line md:bg-surface md:p-4">
        <div className="draft-strip">
          {b('h-3 w-32 !rounded')}
          {/* phones: a row of diamonds; from 768 px a column with the names, as the real slots */}
          <div className="mt-2 flex gap-2 md:flex-col md:gap-3">{[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="flex items-center gap-3">{b('h-12 w-12 flex-none !rounded-[10px] sk-diamond')}{b('hidden h-3 w-24 !rounded md:block')}</div>
          ))}</div>
        </div>
        <div className="mt-5 grid gap-5">
          <div>{b('h-3 w-28 !rounded')}<div className="mt-2">{slots(5, 'h-10 w-10')}</div></div>
          <div>{b('h-3 w-20 !rounded')}{b('mt-2 h-9 w-36 !rounded-xl')}</div>
          <div>{b('h-3 w-16 !rounded')}{b('mt-2 h-12 w-full !rounded-2xl')}</div>
        </div>
      </div>
      <div className="results-col mt-5 md:mt-0">
        {b('h-[220px] w-full')}
        <div className="mt-5 grid gap-2">{[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="sk-row" style={{ ['--i' as string]: i }}>
            {b('h-12 w-12 flex-none !rounded-lg')}
            <div className="min-w-0 flex-1">{b('h-3.5 w-1/3 !rounded')}{b('mt-2 h-3 w-1/2 !rounded')}</div>
            {b('h-6 w-14 flex-none !rounded-md')}
          </div>
        ))}</div>
        <p className={`sk-slow ${slow ? 'is-on' : ''}`} role="status">{slow ? slowText : ''}</p>
      </div>
    </div>
  );
}

/**
 * The hand-off: the skeleton and the page share one grid cell; when the data
 * arrives the skeleton dissolves on top while the page's blocks rise in under
 * it, one after another — no blank frame, no jump.
 */
export function Handoff({ ready, skeleton, children }: { ready: boolean; skeleton: ReactNode; children: ReactNode }) {
  // the skeleton stays a moment after the data arrives, fading out over the page
  const [leaving, setLeaving] = useState(false);
  const [gone, setGone] = useState(ready);
  useEffect(() => {
    if (!ready || gone) return;
    setLeaving(true);
    const id = window.setTimeout(() => setGone(true), 420);
    return () => window.clearTimeout(id);
  }, [ready, gone]);
  return (
    <div className="handoff">
      {ready && <div className={`handoff-page ${leaving ? 'is-arriving' : ''}`}>{children}</div>}
      {!gone && <div className={`handoff-skel ${leaving ? 'is-leaving' : ''}`}>{skeleton}</div>}
    </div>
  );
}
