// Trang Phân tích: mỗi mảng một bộ biểu đồ, kèm bảng số chi tiết bên dưới.
import * as C from './core.js';
import { h, icon, tile, seg } from './ui.js';
import { columns, lines, donut, heat, waterfall, ring, status } from './charts.js';

export const AREAS = [['health', 'Tổng thể', 'shield'], ['inc', 'Thu nhập', 'wallet'], ['exp', 'Chi tiêu', 'cart'], ['flow', 'Dòng tiền', 'swap'], ['asset', 'Tài sản', 'bank'], ['debt', 'Nợ', 'back']];

export function analysis(x) {
  const { S, ui, set, money, short, num, today, groupIcon, groupCls, switcher, row, ymName, dayName } = x;
  const now = C.ymOf(today), hide = S.settings.hide, thisYear = C.yearOf(now);
  const groups = k => S.groups.filter(g => g.k === k);
  const pct = v => `${Math.round(v * 100)}%`;
  const card = (title, sub, ...body) => h('section', { class: 'card' }, h('div', { class: 'ctitle' }, h('h2', {}, title), sub && h('p', {}, sub)), body);
  const kpis = list => h('div', { class: 'kpis' }, list.map(([label, value, sub, cls]) => h('div', { class: 'card kpi' }, h('small', {}, label), h('b', { class: cls || '' }, value), sub && h('small', {}, sub))));
  const parts = (k, by) => groups(k).map(g => ({ name: g.name, v: by[g.id] || 0, cls: groupCls(g) }));
  const Y = y => [C.makeYm(y, 1), C.makeYm(y, 12)];
  const months = y => C.monthRange(...Y(y));
  const recorded = k => [...new Set(S.tx.filter(t => t.k === k).map(t => Number(t.d.slice(0, 4))))].sort();
  const yearNav = (key, y) => switcher(`Năm ${y}`, () => set({ [key]: y - 1 }), () => set({ [key]: y + 1 }));
  const empty = text => h('section', { class: 'card empty' }, h('p', {}, text));

  const ranking = (list, tot) => h('div', { class: 'list' }, list.map(l => {
    const g = S.groups.find(q => q.id === l.cat.g);
    return h('div', { class: 'row' }, x.catTile(l.cat), h('div', {}, h('div', { class: 'pair' }, h('span', {}, l.cat.name), num(l.amt)),
      h('div', { class: 'pair' }, h('div', { class: 'meter' }, h('i', { class: groupCls(g), w: `${l.amt / tot * 100}%` })), h('small', { class: 'num' }, pct(l.amt / tot)))));
  }));

  const views = {
    health() {
      const k = C.health(S, today), t = C.totals(S, today);
      const lv = (v, good, ok, up = true) => v === null ? null : (up ? v >= good : v <= good) ? ['good', 'Tốt'] : (up ? v >= ok : v <= ok) ? ['warn', 'Trung bình'] : ['bad', 'Cần chú ý'];
      const line = (r, title, text, level) => h('div', { class: 'gauge' }, r, h('div', {}, h('h3', {}, title), level && status(...level), h('p', { class: 'note' }, text)));
      const inv = t.liquid + t.invest;
      return [
        card('Sức khỏe tài chính', 'Tính theo số dư hôm nay và kế hoạch 12 tháng tới',
          line(ring({ part: (k.months ?? 0) / 6, value: k.months === null ? '?' : k.months.toFixed(1).replace('.', ',') }), 'Số tháng dự phòng', k.months === null ? 'Cần có kế hoạch chi để tính.' : `Tiền dùng được đủ chi khoảng ${k.months.toFixed(1).replace('.', ',')} tháng nếu ngừng có thu nhập. Mức nên có là 3 đến 6 tháng.`, lv(k.months, 3, 1.5)),
          line(ring({ part: k.save, value: k.save === null ? '?' : pct(k.save), cls: 's3' }), 'Tỷ lệ tích lũy', k.save === null ? 'Cần có kế hoạch thu để tính.' : `Phần thu nhập còn lại sau chi tiêu, trước khi trả nợ: ${money(k.inc - k.live)} trong 12 tháng tới.`, lv(k.save, .2, .1)),
          line(ring({ part: k.debtRatio, value: k.debtRatio === null ? '?' : pct(k.debtRatio), cls: 's2' }), 'Nợ trên tài sản', k.debtRatio === null ? 'Chưa có số dư tài khoản.' : `Đang nợ ${money(t.owe)} trên tổng tài sản ${money(inv)}.`, lv(k.debtRatio, .4, .7, false))),
        (k.inc > 0 || k.live > 0) && card('Tiền 12 tháng tới đi đâu', 'Theo kế hoạch thu chi và lịch trả nợ', donut({ hide, title: 'Tổng chi và trả nợ', label: 'Cơ cấu chi 12 tháng tới', parts: parts('chi', C.planTotals(S, 'chi', C.addMonths(now, 1), C.addMonths(now, 12), today)) }),
          h('div', { class: 'list' }, row('Thu dự kiến', null, num(k.inc)), row('Chi tiêu dự kiến', null, num(-k.live)), k.debt > 0 && row('Trả nợ', null, num(-k.debt)), row('Còn lại', null, num(k.inc - k.live - k.debt, k.inc < k.live + k.debt ? 'neg' : ''), null, 'total'))),
      ];
    },

    inc() {
      const ys = recorded('thu');
      if (!ys.length) return empty('Chưa ghi khoản thu nào.');
      const y = ui.incYear ?? Math.min(thisYear, ys.at(-1)), cur = C.monthly(S, y, 'thu'), prev = C.monthly(S, y - 1, 'thu'), tot = C.sum(cur), pt = C.sum(prev);
      const by = C.groupTotals(S, 'thu', ...Y(y)), st = C.statement(S, ...Y(y)), n = y === thisYear ? C.monthOf(now) : 12, best = cur.indexOf(Math.max(...cur));
      const gs = groups('thu').filter(g => ys.some(q => C.sum(C.monthly(S, q, 'thu', g.id)) > 0)), last = ys.slice(-8);
      return [
        yearNav('incYear', y),
        !tot ? empty(`Chưa ghi khoản thu nào trong năm ${y}.`) : [
          kpis([['Tổng thu', short(tot), pt > 0 ? `${tot >= pt ? 'Tăng' : 'Giảm'} ${pct(Math.abs(tot / pt - 1))} so với ${y - 1}` : null], ['Bình quân tháng', short(tot / n), `Tính trên ${n} tháng`], ['Tháng cao nhất', short(cur[best]), `Tháng ${best + 1}`], ['Thu ngoài lương', pct(1 - ['g-luong1', 'g-luong2', 'g-bosung'].reduce((a, g) => a + (by[g] || 0), 0) / tot), 'An toàn, thưởng, khác']]),
          card('Thu nhập từng tháng', `Năm ${y}, triệu đồng`, columns({ hide, label: `Thu nhập từng tháng năm ${y}`, start: best, series: [{ name: `Năm ${y}`, cls: 's1' }], refName: pt > 0 ? `Cùng tháng năm ${y - 1}` : null,
            rows: cur.map((v, i) => ({ x: i + 1, name: `Tháng ${i + 1}/${y}`, vals: [v], ref: prev[i], sub: prev[i] ? `Năm ${y - 1}: ${short(prev[i])}` : '' })) })),
          card('Cơ cấu nguồn thu', `Năm ${y}`, donut({ hide, title: `Tổng thu ${y}`, label: `Cơ cấu nguồn thu năm ${y}`, parts: parts('thu', by) })),
          card('Từng khoản thu', `Xếp từ cao xuống thấp, năm ${y}`, ranking(st.inc, tot)),
        ],
        last.length > 1 && [
          card('Thu nhập qua các năm', 'Chia theo nguồn, triệu đồng', columns({ hide, mode: 'stack', label: 'Thu nhập qua các năm theo nguồn', height: 220, series: gs.map(g => ({ name: g.name, cls: groupCls(g) })),
            rows: last.map(q => { const vals = gs.map(g => C.sum(C.monthly(S, q, 'thu', g.id))); return { x: q, name: `Năm ${q}`, vals, sub: gs.map((g, i) => [g.name, vals[i]]).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([a, v]) => `${a} ${short(v)}`).join(' · ') }; }) }),
            h('details', {}, h('summary', {}, 'Xem bảng số'), h('table', {}, h('thead', {}, h('tr', {}, ['Năm', 'Tổng thu', 'So năm trước'].map(t => h('th', {}, t)))), h('tbody', {}, last.map((q, i) => { const a = C.sum(C.monthly(S, q, 'thu')), b = i ? C.sum(C.monthly(S, last[i - 1], 'thu')) : 0; return h('tr', {}, h('td', {}, q), h('td', {}, money(a)), h('td', {}, b ? `${a >= b ? '+' : '−'}${pct(Math.abs(a / b - 1))}` : '')); }))))),
          card('Mùa tiền về', 'Ô càng đậm, tháng đó thu càng nhiều', heat({ years: last, get: q => C.monthly(S, q, 'thu'), hide, label: 'Thu nhập theo tháng và năm' })),
        ],
      ];
    },

    exp() {
      const ys = recorded('chi'), planned = Object.keys(S.plans).map(Number).filter(y => C.sum(Object.values(C.planTotals(S, 'chi', ...Y(y), today))) > 0).sort();
      const y = ui.expYear ?? (ys.length ? Math.min(thisYear, ys.at(-1)) : planned.at(-1) ?? thisYear);
      const act = C.groupTotals(S, 'chi', ...Y(y)), plan = C.planTotals(S, 'chi', ...Y(y), today), aT = C.sum(Object.values(act)), pT = C.sum(Object.values(plan));
      const src = aT > 0 ? act : plan, tot = aT || pT, gs = groups('chi').filter(g => src[g.id]), st = C.statement(S, ...Y(y));
      const val = (ym, g) => aT > 0 ? C.monthly(S, y, 'chi', g.id)[C.monthOf(ym) - 1] : C.planByGroup(S, ym, today)[g.id] || 0;
      const rows = months(y).map(ym => { const vals = gs.map(g => val(ym, g)); return { x: C.monthOf(ym), name: ymName(ym), vals, sub: gs.map((g, i) => [g.name, vals[i]]).filter(q => q[1]).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([a, v]) => `${a} ${short(v)}`).join(' · ') }; });
      const peak = rows.reduce((a, r, i) => C.sum(r.vals) > C.sum(rows[a].vals) ? i : a, 0);
      const m = C.monthView(S, now, today), day = Number(today.slice(8)), dim = new Date(thisYear, C.monthOf(now), 0).getDate();
      let acc = 0;
      const daily = Array.from({ length: dim }, (_, i) => i + 1 > day ? null : (acc += C.sum(S.tx.filter(t => t.k === 'chi' && t.d === `${now}-${String(i + 1).padStart(2, '0')}`).map(t => t.amt))));
      return [
        yearNav('expYear', y),
        !tot ? empty(`Năm ${y} chưa có khoản chi hay kế hoạch chi nào.`) : [
          !aT && h('div', { class: 'alert info' }, icon('plan'), h('div', {}, `Năm ${y} chưa ghi khoản chi thực tế, nên biểu đồ đang dùng số kế hoạch.`)),
          kpis([[aT ? 'Đã chi' : 'Kế hoạch chi', short(tot), aT && pT ? `Kế hoạch ${short(pT)}` : null], ['Chi tiêu, không tính nợ', short(tot - (src[C.DEBT_GROUP] || 0)), null], ['Tháng chi nhiều nhất', short(C.sum(rows[peak].vals)), rows[peak].name], ['Khoản lớn nhất', gs.length ? short(Math.max(...gs.map(g => src[g.id]))) : '0', gs.length ? gs.reduce((a, g) => src[g.id] > src[a.id] ? g : a).name : null]]),
          card('Chi từng tháng', `${aT ? 'Thực tế' : 'Kế hoạch'} năm ${y}, triệu đồng`, columns({ hide, mode: 'stack', height: 220, label: `Chi từng tháng năm ${y}`, start: peak, series: gs.map(g => ({ name: g.name, cls: groupCls(g) })), rows })),
          card('Cơ cấu chi', `${aT ? 'Thực tế' : 'Kế hoạch'} năm ${y}`, donut({ hide, title: aT ? `Đã chi ${y}` : `Kế hoạch ${y}`, label: `Cơ cấu chi năm ${y}`, parts: parts('chi', src) })),
          pT > 0 && aT > 0 && card('Thực tế so với kế hoạch', `Cả năm ${y}`, h('div', { class: 'list' }, groups('chi').filter(g => act[g.id] || plan[g.id]).map(g => { const a = act[g.id] || 0, p = plan[g.id] || 0; return h('div', { class: 'row' }, tile(groupIcon(g), groupCls(g)), h('div', {}, h('div', { class: 'pair' }, h('span', {}, g.name), h('span', { class: 'num' }, h('b', {}, short(a)), ` / ${short(p)}`)), h('div', { class: 'meter' }, h('i', { class: a > p ? 'over' : groupCls(g), w: `${Math.min(100, p ? a / p * 100 : 100)}%` })), a > p && h('small', { class: 'neg' }, `Vượt ${money(a - p)}`))); }))),
          st.exp.length > 0 && card('Từng khoản chi', `Xếp từ cao xuống thấp, năm ${y}`, ranking(st.exp, st.expT)),
        ],
        acc > 0 && card(`Nhịp chi ${ymName(now).toLowerCase()}`, 'Tiền chi cộng dồn theo ngày', lines({ hide, label: 'Chi cộng dồn trong tháng', xs: daily.map((_, i) => i + 1), names: daily.map((_, i) => `Đến ngày ${i + 1}/${C.monthOf(now)}`), start: day - 1,
          series: [{ name: 'Đã chi', cls: 's1', vals: daily }, ...(m.expPlan ? [{ name: 'Nhịp theo kế hoạch', cls: 's2', vals: daily.map((_, i) => m.expPlan * (i + 1) / dim) }] : [])] })),
      ];
    },

    flow() {
      const yr = ui.per === 'year', y = C.yearOf(ui.flowYm ?? now), ym = ui.flowYm ?? now, [from, to] = yr ? Y(y) : [ym, ym], f = C.cashflow(S, from, to);
      const step = n => set({ flowYm: C.addMonths(ym, yr ? 12 * n : n) });
      const end = x.horizon(), a = end ? C.project(S, today, end, 1) : [], b = end ? C.project(S, today, end, .85) : [];
      const steps = [{ x: 'Đầu\nkỳ', name: 'Tiền đầu kỳ', v: f.open + f.opened, total: true }, ...[['Thu', 'Thu vào', f.inc], ['Chi', 'Chi ra', -f.exp], ['Trả\nnợ', 'Trả nợ', -f.debt], ['Đầu\ntư', 'Chuyển sang đầu tư', f.fromInvest - f.toInvest], ['Điều\nchỉnh', 'Điều chỉnh số dư', f.adjust]].filter(s => s[2]).map(([q, name, v]) => ({ x: q, name, v })), { x: 'Cuối\nkỳ', name: 'Tiền cuối kỳ', v: f.close, total: true }];
      const L1 = (n, v, cls) => (v || cls) && row(n, null, num(v, v < 0 ? 'neg' : ''), null, cls === 'total' ? 'total' : '');
      return [
        a.length > 1 && [
          card('Số dư dự kiến', 'Cuối mỗi tháng, theo hai tình huống thu', lines({ hide, label: 'Số dư dự kiến theo hai tình huống', reserve: S.settings.reserve, xs: a.map(p => `T${C.monthOf(p.ym)}`), names: a.map(p => ymName(p.ym)), series: [{ name: 'Thu đủ kế hoạch', cls: 's1', vals: a.map(p => p.bal) }, { name: 'Thu được 85%', cls: 's2', vals: b.map(p => p.bal) }] })),
          card('Tháng dư, tháng thiếu', 'Thu trừ chi và trả nợ theo kế hoạch', columns({ hide, signed: true, label: 'Chênh lệch thu chi từng tháng', series: [{ name: 'Chênh lệch', cls: 's3' }], rows: a.map(p => ({ x: C.monthOf(p.ym), name: ymName(p.ym), vals: [p.inc - p.exp], sub: `Thu ${short(p.inc)} · Chi ${short(p.exp)}` })) }),
            h('details', {}, h('summary', {}, 'Xem bảng số'), h('table', {}, h('thead', {}, h('tr', {}, ['Tháng', 'Chênh lệch', 'Cuối tháng', 'Nếu thu 85%'].map(t => h('th', {}, t)))), h('tbody', {}, a.map((p, i) => h('tr', {}, h('td', {}, `T${C.monthOf(p.ym)}/${C.yearOf(p.ym)}`), h('td', { class: p.inc < p.exp ? 'neg' : '' }, short(p.inc - p.exp)), h('td', {}, short(p.bal)), h('td', { class: b[i].bal < 0 ? 'neg' : '' }, short(b[i].bal)))))))),
        ],
        h('h2', { class: 'sect' }, 'Lưu chuyển tiền thực tế'),
        seg([['month', 'Theo tháng'], ['year', 'Theo năm']], ui.per, v => set({ per: v }), 'Kỳ'), switcher(yr ? `Năm ${y}` : ymName(ym), () => step(-1), () => step(1)),
        card('Tiền đến từ đâu, đi về đâu', yr ? `Năm ${y}` : ymName(ym), steps.length > 2 ? waterfall({ steps, hide, label: 'Lưu chuyển tiền' }) : h('p', { class: 'note' }, 'Kỳ này chưa ghi tiền vào ra trên các tài khoản. Ghi khoản đầu tiên thì biểu đồ sẽ hiện.'),
          h('div', { class: 'list' }, L1('Tiền đầu kỳ', f.open, ' '), L1('Số dư ban đầu khi mở tài khoản', f.opened), L1('Thu vào', f.inc, ' '), L1('Chi ra', -f.exp, ' '), L1('Trả nợ', -f.debt), L1('Chuyển sang đầu tư', -f.toInvest), L1('Rút từ đầu tư', f.fromInvest), L1('Điều chỉnh số dư', f.adjust), L1('Tiền cuối kỳ', f.close, 'total'))),
        h('p', { class: 'note foot' }, `Tính trên tiền mặt, ngân hàng và tiết kiệm, từ ngày chốt số dư ${f.start ? dayName(f.start) : ''}. Khoản cũ hoặc chưa gắn tài khoản không nằm trong bảng này.`),
      ];
    },

    asset() {
      const t = C.totals(S, today), b = C.balances(S, today), types = Object.entries(C.ACCOUNT_TYPES), own = t.liquid + t.invest;
      const cls = ty => `s${types.findIndex(q => q[0] === ty) + 1}`, list = [...S.accounts].sort((p, q) => b[q.id] - b[p.id]), top = Math.max(1, ...list.map(a => b[a.id]));
      return [
        h('section', { class: 'card slab' }, h('p', {}, `Tài sản ròng ngày ${dayName(today)}`), h('div', { class: 'big' }, money(t.net)), h('div', { class: 'trio' }, [['Dùng được', t.liquid], ['Đầu tư', t.invest], ['Nợ', t.owe]].map(([l, v]) => h('div', {}, h('small', {}, l), h('b', {}, short(v)))))),
        own > 0 && card('Tiền đang nằm ở đâu', 'Theo loại tài khoản', donut({ hide, title: 'Tổng tài sản', label: 'Cơ cấu tài sản', parts: types.map(([ty, name]) => ({ name, cls: cls(ty), v: C.sum(S.accounts.filter(a => a.type === ty).map(a => Math.max(0, b[a.id]))) })) })),
        card('Từng tài khoản', 'Xếp từ cao xuống thấp', h('div', { class: 'list' }, list.map(a => h('div', { class: 'row' }, tile(x.accIcon(a), cls(a.type)), h('div', {}, h('div', { class: 'pair' }, h('span', {}, a.name), num(b[a.id], b[a.id] < 0 ? 'neg' : '')), h('div', { class: 'meter' }, h('i', { class: cls(a.type), w: `${Math.max(0, b[a.id]) / top * 100}%` }))))))),
      ];
    },

    debt() {
      if (!S.debts.length) return empty('Không có khoản nợ nào.');
      const paid = C.sum(S.debts.map(d => Math.min(d.amt, C.debtPaid(S, d)))), all = C.sum(S.debts.map(d => d.amt)), left = all - paid;
      const last = S.debts.map(d => d.due).filter(Boolean).sort().at(-1), end = last && C.ymOf(last) > now ? C.addMonths(C.ymOf(last), 0) : null, tl = end ? C.debtTimeline(S, today, end).slice(0, 36) : [];
      return [
        card('Tiến độ trả nợ', null, h('div', { class: 'gauge' }, ring({ part: all ? paid / all : 0, value: pct(all ? paid / all : 0), cls: 's6', size: 110 }), h('div', {}, h('h3', {}, `Còn ${money(left)}`), h('p', { class: 'note' }, `Đã trả ${money(paid)} trên tổng ${money(all)}.`)))),
        tl.length > 1 && card('Dư nợ giảm dần', 'Nếu trả đúng hạn', columns({ hide, label: 'Dư nợ cuối từng tháng', start: 0, series: [{ name: 'Dư nợ', cls: 's6' }], rows: tl.map(p => ({ x: C.monthOf(p.ym), name: `Cuối ${ymName(p.ym).toLowerCase()}`, vals: [p.v] })) })),
        card('Từng khoản nợ', 'Chạm để xem hoặc ghi trả nợ', h('div', { class: 'list' }, S.debts.map(d => { const l = C.debtLeft(S, d); return h('button', { class: 'row', onclick: () => x.debtSheet(d) }, tile('back', 's6'), h('div', {}, h('div', { class: 'pair' }, h('span', {}, d.who), num(l)), h('div', { class: 'meter' }, h('i', { class: 's6', w: `${d.amt ? (1 - l / d.amt) * 100 : 100}%` })), h('small', {}, l ? d.due ? `Hạn ${dayName(d.due)}` : 'Chưa đặt hạn trả' : 'Đã trả xong')), icon('right')); }))),
      ];
    },
  };
  return [h('div', { class: 'areas', role: 'group', 'aria-label': 'Mảng phân tích' }, AREAS.map(([id, name, ic]) => h('button', { type: 'button', 'aria-pressed': String(ui.area === id), onclick: () => set({ area: id }) }, icon(ic), name))), views[ui.area]()];
}
