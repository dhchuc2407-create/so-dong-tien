// Biểu đồ SVG. Mỗi biểu đồ có dòng đọc số phía trên: chạm vào cột, điểm hay ô để xem giá trị.
import { h, icon } from './ui.js';
import { fmtShort } from './core.js';

const W = 340, L = 32;
const show$ = (hide, v) => hide ? '•••' : fmtShort(v);

// Màu chuyển nhẹ trong cùng một sắc để cột và lát có khối. Khai báo một lần cho cả trang.
export function chartDefs() {
  return h('svg', { width: 0, height: 0, class: 'defs', 'aria-hidden': 'true' }, h('defs', {},
    [1, 2, 3, 4, 5, 6, 'neg', 'mute'].map(i => h('linearGradient', { id: `g${i}`, x1: 0, y1: 0, x2: 0, y2: 1 },
      h('stop', { offset: 0, class: `st${i} hi` }), h('stop', { offset: .45, class: `st${i}` }), h('stop', { offset: 1, class: `st${i} lo` }))),
    [1, 2, 3].map(i => h('linearGradient', { id: `a${i}`, x1: 0, y1: 0, x2: 0, y2: 1 }, h('stop', { offset: 0, class: `st${i} stop0` }), h('stop', { offset: 1, class: `st${i} stop1` }))),
    h('linearGradient', { id: 'gspark', x1: 0, y1: 0, x2: 0, y2: 1 }, h('stop', { offset: 0, 'stop-color': '#fff', 'stop-opacity': .34 }), h('stop', { offset: 1, 'stop-color': '#fff', 'stop-opacity': 0 }))));
}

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
const tick = v => String(Math.round(v / 1e5) / 10).replace('.', ',').replace('-', '−');
const axis = (sc, hide) => sc.list.map(v => [
  h('line', { x1: L, x2: W, y1: sc.y(v), y2: sc.y(v), class: Math.abs(v) < 1 ? 'base' : 'grid' }),
  !hide && h('text', { x: L - 6, y: sc.y(v) + 4, 'text-anchor': 'end' }, tick(v)),
]);
const legend = items => h('div', { class: 'legend' }, items.map(([cls, name]) => h('span', {}, h('i', { class: cls }), name)));
const readout = () => h('div', { class: 'readout', 'aria-live': 'polite' });
const fillRead = (el, title, value, sub) => el.replaceChildren(h('div', {}, h('span', {}, title), h('b', {}, value)), sub ? h('small', {}, sub) : '');

function barPath(x, w, y0, y1) {
  const up = y1 < y0, r = Math.min(4, w / 2, Math.abs(y0 - y1)), s = up ? 1 : -1;
  return `M${x} ${y0}V${y1 + s * r}q0 ${-s * r} ${r} ${-s * r}h${w - 2 * r}q${r} 0 ${r} ${s * r}V${y0}Z`;
}

/* Cột theo kỳ. rows: [{x, name, vals, sub, ref}], series: [{name, cls}].
   mode 'stack' xếp chồng, 'group' đặt cạnh nhau. ref là vạch so sánh. signed: cột âm tô đỏ. */
export function columns({ rows, series, mode = 'group', refName, signed, hide, label, start, height = 200 }) {
  const T = 10, B = 22, stack = mode === 'stack';
  const tops = rows.flatMap(r => [...(stack ? [r.vals.reduce((a, b) => a + b, 0)] : r.vals), r.ref || 0]);
  const sc = scaleY(tops, height, T, B), band = (W - L) / rows.length, n = stack ? 1 : series.length;
  const bw = Math.min(24, (band * .74 - (n - 1) * 2) / n), read = readout(), groups = [];
  const pick = i => {
    const r = rows[i];
    groups.forEach((g, j) => { g.classList.toggle('dim', j !== i); g.classList.toggle('on', j === i); });
    fillRead(read, r.name, show$(hide, r.total ?? r.vals.reduce((a, b) => a + b, 0)), r.sub);
  };
  const svg = h('svg', { viewBox: `0 0 ${W} ${height}`, class: 'chart', role: 'img', 'aria-label': label }, axis(sc, hide), rows.map((r, i) => {
    const cx = L + band * (i + .5), x0 = cx - (bw * n + 2 * (n - 1)) / 2;
    let acc = 0;
    const last = r.vals.reduce((a, v, j) => v > 0 ? j : a, -1);
    const bars = r.vals.map((v, j) => {
      if (!v) return null;
      if (!stack) return h('path', { d: barPath(x0 + j * (bw + 2), bw, sc.y(0), sc.y(v)), class: `bar ${signed && v < 0 ? 'fneg' : series[j].cls}` });
      const a = sc.y(acc), b = sc.y(acc += v);
      if (a - b < .6) return null;
      // Chừa khe 2px giữa các tầng; chỉ tầng trên cùng bo góc.
      return j === last ? h('path', { d: barPath(x0, bw, a, b), class: `bar ${series[j].cls}` }) : h('rect', { x: x0, y: b + Math.min(2, (a - b) / 2), width: bw, height: Math.max(.6, a - b - 2), class: `bar ${series[j].cls}` });
    });
    const g = h('g', { class: 'col', onpointerdown: () => pick(i), onpointerenter: e => { if (e.pointerType === 'mouse') pick(i); } },
      h('rect', { x: L + band * i, y: 0, width: band, height, rx: 8, class: 'hit' }), bars,
      r.ref > 0 && h('line', { x1: cx - band * .42, x2: cx + band * .42, y1: sc.y(r.ref), y2: sc.y(r.ref), class: 'tickref' }),
      h('text', { x: cx, y: height - 5, 'text-anchor': 'middle' }, r.x));
    groups.push(g);
    return g;
  }));
  pick(start ?? rows.length - 1);
  groups.forEach(g => g.classList.remove('dim'));
  const keys = [...(series.length > 1 ? series.map(s => [s.cls, s.name]) : refName ? [[series[0].cls, series[0].name]] : []), ...(refName ? [['kref', refName]] : [])];
  return h('div', {}, read, svg, keys.length > 0 && legend(keys));
}

/* Đường theo tháng. series: [{name, cls, vals}], xs: nhãn trục, names: tên đầy đủ. */
export function lines({ xs, names, series, reserve, hide, label, sub, height = 200, start }) {
  const T = 12, B = 22, R = 10, n = xs.length;
  const sc = scaleY([...series.flatMap(s => s.vals.filter(v => v !== null)), reserve || 0], height, T, B);
  const x = i => n < 2 ? (L + W - R) / 2 : L + 8 + i * (W - R - L - 8) / (n - 1);
  const path = vals => vals.map((v, i) => v === null ? '' : `${i && vals[i - 1] !== null ? 'L' : 'M'}${x(i).toFixed(1)} ${sc.y(v).toFixed(1)}`).join('');
  const cross = h('line', { y1: T, y2: height - B, class: 'cross' }), dots = series.map(s => h('circle', { r: 5, class: `dot ${s.cls}` })), read = readout();
  const every = Math.ceil(n / 7);
  const svg = h('svg', { viewBox: `0 0 ${W} ${height}`, class: 'chart', role: 'img', 'aria-label': label, tabindex: 0 }, axis(sc, hide),
    series.length === 1 && h('path', { d: `${path(series[0].vals)}L${x(series[0].vals.findLastIndex(v => v !== null))} ${sc.y(0)}L${x(0)} ${sc.y(0)}Z`, class: `area ${series[0].cls}` }),
    reserve > 0 && h('line', { x1: L, x2: W, y1: sc.y(reserve), y2: sc.y(reserve), class: 'ref' }),
    series.map(s => h('path', { d: path(s.vals), class: `line ${s.cls}`, pathLength: 1 })), cross, dots,
    xs.map((t, i) => i % every === 0 && h('text', { x: x(i), y: height - 5, 'text-anchor': 'middle' }, t)));
  let cur = 0;
  const show = i => {
    cur = Math.max(0, Math.min(n - 1, i));
    cross.setAttribute('x1', x(cur)); cross.setAttribute('x2', x(cur));
    series.forEach((s, j) => { const v = s.vals[cur]; dots[j].style.display = v === null ? 'none' : ''; if (v !== null) { dots[j].setAttribute('cx', x(cur)); dots[j].setAttribute('cy', sc.y(v)); } });
    const v0 = series[0].vals[cur];
    fillRead(read, names[cur], v0 === null ? '' : show$(hide, v0), sub ? sub(cur) : series.slice(1).map(s => s.vals[cur] === null ? '' : `${s.name}: ${show$(hide, s.vals[cur])}`).filter(Boolean).join(' · '));
  };
  const at = e => { const r = svg.getBoundingClientRect(); show(Math.round(((e.clientX - r.left) / r.width * W - L - 8) / ((W - R - L - 8) / Math.max(1, n - 1)))); };
  svg.addEventListener('pointerdown', at); svg.addEventListener('pointermove', at);
  svg.addEventListener('keydown', e => { const s = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (s) { e.preventDefault(); show(cur + s); } });
  show(start ?? n - 1);
  const keys = [...(series.length > 1 ? series.map(s => [s.cls, s.name]) : []), ...(reserve > 0 ? [['dash', `Mức dự phòng ${hide ? '' : fmtShort(reserve)}`]] : [])];
  return h('div', {}, read, svg, keys.length > 0 && legend(keys));
}

/* Vòng cơ cấu kèm danh sách. parts: [{name, v, cls}] */
export function donut({ parts, title, hide, label }) {
  const list = parts.filter(p => p.v > 0), tot = list.reduce((a, p) => a + p.v, 0), R = 62, C = 2 * Math.PI * R, gap = list.length > 1 ? 2.5 : 0;
  const mid = h('b', {}), cap = h('small', {}), arcs = [], rows = [];
  let on = -1, acc = 0;
  const pct = v => { const x = v / tot * 100; return x > 0 && x < 1 ? '<1%' : `${Math.round(x)}%`; };
  const pick = i => {
    on = on === i ? -1 : i;
    arcs.forEach((a, j) => a.classList.toggle('dim', on >= 0 && j !== on)); rows.forEach((r, j) => r.setAttribute('aria-pressed', String(j === on)));
    mid.textContent = on < 0 ? show$(hide, tot) : pct(list[on].v); cap.textContent = on < 0 ? title : list[on].name;
  };
  const svg = h('svg', { viewBox: '0 0 170 170', role: 'img', 'aria-label': label }, h('circle', { cx: 85, cy: 85, r: R, class: 'track' }), list.map((p, i) => {
    const len = p.v / tot * C, a = h('circle', { cx: 85, cy: 85, r: R, class: `arc ${p.cls}`, 'stroke-dasharray': `${Math.max(1, len - gap)} ${C}`, 'stroke-dashoffset': -acc, transform: 'rotate(-90 85 85)', onclick: () => pick(i) });
    acc += len; arcs.push(a);
    return a;
  }));
  const box = h('div', { class: 'donut' }, h('div', { class: 'ringbox' }, svg, h('div', { class: 'mid' }, mid, cap)),
    h('div', { class: 'keys' }, list.map((p, i) => { const r = h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => pick(i) }, h('i', { class: p.cls }), h('span', {}, p.name), h('b', { class: 'num' }, show$(hide, p.v)), h('small', { class: 'num' }, pct(p.v))); rows.push(r); return r; })));
  pick(-1);
  return box;
}

/* Bản đồ nhiệt năm x tháng: càng đậm càng nhiều. */
export function heat({ years, get, hide, label }) {
  const max = Math.max(1, ...years.flatMap(y => get(y))), read = readout(), cells = [];
  const pick = (el, y, m, v) => { cells.forEach(c => c.classList.toggle('on', c === el)); fillRead(read, `Tháng ${m + 1}/${y}`, show$(hide, v), v ? '' : 'Chưa ghi khoản nào'); };
  const grid = h('div', { class: 'heat', role: 'group', 'aria-label': label }, h('span', {}), Array.from({ length: 12 }, (_, m) => h('span', {}, m + 1)),
    years.flatMap(y => [h('span', {}, String(y)), ...get(y).map((v, m) => {
      const lvl = v <= 0 ? 0 : Math.min(6, 1 + Math.floor(Math.sqrt(v / max) * 5.999)), c = h('button', { type: 'button', class: `l${lvl}`, 'aria-label': `Tháng ${m + 1}/${y}: ${show$(hide, v)}`, onclick: () => pick(c, y, m, v) });
      cells.push(c); c.data = [y, m, v];
      return c;
    })]));
  const best = cells.reduce((a, c) => c.data[2] > a.data[2] ? c : a, cells[0]);
  pick(best, ...best.data);
  return h('div', {}, read, grid, h('div', { class: 'heatkey' }, 'Ít', [1, 2, 3, 4, 5, 6].map(i => h('i', { class: `l${i}` })), 'Nhiều'));
}

/* Thác nước: từ số đầu kỳ, cộng trừ từng khoản, tới số cuối kỳ. steps: [{x, name, v, total}] */
export function waterfall({ steps, hide, label }) {
  let run = 0;
  const bars = steps.map(s => { const a = s.total ? 0 : run; run = s.total ? s.v : run + s.v; return { ...s, a, b: run }; });
  const H = 210, T = 10, B = 34, sc = scaleY(bars.flatMap(b => [b.a, b.b]), H, T, B), band = (W - L) / bars.length, bw = Math.min(24, band * .6), read = readout(), gs = [];
  const pick = i => { gs.forEach((g, j) => { g.classList.toggle('dim', i !== j); g.classList.toggle('on', i === j); }); fillRead(read, bars[i].name, (hide || bars[i].total || bars[i].v < 0 ? '' : '+') + show$(hide, bars[i].v)); };
  const svg = h('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': label }, axis(sc, hide), bars.map((b, i) => {
    const cx = L + band * (i + .5), y = Math.min(sc.y(b.a), sc.y(b.b)), ht = Math.max(1.5, Math.abs(sc.y(b.a) - sc.y(b.b)));
    const g = h('g', { class: 'col down', onpointerdown: () => pick(i) }, h('rect', { x: L + band * i, y: 0, width: band, height: H, rx: 8, class: 'hit' }),
      h('rect', { x: cx - bw / 2, y, width: bw, height: ht, rx: Math.min(4, ht / 2), class: `bar ${b.total ? 'fmute' : b.v < 0 ? 'fneg' : 's3'}` }),
      i < bars.length - 1 && h('line', { x1: cx + bw / 2, x2: cx + band - bw / 2, y1: sc.y(b.b), y2: sc.y(b.b), class: 'link-line' }),
      b.x.split('\n').map((t, j) => h('text', { x: cx, y: H - 19 + j * 13, 'text-anchor': 'middle' }, t)));
    gs.push(g);
    return g;
  }));
  pick(bars.length - 1); gs.forEach(g => g.classList.remove('dim'));
  return h('div', {}, read, svg, legend([['fmute', 'Số dư'], ['s3', 'Tiền vào'], ['fneg', 'Tiền ra']]));
}

/* Đồng hồ vòng cho một chỉ số. part: 0..1 */
export function ring({ part, value, label, cls = 's1', size = 92 }) {
  const R = 38, C = 2 * Math.PI * R, p = Math.max(0, Math.min(1, part || 0));
  return h('div', { class: 'ring' }, h('div', { class: 'ringbox', w: `${size}px` }, h('svg', { viewBox: '0 0 92 92', 'aria-hidden': 'true' }, h('circle', { cx: 46, cy: 46, r: R, class: 'track' }),
    p > 0 && h('circle', { cx: 46, cy: 46, r: R, class: `arc round-cap ${cls}`, 'stroke-dasharray': `${p * C} ${C}`, transform: 'rotate(-90 46 46)' })), h('div', { class: 'mid' }, h('b', {}, value))), label && h('small', {}, label));
}
export const spark = vals => {
  const lo = Math.min(...vals), hi = Math.max(...vals), pts = vals.map((v, i) => [i * 300 / Math.max(1, vals.length - 1), 44 - (v - lo) / Math.max(1, hi - lo) * 36]);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('');
  return h('svg', { viewBox: '-4 0 308 50', class: 'spark', 'aria-hidden': 'true' }, h('path', { d: `${d}L300 50L0 50Z`, class: 'sa' }), h('path', { d, class: 'sl', pathLength: 1 }), h('circle', { cx: pts.at(-1)[0], cy: pts.at(-1)[1], r: 4, class: 'sd' }));
};
export const status = (level, text) => h('span', { class: `pill ${level}` }, icon(level === 'good' ? 'ok' : 'warn'), text);
