/* Lógica pura de cálculo: cuotas, préstamos, liquidaciones, importación y conciliación.
   Sin dependencias; se usa en el navegador (window.L) y en los tests (module.exports). */
(function (root) {
  'use strict';
  const L = {};
  const pad = (n) => String(n).padStart(2, '0');

  // ---------- Fechas ----------
  L.iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  L.parseISO = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
  L.today = () => L.iso(new Date());
  L.ym = (s) => String(s).slice(0, 7);
  L.daysIn = (y, m) => new Date(y, m, 0).getDate();
  L.addMonths = (y, m, k) => { const t = y * 12 + (m - 1) + k; return [Math.floor(t / 12), (t % 12) + 1]; };
  L.mkDate = (y, m, d) => y + '-' + pad(m) + '-' + pad(Math.min(d, L.daysIn(y, m)));
  L.addMonthsISO = (s, k) => { const [y, m, d] = s.split('-').map(Number); const [yy, mm] = L.addMonths(y, m, k); return L.mkDate(yy, mm, d); };
  L.addMonthsYM = (ym, k) => { const [y, m] = ym.split('-').map(Number); const [yy, mm] = L.addMonths(y, m, k); return yy + '-' + pad(mm); };
  L.addDays = (s, k) => { const d = L.parseISO(s); d.setDate(d.getDate() + k); return L.iso(d); };
  L.diffDays = (a, b) => Math.round((L.parseISO(a) - L.parseISO(b)) / 86400000);
  L.weekRange = (s) => { const d = L.parseISO(s); const dow = (d.getDay() + 6) % 7; const st = L.addDays(s, -dow); return [st, L.addDays(st, 6)]; };
  L.round2 = (x) => Math.round((Number(x) + Number.EPSILON) * 100) / 100;

  // ---------- Cuentas ----------
  L.isCard = (a) => !!a && (a.kind === 'tarjeta' || a.kind === 'tarjeta_corporativa');

  /* Vencimiento del resumen en el que entra una compra hecha el día `dateISO`. */
  L.cardFirstDue = (dateISO, closingDay, dueDay) => {
    const [y, m, d] = dateISO.split('-').map(Number);
    const C = closingDay || 31, D = dueDay || 10;
    const [cy, cm] = d <= Math.min(C, L.daysIn(y, m)) ? [y, m] : L.addMonths(y, m, 1);
    const [dy, dm] = D > C ? [cy, cm] : L.addMonths(cy, cm, 1);
    return L.mkDate(dy, dm, D);
  };

  /* Calendario de pagos (salida de caja) de un gasto. Con tarjeta: una fila por cuota. */
  L.installments = (mov, accById) => {
    if (mov.type !== 'gasto') return [];
    const acc = accById[mov.account_id];
    const amount = Number(mov.amount);
    if (!L.isCard(acc)) return [{ n: 1, of: 1, due: mov.mov_date, amount, currency: mov.currency, account_id: mov.account_id, mov }];
    const n = Math.max(1, mov.installments || 1);
    const first = mov.first_due || L.cardFirstDue(mov.mov_date, acc.closing_day, acc.due_day);
    const each = L.round2(amount / n);
    const out = [];
    for (let k = 1; k <= n; k++) {
      out.push({ n: k, of: n, due: L.addMonthsISO(first, k - 1), amount: k === n ? L.round2(amount - each * (n - 1)) : each, currency: mov.currency, account_id: mov.account_id, mov });
    }
    return out;
  };

  /* Saldos por cuenta y moneda. Cuentas: plata disponible. Tarjetas: deuda (positivo = se debe). */
  L.balances = (accounts, movs) => {
    const B = {}, by = {};
    accounts.forEach((a) => { by[a.id] = a; B[a.id] = { ARS: 0, USD: 0 }; B[a.id][a.currency] = Number(a.opening_balance || 0); });
    const add = (id, cur, x) => { if (B[id]) B[id][cur] += x; };
    movs.forEach((m) => {
      const a = by[m.account_id], t = by[m.to_account_id], amt = Number(m.amount);
      const live = (acc) => acc && (!acc.opening_date || m.mov_date >= acc.opening_date);
      if (m.type === 'gasto') { if (live(a)) add(a.id, m.currency, L.isCard(a) ? amt : -amt); }
      else if (m.type === 'ingreso') { if (live(a)) add(a.id, m.currency, L.isCard(a) ? -amt : amt); }
      else {
        if (live(a)) add(a.id, m.currency, L.isCard(a) ? amt : -amt);
        if (live(t)) {
          const cross = m.to_amount != null && m.to_amount !== '';
          const tc = cross ? t.currency : m.currency, ta = cross ? Number(m.to_amount) : amt;
          add(t.id, tc, L.isCard(t) ? -ta : ta);
        }
      }
    });
    return B;
  };

  // ---------- Préstamos y leasing ----------
  /* Cronograma. Con TNA: sistema francés (cuota = fija informada o calculada). Sin TNA: cuota fija sin apertura de interés. */
  L.loanSchedule = (loan) => {
    const n = loan.n_installments, i = Number(loan.annual_rate || 0) / 100 / 12;
    const P = Number(loan.principal || 0), fixed = loan.fixed_installment != null && loan.fixed_installment !== '' ? Number(loan.fixed_installment) : null;
    const fin = Number(loan.final_payment || 0);
    const rows = [];
    if (i > 0 && P > 0) {
      const pay = fixed != null ? fixed : P * i / (1 - Math.pow(1 + i, -n));
      let bal = P;
      for (let k = 1; k <= n; k++) {
        const int = bal * i;
        let cap = pay - int, p = pay;
        if (k === n && !fin) { cap = bal; p = cap + int; }
        bal = bal - cap;
        rows.push({ n: k, due: L.addMonthsISO(loan.first_due, k - 1), payment: L.round2(p), interest: L.round2(int), principal: L.round2(cap), balance: L.round2(Math.max(bal, 0) ) });
      }
    } else {
      const pay = fixed != null ? fixed : (P ? P / n : 0);
      for (let k = 1; k <= n; k++) {
        rows.push({ n: k, due: L.addMonthsISO(loan.first_due, k - 1), payment: L.round2(pay), interest: 0, principal: L.round2(pay), balance: L.round2(pay * (n - k) + fin) });
      }
    }
    if (fin) rows.push({ n: n + 1, due: L.addMonthsISO(loan.first_due, n), payment: L.round2(fin), interest: 0, principal: L.round2(fin), balance: 0, final: true });
    return rows;
  };
  L.loanPending = (loan) => L.loanSchedule(loan).filter((r) => r.n > (loan.paid_installments || 0));
  L.loanDebt = (loan) => {
    const sch = L.loanSchedule(loan), paid = loan.paid_installments || 0;
    if (!sch.length) return 0;
    if (paid <= 0) { const r = sch[0]; return L.round2(r.balance + r.principal); }
    const r = sch[Math.min(paid, sch.length) - 1];
    return r.balance;
  };

  // ---------- Personal ----------
  L.rateAt = (rates, workerId, dateISO) => {
    let best = null;
    rates.forEach((r) => { if (r.worker_id === workerId && r.valid_from <= dateISO && (!best || r.valid_from > best.valid_from)) best = r; });
    return best;
  };
  L.workerPay = (worker, rate, hours, extra, viatico) => {
    const r = rate || {};
    const base = worker.pay_mode === 'hora' ? L.round2(Number(hours || 0) * Number(r.hourly_rate || 0)) : Number(r.period_amount || 0);
    const v = viatico != null ? Number(viatico) : Number(r.viatico || 0);
    const e = Number(extra || 0);
    return { base, viatico: v, extra: e, total: L.round2(base + v + e) };
  };
  /* SAC estimado: 50% de la mejor remuneración mensual del semestre (sin viáticos). */
  L.sacEstimate = (payments, workerId, dateISO) => {
    const [y, m] = dateISO.split('-').map(Number);
    const from = y + (m <= 6 ? '-01' : '-07'), to = y + (m <= 6 ? '-06' : '-12');
    const byM = {};
    payments.forEach((p) => {
      if (p.worker_id !== workerId) return;
      const k = L.ym(p.period_end);
      if (k < from || k > to) return;
      byM[k] = (byM[k] || 0) + Number(p.base_amount || 0) + Number(p.extra || 0);
    });
    const best = Math.max(0, ...Object.values(byM));
    return L.round2(best / 2);
  };
  const perMonth = { semanal: 52 / 12, quincenal: 2, mensual: 1 };
  L.workerMonthlyEstimate = (worker, rates, payments, dateISO) => {
    const r = L.rateAt(rates, worker.id, dateISO);
    const f = perMonth[worker.frequency] || 1;
    if (worker.pay_mode === 'fijo') return r ? L.round2((Number(r.period_amount || 0) + Number(r.viatico || 0)) * f) : 0;
    const last = payments.filter((p) => p.worker_id === worker.id).sort((a, b) => (a.period_end < b.period_end ? 1 : -1)).slice(0, 4);
    if (!last.length) return 0;
    return L.round2(last.reduce((s, p) => s + Number(p.total || 0), 0) / last.length * f);
  };

  // ---------- Flujo proyectado ----------
  /* Compromisos por mes (desde fromYM, `months` meses): cuotas de tarjeta, préstamos y personal. */
  L.projection = (ctx, fromYM, months) => {
    const { movs, accounts, loans, workers, rates, wpays } = ctx;
    const accById = {}; accounts.forEach((a) => (accById[a.id] = a));
    const out = [], idx = {};
    for (let k = 0; k < months; k++) { const ym = L.addMonthsYM(fromYM, k); idx[ym] = { ym, items: [], total: { ARS: 0, USD: 0 } }; out.push(idx[ym]); }
    const push = (ym, it) => { const b = idx[ym]; if (!b) return; b.items.push(it); b.total[it.currency] += it.amount; };
    const cards = {};
    movs.forEach((m) => {
      if (m.type !== 'gasto' || !L.isCard(accById[m.account_id])) return;
      L.installments(m, accById).forEach((q) => {
        const ym = L.ym(q.due); if (!idx[ym]) return;
        const key = ym + '|' + q.account_id + '|' + q.currency;
        if (!cards[key]) { cards[key] = { kind: 'tarjeta', ref: q.account_id, label: accById[q.account_id].name, currency: q.currency, amount: 0, due: q.due, detail: [] }; }
        cards[key].amount = L.round2(cards[key].amount + q.amount);
        cards[key].detail.push(q);
      });
    });
    Object.keys(cards).forEach((k) => push(k.split('|')[0], cards[k]));
    (loans || []).filter((l) => l.is_active !== false).forEach((l) => {
      L.loanPending(l).forEach((r) => push(L.ym(r.due), { kind: 'prestamo', ref: l.id, label: l.name + (r.final ? ' · opción de compra' : ' · cuota ' + r.n + '/' + l.n_installments), currency: l.currency, amount: r.payment, due: r.due, payroll: l.pay_mode === 'descuento_sueldo' }));
    });
    (workers || []).filter((w) => w.is_active !== false).forEach((w) => {
      out.forEach((b) => {
        const est = L.workerMonthlyEstimate(w, rates || [], wpays || [], b.ym + '-28');
        if (est > 0) push(b.ym, { kind: 'personal', ref: w.id, label: w.name + ' (estimado)', currency: 'ARS', amount: est });
      });
    });
    return out;
  };

  // ---------- Importación de extractos ----------
  L.parseAmount = (v) => {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    let s = String(v).trim();
    if (!s) return null;
    let neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    if (/-\s*$/.test(s)) { neg = true; s = s.replace(/-\s*$/, ''); }
    s = s.replace(/[^\d.,\-]/g, '');
    if (s.startsWith('-')) { neg = !neg; s = s.slice(1); }
    if (!/\d/.test(s)) return null;
    const lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
    if (lc >= 0 && ld >= 0) { if (lc > ld) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(/,/g, ''); }
    else if (lc >= 0) { if (/^\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, ''); else s = s.replace(',', '.'); }
    else if (ld >= 0) { if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); }
    const n = parseFloat(s);
    return isFinite(n) ? (neg ? -n : n) : null;
  };
  L.parseDate = (v, defYear) => {
    if (v == null || v === '') return null;
    if (v instanceof Date) return isNaN(v) ? null : L.iso(v);
    if (typeof v === 'number') { if (v < 20000 || v > 80000) return null; const d = new Date(Math.round((v - 25569) * 86400000)); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
    const s = String(v).trim();
    let m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/);
    if (m) return L.mkDate(+m[1], +m[2], +m[3]);
    m = s.match(/^(\d{1,2})[-\/.](\d{1,2})(?:[-\/.](\d{2,4}))?(?:\D|$)/);
    if (m) {
      let y = m[3] ? +m[3] : (defYear || new Date().getFullYear());
      if (y < 100) y += 2000;
      if (+m[2] < 1 || +m[2] > 12 || +m[1] < 1 || +m[1] > 31) return null;
      return L.mkDate(y, +m[2], +m[1]);
    }
    return null;
  };
  L.parseCSV = (text) => {
    text = String(text).replace(/^﻿/, '');
    const head = text.split(/\r?\n/).slice(0, 15).join('\n');
    const cnt = (c) => head.split(c).length - 1;
    const delim = [';', '\t', ','].sort((a, b) => cnt(b) - cnt(a))[0];
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true;
      else if (ch === delim) { row.push(cur); cur = ''; }
      else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
      else if (ch !== '\r') cur += ch;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows;
  };
  const norm = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();
  L.norm = norm;
  const HEAD = {
    date: /^(FECHA|FEC\.?|DATE|DIA)/, desc: /(DESCRIP|CONCEPTO|DETALLE|MOVIMIENTO|REFERENCIA|COMERCIO|ESTABLECIMIENTO)/,
    debit: /(DEBITO|DEBE|EGRESO|CARGO)/, credit: /(CREDITO|HABER|INGRESO|ABONO)/, amount: /(IMPORTE|MONTO|VALOR|PESOS|AMOUNT)/, balance: /SALDO/,
  };
  /* Detecta fila de encabezado y columnas de un extracto. */
  L.detectMapping = (rows) => {
    const map = { headerRow: -1, date: -1, desc: -1, debit: -1, credit: -1, amount: -1, balance: -1 };
    for (let r = 0; r < Math.min(rows.length, 40); r++) {
      const cells = (rows[r] || []).map(norm); const hit = {};
      cells.forEach((c, i) => { if (!c || c.length > 40) return; Object.keys(HEAD).forEach((k) => { if (hit[k] == null && HEAD[k].test(c)) hit[k] = i; }); });
      if (hit.date != null && (hit.desc != null || hit.amount != null || hit.debit != null)) { Object.assign(map, hit, { headerRow: r }); break; }
    }
    if (map.headerRow < 0) {
      const sample = rows.slice(0, 60), nc = Math.max(0, ...sample.map((r) => r.length));
      const score = (i, f) => sample.filter((r) => f(r[i])).length;
      let bd = 0, ba = 0, bt = 0;
      for (let i = 0; i < nc; i++) {
        const d = score(i, (v) => L.parseDate(v) && !(typeof v === 'number'));
        const a = score(i, (v) => typeof v === 'number' || /^[\s$-]*[\d.,]+-?$/.test(String(v || '')) && L.parseAmount(v) != null);
        const t = score(i, (v) => typeof v === 'string' && /[A-Za-z]{3}/.test(v));
        if (d > bd) { bd = d; map.date = i; }
        if (t > bt) { bt = t; map.desc = i; }
        if (a >= ba && i !== map.date) { ba = a; map.amount = i; }
      }
    }
    return map;
  };
  /* Convierte filas en líneas {date, description, amount, balance}. amount > 0 = entra plata a la cuenta. */
  L.extractLines = (rows, map, opts) => {
    opts = opts || {}; const out = [], seen = {};
    for (let r = map.headerRow + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      const date = L.parseDate(row[map.date], opts.year);
      if (!date) continue;
      let amount = null;
      if (map.amount >= 0) amount = L.parseAmount(row[map.amount]);
      if (amount == null && (map.debit >= 0 || map.credit >= 0)) {
        const d = map.debit >= 0 ? L.parseAmount(row[map.debit]) : null, c = map.credit >= 0 ? L.parseAmount(row[map.credit]) : null;
        if (d == null && c == null) continue;
        amount = Math.abs(c || 0) - Math.abs(d || 0);
      }
      if (amount == null || amount === 0) continue;
      if (opts.invert) amount = -amount;
      amount = L.round2(amount);
      const description = String(row[map.desc] == null ? '' : row[map.desc]).replace(/\s+/g, ' ').trim();
      const key = date + '|' + amount.toFixed(2) + '|' + norm(description);
      seen[key] = (seen[key] || 0) + 1;
      out.push({ date, description, amount, balance: map.balance >= 0 ? L.parseAmount(row[map.balance]) : null, hash: key + '|' + seen[key] });
    }
    return out;
  };
  /* Patrón con el que la app "aprende" un concepto: primeras palabras significativas, sin números. */
  L.pattern = (desc) => norm(desc).replace(/[^A-Z ]+/g, ' ').split(/\s+/).filter((w) => w.length >= 3).slice(0, 4).join(' ');

  // ---------- Conciliación ----------
  /* Sugerencia para una línea pendiente. ctx: {movs, lines (pendientes), rules, accById, linked (Set de mov ids ya conciliados)} */
  L.suggest = (line, ctx) => {
    const abs = Math.abs(Number(line.amount)), near = (a, b) => Math.abs(a - b) <= 0.011;
    let best = null;
    ctx.movs.forEach((m) => {
      if (m.currency !== line.currency && m.to_amount == null) return;
      const side = m.account_id === line.account_id ? 'from' : (m.to_account_id === line.account_id ? 'to' : null);
      if (!side) return;
      const acc = ctx.accById[line.account_id];
      const n = m.installments || 1;
      if (side === 'from' && n > 1 && L.isCard(acc)) {
        const each = L.round2(Number(m.amount) / n);
        if ((near(abs, each) || near(abs, L.round2(Number(m.amount) - each * (n - 1)))) && line.line_date >= m.mov_date) { if (!best) best = { kind: 'match', mov: m, conf: 'media' }; }
        return;
      }
      if (ctx.linked.has(m.id)) return;
      const amt = side === 'to' && m.to_amount != null ? Number(m.to_amount) : Number(m.amount);
      const dd = Math.abs(L.diffDays(line.line_date, m.mov_date));
      const win = L.isCard(acc) ? 10 : 5;
      if (near(abs, amt) && dd <= win && (!best || best.conf !== 'alta' || dd < best.dd)) best = { kind: 'match', mov: m, conf: 'alta', dd };
    });
    if (best) return best;
    const other = ctx.lines.find((o) => o.id !== line.id && o.account_id !== line.account_id && o.currency === line.currency && near(Number(o.amount), -Number(line.amount)) && Math.abs(L.diffDays(o.line_date, line.line_date)) <= 3);
    if (other) return { kind: 'pair', other, conf: 'alta' };
    const pat = L.pattern(line.description);
    const rule = pat ? ctx.rules.find((r) => r.pattern === pat) : null;
    if (rule) return { kind: 'rule', rule, conf: (rule.hits || 1) >= 2 ? 'alta' : 'media' };
    return { kind: 'none' };
  };

  root.L = L;
  if (typeof module !== 'undefined' && module.exports) module.exports = L;
})(typeof window !== 'undefined' ? window : globalThis);
