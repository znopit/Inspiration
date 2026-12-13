import { state, get, update, changed, artists, tags, deleteForever, fullUrl, newBoard } from './store.js';
import { COLORS } from './color.js';
import { h, no, thumb, toast } from './ui.js';

const panel = () => document.getElementById('panel');
export let openId = null;

export function closePanel() {
  const p = panel();
  p.hidden = true;
  p.replaceChildren();
  document.body.classList.remove('panel-open');
  openId = null;
  window.dispatchEvent(new CustomEvent('panel', { detail: null }));
}

export function openPanel(id) {
  const it = get(id);
  if (!it) return;
  openId = id;
  const p = panel();
  p.hidden = false;
  document.body.classList.add('panel-open');
  window.dispatchEvent(new CustomEvent('panel', { detail: id }));

  const save = (patch) => update(id, patch);
  const field = (label, input) => h('label', { class: 'field' }, h('span', { class: 'kicker' }, label), input);

  // Title: saves as you type, nothing to press.
  const title = h('input', { class: 'p-title', value: it.name, placeholder: 'Untitled', 'aria-label': 'Name',
    oninput: (e) => save({ name: e.target.value }) });

  const artist = h('input', { value: it.artist, placeholder: 'Who made it', list: 'dl-artists',
    oninput: (e) => save({ artist: e.target.value }) });
  const dlA = h('datalist', { id: 'dl-artists' }, artists().map((a) => h('option', { value: a })));

  const source = h('input', { value: it.source, placeholder: 'Paste a link', oninput: (e) => { save({ source: e.target.value.trim() }); syncLink(); } });
  const link = h('a', { class: 'p-open', target: '_blank', rel: 'noopener', 'aria-label': 'Open the link' }, '↗');
  const syncLink = () => { const s = get(id).source; link.href = s || '#'; link.hidden = !/^https?:/i.test(s); };
  syncLink();

  // Tags: type, press Enter or comma.
  const chips = h('span', { class: 'chips' });
  const tagIn = h('input', { class: 'tag-in', placeholder: '+ tag', list: 'dl-tags', size: 6,
    onkeydown: (e) => {
      if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(tagIn.value); }
      if (e.key === 'Backspace' && !tagIn.value && get(id).tags.length) removeTag(get(id).tags.at(-1));
    },
    onblur: () => addTag(tagIn.value) });
  const dlT = h('datalist', { id: 'dl-tags' }, tags().map((t) => h('option', { value: t })));
  const addTag = (v) => {
    v = v.trim().toLowerCase();
    tagIn.value = '';
    if (!v || get(id).tags.includes(v)) return;
    save({ tags: [...get(id).tags, v] });
    drawChips();
  };
  const removeTag = (t) => { save({ tags: get(id).tags.filter((x) => x !== t) }); drawChips(); };
  const drawChips = () => chips.replaceChildren(
    ...get(id).tags.map((t) => h('span', { class: 'chip' }, t, h('button', { 'aria-label': 'Remove ' + t, onclick: () => removeTag(t) }, '×'))),
    tagIn);
  drawChips();

  const notes = h('textarea', { rows: 3, placeholder: 'Why I kept it…', oninput: (e) => save({ notes: e.target.value }) }, it.notes);

  const dots = h('div', { class: 'p-colours' });
  const drawDots = () => dots.replaceChildren(...COLORS.map((c) => h('button', {
    class: 'dot-btn' + (get(id).color === c.key ? ' on' : ''), title: c.label, 'aria-label': c.label,
    onclick: () => { save({ color: c.key }); drawDots(); },
  }, h('i', { style: { background: c.dot } }))));
  drawDots();

  const img = h('img', { src: thumb(id), alt: it.name || 'Picture', onclick: () => openFull(id) });
  fullUrl(id).then((u) => { if (openId === id) img.src = u; }).catch(() => {});

  const pinBtn = h('button', { class: 'btn-line', onclick: () => { save({ pinned: !get(id).pinned }); pinBtn.textContent = get(id).pinned ? 'Unpin' : 'Pin'; } }, it.pinned ? 'Unpin' : 'Pin');

  const actions = it.trashed
    ? h('div', { class: 'p-actions' },
        h('button', { class: 'btn', onclick: () => { save({ trashed: false }); closePanel(); toast('Back on the wall'); } }, 'Restore'),
        h('button', { class: 'btn-danger', onclick: async () => {
          if (!confirmTwice(p)) return;
          await deleteForever(id); closePanel(); toast('Deleted for good');
        } }, 'Delete for good'))
    : h('div', { class: 'p-actions' },
        boardPicker(id),
        pinBtn,
        h('button', { class: 'btn-danger', onclick: () => {
          save({ trashed: true }); closePanel();
          toast('Moved to Trash', { label: 'Undo', run: () => update(id, { trashed: false }) });
        } }, 'Delete'));

  const added = new Date(it.added).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).toUpperCase();

  p.replaceChildren(
    h('div', { class: 'p-head' }, h('span', { class: 'kicker' }, 'NO. ' + no(it)), h('button', { class: 'kicker p-close', onclick: closePanel }, 'CLOSE ✕')),
    h('div', { class: 'p-img' }, img),
    title,
    h('div', { class: 'p-fields' },
      field('ARTIST', artist), dlA,
      field('SOURCE', h('span', { class: 'p-src' }, source, link)),
      h('div', { class: 'field' }, h('span', { class: 'kicker' }, 'TAGS'), chips), dlT,
      field('NOTES', notes),
      h('div', { class: 'field' }, h('span', { class: 'kicker' }, 'COLOUR'), dots),
    ),
    h('div', { class: 'kicker p-meta' }, `ADDED ${added} · ${it.w}×${it.h}`),
    actions,
  );
}

function confirmTwice(p) {
  if (p.dataset.sure === '1') return true;
  p.dataset.sure = '1';
  toast('Press again to delete the file for good');
  setTimeout(() => { delete p.dataset.sure; }, 3000);
  return false;
}

function boardPicker(id) {
  const wrap = h('div', { class: 'menu-wrap' });
  const list = h('div', { class: 'menu-list up', hidden: true });
  const addTo = (b) => {
    const top = b.items.reduce((m, p) => Math.max(m, p.z || 0), 0);
    const n = b.items.length;
    b.items.push({ k: Math.random().toString(36).slice(2, 9), id, x: 80 + (n % 6) * 60, y: 80 + (n % 6) * 50, w: 300, r: 0, z: top + 1 });
    b.updated = Date.now();
    changed('board');
    toast('Added to ' + b.name);
  };
  const btn = h('button', { class: 'btn', onclick: (e) => {
    e.stopPropagation();
    list.replaceChildren(
      ...state.data.boards.slice(0, 12).map((b) => h('button', { onclick: () => { list.hidden = true; addTo(b); } }, b.name)),
      h('button', { onclick: () => { list.hidden = true; addTo(newBoard()); } }, '+ New board'),
    );
    list.hidden = !list.hidden;
  } }, 'Add to board');
  document.addEventListener('click', (e) => { if (!wrap.contains(e.target)) list.hidden = true; });
  wrap.append(btn, list);
  return wrap;
}

// Full-size view; arrows step through what is on screen.
export async function openFull(id, list = null) {
  const o = document.getElementById('overlay');
  const ids = list || [...document.querySelectorAll('[data-id]')].map((e) => e.dataset.id).filter((v, i, a) => a.indexOf(v) === i);
  let i = Math.max(0, ids.indexOf(id));
  const img = h('img', { alt: '' });
  const cap = h('div', { class: 'full-cap' });
  const show = async () => {
    const it = get(ids[i]);
    img.src = thumb(it.id);
    cap.textContent = `${no(it)}  ${it.name || 'Untitled'}${it.artist ? ' — ' + it.artist : ''}`;
    try { img.src = await fullUrl(it.id); } catch { /* thumb is fine */ }
  };
  const close = () => { o.hidden = true; o.replaceChildren(); document.removeEventListener('keydown', key); };
  const key = (e) => {
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowRight') { i = (i + 1) % ids.length; show(); }
    if (e.key === 'ArrowLeft') { i = (i - 1 + ids.length) % ids.length; show(); }
  };
  const edit = h('button', { class: 'btn-line full-edit', onclick: (e) => { e.stopPropagation(); const id = ids[i]; close(); openPanel(id); } }, 'Edit');
  o.replaceChildren(h('div', { class: 'full', onclick: close }, img, cap, edit));
  o.hidden = false;
  document.addEventListener('keydown', key);
  show();
}
