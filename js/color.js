// Sort a picture into one colour family, ignoring paper white and ink black.
export const COLORS = [
  { key: 'red', label: 'Red', dot: '#D0432E' },
  { key: 'orange', label: 'Orange', dot: '#E68A3A' },
  { key: 'yellow', label: 'Yellow', dot: '#E3B53A' },
  { key: 'green', label: 'Green', dot: '#5E8B3D' },
  { key: 'cyan', label: 'Cyan', dot: '#3E9AA6' },
  { key: 'blue', label: 'Blue', dot: '#2F5FB3' },
  { key: 'purple', label: 'Purple', dot: '#7A4E9C' },
  { key: 'neutral', label: 'Neutral', dot: '#A49E92' },
  { key: 'mixed', label: 'Mixed', dot: 'conic-gradient(#D0432E, #E3B53A, #5E8B3D, #2F5FB3, #D0432E)' },
];

function hueBin(h) {
  if (h < 14 || h >= 335) return 'red';
  if (h < 40) return 'orange';
  if (h < 68) return 'yellow';
  if (h < 160) return 'green';
  if (h < 196) return 'cyan';
  if (h < 255) return 'blue';
  return 'purple';
}

export function analyze(bitmap) {
  const S = 48;
  const c = new OffscreenCanvas(S, S);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bitmap, 0, 0, S, S);
  const d = g.getImageData(0, 0, S, S).data;

  const bins = {};
  let counted = 0, chroma = 0;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i] / 255, gg = d[i + 1] / 255, b = d[i + 2] / 255;
    const max = Math.max(r, gg, b), min = Math.min(r, gg, b);
    const l = (max + min) / 2;
    if (l > 0.92 || l < 0.08) continue;           // paper and ink
    counted++;
    const delta = max - min;
    const s = delta / (1 - Math.abs(2 * l - 1) || 1);
    if (s < 0.2) continue;                         // greys
    let h;
    if (max === r) h = 60 * (((gg - b) / delta) % 6);
    else if (max === gg) h = 60 * ((b - r) / delta + 2);
    else h = 60 * ((r - gg) / delta + 4);
    if (h < 0) h += 360;
    const key = hueBin(h);
    const bin = bins[key] || (bins[key] = { w: 0, r: 0, g: 0, b: 0 });
    bin.w += s; bin.r += d[i] * s; bin.g += d[i + 1] * s; bin.b += d[i + 2] * s;
    chroma += s;
  }

  if (!counted || chroma < counted * 0.12) return { color: 'neutral', hex: '#A49E92' };
  const ranked = Object.entries(bins).sort((a, b) => b[1].w - a[1].w);
  const [topKey, top] = ranked[0];
  const second = ranked[1] ? ranked[1][1].w : 0;
  const hex = '#' + [top.r, top.g, top.b].map((v) => Math.round(v / top.w).toString(16).padStart(2, '0')).join('');
  if (top.w / chroma < 0.4 && second / chroma > 0.25) return { color: 'mixed', hex };
  return { color: topKey, hex };
}
