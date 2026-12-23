import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../js/core.js';
import * as V from '../js/vault.js';

const T0 = '2030-01-10';
function sample() {
  const s = C.emptyState('2030-01-01');
  s.accounts = [
    { id: 'b', name: 'NH', type: 'bank', opening: 1000, openDate: '2030-01-01' },
    { id: 'i', name: 'Quỹ', type: 'invest', opening: 500, openDate: '2030-01-01' },
  ];
  s.plans = { 2030: { 'g-luong1': Array(12).fill(300), 'g-canhan': Array(12).fill(100) } };
  s.debts = [{ id: 'd', who: 'X', amt: 400, paid: 0, due: '2030-03-05' }];
  return s;
}
const cat = (s, n) => s.cats.find(c => c.name === n).id;

test('số dư: thu, chi, chuyển khoản, điều chỉnh; bỏ qua giao dịch trước ngày chốt', () => {
  const s = sample();
  s.tx = [
    { id: '1', d: '2029-12-31', k: 'thu', c: cat(s, 'Lương đợt 1'), amt: 999, a: 'b' },
    { id: '2', d: '2030-01-02', k: 'thu', c: cat(s, 'Lương đợt 1'), amt: 300, a: 'b' },
    { id: '3', d: '2030-01-03', k: 'chi', c: cat(s, 'Ăn uống'), amt: 40, a: 'b' },
    { id: '4', d: '2030-01-04', k: 'ck', amt: 200, a: 'b', b: 'i' },
    { id: '5', d: '2030-01-05', k: 'dc', amt: -50, a: 'i' },
  ];
  assert.deepEqual(C.balances(s), { b: 1060, i: 650 });
  const t = C.totals(s);
  assert.equal(t.net, 1060 + 650 - 400);
});

test('dự báo: phần đã xảy ra không bị tính hai lần, trả nợ rơi đúng tháng đến hạn', () => {
  const s = sample();
  const p0 = C.project(s, T0, '2030-04');
  assert.deepEqual(p0.map(x => x.bal), [1200, 1400, 1200, 1400]);
  s.tx = [
    { id: '1', d: '2030-01-05', k: 'thu', c: cat(s, 'Lương đợt 1'), amt: 300, a: 'b' },
    { id: '2', d: '2030-01-06', k: 'chi', c: cat(s, 'Ăn uống'), amt: 60, a: 'b' },
  ];
  assert.deepEqual(C.project(s, T0, '2030-04').map(x => x.bal), [1200, 1400, 1200, 1400]);
  s.tx[1].amt = 160; // vượt kế hoạch 60
  assert.equal(C.project(s, T0, '2030-01')[0].bal, 1140);
});

test('dự báo: trả nợ sớm không làm đổi số dư cuối', () => {
  const s = sample();
  s.tx = [{ id: '1', d: '2030-01-06', k: 'chi', c: cat(s, 'Trả nợ'), amt: 400, a: 'b', debt: 'd' }];
  assert.deepEqual(C.project(s, T0, '2030-04').map(x => x.bal), [800, 1000, 1200, 1400]);
  assert.equal(C.debtLeft(s, s.debts[0]), 0);
});

test('dự báo: nợ quá hạn dồn vào tháng hiện tại; tỷ lệ thu áp dụng cho kế hoạch', () => {
  const s = sample();
  assert.equal(C.project(s, '2030-05-02', '2030-05')[0].exp, 500);
  assert.equal(C.project(s, T0, '2030-01', 0.5)[0].inc, 150);
});

test('báo cáo: trả nợ gốc không nằm trong chi phí; lưu chuyển tiền khớp số dư', () => {
  const s = sample();
  s.tx = [
    { id: '1', d: '2030-02-05', k: 'thu', c: cat(s, 'Lương đợt 1'), amt: 300, a: 'b' },
    { id: '2', d: '2030-02-06', k: 'chi', c: cat(s, 'Trả nợ'), amt: 100, a: 'b', debt: 'd' },
    { id: '3', d: '2030-02-07', k: 'chi', c: cat(s, 'Ăn uống'), amt: 30, a: 'b' },
    { id: '4', d: '2030-02-08', k: 'ck', amt: 50, a: 'b', b: 'i' },
  ];
  const r = C.statement(s, '2030-02', '2030-02');
  assert.equal(r.result, 270); assert.equal(r.debtT, 100);
  const f = C.cashflow(s, '2030-02', '2030-02');
  assert.equal(f.open, 1000); assert.equal(f.close, 1120); assert.equal(f.net, 120);
  assert.equal(C.cashflow(s, '2030-01', '2030-12').open, 0);
});

test('sắp phải chi: mỗi khoản nợ chỉ hiện một lần', () => {
  assert.deepEqual(C.upcoming(sample(), T0).map(u => [u.kind, u.amt]), [['debt', 400]]);
});

test('tính lương khớp công thức', () => {
  const r = C.salary({ hs: 2, base: 2000000, insBase: 3000000, meal: 900000, fund: 1000000, den: 10, grade: 1.2, fee: 0 });
  assert.deepEqual(r, { v1: 4000000, meal: 900000, ins: 630000, net1: 4270000, v2: 240000, net2: 240000 });
});

test('định dạng và đọc số tiền', () => {
  assert.equal(C.fmt(1234567), '1.234.567'); assert.equal(C.fmt(-5000), '−5.000');
  assert.equal(C.parseMoney('1.234.567 đ'), 1234567); assert.equal(C.parseMoney('-20.000'), -20000);
  assert.equal(C.fmtShort(87300000), '87,3 tr'); assert.equal(C.addMonths('2030-11', 3), '2031-02');
});

test('két: mở đúng mật khẩu, từ chối sai mật khẩu và dữ liệu bị sửa, không lộ nội dung', async () => {
  const k = await V.newKey('mat-khau-thu'), s = sample();
  const box = await V.seal(k, s);
  assert.ok(!JSON.stringify(box).includes('Lương'));
  assert.deepEqual((await V.unseal(box, 'mat-khau-thu')).state, JSON.parse(JSON.stringify(s)));
  await assert.rejects(V.unseal(box, 'sai'), /Sai mật khẩu/);
  const b2 = { ...box, ct: (box.ct[0] === 'A' ? 'B' : 'A') + box.ct.slice(1) };
  await assert.rejects(V.unseal(b2, 'mat-khau-thu'), /Sai mật khẩu/);
  assert.notEqual((await V.seal(k, s)).iv, box.iv);
});

test('file nhập sai bị từ chối', () => {
  assert.doesNotThrow(() => C.validate(sample()));
  assert.throws(() => C.validate({ v: 1 }));
  const s = sample(); s.tx = [{ id: '"><img>', d: '2030-01-01', k: 'thu', amt: 1 }];
  assert.throws(() => C.validate(s));
});

test('phân tích: theo tháng, theo nhóm, dư nợ và chỉ số', () => {
  const s = sample();
  s.tx = [
    { id: '1', d: '2030-02-05', k: 'thu', c: cat(s, 'Lương đợt 1'), amt: 300, a: 'b' },
    { id: '2', d: '2030-02-09', k: 'thu', c: cat(s, 'Hoàn thuế'), amt: 50, a: 'b' },
    { id: '3', d: '2031-02-09', k: 'thu', c: cat(s, 'Hoàn thuế'), amt: 7, a: 'b' },
  ];
  assert.equal(C.monthly(s, 2030, 'thu')[1], 350);
  assert.equal(C.monthly(s, 2030, 'thu', 'g-luong1')[1], 300);
  assert.deepEqual(C.groupTotals(s, 'thu', '2030-01', '2030-12'), { 'g-luong1': 300, 'g-thukhac': 50 });
  assert.deepEqual(C.planTotals(s, 'chi', '2030-01', '2030-12', T0), { 'g-canhan': 1200, 'g-no': 400 });
  assert.deepEqual(C.debtTimeline(s, T0, '2030-04').map(x => x.v), [400, 400, 0, 0]);
  s.tx = [];
  const h = C.health(s, T0);           // 11 tháng còn lại của 2030, năm sau chưa có kế hoạch
  assert.equal(h.inc, 3300); assert.equal(h.live, 1100); assert.equal(h.debt, 400);
  assert.equal(Math.round(h.save * 100), 67); assert.equal(h.debtRatio, 400 / 1500);
});
