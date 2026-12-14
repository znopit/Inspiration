import { state, items, get, board, newBoard, changed, fullUrl } from './store.js';
import { h, thumb, header, toast, isTyping, nameOf } from './ui.js';
import { COLORS } from './color.js';

/* ---------- list of boards ---------- */
export function render(root, params, id) {
  if (id) return editor(root, id);
  const grid = h('div', { class: 'board-grid' });
  root.replaceChildren(h('div', { class: 'boards' }, header('boards'), grid));
  const draw = () => {
    grid.replaceChildren(
      h('button', { class: 'board-card new', onclick: () => { const b = newBoard(); location.hash = '#/boards/' + b.id; } },
        h('span', { class: 'board-plus' }, '+'), h('span', { class: 'board-name' }, 'New board')),
      ...state.data.boards.map((b) => h('a', { class: 'board-card', href: '#/boards/' + b.id },
        mini(b),
        h('span', { class: 'board-name' }, b.name),
        h('span', { class: 'kicker' }, b.items.length + ' PICTURES · ' + new Date(b.updated).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }).toUpperCase()))));
  };
  draw();
  return { onChange(why) { if (why !== 'seen' && why !== 'edit') draw(); } };
}

function bounds(b) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of b.items) {
    const it = get(p.id); if (!it) continue;
    const ph = p.w * it.h / it.w;
    x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x + p.w); y1 = Math.max(y1, p.y + ph);
  }
  return x0 === Infinity ? null : { x0, y0, x1, y1 };
}

function mini(b) {
  const box = h('div', { class: 'board-mini' });
  const bb = bounds(b);
  if (!bb) return box;
  const s = Math.min(300 / (bb.x1 - bb.x0), 200 / (bb.y1 - bb.y0));
  for (const p of [...b.items].sort((a, c) => a.z - c.z)) {
    const it = get(p.id); if (!it) continue;
    box.append(h('img', { src: thumb(p.id), alt: '', style: {
      left: (p.x - bb.x0) * s + 'px', top: (p.y - bb.y0) * s + 'px', width: p.w * s + 'px', transform: `rotate(${p.r}deg)` } }));
  }
  return box;
}

/* ---------- one board: an endless table to push pictures around on ---------- */
function editor(root, id) {
  const b = board(id);
  if (!b) { location.hash = '#/boards'; return; }
  let view = b.view || { x: 0, y: 0, s: 1 };
  let selected = null;

  const world = h('div', { class: 'world' });
  const stage = h('div', { class: 'stage' }, world);
  const title = h('input', { class: 'board-title', value: b.name, 'aria-label': 'Board name',
    oninput: (e) => { b.name = e.target.value; touch(); } });
  const lib = library();
  const libBtn = h('button', { class: 'btn-line', onclick: () => { lib.el.hidden = !lib.el.hidden; } }, 'Library');
  const top = h('div', { class: 'board-top' },
    h('a', { class: 'link', href: '#/boards' }, '← Boards'), title,
    h('div', { class: 'board-actions' },
      h('span', { class: 'kicker hint' }, 'DRAG · SCROLL TO ZOOM · [ ] LAYERS · × TAKES OFF'),
      libBtn,
      h('button', { class: 'btn-line', onclick: exportPng }, 'Export PNG'),
      h('button', { class: 'btn-danger', onclick: removeBoard }, 'Delete board')));
  root.replaceChildren(h('div', { class: 'board-page' }, top, stage, lib.el));

  const touch = () => { b.updated = Date.now(); b.view = view; changed('board'); };
  const apply = () => { world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.s})`; };

  const pieceEls = new Map();
  function draw() {
    world.replaceChildren();
    pieceEls.clear();
    for (const p of b.items) {
      const it = get(p.id);
      if (!it) continue;
      const img = h('img', { src: thumb(p.id), alt: nameOf(it), draggable: 'false' });
      if (p.w > 420) fullUrl(p.id).then((u) => { img.src = u; }).catch(() => {});
      const el = h('div', { class: 'piece', 'data-k': p.k },
        img,
        h('span', { class: 'handle scale', 'aria-hidden': 'true' }),
        h('span', { class: 'handle rotate', 'aria-hidden': 'true' }),
        h('button', { class: 'handle remove', 'aria-label': 'Take off the board', title: 'Take off the board' }, '×'));
      pieceEls.set(p.k, el);
      position(p);
      world.append(el);
    }
    select(selected);
  }
  function position(p) {
    const el = pieceEls.get(p.k);
    if (!el) return;
    Object.assign(el.style, { left: p.x + 'px', top: p.y + 'px', width: p.w + 'px', zIndex: p.z, transform: `rotate(${p.r}deg)` });
  }
  function select(k) {
    selected = k;
    pieceEls.forEach((el, key) => el.classList.toggle('sel', key === k));
  }
  const piece = (k) => b.items.find((p) => p.k === k);
  const topZ = () => b.items.reduce((m, p) => Math.max(m, p.z || 0), 0);

  // pointer work: move, scale, rotate, pan
  let drag = null;
  stage.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.piece');
    const pt = toWorld(e);
    if (!el) { select(null); drag = { mode: 'pan', sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y }; stage.setPointerCapture(e.pointerId); return; }
    const p = piece(el.dataset.k);
    if (e.target.classList.contains('remove')) {
      b.items = b.items.filter((q) => q.k !== p.k); selected = null; draw(); touch();
      e.preventDefault();
      return;
    }
    select(p.k);
    if (p.z !== topZ()) { p.z = topZ() + 1; position(p); }
    const mode = e.target.classList.contains('scale') ? 'scale' : e.target.classList.contains('rotate') ? 'rotate' : 'move';
    const it = get(p.id);
    drag = { mode, p, sx: pt.x, sy: pt.y, px: p.x, py: p.y, pw: p.w, cx: p.x + p.w / 2, cy: p.y + (p.w * it.h / it.w) / 2 };
    stage.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  stage.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (drag.mode === 'pan') { view.x = drag.vx + e.clientX - drag.sx; view.y = drag.vy + e.clientY - drag.sy; apply(); return; }
    const pt = toWorld(e);
    const p = drag.p;
    if (drag.mode === 'move') { p.x = drag.px + pt.x - drag.sx; p.y = drag.py + pt.y - drag.sy; }
    if (drag.mode === 'scale') { p.w = Math.max(40, drag.pw + (pt.x - drag.sx) * 1.4); }
    if (drag.mode === 'rotate') {
      let deg = Math.atan2(pt.y - drag.cy, pt.x - drag.cx) * 180 / Math.PI + 90;
      if (e.shiftKey) deg = Math.round(deg / 15) * 15;
      p.r = Math.round(deg * 10) / 10;
    }
    position(p);
  });
  const end = () => { if (drag) { drag = null; touch(); } };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);

  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = stage.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    const s2 = Math.min(4, Math.max(0.1, view.s * Math.exp(-e.deltaY * 0.0015)));
    view.x = mx - (mx - view.x) * (s2 / view.s);
    view.y = my - (my - view.y) * (s2 / view.s);
    view.s = s2;
    apply();
    clearTimeout(stage.wt); stage.wt = setTimeout(touch, 400);
  }, { passive: false });

  function toWorld(e) {
    const r = stage.getBoundingClientRect();
    return { x: (e.clientX - r.left - view.x) / view.s, y: (e.clientY - r.top - view.y) / view.s };
  }

  // drop from the library (or anywhere in the app)
  stage.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('application/x-insp')) e.preventDefault(); });
  stage.addEventListener('drop', (e) => {
    const pid = e.dataTransfer.getData('application/x-insp');
    if (!pid) return;
    e.preventDefault();
    e.stopPropagation();
    const pt = toWorld(e);
    add(pid, pt.x - 150, pt.y - 100);
  });

  function add(pid, x, y) {
    const p = { k: Math.random().toString(36).slice(2, 9), id: pid, x, y, w: 300, r: 0, z: topZ() + 1 };
    b.items.push(p);
    draw();
    select(p.k);
    touch();
  }

  const key = (e) => {
    if (isTyping(e.target) || !selected) return;
    const p = piece(selected);
    if (e.key === 'Delete' || e.key === 'Backspace') { b.items = b.items.filter((q) => q.k !== selected); selected = null; draw(); touch(); }
    if (e.key === ']') { p.z = topZ() + 1; position(p); touch(); }
    if (e.key === '[') { const low = Math.min(...b.items.map((q) => q.z)); p.z = low - 1; position(p); touch(); }
  };
  document.addEventListener('keydown', key);

  function removeBoard() {
    if (!removeBoard.sure) { removeBoard.sure = true; toast('Press again to delete this board (pictures stay)'); setTimeout(() => { removeBoard.sure = false; }, 3000); return; }
    state.data.boards = state.data.boards.filter((x) => x.id !== b.id);
    changed('board');
    location.hash = '#/boards';
  }

  async function exportPng() {
    const bb = bounds(b);
    if (!bb) { toast('The board is empty'); return; }
    toast('Making the PNG…');
    const pad = 80;
    // generous box so rotated corners fit
    const extra = Math.max(bb.x1 - bb.x0, bb.y1 - bb.y0) * 0.08;
    const x0 = bb.x0 - pad - extra, y0 = bb.y0 - pad - extra;
    const W = bb.x1 - bb.x0 + 2 * (pad + extra), H = bb.y1 - bb.y0 + 2 * (pad + extra);
    const scale = Math.min(2, 8000 / Math.max(W, H));
    const c = document.createElement('canvas');
    c.width = Math.round(W * scale); c.height = Math.round(H * scale);
    const g = c.getContext('2d');
    g.fillStyle = '#EEEBE3';
    g.fillRect(0, 0, c.width, c.height);
    g.scale(scale, scale);
    for (const p of [...b.items].sort((a, q) => a.z - q.z)) {
      const it = get(p.id); if (!it) continue;
      const img = new Image();
      img.src = await fullUrl(p.id).catch(() => thumb(p.id));
      await img.decode().catch(() => {});
      const ph = p.w * it.h / it.w;
      g.save();
      g.translate(p.x - x0 + p.w / 2, p.y - y0 + ph / 2);
      g.rotate(p.r * Math.PI / 180);
      g.drawImage(img, -p.w / 2, -ph / 2, p.w, ph);
      g.restore();
    }
    c.toBlob((blob) => {
      const a = h('a', { href: URL.createObjectURL(blob), download: (b.name || 'board').replace(/[^\w\- ]+/g, '').trim() + '.png' });
      document.body.append(a); a.click(); a.remove();
    }, 'image/png');
  }

  apply();
  draw();
  return {
    destroy() { document.removeEventListener('keydown', key); },
    onAdded(added) {
      // pasted while on a board: lands in the middle of the view
      const r = stage.getBoundingClientRect();
      added.forEach((it, i) => add(it.id, (r.width / 2 - view.x) / view.s - 150 + i * 30, (r.height / 2 - view.y) / view.s - 100 + i * 30));
    },
    onChange(why) { if (why === 'delete') draw(); if (why === 'add') lib.draw(); },
  };
}

function library() {
  const grid = h('div', { class: 'lib-grid' });
  let q = '', colour = '';
  const dots = h('div', { class: 'lib-dots' });
  const drawDots = () => dots.replaceChildren(...COLORS.map((c) => h('button', {
    class: 'dot-btn' + (colour === c.key ? ' on' : ''), title: c.label, 'aria-label': c.label,
    onclick: () => { colour = colour === c.key ? '' : c.key; drawDots(); draw(); },
  }, h('i', { style: { background: c.dot } }))));
  drawDots();
  const el = h('aside', { class: 'lib' },
    h('div', { class: 'kicker' }, 'LIBRARY · DRAG ONTO THE BOARD'),
    h('input', { class: 'lib-search', placeholder: 'Search', 'aria-label': 'Search the library', oninput: (e) => { q = e.target.value.toLowerCase(); draw(); } }),
    dots,
    grid);
  const draw = () => {
    const list = items().sort((a, b) => b.added - a.added)
      .filter((it) => !colour || it.color === colour)
      .filter((it) => !q || [it.name, it.artist, it.color, ...it.tags].join(' ').toLowerCase().includes(q));
    const cols = [h('div', { class: 'lib-col' }), h('div', { class: 'lib-col' })];
    const hs = [0, 0];
    for (const it of list) {
      const img = h('img', { src: thumb(it.id), alt: nameOf(it), title: nameOf(it), loading: 'lazy', style: { aspectRatio: `${it.w} / ${it.h}` } });
      img.draggable = true;
      img.addEventListener('dragstart', (e) => { e.dataTransfer.setData('application/x-insp', it.id); e.dataTransfer.effectAllowed = 'copy'; });
      const k = hs[0] <= hs[1] ? 0 : 1;
      cols[k].append(img);
      hs[k] += it.h / it.w;
    }
    grid.replaceChildren(...cols);
  };
  draw();
  return { el, draw };
}
