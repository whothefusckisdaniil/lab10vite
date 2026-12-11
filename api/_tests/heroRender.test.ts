import { describe, expect, it, vi } from 'vitest';
import { heroRender } from '../_lib/heroRender.js';

const req = (hero: string) => new Request(`https://lastpick.pro/api/moment-image?kind=render&hero=${encodeURIComponent(hero)}`);

describe('hero render proxy', () => {
  it('serves a render PNG from the fixed Valve path, cached', async () => {
    const f = vi.fn(async () => new Response(new Uint8Array([137, 80, 78, 71]), { headers: { 'content-type': 'image/png' } }));
    const res = await heroRender(req('pudge'), f as unknown as typeof fetch);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(res.headers.get('cache-control')).toContain('s-maxage');
    expect(f).toHaveBeenCalledWith('https://cdn.cloudflare.steamstatic.com/apps/dota2/videos/dota_react/heroes/renders/pudge.png');
  });

  it('refuses anything but a hero name', async () => {
    const f = vi.fn();
    for (const bad of ['', '../x', 'a/b', 'https://evil', 'PUDGE', 'x'.repeat(50)]) {
      expect((await heroRender(req(bad), f as unknown as typeof fetch)).status).toBe(400);
    }
    expect(f).not.toHaveBeenCalled();
  });

  it('passes on no image when the CDN has none', async () => {
    const f = vi.fn(async () => new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } }));
    expect((await heroRender(req('nobody'), f as unknown as typeof fetch)).status).toBe(404);
  });
});
