/**
 * The tier list of the meta page (/heroes): an editor and a picture to share.
 *
 * Loaded by the page's script only when "Share the tier list" is pressed
 * (scripts/seo/heroes.mjs). It opens with the table's view — rank and role —
 * as S/A/B/C/D rows of pixel hero icons (public/heroes/icons, 32 × 32). Icons
 * move by dragging (mouse, finger) or by a tap on a hero, then on a row; the
 * keyboard moves a focused hero with S, A, B, C, D and X (out of the list).
 * An edited list is kept in this browser per view and patch; "Back to the
 * meta" drops it. The picture is drawn on a canvas, every icon pixel a square
 * (no smoothing), and goes to the system share sheet or is downloaded.
 */

export const TIERS = ['S', 'A', 'B', 'C', 'D'];
const COLORS = { S: '#FFB43A', A: '#3DDC97', B: '#6FB7FF', C: '#8A94A6', D: '#FF7A7A' };
const DISPLAY = 'Unbounded, Inter, sans-serif';
const UI = 'Inter, system-ui, sans-serif';
const KEY = 'lp.tierlist';

/** The meta's tiers: { S: [ids], …, D: [ids] } from rows [{ id, tier }] (best first). */
export function metaTiers(rows) {
  const out = { S: [], A: [], B: [], C: [], D: [] };
  for (const r of rows) if (out[r.tier]) out[r.tier].push(r.id);
  return out;
}

/** Same lists, same order. */
export function sameTiers(a, b) {
  return TIERS.every((t) => (a[t] || []).length === (b[t] || []).length && (a[t] || []).every((id, i) => b[t][i] === id));
}

/**
 * The picture's geometry, 1080 wide: icons ×3 (96 px) for up to 40 heroes,
 * ×2 (64 px) for more; each row as tall as its lines of icons.
 */
export function layoutTierList(tiers, { width = 1080, pad = 56, label = 112, gap = 10, head = 196, foot = 112 } = {}) {
  const total = TIERS.reduce((a, t) => a + (tiers[t] || []).length, 0);
  const scale = total <= 40 ? 3 : 2;
  const cell = 32 * scale;
  const inner = width - pad * 2 - label - gap * 2;
  const per = Math.max(1, Math.floor((inner + gap) / (cell + gap)));
  let y = pad + head;
  const rows = TIERS.map((t) => {
    const ids = tiers[t] || [];
    const lines = Math.max(1, Math.ceil(ids.length / per));
    const h = Math.max(label, lines * cell + (lines - 1) * gap + gap * 2);
    const row = { tier: t, ids, y, h };
    y += h + 10;
    return row;
  });
  const at = (row, k) => ({ x: pad + label + gap + (k % per) * (cell + gap), y: row.y + gap + Math.floor(k / per) * (cell + gap) });
  return { width, height: y - 10 + foot, pad, label, gap, scale, cell, per, rows, at };
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
const hexA = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; };
const loadImage = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });

/** The picture as a PNG. d: { tiers, heroes: { id: { k } }, title, sub, site, cta }. */
export async function renderTierList(d) {
  const L = layoutTierList(d.tiers);
  const ids = TIERS.flatMap((t) => d.tiers[t] || []);
  const [mark, ...icons] = await Promise.all([
    loadImage('/brand/lastpick-mark-small.svg'),
    ...ids.map((id) => loadImage(`/heroes/icons/${d.heroes[id].k}.png`)),
    document.fonts?.load(`700 40px Unbounded`).catch(() => undefined),
    document.fonts?.load(`600 40px Inter`).catch(() => undefined),
  ]);
  const icon = new Map(ids.map((id, i) => [id, icons[i]]));
  const canvas = document.createElement('canvas');
  canvas.width = L.width;
  canvas.height = L.height;
  const ctx = canvas.getContext('2d');
  const { width: W, height: H, pad } = L;

  // the night of the site, warm in one corner
  ctx.fillStyle = '#090B0F';
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.15, 0, 0, W * 0.15, 0, W * 0.9);
  glow.addColorStop(0, 'rgba(255,180,58,0.16)');
  glow.addColorStop(1, 'rgba(255,180,58,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // LASTPICK, the title, the view
  if (mark) ctx.drawImage(mark, pad, pad, 40, 40);
  ctx.font = `700 26px ${DISPLAY}`;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#F2F5FA';
  ctx.fillText('LAST', pad + 52, pad + 21);
  ctx.fillStyle = '#FFB43A';
  ctx.fillText('PICK', pad + 52 + ctx.measureText('LAST').width, pad + 21);
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#E8ECF2';
  ctx.font = `700 50px ${DISPLAY}`;
  ctx.fillText(d.title, pad, pad + 122, W - pad * 2);
  ctx.fillStyle = '#8A94A6';
  ctx.font = `600 28px ${UI}`;
  ctx.fillText(d.sub, pad, pad + 168, W - pad * 2);

  for (const row of L.rows) {
    const c = COLORS[row.tier];
    // the row
    rr(ctx, pad, row.y, W - pad * 2, row.h, 18);
    ctx.fillStyle = '#11151C';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = hexA(c, 0.28);
    ctx.stroke();
    // its letter
    rr(ctx, pad, row.y, L.label, row.h, 18);
    const g = ctx.createLinearGradient(0, row.y, 0, row.y + row.h);
    g.addColorStop(0, c);
    g.addColorStop(1, hexA(c, 0.82));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.fillStyle = '#0B0E12';
    ctx.font = `800 60px ${DISPLAY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(row.tier, pad + L.label / 2, row.y + row.h / 2 + 2);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    if (!row.ids.length) {
      ctx.fillStyle = '#4A5468';
      ctx.font = `600 30px ${UI}`;
      ctx.fillText('—', pad + L.label + 24, row.y + row.h / 2 + 10);
    }
    // the heroes, each on a dark tile lit in the tier's colour
    row.ids.forEach((id, k) => {
      const p = L.at(row, k);
      rr(ctx, p.x, p.y, L.cell, L.cell, 10);
      ctx.fillStyle = '#0A0B10';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = hexA(c, 0.35);
      ctx.stroke();
      const img = icon.get(id);
      if (!img) return;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, p.x, p.y, L.cell, L.cell);
      ctx.imageSmoothingEnabled = true;
    });
  }

  // where it is from
  ctx.font = `600 26px ${UI}`;
  ctx.fillStyle = '#8A94A6';
  ctx.fillText(d.site, pad, H - pad + 6);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#FFB43A';
  ctx.fillText(d.cta, W - pad, H - pad + 6);
  ctx.textAlign = 'left';

  return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error('export failed'))), 'image/png'));
}

/* ------------------------------------------------------------------ */
/* The editor                                                          */
/* ------------------------------------------------------------------ */

/**
 * A tier list in a link (`?tl=`): a version (1 — a list someone made, 2 — the
 * meta as it was, untouched), then for each of S…D its length and its hero ids,
 * every number a varint (7 bits a byte), as base64url. Every hero of today ≈ 200
 * characters. The version only words the link's preview ("My tier list" or "Tier list").
 */
export function encodeTiers(tiers, meta = false) {
  const bytes = [meta ? 2 : 1];
  const put = (n) => { while (n >= 128) { bytes.push((n & 127) | 128); n >>>= 7; } bytes.push(n); };
  for (const t of TIERS) { const ids = tiers[t] || []; put(ids.length); ids.forEach(put); }
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** The link's tier list, or null when it is not one. Unknown heroes and repeats are dropped (`known`: id → anything). */
export function decodeTiers(s, known) {
  try {
    if (typeof s !== 'string' || !/^[A-Za-z0-9_-]{2,1200}$/.test(s)) return null;
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
    let i = 0;
    const get = () => { let n = 0, k = 0, b; do { if (i >= bin.length || k > 21) throw new Error('short'); b = bin.charCodeAt(i++); n |= (b & 127) << k; k += 7; } while (b & 128); return n; };
    const v = get();
    if (v !== 1 && v !== 2) return null;
    const seen = new Set();
    const out = {};
    for (const t of TIERS) {
      const n = get();
      if (n > 400) return null;
      out[t] = [];
      for (let j = 0; j < n; j++) { const id = get(); if (known && !known[id]) continue; if (!seen.has(id)) { seen.add(id); out[t].push(id); } }
    }
    return i === bin.length ? out : null;
  } catch (_) {
    return null;
  }
}

/** The link to share: the view's link with the list (marked as the meta when it is untouched, for the preview's words). */
export function tierLink(base, tiers, meta) {
  return base + (base.indexOf('?') >= 0 ? '&' : '?') + 'tl=' + encodeTiers(tiers, sameTiers(tiers, meta));
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const store = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || 'null'); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (_) { return null; } return null; };

/**
 * Opens the editor. o: { rows: [{ id, tier }] (the view, best first), all: [ids]
 * (every hero, for "not in the list"), heroes: { id: { n, k } }, view: 'RANK.pos',
 * patch, sub, link, site, t: words, shared: a `tl` from a link (opens that
 * list; it is never saved over the viewer's own), onClose }.
 */
export function openTierList(o) {
  const t = o.t;
  const meta = metaTiers(o.rows);
  const saved = store(`${KEY}.${o.view}`);
  const copy = (x) => Object.fromEntries(TIERS.map((k) => [k, (x[k] || []).filter((id) => o.heroes[id])]));
  const shared = o.shared ? decodeTiers(o.shared, o.heroes) : null;
  let tiers = copy(shared || (saved && saved.patch === o.patch && saved.tiers ? saved.tiers : meta));
  const opener = document.activeElement;
  const root = document.documentElement;
  const wasOverflow = root.style.overflow;

  const box = document.createElement('div');
  box.className = 'tl-overlay';
  box.innerHTML = `<div class="tl-sheet" role="dialog" aria-modal="true" aria-labelledby="tl-title">
<div class="tl-head"><div><h2 id="tl-title">${esc(shared ? t.sharedTitle : t.title)}</h2><p class="tl-sub">${esc(o.sub)}</p></div><button type="button" class="tl-x" aria-label="${esc(t.close)}"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
<p class="tl-hint">${esc(t.hint)}<span class="tl-keys"> ${esc(t.keys)}</span></p>
<div class="tl-board"></div>
<div class="tl-foot"><span class="tl-state" aria-live="polite"></span><div class="tl-acts"><button type="button" class="btn ghost tl-reset">${esc(t.reset)}</button><button type="button" class="btn ghost tl-save">${esc(t.download)}</button><button type="button" class="btn ghost tl-copy">${esc(t.copyLink)}</button><button type="button" class="btn tl-share">${esc(t.share)}</button></div></div>
</div>`;
  document.body.appendChild(box);
  root.style.overflow = 'hidden';
  const board = box.querySelector('.tl-board');
  const state = box.querySelector('.tl-state');
  let picked = null; // a hero chosen by a tap, waiting for a row

  const listed = () => new Set(TIERS.flatMap((x) => tiers[x]));
  const edited = () => !sameTiers(tiers, meta);
  function hero(id) {
    const h = o.heroes[id];
    return `<button type="button" class="tl-h${picked === id ? ' sel' : ''}" data-id="${id}" title="${esc(h.n)}" aria-label="${esc(h.n)}"><img src="/heroes/icons/${esc(h.k)}.png" alt="" width="32" height="32" draggable="false" /></button>`;
  }
  function draw() {
    const inList = listed();
    const rest = o.all.filter((id) => !inList.has(id) && o.heroes[id]);
    board.innerHTML = TIERS.map((x) => `<div class="tl-row" data-t="${x}"><div class="tl-lab t-${x}">${x}</div><div class="tl-cells" data-t="${x}" aria-label="${esc(t.tier)} ${x}">${tiers[x].map(hero).join('')}</div></div>`).join('') +
      `<div class="tl-row pool" data-t="X"><div class="tl-lab">${esc(t.out)}</div><div class="tl-cells" data-t="X" aria-label="${esc(t.out)}">${rest.map(hero).join('')}</div></div>`;
    state.textContent = shared ? (sameTiers(tiers, shared) ? t.sharedState : t.sharedEdited) : edited() ? t.mine : t.metaState;
    box.querySelector('.tl-reset').hidden = !edited();
  }
  function commit() {
    // a list from a link stays out of the viewer's own (kept only in this window)
    if (!shared) store(`${KEY}.${o.view}`, edited() ? { patch: o.patch, tiers } : null);
    draw();
  }
  /** Moves a hero to a row ('X' = out of the list) before `before` (an id) or at the end. */
  function move(id, to, before) {
    for (const x of TIERS) tiers[x] = tiers[x].filter((y) => y !== id);
    if (to !== 'X') {
      const list = tiers[to];
      const i = before == null ? -1 : list.indexOf(before);
      if (i < 0) list.push(id); else list.splice(i, 0, id);
    }
    picked = null;
    commit();
  }
  /** The row under a point and the hero to insert before (reading order). */
  function target(x, y) {
    const el = document.elementFromPoint(x, y);
    const cells = el && el.closest('.tl-row') && el.closest('.tl-row').querySelector('.tl-cells');
    if (!cells) return null;
    let before = null;
    for (const b of cells.querySelectorAll('.tl-h:not(.ghosted)')) {
      const r = b.getBoundingClientRect();
      if (y < r.top || (y <= r.bottom && x < r.left + r.width / 2)) { before = Number(b.getAttribute('data-id')); break; }
    }
    return { to: cells.getAttribute('data-t'), before };
  }

  // dragging: a pointer that moves 6 px from a hero carries it; a short press is a tap
  let drag = null;
  board.addEventListener('pointerdown', (ev) => {
    const b = ev.target.closest('.tl-h');
    if (!b || ev.button > 0) return;
    drag = { id: Number(b.getAttribute('data-id')), b, x0: ev.clientX, y0: ev.clientY, on: false, ghost: null };
  });
  window.addEventListener('pointermove', onMove, { passive: false });
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
  function onMove(ev) {
    if (!drag) return;
    if (!drag.on) {
      if (Math.hypot(ev.clientX - drag.x0, ev.clientY - drag.y0) < 6) return;
      drag.on = true;
      drag.b.classList.add('ghosted');
      const g = drag.b.cloneNode(true);
      g.className = 'tl-h tl-ghost';
      document.body.appendChild(g);
      drag.ghost = g;
    }
    ev.preventDefault();
    drag.ghost.style.transform = `translate(${ev.clientX - 22}px, ${ev.clientY - 22}px)`;
    board.querySelectorAll('.tl-row.over').forEach((r) => r.classList.remove('over'));
    const tg = target(ev.clientX, ev.clientY);
    if (tg) board.querySelector(`.tl-row[data-t="${tg.to}"]`).classList.add('over');
    // near the edges the board scrolls along
    const r = board.getBoundingClientRect();
    if (ev.clientY < r.top + 48) board.scrollTop -= 14;
    else if (ev.clientY > r.bottom - 48) board.scrollTop += 14;
  }
  function onUp(ev) {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (d.ghost) d.ghost.remove();
    if (d.on) {
      const tg = target(ev.clientX, ev.clientY);
      if (tg && tg.before !== d.id) move(d.id, tg.to, tg.before); else draw();
      return;
    }
    // a tap: pick this hero, or drop the picked one before it
    if (picked != null && picked !== d.id) {
      const tg = target(ev.clientX, ev.clientY);
      if (tg) { move(picked, tg.to, d.id); return; }
    }
    picked = picked === d.id ? null : d.id;
    draw();
    const again = board.querySelector(`.tl-h[data-id="${d.id}"]`);
    if (again) again.focus();
  }
  function onCancel() { if (drag && drag.ghost) drag.ghost.remove(); drag = null; draw(); }
  // a tap on a row's free space drops the picked hero at its end
  board.addEventListener('click', (ev) => {
    if (picked == null || ev.target.closest('.tl-h')) return;
    const row = ev.target.closest('.tl-row');
    if (row) move(picked, row.getAttribute('data-t'));
  });
  board.addEventListener('keydown', (ev) => {
    const b = ev.target.closest('.tl-h');
    if (!b) return;
    const k = ev.key.toUpperCase();
    if (TIERS.includes(k) || k === 'X') {
      ev.preventDefault();
      const id = Number(b.getAttribute('data-id'));
      move(id, k);
      const again = board.querySelector(`.tl-h[data-id="${id}"]`);
      if (again) again.focus();
    }
  });

  function close() {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    document.removeEventListener('keydown', onKey);
    box.remove();
    root.style.overflow = wasOverflow;
    if (o.onClose) o.onClose();
    if (opener && opener.focus) opener.focus();
  }
  function onKey(ev) {
    if (ev.key !== 'Escape') return;
    if (picked != null) { picked = null; draw(); return; }
    close();
  }
  document.addEventListener('keydown', onKey);
  box.addEventListener('click', (ev) => { if (ev.target === box) close(); });
  box.querySelector('.tl-x').addEventListener('click', close);
  box.querySelector('.tl-reset').addEventListener('click', () => { tiers = copy(meta); picked = null; commit(); });

  async function picture() {
    const mine = edited();
    const blob = await renderTierList({ tiers, heroes: o.heroes, title: mine ? t.imgMine : t.imgMeta, sub: o.sub, site: o.site, cta: t.cta });
    return new File([blob], `lastpick-tier-list-${o.view.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`, { type: 'image/png' });
  }
  function download(file) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  function busy(on, b) { box.querySelectorAll('.tl-acts button').forEach((x) => { x.disabled = on; }); if (b) b.setAttribute('aria-busy', String(on)); }
  box.querySelector('.tl-save').addEventListener('click', async (ev) => {
    busy(true, ev.currentTarget);
    try { download(await picture()); state.textContent = t.saved; } catch (_) { state.textContent = t.failed; }
    busy(false, ev.currentTarget);
  });
  box.querySelector('.tl-copy').addEventListener('click', async () => {
    const link = tierLink(o.link, tiers, meta);
    try {
      await navigator.clipboard.writeText(link);
      state.textContent = edited() ? t.linkMine : t.linkMeta;
    } catch (_) {
      // no clipboard (an old browser, a blocked permission): the link to copy by hand
      window.prompt(t.copyLink, link);
    }
  });
  box.querySelector('.tl-share').addEventListener('click', async (ev) => {
    const b = ev.currentTarget;
    busy(true, b);
    try {
      const file = await picture();
      if (typeof navigator.share === 'function' && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], text: edited() ? t.shareMine : t.shareMeta, url: tierLink(o.link, tiers, meta) });
      } else {
        download(file);
        if (navigator.clipboard) await navigator.clipboard.writeText(tierLink(o.link, tiers, meta)).catch(() => undefined);
        state.textContent = t.savedLink;
      }
    } catch (e) {
      if (!e || e.name !== 'AbortError') state.textContent = t.failed;
    }
    busy(false, b);
  });

  draw();
  box.querySelector('.tl-x').focus();
  return { close };
}
