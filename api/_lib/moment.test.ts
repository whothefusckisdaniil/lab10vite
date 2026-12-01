import { describe, expect, it } from 'vitest';
import { imageUrl, momentUrl, readQuery, withMomentHead } from './moment.js';
import type { MomentPreview } from '../_gen/moment-preview.js';

/** The head lines dist/en.html carries (scripts/seo-pages.mjs). */
const enHtml = `<!doctype html><html lang="en"><head>
    <title>LastPick — Dota 2 Stats</title>
    <meta name="description" content="Analyze your Dota 2 matches" />
    <meta property="og:title" content="LastPick — Dota 2 Stats" />
    <meta property="og:description" content="Analyze your Dota 2 matches" />
    <meta property="og:url" content="https://lastpick.pro/" />
    <meta property="og:image" content="https://lastpick.pro/og-image.png?v=3" />
    <meta property="og:image:alt" content="LastPick — Dota 2 Stats" />
    <meta name="twitter:title" content="LastPick — Dota 2 Stats" />
    <meta name="twitter:description" content="Analyze your Dota 2 matches" />
    <meta name="twitter:image" content="https://lastpick.pro/og-image.png?v=3" />
    <script type="module" src="/assets/index.js"></script>
  </head><body><div id="root"></div></body></html>`;

const q = (s: string) => readQuery(new URL(`https://lastpick.pro/api/moment?${s}`));

describe('shared moment previews (server)', () => {
  it('accepts only a match number and a well-formed moment id', () => {
    expect(q('match=9112351443&event=fight-588&lang=ru')).toEqual({ match: 9112351443, event: 'fight-588', lang: 'ru' });
    expect(q('match=9112351443&event=death-1832-7')?.lang).toBe('en');
    for (const bad of ['match=abc&event=fight-1', 'match=12&event=fight-1', 'match=9112351443&event=fight', 'match=9112351443&event=%3Cscript%3E', 'match=9112351443']) expect(q(bad)).toBeNull();
  });

  it('links: the app on Moments (language path, no player) and the card image', () => {
    const x = q('match=9112351443&event=fight-588&lang=ru')!;
    expect(momentUrl(x)).toBe('https://lastpick.pro/ru/?match=9112351443&view=moments&event=fight-588');
    expect(imageUrl(x)).toBe('https://lastpick.pro/api/moment-image?match=9112351443&event=fight-588&lang=ru');
  });

  it('puts the moment in the head, escaped, and keeps the app', () => {
    const p = { pageTitle: 'A <b>"fight"</b> & more', description: 'Desc <x>' } as MomentPreview;
    const html = withMomentHead(enHtml, p, q('match=9112351443&event=fight-588')!);
    expect(html).toContain('<title>A &lt;b&gt;&quot;fight&quot;&lt;/b&gt; &amp; more</title>');
    expect(html).toMatch(/<meta property="og:title" content="A &lt;b&gt;/);
    expect(html).toMatch(/<meta property="og:image" content="https:\/\/lastpick\.pro\/api\/moment-image\?match=9112351443&amp;event=fight-588&amp;lang=en"/);
    expect(html).toMatch(/<meta name="twitter:image" content="https:\/\/lastpick\.pro\/api\/moment-image/);
    expect(html).toMatch(/<meta property="og:url" content="https:\/\/lastpick\.pro\/\?match=9112351443&amp;view=moments&amp;event=fight-588"/);
    expect(html).toContain('<meta name="robots" content="noindex" />');
    expect(html).not.toMatch(/(og|twitter):image" content="[^"]*og-image\.png/);
    expect(html).toMatch(/<script type="module"/);
  });
});

describe('the real page head', () => {
  it('has every tag the preview replaces (scripts/seo-pages.mjs must keep them)', async () => {
    // @ts-expect-error — a plain .mjs build script
    const { headFor } = await import('../../scripts/seo-pages.mjs');
    const head: string = headFor('en');
    for (const re of [/<title>/, /name="description"/, /property="og:title"/, /property="og:description"/, /property="og:url"/, /property="og:image"/, /name="twitter:image"/]) expect(head).toMatch(re);
  });
});
