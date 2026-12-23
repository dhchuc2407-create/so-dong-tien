// Công cụ dựng giao diện. Mọi chữ do người dùng nhập đều đi qua textContent, không dùng innerHTML.
import { fmt, fmtShort, parseMoney } from './core.js';

const SVG = 'http://www.w3.org/2000/svg';
const SVG_TAGS = new Set(['svg', 'path', 'rect', 'line', 'circle', 'g', 'text']);
export function h(tag, props, ...kids) {
  const svg = SVG_TAGS.has(tag);
  const el = svg ? document.createElementNS(SVG, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'w') el.style.width = v;
    else if (k === 'value' && !svg) el.value = v;
    else if (k === 'checked') el.checked = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c !== null && c !== undefined && c !== false) el.append(c);
  if (tag === 'select' && props?.value !== undefined) el.value = props.value;
  return el;
}
export const $ = s => document.querySelector(s);

const ICONS = {
  home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  book: 'M5 3h13a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H5zM5 3v18M9 8h6M9 12h6',
  plan: 'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4M8 14h3M8 17h6',
  report: 'M4 20h16M7 16v-5M12 16V6M17 16v-8',
  plus: 'M12 5v14M5 12h14', gear: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4',
  left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', close: 'M6 6l12 12M18 6L6 18',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4', warn: 'M12 4l10 17H2zM12 10v5M12 18v.5', ok: 'M4 12l5 5L20 6',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5',
};
export const icon = n => h('svg', { viewBox: '0 0 24 24', class: 'ic', 'aria-hidden': 'true' }, h('path', { d: ICONS[n] }));

let toastTimer;
export function toast(msg, action) {
  const t = $('#toast');
  clearTimeout(toastTimer);
  t.replaceChildren(h('span', {}, msg), action ? h('button', { onclick: () => { t.className = ''; action.run(); } }, action.label) : '');
  t.className = 'on';
  toastTimer = setTimeout(() => { t.className = ''; }, action ? 6000 : 2800);
}

export function sheet(title, build) {
  const d = h('dialog', { class: 'sheet', 'aria-label': title });
  const close = () => { d.close(); d.remove(); };
  const body = h('div', { class: 'sheet-body' });
  d.append(h('header', {}, h('h2', {}, title), h('button', { class: 'round', 'aria-label': 'Đóng', onclick: close }, icon('close'))), body);
  d.addEventListener('cancel', e => { e.preventDefault(); close(); });
  d.addEventListener('click', e => { if (e.target === d) close(); });
  const fill = () => body.replaceChildren(...[build({ close, redraw: fill, dialog: d })].flat(Infinity).filter(Boolean));
  fill();
  document.body.append(d);
  d.showModal();
  return { close };
}
export const closeSheets = () => document.querySelectorAll('dialog').forEach(d => { d.close(); d.remove(); });

export function confirmBox(title, text, yes, run) {
  sheet(title, ({ close }) => [
    h('p', { class: 'note' }, text),
    h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: close }, 'Không'),
      h('button', { class: 'btn danger', onclick: () => { close(); run(); } }, yes)),
  ]);
}

export function moneyInput(value, props = {}) {
  const el = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: '0', ...props, value: value ? fmt(value) : '' });
  el.addEventListener('input', () => {
    const neg = props['data-signed'] && /^[-−]/.test(el.value), v = Math.min(Math.abs(parseMoney(el.value)), 1e13);
    el.value = v ? (neg ? '−' : '') + fmt(v) : neg ? '−' : '';
  });
  el.money = () => parseMoney(el.value);
  return el;
}
export const field = (label, input, hint) => h('label', { class: 'field' }, h('span', {}, label), input, hint && h('small', {}, hint));
export const seg = (opts, cur, pick, label) => h('div', { class: 'seg', role: 'group', 'aria-label': label },
  opts.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(v === cur), onclick: () => pick(v) }, t)));

// ---- Biểu đồ ----
function niceStep(range, n) {
  const raw = Math.max(range, 1) / n, p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].find(m => m * p >= raw) * p;
}
function scaleY(vals, H, top, bottom, ticks = 4) {
  const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals), step = niceStep(hi - lo, ticks);
  const a = Math.floor(lo / step) * step, b = Math.max(a + step, Math.ceil(hi / step) * step);
  const y = v => top + (b - v) / (b - a) * (H - top - bottom), list = [];
  for (let v = a; v <= b + step / 2; v += step) list.push(v);
  return { y, list };
}
const axis = (sc, W, L, hide) => sc.list.map(v => [
  h('line', { x1: L, x2: W, y1: sc.y(v), y2: sc.y(v), class: Math.abs(v) < 1 ? 'base' : 'grid' }),
  !hide && h('text', { x: L - 6, y: sc.y(v) + 4, 'text-anchor': 'end' }, String(Math.round(v / 1e5) / 10).replace('.', ',').replace('-', '−')),
]);

// Đường số dư dự báo: chạm hoặc rê ngón tay để xem từng tháng.
export function lineChart({ points, reserve, hide, label, describe }) {
  const W = 340, H = 190, L = 34, R = 12, T = 12, B = 22;
  const sc = scaleY([...points.map(p => p.v), reserve || 0], H, T, B);
  const x = i => points.length < 2 ? (L + W - R) / 2 : L + 8 + i * (W - R - L - 8) / (points.length - 1);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${sc.y(p.v).toFixed(1)}`).join('');
  const cross = h('line', { y1: T, y2: H - B, class: 'cross' }), dot = h('circle', { r: 5, class: 'dot s1' });
  const read = h('p', { class: 'readout', 'aria-live': 'polite' });
  const every = Math.ceil(points.length / 7);
  const svg = h('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': label, tabindex: 0 },
    axis(sc, W, L, hide),
    h('path', { d: `${path}L${x(points.length - 1)} ${sc.y(0)}L${x(0)} ${sc.y(0)}Z`, class: 'area s1' }),
    reserve > 0 && h('line', { x1: L, x2: W, y1: sc.y(reserve), y2: sc.y(reserve), class: 'ref' }),
    h('path', { d: path, class: 'line s1' }), cross, dot,
    points.map((p, i) => i % every === 0 && h('text', { x: x(i), y: H - 5, 'text-anchor': 'middle' }, p.x)));
  let cur = points.length - 1;
  const show = i => {
    cur = Math.max(0, Math.min(points.length - 1, i));
    cross.setAttribute('x1', x(cur)); cross.setAttribute('x2', x(cur));
    dot.setAttribute('cx', x(cur)); dot.setAttribute('cy', sc.y(points[cur].v));
    read.replaceChildren(...describe(points[cur]));
  };
  const at = e => { const r = svg.getBoundingClientRect(), px = (e.clientX - r.left) / r.width * W; show(Math.round((px - L - 8) / ((W - R - L - 8) / Math.max(1, points.length - 1)))); };
  svg.addEventListener('pointerdown', at); svg.addEventListener('pointermove', at);
  svg.addEventListener('keydown', e => { const s = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (s) { e.preventDefault(); show(cur + s); } });
  show(cur);
  return h('div', {}, read, svg, reserve > 0 && h('div', { class: 'legend' }, h('span', {}, h('i', { class: 'dash' }), `Mức dự phòng ${hide ? '' : fmtShort(reserve)}`)));
}

// Cột thu và chi theo kỳ.
export function barChart({ rows, hide, label }) {
  const W = 340, H = 180, L = 34, T = 18, B = 22;
  const two = rows.some(r => r.chi > 0), sc = scaleY(rows.flatMap(r => [r.thu, r.chi]), H, T, B);
  const band = (W - L) / rows.length, bw = Math.min(24, (band - 8) / (two ? 2 : 1) - 1);
  const read = h('p', { class: 'readout', 'aria-live': 'polite' });
  const bar = (x, v, cls) => {
    if (!(v > 0)) return null;
    const y = sc.y(v), b = sc.y(0), r = Math.min(4, b - y);
    return h('path', { class: `bar ${cls}`, d: `M${x} ${b}V${y + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${b}Z` });
  };
  const show = r => read.replaceChildren(h('b', {}, r.name), ` · Thu ${hide ? '•••' : fmtShort(r.thu)}`, two ? ` · Chi ${hide ? '•••' : fmtShort(r.chi)}` : '');
  const svg = h('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': label }, axis(sc, W, L, hide),
    rows.map((r, i) => {
      const c = L + band * (i + 0.5);
      return h('g', { onpointerdown: () => show(r), onpointerenter: () => show(r) },
        h('rect', { x: L + band * i, y: 0, width: band, height: H, class: 'hit' }),
        bar(two ? c - bw - 1 : c - bw / 2, r.thu, 's1'), two && bar(c + 1, r.chi, 's2'),
        h('text', { x: c, y: H - 5, 'text-anchor': 'middle' }, r.short));
    }));
  show(rows[rows.length - 1]);
  return h('div', {}, read, svg, two && h('div', { class: 'legend' }, h('span', {}, h('i', { class: 's1' }), 'Thu'), h('span', {}, h('i', { class: 's2' }), 'Chi')));
}
