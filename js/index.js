import { items } from './store.js';
import { h, thumb, header } from './ui.js';

// One row per artist (or tag). Hovering a row floats its pictures beside the cursor.
export function render(root, params) {
  let mode = params.get('by') === 'tags' ? 'tags' : 'artists';
  const list = h('div', { class: 'index-list' });
  const float = h('div', { class: 'index-float', hidden: true });
  const switcher = h('div', { class: 'index-switch' });
  root.replaceChildren(h('div', { class: 'index' }, header('index'), switcher, list), float);

  function groups() {
    const map = new Map();
    for (const it of items().sort((a, b) => b.added - a.added)) {
      const keys = mode === 'artists' ? [it.artist.trim() || ''] : it.tags;
      for (const k of keys) { if (!map.has(k)) map.set(k, []); map.get(k).push(it); }
    }
    const rows = [...map.entries()].filter(([k]) => k).sort((a, b) => a[0].localeCompare(b[0]));
    if (mode === 'artists' && map.has('')) rows.push(['', map.get('')]);
    return rows;
  }

  function draw() {
    switcher.replaceChildren(
      h('button', { class: 'link' + (mode === 'artists' ? ' on' : ''), onclick: () => { mode = 'artists'; draw(); } }, 'Artists'),
      h('button', { class: 'link' + (mode === 'tags' ? ' on' : ''), onclick: () => { mode = 'tags'; draw(); } }, 'Tags'));
    const rows = groups();
    list.replaceChildren(...rows.map(([key, its], i) => {
      const href = '#/wall?' + (mode === 'artists' ? 'artist=' + encodeURIComponent(key || '__none__') : 'tag=' + encodeURIComponent(key));
      const row = h('a', { class: 'index-row' + (key ? '' : ' none'), href },
        h('span', { class: 'index-no' }, String(i + 1).padStart(2, '0')),
        h('span', { class: 'index-name' }, key || 'No artist yet'),
        h('span', { class: 'index-count' }, its.length + (its.length === 1 ? ' picture' : ' pictures')));
      row.addEventListener('mouseenter', () => {
        float.replaceChildren(...its.slice(0, 3).map((it, j) => h('img', { src: thumb(it.id), alt: '', style: { transform: `rotate(${[-4, 3, -1][j]}deg)` } })));
        float.hidden = false;
      });
      row.addEventListener('mouseleave', () => { float.hidden = true; });
      return row;
    }));
    if (!rows.length) list.replaceChildren(h('p', { class: 'empty-note' }, mode === 'artists' ? 'Add artists to pictures and they gather here.' : 'Tag pictures and the tags gather here.'));
  }

  const move = (e) => {
    const x = Math.min(e.clientX + 32, window.innerWidth - 340);
    float.style.transform = `translate(${x}px, ${e.clientY - 120}px)`;
  };
  window.addEventListener('mousemove', move);
  draw();
  return {
    destroy() { window.removeEventListener('mousemove', move); },
    onChange(why) { if (why !== 'seen' && why !== 'edit') draw(); },
  };
}
