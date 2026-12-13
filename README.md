# Zoi Z — Inspiration

Zoi's picture board. Paste a picture anywhere (Ctrl + V) and it's kept.

- **Home** – a scattered page that deals a new handful every visit; keeps going as you scroll. Drag pictures into the pocket at the bottom, then open them on a board. Leave it alone for 90 s and it turns into a slow gallery.
- **Wall** – every picture at its real shape. Click a name to rename it; click a picture to add artist, link, tags and notes. Filter by colour, artist, tag; sort by newest, artist, colour or shuffle.
- **Index** – artists (or tags) as a list; hover to see their pictures.
- **Boards** – endless tables for pushing pictures around: drag, resize (corner), rotate (top dot, Shift snaps), `[` `]` for layers, Delete to take off, Export PNG.

## Where things are kept

Everything stays in one folder on the computer, chosen the first time:

```
images/          the pictures, as real files
.thumbs/         small copies for speed (rebuilt if deleted)
data.json        names, artists, links, tags, colours, boards
data.prev.json   the data.json from the last time it opened
```

Copy the folder = backup. Pictures dropped straight into `images/` are taken in next time it opens (or MENU → Look for new files).

Works in Edge or Chrome on a computer; works offline once opened.

## Code

Plain HTML/CSS/JS, no build. `js/app.js` routes and handles paste/drop, `js/store.js` is the folder, `js/home.js`, `js/wall.js`, `js/index.js`, `js/boards.js` are the pages, `js/panel.js` the side panel. When changing files, bump `VERSION` in `sw.js` and `js/ui.js`.
