import { state, trashed } from './store.js';

export const VERSION = 'v8';

// h('div', { class: 'x', onclick: fn }, child, 'text', ...)
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

export const no = (it) => String(it.no).padStart(2, '0');
export const nameOf = (it) => it.name.trim() || 'Untitled';
export const thumb = (id) => state.thumbs.get(id) || '';

let toastTimer;
export function toast(msg, action) {
  const t = document.getElementById('toast');
  t.replaceChildren(h('span', {}, msg));
  if (action) t.append(h('button', { onclick: () => { action.run(); t.hidden = true; } }, action.label));
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, action ? 5000 : 2400);
}

export function menuButton() {
  const wrap = h('div', { class: 'menu-wrap' });
  const list = h('div', { class: 'menu-list', hidden: true });
  const item = (label, fn) => h('button', { onclick: () => { list.hidden = true; fn(); } }, label);
  const fill = () => {
    const tn = trashed().length;
    list.replaceChildren(
      item('Gallery', () => window.dispatchEvent(new CustomEvent('gallery', { detail: { manual: true } }))),
      item('Witch hour · ' + ({ auto: 'midnight to 6', on: 'always', off: 'never' })[localStorage.getItem('witch-hour') || 'auto'], () => {
        const next = { auto: 'on', on: 'off', off: 'auto' }[localStorage.getItem('witch-hour') || 'auto'];
        localStorage.setItem('witch-hour', next);
        if (location.hash.startsWith('#/home') || !location.hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
        else location.hash = '#/home';
      }),
      item('Trash' + (tn ? ' · ' + tn : ''), () => { location.hash = '#/wall?trash=1'; }),
      item('Look for new files', () => window.dispatchEvent(new CustomEvent('rescan'))),
      item('Choose another folder', () => window.dispatchEvent(new CustomEvent('refolder'))),
      h('div', { class: 'menu-foot' }, (state.root ? 'Folder: ' + state.root.name : ''), h('br'), 'Inspiration ' + VERSION),
    );
  };
  const btn = h('button', { class: 'btn-menu', 'aria-haspopup': 'true', onclick: (e) => {
    e.stopPropagation();
    if (list.hidden) fill();
    list.hidden = !list.hidden;
  } }, 'Menu');
  document.addEventListener('click', (e) => { if (!wrap.contains(e.target)) list.hidden = true; });
  wrap.append(btn, list);
  return wrap;
}

export function header(active, right = null) {
  const link = (key, label) => h('a', { href: '#/' + key, class: key === active ? 'on' : '' }, label);
  return h('header', { class: 'bar' },
    h('div', { class: 'bar-left' },
      h('a', { class: 'brand', href: '#/home' }, 'Zoi Z'),
      h('nav', { class: 'tabs' }, link('home', 'Home'), link('wall', 'Wall'), link('index', 'Index'), link('boards', 'Boards')),
    ),
    h('div', { class: 'bar-right' }, right, menuButton()),
  );
}

// Weighted pick: the longer since a picture was last shown, the likelier it comes up.
export function weightOf(it, now = Date.now()) {
  const days = it.seen ? (now - it.seen) / 864e5 : 90;
  return 1 + Math.pow(Math.min(days, 90), 0.85);
}
export function pickWeighted(list, n, exclude = new Set()) {
  const pool = list.filter((it) => !exclude.has(it.id));
  const out = [];
  while (out.length < n && pool.length) {
    const total = pool.reduce((s, it) => s + weightOf(it), 0);
    let r = Math.random() * total;
    let i = 0;
    for (; i < pool.length - 1; i++) { r -= weightOf(pool[i]); if (r <= 0) break; }
    out.push(pool[i]);
    exclude.add(pool[i].id);
    pool.splice(i, 1);
  }
  return out;
}

export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// Marks a picture as one of ours when it is dragged (to the pocket or a board).
export function makeDraggable(el, id) {
  el.draggable = true;
  el.addEventListener('dragstart', (e) => {
    e.dataTransfer.setData('application/x-insp', id);
    e.dataTransfer.effectAllowed = 'copy';
    document.body.classList.add('dragging-ours');
  });
  el.addEventListener('dragend', () => document.body.classList.remove('dragging-ours'));
}

export const isTyping = (t) => !!(t && t.closest && t.closest('input, textarea, select, [contenteditable]'));
