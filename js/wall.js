import { items, trashed, get, update, artists, tags, deleteForever } from './store.js';
import { COLORS } from './color.js';
import { h, no, thumb, header, shuffle, makeDraggable, toast } from './ui.js';
import { openPanel, openId, closePanel } from './panel.js';

const KEY = 'wall-view';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };

export function render(root, params) {
  const saved = load();
  const f = {
    q: params.get('q') || '',
    color: params.get('color') || '',
    artist: params.get('artist') || '',
    tag: params.get('tag') || '',
    pinned: params.get('pinned') === '1',
    trash: params.get('trash') === '1',
    sort: params.get('sort') || saved.sort || 'newest',
    size: saved.size || 300,
  };
  if (f.sort === 'shuffle') f.sort = 'newest';
  let order = null; // fixed random order for Shuffle
  const keep = () => localStorage.setItem(KEY, JSON.stringify({ sort: f.sort === 'forgotten' ? 'newest' : f.sort, size: f.size }));

  const search = h('label', { class: 'search' }, svgIcon(),
    h('input', { value: f.q, placeholder: 'Search name, artist, tag', 'aria-label': 'Search', oninput: (e) => { f.q = e.target.value; draw(); } }));

  const filters = h('div', { class: 'filters' });
  const grid = h('div', { class: 'masonry' });
  const count = h('span');
  const page = h('div', { class: 'wall' }, header('wall', search), filters, grid);
  root.replaceChildren(page);

  function list() {
    let l = f.trash ? trashed() : items();
    const q = f.q.trim().toLowerCase();
    if (q) l = l.filter((it) => [it.name, it.artist, it.notes, it.source, ...it.tags].join(' ').toLowerCase().includes(q));
    if (f.color) l = l.filter((it) => it.color === f.color);
    if (f.artist === '__none__') l = l.filter((it) => !it.artist.trim());
    else if (f.artist) l = l.filter((it) => it.artist.trim() === f.artist);
    if (f.tag) l = l.filter((it) => it.tags.includes(f.tag));
    if (f.pinned) l = l.filter((it) => it.pinned);
    const by = {
      newest: (a, b) => b.added - a.added,
      artist: (a, b) => (a.artist || '~').localeCompare(b.artist || '~') || b.added - a.added,
      colour: (a, b) => COLORS.findIndex((c) => c.key === a.color) - COLORS.findIndex((c) => c.key === b.color) || (a.hex || '').localeCompare(b.hex || ''),
      forgotten: (a, b) => (a.seen || 0) - (b.seen || 0),
    };
    if (f.sort === 'shuffle') {
      if (!order) order = shuffle(l.map((it) => it.id));
      const pos = new Map(order.map((id, i) => [id, i]));
      return l.sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9));
    }
    return l.sort(by[f.sort] || by.newest);
  }

  function drawFilters() {
    const total = f.trash ? trashed().length : items().length;
    const opt = (v, label, cur) => h('option', { value: v, selected: v === cur }, label);
    const sortBtn = (key, label) => h('button', { class: 'link' + (f.sort === key ? ' on' : ''), onclick: () => {
      f.sort = key; order = null; keep(); drawFilters(); draw();
    } }, label);
    filters.replaceChildren(
      h('div', { class: 'f-left' },
        f.trash ? h('span', { class: 'f-title' }, 'Trash') : null,
        h('button', { class: 'link' + (!f.color && !f.pinned ? ' on' : ''), onclick: () => { f.color = ''; f.pinned = false; drawFilters(); draw(); } }, 'All ', count),
        ...COLORS.map((c) => h('button', { class: 'link colour' + (f.color === c.key ? ' on' : ''), onclick: () => { f.color = f.color === c.key ? '' : c.key; drawFilters(); draw(); } },
          h('i', { style: { background: c.dot } }), c.label)),
        h('button', { class: 'link' + (f.pinned ? ' on' : ''), onclick: () => { f.pinned = !f.pinned; drawFilters(); draw(); } }, 'Pinned'),
      ),
      h('div', { class: 'f-right' },
        h('select', { 'aria-label': 'Artist', onchange: (e) => { f.artist = e.target.value; draw(); } },
          opt('', 'Artist', f.artist), opt('__none__', 'No artist yet', f.artist), ...artists().map((a) => opt(a, a, f.artist))),
        h('select', { 'aria-label': 'Tag', onchange: (e) => { f.tag = e.target.value; draw(); } },
          opt('', 'Tag', f.tag), ...tags().map((t) => opt(t, t, f.tag))),
        h('span', { class: 'sorts' }, sortBtn('newest', 'Newest'), sortBtn('artist', 'Artist'), sortBtn('colour', 'Colour'), sortBtn('shuffle', 'Shuffle ↻')),
        h('label', { class: 'size' }, 'S',
          h('input', { type: 'range', min: 160, max: 560, step: 20, value: f.size, 'aria-label': 'Picture size',
            oninput: (e) => { f.size = +e.target.value; keep(); layout(); } }), 'L'),
        f.trash && total ? h('button', { class: 'btn-danger', onclick: emptyTrash }, 'Empty trash') : null,
      ),
    );
  }

  let current = [];
  function draw() {
    current = list();
    count.textContent = current.length;
    layout();
  }

  // Masonry: every picture goes into the shortest column, at its real shape.
  function layout() {
    const W = grid.clientWidth || window.innerWidth;
    const gap = 22;
    const n = Math.max(2, Math.floor((W + gap) / (f.size + gap)));
    const cw = (W - gap * (n - 1)) / n;
    const cols = Array.from({ length: n }, () => h('div', { class: 'col' }));
    const heights = new Array(n).fill(0);
    for (const it of current) {
      const i = heights.indexOf(Math.min(...heights));
      cols[i].append(tile(it));
      heights[i] += cw * (it.h / it.w) + 64;
    }
    grid.replaceChildren(...cols);
    if (!current.length) grid.replaceChildren(h('p', { class: 'empty-note' }, f.trash ? 'Trash is empty.' : 'Nothing here yet. Copy a picture anywhere and press Ctrl + V.'));
  }

  function tile(it) {
    const img = h('img', { src: thumb(it.id), alt: it.name || 'Picture', loading: 'lazy', style: { aspectRatio: `${it.w} / ${it.h}` } });
    const name = h('span', { class: 'name', contenteditable: 'plaintext-only', spellcheck: 'false', 'data-ph': 'Untitled' }, it.name);
    name.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); name.blur(); }
      if (e.key === 'Escape') { name.textContent = get(it.id).name; name.blur(); }
    });
    name.addEventListener('blur', () => {
      const v = name.textContent.trim();
      if (v !== get(it.id).name) update(it.id, { name: v });
    });
    const el = h('div', { class: 'tile' + (openId === it.id ? ' sel' : '') + (it.pinned ? ' pinned' : ''), 'data-id': it.id },
      h('div', { class: 'tile-img' }, img),
      h('div', { class: 'cap' }, name, h('span', { class: 'no' }, no(it))),
      h('div', { class: 'artist' }, it.artist));
    img.addEventListener('click', () => openPanel(it.id));
    makeDraggable(img, it.id);
    return el;
  }

  async function emptyTrash() {
    const all = trashed();
    if (!emptyTrash.sure) { emptyTrash.sure = true; toast('Press again to delete ' + all.length + ' files for good'); setTimeout(() => { emptyTrash.sure = false; }, 3000); return; }
    for (const it of all) await deleteForever(it.id);
    closePanel();
    toast('Trash emptied');
  }

  const onPanel = (e) => grid.querySelectorAll('.tile').forEach((t) => t.classList.toggle('sel', t.dataset.id === e.detail));
  window.addEventListener('panel', onPanel);
  let rt;
  const onResize = () => { clearTimeout(rt); rt = setTimeout(layout, 120); };
  window.addEventListener('resize', onResize);
  const ro = new ResizeObserver(onResize);
  ro.observe(grid);

  drawFilters();
  draw();

  return {
    destroy() { window.removeEventListener('panel', onPanel); window.removeEventListener('resize', onResize); ro.disconnect(); },
    onChange(why, id) {
      if (why === 'seen') return;
      if (why === 'edit' && id) {
        // Quiet update while typing in the panel; full redraw only if it leaves this view.
        const t = grid.querySelector(`.tile[data-id="${id}"]`);
        const it = get(id);
        const stillIn = list().some((x) => x.id === id);
        if (t && stillIn) {
          const nm = t.querySelector('.name');
          if (document.activeElement !== nm) nm.textContent = it.name;
          t.querySelector('.artist').textContent = it.artist;
          t.classList.toggle('pinned', it.pinned);
          return;
        }
      }
      drawFilters();
      draw();
    },
  };
}

function svgIcon() {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg');
  s.setAttribute('width', '16'); s.setAttribute('height', '16'); s.setAttribute('viewBox', '0 0 16 16');
  s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.6');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = '<circle cx="7" cy="7" r="5"></circle><path d="M11 11l3.5 3.5"></path>';
  return s;
}
