import { state, items, changed, newBoard, fullUrl, get } from './store.js';
import { h, no, nameOf, thumb, menuButton, pickWeighted, shuffle } from './ui.js';
import { openFull } from './panel.js';

// Positions are in "u" = 1% of the page width, so the layout keeps its shape on any screen.
// Two sizes only: the big words, and small labels. Pictures are the main thing.
const FIRST = {
  height: 59,
  words: [
    { text: 'Zoi Z', x: 2.3, y: 4, cls: 'ink', h1: true },
    { text: 'looking', x: 36, y: 4, cls: 'blue' },
    { text: 'closely', x: 44, y: 13, cls: 'blue' },
    { text: 'through', x: 40, y: 29, cls: 'ink' },
  ],
  dash: { x: 27, y: 8.1, w: 6 },
  slots: [
    { key: 'newest', x: 78, y: 4, w: 16, h: 21 },
    { key: 'red', x: 2.5, y: 17, w: 21, h: 27 },
    { key: 'yellow', x: 27, y: 29, w: 11, h: 14 },
    { key: 'blue', x: 41, y: 41, w: 19, h: 15 },
    { key: 'green', x: 84, y: 30, w: 13, h: 17 },
    { key: 'pinned', x: 66, y: 42, w: 13, h: 13 },
  ],
};

const LATER = [
  { height: 57, word: { x: 2.5, y: 2 }, slots: [
    { x: 56, y: 3, w: 19, h: 24 }, { x: 79, y: 12, w: 18, h: 22 }, { x: 3, y: 16, w: 22, h: 28 },
    { x: 28, y: 24, w: 15, h: 19 }, { x: 46, y: 31, w: 21, h: 24 }] },
  { height: 57, word: { right: 2.5, y: 45 }, slots: [
    { x: 3, y: 3, w: 18, h: 23 }, { x: 24, y: 10, w: 22, h: 27 }, { x: 50, y: 2, w: 15, h: 19 },
    { x: 68, y: 7, w: 19, h: 24 }, { x: 5, y: 30, w: 14, h: 17 }, { x: 50, y: 24, w: 14, h: 17 }] },
  { height: 57, word: { x: 30, y: 22.5 }, slots: [
    { x: 3, y: 3, w: 19, h: 24 }, { x: 25, y: 3, w: 13, h: 16 }, { x: 66, y: 2, w: 20, h: 18 },
    { x: 4, y: 31, w: 16, h: 20 }, { x: 52, y: 34, w: 19, h: 20 }, { x: 80, y: 28, w: 16, h: 20 }] },
];
const MIN_THEME = 5;

// Words for the day, and for the witch hour (00:00–06:00).
const WORDS = {
  day: { newest: 'newest', red: 'red', orange: 'orange', yellow: 'yellow', green: 'green', cyan: 'cyan', blue: 'blue',
    purple: 'purple', neutral: 'neutral', mixed: 'mixed', pinned: 'treasures', ghosts: 'ghosts' },
  night: { newest: 'new moon', red: 'embers', orange: 'pumpkins', yellow: 'candles', green: 'potions', cyan: 'ghostlight',
    blue: 'midnight', purple: 'bruises', neutral: 'bones', mixed: 'spells', pinned: 'treasures', ghosts: 'ghosts' },
};

export function witchHour() {
  const pref = localStorage.getItem('witch-hour') || 'auto';
  if (pref === 'on') return true;
  if (pref === 'off') return false;
  const hr = new Date().getHours();
  return hr < 6;
}

const U = (n) => `calc(var(--u) * ${n})`;

export function render(root) {
  const night = witchHour();
  document.body.classList.toggle('night', night);
  const W = night ? WORDS.night : WORDS.day;

  const page = h('div', { class: 'home' });
  const nav = h('div', { class: 'home-top' },
    h('nav', { class: 'tabs' },
      h('button', { onclick: () => reshuffle() }, 'Shuffle ↻'),
      h('button', { class: 'daynight', title: night ? 'Back to day' : 'Witch hour', 'aria-label': night ? 'Back to day' : 'Witch hour', onclick: () => {
        localStorage.setItem('witch-hour', night ? 'off' : 'on');
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      } }, night ? '☀' : '☾'),
      h('a', { href: '#/wall' }, 'Wall'), h('a', { href: '#/index' }, 'Index'), h('a', { href: '#/boards' }, 'Boards')),
    menuButton());
  const spreads = h('div', { class: 'spreads' });
  const sentinel = h('div', { class: 'sentinel' });
  const lines = svg('svg', { class: 'threads', 'aria-hidden': 'true' });
  const pocket = buildPocket();
  page.append(nav, spreads, lines, sentinel);
  root.replaceChildren(page, pocket.el);

  const setU = () => page.style.setProperty('--u', page.clientWidth / 100 + 'px');
  setU();
  const ro = new ResizeObserver(setU);
  ro.observe(page);

  // The menu slips away while scrolling down and comes back on the way up.
  let lastY = window.scrollY;
  const onScroll = () => {
    const y = window.scrollY;
    nav.classList.toggle('away', y > lastY && y > 120);
    lastY = y;
  };
  window.addEventListener('scroll', onScroll, { passive: true });

  let used, themeQueue, laterIndex, topZ = 10;
  const seenNow = [];

  /* ---------- one picture: whole, never cropped; hover, drag, resize ---------- */
  const slotEl = (it, s, label) => {
    // Fit the picture's real shape inside the slot's box.
    const r = it.h / it.w;
    let w = s.w, hh = w * r;
    if (hh > s.h) { hh = s.h; w = hh / r; }
    const img = h('img', { src: thumb(it.id), alt: nameOf(it), draggable: 'false', style: { aspectRatio: `${it.w} / ${it.h}` } });
    const grip = h('span', { class: 'grip', 'aria-hidden': 'true' });
    const cap = label.href
      ? h('a', { class: 'slot-label', href: label.href, draggable: 'false' }, label.text, h('sup', {}, label.sup))
      : h('span', { class: 'slot-label small' }, nameOf(it), it.artist ? ' — ' + it.artist : '');
    const el = h('figure', { class: 'slot', 'data-id': it.id, style: { left: U(s.x), top: U(s.y), width: U(w) } },
      h('div', { class: 'slot-img' }, img, grip), cap);
    seenNow.push(it);

    el.addEventListener('pointerenter', () => { if (!drag) hover(el, it); });
    el.addEventListener('pointerleave', () => { if (!drag) unhover(); });
    el.addEventListener('pointerdown', (e) => startDrag(e, el, it, e.target === grip ? 'size' : 'move'));
    return el;
  };

  /* ---------- tint + threads on hover ---------- */
  const paper = night ? '#0B0C14' : '#EEEBE3';
  function hover(el, it) {
    document.body.style.backgroundColor = `color-mix(in srgb, ${it.hex || paper} ${night ? 22 : 16}%, ${paper})`;
    drawThreads(el, it);
  }
  function unhover() {
    document.body.style.backgroundColor = '';
    lines.replaceChildren();
  }
  function centre(el) {
    const p = page.getBoundingClientRect();
    const r = el.querySelector('.slot-img').getBoundingClientRect();
    return { x: r.left - p.left + r.width / 2, y: r.top - p.top + r.height / 2 };
  }
  function drawThreads(el, it) {
    lines.replaceChildren();
    lines.setAttribute('width', page.scrollWidth);
    lines.setAttribute('height', page.scrollHeight);
    const a = centre(el);
    const artist = it.artist.trim().toLowerCase();
    const others = [...spreads.querySelectorAll('.slot')].filter((o) => o !== el).map((o) => {
      const other = get(o.dataset.id);
      if (!other) return null;
      const kin = artist && other.artist.trim().toLowerCase() === artist ? 2 : other.color === it.color ? 1 : 0;
      if (!kin) return null;
      const b = centre(o);
      return { b, kin, d: Math.hypot(b.x - a.x, b.y - a.y) };
    }).filter(Boolean);
    // Same artist first. Only when there is none, a few faint dashed lines to the same colour.
    const byArtist = others.filter((o) => o.kin === 2);
    const chosen = (byArtist.length ? byArtist : others.filter((o) => o.kin === 1).sort((p, q) => p.d - q.d).slice(0, 4)).slice(0, 12);
    others.length = 0;
    others.push(...chosen);
    for (const { b, kin } of others) {
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const bend = Math.min(160, Math.hypot(b.x - a.x, b.y - a.y) * 0.18);
      const path = svg('path', { d: `M${a.x},${a.y} Q${mx + bend},${my - bend} ${b.x},${b.y}`, class: kin === 2 ? 'kin' : 'hue' });
      lines.append(path, svg('circle', { cx: b.x, cy: b.y, r: kin === 2 ? 6 : 3, class: kin === 2 ? '' : 'hue' }));
      if (kin === 2) {
        const len = path.getTotalLength();
        path.style.strokeDasharray = len;
        path.style.strokeDashoffset = len;
        requestAnimationFrame(() => { path.style.strokeDashoffset = 0; });
      }
    }
    if (others.length) lines.append(svg('circle', { cx: a.x, cy: a.y, r: 7 }));
  }

  /* ---------- drag pictures around, pull the corner to resize, drop into the pocket ---------- */
  let drag = null;
  function startDrag(e, el, it, mode) {
    if (e.button !== 0 || e.target.closest('a')) return;
    e.preventDefault();
    drag = { el, it, mode, sx: e.clientX, sy: e.clientY, x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, moved: false };
    el.setPointerCapture(e.pointerId);
    el.style.zIndex = ++topZ;
    el.addEventListener('pointermove', onDrag);
    el.addEventListener('pointerup', endDrag, { once: true });
    el.addEventListener('pointercancel', endDrag, { once: true });
  }
  function onDrag(e) {
    const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    if (!drag.moved) { drag.moved = true; unhover(); drag.el.classList.add('held'); if (drag.mode === 'move') document.body.classList.add('dragging-ours'); }
    if (drag.mode === 'move') {
      Object.assign(drag.el.style, { left: drag.x + dx + 'px', top: drag.y + dy + 'px' });
      pocket.el.classList.toggle('over', pocket.hit(e.clientX, e.clientY));
    } else {
      const w = Math.max(80, Math.min(page.clientWidth * 0.9, drag.w + dx));
      drag.el.style.width = w + 'px';
      if (w > 600 && !drag.el.dataset.full) {
        drag.el.dataset.full = '1';
        fullUrl(drag.it.id).then((u) => { drag && (drag.el.querySelector('img').src = u); }).catch(() => {});
      }
    }
  }
  function endDrag(e) {
    const d = drag;
    drag = null;
    d.el.removeEventListener('pointermove', onDrag);
    d.el.classList.remove('held');
    document.body.classList.remove('dragging-ours');
    pocket.el.classList.remove('over');
    if (!d.moved) { if (d.mode === 'move') openFull(d.it.id); return; }
    if (d.mode === 'move' && pocket.hit(e.clientX, e.clientY)) {
      pocket.add(d.it.id);
      Object.assign(d.el.style, { left: d.x + 'px', top: d.y + 'px' }); // hop back to where it was
    }
  }

  const markSeen = () => {
    const t = Date.now();
    seenNow.splice(0).forEach((it) => { it.seen = t; });
    changed('seen');
  };

  const first = () => {
    const all = items();
    const sp = h('section', { class: 'spread first', style: { height: U(FIRST.height) } });
    for (const w of FIRST.words) {
      const el = h(w.h1 ? 'h1' : 'div', { class: 'big ' + w.cls, style: { left: U(w.x), top: U(w.y) } }, w.text);
      if (w.h1) el.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
      sp.append(el);
    }
    sp.append(h('div', { class: 'dash', style: { left: U(FIRST.dash.x), top: U(FIRST.dash.y), width: U(FIRST.dash.w) } }));
    const groups = {
      newest: all.slice().sort((a, b) => b.added - a.added).slice(0, 6),
      pinned: all.filter((it) => it.pinned),
    };
    let n = 1;
    for (const s of FIRST.slots) {
      const pool = groups[s.key] || all.filter((it) => it.color === s.key);
      const [it] = pickWeighted(pool, 1, used);
      if (!it) continue;
      const href = s.key === 'newest' ? '#/wall' : s.key === 'pinned' ? '#/wall?pinned=1' : '#/wall?color=' + s.key;
      sp.append(slotEl(it, s, { text: W[s.key], sup: String(n++).padStart(2, '0'), href }));
    }
    if (!all.length) sp.append(h('p', { class: 'empty-note', style: { left: U(2.5), top: U(20) } }, 'Copy any picture and press Ctrl + V here.'));
    return sp;
  };

  const themes = () => {
    const all = items();
    const out = [];
    if (all.length >= MIN_THEME) out.push({ word: W.ghosts, href: '#/wall?sort=forgotten', pool: () => items() });
    const colours = ['red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'purple', 'mixed', 'neutral']
      .filter((c) => all.filter((it) => it.color === c).length >= MIN_THEME)
      .map((c) => ({ word: W[c], href: '#/wall?color=' + c, pool: () => items().filter((it) => it.color === c) }));
    out.push(...shuffle(colours));
    if (all.filter((it) => it.pinned).length >= MIN_THEME) out.push({ word: W.pinned, href: '#/wall?pinned=1', pool: () => items().filter((it) => it.pinned) });
    return out;
  };

  const later = (tries = 0) => {
    if (!themeQueue.length) { themeQueue = themes(); used = new Set(); }
    if (!themeQueue.length || tries > 12) return null;
    const theme = themeQueue.shift();
    const tpl = LATER[laterIndex % LATER.length];
    const pool = theme.pool();
    let picks = pickWeighted(pool, tpl.slots.length, used);
    // Short of fresh pictures in this theme: let earlier ones come back rather than leave holes.
    if (picks.length < tpl.slots.length) picks = picks.concat(pickWeighted(pool, tpl.slots.length - picks.length, new Set(picks.map((p) => p.id))));
    if (picks.length < MIN_THEME) return later(tries + 1);
    laterIndex++;
    const sp = h('section', { class: 'spread', style: { height: U(tpl.height) } });
    const ws = { top: U(tpl.word.y) };
    if (tpl.word.right != null) ws.right = U(tpl.word.right); else ws.left = U(tpl.word.x);
    sp.append(h('a', { class: 'big ink', href: theme.href, style: ws }, theme.word));
    picks.forEach((it, i) => sp.append(slotEl(it, tpl.slots[i], {})));
    return sp;
  };

  function build() {
    used = new Set();
    themeQueue = [];
    laterIndex = 0;
    unhover();
    spreads.replaceChildren(first());
    markSeen();
  }
  function more() {
    for (let k = 0; k < 2; k++) {
      const sp = later();
      if (!sp) break;
      spreads.append(sp);
    }
    markSeen();
  }
  function reshuffle() { window.scrollTo({ top: 0 }); build(); }

  build();
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting) && items().length >= MIN_THEME) more(); }, { rootMargin: '900px' });
  io.observe(sentinel);

  return {
    destroy() {
      io.disconnect(); ro.disconnect(); window.removeEventListener('scroll', onScroll);
      document.body.style.backgroundColor = '';
      document.body.classList.remove('night');
    },
    onChange(why) { if (why === 'add' && window.scrollY < 200) build(); },
  };
}

function svg(tag, attrs = {}) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

/* ---------- the pocket: drag pictures in, open them on a board ---------- */
function buildPocket() {
  const el = h('div', { class: 'pocket' });
  const draw = () => {
    const ids = state.pocket.filter((id) => get(id));
    state.pocket = ids;
    el.classList.toggle('has', ids.length > 0);
    el.replaceChildren(
      h('span', { class: 'kicker' }, ids.length ? 'POCKET · ' + ids.length : 'DROP INTO THE POCKET'),
      h('span', { class: 'pocket-thumbs' }, ids.slice(-8).map((id) => h('img', { src: thumb(id), alt: '' }))),
      ids.length ? h('button', { class: 'btn', onclick: toBoard }, 'Open on a board →') : null,
      ids.length ? h('button', { class: 'pocket-clear', 'aria-label': 'Empty the pocket', onclick: () => { state.pocket = []; draw(); } }, '×') : null,
    );
  };
  const toBoard = () => {
    const d = new Date();
    const b = newBoard('Pocket, ' + d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }));
    state.pocket.forEach((id, i) => {
      b.items.push({ k: Math.random().toString(36).slice(2, 9), id, x: 60 + (i % 4) * 340, y: 60 + Math.floor(i / 4) * 420, w: 300, r: (Math.random() - 0.5) * 6, z: i + 1 });
    });
    state.pocket = [];
    changed('board');
    location.hash = '#/boards/' + b.id;
  };
  el.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('application/x-insp')) { e.preventDefault(); el.classList.add('over'); } });
  el.addEventListener('dragleave', () => el.classList.remove('over'));
  el.addEventListener('drop', (e) => {
    const id = e.dataTransfer.getData('application/x-insp');
    el.classList.remove('over');
    if (!id) return;
    e.preventDefault();
    e.stopPropagation();
    if (!state.pocket.includes(id)) state.pocket.push(id);
    draw();
  });
  const hit = (x, y) => {
    const r = el.getBoundingClientRect();
    return x >= r.left - 20 && x <= r.right + 20 && y >= r.top - 20 && y <= r.bottom + 20;
  };
  const add = (id) => { if (!state.pocket.includes(id)) state.pocket.push(id); draw(); };
  draw();
  return { el, draw, hit, add };
}

/* ---------- gallery: a slow, full-screen show ---------- */
let galleryOn = false;
export async function startGallery(manual) {
  if (galleryOn) return;
  const pool = items();
  if (!pool.length) return;
  galleryOn = true;
  const o = document.getElementById('overlay');
  const a = h('img', { class: 'g-img', alt: '' });
  const b = h('img', { class: 'g-img', alt: '' });
  const cap = h('div', { class: 'g-cap' });
  const wrap = h('div', { class: 'gallery' }, a, b, cap);
  o.replaceChildren(wrap);
  o.hidden = false;
  if (manual && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});

  let front = a, back = b, timer;
  const step = async () => {
    const [it] = pickWeighted(items(), 1, new Set());
    if (!it) return;
    let src = thumb(it.id);
    try { src = await fullUrl(it.id); } catch { /* thumb */ }
    back.src = src;
    await back.decode().catch(() => {});
    back.classList.add('show');
    front.classList.remove('show');
    [front, back] = [back, front];
    cap.textContent = `${no(it)}  ${nameOf(it)}${it.artist ? ' — ' + it.artist : ''}`;
    it.seen = Date.now();
    changed('seen');
    timer = setTimeout(step, 20000);
  };
  const stop = () => {
    clearTimeout(timer);
    galleryOn = false;
    o.hidden = true;
    o.replaceChildren();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    ['mousemove', 'keydown', 'pointerdown', 'wheel'].forEach((ev) => window.removeEventListener(ev, onInput, true));
  };
  const started = Date.now();
  const onInput = () => { if (Date.now() - started > 1200) stop(); };
  ['mousemove', 'keydown', 'pointerdown', 'wheel'].forEach((ev) => window.addEventListener(ev, onInput, true));
  step();
}
