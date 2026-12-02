/* Finanzas Familia — app (PWA). Datos en Supabase, protegidos por login + RLS por familia. */
(function () {
  'use strict';
  const CFG = {
    url: 'https://bfoepfrgsaebgusyrbts.supabase.co',
    key: 'sb_publishable_cbLt6kLlC76J2haayMUlIQ_7EW8r_h6', // clave pública (publishable): no da acceso sin login
  };
  const L = window.L;
  const sb = window.supabase.createClient(CFG.url, CFG.key);

  // ---------- Utilidades ----------
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf0 = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
  const nf2 = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const num = (n) => { const a = Math.abs(L.round2(n || 0)); return Number.isInteger(a) ? nf0.format(a) : nf2.format(a); };
  const money = (n, cur) => (n < -0.004 ? '−' : '') + (cur === 'USD' ? 'US$ ' : '$ ') + num(n);
  const both = (o) => { const p = []; if (Math.abs(o.ARS) > 0.004 || Math.abs(o.USD) < 0.004) p.push(money(o.ARS, 'ARS')); if (Math.abs(o.USD) > 0.004) p.push(money(o.USD, 'USD')); return p.join(' · '); };
  const dmy = (s) => (s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(2, 4) : '');
  const dm = (s) => (s ? s.slice(8, 10) + '/' + s.slice(5, 7) : '');
  const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const mesName = (ym) => MES[+ym.slice(5, 7) - 1] + ' ' + ym.slice(0, 4);
  const amt = (v) => L.parseAmount(v);
  const nz = (v) => (v === '' || v == null ? null : v);
  const KIND = { banco: 'Cuentas bancarias', inversion: 'Inversiones', efectivo: 'Efectivo', tarjeta: 'Tarjetas de crédito', tarjeta_corporativa: 'Tarjetas corporativas' };
  const KIND1 = { banco: 'Cuenta bancaria', inversion: 'Inversión', efectivo: 'Efectivo', tarjeta: 'Tarjeta de crédito', tarjeta_corporativa: 'Tarjeta corporativa' };

  let toastT;
  function toast(msg, bad) {
    const t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (bad ? ' bad' : '');
    clearTimeout(toastT); toastT = setTimeout(() => (t.className = 'toast'), bad ? 5000 : 2200);
  }
  const fail = (e) => { console.error(e); toast((e && e.message) || 'Ocurrió un error', true); };

  // ---------- Estado y datos ----------
  const S = { user: null, gid: null, group: null, members: [], month: L.ym(L.today()), q: '', recAcc: '' };
  const T = {
    fin_accounts: 'accounts', fin_categories: 'cats', fin_movements: 'movs', fin_budgets: 'budgets', fin_loans: 'loans',
    fin_workers: 'workers', fin_worker_rates: 'rates', fin_worker_payments: 'wpays', fin_statement_lines: 'lines', fin_rules: 'rules', fin_ai_usage: 'usage',
  };
  Object.values(T).forEach((k) => (S[k] = []));

  async function q(p) { const { data, error } = await p; if (error) throw error; return data; }
  async function fetchAll(table) {
    let out = [], from = 0;
    for (;;) {
      const d = await q(sb.from(table).select('*').eq('group_id', S.gid).order('id').range(from, from + 999));
      out = out.concat(d); if (d.length < 1000) break; from += 1000;
    }
    return out;
  }
  async function loadData() {
    const tabs = Object.keys(T);
    const res = await Promise.all(tabs.map(fetchAll));
    tabs.forEach((t, i) => (S[T[t]] = res[i]));
    sortAll();
  }
  function sortAll() {
    S.accounts.sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
    S.cats.sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
    S.movs.sort((a, b) => (a.mov_date < b.mov_date ? 1 : a.mov_date > b.mov_date ? -1 : (a.created_at < b.created_at ? 1 : -1)));
    S.rates.sort((a, b) => (a.valid_from < b.valid_from ? 1 : -1));
    S.wpays.sort((a, b) => (a.period_end < b.period_end ? 1 : -1));
    S.lines.sort((a, b) => (a.line_date < b.line_date ? 1 : -1));
    S.workers.sort((a, b) => a.name.localeCompare(b.name));
  }
  async function ins(table, row) {
    const d = await q(sb.from(table).insert(Object.assign({ group_id: S.gid }, row)).select().single());
    S[T[table]].push(d); sortAll(); return d;
  }
  async function upd(table, id, patch) {
    const d = await q(sb.from(table).update(patch).eq('id', id).select().single());
    const arr = S[T[table]], i = arr.findIndex((x) => x.id === id);
    if (i >= 0) arr[i] = d; sortAll(); return d;
  }
  async function del(table, id) {
    await q(sb.from(table).delete().eq('id', id));
    S[T[table]] = S[T[table]].filter((x) => x.id !== id);
  }
  const byId = (arr) => { const o = {}; arr.forEach((x) => (o[x.id] = x)); return o; };
  const acc = (id) => S.accounts.find((a) => a.id === id);
  const cat = (id) => S.cats.find((c) => c.id === id);
  const usdRate = () => Number((S.group && S.group.settings && S.group.settings.usd_rate) || 0);
  const catByName = (n) => S.cats.find((c) => c.name === n);

  // ---------- Arranque / login ----------
  async function boot() {
    try {
      const { data } = await sb.auth.getSession();
      if (!data.session) return viewAuth();
      S.user = data.session.user;
      await enter();
    } catch (e) { fail(e); viewAuth(); }
  }
  async function enter() {
    const mine = await q(sb.from('family_members').select('*').eq('user_id', S.user.id));
    if (!mine.length) return viewOnboard();
    S.gid = mine[0].group_id;
    S.group = await q(sb.from('family_groups').select('*').eq('id', S.gid).single());
    S.members = await q(sb.from('family_members').select('*').eq('group_id', S.gid));
    await loadData();
    document.body.classList.add('in');
    if (!location.hash || location.hash === '#/') location.hash = '#/inicio';
    route();
  }
  function shell(html) { document.body.classList.remove('in'); $('#view').innerHTML = '<div class="gate">' + html + '</div>'; }
  function viewAuth(mode) {
    mode = mode || 'in';
    shell(`<h1>Finanzas Familia</h1><p class="muted">Presupuesto, pagos y deudas del hogar.</p>
      <form id="fAuth" class="card">
        <label>Email<input name="email" type="email" autocomplete="email" required></label>
        <label>Contraseña<input name="password" type="password" autocomplete="${mode === 'in' ? 'current-password' : 'new-password'}" minlength="8" required></label>
        <button class="btn pri">${mode === 'in' ? 'Ingresar' : 'Crear cuenta'}</button>
      </form>
      <button class="link" data-act="authMode" data-mode="${mode === 'in' ? 'up' : 'in'}">${mode === 'in' ? 'No tengo cuenta: crear una' : 'Ya tengo cuenta: ingresar'}</button>`);
    $('#fAuth').onsubmit = async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target), cred = { email: f.get('email'), password: f.get('password') };
      try {
        const r = mode === 'in' ? await sb.auth.signInWithPassword(cred) : await sb.auth.signUp(Object.assign({ options: { emailRedirectTo: location.origin + location.pathname } }, cred));
        if (r.error) throw r.error;
        if (!r.data.session) return toast('Te enviamos un mail para confirmar la cuenta. Confirmala y después ingresá.');
        S.user = r.data.session.user; await enter();
      } catch (e) { fail(e); }
    };
  }
  function viewOnboard() {
    shell(`<h1>Armar la familia</h1>
      <form id="fNew" class="card"><h3>Soy el primero en entrar</h3>
        <label>Tu nombre<input name="display" required></label>
        <label>Nombre de la familia<input name="name" value="Familia" required></label>
        <button class="btn pri">Crear</button></form>
      <form id="fJoin" class="card"><h3>Ya me pasaron un código</h3>
        <label>Tu nombre<input name="display" required></label>
        <label>Código de invitación<input name="code" required autocapitalize="characters"></label>
        <button class="btn">Unirme</button></form>
      <button class="link" data-act="signOut">Salir</button>`);
    $('#fNew').onsubmit = async (ev) => { ev.preventDefault(); const f = new FormData(ev.target);
      try { await q(sb.rpc('fin_create_family', { p_name: f.get('name'), p_display: f.get('display') })); await enter(); } catch (e) { fail(e); } };
    $('#fJoin').onsubmit = async (ev) => { ev.preventDefault(); const f = new FormData(ev.target);
      try { await q(sb.rpc('fin_join_family', { p_code: f.get('code'), p_display: f.get('display') })); await enter(); } catch (e) { fail(e); } };
  }

  // ---------- Ruteo ----------
  const ROUTES = {};
  function route() {
    if (!S.gid) return;
    const parts = (location.hash || '#/inicio').slice(2).split('/');
    const fn = ROUTES[parts[0]] || ROUTES.inicio;
    $$('nav a').forEach((a) => a.classList.toggle('on', a.dataset.more ? !['inicio', 'movs', 'flujo'].includes(parts[0]) : a.getAttribute('href') === '#/' + parts[0]));
    $('#view').className = ['inicio', 'movs', 'flujo', 'extractos', undefined, ''].includes(parts[0]) && !parts[1] ? 'w' : '';
    try { $('#view').innerHTML = fn(parts[1]); } catch (e) { fail(e); }
    window.scrollTo(0, 0);
  }
  const rerender = () => { const y = window.scrollY; route(); window.scrollTo(0, y); };
  window.addEventListener('hashchange', route);
  const MQ = window.matchMedia('(min-width: 900px)'), wide = () => MQ.matches;
  MQ.addEventListener('change', () => { if (S.gid && !$('#sheet').className) route(); });

  // ---------- Hoja modal (formularios) ----------
  let sheetCb = null;
  function sheet(title, body, opts) {
    opts = opts || {};
    sheetCb = opts;
    $('#sheet').innerHTML = `<div class="sheet-bg" data-act="closeSheet"></div><form class="sheet-box" id="sheetForm" novalidate>
      <header><h2>${esc(title)}</h2><button type="button" class="x" data-act="closeSheet" aria-label="Cerrar">✕</button></header>
      <div class="sheet-body">${body}</div>
      ${opts.onSubmit ? `<footer>${opts.onDelete ? '<button type="button" class="btn danger" data-act="sheetDelete">Eliminar</button>' : ''}<button class="btn pri grow">${esc(opts.ok || 'Guardar')}</button></footer>` : ''}</form>`;
    $('#sheet').className = 'open';
    const form = $('#sheetForm');
    form.onsubmit = async (ev) => {
      ev.preventDefault();
      if (!opts.onSubmit) return;
      const o = {}; new FormData(form).forEach((v, k) => (o[k] = typeof v === 'string' ? v.trim() : v));
      const b = $('footer .pri', form); b.disabled = true;
      try { const r = await opts.onSubmit(o, form); if (r !== false) { closeSheet(); rerender(); } } catch (e) { fail(e); }
      b.disabled = false;
    };
    if (opts.onInput) { form.addEventListener('input', () => opts.onInput(form)); form.addEventListener('change', () => opts.onInput(form)); opts.onInput(form); }
  }
  function closeSheet() { $('#sheet').className = ''; $('#sheet').innerHTML = ''; sheetCb = null; }

  const fld = (label, html, cls) => (html.startsWith('<div class="seg"') ? `<div class="f ${cls || ''}"><span>${esc(label)}</span>${html}</div>` : `<label class="${cls || ''}">${esc(label)}${html}</label>`);
  const inp = (name, val, attrs) => `<input name="${name}" value="${esc(val == null ? '' : val)}" ${attrs || ''}>`;
  const money_in = (name, val, attrs) => inp(name, val == null || val === '' ? '' : String(val).replace('.', ','), 'inputmode="decimal" autocomplete="off" ' + (attrs || ''));
  const sel = (name, opts, val, attrs) => `<select name="${name}" ${attrs || ''}>${opts.map((o) => (o.group ? `<optgroup label="${esc(o.group)}">${o.items.map((i) => opt(i, val)).join('')}</optgroup>` : opt(o, val))).join('')}</select>`;
  const opt = (o, val) => `<option value="${esc(o[0])}" ${String(o[0]) === String(val == null ? '' : val) ? 'selected' : ''}>${esc(o[1])}</option>`;
  const seg = (name, opts, val) => `<div class="seg">${opts.map((o) => `<label><input type="radio" name="${name}" value="${o[0]}" ${o[0] === val ? 'checked' : ''}><span>${esc(o[1])}</span></label>`).join('')}</div>`;
  function accOpts(filter, withNone, keep) {
    const out = withNone ? [['', withNone]] : [];
    Object.keys(KIND).forEach((k) => {
      const items = S.accounts.filter((a) => a.kind === k && (a.id === keep || (a.is_active && (!filter || filter(a))))).map((a) => [a.id, a.name + (a.currency === 'USD' ? ' (US$)' : '')]);
      if (items.length) out.push({ group: KIND[k], items });
    });
    return out;
  }
  const catOpts = (kind) => [['', 'Sin categoría']].concat(S.cats.filter((c) => c.kind === kind && c.is_active).map((c) => [c.id, (c.icon ? c.icon + ' ' : '') + c.name]));

  // ---------- Adjuntos y lectura con IA ----------
  let ATT = null; // comprobante elegido en el formulario de movimiento
  const fileToB64 = (blob) => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => ko(new Error('No se pudo leer el archivo')); r.readAsDataURL(blob); });
  async function prepFile(file) { // las fotos se achican a 1568 px para gastar menos tokens
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) return { blob: file, media_type: 'application/pdf', ext: 'pdf' };
    if (!file.type.startsWith('image/')) throw new Error('Usá una foto o un PDF.');
    let bmp; try { bmp = await createImageBitmap(file); } catch (e) { throw new Error('No se pudo abrir la imagen. Probá con JPG o PNG.'); }
    const k = Math.min(1, 1568 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.82));
    return { blob, media_type: 'image/jpeg', ext: 'jpg' };
  }
  async function aiRead(mode, f, extra) {
    const data = await fileToB64(f.blob);
    const { data: res, error } = await sb.functions.invoke('fin-leer', { body: Object.assign({ mode, media_type: f.media_type, data }, extra || {}) });
    if (error) { let msg = error.message; try { const j = await error.context.json(); if (j.error) msg = j.error; } catch (e) { /* sin detalle */ } throw new Error(msg); }
    if (!res || res.error) throw new Error((res && res.error) || 'Sin respuesta');
    if (res.usage) S.usage.push({ kind: mode, input_tokens: res.usage.input_tokens, output_tokens: res.usage.output_tokens, created_at: new Date().toISOString() });
    return res;
  }
  async function uploadAtt(f) {
    const path = S.gid + '/' + (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2)) + '.' + f.ext;
    const { error } = await sb.storage.from('comprobantes').upload(path, f.blob, { contentType: f.media_type });
    if (error) throw error; return path;
  }
  const removeAtt = (path) => (path ? sb.storage.from('comprobantes').remove([path]).catch(() => {}) : null);
  async function onMovFile(input) {
    const file = input.files[0], form = $('#sheetForm'); if (!file || !form) return;
    const lbl = $('#attLbl'), info = $('#attInfo');
    ATT = await prepFile(file);
    lbl.textContent = 'Adjunto listo';
    if (!$('[name=ai]', form).checked) { info.textContent = 'Se guarda junto al movimiento.'; return; }
    info.textContent = 'Leyendo con IA…';
    try {
      const { result: r } = await aiRead('factura', ATT, { categories: S.cats.filter((c) => c.kind === 'gasto' && c.is_active).map((c) => c.name) });
      if (!$('#sheetForm')) return;
      const set = (n, v) => { if (v != null && v !== '') $('[name=' + n + ']', form).value = v; };
      if (r.importe_total) set('amount', String(L.round2(Math.abs(r.importe_total))).replace('.', ','));
      if (r.moneda) { const rb = $('[name=currency][value=' + (r.moneda === 'USD' ? 'USD' : 'ARS') + ']', form); if (rb) rb.checked = true; }
      if (r.fecha && L.parseDate(r.fecha)) set('mov_date', L.parseDate(r.fecha));
      set('description', [r.comercio, r.descripcion].filter(Boolean).join(' · ').slice(0, 80));
      const c = r.categoria && S.cats.find((x) => x.kind === 'gasto' && L.norm(x.name) === L.norm(r.categoria)); if (c) set('cat_g', c.id);
      if (r.cuotas > 1) set('installments', r.cuotas);
      info.textContent = 'Leído con IA (confianza ' + (r.confianza || 'media') + '). Revisá los datos antes de guardar.';
      form.dispatchEvent(new Event('input'));
    } catch (e) { info.textContent = 'No se pudo leer: ' + ((e && e.message) || 'error') + ' Cargá los datos a mano; el comprobante se guarda igual.'; }
  }

  // ---------- Movimientos ----------
  function movForm(m, preset) {
    m = m || Object.assign({ type: 'gasto', currency: 'ARS', mov_date: L.today(), installments: 1 }, preset || {});
    const ui = m.type === 'transferencia' || m.type === 'pago_tarjeta' ? 'pase' : m.type;
    const lastAcc = localStorage.getItem('ff_acc') || '';
    ATT = null;
    sheet(m.id ? 'Editar movimiento' : 'Nuevo movimiento', `
      ${seg('ui', [['gasto', 'Gasto'], ['ingreso', 'Ingreso'], ['pase', 'Pase / pago tarjeta']], ui)}
      <div class="row">${fld('Monto', money_in('amount', m.amount, 'required placeholder="0" class="big"'), 'grow')}${fld('Moneda', seg('currency', [['ARS', '$'], ['USD', 'US$']], m.currency))}</div>
      <div class="row">${fld('Fecha', inp('mov_date', m.mov_date, 'type="date" required'), 'grow')}<label data-if="cuotas">Cuotas${inp('installments', m.installments || 1, 'type="number" min="1" max="120" inputmode="numeric"')}</label></div>
      <label><span data-lbl="acc">Medio de pago</span>${sel('account_id', accOpts(null, 'Sin cuenta', m.account_id), m.id || m.account_id ? m.account_id : lastAcc)}</label>
      <label data-if="pase">Hacia${sel('to_account_id', accOpts(null, 'Elegir…', m.to_account_id), m.to_account_id)}</label>
      <label data-if="cross">Monto que entra en destino (otra moneda)${money_in('to_amount', m.to_amount)}</label>
      <label data-if="gasto">Categoría${sel('cat_g', catOpts('gasto'), m.type === 'gasto' ? m.category_id : '')}</label>
      <label data-if="ingreso">Categoría${sel('cat_i', catOpts('ingreso'), m.type === 'ingreso' ? m.category_id : '')}</label>
      ${fld('Descripción', inp('description', m.description, 'placeholder="Opcional"'))}
      <p class="hint" data-if="cuotas" id="cuotaHint"></p>
      <div class="row attach"><label class="btn file grow">📎 <span id="attLbl">${m.attachment_path ? 'Reemplazar comprobante' : 'Adjuntar factura o comprobante'}</span><input type="file" accept="image/*,application/pdf" data-in="movFile" hidden></label><label class="check"><input type="checkbox" name="ai" checked> Leer con IA</label></div>
      ${m.attachment_path ? `<button type="button" class="link" data-act="viewAtt" data-path="${esc(m.attachment_path)}">Ver comprobante adjunto</button>` : ''}
      <p class="hint" id="attInfo"></p>`, {
      onInput(form) {
        const f = new FormData(form), u = f.get('ui'), a = acc(f.get('account_id')), t = acc(f.get('to_account_id'));
        const show = { gasto: u === 'gasto', ingreso: u === 'ingreso', pase: u === 'pase', cuotas: u === 'gasto' && L.isCard(a), cross: u === 'pase' && t && t.currency !== f.get('currency') };
        $$('[data-if]', form).forEach((el) => (el.hidden = !show[el.dataset.if]));
        $('[data-lbl=acc]', form).textContent = u === 'gasto' ? 'Medio de pago' : u === 'ingreso' ? 'Entra en' : 'Desde';
        if (show.cuotas) {
          const n = Math.max(1, +f.get('installments') || 1), am = amt(f.get('amount')) || 0;
          const first = L.cardFirstDue(f.get('mov_date') || L.today(), a.closing_day, a.due_day);
          $('#cuotaHint').textContent = (n > 1 ? n + ' cuotas de ' + money(am / n, f.get('currency')) + '. ' : '') + 'Primer vencimiento: ' + dmy(first) + (a.closing_day ? '' : ' (cargá cierre y vencimiento de la tarjeta para afinarlo)');
        }
      },
      async onSubmit(o) {
        const a = amt(o.amount);
        if (!a || a <= 0) { toast('Ingresá un monto válido', true); return false; }
        const row = { mov_date: o.mov_date, amount: a, currency: o.currency || 'ARS', account_id: nz(o.account_id), description: nz(o.description), to_account_id: null, to_amount: null, installments: 1, category_id: null };
        if (o.ui === 'pase') {
          const t = acc(o.to_account_id);
          if (!t || !row.account_id || t.id === row.account_id) { toast('Elegí cuenta de origen y de destino', true); return false; }
          row.type = L.isCard(t) ? 'pago_tarjeta' : 'transferencia'; row.to_account_id = t.id;
          if (t.currency !== row.currency && !L.isCard(t)) { const ta = amt(o.to_amount); if (!ta) { toast('Indicá el monto que entra en destino', true); return false; } row.to_amount = ta; }
        } else {
          row.type = o.ui; row.category_id = nz(o.ui === 'gasto' ? o.cat_g : o.cat_i);
          if (o.ui === 'gasto' && L.isCard(acc(row.account_id))) row.installments = Math.max(1, +o.installments || 1);
        }
        if (ATT) { row.attachment_path = await uploadAtt(ATT); if (m.attachment_path) removeAtt(m.attachment_path); ATT = null; }
        if (m.id) await upd('fin_movements', m.id, row); else { await ins('fin_movements', row); if (row.account_id) localStorage.setItem('ff_acc', row.account_id); }
        toast('Guardado');
      },
      onDelete: m.id ? async () => { const ls = S.lines.filter((l) => l.movement_id === m.id); await del('fin_movements', m.id); removeAtt(m.attachment_path); for (const l of ls) await upd('fin_statement_lines', l.id, { status: 'pendiente', movement_id: null }); } : null,
    });
  }
  function movRow(m) {
    const a = acc(m.account_id), t = acc(m.to_account_id), c = cat(m.category_id);
    const isT = m.type === 'transferencia' || m.type === 'pago_tarjeta';
    const title = m.description || (isT ? (m.type === 'pago_tarjeta' ? 'Pago de tarjeta' : 'Pase entre cuentas') : (c ? c.name : (m.type === 'gasto' ? 'Gasto' : 'Ingreso')));
    const sub = isT ? (a ? a.name : '—') + ' → ' + (t ? t.name : '—') : [c && m.description ? c.name : null, a ? a.name : (m.loan_id ? 'Recibo de sueldo' : null), m.installments > 1 ? m.installments + ' cuotas' : null, m.attachment_path ? '📎' : null].filter(Boolean).join(' · ');
    const cls = m.type === 'gasto' ? 'neg' : m.type === 'ingreso' ? 'pos' : 'muted';
    return `<li class="item" data-act="editMov" data-id="${m.id}"><span class="ico">${isT ? '⇄' : esc((c && c.icon) || (m.type === 'gasto' ? '•' : '+'))}</span>
      <span class="grow"><b>${esc(title)}</b><small>${esc(sub)}</small></span>
      <span class="amt ${cls}">${m.type === 'gasto' ? '−' : ''}${money(m.amount, m.currency)}<small>${dm(m.mov_date)}</small></span></li>`;
  }
  const monthNav = () => `<div class="monthnav"><button data-act="month" data-k="-1" aria-label="Mes anterior">‹</button><b>${mesName(S.month)}</b><button data-act="month" data-k="1" aria-label="Mes siguiente">›</button></div>`;

  ROUTES.movs = () => {
    const ql = L.norm(S.q);
    const list = S.movs.filter((m) => L.ym(m.mov_date) === S.month).filter((m) => {
      if (!ql) return true;
      const c = cat(m.category_id), a = acc(m.account_id);
      return L.norm([m.description, c && c.name, a && a.name].join(' ')).includes(ql);
    });
    const tot = { g: { ARS: 0, USD: 0 }, i: { ARS: 0, USD: 0 } }; list.forEach((m) => { if (m.type === 'gasto') tot.g[m.currency] += +m.amount; else if (m.type === 'ingreso') tot.i[m.currency] += +m.amount; });
    const body = !list.length ? '<p class="empty">Sin movimientos este mes.</p>' : !wide() ? `<ul class="list card">${list.map(movRow).join('')}</ul>` : `<div class="card tbl"><table class="lft"><thead><tr><th>Fecha</th><th>Descripción</th><th>Categoría</th><th>Cuenta / medio de pago</th><th>Cuotas</th><th>Importe</th></tr></thead><tbody>${list.map((m) => {
      const a = acc(m.account_id), t = acc(m.to_account_id), c = cat(m.category_id), isT = m.type === 'transferencia' || m.type === 'pago_tarjeta';
      return `<tr data-act="editMov" data-id="${m.id}"><td>${dmy(m.mov_date)}</td><td>${esc(m.description || (isT ? (m.type === 'pago_tarjeta' ? 'Pago de tarjeta' : 'Pase entre cuentas') : '—'))}${m.attachment_path ? ' 📎' : ''}</td><td>${isT ? '⇄ Pase' : esc(c ? (c.icon || '') + ' ' + c.name : '—')}</td><td>${esc(isT ? (a ? a.name : '—') + ' → ' + (t ? t.name : '—') : a ? a.name : (m.loan_id ? 'Recibo de sueldo' : '—'))}</td><td>${m.installments > 1 ? m.installments : ''}</td><td class="${m.type === 'gasto' ? 'neg' : m.type === 'ingreso' ? 'pos' : 'muted'}">${m.type === 'gasto' ? '−' : ''}${money(m.amount, m.currency)}</td></tr>`; }).join('')}</tbody>
      <tfoot><tr><td colspan="5">Gastos ${both(tot.g)} · Ingresos ${both(tot.i)}</td><td>${list.length} mov.</td></tr></tfoot></table></div>`;
    return `${monthNav()}<input class="search" placeholder="Buscar…" value="${esc(S.q)}" data-in="search">${body}`;
  };

  // ---------- Inicio ----------
  function monthTotals(ym) {
    const r = { g: { ARS: 0, USD: 0 }, i: { ARS: 0, USD: 0 }, cats: {} };
    S.movs.forEach((m) => {
      if (L.ym(m.mov_date) !== ym) return;
      if (m.type === 'gasto') { r.g[m.currency] += +m.amount; const k = m.category_id || '_'; (r.cats[k] = r.cats[k] || { ARS: 0, USD: 0 })[m.currency] += +m.amount; }
      else if (m.type === 'ingreso') r.i[m.currency] += +m.amount;
    });
    return r;
  }
  function netWorth() {
    const B = L.balances(S.accounts, S.movs), r = { cash: { ARS: 0, USD: 0 }, card: { ARS: 0, USD: 0 }, corp: { ARS: 0, USD: 0 }, loan: { ARS: 0, USD: 0 }, B };
    S.accounts.filter((a) => a.is_active).forEach((a) => { const k = a.kind === 'tarjeta' ? 'card' : a.kind === 'tarjeta_corporativa' ? 'corp' : 'cash'; r[k].ARS += B[a.id].ARS; r[k].USD += B[a.id].USD; });
    S.loans.filter((l) => l.is_active).forEach((l) => (r.loan[l.currency] += L.loanDebt(l)));
    return r;
  }
  const ctx = () => ({ movs: S.movs, accounts: S.accounts, loans: S.loans, workers: S.workers, rates: S.rates, wpays: S.wpays });

  ROUTES.inicio = () => {
    const t = monthTotals(S.month), nw = netWorth(), rate = usdRate();
    const eq = (o) => o.ARS + o.USD * rate;
    const bud = {}; S.budgets.forEach((b) => (bud[b.category_id] = +b.amount));
    const rows = S.cats.filter((c) => c.kind === 'gasto').map((c) => ({ c, v: t.cats[c.id] || { ARS: 0, USD: 0 }, b: bud[c.id] || 0 })).filter((r) => r.v.ARS || r.v.USD || r.b);
    if (t.cats._) rows.push({ c: { name: 'Sin categoría', icon: '•' }, v: t.cats._, b: 0 });
    rows.sort((a, b) => eq(b.v) - eq(a.v));
    const max = Math.max(1, ...rows.map((r) => Math.max(eq(r.v), r.b)));
    const budTot = rows.reduce((s, r) => s + r.b, 0);
    const now = L.ym(L.today());
    const prox = L.projection(ctx(), now, 2).flatMap((b) => b.items).filter((i) => i.kind !== 'personal' && i.due && i.due >= L.today()).sort((a, b) => (a.due < b.due ? -1 : 1)).slice(0, 6);
    const unpaid = S.wpays.filter((p) => !p.paid), pend = S.lines.filter((l) => l.status === 'pendiente').length;
    return `${monthNav()}<div class="dash"><div>
      <div class="kpis"><div class="card kpi"><small>Gastos del mes</small><b class="neg">${both(t.g)}</b>${budTot ? `<small>Presupuesto ${money(budTot, 'ARS')}</small>` : ''}</div>
        <div class="card kpi"><small>Ingresos del mes</small><b class="pos">${both(t.i)}</b></div></div>
      ${unpaid.length || pend ? `<div class="card alert">${unpaid.length ? `<a href="#/personal">💸 ${unpaid.length} pago${unpaid.length > 1 ? 's' : ''} al personal pendiente${unpaid.length > 1 ? 's' : ''}: ${money(unpaid.reduce((s, p) => s + +p.total, 0), 'ARS')}</a>` : ''}${pend ? `<a href="#/extractos">🧾 ${pend} línea${pend > 1 ? 's' : ''} de extracto por conciliar</a>` : ''}</div>` : ''}
      <h3>Por categoría</h3>
      ${rows.length ? `<div class="card">${rows.map((r) => {
        const v = eq(r.v), over = r.b && v > r.b;
        return `<div class="bar"><div class="bar-h"><span>${esc(r.c.icon || '')} ${esc(r.c.name)}</span><span class="${over ? 'neg' : ''}">${money(r.v.ARS, 'ARS')}${r.v.USD ? ' + ' + money(r.v.USD, 'USD') : ''}${r.b ? ' <small>/ ' + num(r.b) + '</small>' : ''}</span></div>
          <div class="track"><i class="${over ? 'over' : ''}" style="width:${Math.min(100, (v / max) * 100).toFixed(1)}%"></i>${r.b ? `<u style="left:${Math.min(100, (r.b / max) * 100).toFixed(1)}%"></u>` : ''}</div></div>`;
      }).join('')}</div>` : '<p class="empty">Todavía no hay gastos cargados este mes. Tocá el botón + para empezar.</p>'}
      </div><div><h3>Posición</h3>
      <div class="card"><div class="kv"><span>Disponible (bancos, inversiones, efectivo)</span><b>${both(nw.cash)}</b></div>
        <div class="kv"><span>Deuda en tarjetas</span><b class="neg">${both(nw.card)}</b></div>
        <div class="kv"><span>Deuda con el accionista (corporativas)</span><b class="neg">${both(nw.corp)}</b></div>
        <div class="kv"><span>Préstamos y leasing</span><b class="neg">${both(nw.loan)}</b></div></div>
      <h3>Próximos vencimientos</h3>
      ${prox.length ? `<ul class="list card">${prox.map((i) => `<li class="item"><span class="ico">${i.kind === 'tarjeta' ? '💳' : '🚗'}</span><span class="grow"><b>${esc(i.label)}</b><small>Vence ${dmy(i.due)}${i.payroll ? ' · por recibo de sueldo' : ''}</small></span><span class="amt">${money(i.amount, i.currency)}</span></li>`).join('')}</ul>` : '<p class="empty">Sin vencimientos cargados.</p>'}</div></div>`;
  };

  // ---------- Flujo ----------
  ROUTES.flujo = () => {
    const P = L.projection(ctx(), L.ym(L.today()), 12);
    const tot = { ARS: 0, USD: 0 }; P.forEach((b) => b.items.forEach((i) => { if (i.kind !== 'personal') tot[i.currency] += i.amount; }));
    S._proj = P;
    if (wide()) return flujoWide(P, tot);
    return `<h2>Flujo comprometido</h2><p class="muted">Cuotas de tarjeta, préstamos y personal, por mes de pago. Total ya comprometido a 12 meses (sin personal): <b>${both(tot)}</b></p>
      ${P.map((b, bi) => `<div class="card"><div class="kv head"><b>${mesName(b.ym)}</b><b>${both(b.total)}</b></div>
        ${b.items.length ? b.items.map((i, ii) => `<div class="kv ${i.kind === 'tarjeta' ? 'tap' : ''}" ${i.kind === 'tarjeta' ? `data-act="projDetail" data-b="${bi}" data-i="${ii}"` : ''}><span>${i.kind === 'tarjeta' ? '💳' : i.kind === 'prestamo' ? '🚗' : '🧹'} ${esc(i.label)}${i.payroll ? ' <small>(recibo)</small>' : ''}</span><span>${money(i.amount, i.currency)}</span></div>`).join('') : '<p class="empty sm">Sin compromisos.</p>'}</div>`).join('')}`;
  };

  function flujoWide(P, tot) {
    const ORD = { tarjeta: 0, prestamo: 1, personal: 2 }, ICO = { tarjeta: '💳', prestamo: '🚗', personal: '🧹' };
    const nameOf = (i) => (i.kind === 'tarjeta' ? i.label : i.kind === 'prestamo' ? ((S.loans.find((l) => l.id === i.ref) || {}).name || i.label) + (i.payroll ? ' (recibo)' : '') : ((S.workers.find((w) => w.id === i.ref) || {}).name || i.label) + ' (estimado)');
    const tables = ['ARS', 'USD'].map((cur) => {
      const rows = {};
      P.forEach((b, bi) => b.items.forEach((i, ii) => { if (i.currency !== cur) return; const k = i.kind + '|' + i.ref, r = rows[k] || (rows[k] = { kind: i.kind, label: nameOf(i), cells: {}, tot: 0 }), c = r.cells[bi] || (r.cells[bi] = { v: 0 }); c.v += i.amount; c.i = ii; r.tot += i.amount; }));
      const list = Object.values(rows).sort((a, b) => ORD[a.kind] - ORD[b.kind] || b.tot - a.tot);
      if (!list.length) return '';
      return `<h3>${cur === 'USD' ? 'En dólares' : 'En pesos'}</h3><div class="card tbl"><table class="mx"><thead><tr><th>Concepto</th>${P.map((b) => `<th>${MES[+b.ym.slice(5) - 1].slice(0, 3)} ${b.ym.slice(2, 4)}</th>`).join('')}<th>Total</th></tr></thead><tbody>
        ${list.map((r) => `<tr><td>${ICO[r.kind]} ${esc(r.label)}</td>${P.map((b, bi) => { const c = r.cells[bi]; return c ? `<td ${r.kind === 'tarjeta' ? `class="tap" data-act="projDetail" data-b="${bi}" data-i="${c.i}"` : ''}>${nf0.format(c.v)}</td>` : '<td class="muted">–</td>'; }).join('')}<td><b>${nf0.format(r.tot)}</b></td></tr>`).join('')}</tbody>
        <tfoot><tr><td>Total</td>${P.map((b) => `<td>${nf0.format(b.total[cur])}</td>`).join('')}<td>${nf0.format(list.reduce((s, r) => s + r.tot, 0))}</td></tr></tfoot></table></div>`;
    }).join('');
    return `<h2>Flujo comprometido</h2><p class="muted">Cuotas de tarjeta, préstamos y personal, por mes de pago. Total ya comprometido a 12 meses (sin personal): <b>${both(tot)}</b>. Tocá una celda de tarjeta para ver los consumos.</p>${tables || '<p class="empty">Sin compromisos cargados.</p>'}`;
  }

  // ---------- Más ----------
  ROUTES.mas = () => {
    const pend = S.lines.filter((l) => l.status === 'pendiente').length;
    const it = (h, i, t, s) => `<a class="item" href="#/${h}"><span class="ico">${i}</span><span class="grow"><b>${t}</b><small>${s}</small></span><span class="muted">›</span></a>`;
    return `<h2>Más</h2><div class="list card">
      ${it('cuentas', '🏦', 'Cuentas y tarjetas', 'Bancos, inversiones, efectivo, tarjetas')}
      ${it('personal', '🧹', 'Personal', 'Liquidación semanal, aumentos, pagos')}
      ${it('prestamos', '🚗', 'Préstamos y leasing', 'Cronogramas y saldo de deuda')}
      ${it('extractos', '🧾', 'Extractos y conciliación', pend ? pend + ' líneas pendientes' : 'Importar Excel o CSV del banco')}
      ${it('presupuesto', '🎯', 'Presupuesto', 'Tope mensual por categoría')}
      ${it('categorias', '🏷️', 'Categorías', 'Gastos e ingresos')}
      ${it('familia', '👪', 'Familia y ajustes', 'Invitar, tipo de cambio, salir')}</div>`;
  };

  // ---------- Cuentas ----------
  ROUTES.cuentas = () => {
    const B = L.balances(S.accounts, S.movs);
    return `<h2>Cuentas y tarjetas</h2>${Object.keys(KIND).map((k) => {
      const list = S.accounts.filter((a) => a.kind === k);
      if (!list.length) return '';
      return `<h3>${KIND[k]}</h3><ul class="list card">${list.map((a) => `<li class="item ${a.is_active ? '' : 'off'}" data-act="editAcc" data-id="${a.id}"><span class="grow"><b>${esc(a.name)}</b><small>${esc([a.institution, a.holder, L.isCard(a) && a.closing_day ? 'cierra ' + a.closing_day + ' · vence ' + (a.due_day || '?') : null].filter(Boolean).join(' · '))}</small></span>
        <span class="amt ${L.isCard(a) ? 'neg' : ''}">${both(B[a.id])}<small>${L.isCard(a) ? 'deuda' : 'saldo'}</small></span></li>`).join('')}</ul>`;
    }).join('')}<button class="btn pri wide" data-act="editAcc">Agregar cuenta o tarjeta</button>`;
  };
  function accForm(a) {
    a = a || { kind: 'banco', currency: 'ARS', is_active: true, opening_balance: 0 };
    sheet(a.id ? 'Editar cuenta' : 'Nueva cuenta o tarjeta', `
      ${fld('Tipo', sel('kind', Object.keys(KIND1).map((k) => [k, KIND1[k]]), a.kind))}
      ${fld('Nombre', inp('name', a.name, 'required placeholder="Ej.: Galicia caja de ahorro, Visa Macro"'))}
      <div class="row">${fld('Banco / entidad', inp('institution', a.institution), 'grow')}${fld('Titular', inp('holder', a.holder), 'grow')}</div>
      <div class="row">${fld('Moneda principal', seg('currency', [['ARS', '$'], ['USD', 'US$']], a.currency))}<label class="grow"><span data-lbl="ob">Saldo inicial</span>${money_in('opening_balance', a.opening_balance)}</label></div>
      ${fld('Fecha del saldo inicial', inp('opening_date', a.opening_date, 'type="date"'))}
      <div class="row" data-if="card">${fld('Día de cierre', inp('closing_day', a.closing_day, 'type="number" min="1" max="31"'), 'grow')}${fld('Día de vencimiento', inp('due_day', a.due_day, 'type="number" min="1" max="31"'), 'grow')}</div>
      <label class="check"><input type="checkbox" name="is_active" ${a.is_active ? 'checked' : ''}> Activa</label>`, {
      onInput(form) { const k = new FormData(form).get('kind'), c = k.startsWith('tarjeta'); $$('[data-if=card]', form).forEach((e) => (e.hidden = !c)); $('[data-lbl=ob]', form).textContent = c ? 'Deuda inicial' : 'Saldo inicial'; },
      async onSubmit(o) {
        const c = o.kind.startsWith('tarjeta');
        const row = { kind: o.kind, name: o.name, institution: nz(o.institution), holder: nz(o.holder), currency: o.currency, opening_balance: amt(o.opening_balance) || 0, opening_date: nz(o.opening_date), closing_day: c ? +o.closing_day || null : null, due_day: c ? +o.due_day || null : null, is_active: o.is_active === 'on' };
        if (!row.name) { toast('Falta el nombre', true); return false; }
        if (a.id) await upd('fin_accounts', a.id, row); else await ins('fin_accounts', row);
      },
      onDelete: a.id ? async () => { if (S.movs.some((m) => m.account_id === a.id || m.to_account_id === a.id)) throw new Error('Tiene movimientos: desactivala en lugar de eliminarla.'); await del('fin_accounts', a.id); } : null,
    });
  }

  // ---------- Personal ----------
  const FREQ = { semanal: 'semanal', quincenal: 'quincenal', mensual: 'mensual' };
  ROUTES.personal = (id) => {
    if (id) return workerDetail(id);
    const unpaid = S.wpays.filter((p) => !p.paid);
    return `<h2>Personal</h2>
      ${unpaid.length ? `<h3>Pendientes de pago</h3><ul class="list card">${unpaid.map((p) => { const w = S.workers.find((x) => x.id === p.worker_id); return `<li class="item" data-act="payWp" data-id="${p.id}"><span class="grow"><b>${esc(w ? w.name : '')}</b><small>${dm(p.period_start)} al ${dm(p.period_end)}${p.hours ? ' · ' + num(p.hours) + ' h' : ''}</small></span><span class="amt">${money(p.total, 'ARS')}<small>marcar pagado</small></span></li>`; }).join('')}</ul>` : ''}
      ${S.workers.length ? `<ul class="list card">${S.workers.map((w) => { const r = L.rateAt(S.rates, w.id, L.today());
        return `<li class="item ${w.is_active ? '' : 'off'}"><a class="grow" href="#/personal/${w.id}"><b>${esc(w.name)}</b><small>${esc([w.role, r ? (w.pay_mode === 'hora' ? money(r.hourly_rate, 'ARS') + '/h' : money(r.period_amount, 'ARS') + ' ' + FREQ[w.frequency]) : 'sin valor cargado', r && +r.viatico ? 'viático ' + money(r.viatico, 'ARS') : null].filter(Boolean).join(' · '))}</small></a>
          <button class="btn sm pri" data-act="liquidar" data-id="${w.id}">Liquidar</button></li>`; }).join('')}</ul>` : '<p class="empty">Cargá a las personas que trabajan en casa: empleadas por hora, jardinero, etc.</p>'}
      <button class="btn pri wide" data-act="editWorker">Agregar persona</button>`;
  };
  function workerDetail(id) {
    const w = S.workers.find((x) => x.id === id); if (!w) return '<p class="empty">No encontrado.</p>';
    const rates = S.rates.filter((r) => r.worker_id === id), pays = S.wpays.filter((p) => p.worker_id === id);
    const val = (r) => (w.pay_mode === 'hora' ? +r.hourly_rate : +r.period_amount) || 0;
    const y = L.today().slice(0, 4), paidY = pays.filter((p) => p.period_end.slice(0, 4) === y).reduce((s, p) => s + +p.total, 0);
    return `<a class="back" href="#/personal">‹ Personal</a><h2>${esc(w.name)}</h2><p class="muted">${esc([w.role, w.pay_mode === 'hora' ? 'por hora' : 'monto fijo', 'pago ' + FREQ[w.frequency]].filter(Boolean).join(' · '))}</p>
      <div class="row"><button class="btn pri grow" data-act="liquidar" data-id="${id}">Liquidar período</button><button class="btn" data-act="editWorker" data-id="${id}">Editar</button></div>
      <div class="kpis"><div class="card kpi"><small>Pagado en ${y}</small><b>${money(paidY, 'ARS')}</b></div><div class="card kpi"><small>SAC estimado del semestre</small><b>${money(L.sacEstimate(S.wpays, id, L.today()), 'ARS')}</b></div></div>
      <h3>Valores y aumentos</h3><ul class="list card">${rates.map((r, i) => { const prev = rates[i + 1], pct = prev && val(prev) ? (val(r) / val(prev) - 1) * 100 : null;
        return `<li class="item" data-act="editRate" data-id="${r.id}"><span class="grow"><b>${money(val(r), 'ARS')}${w.pay_mode === 'hora' ? '/h' : ''}</b><small>Desde ${dmy(r.valid_from)}${+r.viatico ? ' · viático ' + money(r.viatico, 'ARS') : ''}${r.note ? ' · ' + esc(r.note) : ''}</small></span>${pct != null ? `<span class="amt ${pct >= 0 ? 'pos' : 'neg'}">${pct >= 0 ? '+' : ''}${pct.toFixed(1).replace('.', ',')}%</span>` : ''}</li>`; }).join('') || '<li class="empty sm">Sin valores cargados.</li>'}</ul>
      <button class="btn wide" data-act="editRate" data-w="${id}">Cargar aumento / nuevo valor</button>
      <h3>Liquidaciones</h3><ul class="list card">${pays.map((p) => `<li class="item" data-act="editWp" data-id="${p.id}"><span class="grow"><b>${dm(p.period_start)} al ${dmy(p.period_end)}</b><small>${[p.hours ? num(p.hours) + ' h × ' + money(p.rate, 'ARS') : null, +p.viatico ? 'viático ' + money(p.viatico, 'ARS') : null, +p.extra ? 'extra ' + money(p.extra, 'ARS') : null].filter(Boolean).join(' · ')}</small></span><span class="amt">${money(p.total, 'ARS')}<small class="${p.paid ? 'pos' : 'neg'}">${p.paid ? 'pagado ' + dm(p.paid_date) : 'pendiente'}</small></span></li>`).join('') || '<li class="empty sm">Sin liquidaciones.</li>'}</ul>`;
  }
  function workerForm(w) {
    const isNew = !w; w = w || { pay_mode: 'hora', frequency: 'semanal', is_active: true };
    sheet(isNew ? 'Nueva persona' : 'Editar persona', `
      ${fld('Nombre', inp('name', w.name, 'required'))}${fld('Tarea', inp('role', w.role, 'placeholder="Empleada doméstica, jardinero…"'))}
      <div class="row">${fld('Cobra', seg('pay_mode', [['hora', 'Por hora'], ['fijo', 'Monto fijo']], w.pay_mode))}${fld('Frecuencia', sel('frequency', [['semanal', 'Semanal'], ['quincenal', 'Quincenal'], ['mensual', 'Mensual']], w.frequency), 'grow')}</div>
      ${fld('Categoría del gasto', sel('category_id', catOpts('gasto'), w.category_id || (catByName('Personal doméstico') || {}).id))}
      ${isNew ? `<div class="row"><label class="grow"><span data-lbl="val">Valor hora</span>${money_in('value', '')}</label>${fld('Viático por período', money_in('viatico', ''), 'grow')}</div>${fld('Vigente desde', inp('valid_from', L.today(), 'type="date"'))}` : `<label class="check"><input type="checkbox" name="is_active" ${w.is_active ? 'checked' : ''}> Activa</label>`}`, {
      onInput(form) { const l = $('[data-lbl=val]', form); if (l) l.textContent = new FormData(form).get('pay_mode') === 'hora' ? 'Valor hora' : 'Monto por período'; },
      async onSubmit(o) {
        if (!o.name) { toast('Falta el nombre', true); return false; }
        const row = { name: o.name, role: nz(o.role), pay_mode: o.pay_mode, frequency: o.frequency, category_id: nz(o.category_id) };
        if (isNew) {
          const nw = await ins('fin_workers', row), v = amt(o.value);
          if (v || amt(o.viatico)) await ins('fin_worker_rates', { worker_id: nw.id, valid_from: o.valid_from || L.today(), hourly_rate: o.pay_mode === 'hora' ? v : null, period_amount: o.pay_mode === 'fijo' ? v : null, viatico: amt(o.viatico) || 0, note: 'Valor inicial' });
        } else { row.is_active = o.is_active === 'on'; await upd('fin_workers', w.id, row); }
      },
      onDelete: !isNew ? async () => { await del('fin_workers', w.id); S.rates = S.rates.filter((r) => r.worker_id !== w.id); S.wpays = S.wpays.filter((p) => p.worker_id !== w.id); location.hash = '#/personal'; } : null,
    });
  }
  function rateForm(r, workerId) {
    const w = S.workers.find((x) => x.id === (r ? r.worker_id : workerId)), cur = L.rateAt(S.rates, w.id, L.today());
    const base = r || { valid_from: L.today(), viatico: cur ? cur.viatico : 0 }, hora = w.pay_mode === 'hora';
    const curVal = cur ? (hora ? +cur.hourly_rate : +cur.period_amount) : 0;
    sheet(r ? 'Editar valor' : 'Aumento / nuevo valor', `
      ${!r && curVal ? `<p class="hint">Valor actual: ${money(curVal, 'ARS')}${hora ? '/h' : ''}. Podés cargar el porcentaje o el valor nuevo.</p>${fld('Aumento %', inp('pct', '', 'inputmode="decimal" placeholder="Ej.: 5"'))}` : ''}
      <div class="row">${fld(hora ? 'Valor hora' : 'Monto por período', money_in('value', r ? (hora ? r.hourly_rate : r.period_amount) : ''), 'grow')}${fld('Viático por período', money_in('viatico', base.viatico), 'grow')}</div>
      ${fld('Vigente desde', inp('valid_from', base.valid_from, 'type="date" required'))}${fld('Nota', inp('note', base.note, 'placeholder="Ej.: paritaria diciembre"'))}`, {
      onInput(form) { const p = $('[name=pct]', form); if (p && document.activeElement === p) { const x = amt(p.value); if (x != null) $('[name=value]', form).value = String(L.round2(curVal * (1 + x / 100))).replace('.', ','); } },
      async onSubmit(o) {
        const v = amt(o.value); if (!v) { toast('Falta el valor', true); return false; }
        const row = { worker_id: w.id, valid_from: o.valid_from, hourly_rate: hora ? v : null, period_amount: hora ? null : v, viatico: amt(o.viatico) || 0, note: nz(o.note) };
        if (r) await upd('fin_worker_rates', r.id, row); else await ins('fin_worker_rates', row);
      },
      onDelete: r ? async () => del('fin_worker_rates', r.id) : null,
    });
  }
  function payMovement(w, total, date, accountId, label) {
    return ins('fin_movements', { type: 'gasto', mov_date: date, amount: total, currency: 'ARS', account_id: nz(accountId), category_id: w.category_id || (catByName('Personal doméstico') || {}).id || null, description: label, source: 'personal' });
  }
  function liquidar(w, p) {
    const t = L.today();
    let ps, pe;
    if (p) { ps = p.period_start; pe = p.period_end; }
    else if (w.frequency === 'mensual') { ps = t.slice(0, 8) + '01'; pe = L.mkDate(+t.slice(0, 4), +t.slice(5, 7), 31); }
    else if (w.frequency === 'quincenal') { const d = +t.slice(8, 10); ps = t.slice(0, 8) + (d <= 15 ? '01' : '16'); pe = d <= 15 ? t.slice(0, 8) + '15' : L.mkDate(+t.slice(0, 4), +t.slice(5, 7), 31); }
    else [ps, pe] = L.weekRange(t);
    const hora = w.pay_mode === 'hora';
    sheet((p ? 'Liquidación · ' : 'Liquidar · ') + w.name, `
      <div class="row">${fld('Desde', inp('period_start', ps, 'type="date" required'), 'grow')}${fld('Hasta', inp('period_end', pe, 'type="date" required'), 'grow')}</div>
      ${hora ? `<div class="row">${fld('Horas trabajadas', inp('hours', p ? p.hours : '', 'inputmode="decimal" class="big" placeholder="0"'), 'grow')}${fld('Valor hora', money_in('rate', p ? p.rate : ''), 'grow')}</div>` : fld('Monto del período', money_in('rate', p ? p.base_amount : ''))}
      <div class="row">${fld('Viático', money_in('viatico', p ? p.viatico : ''), 'grow')}${fld('Extra / descuento', money_in('extra', p ? p.extra : ''), 'grow')}</div>
      ${fld('Detalle del extra', inp('extra_note', p ? p.extra_note : '', 'placeholder="Opcional"'))}
      <div class="total"><small>A transferir</small><b id="liqTot">$ 0</b><small id="liqDet"></small></div>
      <label class="check"><input type="checkbox" name="paid" ${p && p.paid ? 'checked' : ''}> Ya está pagado</label>
      <div data-if="paid"><div class="row">${fld('Pagado desde', sel('account_id', accOpts((a) => !L.isCard(a), 'Sin cuenta'), p ? p.account_id : (localStorage.getItem('ff_payacc') || '')), 'grow')}${fld('Fecha de pago', inp('paid_date', (p && p.paid_date) || t, 'type="date"'), 'grow')}</div></div>`, {
      ok: 'Guardar liquidación',
      onInput(form) {
        const f = new FormData(form);
        if (!p && !form._pre) { // precarga valor y viático vigentes al cierre del período
          const r = L.rateAt(S.rates, w.id, f.get('period_end') || t);
          if (r) { $('[name=rate]', form).value = String(hora ? r.hourly_rate || '' : r.period_amount || '').replace('.', ','); $('[name=viatico]', form).value = String(+r.viatico || '').replace('.', ','); }
          form._pre = true;
        }
        const g = new FormData(form), rate = amt(g.get('rate')) || 0, hrs = amt(g.get('hours')) || 0;
        const base = hora ? L.round2(hrs * rate) : rate, v = amt(g.get('viatico')) || 0, e = amt(g.get('extra')) || 0;
        $('#liqTot').textContent = money(base + v + e, 'ARS');
        $('#liqDet').textContent = (hora ? num(hrs) + ' h × ' + money(rate, 'ARS') + ' = ' + money(base, 'ARS') : 'Base ' + money(base, 'ARS')) + (v ? ' + viático ' + money(v, 'ARS') : '') + (e ? ' + extra ' + money(e, 'ARS') : '');
        $$('[data-if=paid]', form).forEach((el) => (el.hidden = !g.get('paid')));
      },
      async onSubmit(o) {
        const rate = amt(o.rate) || 0, hrs = hora ? amt(o.hours) || 0 : null, base = hora ? L.round2(hrs * rate) : rate, v = amt(o.viatico) || 0, e = amt(o.extra) || 0, total = L.round2(base + v + e);
        if (total <= 0) { toast('El total da cero: revisá horas y valor', true); return false; }
        const paid = o.paid === 'on';
        const row = { worker_id: w.id, period_start: o.period_start, period_end: o.period_end, hours: hrs, rate: hora ? rate : null, base_amount: base, viatico: v, extra: e, extra_note: nz(o.extra_note), total, paid, paid_date: paid ? o.paid_date || t : null, account_id: paid ? nz(o.account_id) : null };
        const label = w.name + ' · ' + dm(o.period_start) + ' al ' + dm(o.period_end);
        let mid = p ? p.movement_id : null;
        if (paid && mid && S.movs.some((m) => m.id === mid)) await upd('fin_movements', mid, { amount: total, mov_date: row.paid_date, account_id: row.account_id });
        else if (paid) mid = (await payMovement(w, total, row.paid_date, row.account_id, label)).id;
        else if (mid) { await del('fin_movements', mid); mid = null; }
        row.movement_id = mid;
        if (paid && row.account_id) localStorage.setItem('ff_payacc', row.account_id);
        if (p) await upd('fin_worker_payments', p.id, row); else await ins('fin_worker_payments', row);
        toast('A transferir a ' + w.name + ': ' + money(total, 'ARS'));
      },
      onDelete: p ? async () => { if (p.movement_id && S.movs.some((m) => m.id === p.movement_id)) await del('fin_movements', p.movement_id); await del('fin_worker_payments', p.id); } : null,
    });
  }

  // ---------- Préstamos ----------
  ROUTES.prestamos = (id) => {
    if (id) return loanDetail(id);
    return `<h2>Préstamos y leasing</h2>${S.loans.length ? `<ul class="list card">${S.loans.map((l) => { const pend = L.loanPending(l), nx = pend[0];
      return `<li class="item ${l.is_active ? '' : 'off'}"><a class="grow" href="#/prestamos/${l.id}"><b>${esc(l.name)}</b><small>${esc([l.kind === 'leasing' ? 'Leasing' : 'Préstamo', (l.paid_installments || 0) + '/' + l.n_installments + ' pagas', nx ? 'próx. ' + dmy(nx.due) + ' ' + money(nx.payment, l.currency) : 'cancelado', l.pay_mode === 'descuento_sueldo' ? 'por recibo' : null].filter(Boolean).join(' · '))}</small></a><span class="amt neg">${money(L.loanDebt(l), l.currency)}<small>saldo</small></span></li>`; }).join('')}</ul>` : '<p class="empty">Cargá el préstamo del auto y el leasing para ver cuotas y saldo hacia adelante.</p>'}
      <button class="btn pri wide" data-act="editLoan">Agregar préstamo o leasing</button>`;
  };
  function loanDetail(id) {
    const l = S.loans.find((x) => x.id === id); if (!l) return '<p class="empty">No encontrado.</p>';
    const sch = L.loanSchedule(l), paid = l.paid_installments || 0, nx = sch.find((r) => r.n > paid);
    const rest = sch.filter((r) => r.n > paid).reduce((s, r) => s + r.payment, 0);
    return `<a class="back" href="#/prestamos">‹ Préstamos</a><h2>${esc(l.name)}</h2><p class="muted">${esc([l.lender, l.annual_rate ? 'TNA ' + String(l.annual_rate).replace('.', ',') + '%' : null, l.pay_mode === 'descuento_sueldo' ? 'se descuenta del recibo de sueldo' : (acc(l.account_id) || {}).name].filter(Boolean).join(' · '))}</p>
      <div class="kpis"><div class="card kpi"><small>${l.annual_rate ? 'Saldo de capital' : 'Saldo pendiente'}</small><b class="neg">${money(L.loanDebt(l), l.currency)}</b></div><div class="card kpi"><small>Total de cuotas por pagar</small><b>${money(rest, l.currency)}</b></div></div>
      <div class="row">${nx ? `<button class="btn pri grow" data-act="payLoan" data-id="${id}">Registrar pago ${nx.final ? 'opción de compra' : 'cuota ' + nx.n}</button>` : ''}<button class="btn" data-act="editLoan" data-id="${id}">Editar</button></div>
      <h3>Cronograma</h3><div class="card tbl"><table><thead><tr><th>#</th><th>Vence</th><th>Cuota</th>${l.annual_rate ? '<th>Interés</th>' : ''}<th>Saldo</th></tr></thead><tbody>
      ${sch.map((r) => `<tr class="${r.n <= paid ? 'done' : ''}"><td>${r.final ? 'OC' : r.n}</td><td>${dmy(r.due)}</td><td>${num(r.payment)}</td>${l.annual_rate ? `<td>${num(r.interest)}</td>` : ''}<td>${num(r.balance)}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function loanForm(l) {
    const isNew = !l; l = l || { kind: 'prestamo', currency: 'ARS', pay_mode: 'cuenta', is_active: true, paid_installments: 0, first_due: L.today() };
    sheet(isNew ? 'Nuevo préstamo o leasing' : 'Editar', `
      ${seg('kind', [['prestamo', 'Préstamo'], ['leasing', 'Leasing']], l.kind)}
      ${fld('Nombre', inp('name', l.name, 'required placeholder="Ej.: Prendario auto, Leasing camioneta"'))}
      <div class="row">${fld('Acreedor', inp('lender', l.lender), 'grow')}${fld('Moneda', seg('currency', [['ARS', '$'], ['USD', 'US$']], l.currency))}</div>
      <div class="row">${fld('Capital original', money_in('principal', l.principal), 'grow')}${fld('TNA %', inp('annual_rate', l.annual_rate == null ? '' : String(l.annual_rate).replace('.', ','), 'inputmode="decimal"'), 'grow')}</div>
      <div class="row">${fld('Cantidad de cuotas', inp('n_installments', l.n_installments, 'type="number" min="1" required'), 'grow')}${fld('Cuotas ya pagas', inp('paid_installments', l.paid_installments || 0, 'type="number" min="0"'), 'grow')}</div>
      <div class="row">${fld('Vencimiento 1.ª cuota', inp('first_due', l.first_due, 'type="date" required'), 'grow')}${fld('Cuota fija (opcional)', money_in('fixed_installment', l.fixed_installment), 'grow')}</div>
      ${fld('Opción de compra / pago final (opcional)', money_in('final_payment', l.final_payment))}
      ${fld('Cómo se paga', seg('pay_mode', [['cuenta', 'Desde una cuenta'], ['descuento_sueldo', 'Descuento por recibo']], l.pay_mode))}
      <label data-if="cuenta">Cuenta de débito${sel('account_id', accOpts((a) => !L.isCard(a), 'Sin definir'), l.account_id)}</label>
      ${fld('Categoría del gasto', sel('category_id', catOpts('gasto'), l.category_id || (catByName('Autos y combustible') || {}).id))}
      <p class="hint" id="loanHint"></p>
      ${isNew ? '' : `<label class="check"><input type="checkbox" name="is_active" ${l.is_active ? 'checked' : ''}> Vigente</label>`}`, {
      onInput(form) {
        const f = new FormData(form); $$('[data-if=cuenta]', form).forEach((e) => (e.hidden = f.get('pay_mode') !== 'cuenta'));
        const tmp = readLoan(Object.fromEntries(f)); let h = 'Con capital y TNA se calcula por sistema francés. Si solo conocés la cuota, cargá "Cuota fija".';
        if (tmp.n_installments && tmp.first_due && (tmp.fixed_installment || tmp.principal)) { const s = L.loanSchedule(tmp); h = 'Cuota: ' + money(s[0].payment, tmp.currency) + ' · última: ' + dmy(s[s.length - 1].due); }
        $('#loanHint').textContent = h;
      },
      async onSubmit(o) {
        const row = readLoan(o);
        if (!row.name || !row.n_installments || !row.first_due) { toast('Faltan nombre, cuotas o primer vencimiento', true); return false; }
        if (!row.fixed_installment && !row.principal) { toast('Cargá el capital o la cuota fija', true); return false; }
        if (!isNew) row.is_active = o.is_active === 'on';
        if (isNew) await ins('fin_loans', row); else await upd('fin_loans', l.id, row);
      },
      onDelete: !isNew ? async () => { await del('fin_loans', l.id); location.hash = '#/prestamos'; } : null,
    });
  }
  function readLoan(o) {
    return { kind: o.kind, name: o.name, lender: nz(o.lender), currency: o.currency || 'ARS', principal: amt(o.principal), annual_rate: amt(o.annual_rate), n_installments: +o.n_installments || 0, paid_installments: +o.paid_installments || 0, first_due: nz(o.first_due), fixed_installment: amt(o.fixed_installment), final_payment: amt(o.final_payment), pay_mode: o.pay_mode || 'cuenta', account_id: o.pay_mode === 'cuenta' ? nz(o.account_id) : null, category_id: nz(o.category_id) };
  }
  function payLoan(l) {
    const r = L.loanPending(l)[0]; if (!r) return;
    const payroll = l.pay_mode === 'descuento_sueldo';
    sheet('Pago · ' + l.name, `<p class="hint">${r.final ? 'Opción de compra' : 'Cuota ' + r.n + ' de ' + l.n_installments} · vence ${dmy(r.due)}${payroll ? ' · se descuenta del recibo de sueldo, no mueve ninguna cuenta.' : ''}</p>
      <div class="row">${fld('Importe pagado', money_in('amount', r.payment, 'required'), 'grow')}${fld('Fecha', inp('date', r.due <= L.today() ? r.due : L.today(), 'type="date" required'), 'grow')}</div>
      ${payroll ? '' : fld('Pagado desde', sel('account_id', accOpts((a) => !L.isCard(a), 'Sin cuenta'), l.account_id))}`, {
      ok: 'Registrar pago',
      async onSubmit(o) {
        const a = amt(o.amount); if (!a) { toast('Falta el importe', true); return false; }
        await ins('fin_movements', { type: 'gasto', mov_date: o.date, amount: a, currency: l.currency, account_id: payroll ? null : nz(o.account_id), category_id: l.category_id, description: l.name + (r.final ? ' · opción de compra' : ' · cuota ' + r.n + '/' + l.n_installments), loan_id: l.id, loan_installment: r.n, source: 'prestamo', notes: payroll ? 'Descuento por recibo de sueldo' : null });
        await upd('fin_loans', l.id, { paid_installments: r.n });
      },
    });
  }

  // ---------- Extractos y conciliación ----------
  let IMP = null;
  function loadScript(src) { return new Promise((ok, ko) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => ko(new Error('No se pudo cargar el lector de Excel. Probá con CSV.')); document.head.appendChild(s); }); }
  async function readFile(file) {
    if (/\.(csv|txt)$/i.test(file.name)) {
      const buf = await file.arrayBuffer(); let text;
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { text = new TextDecoder('windows-1252').decode(buf); }
      return L.parseCSV(text);
    }
    if (!window.XLSX) await loadScript('https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js');
    const wb = window.XLSX.read(await file.arrayBuffer(), { cellDates: true });
    return window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
  }
  function recCtx() {
    const pend = S.lines.filter((l) => l.status === 'pendiente');
    return { movs: S.movs, lines: pend, rules: S.rules, accById: byId(S.accounts), linked: new Set(S.lines.filter((l) => l.movement_id).map((l) => l.movement_id)) };
  }
  function sugText(l, s) {
    if (s.kind === 'match') return 'Conciliar con: ' + (s.mov.description || (cat(s.mov.category_id) || {}).name || (s.mov.type === 'pago_tarjeta' ? 'pago de tarjeta' : s.mov.type === 'transferencia' ? 'pase entre cuentas' : 'movimiento')) + ' (' + dm(s.mov.mov_date) + ')';
    if (s.kind === 'pair') return 'Pase con ' + (acc(s.other.account_id) || {}).name;
    if (s.kind === 'rule') return s.rule.action === 'categoria' ? 'Categoría: ' + ((cat(s.rule.category_id) || {}).name || '?') : s.rule.action === 'transferencia' ? 'Pase con ' + ((acc(s.rule.counter_account_id) || {}).name || '?') : 'Ignorar';
    return '';
  }
  ROUTES.extractos = () => {
    const c = recCtx(), list = c.lines.filter((l) => !S.recAcc || l.account_id === S.recAcc);
    const sug = list.map((l) => ({ l, s: L.suggest(l, c) }));
    const safe = sug.filter((x) => x.s.conf === 'alta').length;
    S._sug = sug;
    return `<h2>Extractos y conciliación</h2>
      <div class="card"><h3 class="t0">Importar extracto</h3><p class="muted">Excel o CSV del home banking, o el resumen en PDF o foto (se lee con IA). Siempre ves una vista previa antes de importar.</p>
        ${fld('Cuenta o tarjeta', sel('impAcc', accOpts(null, 'Elegir…'), S.recAcc, 'data-in="impAcc"'))}
        <label class="btn wide file">Elegir archivo<input type="file" accept=".csv,.txt,.xls,.xlsx,.pdf,application/pdf,image/*" data-in="impFile" hidden></label></div>
      <h3>Pendientes de conciliar (${list.length})</h3>
      ${safe ? `<button class="btn pri wide" data-act="recAll">Aceptar ${safe} sugerencia${safe > 1 ? 's' : ''} segura${safe > 1 ? 's' : ''}</button>` : ''}
      ${sug.length ? sug.slice(0, 80).map(({ l, s }, i) => `<div class="card rec"><div class="kv"><span><b>${esc(l.description || '(sin descripción)')}</b><small>${dmy(l.line_date)} · ${esc((acc(l.account_id) || {}).name)}</small></span><b class="${l.amount < 0 ? 'neg' : 'pos'}">${money(l.amount, l.currency)}</b></div>
        ${s.kind !== 'none' ? `<button class="btn pri sm wide" data-act="recAccept" data-i="${i}">✓ ${esc(sugText(l, s))}</button>` : ''}
        <div class="row">${sel('c', [['', 'Categoría…']].concat(catOpts(l.amount < 0 ? 'gasto' : 'ingreso').slice(1)), '', `data-in="recCat" data-i="${i}" class="grow"`)}${sel('t', [['', 'Pase con…']].concat(accOpts((a) => a.id !== l.account_id)), '', `data-in="recTr" data-i="${i}" class="grow"`)}<button class="btn sm" data-act="recIgnore" data-i="${i}">Ignorar</button></div></div>`).join('') + (sug.length > 80 ? `<p class="empty sm">Se muestran 80 de ${sug.length}.</p>` : '') : '<p class="empty">Nada pendiente.</p>'}
      ${S.rules.length ? `<p class="muted">La app ya aprendió ${S.rules.length} concepto${S.rules.length > 1 ? 's' : ''}. <button class="link" data-act="rules">Ver reglas</button></p>` : ''}`;
  };
  function importPreview() {
    const a = acc(IMP.accId), nc = Math.max(0, ...IMP.rows.slice(0, 50).map((r) => r.length));
    const head = IMP.map.headerRow >= 0 ? IMP.rows[IMP.map.headerRow] : [];
    const cols = [[-1, '—']]; for (let i = 0; i < nc; i++) cols.push([i, (head[i] ? String(head[i]) : 'Columna ' + (i + 1)).slice(0, 28)]);
    const c = (k, lab) => fld(lab, sel('m_' + k, cols, IMP.map[k]), 'grow');
    sheet('Importar en ' + a.name, IMP.ai ? `<p class="hint">${esc(IMP.name)} · leído con IA. Controlá el total de líneas y los importes contra el resumen antes de importar.${IMP.truncated ? ' <b class="neg">El archivo es largo y la lectura quedó incompleta: importá por partes.</b>' : ''}</p>
      <label class="check"><input type="checkbox" name="invert"> Invertir signo de todas las líneas</label><div id="impPrev"></div>` : `<p class="hint">${esc(IMP.name)}. Revisá que las columnas estén bien asignadas.</p>
      <div class="row">${c('date', 'Fecha')}${c('desc', 'Descripción')}</div><div class="row">${c('amount', 'Importe (única col.)')}${c('balance', 'Saldo')}</div><div class="row">${c('debit', 'Débito')}${c('credit', 'Crédito')}</div>
      <div class="row">${fld('Moneda', seg('cur', [['ARS', '$'], ['USD', 'US$']], IMP.cur))}<label class="check grow"><input type="checkbox" name="invert" ${IMP.invert ? 'checked' : ''}> Invertir signo (consumos en positivo)</label></div>
      <div id="impPrev"></div>`, {
      ok: 'Importar',
      onInput(form) {
        const f = new FormData(form);
        if (IMP.ai) { const inv = !!f.get('invert'); IMP.lines = IMP.base.map((l) => Object.assign({}, l, { amount: inv ? -l.amount : l.amount })); }
        else {
        ['date', 'desc', 'amount', 'balance', 'debit', 'credit'].forEach((k) => (IMP.map[k] = +f.get('m_' + k)));
        IMP.invert = !!f.get('invert'); IMP.cur = f.get('cur');
        IMP.lines = IMP.map.date >= 0 ? L.extractLines(IMP.rows, IMP.map, { invert: IMP.invert }) : [];
        }
        $('#impPrev').innerHTML = `<p><b>${IMP.lines.length} líneas detectadas</b>${IMP.lines.length ? ' · del ' + dmy(IMP.lines.reduce((m, l) => (l.date < m ? l.date : m), '9')) + ' al ' + dmy(IMP.lines.reduce((m, l) => (l.date > m ? l.date : m), '0')) : ''}</p>
          <div class="tbl"><table><tbody>${IMP.lines.slice(0, IMP.ai ? 200 : 6).map((l) => `<tr><td>${dm(l.date)}</td><td>${esc(l.description.slice(0, 34))}</td><td class="${l.amount < 0 ? 'neg' : 'pos'}">${num(l.amount) && (l.amount < 0 ? '−' : '') + num(l.amount)}</td></tr>`).join('')}</tbody></table></div><p class="hint">Negativo = sale plata o consumo; positivo = entra plata o pago.</p>`;
      },
      async onSubmit() {
        if (!IMP.lines.length) { toast('No se detectaron líneas: revisá las columnas', true); return false; }
        if (!IMP.ai) await upd('fin_accounts', a.id, { import_mapping: { map: IMP.map, invert: IMP.invert, cur: IMP.cur } });
        const imp = await q(sb.from('fin_imports').insert({ group_id: S.gid, account_id: a.id, file_name: IMP.name, n_rows: IMP.lines.length }).select().single());
        const have = new Set(S.lines.filter((l) => l.account_id === a.id).map((l) => l.hash));
        const rows = IMP.lines.filter((l) => !have.has(l.hash)).map((l) => ({ group_id: S.gid, account_id: a.id, import_id: imp.id, line_date: l.date, description: l.description, amount: l.amount, currency: l.currency || IMP.cur, balance: l.balance == null ? null : l.balance, hash: l.hash }));
        for (let i = 0; i < rows.length; i += 400) { const d = await q(sb.from('fin_statement_lines').upsert(rows.slice(i, i + 400), { onConflict: 'account_id,hash', ignoreDuplicates: true }).select()); S.lines = S.lines.concat(d || []); }
        sortAll(); S.recAcc = a.id;
        toast(rows.length + ' líneas nuevas' + (IMP.lines.length - rows.length ? ' · ' + (IMP.lines.length - rows.length) + ' ya estaban' : ''));
        IMP = null;
      },
    });
  }
  async function learn(desc, action, catId, accId) {
    const pattern = L.pattern(desc); if (!pattern) return;
    const ex = S.rules.find((r) => r.pattern === pattern);
    const row = { action, category_id: action === 'categoria' ? catId : null, counter_account_id: action === 'transferencia' ? accId : null };
    if (ex) await upd('fin_rules', ex.id, Object.assign(row, { hits: (ex.hits || 1) + 1 })); else await ins('fin_rules', Object.assign(row, { pattern }));
  }
  const mark = (l, mid, st) => upd('fin_statement_lines', l.id, { status: st || 'conciliado', movement_id: mid || null });
  async function recCategory(l, catId, doLearn) {
    const m = await ins('fin_movements', { type: l.amount < 0 ? 'gasto' : 'ingreso', mov_date: l.line_date, amount: Math.abs(l.amount), currency: l.currency, account_id: l.account_id, category_id: catId, description: l.description, source: 'extracto' });
    await mark(l, m.id); if (doLearn) await learn(l.description, 'categoria', catId);
  }
  async function recTransfer(l, otherAccId, otherLine, doLearn) {
    const out = l.amount < 0, from = out ? l.account_id : otherAccId, to = out ? otherAccId : l.account_id, dest = acc(to);
    const m = await ins('fin_movements', { type: L.isCard(dest) ? 'pago_tarjeta' : 'transferencia', mov_date: l.line_date, amount: Math.abs(l.amount), currency: l.currency, account_id: from, to_account_id: to, description: l.description, source: 'extracto' });
    await mark(l, m.id); if (otherLine) await mark(otherLine, m.id);
    if (doLearn) { await learn(l.description, 'transferencia', null, otherAccId); if (otherLine) await learn(otherLine.description, 'transferencia', null, l.account_id); }
  }
  async function recApply(l, s) {
    if (l.status !== 'pendiente') return;
    if (s.kind === 'match') return mark(l, s.mov.id);
    if (s.kind === 'pair') { if (s.other.status !== 'pendiente') return; return recTransfer(l, s.other.account_id, s.other, true); }
    if (s.kind === 'rule') {
      if (s.rule.action === 'categoria') { await recCategory(l, s.rule.category_id, false); return upd('fin_rules', s.rule.id, { hits: (s.rule.hits || 1) + 1 }); }
      if (s.rule.action === 'transferencia') return recTransfer(l, s.rule.counter_account_id, null, false);
      return mark(l, null, 'ignorado');
    }
  }

  // ---------- Presupuesto / categorías / familia ----------
  ROUTES.presupuesto = () => {
    const bud = {}; S.budgets.forEach((b) => (bud[b.category_id] = b.amount));
    const avg = {}; const from = L.addMonthsYM(L.ym(L.today()), -3), to = L.ym(L.today());
    S.movs.forEach((m) => { const k = L.ym(m.mov_date); if (m.type === 'gasto' && m.currency === 'ARS' && k >= from && k < to) avg[m.category_id] = (avg[m.category_id] || 0) + +m.amount / 3; });
    return `<h2>Presupuesto mensual</h2><p class="muted">Tope en pesos por categoría. Los gastos en dólares se suman al tipo de cambio cargado en Ajustes.</p>
      <form id="fBud" class="card">${S.cats.filter((c) => c.kind === 'gasto' && c.is_active).map((c) => `<label class="budrow"><span>${esc(c.icon || '')} ${esc(c.name)}${avg[c.id] ? `<small>prom. 3 meses ${money(avg[c.id], 'ARS')}</small>` : ''}</span>${money_in('b_' + c.id, bud[c.id] || '', 'placeholder="0"')}</label>`).join('')}
      <button class="btn pri wide">Guardar presupuesto</button></form>`;
  };
  async function saveBudget(form) {
    const rows = []; new FormData(form).forEach((v, k) => rows.push({ group_id: S.gid, category_id: k.slice(2), amount: amt(v) || 0 }));
    S.budgets = await q(sb.from('fin_budgets').upsert(rows, { onConflict: 'group_id,category_id' }).select());
    toast('Presupuesto guardado');
  }
  ROUTES.categorias = () => `<h2>Categorías</h2>${['gasto', 'ingreso'].map((k) => `<h3>${k === 'gasto' ? 'Gastos' : 'Ingresos'}</h3><ul class="list card">${S.cats.filter((c) => c.kind === k).map((c) => `<li class="item ${c.is_active ? '' : 'off'}" data-act="editCat" data-id="${c.id}"><span class="ico">${esc(c.icon || '•')}</span><span class="grow"><b>${esc(c.name)}</b></span></li>`).join('')}</ul>`).join('')}<button class="btn pri wide" data-act="editCat">Agregar categoría</button>`;
  function catForm(c) {
    const isNew = !c; c = c || { kind: 'gasto', is_active: true };
    sheet(isNew ? 'Nueva categoría' : 'Editar categoría', `${seg('kind', [['gasto', 'Gasto'], ['ingreso', 'Ingreso']], c.kind)}
      <div class="row">${fld('Ícono', inp('icon', c.icon, 'maxlength="4" style="width:4.5em"'))}${fld('Nombre', inp('name', c.name, 'required'), 'grow')}</div>
      <label class="check"><input type="checkbox" name="is_active" ${c.is_active ? 'checked' : ''}> Activa</label>`, {
      async onSubmit(o) { if (!o.name) { toast('Falta el nombre', true); return false; } const row = { kind: o.kind, name: o.name, icon: nz(o.icon), is_active: o.is_active === 'on' };
        if (isNew) await ins('fin_categories', Object.assign(row, { sort: 50 })); else await upd('fin_categories', c.id, row); },
      onDelete: !isNew ? async () => { if (S.movs.some((m) => m.category_id === c.id)) throw new Error('Tiene movimientos: desactivala en lugar de eliminarla.'); await del('fin_categories', c.id); } : null,
    });
  }
  ROUTES.familia = () => `<h2>Familia y ajustes</h2>
    <div class="card"><div class="kv"><span>Familia</span><b>${esc(S.group.name)}</b></div>
      <div class="kv"><span>Integrantes</span><b>${esc(S.members.map((m) => m.display_name || 'Sin nombre').join(', '))}</b></div>
      <div class="kv"><span>Código de invitación</span><b class="code">${esc(S.group.invite_code || '')}</b></div>
      <button class="btn wide" data-act="copyCode">Copiar código</button>
      <p class="hint">La otra persona crea su cuenta en la app y elige "Ya me pasaron un código".</p></div>
    <form id="fFx" class="card"><h3 class="t0">Tipo de cambio de referencia</h3><p class="muted">Se usa solo para sumar gastos en dólares al presupuesto en pesos.</p>
      <div class="row">${fld('Pesos por dólar', money_in('usd_rate', usdRate() || ''), 'grow')}<button type="button" class="btn" data-act="fxFetch">Traer dólar MEP</button></div><button class="btn pri wide">Guardar</button></form>
    ${(() => { const ym = L.ym(L.today()), u = S.usage.filter((x) => String(x.created_at).slice(0, 7) === ym), ti = u.reduce((s, x) => s + x.input_tokens, 0), to = u.reduce((s, x) => s + x.output_tokens, 0);
      return `<div class="card"><h3 class="t0">Lectura con IA · este mes</h3><div class="kv"><span>Archivos leídos</span><b>${u.length}</b></div><div class="kv"><span>Tokens (entrada / salida)</span><b>${nf0.format(ti)} / ${nf0.format(to)}</b></div><div class="kv"><span>Costo estimado (Haiku 5.5)</span><b>US$ ${((ti * 0.1 + to * 0.5) / 1e6).toFixed(4).replace('.', ',')}</b></div></div>`; })()}
    <div class="card"><div class="kv"><span>Sesión</span><b>${esc(S.user.email || '')}</b></div><button class="btn wide" data-act="signOut">Cerrar sesión</button></div>`;

  // ---------- Acciones (delegación de eventos) ----------
  const A = {
    authMode: (el) => viewAuth(el.dataset.mode),
    signOut: async () => { await sb.auth.signOut(); S.gid = null; location.hash = ''; viewAuth(); },
    closeSheet,
    sheetDelete: async () => { if (!sheetCb || !sheetCb.onDelete) return; if (!confirm('¿Eliminar? No se puede deshacer.')) return; try { await sheetCb.onDelete(); closeSheet(); rerender(); } catch (e) { fail(e); } },
    newMov: () => movForm(),
    viewAtt: async (el) => { const w = window.open('', '_blank'); const { data, error } = await sb.storage.from('comprobantes').createSignedUrl(el.dataset.path, 300); if (error || !data) { if (w) w.close(); throw error || new Error('No se pudo abrir'); } if (w) w.location = data.signedUrl; else location.href = data.signedUrl; },
    editMov: (el) => movForm(S.movs.find((m) => m.id === el.dataset.id)),
    month: (el) => { S.month = L.addMonthsYM(S.month, +el.dataset.k); rerender(); },
    editAcc: (el) => accForm(acc(el.dataset.id)),
    editWorker: (el) => workerForm(S.workers.find((w) => w.id === el.dataset.id)),
    liquidar: (el) => liquidar(S.workers.find((w) => w.id === el.dataset.id)),
    editWp: (el) => { const p = S.wpays.find((x) => x.id === el.dataset.id); liquidar(S.workers.find((w) => w.id === p.worker_id), p); },
    payWp: (el) => A.editWp(el),
    editRate: (el) => rateForm(S.rates.find((r) => r.id === el.dataset.id), el.dataset.w),
    editLoan: (el) => loanForm(S.loans.find((l) => l.id === el.dataset.id)),
    payLoan: (el) => payLoan(S.loans.find((l) => l.id === el.dataset.id)),
    editCat: (el) => catForm(cat(el.dataset.id)),
    projDetail: (el) => { const it = S._proj[+el.dataset.b].items[+el.dataset.i];
      sheet(it.label + ' · vence ' + dmy(it.due), `<ul class="list">${it.detail.sort((a, b) => b.amount - a.amount).map((d) => `<li class="item"><span class="grow"><b>${esc(d.mov.description || (cat(d.mov.category_id) || {}).name || 'Consumo')}</b><small>${dmy(d.mov.mov_date)}${d.of > 1 ? ' · cuota ' + d.n + '/' + d.of : ''}</small></span><span class="amt">${money(d.amount, d.currency)}</span></li>`).join('')}</ul>`); },
    recAccept: async (el) => { const x = S._sug[+el.dataset.i]; await recApply(x.l, x.s); rerender(); },
    recIgnore: async (el) => { await mark(S._sug[+el.dataset.i].l, null, 'ignorado'); rerender(); },
    recAll: async (el) => { el.disabled = true; let n = 0; for (const x of S._sug.filter((y) => y.s.conf === 'alta')) { const s = L.suggest(x.l, recCtx()); if (x.l.status === 'pendiente' && s.conf === 'alta') { await recApply(x.l, s); n++; } } toast(n + ' conciliadas'); rerender(); },
    rules: () => sheet('Conceptos aprendidos', `<ul class="list">${S.rules.map((r) => `<li class="item"><span class="grow"><b>${esc(r.pattern)}</b><small>${esc(sugText(null, { kind: 'rule', rule: r }))} · usada ${r.hits}×</small></span><button type="button" class="btn sm danger" data-act="delRule" data-id="${r.id}">Borrar</button></li>`).join('')}</ul>`),
    delRule: async (el) => { await del('fin_rules', el.dataset.id); A.rules(); },
    copyCode: async () => { try { await navigator.clipboard.writeText(S.group.invite_code); toast('Código copiado'); } catch (e) { toast(S.group.invite_code); } },
    fxFetch: async () => { try { const r = await (await fetch('https://dolarapi.com/v1/dolares/bolsa')).json(); if (!r.venta) throw 0; $('[name=usd_rate]').value = String(r.venta).replace('.', ','); toast('MEP venta: ' + money(r.venta, 'ARS')); } catch (e) { toast('No se pudo consultar. Cargalo a mano.', true); } },
  };
  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-act]'); if (!el) return;
    const fn = A[el.dataset.act]; if (!fn) return;
    ev.preventDefault();
    Promise.resolve().then(() => fn(el)).catch(fail);
  });
  document.addEventListener('input', (ev) => {
    const el = ev.target, k = el.dataset && el.dataset.in;
    if (k === 'search') { S.q = el.value; const y = $('#view'); const pos = el.selectionStart; y.innerHTML = ROUTES.movs(); const n = $('.search'); n.focus(); n.setSelectionRange(pos, pos); }
  });
  document.addEventListener('change', async (ev) => {
    const el = ev.target, k = el.dataset && el.dataset.in; if (!k) return;
    try {
      if (k === 'impAcc') { S.recAcc = el.value; rerender(); }
      else if (k === 'movFile') await onMovFile(el);
      else if (k === 'impFile') {
        const file = el.files[0]; if (!file) return;
        if (!S.recAcc) { toast('Primero elegí la cuenta', true); el.value = ''; return; }
        const a = acc(S.recAcc);
        if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf' || file.type.startsWith('image/')) {
          toast('Leyendo el resumen con IA… puede tardar un minuto');
          const res = await aiRead('extracto', await prepFile(file)), seen = {};
          const base = (res.result.lineas || []).map((l) => ({ date: L.parseDate(l.fecha), description: String(l.descripcion || '').replace(/\s+/g, ' ').trim(), amount: L.round2(Number(l.importe) || 0), currency: l.moneda === 'USD' ? 'USD' : 'ARS', balance: null }))
            .filter((l) => l.date && l.amount).map((l) => { const k = l.date + '|' + Math.abs(l.amount).toFixed(2) + '|' + L.norm(l.description); seen[k] = (seen[k] || 0) + 1; return Object.assign(l, { hash: 'ia|' + k + '|' + seen[k] }); });
          IMP = { accId: a.id, name: file.name, ai: true, base, lines: base, rows: [], map: { headerRow: -1 }, cur: a.currency, truncated: res.truncated };
          el.value = ''; return importPreview();
        }
        const rows = await readFile(file), saved = a.import_mapping;
        const map = L.detectMapping(rows), ok = saved && saved.map && map.headerRow >= 0 && saved.map.headerRow === map.headerRow;
        IMP = { accId: a.id, name: file.name, rows, map: ok ? Object.assign({}, saved.map) : map, invert: saved ? !!saved.invert : L.isCard(a), cur: (saved && saved.cur) || a.currency };
        importPreview();
      }
      else if (k === 'recCat' && el.value) { await recCategory(S._sug[+el.dataset.i].l, el.value, true); rerender(); }
      else if (k === 'recTr' && el.value) { await recTransfer(S._sug[+el.dataset.i].l, el.value, null, true); rerender(); }
    } catch (e) { fail(e); }
  });
  document.addEventListener('submit', async (ev) => {
    const id = ev.target.id;
    try {
      if (id === 'fBud') { ev.preventDefault(); await saveBudget(ev.target); rerender(); }
      if (id === 'fFx') { ev.preventDefault(); const settings = Object.assign({}, S.group.settings, { usd_rate: amt(new FormData(ev.target).get('usd_rate')) || 0 });
        S.group = await q(sb.from('family_groups').update({ settings }).eq('id', S.gid).select().single()); toast('Guardado'); }
    } catch (e) { fail(e); }
  });

  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  window.__ff = { S, A, route };
  boot();
})();
