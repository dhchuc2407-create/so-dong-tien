import * as C from './core.js';
import * as V from './vault.js';
import { h, $, icon, tile, toast, sheet, closeSheets, confirmBox, moneyInput, field, seg } from './ui.js';
import { chartDefs, lines, ring, spark } from './charts.js';
import { analysis } from './analysis.js';
import { lensFilter } from './lens.js';

const app = $('#app');
let S = null, K = null;              // dữ liệu đang mở và khóa mã hóa, chỉ có trong bộ nhớ
let hiddenAt = 0, lastTouch = Date.now(), picking = false;
const today = () => C.isoDate(new Date());
const nowYm = () => C.ymOf(today());
const ui = { tab: 'home', ym: nowYm(), kind: 'all', q: '', planYear: C.yearOf(nowYm()), area: 'health', per: 'month', pct: 1 };

// ---------- Định dạng ----------
const DOT = '••••••';
const money = n => S.settings.hide ? DOT : C.fmt(n);
const short = n => S.settings.hide ? '•••' : C.fmtShort(n);
const num = (n, cls = '') => h('span', { class: `num ${cls}` }, money(n));
const ymName = ym => `Tháng ${C.monthOf(ym)}/${C.yearOf(ym)}`;
const ymShort = ym => `T${C.monthOf(ym)}/${C.yearOf(ym)}`;
const dayName = d => `${d.slice(8)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const acc = id => S.accounts.find(a => a.id === id);
const catOf = id => S.cats.find(c => c.id === id);
// Biểu tượng và màu đi theo nhóm, không đổi theo thứ hạng hay kỳ xem.
const G_ICON = { 'g-luong1': 'wallet', 'g-luong2': 'layers', 'g-bosung': 'add', 'g-antoan': 'shield', 'g-letet': 'gift', 'g-thukhac': 'star', 'g-canhan': 'user', 'g-phatsinh': 'cart', 'g-baohiem': 'umbrella', 'g-congtac': 'bag', 'g-tet': 'gift', [C.DEBT_GROUP]: 'back' };
const groupIcon = g => G_ICON[g?.id] ?? 'star';
const groupCls = g => `s${S.groups.filter(x => x.k === g?.k).findIndex(x => x.id === g?.id) % 6 + 1}`;
// Hạng mục có biểu tượng riêng theo tên, không khớp thì dùng biểu tượng của nhóm.
const C_ICON = [[/an uong|thuc pham|cho/, 'food'], [/di lai|xang|xe/, 'car'], [/dien thoai|cong nghe/, 'phone'], [/the thao|giai tri/, 'ball'], [/con cai/, 'kid'], [/hoc phi|hoc tap/, 'study'], [/gia dinh|bo me/, 'family'], [/suc khoe|thuoc/, 'heart'], [/nha o|dien - nuoc/, 'home'], [/quan ao/, 'shirt'], [/hieu hi|cuoi|qua tang/, 'gift'], [/giao luu/, 'cup'], [/nghiem thu|cong trinh|sx khac|lam them/, 'tools'], [/phu cap/, 'heart'], [/hoan thue/, 'receipt'], [/lai tien/, 'percent']];
const catIcon = c => C_ICON.find(([re]) => re.test(fold(c.name)))?.[1] ?? groupIcon(S.groups.find(g => g.id === c.g));
const catTile = c => c ? tile(catIcon(c), groupCls(S.groups.find(g => g.id === c.g))) : tile('star', 'mute');
const groupTile = g => g ? tile(groupIcon(g), groupCls(g)) : tile('star', 'mute');
const ACC_ICON = { cash: 'wallet', bank: 'bank', saving: 'shield', invest: 'chart', lend: 'user' };
const accIcon = a => ACC_ICON[a.type];
const accTile = a => tile(accIcon(a), `s${Object.keys(C.ACCOUNT_TYPES).indexOf(a.type) + 1}`);
const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();

// ---------- Lưu ----------
let queue = Promise.resolve();
function commit(change, msg, undo = false) {
  return (queue = queue.then(async () => {
    if (!S) return false;
    const before = S, next = structuredClone(S);
    change(next);
    next.rev = before.rev + 1;
    try { await V.saveBox(await V.seal(K, next), before.rev); }
    catch (e) {
      if (e.message === 'CLASH') { lock(); toast('Có thay đổi từ cửa sổ khác. Mở khóa lại để lấy bản mới.'); }
      else toast('Chưa lưu được. Kiểm tra bộ nhớ trống của máy rồi thử lại.');
      return false;
    }
    if (S !== before) return false;  // app đã khóa trong lúc lưu
    S = next;
    render();
    if (msg) toast(msg, undo && { label: 'Hoàn tác', run: () => commit(s => { for (const k of Object.keys(before)) if (k !== 'rev') s[k] = structuredClone(before[k]); }, 'Đã hoàn tác') });
    return true;
  }));
}

// ---------- Khóa ----------
function lock() { S = K = null; ui.q = ''; closeSheets(); gate(); }
const FREE_TRIES = 5;
const waitFor = n => n < FREE_TRIES ? 0 : Math.min(15 * 60e3, 30e3 * 2 ** (n - FREE_TRIES));
const pwInput = (name, ac) => h('input', { type: 'password', name, autocomplete: ac, autocapitalize: 'off', spellcheck: 'false', required: true });
const withEye = input => {
  const btn = h('button', { type: 'button', 'aria-label': 'Hiện mật khẩu', 'aria-pressed': 'false', onclick: e => { e.preventDefault(); const on = input.type === 'password'; input.type = on ? 'text' : 'password'; btn.setAttribute('aria-pressed', String(on)); } }, icon('eye'));
  return h('span', { class: 'pw' }, input, btn);
};
const userHint = () => h('input', { class: 'vh', type: 'text', name: 'username', autocomplete: 'username', value: 'toi', tabindex: -1, 'aria-hidden': 'true', readonly: true });
const isIos = /iPhone|iPad/.test(navigator.userAgent);
const standalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const MIN_PW = 8;

// Trước khi mở khóa, màn hình không được để lộ đây là app gì: không tên, không biểu tượng, không nhắc tới tiền hay sổ.
async function gate() {
  document.querySelectorAll('nav.tabs').forEach(n => n.remove());
  let box;
  try { box = await V.loadBox(); }
  catch { app.replaceChildren(h('div', { class: 'gate' }, h('h1', {}, 'Không mở được bộ nhớ'), h('p', { class: 'note' }, 'Trình duyệt đang chặn lưu dữ liệu. Hãy tắt chế độ duyệt riêng tư rồi mở lại.'))); return; }
  box ? unlockScreen(box) : setupScreen();
}

function unlockScreen(box) {
  const pw = pwInput('password', 'current-password');
  pw.setAttribute('aria-label', 'Mật khẩu');
  const err = h('p', { class: 'err', role: 'alert' }), btn = h('button', { class: 'btn main' }, 'Mở');
  const submit = async e => {
    e.preventDefault();
    const f = (await V.getMeta('fail')) || { n: 0, at: 0 }, left = f.at + waitFor(f.n) - Date.now();
    if (left > 0) { err.textContent = `Nhập sai nhiều lần. Thử lại sau ${Math.ceil(left / 1000)} giây.`; return; }
    btn.disabled = true; btn.textContent = 'Đang mở…'; err.textContent = '';
    try {
      const r = await V.unseal(await V.loadBox() || box, pw.value);
      await V.setMeta('fail', { n: 0, at: 0 });
      open(r.k, r.state);
    } catch (x) {
      await V.setMeta('fail', { n: f.n + 1, at: Date.now() });
      err.textContent = x.message; pw.value = ''; pw.focus();
      btn.disabled = false; btn.textContent = 'Mở';
    }
  };
  app.replaceChildren(h('main', { class: 'gate' }, themeButton(gate), h('span', { class: 'lockmark' }, icon('lock')), h('h1', {}, 'Nhập mật khẩu'),
    h('form', { onsubmit: submit }, userHint(), h('div', { class: 'field' }, withEye(pw)), err, btn),
    h('p', {}, h('button', { class: 'link', onclick: forgot }, 'Quên mật khẩu?'))));
}
function forgot() {
  sheet('Quên mật khẩu', ({ close }) => [
    h('p', { class: 'note' }, 'Dữ liệu được mã hóa bằng mật khẩu của bạn nên không ai lấy lại giúp được. Nếu còn bản sao lưu và nhớ mật khẩu của bản đó, hãy xóa dữ liệu trên máy này, tạo mật khẩu mới rồi khôi phục.'),
    h('button', { class: 'btn danger', onclick: () => { close(); eraseBox(); } }, 'Xóa dữ liệu trên máy này'),
  ]);
}
function eraseBox() {
  sheet('Xóa toàn bộ dữ liệu', ({ close }) => {
    const i = h('input', { type: 'text', autocapitalize: 'characters', autocomplete: 'off' }), err = h('p', { class: 'err', role: 'alert' });
    return [h('p', { class: 'note' }, 'Mọi dữ liệu trong app trên máy này sẽ mất hẳn. Bản sao lưu đã lưu ra ngoài không bị ảnh hưởng.'),
      field('Gõ XOA để xác nhận', i), err,
      h('button', { class: 'btn danger', onclick: async () => {
        if (fold(i.value.trim()) !== 'xoa') { err.textContent = 'Chưa đúng chữ XOA.'; return; }
        await queue; await V.wipe(); close(); lock();
      } }, 'Xóa hẳn')];
  });
}

function setupScreen() {
  const a = pwInput('new-password', 'new-password'), b = pwInput('confirm-password', 'new-password');
  const err = h('p', { class: 'err', role: 'alert' }), btn = h('button', { class: 'btn main' }, 'Tiếp tục');
  const submit = async e => {
    e.preventDefault();
    if (a.value.length < MIN_PW) { err.textContent = `Mật khẩu cần ít nhất ${MIN_PW} ký tự.`; return; }
    if (a.value !== b.value) { err.textContent = 'Hai lần nhập chưa giống nhau.'; return; }
    btn.disabled = true; btn.textContent = 'Đang tạo…';
    try {
      const k = await V.newKey(a.value), st = C.emptyState(today());
      await V.saveBox(await V.seal(k, st), null);
      navigator.storage?.persist?.().catch(() => {});
      open(k, st); welcome();
    } catch { err.textContent = 'Không lưu được trên máy này. Hãy tắt chế độ duyệt riêng tư rồi thử lại.'; btn.disabled = false; btn.textContent = 'Tiếp tục'; }
  };
  app.replaceChildren(h('main', { class: 'gate' }, themeButton(gate), h('span', { class: 'lockmark' }, icon('lock')), h('h1', {}, 'Tạo mật khẩu'),
    isIos && !standalone() ? [
      h('p', { class: 'note' }, 'Cài app ra Màn hình chính trước khi tạo mật khẩu, vì dữ liệu trong Safari không tự chuyển sang app đã cài.'),
      h('ul', {}, h('li', {}, 'Bấm nút Chia sẻ của Safari.'), h('li', {}, 'Chọn "Thêm vào MH chính".'), h('li', {}, 'Mở biểu tượng vừa hiện ra.')),
    ] : [
      h('p', { class: 'note' }, 'Dữ liệu được mã hóa và chỉ nằm trên máy này.'),
      h('form', { onsubmit: submit }, userHint(), field('Mật khẩu mới', withEye(a), `Ít nhất ${MIN_PW} ký tự. Quên mật khẩu là không mở lại được.`), field('Nhập lại mật khẩu', withEye(b)), err, btn),
    ]));
}
function open(k, state) {
  K = k; S = state; lastTouch = Date.now();
  Object.assign(ui, { tab: 'home', ym: nowYm(), planYear: C.yearOf(nowYm()), kind: 'all', q: '', incYear: undefined, expYear: undefined, flowYm: undefined });
  render();
}
function welcome() {
  sheet('Bắt đầu', ({ close }) => [
    h('p', { class: 'note' }, 'Nếu đã có file dữ liệu, hãy nhập vào ngay. Nếu chưa, bạn có thể ghi từ đầu.'),
    h('button', { class: 'btn main', onclick: () => { close(); importSheet(); } }, 'Nhập file dữ liệu'),
    h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: close }, 'Ghi từ đầu')),
  ]);
}

function checkLock() {
  if (!S || !hiddenAt) return;
  const limit = picking ? Math.max(10, S.settings.autoLock) : S.settings.autoLock;
  if (Date.now() - hiddenAt >= limit * 60e3) lock();
  hiddenAt = 0;
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); $('#cover').hidden = !S; }
  else { checkLock(); $('#cover').hidden = true; if (S) render(); }
});
addEventListener('pagehide', () => { if (S) $('#cover').hidden = false; });
addEventListener('pageshow', () => { $('#cover').hidden = true; });
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => { lastTouch = Date.now(); }, { passive: true });
setInterval(() => { if (S && !document.hidden && Date.now() - lastTouch > Math.max(1, S.settings.autoLock) * 60e3 + 60e3) lock(); }, 15e3);

// ---------- Khung ----------
const TABS = [['home', 'Tổng quan', 'home'], ['book', 'Sổ', 'book'], null, ['plan', 'Kế hoạch', 'plan'], ['report', 'Phân tích', 'chart']];
let drawn = '', drawnScene = '';
function render() {
  if (!S) return;
  const y = scrollY, view = { home, book, plan, report, more }[ui.tab];
  const typing = document.activeElement?.id === 'q';
  const scene = [ui.tab, ui.area, ui.incYear, ui.expYear, ui.per, ui.flowYm, ui.pct].join();  // biểu đồ chỉ chạy hiệu ứng khi đổi nội dung xem
  const kept = $('.areas')?.scrollLeft ?? 0;
  app.replaceChildren(h('main', { class: `wrap ${drawn === ui.tab ? '' : 'enter'} ${drawn && drawnScene === scene ? '' : 'grow'}` }, view()));
  const strip = $('.areas'), on = strip?.querySelector('[aria-pressed=true]');
  if (strip) {
    strip.scrollLeft = kept;
    const over = on.offsetLeft + on.offsetWidth + 60 - strip.clientWidth, under = on.offsetLeft - 60;
    if (strip.scrollLeft < over) strip.scrollLeft = over; else if (strip.scrollLeft > under) strip.scrollLeft = Math.max(0, under);
  }
  drawTabs();
  if (typing) { const q = $('#q'); q?.focus(); q?.setSelectionRange(q.value.length, q.value.length); }
  scrollTo(0, drawn === ui.tab ? y : 0);
  if (!drawn && ui.tab === 'home') countUp($('.slab .big'));
  drawn = ui.tab; drawnScene = scene;
}
// Số dư chạy lên khi mở trang. Kết thúc luôn trả lại đúng chuỗi ban đầu.
function countUp(el) {
  const text = el.textContent, end = C.parseMoney(text), t0 = performance.now(), ms = 700;
  if (S.settings.hide || end < 1000 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const step = now => {
    const p = Math.min(1, (now - t0) / ms);
    el.textContent = p < 1 ? C.fmt(Math.round(end * (1 - (1 - p) ** 3))) : text;
    if (p < 1 && el.isConnected) requestAnimationFrame(step);
  };
  step(t0);
}
// Thanh dưới được giữ nguyên giữa các lần vẽ để giọt kính trượt từ mục này sang mục kia.
function drawTabs() {
  let nav = $('nav.tabs');
  if (!nav) {
    nav = h('nav', { class: 'tabs', 'aria-label': 'Mục chính' }, h('div', {}, h('i', { class: 'lens' }), TABS.map(t => t
      ? h('button', { 'data-tab': t[0], onclick: () => go(t[0]) }, icon(t[2]), t[1])
      : h('button', { class: 'add', 'aria-label': 'Ghi thu chi', onclick: () => txSheet() }, h('span', {}, icon('plus'))))));
    document.body.append(nav);
    lensFilter(nav);
  }
  nav.querySelectorAll('[data-tab]').forEach(b => b.dataset.tab === ui.tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  const i = TABS.findIndex(t => t?.[0] === ui.tab), lens = nav.querySelector('.lens');
  lens.style.opacity = i < 0 ? 0 : 1;
  if (i >= 0) lens.style.transform = `translateX(${i * 100}%)`;
}
const go = (tab, more) => { Object.assign(ui, more, { tab }); drawn = ''; render(); };
const set = o => { Object.assign(ui, o); render(); };
const appTheme = window.appTheme;
const themeButton = redraw => {
  const dark = document.documentElement.dataset.theme === 'dark';
  return h('button', { class: 'round', 'aria-label': dark ? 'Chuyển sang nền sáng' : 'Chuyển sang nền tối', onclick: () => { appTheme.set(dark ? 'light' : 'dark'); redraw(); } }, icon(dark ? 'sun' : 'moon'));
};
const top = (title, over) => h('header', { class: 'top' }, h('div', {}, over && h('small', {}, over), h('h1', {}, title)),
  ui.tab === 'home' && themeButton(render),
  h('button', { class: 'round', 'aria-label': S.settings.hide ? 'Hiện số tiền' : 'Che số tiền', 'aria-pressed': String(S.settings.hide), onclick: () => commit(s => { s.settings.hide = !s.settings.hide; }) }, icon('eye')),
  h('button', { class: 'round', 'aria-label': 'Tài khoản và cài đặt', onclick: () => go('more') }, icon('gear')));
const switcher = (label, prev, next) => h('div', { class: 'switch' }, h('button', { class: 'round', 'aria-label': 'Kỳ trước', onclick: prev }, icon('left')), h('b', {}, label), h('button', { class: 'round', 'aria-label': 'Kỳ sau', onclick: next }, icon('right')));
const row = (title, sub, right, onclick, cls = '', lead = null) => h(onclick ? 'button' : 'div', { class: `row ${cls}`, onclick }, lead, h('div', {}, h('div', { class: 't' }, title), sub && h('small', {}, sub)), h('div', { class: 'r' }, right), onclick && icon('right'));
const meter = (part, whole, cls = '') => h('div', { class: `meter ${cls}` }, h('i', { w: `${Math.min(100, whole > 0 ? part / whole * 100 : part > 0 ? 100 : 0)}%` }));

// ---------- Tổng quan ----------
function horizon() {
  const years = Object.keys(S.plans).filter(y => Object.values(S.plans[y]).some(a => a.some(Boolean))).map(Number);
  if (!years.length) return null;
  const end = C.makeYm(Math.max(...years), 12), max = C.addMonths(nowYm(), 12);
  return end < nowYm() ? null : end < max ? end : max;
}
function home() {
  const t = C.totals(S, today()), m = C.monthView(S, nowYm(), today()), end = horizon();
  const pr = end ? C.project(S, today(), end, ui.pct) : [], res = S.settings.reserve;
  const low = pr.find(p => p.bal < 0) || pr.find(p => p.bal < res);
  const up = C.upcoming(S, today()), left = m.expPlan - m.expAct;
  const recent = [...S.tx].sort((a, b) => b.d.localeCompare(a.d)).slice(0, 5);
  const stale = S.tx.length > 0 && (!S.lastBackup || Date.now() - Date.parse(S.lastBackup) > 14 * 864e5);
  const DAY = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'][new Date().getDay()];
  const big = (name, a, p, cls, over) => h('div', { class: 'half' }, ring({ part: p > 0 ? a / p : a > 0 ? 1 : 0, value: p > 0 ? `${Math.round(a / p * 100)}%` : '', cls: over ? 'over' : cls, size: 84 }), h('small', {}, name), h('b', { class: 'num' }, short(a)), p > 0 && h('small', { class: 'num' }, `Kế hoạch ${short(p)}`));
  const act = (ic, name, cls, run) => h('button', { onclick: run }, tile(ic, cls), name);
  const debt0 = S.debts.filter(d => C.debtLeft(S, d) > 0).sort((a, b) => (a.due || '9').localeCompare(b.due || '9'))[0];
  return [
    top('Tổng quan', `${DAY}, ${dayName(today())}`),
    h('section', { class: 'card slab' }, h('p', {}, 'Tiền dùng được'), h('div', { class: 'big' }, money(t.liquid)),
      pr.length > 1 && !S.settings.hide && [spark([t.liquid, ...pr.map(p => p.bal)]), h('small', { class: 'cap' }, `Dự kiến ${short(pr.at(-1).bal)} vào cuối ${ymName(pr.at(-1).ym).toLowerCase()}`)],
      h('div', { class: 'trio' }, [['Đầu tư', t.invest], ['Nợ phải trả', t.owe], ['Tài sản ròng', t.net]].map(([l, v]) => h('div', {}, h('small', {}, l), h('b', {}, short(v)))))),
    h('div', { class: 'quick' }, act('up', 'Ghi chi', 's2', () => txSheet({ k: 'chi' })), act('down', 'Ghi thu', 's1', () => txSheet({ k: 'thu' })), act('swap', 'Chuyển', 's3', () => txSheet({ k: 'ck' })),
      act('back', 'Trả nợ', 's6', () => debt0 ? debtSheet(debt0) : debtSheet())),
    low && h('button', { class: `alert ${low.bal < 0 ? 'bad' : ''}`, onclick: () => go('report', { area: 'flow' }) }, icon('warn'), h('div', {}, low.bal < 0
      ? `Cuối ${ymName(low.ym).toLowerCase()} dự kiến thiếu ${money(-low.bal)}. Cần giảm chi hoặc dời khoản trả.`
      : `Cuối ${ymName(low.ym).toLowerCase()} số dư dự kiến còn ${money(low.bal)}, dưới mức dự phòng ${money(res)}.`)),
    stale && h('button', { class: 'alert', onclick: backupSheet }, icon('cloud'), h('div', {}, S.lastBackup ? 'Đã hơn 14 ngày chưa sao lưu. ' : 'Sổ chưa có bản sao lưu. ', h('b', {}, 'Sao lưu ngay'))),
    h('section', { class: 'card' }, h('div', { class: 'head' }, h('h2', {}, ymName(nowYm())), h('button', { class: 'link', onclick: () => monthSheet(nowYm()) }, 'Chi tiết')),
      h('div', { class: 'halves' }, big('Đã thu', m.incAct, m.incPlan, 's1'), big('Đã chi', m.expAct, m.expPlan, 's2', m.expPlan > 0 && m.expAct > m.expPlan)),
      m.expPlan > 0 && h('p', { class: 'note strip' }, left >= 0 ? `Còn được chi ${money(left)} theo kế hoạch tháng này.` : `Đã vượt kế hoạch chi ${money(-left)}.`)),
    h('section', { class: 'card' }, h('div', { class: 'head' }, h('h2', {}, 'Số dư dự kiến'), h('button', { class: 'link', onclick: () => go('report', { area: 'flow' }) }, 'Phân tích')),
      pr.length ? [
        seg([[1, 'Thu đủ kế hoạch'], [0.85, 'Thu được 85%']], ui.pct, v => set({ pct: v }), 'Tình huống thu'),
        lines({ xs: pr.map(p => `T${C.monthOf(p.ym)}`), names: pr.map(p => ymName(p.ym)), series: [{ name: 'Số dư', cls: 's1', vals: pr.map(p => p.bal) }], reserve: res, hide: S.settings.hide, label: 'Số dư dự kiến cuối từng tháng',
          sub: i => `Còn thu ${short(pr[i].inc)} · Còn chi ${short(pr[i].exp)}` }),
      ] : h('p', { class: 'note' }, 'Lập kế hoạch thu chi để xem số dư các tháng tới. ', h('button', { class: 'link', onclick: () => go('plan') }, 'Lập kế hoạch'))),
    h('section', { class: 'card' }, h('h2', {}, 'Sắp phải chi'), up.length ? h('div', { class: 'list' }, up.map(u => { const g = S.groups.find(x => x.id === (u.kind === 'debt' ? C.DEBT_GROUP : u.id)); return row(u.name,
      u.kind === 'debt' ? `${u.late ? 'Quá hạn từ' : 'Hạn'} ${dayName(u.date)}` : ymName(u.date), num(u.amt, u.late ? 'neg' : ''),
      () => txSheet({ k: 'chi', amt: u.amt, c: S.cats.find(c => c.g === g.id)?.id, debt: u.kind === 'debt' ? u.id : undefined }), '', groupTile(g)); })) : h('p', { class: 'note' }, 'Không có khoản lớn nào trong 4 tháng tới.')),
    h('section', { class: 'card' }, h('div', { class: 'head' }, h('h2', {}, 'Mới ghi'), h('button', { class: 'link', onclick: () => go('book', { ym: nowYm(), kind: 'all', q: '' }) }, 'Xem sổ')),
      recent.length ? h('div', { class: 'list' }, recent.map(x => txRow(x, true))) : h('p', { class: 'note' }, 'Chưa có giao dịch. Bấm nút + để ghi khoản đầu tiên.')),
  ];
}

// ---------- Sổ ----------
const KIND = { chi: 'Chi', thu: 'Thu', ck: 'Chuyển khoản', dc: 'Điều chỉnh' };
function txRow(t, withDay) {
  const name = t.k === 'ck' ? `${acc(t.a)?.name ?? '?'} → ${acc(t.b)?.name ?? '?'}` : t.k === 'dc' ? 'Điều chỉnh số dư' : catOf(t.c)?.name ?? 'Chưa phân loại';
  const sub = [withDay && dayName(t.d), t.k !== 'ck' && (acc(t.a)?.name ?? (withDay ? null : 'Chưa gắn tài khoản')), t.n].filter(Boolean).join(' · ');
  const sign = t.k === 'thu' ? '+' : t.k === 'chi' ? '−' : '';
  return row(name, sub, h('span', { class: `num ${t.k === 'thu' ? 'pos' : ''}` }, S.settings.hide ? DOT : sign + C.fmt(t.amt)), () => txSheet(t), '', t.k === 'ck' ? tile('swap', 's3') : t.k === 'dc' ? tile('swap', 'mute') : catTile(catOf(t.c)));
}
// Chênh lệch thu chi trong ngày, đã tính cả các khoản chuyển và điều chỉnh là 0.
function dayNet(ts) {
  const v = C.sum(ts.map(t => t.k === 'thu' ? t.amt : t.k === 'chi' ? -t.amt : 0));
  return v ? h('span', { class: 'num' }, S.settings.hide ? DOT : `${v > 0 ? '+' : '−'}${C.fmt(Math.abs(v))}`) : null;
}
function book() {
  const q = fold(ui.q.trim()), digits = ui.q.replace(/\D/g, '');
  let list = S.tx.filter(t => (ui.kind === 'all' || t.k === ui.kind) && (q
    ? fold([catOf(t.c)?.name, t.n, acc(t.a)?.name, acc(t.b)?.name].filter(Boolean).join(' ')).includes(q) || (digits.length > 2 && String(t.amt).includes(digits))
    : C.ymOf(t.d) === ui.ym)).sort((a, b) => b.d.localeCompare(a.d));
  const found = list.length, tot = k => C.sum(list.filter(t => t.k === k).map(t => t.amt)), inc = tot('thu'), exp = tot('chi');
  list = list.slice(0, 200);
  const days = [...new Set(list.map(t => t.d))];
  const input = h('input', { id: 'q', type: 'search', placeholder: 'Tìm trong toàn bộ sổ', 'aria-label': 'Tìm giao dịch', value: ui.q, oninput: e => { if (!e.isComposing) set({ q: e.target.value }); }, oncompositionend: e => set({ q: e.target.value }) });
  return [
    top('Sổ giao dịch'), h('div', { class: 'search' }, icon('search'), input),
    !q && switcher(ymName(ui.ym), () => set({ ym: C.addMonths(ui.ym, -1) }), () => set({ ym: C.addMonths(ui.ym, 1) })),
    seg([['all', 'Tất cả'], ['thu', 'Thu'], ['chi', 'Chi'], ['ck', 'Chuyển']], ui.kind, v => set({ kind: v }), 'Loại giao dịch'),
    h('section', { class: 'card' }, h('div', { class: 'trio' }, [['Thu', inc], ['Chi', exp], ['Chênh lệch', inc - exp]].map(([l, v]) => h('div', {}, h('small', {}, l), h('b', {}, short(v)))))),
    days.map(d => [h('div', { class: 'day' }, h('span', {}, dayName(d)), dayNet(list.filter(t => t.d === d))), h('section', { class: 'card' }, h('div', { class: 'list' }, list.filter(t => t.d === d).map(t => txRow(t))))]),
    !found && h('p', { class: 'empty' }, q ? 'Không tìm thấy giao dịch nào.' : 'Tháng này chưa ghi giao dịch.'),
    found > 200 && h('p', { class: 'empty' }, `Đang hiện 200 trên ${found} giao dịch. Gõ thêm để lọc.`),
  ];
}

function txSheet(t0 = {}) {
  const edit = Boolean(t0.id);
  const recentAcc = [...S.tx].reverse().find(t => t.a && acc(t.a) && t.k !== 'dc')?.a;
  const t = { k: 'chi', d: today(), n: '', amt: 0, a: edit ? '' : recentAcc || S.accounts[0]?.id || '', ...t0 };
  const used = {};
  for (const x of S.tx.slice(-400)) used[x.c] = (used[x.c] || 0) + 1;
  sheet(edit ? 'Sửa giao dịch' : 'Ghi thu chi', ({ close, redraw }) => {
    const amt = moneyInput(t.amt, { class: 'amount', 'aria-label': 'Số tiền', 'data-signed': t.k === 'dc' ? '1' : null });
    const date = h('input', { type: 'date', value: t.d, max: '2099-12-31' }), note = h('input', { type: 'text', value: t.n, maxlength: 200, placeholder: 'Không bắt buộc' });
    const err = h('p', { class: 'err', role: 'alert' });
    const keep = () => Object.assign(t, { amt: amt.money(), d: date.value, n: note.value });
    const pick = o => { keep(); Object.assign(t, o); redraw(); };
    const accSel = (key, empty) => h('select', { value: t[key] || '', onchange: e => { t[key] = e.target.value; } }, empty && h('option', { value: '' }, empty), S.accounts.map(a => h('option', { value: a.id }, a.name)));
    const debts = S.debts.filter(d => d.id === t.debt || C.debtLeft(S, d) > 0);
    const isDebt = t.k === 'chi' && C.groupOfCat(S, t.c) === C.DEBT_GROUP;
    const save = async () => {
      keep();
      const x = { id: t.id || C.uid(), d: t.d, k: t.k, amt: t.amt, n: t.n.trim() };
      if (!x.amt || (x.amt < 0 && t.k !== 'dc')) { err.textContent = 'Nhập số tiền.'; amt.focus(); return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(x.d)) { err.textContent = 'Chọn ngày.'; return; }
      if (t.k === 'thu' || t.k === 'chi') { if (catOf(t.c)?.k !== t.k) { err.textContent = 'Chọn hạng mục.'; return; } x.c = t.c; }
      if (t.a) x.a = t.a;
      if (t.k === 'ck') { if (!t.a || !t.b || t.a === t.b) { err.textContent = 'Chọn hai tài khoản khác nhau.'; return; } x.b = t.b; }
      if (isDebt && t.debt) x.debt = t.debt;
      const ok = await commit(s => { const i = s.tx.findIndex(y => y.id === x.id); i < 0 ? s.tx.push(x) : (s.tx[i] = x); }, edit ? 'Đã sửa' : 'Đã ghi', edit);
      if (ok) close(); else err.textContent = 'Chưa lưu được.';
    };
    const cats = S.cats.filter(c => c.k === t.k).sort((a, b) => (used[b.id] || 0) - (used[a.id] || 0));
    return [
      t.k !== 'dc' && seg([['chi', 'Chi'], ['thu', 'Thu'], ['ck', 'Chuyển']], t.k, k => pick({ k }), 'Loại'),
      field(t.k === 'dc' ? 'Số điều chỉnh (âm là giảm)' : 'Số tiền (đồng)', amt),
      t.k !== 'dc' && h('div', { class: 'chips' }, ['000', '000.000'].map(z => h('button', { class: 'chip', type: 'button', onclick: () => { const v = amt.money() * (z === '000' ? 1e3 : 1e6); if (v <= 1e13) amt.value = v ? C.fmt(v) : ''; } }, `Thêm ${z}`))),
      (t.k === 'thu' || t.k === 'chi') && [h('p', { class: 'note' }, 'Hạng mục'), h('div', { class: 'cats', role: 'group', 'aria-label': 'Hạng mục' }, cats.map(c => h('button', { type: 'button', 'aria-pressed': String(t.c === c.id), onclick: () => pick({ c: c.id }) }, catTile(c), h('span', {}, c.name))))],
      isDebt && debts.length > 0 && field('Trả cho khoản nợ', h('select', { value: t.debt || '', onchange: e => { t.debt = e.target.value; } }, h('option', { value: '' }, 'Không gắn khoản nào'), debts.map(d => h('option', { value: d.id }, d.who)))),
      h('div', { class: 'two' }, field(t.k === 'thu' ? 'Nhận vào' : 'Từ tài khoản', accSel('a', t.k === 'ck' ? 'Chọn' : 'Chưa gắn')), t.k === 'ck' ? field('Sang tài khoản', accSel('b', 'Chọn')) : field('Ngày', date)),
      t.k === 'ck' && field('Ngày', date),
      field('Nội dung', note), err,
      h('button', { class: 'btn main', onclick: save }, 'Lưu'),
      edit && h('div', { class: 'btns' }, h('button', { class: 'btn danger', onclick: () => { close(); commit(s => { s.tx = s.tx.filter(y => y.id !== t.id); }, 'Đã xóa', true); } }, 'Xóa giao dịch')),
    ];
  });
}

// ---------- Kế hoạch ----------
function plan() {
  const y = ui.planYear, ty = C.yearOf(nowYm()), has = Boolean(S.plans[y]), months = C.monthRange(C.makeYm(y, 1), C.makeYm(y, 12));
  const pr = y >= ty && y <= ty + 5 ? Object.fromEntries(C.project(S, today(), C.makeYm(y, 12), ui.pct).map(p => [p.ym, p.bal])) : {};
  const rows = months.map(ym => {
    const m = C.monthView(S, ym, today()), past = ym < nowYm();
    const mix = k => C.sum(m.rows.filter(r => r.g.k === k).map(r => past ? r.act : Math.max(r.plan, r.act)));
    const bal = past ? (S.accounts.some(a => a.openDate <= ym + '-31') ? C.totals(S, ym + '-31').liquid : null) : pr[ym];
    return { ym, past, inc: mix('thu'), exp: mix('chi'), bal };
  });
  const T = k => C.sum(rows.map(r => r[k]));
  return [
    top('Kế hoạch'), switcher(`Năm ${y}`, () => set({ planYear: y - 1 }), () => set({ planYear: y + 1 })),
    !has && h('section', { class: 'card' }, h('p', { class: 'note' }, `Chưa có kế hoạch cho năm ${y}.`),
      h('button', { class: 'btn main', onclick: () => commit(s => { s.plans[y] = structuredClone(s.plans[y - 1] || {}); }, 'Đã tạo kế hoạch') }, S.plans[y - 1] ? `Chép từ kế hoạch ${y - 1}` : 'Tạo kế hoạch')),
    h('section', { class: 'card' }, h('h2', {}, 'Dòng tiền 12 tháng'),
      seg([[1, 'Thu đủ kế hoạch'], [0.85, 'Thu được 85%']], ui.pct, v => set({ pct: v }), 'Tình huống thu cho cột Cuối tháng'),
      h('table', {}, h('thead', {}, h('tr', {}, ['Tháng', 'Thu', 'Chi', 'Cuối tháng'].map(x => h('th', {}, x)))),
        h('tbody', {}, rows.map(r => h('tr', { class: r.ym === nowYm() ? 'now' : '', tabindex: 0, role: 'button', 'aria-label': ymName(r.ym), onclick: () => monthSheet(r.ym), onkeydown: e => { if (e.key === 'Enter') monthSheet(r.ym); } },
          h('td', {}, `Tháng ${C.monthOf(r.ym)}`), h('td', {}, short(r.inc)), h('td', {}, short(r.exp)), h('td', { class: r.bal < 0 ? 'neg' : '' }, r.bal === null || r.bal === undefined ? '' : short(r.bal)))),
          h('tr', { class: 'total' }, h('td', {}, 'Cả năm'), h('td', {}, short(T('inc'))), h('td', {}, short(T('exp'))), h('td', {}, '')))),
      h('p', { class: 'note' }, 'Bấm vào một tháng để xem và sửa. Tháng đã qua lấy số thực tế. Cột Thu và Chi là số kế hoạch đủ; tình huống 85% chỉ áp dụng cho cột Cuối tháng.')),
    h('section', { class: 'card' }, h('h2', {}, `Kế hoạch ${y} theo khoản`), h('div', { class: 'list' }, S.groups.map(g => {
      const v = C.sum(months.map(ym => C.planByGroup(S, ym, today())[g.id] || 0));
      return row(g.name, g.k === 'thu' ? 'Thu' : 'Chi', num(v), g.id === C.DEBT_GROUP ? debtsSheet : () => groupPlanSheet(g, y), '', groupTile(g));
    }))),
  ];
}
const setPlan = (s, g, y, m, v) => { ((s.plans[y] ||= {})[g] ||= Array(12).fill(0))[m] = v; };
function monthSheet(ym) {
  sheet(ymName(ym), ({ close }) => {
    const m = C.monthView(S, ym, today());
    const block = (k, title, a, p) => h('section', { class: 'card' }, h('div', { class: 'head' }, h('h3', {}, title), h('span', { class: 'num' }, `${money(a)} / ${money(p)}`)),
      h('div', { class: 'list' }, m.rows.filter(r => r.g.k === k).map(r => row(r.g.name, `Kế hoạch ${money(r.plan)}`, num(r.act, k === 'chi' && r.plan > 0 && r.act > r.plan ? 'neg' : ''),
        () => { close(); r.g.id === C.DEBT_GROUP ? debtsSheet() : planCell(r.g, ym); }, '', groupTile(r.g)))));
    return [h('p', { class: 'note' }, 'Số bên phải là thực tế. Bấm vào một khoản để sửa kế hoạch.'), block('thu', 'Thu', m.incAct, m.incPlan), block('chi', 'Chi', m.expAct, m.expPlan),
      h('button', { class: 'btn', onclick: () => { close(); go('book', { ym, kind: 'all', q: '' }); } }, 'Xem giao dịch tháng này')];
  });
}
function planCell(g, ym) {
  const y = C.yearOf(ym), m = C.monthOf(ym) - 1;
  sheet(g.name, ({ close }) => {
    const i = moneyInput(S.plans[y]?.[g.id]?.[m] || 0, { class: 'amount' }), all = h('input', { type: 'checkbox' });
    return [field(`Kế hoạch ${ymName(ym).toLowerCase()}`, i), m < 11 && h('label', { class: 'check' }, all, `Áp dụng cho cả các tháng sau trong năm ${y}`),
      h('button', { class: 'btn main', onclick: async () => {
        const v = i.money();
        if (await commit(s => { for (let x = m; x <= (all.checked ? 11 : m); x++) setPlan(s, g.id, y, x, v); }, 'Đã sửa kế hoạch', true)) { close(); monthSheet(ym); }
      } }, 'Lưu')];
  });
}
function groupPlanSheet(g, y) {
  sheet(`${g.name}, năm ${y}`, ({ close }) => {
    const a = S.plans[y]?.[g.id] || Array(12).fill(0), ins = a.map(v => moneyInput(v));
    return [h('div', { class: 'two' }, ins.map((x, i) => field(`Tháng ${i + 1}`, x))),
      h('button', { class: 'btn', onclick: () => ins.forEach(x => { x.value = ins[0].value; }) }, 'Chép tháng 1 cho cả năm'),
      h('div', { class: 'btns' }, h('button', { class: 'btn main', onclick: async () => { if (await commit(s => ins.forEach((x, i) => setPlan(s, g.id, y, i, x.money())), 'Đã sửa kế hoạch', true)) close(); } }, 'Lưu'))];
  });
}

// ---------- Phân tích ----------
const report = () => [top('Phân tích'), analysis({ S, ui, set, money, short, num, today: today(), groupIcon, groupCls, catTile, accIcon, switcher, row, ymName, dayName, horizon, debtSheet })];

// ---------- Tài khoản và cài đặt ----------
function more() {
  const b = C.balances(S, today()), set1 = S.settings;
  const card = (title, rows, add) => h('section', { class: 'card' }, h('div', { class: 'head' }, h('h2', {}, title), add && h('button', { class: 'link', onclick: add }, 'Thêm')), h('div', { class: 'list' }, rows));
  const jars = C.sum(S.jars.map(j => j.saved)), liquid = C.totals(S, today()).liquid;
  return [
    top('Quản lý'),
    card('Tài khoản', S.accounts.map(a => row(a.name, C.ACCOUNT_TYPES[a.type], num(b[a.id], b[a.id] < 0 ? 'neg' : ''), () => accSheet(a), '', accTile(a))), () => accSheet()),
    card('Nợ phải trả', S.debts.length ? S.debts.map(debtRow) : h('p', { class: 'empty' }, 'Không có khoản nợ.'), () => debtSheet()),
    h('section', { class: 'card' }, h('div', { class: 'head' }, h('h2', {}, 'Ngăn tiền để dành'), h('button', { class: 'link', onclick: () => jarSheet() }, 'Thêm')),
      h('p', { class: 'note' }, liquid >= jars ? `Còn ${money(liquid - jars)} chưa chia vào ngăn nào.` : `Đang chia quá số tiền dùng được ${money(jars - liquid)}.`),
      h('div', { class: 'list' }, S.jars.map(j => h('button', { class: 'row', onclick: () => jarSheet(j) }, h('div', {}, h('div', { class: 'prog' }, h('div', {}, h('span', {}, j.name), h('span', { class: 'num' }, `${short(j.saved)} / ${short(j.target)}`))), meter(j.saved, j.target), j.due && h('small', {}, `Cần đủ trước ${dayName(j.due)}`)), icon('right'))))),
    card('Công cụ', [row('Tính lương', 'Theo hệ số, xếp loại và quỹ lương', '', salarySheet, '', tile('calc', 's1')), row('Hạng mục thu chi', `${S.cats.length} hạng mục`, '', catsSheet, '', tile('layers', 's3'))]),
    card('Dữ liệu', [row('Sao lưu', S.lastBackup ? `Lần cuối ${dayName(C.isoDate(new Date(S.lastBackup)))}` : 'Chưa sao lưu lần nào', '', backupSheet, '', tile('cloud', 's1')), row('Nhập hoặc khôi phục', 'Từ file dữ liệu hoặc bản sao lưu', '', importSheet, '', tile('down', 's3')), row('Xuất sổ ra Excel', 'File CSV, không có mật khẩu', '', csvSheet, '', tile('up', 's6'))]),
    card('Giao diện', [row('Nền sáng hoặc tối', { auto: 'Theo cài đặt của máy', light: 'Luôn sáng', dark: 'Luôn tối' }[appTheme.get()], '', () => sheet('Nền sáng hoặc tối', ({ close }) => h('div', {}, [['auto', 'Theo máy'], ['light', 'Sáng'], ['dark', 'Tối']].map(([v, t]) => h('p', {}, h('button', { class: `btn ${v === appTheme.get() ? 'main' : ''}`, onclick: () => { appTheme.set(v); close(); render(); } }, t))))), '', tile('moon', 'mute'))]),
    card('Bảo mật', [
      row('Tự khóa', set1.autoLock ? `Sau ${set1.autoLock} phút rời app` : 'Ngay khi rời app', '', () => sheet('Tự khóa khi rời app', ({ close }) => h('div', {}, [0, 1, 2, 5, 15].map(m => h('p', {}, h('button', { class: `btn ${m === set1.autoLock ? 'main' : ''}`, onclick: () => { close(); commit(s => { s.settings.autoLock = m; }, 'Đã lưu'); } }, m ? `Sau ${m} phút` : 'Ngay lập tức'))))), '', tile('lock', 'mute')),
      row('Mức tiền dự phòng', 'Cảnh báo khi số dư dự kiến thấp hơn', num(set1.reserve), () => sheet('Mức tiền dự phòng', ({ close }) => { const i = moneyInput(set1.reserve, { class: 'amount' }); return [field('Số tiền', i), h('button', { class: 'btn main', onclick: () => { const v = i.money(); close(); commit(s => { s.settings.reserve = v; }, 'Đã lưu'); } }, 'Lưu')]; }), '', tile('shield', 'mute')),
      row('Đổi mật khẩu', null, '', passwordSheet, '', tile('key', 'mute')), row('Khóa sổ ngay', null, '', lock, '', tile('lock', 'mute')), row('Xóa toàn bộ dữ liệu', null, '', eraseBox, '', tile('trash', 'mute'))]),
  ];
}
const saveBtns = (save, del, label = 'Xóa') => [h('button', { class: 'btn main', onclick: save }, 'Lưu'), del && h('div', { class: 'btns' }, h('button', { class: 'btn danger', onclick: del }, label))];

function accSheet(a) {
  sheet(a ? a.name : 'Thêm tài khoản', ({ close }) => {
    const cur = a ? C.balances(S, today())[a.id] : 0, used = a && S.tx.some(t => t.a === a.id || t.b === a.id);
    const name = h('input', { type: 'text', value: a?.name ?? '', maxlength: 60 }), type = h('select', { value: a?.type ?? 'bank' }, Object.entries(C.ACCOUNT_TYPES).map(([v, t]) => h('option', { value: v }, t)));
    const bal = moneyInput(cur, { class: 'amount', 'data-signed': '1' }), err = h('p', { class: 'err', role: 'alert' });
    const save = async () => {
      const n = name.value.trim(), v = bal.money(), ty = type.value;
      if (!n) { err.textContent = 'Nhập tên tài khoản.'; return; }
      if (await commit(s => {
        if (!a) { s.accounts.push({ id: C.uid(), name: n, type: ty, opening: v, openDate: today() }); return; }
        const x = s.accounts.find(q => q.id === a.id);
        Object.assign(x, { name: n, type: ty });
        if (v === cur) return;
        // Chưa có giao dịch thì sửa thẳng số dư ban đầu; có rồi thì ghi một dòng điều chỉnh để còn dấu vết.
        if (!used) Object.assign(x, { opening: v, openDate: x.openDate < today() ? x.openDate : today() });
        else s.tx.push({ id: C.uid(), d: today(), k: 'dc', a: a.id, amt: v - cur, n: 'Đối chiếu số dư' });
      }, 'Đã lưu', Boolean(a))) close();
    };
    return [field('Tên', name), field('Loại', type), field(a ? 'Số dư thực tế hôm nay' : 'Số dư hiện có', bal, a && used ? 'Nếu khác số trong sổ, phần chênh được ghi thành một dòng điều chỉnh.' : null), err,
      saveBtns(save, a && (() => { if (used) { err.textContent = 'Tài khoản đã có giao dịch nên không xóa được.'; return; } close(); commit(s => { s.accounts = s.accounts.filter(q => q.id !== a.id); }, 'Đã xóa', true); }))];
  });
}
const debtRow = d => { const left = C.debtLeft(S, d); return row(d.who, left ? (d.due ? `Hạn ${dayName(d.due)}` : 'Chưa đặt hạn trả') : 'Đã trả xong', num(left), () => debtSheet(d), '', tile('back', 's6')); };
function debtsSheet() {
  sheet('Kế hoạch trả nợ', ({ close }) => [h('p', { class: 'note' }, 'Kế hoạch trả nợ lấy theo số tiền và hạn trả của từng khoản.'),
    h('section', { class: 'card' }, h('div', { class: 'list', onclick: close }, S.debts.length ? S.debts.map(debtRow) : h('p', { class: 'empty' }, 'Không có khoản nợ.'))),
    h('button', { class: 'btn', onclick: () => { close(); debtSheet(); } }, 'Thêm khoản nợ')]);
}
function debtSheet(d) {
  sheet(d ? d.who : 'Thêm khoản nợ', ({ close }) => {
    const who = h('input', { type: 'text', value: d?.who ?? '', maxlength: 60 }), amt = moneyInput(d?.amt, {}), paid = moneyInput(d?.paid, {}), due = h('input', { type: 'date', value: d?.due ?? '' }), note = h('input', { type: 'text', value: d?.note ?? '', maxlength: 200 });
    const err = h('p', { class: 'err', role: 'alert' }), left = d ? C.debtLeft(S, d) : 0;
    const save = async () => {
      const o = { who: who.value.trim(), amt: amt.money(), paid: paid.money(), due: due.value, note: note.value.trim() };
      if (!o.who || !o.amt) { err.textContent = 'Nhập tên và số tiền.'; return; }
      if (await commit(s => { d ? Object.assign(s.debts.find(x => x.id === d.id), o) : s.debts.push({ id: C.uid(), ...o }); }, 'Đã lưu', Boolean(d))) close();
    };
    return [left > 0 && h('section', { class: 'card' }, h('p', { class: 'note' }, 'Còn phải trả'), h('p', {}, h('b', { class: 'num' }, money(left))),
      h('button', { class: 'btn main', onclick: () => { close(); txSheet({ k: 'chi', amt: left, debt: d.id, c: S.cats.find(c => c.g === C.DEBT_GROUP)?.id }); } }, 'Ghi trả nợ')),
      field('Tên khoản nợ', who), h('div', { class: 'two' }, field('Số nợ ban đầu', amt), field('Đã trả trước khi dùng sổ', paid)), field('Hạn trả', due), field('Ghi chú', note), err,
      saveBtns(save, d && (() => { close(); commit(s => { s.debts = s.debts.filter(x => x.id !== d.id); s.tx.forEach(t => { if (t.debt === d.id) delete t.debt; }); }, 'Đã xóa', true); }))];
  });
}
function jarSheet(j) {
  sheet(j ? j.name : 'Thêm ngăn tiền', ({ close }) => {
    const name = h('input', { type: 'text', value: j?.name ?? '', maxlength: 60 }), target = moneyInput(j?.target), saved = moneyInput(j?.saved), due = h('input', { type: 'date', value: j?.due ?? '' }), err = h('p', { class: 'err', role: 'alert' });
    return [h('p', { class: 'note' }, 'Ngăn tiền chỉ để đánh dấu tiền đã dành cho việc gì, không làm đổi số dư tài khoản.'), field('Tên', name), h('div', { class: 'two' }, field('Cần có', target), field('Đã để dành', saved)), field('Cần đủ trước ngày', due), err,
      saveBtns(async () => {
        const o = { name: name.value.trim(), target: target.money(), saved: saved.money(), due: due.value };
        if (!o.name) { err.textContent = 'Nhập tên.'; return; }
        if (await commit(s => { j ? Object.assign(s.jars.find(x => x.id === j.id), o) : s.jars.push({ id: C.uid(), ...o }); }, 'Đã lưu', Boolean(j))) close();
      }, j && (() => { close(); commit(s => { s.jars = s.jars.filter(x => x.id !== j.id); }, 'Đã xóa', true); }))];
  });
}
function catsSheet() {
  sheet('Hạng mục thu chi', ({ close }) => [h('button', { class: 'btn', onclick: () => { close(); catSheet(); } }, 'Thêm hạng mục'), h('p', { class: 'note' }), S.groups.map(g => h('section', { class: 'card' }, h('h3', {}, g.name), h('div', { class: 'list' }, S.cats.filter(c => c.g === g.id).map(c => row(c.name, null, '', () => { close(); catSheet(c); })))))]);
}
function catSheet(c) {
  sheet(c ? c.name : 'Thêm hạng mục', ({ close }) => {
    const name = h('input', { type: 'text', value: c?.name ?? '', maxlength: 60 }), used = c && S.tx.some(t => t.c === c.id), err = h('p', { class: 'err', role: 'alert' });
    const g = h('select', { value: c?.g ?? 'g-phatsinh' }, S.groups.filter(x => !used || x.k === c.k).map(x => h('option', { value: x.id }, `${x.k === 'thu' ? 'Thu' : 'Chi'}: ${x.name}`)));
    return [field('Tên', name), field('Thuộc khoản kế hoạch', g), err, saveBtns(async () => {
      const o = { name: name.value.trim(), g: g.value, k: S.groups.find(x => x.id === g.value).k };
      if (!o.name) { err.textContent = 'Nhập tên.'; return; }
      if (await commit(s => { c ? Object.assign(s.cats.find(x => x.id === c.id), o) : s.cats.push({ id: C.uid(), ...o }); }, 'Đã lưu', Boolean(c))) { close(); catsSheet(); }
    }, c && (() => { if (used) { err.textContent = 'Hạng mục đã có giao dịch nên không xóa được.'; return; } close(); commit(s => { s.cats = s.cats.filter(x => x.id !== c.id); }, 'Đã xóa', true); }))];
  });
}
function salarySheet() {
  sheet('Tính lương', ({ close }) => {
    const p = S.salary, dec = v => h('input', { type: 'text', inputmode: 'decimal', value: String(v).replace('.', ',') });
    const f = { hs: dec(p.hs), grade: dec(p.grade), den: dec(p.den), base: moneyInput(p.base), insBase: moneyInput(p.insBase), meal: moneyInput(p.meal), fund: moneyInput(p.fund), fee: moneyInput(p.fee) };
    const read = () => Object.fromEntries(Object.entries(f).map(([k, el]) => [k, el.money ? el.money() : Number(el.value.replace(',', '.')) || 0]));
    const out = h('section', { class: 'card' });
    const show = () => { const r = C.salary(read()); out.replaceChildren(h('div', { class: 'list' }, [['Lương đợt 1', r.v1], ['Ăn ca', r.meal], ['Bảo hiểm trừ', -r.ins], ['Đợt 1 thực nhận', r.net1, 1], ['Lương đợt 2', r.v2], ['Đợt 2 thực nhận', r.net2, 1], ['Tổng tháng', r.net1 + r.net2, 1]].map(([n, v, t]) => row(n, null, num(v), null, t ? 'total' : '')))); };
    Object.values(f).forEach(el => el.addEventListener('input', show)); show();
    return [out, h('div', { class: 'two' }, field('Hệ số lương', f.hs), field('Hệ số xếp loại', f.grade), field('Quỹ lương đợt 2', f.fund), field('Tổng hệ số chia quỹ', f.den), field('Mức nền đợt 1', f.base), field('Mức nền bảo hiểm', f.insBase), field('Ăn ca', f.meal), field('Đoàn phí', f.fee)),
      h('p', { class: 'note' }, 'Lưu lại thông số để lần sau dùng tiếp. Kết quả không tự ghi vào sổ hay kế hoạch.'), h('button', { class: 'btn main', onclick: () => { const v = read(); close(); commit(s => { s.salary = v; }, 'Đã lưu thông số'); } }, 'Lưu thông số')];
  });
}

// ---------- Sao lưu, nhập, xuất ----------
// Bản Android chạy trong khung WebView, việc lưu file do phần Java đảm nhận (android/MainActivity.java).
const droid = window.AndroidBridge;
const donePicking = () => setTimeout(() => { picking = false; }, 1000);
let droidSaved = null;
window.__fileSaved = r => { droidSaved?.(r); droidSaved = null; };
// Nút quay lại của Android: đóng bảng đang mở, rồi về Tổng quan, sau cùng mới thoát.
window.__back = () => {
  const d = [...document.querySelectorAll('dialog')].at(-1);
  if (d) { d.close(); d.remove(); return true; }
  if (S && ui.tab !== 'home') { go('home'); return true; }
  return false;
};
async function giveFile(name, type, text) {
  if (droid) {
    picking = true;
    const r = await new Promise(ok => { droidSaved = ok; droid.saveFile(name, type, text); });
    donePicking();
    if (r !== 'ok') throw new DOMException('', r === 'cancel' ? 'AbortError' : 'UnknownError');
    return;
  }
  const file = new File([text], name, { type });
  if (isIos && navigator.canShare?.({ files: [file] })) { picking = true; try { await navigator.share({ files: [file] }); } finally { donePicking(); } return; }
  const a = h('a', { href: URL.createObjectURL(file), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
}
const fileError = (e, el) => { el.textContent = e.name === 'AbortError' ? 'Chưa lưu file.' : 'Không lưu được file. Bấm thử lại lần nữa.'; };
async function backupSheet() {
  await queue;
  const text = JSON.stringify(await V.seal(K, S));
  sheet('Sao lưu', ({ close }) => {
    const err = h('p', { class: 'err', role: 'alert' });
    return [h('p', { class: 'note' }, 'File sao lưu được mã hóa bằng mật khẩu hiện tại. ' + (droid ? 'Nên chọn nơi lưu là Google Drive để còn dữ liệu khi mất máy.' : 'Trên iPhone, chọn "Lưu vào Tệp" và để trong iCloud Drive để còn dữ liệu khi mất máy.')), err,
      h('button', { class: 'btn main', onclick: async () => { try { await giveFile(`sao-luu-${today()}.json`, 'application/json', text); close(); commit(s => { s.lastBackup = new Date().toISOString(); }, 'Đã sao lưu'); } catch (e) { fileError(e, err); } } }, 'Lưu file sao lưu')];
  });
}
function csvSheet() {
  // Chặn công thức ẩn khi mở bằng Excel.
  const q = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && typeof v !== 'number') s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  const lines = [['Ngày', 'Loại', 'Hạng mục', 'Số tiền', 'Tài khoản', 'Đến tài khoản', 'Nội dung'], ...[...S.tx].sort((a, b) => a.d.localeCompare(b.d)).map(t => [dayName(t.d), KIND[t.k], catOf(t.c)?.name, t.amt, acc(t.a)?.name, acc(t.b)?.name, t.n])];
  const text = '\ufeff' + lines.map(l => l.map(q).join(',')).join('\r\n');
  sheet('Xuất sổ ra Excel', ({ close }) => { const err = h('p', { class: 'err', role: 'alert' }); return [h('p', { class: 'note' }, 'File này không có mật khẩu, ai mở cũng đọc được. Chỉ lưu ở nơi riêng tư.'), err, h('button', { class: 'btn main', onclick: async () => { try { await giveFile(`xuat-${today()}.csv`, 'text/csv', text); close(); } catch (e) { fileError(e, err); } } }, 'Lưu file CSV')]; });
}
function importSheet() {
  let box = null;
  sheet('Nhập hoặc khôi phục', ({ close, redraw }) => {
    const err = h('p', { class: 'err', role: 'alert' }), pw = pwInput('backup-password', 'off');
    const apply = st => { C.validate(st); const n = S.tx.length; close(); const run = () => commit(s => { const rev = s.rev; for (const k of Object.keys(s)) delete s[k]; Object.assign(s, structuredClone(st), { rev }); }, `Đã nhập ${st.tx.length} giao dịch`, true); n ? confirmBox('Thay dữ liệu hiện tại?', `Sổ đang có ${n} giao dịch. Dữ liệu trong file sẽ thay toàn bộ sổ này.`, 'Thay bằng file', run) : run(); };
    if (box) return [h('p', { class: 'note' }, 'File này có mật khẩu. Nhập mật khẩu của sổ lúc tạo bản sao lưu.'), field('Mật khẩu của file', pw), err,
      h('button', { class: 'btn main', onclick: async e => { e.target.disabled = true; try { apply((await V.unseal(box, pw.value)).state); } catch (x) { err.textContent = x.message; e.target.disabled = false; } } }, 'Mở file')];
    const f = h('input', { type: 'file', accept: '.json,application/json', onclick: () => { picking = true; }, oncancel: donePicking, onchange: async () => {
      donePicking();
      const file = f.files[0]; if (!file) return;
      try {
        if (file.size > 20e6) throw new Error('File quá lớn.');
        let j; try { j = JSON.parse(await file.text()); } catch { throw new Error('File không đọc được.'); }
        if (j.app !== 'so-dong-tien') throw new Error('File không phải của app này.');
        if (j.plain) apply(j.state); else { box = j; redraw(); }
      } catch (x) { err.textContent = x.message; }
    } });
    return [h('p', { class: 'note' }, 'Chọn file dữ liệu ban đầu hoặc bản sao lưu (đuôi .json).'), field('File', f), err];
  });
}
function passwordSheet() {
  sheet('Đổi mật khẩu', ({ close }) => {
    const o = pwInput('password', 'current-password'), a = pwInput('new-password', 'new-password'), b = pwInput('confirm-password', 'new-password'), err = h('p', { class: 'err', role: 'alert' }), btn = h('button', { class: 'btn main' }, 'Đổi mật khẩu');
    return h('form', { onsubmit: async e => {
      e.preventDefault();
      if (a.value.length < MIN_PW) { err.textContent = `Mật khẩu mới cần ít nhất ${MIN_PW} ký tự.`; return; }
      if (a.value !== b.value) { err.textContent = 'Hai lần nhập mật khẩu mới chưa giống nhau.'; return; }
      btn.disabled = true; err.textContent = '';
      try {
        await queue; await V.unseal(await V.loadBox(), o.value);
        const nk = await V.newKey(a.value), old = K;
        K = nk;
        if (await commit(() => {}, 'Đã đổi mật khẩu. Hãy sao lưu lại.')) close(); else { if (S) K = old; err.textContent = 'Chưa đổi được.'; }
      } catch (x) { err.textContent = x.message === 'Sai mật khẩu.' ? 'Mật khẩu hiện tại chưa đúng.' : 'Chưa đổi được.'; }
      btn.disabled = false;
    } }, userHint(), field('Mật khẩu hiện tại', o), field('Mật khẩu mới', a, 'Bản sao lưu cũ vẫn mở bằng mật khẩu cũ.'), field('Nhập lại mật khẩu mới', b), err, btn);
  });
}

if (!droid && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
document.body.append(chartDefs());
gate();
