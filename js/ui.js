// Công cụ dựng giao diện. Mọi chữ do người dùng nhập đều đi qua textContent, không dùng innerHTML.
import { fmt, parseMoney } from './core.js';

const SVG = 'http://www.w3.org/2000/svg';
const SVG_TAGS = new Set(['svg', 'path', 'rect', 'line', 'circle', 'g', 'text', 'defs', 'linearGradient', 'stop', 'filter', 'feImage', 'feDisplacementMap', 'feGaussianBlur']);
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
  chart: 'M4 19V5M4 19h16M8 15l4-5 3 3 5-7', swap: 'M4 8h15l-4-4M20 16H5l4 4', down: 'M12 4v14M6 12l6 6 6-6', up: 'M12 20V6M6 12l6-6 6 6',
  wallet: 'M3 8h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 8l12-4v4M16.5 14h1', layers: 'M12 4l9 5-9 5-9-5zM3 14l9 5 9-5',
  add: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8v8M8 12h8', shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4',
  gift: 'M5 12h14v8H5zM3 8h18v4H3zM12 8v12M12 8c-5 0-5-5-2-4 1 .4 2 2 2 4zM12 8c5 0 5-5 2-4-1 .4-2 2-2 4z', star: 'M12 4l2.4 5 5.6.7-4.1 3.8 1.1 5.5-5-2.8L7 19l1.1-5.5L4 9.700l5.600-.7z',
  user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c0-5 4-7 8-7s8 2 8 7', cart: 'M3 4h2l2.500 11h10L20 7H6M9 19.500v.5M16 19.500v.5',
  umbrella: 'M12 4a9 9 0 0 1 9 9H3a9 9 0 0 1 9-9zM12 13v5a2.500 2.500 0 0 0 5 0', bag: 'M3 8h18v12H3zM8 8V5h8v3M3 13h18', back: 'M4 4v6h6M4.500 10a8 8 0 1 1-.5 4',
  bank: 'M3 10l9-6 9 6zM6 10v8M10 10v8M14 10v8M18 10v8M3 20h18', cloud: 'M7 18a4 4 0 0 1 0-8 5.500 5.500 0 0 1 10.500 1A3.500 3.500 0 0 1 17 18zM12 11v6',
  calc: 'M6 3h12v18H6zM9 7h6M9 12h.5M14.500 12h.5M9 16h.5M14.500 16h.5', moon: 'M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z', trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', key: 'M8 11a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM11 12l8-8M16 7l3 3',
  food: 'M7 3v7a2.5 2.5 0 0 0 5 0V3M9.500 3v18M17 21v-8c-2 0-3-2-3-5 0-3 1.500-5 3-5z', car: 'M4 16v-4l2-5h12l2 5v6h-3v-2H7v2H4v-2M4 12h16M7.500 14.500h.5M16 14.500h.5',
  phone: 'M7 3h10v18H7zM11 18h2', ball: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8l4 3-1.500 4.500h-5L8 11zM12 8V3.500M16 11l4.500-1M8 11L3.500 10', heart: 'M12 20C6 16 3 13 3 9a4.500 4.500 0 0 1 9-1.500A4.500 4.500 0 0 1 21 9c0 4-3 7-9 11z',
  shirt: 'M8 4l-5 4 2.500 3L7 10v10h10V10l1.500 1L21 8l-5-4c-1 2-7 2-8 0z', cup: 'M5 9h12v6a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5zM17 10h2a2 2 0 0 1 0 5h-2M8 3v3M12 3v3', study: 'M2 9l10-5 10 5-10 5zM6 11.500V17c3 2.500 9 2.500 12 0v-5.500M22 9v6',
  kid: 'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 11v6M7 13l5 1 5-1M9 21l3-4 3 4', family: 'M8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM16.500 7a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5zM2.500 20c0-4 2.500-6 5.500-6s5.500 2 5.500 6M15 15c3-.5 6 1 6 5',
  tools: 'M14 6a4 4 0 0 1 5-2l-3 3 1 2 2 1 3-3a4 4 0 0 1-6 5l-8 8-3-3 8-8a4 4 0 0 1 1-3z', receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6', percent: 'M6 18L18 6M7.500 5.500a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM16.500 14.500a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5',
};
// Ô biểu tượng nổi khối, màu theo nhóm.
export const tile = (name, cls) => h('span', { class: `tile ${cls}`, 'aria-hidden': 'true' }, icon(name));
export const icon = n => h('svg', { viewBox: '0 0 24 24', class: 'ic', 'aria-hidden': 'true' }, h('path', { d: ICONS[n] }));

let toastTimer;
export function toast(msg, action) {
  const t = $('#toast');
  clearTimeout(toastTimer);
  t.replaceChildren(h('span', {}, msg), action ? h('button', { onclick: () => { t.className = ''; action.run(); } }, action.label) : '');
  t.className = 'on';
  toastTimer = setTimeout(() => { t.className = ''; }, action ? 6000 : 2800);
}

// Kéo thanh đầu bảng xuống để đóng.
function dragToClose(d, head, close) {
  let y0 = null, dy = 0;
  head.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; y0 = e.clientY; dy = 0; head.setPointerCapture(e.pointerId); d.style.transition = 'none'; });
  head.addEventListener('pointermove', e => { if (y0 === null) return; dy = Math.max(0, e.clientY - y0); d.style.transform = `translateY(${dy}px)`; });
  const end = e => {
    if (y0 === null) return;
    y0 = null;
    if (e.type === 'pointerup' && dy > 110) { close(); return; }
    d.style.transition = 'transform .3s'; d.style.transform = '';
  };
  head.addEventListener('pointerup', end); head.addEventListener('pointercancel', end);
}
export function sheet(title, build) {
  const d = h('dialog', { class: 'sheet', 'aria-label': title });
  const close = () => { d.close(); d.remove(); };
  const body = h('div', { class: 'sheet-body' });
  const head = h('header', {}, h('h2', {}, title), h('button', { class: 'round', 'aria-label': 'Đóng', onclick: close }, icon('close')));
  d.append(head, body);
  dragToClose(d, head, close);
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
