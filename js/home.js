import { state, items, changed, newBoard, fullUrl, get } from './store.js';
import { h, no, nameOf, thumb, menuButton, pickWeighted, shuffle, makeDraggable } from './ui.js';
import { openPanel } from './panel.js';

// Positions are in "u" = 1% of the page width, so the layout keeps its shape on any screen.
const FIRST = {
  height: 58,
  words: [
    { text: 'Zoi Z', x: 2.3, y: 4.5, cls: 'ink', h1: true },
    { text: 'looking', x: 41, y: 4.5, cls: 'blue' },
    { text: 'closely', x: 50, y: 13.5, cls: 'blue' },
    { text: 'through', x: 33, y: 27.5, cls: 'ink' },
  ],
  dash: { x: 29.5, y: 9.6, w: 7 },
  slots: [
    { key: 'newest', x: 60, y: 3, w: 13, h: 19, under: true },
    { key: 'red', x: 2.5, y: 26, w: 15, h: 19 },
    { key: 'yellow', x: 21, y: 36, w: 10, h: 12 },
    { key: 'blue', x: 44, y: 39.5, w: 15, h: 14 },
    { key: 'green', x: 82, y: 26, w: 11, h: 14 },
    { key: 'pinned', x: 72, y: 41, w: 9, h: 11 },
  ],
};

const LATER = [
  { height: 56, word: { x: 2.5, y: 2 }, slots: [
    { x: 60, y: 3, w: 14, h: 18 }, { x: 80, y: 10, w: 13, h: 16 }, { x: 4, y: 18, w: 17, h: 22 },
    { x: 28, y: 26, w: 11, h: 14 }, { x: 46, y: 30, w: 16, h: 20 }] },
  { height: 56, word: { right: 2.5, y: 43 }, slots: [
    { x: 3, y: 3, w: 14, h: 18 }, { x: 22, y: 12, w: 18, h: 22 }, { x: 46, y: 2, w: 12, h: 15 },
    { x: 64, y: 8, w: 15, h: 19 }, { x: 84, y: 3, w: 12, h: 16 }, { x: 6, y: 30, w: 10, h: 13 }] },
  { height: 56, word: { x: 30, y: 22 }, slots: [
    { x: 3, y: 3, w: 15, h: 19 }, { x: 24, y: 4, w: 10, h: 13 }, { x: 70, y: 2, w: 16, h: 18 },
    { x: 4, y: 33, w: 12, h: 15 }, { x: 56, y: 36, w: 15, h: 17 }, { x: 85, y: 30, w: 11, h: 14 }] },
];

const U = (n) => `calc(var(--u) * ${n})`;
const place = (s) => ({ left: U(s.x), top: U(s.y), width: U(s.w), height: U(s.h) });

export function render(root) {
  const page = h('div', { class: 'home' });
  const nav = h('div', { class: 'home-top' },
    h('nav', { class: 'tabs' }, h('a', { href: '#/wall' }, 'Wall'), h('a', { href: '#/index' }, 'Index'), h('a', { href: '#/boards' }, 'Boards')),
    menuButton());
  const spreads = h('div', { class: 'spreads' });
  const sentinel = h('div', { class: 'sentinel' });
  const pocket = buildPocket();
  page.append(nav, spreads, sentinel);
  root.replaceChildren(page, pocket.el);

  const setU = () => page.style.setProperty('--u', page.clientWidth / 100 + 'px');
  setU();
  const ro = new ResizeObserver(setU);
  ro.observe(page);

  let used, themeQueue, laterIndex;
  const seenNow = [];

  const slotEl = (it, s, label) => {
    const fig = h('figure', { class: 'slot', style: place(s), 'data-id': it.id },
      h('img', { src: thumb(it.id), alt: nameOf(it), loading: 'lazy' }));
    fig.addEventListener('click', () => openPanel(it.id));
    makeDraggable(fig, it.id);
    seenNow.push(it);
    const st = { left: U(s.x), top: U(s.y + s.h + 0.7) };
    const lab = label.href
      ? h('a', { class: 'slot-label', href: label.href, style: st }, label.text, h('sup', {}, label.sup))
      : h('span', { class: 'slot-label small', style: st }, label.sup);
    return [fig, lab];
  };

  const markSeen = () => {
    const t = Date.now();
    seenNow.splice(0).forEach((it) => { it.seen = t; });
    changed('seen');
  };

  const first = () => {
    const all = items();
    const sp = h('section', { class: 'spread first', style: { height: U(FIRST.height) } });
    for (const w of FIRST.words) {
      sp.append(h(w.h1 ? 'h1' : 'div', { class: 'big ' + w.cls, style: { left: U(w.x), top: U(w.y) } }, w.text));
    }
    sp.append(h('div', { class: 'dash', style: { left: U(FIRST.dash.x), top: U(FIRST.dash.y), width: U(FIRST.dash.w) } }));
    sp.append(
      h('p', { class: 'intro', style: { left: U(2.5), top: U(17), width: U(27) } }, 'Pictures I pasted in and couldn’t stop looking at. A new handful every visit.'),
      h('div', { class: 'meta', style: { left: U(2.5), top: U(21.6) } },
        h('a', { href: '#/wall' }, all.length + ' PICTURES'),
        h('button', { onclick: reshuffle }, 'SHUFFLE ↻'),
        h('span', {}, 'CTRL + V TO ADD')),
    );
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
      sp.append(...slotEl(it, s, { text: s.key, sup: String(n++).padStart(2, '0'), href }));
    }
    if (!all.length) sp.append(h('p', { class: 'empty-note', style: { left: U(2.5), top: U(30) } }, 'Copy any picture and press Ctrl + V here.'));
    return sp;
  };

  const themes = () => {
    const all = items();
    const out = [];
    if (all.length >= 5) out.push({ word: 'forgotten', href: '#/wall?sort=forgotten', pool: () => items() });
    const colours = ['red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'purple', 'mixed', 'neutral']
      .filter((c) => all.filter((it) => it.color === c).length >= 3)
      .map((c) => ({ word: c, href: '#/wall?color=' + c, pool: () => items().filter((it) => it.color === c) }));
    out.push(...shuffle(colours));
    if (all.filter((it) => it.pinned).length >= 3) out.push({ word: 'pinned', href: '#/wall?pinned=1', pool: () => items().filter((it) => it.pinned) });
    return out;
  };

  const later = () => {
    if (!themeQueue.length) { themeQueue = themes(); used = new Set(); }
    if (!themeQueue.length) return null;
    const theme = themeQueue.shift();
    const tpl = LATER[laterIndex++ % LATER.length];
    const picks = pickWeighted(theme.pool(), tpl.slots.length, used);
    if (picks.length < 3) return later();
    const sp = h('section', { class: 'spread', style: { height: U(tpl.height) } });
    const ws = { top: U(tpl.word.y) };
    if (tpl.word.right != null) ws.right = U(tpl.word.right); else ws.left = U(tpl.word.x);
    sp.append(h('a', { class: 'big ink', href: theme.href, style: ws }, theme.word));
    picks.forEach((it, i) => sp.append(...slotEl(it, tpl.slots[i], { sup: no(it) })));
    return sp;
  };

  function build() {
    used = new Set();
    themeQueue = [];
    laterIndex = 0;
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
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting) && items().length >= 5) more(); }, { rootMargin: '900px' });
  io.observe(sentinel);

  return {
    destroy() { io.disconnect(); ro.disconnect(); },
    onChange(why) { if (why === 'add' && window.scrollY < 200) build(); },
  };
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
  draw();
  return { el, draw };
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
    timer = setTimeout(step, 9000);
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
