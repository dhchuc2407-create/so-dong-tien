// Khúc xạ ở mép thanh kính, như nhìn qua cạnh một tấm kính dày.
// Chỉ nhân Chromium (Android, Chrome) hỗ trợ bộ lọc SVG trong backdrop-filter; Safari dùng lớp kính mờ trong CSS.
import { h } from './ui.js';

const chromium = 'AndroidBridge' in window || Boolean(navigator.userAgentData?.brands.some(b => b.brand === 'Chromium'));
export function lensFilter(el) {
  if (!chromium || matchMedia('(prefers-reduced-transparency: reduce)').matches) return;
  const draw = () => {
    const w = Math.round(el.offsetWidth), ht = Math.round(el.offsetHeight);
    if (!w || !ht) return;
    const c = document.createElement('canvas'), k = c.getContext('2d'), r = ht / 2, edge = 20;
    c.width = w; c.height = ht;
    const img = k.createImageData(w, ht);
    for (let y = 0; y < ht; y++) for (let x = 0; x < w; x++) {
      // Khoảng cách tới mép hình viên thuốc; càng sát mép càng bẻ cong nhiều.
      const px = x + .5, py = y + .5, cx = Math.max(r, Math.min(w - r, px)), dx = px - cx, dy = py - r, d = Math.hypot(dx, dy) || 1;
      const t = Math.max(0, 1 - Math.max(0, r - d) / edge), f = t * t, i = (y * w + x) * 4;
      img.data[i] = 128 - dx / d * f * 127; img.data[i + 1] = 128 - dy / d * f * 127; img.data[i + 2] = 128; img.data[i + 3] = 255;
    }
    k.putImageData(img, 0, 0);
    document.getElementById('lens-svg')?.remove();
    document.body.append(h('svg', { id: 'lens-svg', class: 'defs', width: 0, height: 0, 'aria-hidden': 'true' }, h('filter', { id: 'lens', filterUnits: 'userSpaceOnUse', x: 0, y: 0, width: w, height: ht, 'color-interpolation-filters': 'sRGB' },
      h('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: 5, result: 'b' }), h('feImage', { href: c.toDataURL(), x: 0, y: 0, width: w, height: ht, result: 'm' }),
      h('feDisplacementMap', { in: 'b', in2: 'm', scale: 46, xChannelSelector: 'R', yChannelSelector: 'G' }))));
    el.style.backdropFilter = 'url(#lens) saturate(1.6)';
  };
  new ResizeObserver(draw).observe(el);
}
