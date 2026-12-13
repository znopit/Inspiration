import { state, supported, savedFolder, pickFolder, hasPermission, openFolder, addBlob, scan, onChange, items } from './store.js';
import { h, toast, isTyping } from './ui.js';
import { closePanel } from './panel.js';
import * as home from './home.js';
import * as wall from './wall.js';
import * as index from './index.js';
import * as boards from './boards.js';

const app = document.getElementById('app');
let view = null;

// Updates: the service worker always asks GitHub first, so a normal reload shows the newest code.
// An app window left open picks up a new version when you come back to it, then reloads once it is safe.
if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return;
    const calm = () => document.getElementById('panel').hidden && document.getElementById('overlay').hidden
      && !isTyping(document.activeElement) && !/^#\/boards\/./.test(location.hash);
    const tryReload = () => { if (calm()) location.reload(); else setTimeout(tryReload, 5000); };
    tryReload();
  });
}

/* ---------- start: find the folder ---------- */
function splash(title, text, button, action) {
  const status = h('p', { class: 'splash-status' });
  app.replaceChildren(h('div', { class: 'splash' },
    h('h1', { class: 'big ink' }, 'Zoi Z'),
    h('p', { class: 'splash-title' }, title),
    h('p', { class: 'splash-text' }, text),
    button ? h('button', { class: 'btn', onclick: async () => {
      try { await action((m) => { status.textContent = m; }); }
      catch (e) { if (e.name !== 'AbortError') status.textContent = 'Couldn’t open it: ' + e.message; }
    } }, button) : null,
    status));
}

async function boot() {
  if (!supported) {
    splash('Open this in Edge or Chrome on your computer.', 'It keeps your pictures in a real folder on your computer, and only those browsers can do that.');
    return;
  }
  const saved = await savedFolder().catch(() => null);
  if (saved && await hasPermission(saved, false)) return start(saved);
  if (saved) {
    splash('Welcome back.', `Your pictures are in the folder “${saved.name}”.`, 'Open the folder', async (say) => {
      if (await hasPermission(saved, true)) await start(saved, say);
    });
    return;
  }
  splash('Choose a folder for your pictures.', 'Make an empty folder, for example D:\\Inspiration, and pick it. Everything stays in it: the pictures as files, plus one data.json. Copy the folder and you have a backup.',
    'Choose folder', async (say) => start(await pickFolder(), say));
}

async function start(handle, say = () => {}) {
  app.replaceChildren(h('div', { class: 'splash' }, h('h1', { class: 'big ink' }, 'Zoi Z'), h('p', { class: 'splash-status', id: 'opening' }, 'Opening…')));
  const line = document.getElementById('opening');
  const added = await openFolder(handle, (m) => { if (line) line.textContent = m; say(m); });
  if (!started) setup();
  route();
  if (added) toast(`Took in ${added} new picture${added > 1 ? 's' : ''} from the folder`);
}

/* ---------- routing ---------- */
function route() {
  const raw = location.hash.replace(/^#\/?/, '') || 'home';
  const [path, query = ''] = raw.split('?');
  const [name, id] = path.split('/');
  const params = new URLSearchParams(query);
  if (view && view.destroy) view.destroy();
  closePanel();
  window.scrollTo(0, 0);
  document.body.dataset.view = name;
  const mod = { home, wall, index, boards }[name] || home;
  view = mod.render(app, params, id) || {};
  resetIdle();
}

/* ---------- paste & drop from outside ---------- */
async function addAll(blobs, meta) {
  const added = [];
  for (const b of blobs) {
    try { added.push(await addBlob(b, meta)); } catch (e) { console.error(e); }
  }
  if (added.length) {
    toast(added.length > 1 ? `Pasted ${added.length} · saved` : 'Pasted · saved');
    if (view && view.onAdded) view.onAdded(added);
  } else toast('Couldn’t read that picture');
}

function fromHtml(html) {
  if (!html) return {};
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const img = doc.querySelector('img');
  const a = doc.querySelector('a[href^="http"]');
  return {
    src: img && /^https?:/i.test(img.getAttribute('src') || '') ? img.getAttribute('src') : '',
    page: a ? a.getAttribute('href') : '',
    alt: img ? (img.getAttribute('alt') || '').trim().slice(0, 80) : '',
  };
}

async function fetchImage(url) {
  try {
    const r = await fetch(url, { mode: 'cors' });
    const b = await r.blob();
    return b.type.startsWith('image/') ? b : null;
  } catch { return null; }
}

function setup() {
  started = true;
  window.addEventListener('hashchange', route);
  onChange((why, id) => { if (view && view.onChange) view.onChange(why, id); });

  document.addEventListener('paste', async (e) => {
    const cd = e.clipboardData;
    const files = [...cd.items].filter((i) => i.kind === 'file' && i.type.startsWith('image/')).map((i) => i.getAsFile()).filter(Boolean);
    const info = fromHtml(cd.getData('text/html'));
    if (!files.length) {
      if (isTyping(e.target) || !info.src) return;
      e.preventDefault();
      const b = await fetchImage(info.src);
      if (b) return addAll([b], { source: info.page || info.src, name: info.alt });
      toast('That site won’t share the file. Right-click the picture → Copy image, then paste.');
      return;
    }
    e.preventDefault();
    addAll(files, { source: info.page || info.src, name: info.alt });
  });

  document.addEventListener('dragover', (e) => {
    const t = e.dataTransfer.types;
    if (t.includes('application/x-insp')) return;
    if (t.includes('Files') || t.includes('text/uri-list')) { e.preventDefault(); document.body.classList.add('drop-in'); }
  });
  document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('drop-in'); });
  document.addEventListener('drop', async (e) => {
    document.body.classList.remove('drop-in');
    const dt = e.dataTransfer;
    if (dt.types.includes('application/x-insp')) return;
    e.preventDefault();
    const files = [...dt.files].filter((f) => f.type.startsWith('image/'));
    const info = fromHtml(dt.getData('text/html'));
    const uri = (dt.getData('text/uri-list') || '').split('\n').find((l) => /^https?:/i.test(l.trim())) || '';
    const source = info.page || info.src || uri.trim();
    if (files.length) return addAll(files, { source, name: info.alt });
    const url = info.src || uri.trim();
    if (!url) return;
    const b = await fetchImage(url);
    if (b) return addAll([b], { source, name: info.alt });
    toast('That site won’t share the file. Right-click the picture → Copy image, then paste.');
  });

  window.addEventListener('gallery', (e) => home.startGallery(e.detail && e.detail.manual));
  window.addEventListener('rescan', async () => {
    const n = await scan((m) => toast(m));
    toast(n ? `Took in ${n} new picture${n > 1 ? 's' : ''}` : 'Nothing new in the folder');
  });
  window.addEventListener('refolder', async () => {
    try { await start(await pickFolder()); } catch (e) { if (e.name !== 'AbortError') toast('Couldn’t open that folder'); }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !isTyping(e.target) && document.getElementById('overlay').hidden) closePanel();
  });

  const toTop = h('button', { class: 'totop', 'aria-label': 'Back to top', onclick: () => window.scrollTo({ top: 0, behavior: 'smooth' }) }, '↑');
  document.body.append(toTop);
  window.addEventListener('scroll', () => toTop.classList.toggle('show', window.scrollY > window.innerHeight * 0.8), { passive: true });
  ['mousemove', 'keydown', 'pointerdown', 'wheel', 'scroll'].forEach((ev) => window.addEventListener(ev, resetIdle, { passive: true }));
}
let started = false;

/* ---------- gallery after 90 s of stillness on Home ---------- */
let idle;
function resetIdle() {
  clearTimeout(idle);
  if (document.body.dataset.view !== 'home' && document.body.dataset.view !== '') return;
  idle = setTimeout(() => {
    if (document.body.dataset.view === 'home' && document.getElementById('overlay').hidden && items().length && state.root) home.startGallery(false);
  }, 90000);
}

boot();
