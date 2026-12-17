#!/usr/bin/env node
/**
 * IndexNow: tells Yandex and Bing (and the other IndexNow engines) which pages
 * changed, so the daily data reaches their index in hours instead of weeks.
 *
 * Reads the live sitemap (sitemap.xml is an index of sitemap-*.xml) and sends
 * the pages whose <lastmod> is the newest one — the pages rebuilt from the
 * latest data — plus, with --all, every page. Runs only when the newest data
 * is from today or yesterday (UTC): a day without a refresh sends nothing.
 *
 * The key is public by design: the engines check it at https://lastpick.pro/<key>.txt.
 */
import { readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SITE = 'https://lastpick.pro';
const ENGINES = ['https://yandex.com/indexnow', 'https://www.bing.com/indexnow'];
const MAX = 10000; // URLs per request (IndexNow limit)

const publicDir = fileURLToPath(new URL('../public/', import.meta.url));
const keyFile = readdirSync(publicDir).find((f) => /^[0-9a-f]{32}\.txt$/.test(f));
if (!keyFile) throw new Error('IndexNow key file (public/<32 hex>.txt) is missing');
const key = keyFile.slice(0, -4);

const get = async (url) => {
  const r = await fetch(`${url}?v=${Date.now()}`);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.text();
};
const blocks = (xml, tag) => [...xml.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => m[1]);
const field = (block, tag) => new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(block)?.[1];

export async function changedUrls({ all = false } = {}) {
  const index = await get(`${SITE}/sitemap.xml`);
  const maps = index.includes('<sitemapindex') ? blocks(index, 'sitemap').map((b) => field(b, 'loc')) : [`${SITE}/sitemap.xml`];
  const urls = [];
  for (const map of maps) {
    const xml = map === `${SITE}/sitemap.xml` ? index : await get(map);
    for (const b of blocks(xml, 'url')) urls.push({ loc: field(b, 'loc'), lastmod: field(b, 'lastmod') ?? null });
  }
  const newest = urls.map((u) => u.lastmod).filter(Boolean).sort().at(-1) ?? null;
  const picked = all ? urls : urls.filter((u) => u.lastmod === newest);
  return { newest, urls: picked.map((u) => u.loc).filter(Boolean) };
}

async function main() {
  const all = process.argv.includes('--all');
  const dry = process.argv.includes('--dry-run');
  const { newest, urls } = await changedUrls({ all });
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  console.log(`newest data: ${newest}; ${urls.length} URLs to send${all ? ' (all)' : ''}`);
  if (!all && newest !== today && newest !== yesterday) { console.log('no fresh data: nothing sent'); return; }
  // the key file must be live before the engines check it
  if ((await get(`${SITE}/${key}.txt`)).trim() !== key) throw new Error('the live key file does not match');
  if (dry) return;
  for (const engine of ENGINES) {
    for (let i = 0; i < urls.length; i += MAX) {
      const r = await fetch(engine, {
        method: 'POST',
        headers: { 'content-type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ host: 'lastpick.pro', key, keyLocation: `${SITE}/${key}.txt`, urlList: urls.slice(i, i + MAX) }),
      });
      // 200 accepted, 202 accepted (key check pending); anything else is worth a look but does not fail the site
      console.log(`${engine}: HTTP ${r.status} for ${Math.min(MAX, urls.length - i)} URLs`);
      if (r.status >= 400) process.exitCode = 1;
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main().catch((e) => { console.error(e.message); process.exit(1); });
