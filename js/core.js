// Phần tính toán thuần, không đụng giao diện. Chạy được cả trên trình duyệt lẫn Node để kiểm thử.

export const DEBT_GROUP = 'g-no';
export const LIQUID = ['cash', 'bank', 'saving'];
export const ACCOUNT_TYPES = { cash: 'Tiền mặt', bank: 'Ngân hàng', saving: 'Tiết kiệm, chứng chỉ tiền gửi', invest: 'Đầu tư', lend: 'Cho vay, phải thu' };

const pad = n => String(n).padStart(2, '0');
export const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const ymOf = iso => iso.slice(0, 7);
export const makeYm = (y, m) => `${y}-${pad(m)}`;
export const yearOf = ym => Number(ym.slice(0, 4));
export const monthOf = ym => Number(ym.slice(5, 7));
export function addMonths(ym, n) {
  const i = yearOf(ym) * 12 + monthOf(ym) - 1 + n;
  return makeYm(Math.floor(i / 12), (i % 12) + 1);
}
export function monthRange(from, to) {
  const out = [];
  for (let x = from; x <= to; x = addMonths(x, 1)) out.push(x);
  return out;
}
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const sum = a => a.reduce((x, y) => x + y, 0);

export function fmt(n) {
  const v = Math.round(n || 0);
  return (v < 0 ? '−' : '') + Math.abs(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}
export function fmtShort(n) {
  const a = Math.abs(n), s = n < 0 ? '−' : '';
  const one = x => (Math.round(x * 10) / 10).toString().replace('.', ',');
  if (a >= 1e9) return `${s}${one(a / 1e9)} tỷ`;
  if (a >= 1e6) return `${s}${one(a / 1e6)} tr`;
  if (a >= 1e3) return `${s}${Math.round(a / 1e3)}k`;
  return s + Math.round(a);
}
export const parseMoney = s => {
  const t = String(s ?? '').trim();
  const v = Number(t.replace(/\D/g, '')) || 0;
  return /^[-−]/.test(t) ? -v : v;
};

export const groupOfCat = (st, catId) => st.cats.find(c => c.id === catId)?.g ?? null;

// ---- Số dư ----
export function balances(st, upto = '9999-12-31') {
  const bal = {}, open = {};
  for (const a of st.accounts) { bal[a.id] = a.openDate <= upto ? a.opening : 0; open[a.id] = a.openDate; }
  const add = (id, date, v) => { if (id in bal && date >= open[id]) bal[id] += v; };
  for (const t of st.tx) {
    if (t.d > upto) continue;
    if (t.k === 'thu' || t.k === 'dc') add(t.a, t.d, t.amt);
    else if (t.k === 'chi') add(t.a, t.d, -t.amt);
    else if (t.k === 'ck') { add(t.a, t.d, -t.amt); add(t.b, t.d, t.amt); }
  }
  return bal;
}
export function totals(st, upto) {
  const b = balances(st, upto);
  let liquid = 0, invest = 0;
  for (const a of st.accounts) (LIQUID.includes(a.type) ? (liquid += b[a.id]) : (invest += b[a.id]));
  const owe = sum(st.debts.map(d => debtLeft(st, d, upto)));
  return { liquid, invest, owe, net: liquid + invest - owe };
}

// ---- Nợ ----
export const debtPaid = (st, d, upto = '9999-12-31') =>
  (d.paid || 0) + sum(st.tx.filter(t => t.debt === d.id && t.d <= upto).map(t => t.amt));
export const debtLeft = (st, d, upto) => Math.max(0, d.amt - debtPaid(st, d, upto));

// ---- Thực tế và kế hoạch ----
export function actualByGroup(st, ym, upto = '9999-12-31') {
  const r = {};
  for (const t of st.tx) {
    if ((t.k !== 'thu' && t.k !== 'chi') || ymOf(t.d) !== ym || t.d > upto) continue;
    const g = groupOfCat(st, t.c);
    if (g) r[g] = (r[g] || 0) + t.amt;
  }
  return r;
}
export function planByGroup(st, ym, today) {
  const lines = st.plans[yearOf(ym)] || {};
  const r = {};
  for (const [g, arr] of Object.entries(lines)) if (g !== DEBT_GROUP && arr[monthOf(ym) - 1]) r[g] = arr[monthOf(ym) - 1];
  // Kế hoạch trả nợ lấy thẳng từ danh sách nợ; nợ quá hạn dồn vào tháng hiện tại.
  const now = ymOf(today);
  let due = 0;
  for (const d of st.debts) {
    if (!d.due) continue;
    const before = d.amt - (d.paid || 0) - sum(st.tx.filter(t => t.debt === d.id && ymOf(t.d) < ym).map(t => t.amt));
    const dueYm = ymOf(d.due);
    if (dueYm === ym || (ym === now && dueYm < now)) due += Math.max(0, before);
  }
  if (due) r[DEBT_GROUP] = due;
  return r;
}

export function monthView(st, ym, today) {
  const plan = planByGroup(st, ym, today), act = actualByGroup(st, ym);
  const rows = st.groups.map(g => ({ g, plan: plan[g.id] || 0, act: act[g.id] || 0 }));
  const tot = (k, f) => sum(rows.filter(r => r.g.k === k).map(r => r[f]));
  return { rows, incPlan: tot('thu', 'plan'), incAct: tot('thu', 'act'), expPlan: tot('chi', 'plan'), expAct: tot('chi', 'act') };
}

// Dự báo số dư dùng được cuối mỗi tháng: số dư thật hôm nay + phần kế hoạch chưa xảy ra.
// pct: tỷ lệ thu đạt được so với kế hoạch (1 = đủ).
export function project(st, today, endYm, pct = 1) {
  const now = ymOf(today);
  let bal = totals(st, today).liquid;
  return monthRange(now, endYm).map(ym => {
    const plan = planByGroup(st, ym, today), all = actualByGroup(st, ym), done = actualByGroup(st, ym, today);
    let inc = 0, exp = 0;
    for (const g of st.groups) {
      const p = (plan[g.id] || 0) * (g.k === 'thu' ? pct : 1);
      const left = Math.max(p, all[g.id] || 0) - (done[g.id] || 0);
      g.k === 'thu' ? (inc += left) : (exp += left);
    }
    bal += inc - exp;
    return { ym, inc, exp, bal };
  });
}

export function upcoming(st, today, months = 4) {
  const out = [], now = ymOf(today), end = addMonths(now, months - 1);
  for (const d of st.debts) {
    const left = debtLeft(st, d);
    if (d.due && left > 0 && ymOf(d.due) <= end) out.push({ kind: 'debt', id: d.id, name: d.who, amt: left, date: d.due, late: d.due < today });
  }
  for (const ym of monthRange(now, end)) {
    const plan = planByGroup(st, ym, today), act = actualByGroup(st, ym);
    for (const g of st.groups.filter(x => x.k === 'chi' && x.fixed && x.id !== DEBT_GROUP)) {
      const left = (plan[g.id] || 0) - (act[g.id] || 0);
      if (left > 0) out.push({ kind: 'group', id: g.id, name: g.name, amt: left, date: ym, late: false });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// ---- Báo cáo ----
export function statement(st, from, to) {
  const by = {};
  for (const t of st.tx) {
    const m = ymOf(t.d);
    if (m >= from && m <= to && (t.k === 'thu' || t.k === 'chi')) by[t.c] = (by[t.c] || 0) + t.amt;
  }
  const lines = st.cats.filter(c => by[c.id]).map(c => ({ cat: c, amt: by[c.id] })).sort((a, b) => b.amt - a.amt);
  const inc = lines.filter(l => l.cat.k === 'thu');
  const debt = lines.filter(l => l.cat.k === 'chi' && l.cat.g === DEBT_GROUP);
  const exp = lines.filter(l => l.cat.k === 'chi' && l.cat.g !== DEBT_GROUP);
  const s = a => sum(a.map(l => l.amt));
  return { inc, exp, debt, incT: s(inc), expT: s(exp), debtT: s(debt), result: s(inc) - s(exp) };
}

export function cashflow(st, from, to) {
  const start = st.accounts.length ? st.accounts.map(a => a.openDate).sort()[0] : null;
  const liq = new Set(st.accounts.filter(a => LIQUID.includes(a.type)).map(a => a.id));
  const openOf = Object.fromEntries(st.accounts.map(a => [a.id, a.openDate]));
  const r = { start, inc: 0, exp: 0, debt: 0, toInvest: 0, fromInvest: 0, adjust: 0 };
  const live = (id, d) => liq.has(id) && d >= openOf[id];
  for (const t of st.tx) {
    const m = ymOf(t.d);
    if (m < from || m > to) continue;
    if (t.k === 'thu' && live(t.a, t.d)) r.inc += t.amt;
    else if (t.k === 'chi' && live(t.a, t.d)) groupOfCat(st, t.c) === DEBT_GROUP ? (r.debt += t.amt) : (r.exp += t.amt);
    else if (t.k === 'dc' && live(t.a, t.d)) r.adjust += t.amt;
    else if (t.k === 'ck') {
      if (live(t.a, t.d) && !live(t.b, t.d)) r.toInvest += t.amt;
      if (!live(t.a, t.d) && live(t.b, t.d)) r.fromInvest += t.amt;
    }
  }
  // Tài khoản mở giữa kỳ: số dư ban đầu là một khoản riêng, không phải thu nhập.
  r.opened = sum(st.accounts.filter(a => liq.has(a.id) && ymOf(a.openDate) >= from && ymOf(a.openDate) <= to).map(a => a.opening));
  r.net = r.inc - r.exp - r.debt - r.toInvest + r.fromInvest + r.adjust;
  r.close = totals(st, to + '-31').liquid;
  r.open = r.close - r.net - r.opened;
  return r;
}

// ---- Tính lương ----
const r100 = x => Math.round(x / 100) * 100;
export function salary(s) {
  const v1 = r100(s.hs * s.base);
  const ins = r100(s.hs * s.insBase * 0.105);
  const v2 = r100(s.den ? s.fund * s.hs * s.grade / s.den : 0);
  return { v1, meal: s.meal, ins, net1: v1 + s.meal - ins, v2, net2: Math.max(0, v2 - s.fee) };
}

// ---- Dữ liệu ----
export function emptyState(today) {
  const G = (id, k, name, fixed) => ({ id, k, name, ...(fixed ? { fixed: true } : {}) });
  const groups = [
    G('g-luong1', 'thu', 'Lương đợt 1'), G('g-luong2', 'thu', 'Lương đợt 2'), G('g-bosung', 'thu', 'Lương bổ sung'),
    G('g-antoan', 'thu', 'Tiền an toàn'), G('g-letet', 'thu', 'Thưởng lễ, Tết'), G('g-thukhac', 'thu', 'Thu khác'),
    G('g-canhan', 'chi', 'Nhu cầu cá nhân'), G('g-phatsinh', 'chi', 'Phát sinh'), G('g-baohiem', 'chi', 'Bảo hiểm', 1),
    G('g-congtac', 'chi', 'Công tác', 1), G('g-tet', 'chi', 'Tết, lễ', 1), G(DEBT_GROUP, 'chi', 'Trả nợ', 1),
  ];
  const cats = [];
  const C = (g, k, names) => names.forEach(n => cats.push({ id: 'c' + (cats.length + 1), g, k, name: n }));
  C('g-luong1', 'thu', ['Lương đợt 1']); C('g-luong2', 'thu', ['Lương đợt 2']); C('g-bosung', 'thu', ['Lương bổ sung']);
  C('g-antoan', 'thu', ['Tiền an toàn']); C('g-letet', 'thu', ['Thưởng Lễ - Tết']);
  C('g-thukhac', 'thu', ['Thưởng thành tích', 'Công trình, dự án', 'Làm thêm', 'Phụ cấp & phúc lợi', 'Hoàn thuế', 'Lãi tiền gửi', 'Thu nhập ngoài']);
  C('g-canhan', 'chi', ['Ăn uống', 'Cá nhân', 'Đi lại', 'Điện thoại - công nghệ', 'Thể thao - giải trí']);
  C('g-phatsinh', 'chi', ['Con cái', 'Học phí', 'Gia đình - bố mẹ', 'Sức khỏe', 'Nhà ở - điện - nước', 'Quần áo', 'Hiếu hỉ', 'Giao lưu', 'Quà tặng', 'Chi khác']);
  C('g-baohiem', 'chi', ['Bảo hiểm nhân thọ']); C('g-congtac', 'chi', ['Công tác ngoài tỉnh']);
  C('g-tet', 'chi', ['Tết - Lễ']); C(DEBT_GROUP, 'chi', ['Trả nợ']);
  return {
    v: 1, rev: 0, lastBackup: null,
    settings: { autoLock: 2, reserve: 0, hide: false },
    accounts: [{ id: 'a1', name: 'Tiền mặt', type: 'cash', opening: 0, openDate: today }],
    groups, cats, tx: [], plans: {}, debts: [], jars: [],
    salary: { hs: 1, base: 0, insBase: 0, meal: 0, fund: 0, den: 0, grade: 1, fee: 0 },
  };
}

// Kiểm tra file nhập vào trước khi thay dữ liệu đang có.
export function validate(s) {
  const bad = m => { throw new Error('File không hợp lệ: ' + m); };
  if (!s || typeof s !== 'object' || s.v !== 1) bad('sai phiên bản dữ liệu.');
  for (const k of ['accounts', 'groups', 'cats', 'tx', 'debts', 'jars']) if (!Array.isArray(s[k])) bad(`thiếu phần "${k}".`);
  if (!s.plans || !s.settings || !s.salary) bad('thiếu kế hoạch hoặc cài đặt.');
  const id = x => typeof x === 'string' && /^[\w-]{1,40}$/.test(x);
  const day = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
  for (const k of ['accounts', 'groups', 'cats', 'tx', 'debts', 'jars']) for (const o of s[k]) if (!id(o.id)) bad(`mã trong phần "${k}".`);
  for (const a of s.accounts) if (!Number.isFinite(a.opening) || !day(a.openDate) || !(a.type in ACCOUNT_TYPES)) bad('tài khoản.');
  for (const g of s.groups) if (!['thu', 'chi'].includes(g.k)) bad('nhóm.');
  for (const t of s.tx) if (!day(t.d) || !['thu', 'chi', 'ck', 'dc'].includes(t.k) || !Number.isFinite(t.amt) || (t.k !== 'dc' && t.amt < 0)) bad('giao dịch.');
  for (const d of s.debts) if (!Number.isFinite(d.amt) || (d.due && !day(d.due))) bad('khoản nợ.');
  for (const j of s.jars) if (!Number.isFinite(j.target) || !Number.isFinite(j.saved)) bad('ngăn tiền.');
  for (const [y, p] of Object.entries(s.plans)) {
    if (!/^\d{4}$/.test(y)) bad('năm kế hoạch.');
    for (const a of Object.values(p)) if (!Array.isArray(a) || a.length !== 12 || a.some(x => !Number.isFinite(x))) bad(`kế hoạch ${y}.`);
  }
  return s;
}

// ---- Phân tích ----
// 12 số theo tháng của một năm. k: 'thu' hoặc 'chi'; g: chỉ tính một nhóm.
export function monthly(st, year, k, g) {
  const r = Array(12).fill(0);
  for (const t of st.tx) if (t.k === k && t.d.startsWith(year + '-') && (!g || groupOfCat(st, t.c) === g)) r[Number(t.d.slice(5, 7)) - 1] += t.amt;
  return r;
}
export function groupTotals(st, k, from, to) {
  const r = {};
  for (const t of st.tx) {
    const m = ymOf(t.d);
    if (t.k !== k || m < from || m > to) continue;
    const g = groupOfCat(st, t.c);
    if (g) r[g] = (r[g] || 0) + t.amt;
  }
  return r;
}
export function planTotals(st, k, from, to, today) {
  const r = {}, ok = new Set(st.groups.filter(g => g.k === k).map(g => g.id));
  for (const ym of monthRange(from, to)) for (const [g, v] of Object.entries(planByGroup(st, ym, today))) if (ok.has(g)) r[g] = (r[g] || 0) + v;
  return r;
}
// Dư nợ cuối mỗi tháng nếu trả đúng hạn. Khoản chưa đặt hạn trả được giữ nguyên.
export const debtTimeline = (st, today, end) => monthRange(ymOf(today), end).map(ym => ({
  ym, v: sum(st.debts.filter(d => !d.due || ymOf(d.due) > ym).map(d => debtLeft(st, d))),
}));
// Ba chỉ số chính, tính trên kế hoạch 12 tháng kể từ tháng sau. null nghĩa là chưa đủ dữ liệu.
export function health(st, today) {
  const from = addMonths(ymOf(today), 1), to = addMonths(from, 11), t = totals(st, today);
  const inc = sum(Object.values(planTotals(st, 'thu', from, to, today)));
  const out = planTotals(st, 'chi', from, to, today);
  const live = sum(Object.entries(out).filter(([g]) => g !== DEBT_GROUP).map(([, v]) => v));
  const own = t.liquid + t.invest;
  return { inc, live, debt: out[DEBT_GROUP] || 0, months: live > 0 ? t.liquid / (live / 12) : null, save: inc > 0 ? (inc - live) / inc : null, debtRatio: own > 0 ? t.owe / own : null };
}
