// Everything lives in a folder on Zoi's computer:
//   images/        the pictures, as real files
//   .thumbs/       small webp copies for fast walls (rebuilt if missing)
//   data.json      names, artists, links, tags, colours, boards
//   data.prev.json the previous data.json, kept as a safety copy
import { analyze } from './color.js';

const IMG_EXT = /\.(png|jpe?g|webp|gif|avif|bmp)$/i;
const THUMB_W = 640;

export const state = {
  root: null,
  imagesDir: null,
  thumbsDir: null,
  data: null,
  thumbs: new Map(),   // id -> object URL
  fulls: new Map(),    // id -> object URL
  pocket: [],          // ids collected on Home
};

export const supported = typeof window.showDirectoryPicker === 'function';

/* ---------- tiny IndexedDB, only to remember the folder ---------- */
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('inspiration', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function kv(mode, fn) {
  const db = await idb();
  return new Promise((res, rej) => {
    const req = fn(db.transaction('kv', mode).objectStore('kv'));
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}
export const savedFolder = () => kv('readonly', (s) => s.get('root'));
const rememberFolder = (h) => kv('readwrite', (s) => s.put(h, 'root'));

export async function pickFolder() {
  const h = await window.showDirectoryPicker({ id: 'inspiration', mode: 'readwrite' });
  await rememberFolder(h);
  return h;
}

export async function hasPermission(h, ask) {
  const o = { mode: 'readwrite' };
  if ((await h.queryPermission(o)) === 'granted') return true;
  if (!ask) return false;
  return (await h.requestPermission(o)) === 'granted';
}

/* ---------- change listeners + saving ---------- */
const listeners = new Set();
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
let saveTimer = null;
export function changed(why = 'data', id = null) {
  listeners.forEach((fn) => { try { fn(why, id); } catch (e) { console.error(e); } });
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 400);
}
export async function save() {
  clearTimeout(saveTimer);
  if (!state.root || !state.data) return;
  await writeText(state.root, 'data.json', JSON.stringify(state.data));
}
window.addEventListener('pagehide', () => { if (saveTimer) save(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && saveTimer) save(); });

/* ---------- file helpers ---------- */
async function writeText(dir, name, text) {
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(text);
  await w.close();
}
async function writeBlob(dir, name, blob) {
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(blob);
  await w.close();
}
async function readText(dir, name) {
  try { return await (await (await dir.getFileHandle(name)).getFile()).text(); }
  catch { return null; }
}
async function removeFile(dir, name) {
  try { await dir.removeEntry(name); } catch { /* already gone */ }
}

const empty = () => ({ version: 1, nextNo: 1, items: {}, boards: [] });
function tidy(d) {
  d.version = 1;
  d.items = d.items || {};
  d.boards = d.boards || [];
  d.nextNo = d.nextNo || 1;
  for (const it of Object.values(d.items)) {
    it.tags = it.tags || [];
    it.seen = it.seen || 0;
    if (it.no >= d.nextNo) d.nextNo = it.no + 1;
  }
  return d;
}

/* ---------- open the folder ---------- */
export async function openFolder(h, progress = () => {}) {
  state.root = h;
  state.imagesDir = await h.getDirectoryHandle('images', { create: true });
  state.thumbsDir = await h.getDirectoryHandle('.thumbs', { create: true });
  state.thumbs.clear();
  state.fulls.clear();

  const text = await readText(h, 'data.json');
  let data = null;
  if (text) {
    try { data = JSON.parse(text); }
    catch {
      // Never write over a file we couldn't read: keep it aside, fall back to the safety copy.
      await writeText(h, 'data.broken-' + Date.now() + '.json', text);
      try { data = JSON.parse((await readText(h, 'data.prev.json')) || 'null'); } catch { data = null; }
    }
    if (data) await writeText(h, 'data.prev.json', text);
  }
  state.data = tidy(data || empty());

  await loadThumbs(progress);
  const added = await scan(progress);
  if (!text || added) await save();
  return added;
}

/* ---------- thumbnails ---------- */
async function loadThumbs(progress) {
  const items = Object.values(state.data.items);
  let done = 0;
  await pool(items, 12, async (it) => {
    await ensureThumb(it);
    progress(`Opening ${++done} / ${items.length}`);
  });
}

async function ensureThumb(it) {
  try {
    const f = await (await state.thumbsDir.getFileHandle(it.id + '.webp')).getFile();
    state.thumbs.set(it.id, URL.createObjectURL(f));
    return;
  } catch { /* make one */ }
  try {
    const f = await (await state.imagesDir.getFileHandle(it.file)).getFile();
    const bmp = await createImageBitmap(f);
    const thumb = await makeThumb(bmp);
    bmp.close();
    await writeBlob(state.thumbsDir, it.id + '.webp', thumb);
    state.thumbs.set(it.id, URL.createObjectURL(thumb));
    it.missing = false;
  } catch {
    it.missing = true;
  }
}

async function makeThumb(bmp) {
  const w = Math.min(THUMB_W, bmp.width);
  const h = Math.round(bmp.height * (w / bmp.width));
  const c = new OffscreenCanvas(w, h);
  c.getContext('2d').drawImage(bmp, 0, 0, w, h);
  return c.convertToBlob({ type: 'image/webp', quality: 0.86 });
}

export async function fullUrl(id) {
  if (state.fulls.has(id)) return state.fulls.get(id);
  const it = state.data.items[id];
  const f = await (await state.imagesDir.getFileHandle(it.file)).getFile();
  const u = URL.createObjectURL(f);
  state.fulls.set(id, u);
  return u;
}

/* ---------- adding pictures ---------- */
const extFor = (type) => ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif', 'image/bmp': 'bmp' }[type] || 'png');
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

async function register(id, file, blob, meta) {
  const bmp = await createImageBitmap(blob);
  const { color, hex } = analyze(bmp);
  const thumb = await makeThumb(bmp);
  const it = {
    id, no: state.data.nextNo++, file,
    name: meta.name || '', artist: '', source: meta.source || '', tags: [], notes: '',
    color, hex, w: bmp.width, h: bmp.height,
    added: meta.added || Date.now(), pinned: false, trashed: false, seen: 0,
  };
  bmp.close();
  await writeBlob(state.thumbsDir, id + '.webp', thumb);
  state.thumbs.set(id, URL.createObjectURL(thumb));
  state.data.items[id] = it;
  return it;
}

export async function addBlob(blob, meta = {}) {
  const id = newId();
  const file = id + '.' + extFor(blob.type);
  await writeBlob(state.imagesDir, file, blob);
  const it = await register(id, file, blob, meta);
  changed('add');
  return it;
}

// Pictures dropped straight into images/ (e.g. moving the old board over) are picked up here.
export async function scan(progress = () => {}) {
  const known = new Set(Object.values(state.data.items).map((it) => it.file));
  const fresh = [];
  for await (const [name, h] of state.imagesDir.entries()) {
    if (h.kind === 'file' && IMG_EXT.test(name) && !known.has(name)) fresh.push(h);
  }
  if (!fresh.length) return 0;
  const files = await Promise.all(fresh.map((h) => h.getFile()));
  files.sort((a, b) => a.lastModified - b.lastModified);
  let n = 0;
  for (const f of files) {
    progress(`Taking in ${++n} / ${files.length}`);
    try {
      const nice = f.name.replace(IMG_EXT, '').replace(/[_-]+/g, ' ').trim();
      await register(newId(), f.name, f, { name: nice, added: f.lastModified });
    } catch (e) { console.warn('skip', f.name, e); }
  }
  changed('add');
  return n;
}

/* ---------- editing ---------- */
export const items = () => Object.values(state.data.items).filter((it) => !it.missing && !it.trashed);
export const trashed = () => Object.values(state.data.items).filter((it) => it.trashed);
export const get = (id) => state.data.items[id];

export function update(id, patch) {
  Object.assign(state.data.items[id], patch);
  changed('edit', id);
}

export async function deleteForever(id) {
  const it = state.data.items[id];
  if (!it) return;
  await removeFile(state.imagesDir, it.file);
  await removeFile(state.thumbsDir, id + '.webp');
  delete state.data.items[id];
  for (const b of state.data.boards) b.items = b.items.filter((p) => p.id !== id);
  changed('delete');
}

export const artists = () => [...new Set(items().map((it) => it.artist.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
export const tags = () => [...new Set(items().flatMap((it) => it.tags))].sort((a, b) => a.localeCompare(b));

/* ---------- boards ---------- */
export function newBoard(name = 'Untitled board') {
  const b = { id: newId(), name, created: Date.now(), updated: Date.now(), items: [] };
  state.data.boards.unshift(b);
  changed('board');
  return b;
}
export const board = (id) => state.data.boards.find((b) => b.id === id);

/* ---------- small pool for parallel work ---------- */
async function pool(list, size, fn) {
  let i = 0;
  const run = async () => { while (i < list.length) await fn(list[i++]); };
  await Promise.all(Array.from({ length: Math.min(size, list.length) }, run));
}
