/* لوحة إدارة أسواق الليثي وال فولي */
(() => {
const $ = (s, r = document) => r.querySelector(s);
const root = $('#root');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => (Math.round(n * 100) / 100).toLocaleString('ar-EG', { maximumFractionDigits: 2 });
const STATUS = { new: 'جديد', confirmed: 'تم التأكيد', preparing: 'قيد التجهيز', out: 'خرج للتوصيل', delivered: 'تم التسليم', cancelled: 'ملغي' };
let settings = {}, cats = [], tab = 'stats', pollTimer;

function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2000); }
async function api(path, method = 'GET', body) {
  const r = await fetch('/api/admin' + path, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && !path.startsWith('/login')) { showLogin(); throw new Error('انتهت الجلسة'); }
  if (!r.ok) throw new Error(d.error || 'حدث خطأ');
  return d;
}
const guard = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { toast(e.message); } };

/* ---------- الدخول ---------- */
function showLogin() {
  clearInterval(pollTimer);
  root.innerHTML = `<form class="login" id="lf"><h1>لوحة الإدارة</h1><p style="color:#7a6e6e;font-weight:700;margin:0 0 16px">أسواق الليثي وال فولي</p>
  <div class="f"><input type="password" id="pw" placeholder="كلمة المرور" autocomplete="current-password" required></div>
  <button class="btn" style="width:100%" id="lb">دخول</button><p id="le" style="color:#a00;font-weight:700"></p></form>`;
  $('#lf').onsubmit = async (e) => {
    e.preventDefault(); $('#lb').disabled = true;
    try { await api('/login', 'POST', { password: $('#pw').value }); await start(); }
    catch (er) { $('#le').textContent = er.message; $('#lb').disabled = false; }
  };
}

/* ---------- الهيكل ---------- */
const TABS = [['stats', '📊', 'الرئيسية'], ['orders', '🧾', 'الطلبات'], ['products', '🥕', 'المنتجات'], ['cats', '🗂️', 'الأقسام'], ['home', '🏠', 'الواجهة'], ['settings', '⚙️', 'الإعدادات']];
async function start() {
  const me = await fetch('/api/admin/me').then((r) => r.json()).catch(() => ({}));
  if (!me.admin) return showLogin();
  settings = await api('/settings'); cats = await api('/categories');
  root.innerHTML = `<header><div><b>${esc(settings.store_name || 'المتجر')}</b><small>لوحة الإدارة</small></div><div style="display:flex;gap:8px"><a href="/" target="_blank" style="color:#fff;text-decoration:none"><button>المتجر ↗</button></a><button id="lo">خروج</button></div></header>
  <main id="main"></main><nav>${TABS.map(([k, i, l]) => `<button data-t="${k}"><i>${i}</i>${l}${k === 'orders' ? '<span class="dot" id="odot" style="display:none"></span>' : ''}</button>`).join('')}</nav>`;
  $('#lo').onclick = async () => { await api('/logout', 'POST').catch(() => {}); showLogin(); };
  document.querySelector('nav').onclick = (e) => { const b = e.target.closest('[data-t]'); if (b) go(b.dataset.t); };
  go(tab);
  clearInterval(pollTimer); pollTimer = setInterval(pollNew, 30000); pollNew();
}
async function pollNew() { try { const s = await api('/stats'); const d = $('#odot'); if (d) { d.textContent = s.new_orders; d.style.display = s.new_orders ? 'grid' : 'none'; } } catch {} }
function go(t) {
  tab = t;
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
  ({ stats: vStats, orders: vOrders, products: vProducts, cats: vCats, home: vHome, settings: vSettings })[t]();
  window.scrollTo(0, 0);
}
const main = () => $('#main');
const sheet = (html) => { $('#sheet').innerHTML = html; $('#ov').classList.add('on'); };
const closeSheet = () => $('#ov').classList.remove('on');
$('#ov').onclick = (e) => { if (e.target.id === 'ov') closeSheet(); };

/* ---------- الصور: ضغط في المتصفح ثم رفع إلى D1 ---------- */
function compress(file, max = 900) {
  return new Promise((res, rej) => {
    const im = new Image(); const url = URL.createObjectURL(file);
    im.onload = () => {
      const k = Math.min(1, max / Math.max(im.width, im.height));
      const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      const x = c.getContext('2d'); x.drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      let q = 0.82, out;
      for (let i = 0; i < 6; i++) { out = c.toDataURL('image/webp', q); if (out.length < 800 * 1024) break; q -= 0.12; }
      let mime = 'image/webp';
      if (!out.startsWith('data:image/webp')) { out = c.toDataURL('image/jpeg', 0.75); mime = 'image/jpeg'; }
      res({ mime, data: out.split(',')[1] });
    };
    im.onerror = () => rej(new Error('تعذر قراءة الصورة'));
    im.src = url;
  });
}
function imgField(id, label = 'الصورة') {
  return `<div class="f"><label>${label}</label><div class="imgpick"><div class="pv" id="pv">${id ? `<img src="/img/${id}">` : 'بدون صورة'}</div>
  <div><input type="file" id="file" accept="image/*" style="display:none"><button type="button" class="btn y s" id="pick">📷 رفع صورة</button> <button type="button" class="btn d s" id="clr">إزالة</button><div id="up" style="font-size:12px;color:#7a6e6e;margin-top:4px"></div></div></div></div>`;
}
function bindImg(state) {
  $('#pick').onclick = () => $('#file').click();
  $('#clr').onclick = () => { state.image_id = null; $('#pv').innerHTML = 'بدون صورة'; };
  $('#file').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    $('#up').textContent = 'جارٍ الضغط والرفع...';
    try {
      const { mime, data } = await compress(f);
      const r = await api('/upload', 'POST', { mime, data });
      state.image_id = r.id; $('#pv').innerHTML = `<img src="/img/${r.id}">`; $('#up').textContent = 'تم الرفع ✓';
    } catch (er) { $('#up').textContent = er.message; }
  };
}
const sw = (checked, attrs = '') => `<label class="sw"><input type="checkbox" ${checked ? 'checked' : ''} ${attrs}><span></span></label>`;

/* ---------- الإحصائيات ---------- */
const vStats = guard(async () => {
  const s = await api('/stats');
  const recent = (await api('/orders')).slice(0, 5);
  main().innerHTML = `<h2>نظرة عامة</h2><div class="stats">
  <div class="stat"><small>إجمالي الطلبات</small><b>${s.total_orders}</b></div>
  <div class="stat"><small>الطلبات الجديدة</small><b>${s.new_orders}</b></div>
  <div class="stat"><small>إجمالي المبيعات</small><b>${fmt(s.total_sales)} <small>${esc(settings.currency)}</small></b></div>
  <div class="stat"><small>مبيعات اليوم</small><b>${fmt(s.today_sales)}</b></div>
  <div class="stat"><small>المنتجات</small><b>${s.products}</b></div>
  <div class="stat"><small>غير متوفرة</small><b>${s.out_of_stock}</b></div></div>
  <h2 style="margin-top:22px">آخر الطلبات</h2>${recent.length ? recent.map(orderBox).join('') : '<div class="empty">لا توجد طلبات بعد</div>'}`;
  bindOrderBoxes();
});

/* ---------- الطلبات ---------- */
const orderBox = (o) => `<div class="box" data-o="${o.id}" style="cursor:pointer"><div class="in"><b>#${esc(o.order_no)} — ${esc(o.customer_name)}</b><small>${esc(o.phone)} · ${esc(o.area || o.governorate || '')} · ${new Date(o.created_at.replace(' ', 'T') + 'Z').toLocaleString('ar-EG')}</small></div><div style="text-align:end"><b style="color:var(--red)">${fmt(o.total)}</b><br><span class="pill ${o.status}">${STATUS[o.status]}</span></div></div>`;
const bindOrderBoxes = () => document.querySelectorAll('[data-o]').forEach((b) => (b.onclick = () => orderDetail(+b.dataset.o)));
let ofilter = '', oq = '';
const vOrders = guard(async () => {
  main().innerHTML = `<h2>الطلبات</h2><div class="row"><select class="grow" id="of" style="padding:10px;border-radius:11px;border:1.5px solid var(--line)"><option value="">كل الحالات</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${ofilter === k ? 'selected' : ''}>${v}</option>`).join('')}</select><input class="grow" id="oq" placeholder="بحث بالاسم أو الهاتف أو الرقم" value="${esc(oq)}" style="padding:10px;border-radius:11px;border:1.5px solid var(--line)"></div><div id="ol"></div>`;
  const load = guard(async () => {
    const l = await api(`/orders?status=${ofilter}&q=${encodeURIComponent(oq)}`);
    $('#ol').innerHTML = l.length ? l.map(orderBox).join('') : '<div class="empty">لا توجد طلبات</div>'; bindOrderBoxes();
  });
  $('#of').onchange = (e) => { ofilter = e.target.value; load(); };
  let t; $('#oq').oninput = (e) => { oq = e.target.value; clearTimeout(t); t = setTimeout(load, 350); };
  load();
});
const orderDetail = guard(async (id) => {
  const o = await api('/orders/' + id);
  const wa = (o.whatsapp || o.phone || '').replace(/\D/g, '');
  const waNum = wa.startsWith('0') ? '2' + wa : wa;
  sheet(`<h3>طلب #${esc(o.order_no)}</h3>
  <div class="f"><label>حالة الطلب</label><select id="os">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${o.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
  <div class="it"><span>العميل</span><b>${esc(o.customer_name)}</b></div>
  <div class="it"><span>الهاتف</span><a href="tel:${esc(o.phone)}"><b>${esc(o.phone)}</b></a></div>
  <div class="it"><span>واتساب</span><a target="_blank" href="https://wa.me/${waNum}"><b>${esc(o.whatsapp || o.phone)} 💬</b></a></div>
  <div class="it"><span>المحافظة / المنطقة</span><b>${esc(o.governorate)} ${esc(o.area)}</b></div>
  <div class="it"><span>العنوان</span><b style="max-width:65%;text-align:end">${esc(o.address)}</b></div>
  ${o.lat != null ? `<div class="it"><span>الموقع</span><a target="_blank" rel="noopener" href="https://www.google.com/maps?q=${o.lat},${o.lng}"><b>فتح الخريطة 📍</b></a></div>` : ''}
  ${o.notes ? `<div class="it"><span>ملاحظات</span><b>${esc(o.notes)}</b></div>` : ''}
  <h3 style="margin-top:14px">المنتجات</h3>
  ${o.items.map((i) => `<div class="it"><span>${esc(i.name)} <small>(${fmt(i.qty)} × ${esc(i.unit)} @ ${fmt(i.unit_price)})</small></span><b>${fmt(i.line_total)}</b></div>`).join('')}
  <div class="it"><span>إجمالي المنتجات</span><b>${fmt(o.subtotal)}</b></div><div class="it"><span>رسوم التوصيل</span><b>${fmt(o.delivery_fee)}</b></div>
  <div class="it" style="font-size:18px;color:var(--red)"><span>الإجمالي</span><b>${fmt(o.total)} ${esc(settings.currency)}</b></div>
  <div class="row" style="margin-top:14px"><button class="btn g" id="osv">حفظ الحالة</button><button class="btn l" onclick="window.print()">طباعة</button><button class="btn d" id="odl">حذف</button><button class="btn l" id="ocl">إغلاق</button></div>`);
  $('#ocl').onclick = closeSheet;
  $('#osv').onclick = guard(async () => { await api(`/orders/${id}/status`, 'PUT', { status: $('#os').value }); toast('تم تحديث الحالة'); closeSheet(); go(tab); pollNew(); });
  $('#odl').onclick = guard(async () => { if (!confirm('حذف الطلب نهائيًا؟')) return; await api('/orders/' + id, 'DELETE'); closeSheet(); go(tab); pollNew(); });
});

/* ---------- المنتجات ---------- */
let pq = '';
const vProducts = guard(async () => {
  cats = await api('/categories');
  const list = await api('/products');
  const catName = (id) => (cats.find((c) => c.id === id) || {}).name || 'بدون قسم';
  main().innerHTML = `<h2>المنتجات (${list.length})</h2><div class="row"><button class="btn" id="np">＋ منتج جديد</button><input class="grow" id="pq" placeholder="بحث..." value="${esc(pq)}" style="padding:10px;border-radius:11px;border:1.5px solid var(--line)"></div><div id="pl"></div>`;
  const draw = () => {
    const l = list.filter((p) => p.name.includes(pq));
    $('#pl').innerHTML = l.length ? l.map((p) => `<div class="box"><div class="th">${p.image_id ? `<img loading="lazy" src="/img/${p.image_id}">` : '🥬'}</div>
    <div class="in"><b>${esc(p.name)}</b><small>${esc(catName(p.category_id))} · ${fmt(p.price)} / ${esc(p.unit)}${p.old_price ? ` (قبل: ${fmt(p.old_price)})` : ''}</small><br><small>المخزون: ${fmt(p.stock_qty)}</small>
    <div class="row" style="margin:6px 0 0;font-size:12px;font-weight:700"><span style="display:flex;gap:5px;align-items:center">ظاهر ${sw(p.visible, `data-t="visible" data-id="${p.id}"`)}</span><span style="display:flex;gap:5px;align-items:center">متوفر ${sw(p.in_stock && p.stock_qty > 0, `data-t="in_stock" data-id="${p.id}"`)}</span></div></div>
    <div class="acts" style="flex-direction:column"><button class="btn y s" data-e="${p.id}">تعديل</button><button class="btn d s" data-d="${p.id}">حذف</button></div></div>`).join('') : '<div class="empty">لا توجد منتجات</div>';
    document.querySelectorAll('[data-e]').forEach((b) => (b.onclick = () => productForm(list.find((p) => p.id === +b.dataset.e))));
    document.querySelectorAll('[data-d]').forEach((b) => (b.onclick = guard(async () => { if (!confirm('حذف المنتج؟')) return; await api('/products/' + b.dataset.d, 'DELETE'); toast('تم الحذف'); vProducts(); })));
    document.querySelectorAll('input[data-t]').forEach((i) => (i.onchange = guard(async () => {
      const p = list.find((x) => x.id === +i.dataset.id);
      await api(`/products/${p.id}/toggle`, 'POST', { field: i.dataset.t, value: i.checked });
      if (i.dataset.t === 'in_stock' && i.checked && p.stock_qty <= 0) toast('تنبيه: الكمية المتاحة صفر، عدّل المخزون من التعديل');
      toast('تم الحفظ'); vProducts();
    })));
  };
  draw();
  $('#np').onclick = () => productForm(null);
  $('#pq').oninput = (e) => { pq = e.target.value; draw(); };
});
function productForm(p) {
  const st = { image_id: p?.image_id || null };
  let opts = (p?.unit_options || []).filter((o) => o.unit !== (p?.unit || 'كيلو'));
  const units = ['كيلو', 'نصف كيلو', 'قطعة', 'صندوق', 'ربطة', 'كيس'];
  const optRows = () => opts.map((o, i) => `<div class="uo"><input data-i="${i}" data-k="unit" value="${esc(o.unit)}" placeholder="الوحدة"><input data-i="${i}" data-k="price" type="number" step="0.01" value="${o.price}" placeholder="السعر"><input data-i="${i}" data-k="factor" type="number" step="0.001" value="${o.factor}" placeholder="المعامل"><button type="button" class="btn d s" data-x="${i}">✕</button></div>`).join('');
  sheet(`<h3>${p ? 'تعديل منتج' : 'منتج جديد'}</h3><form id="pf">
  <div class="f"><label>اسم المنتج *</label><input id="f_name" value="${esc(p?.name)}" required></div>
  ${imgField(st.image_id)}
  <div class="two"><div class="f"><label>القسم</label><select id="f_cat"><option value="">بدون قسم</option>${cats.map((c) => `<option value="${c.id}" ${p?.category_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
  <div class="f"><label>وحدة البيع الأساسية</label><select id="f_unit">${units.map((u) => `<option ${(p?.unit || 'كيلو') === u ? 'selected' : ''}>${u}</option>`).join('')}</select></div></div>
  <div class="two"><div class="f"><label>السعر *</label><input id="f_price" type="number" step="0.01" min="0" value="${p?.price ?? ''}" required></div>
  <div class="f"><label>السعر قبل الخصم</label><input id="f_old" type="number" step="0.01" min="0" value="${p?.old_price ?? ''}"></div></div>
  <div class="f"><label>وحدات بيع إضافية بأسعار مختلفة</label><small style="color:#7a6e6e;display:block;margin-bottom:6px">المعامل = كم يساوي من الوحدة الأساسية (مثال: نصف كيلو = 0.5). يُستخدم لحساب المخزون بدقة.</small><div id="opts">${optRows()}</div><button type="button" class="btn l s" id="addopt">＋ إضافة وحدة</button></div>
  <div class="f"><label>الكمية المتاحة (بالوحدة الأساسية)</label><input id="f_stock" type="number" step="0.001" min="0" value="${p?.stock_qty ?? 0}"></div>
  <div class="f"><label>وصف مختصر</label><textarea id="f_desc" rows="2">${esc(p?.description)}</textarea></div>
  <div class="two">
  <div class="f ck"><input type="checkbox" id="f_vis" ${p ? (p.visible ? 'checked' : '') : 'checked'}><label>ظاهر في المتجر</label></div>
  <div class="f ck"><input type="checkbox" id="f_in" ${p ? (p.in_stock ? 'checked' : '') : 'checked'}><label>متوفر</label></div>
  <div class="f ck"><input type="checkbox" id="f_feat" ${p?.featured ? 'checked' : ''}><label>منتج مميز</label></div>
  <div class="f ck"><input type="checkbox" id="f_best" ${p?.best_seller ? 'checked' : ''}><label>الأكثر مبيعًا</label></div>
  <div class="f ck"><input type="checkbox" id="f_offer" ${p?.is_offer ? 'checked' : ''}><label>ضمن العروض اليومية</label></div>
  <div class="f ck"><input type="checkbox" id="f_new" ${p?.is_new ? 'checked' : ''}><label>منتج جديد</label></div></div>
  <div class="row"><button class="btn g" id="psv">حفظ</button><button type="button" class="btn l" id="pcl">إلغاء</button></div></form>`);
  bindImg(st);
  $('#pcl').onclick = closeSheet;
  const bindOpts = () => {
    $('#opts').innerHTML = optRows();
    $('#opts').querySelectorAll('input').forEach((i) => (i.oninput = () => { opts[+i.dataset.i][i.dataset.k] = i.dataset.k === 'unit' ? i.value : +i.value; }));
    $('#opts').querySelectorAll('[data-x]').forEach((b) => (b.onclick = () => { opts.splice(+b.dataset.x, 1); bindOpts(); }));
  };
  bindOpts();
  $('#addopt').onclick = () => { opts.push({ unit: 'نصف كيلو', price: 0, factor: 0.5 }); bindOpts(); };
  $('#pf').onsubmit = guard(async (e) => {
    e.preventDefault();
    const unit = $('#f_unit').value, price = +$('#f_price').value;
    const body = {
      name: $('#f_name').value, image_id: st.image_id, category_id: $('#f_cat').value || null, unit, price, old_price: $('#f_old').value,
      unit_options: [{ unit, price, factor: 1 }, ...opts], stock_qty: +$('#f_stock').value || 0, description: $('#f_desc').value,
      visible: $('#f_vis').checked, in_stock: $('#f_in').checked, featured: $('#f_feat').checked, best_seller: $('#f_best').checked,
      is_offer: $('#f_offer').checked, is_new: $('#f_new').checked, sort_order: p?.sort_order || 0,
    };
    if (p) await api('/products/' + p.id, 'PUT', body); else await api('/products', 'POST', body);
    toast('تم الحفظ ✓'); closeSheet(); vProducts();
  });
}

/* ---------- الأقسام ---------- */
const vCats = guard(async () => {
  cats = await api('/categories');
  main().innerHTML = `<h2>الأقسام</h2><div class="row"><button class="btn" id="nc">＋ قسم جديد</button></div>${cats.map((c, i) => `<div class="box"><div class="th">${c.image_id ? `<img src="/img/${c.image_id}">` : esc(c.emoji)}</div><div class="in"><b>${esc(c.name)}</b><small>${c.visible ? 'ظاهر' : 'مخفي'}</small></div>
  <div class="acts"><button class="btn l s" data-up="${i}" ${i === 0 ? 'disabled' : ''}>▲</button><button class="btn l s" data-dn="${i}" ${i === cats.length - 1 ? 'disabled' : ''}>▼</button><button class="btn y s" data-e="${c.id}">تعديل</button><button class="btn d s" data-d="${c.id}">حذف</button></div></div>`).join('') || '<div class="empty">لا توجد أقسام</div>'}`;
  const move = guard(async (i, d) => { const ids = cats.map((c) => c.id); [ids[i], ids[i + d]] = [ids[i + d], ids[i]]; await api('/categories/reorder', 'POST', { ids }); vCats(); });
  document.querySelectorAll('[data-up]').forEach((b) => (b.onclick = () => move(+b.dataset.up, -1)));
  document.querySelectorAll('[data-dn]').forEach((b) => (b.onclick = () => move(+b.dataset.dn, 1)));
  document.querySelectorAll('[data-e]').forEach((b) => (b.onclick = () => catForm(cats.find((c) => c.id === +b.dataset.e))));
  document.querySelectorAll('[data-d]').forEach((b) => (b.onclick = guard(async () => { if (!confirm('حذف القسم؟ ستبقى منتجاته بدون قسم.')) return; await api('/categories/' + b.dataset.d, 'DELETE'); vCats(); })));
  $('#nc').onclick = () => catForm(null);
});
function catForm(c) {
  const st = { image_id: c?.image_id || null };
  sheet(`<h3>${c ? 'تعديل قسم' : 'قسم جديد'}</h3><form id="cf"><div class="f"><label>اسم القسم *</label><input id="c_name" value="${esc(c?.name)}" required></div>
  <div class="f"><label>أيقونة (إيموجي) تظهر لو لا توجد صورة</label><input id="c_emoji" value="${esc(c?.emoji || '🥬')}" maxlength="4"></div>${imgField(st.image_id)}
  <div class="f ck"><input type="checkbox" id="c_vis" ${c ? (c.visible ? 'checked' : '') : 'checked'}><label>ظاهر في المتجر</label></div>
  <div class="row"><button class="btn g">حفظ</button><button type="button" class="btn l" id="ccl">إلغاء</button></div></form>`);
  bindImg(st); $('#ccl').onclick = closeSheet;
  $('#cf').onsubmit = guard(async (e) => {
    e.preventDefault();
    const body = { name: $('#c_name').value, emoji: $('#c_emoji').value, image_id: st.image_id, visible: $('#c_vis').checked, sort_order: c?.sort_order || 0 };
    if (c) await api('/categories/' + c.id, 'PUT', body); else await api('/categories', 'POST', body);
    toast('تم الحفظ ✓'); closeSheet(); vCats();
  });
}

/* ---------- الصفحة الرئيسية ---------- */
const vHome = guard(async () => {
  settings = await api('/settings');
  const banners = await api('/banners');
  const txt = [['hero_title', 'عنوان الواجهة الرئيسية'], ['hero_subtitle', 'العنوان الفرعي'], ['hero_button', 'نص زر الواجهة'], ['announcements', 'شريط الإعلانات (افصل بين الجمل بالرمز |)'], ['section_offers_title', 'عنوان قسم العروض اليومية'], ['section_veg_title', 'عنوان قسم الخضار'], ['section_fruit_title', 'عنوان قسم الفاكهة'], ['section_best_title', 'عنوان قسم الأكثر مبيعًا'], ['section_new_title', 'عنوان قسم المنتجات الجديدة'], ['about_title', 'عنوان قسم التعريف'], ['about_text', 'نص التعريف بالمتجر']];
  main().innerHTML = `<h2>الصفحة الرئيسية</h2>
  <h3 style="color:var(--red-d)">صور الواجهة والبانرات</h3><div class="row"><button class="btn" id="nb">＋ إضافة بانر / صورة واجهة</button></div>
  ${banners.map((b) => `<div class="box"><div class="th" style="width:90px">${b.image_id ? `<img src="/img/${b.image_id}">` : '🖼️'}</div><div class="in"><b>${esc(b.title) || '(بدون عنوان)'}</b><small>${b.slot === 'hero' ? 'صورة الواجهة (Hero)' : 'بانر إعلاني'} · ${b.visible ? 'ظاهر' : 'مخفي'}</small></div><div class="acts"><button class="btn y s" data-e="${b.id}">تعديل</button><button class="btn d s" data-d="${b.id}">حذف</button></div></div>`).join('') || '<div class="empty">لا توجد بانرات — سيظهر نص الواجهة الافتراضي</div>'}
  <h3 style="color:var(--red-d);margin-top:24px">نصوص الموقع</h3><form id="hf" class="box" style="display:block">${txt.map(([k, l]) => `<div class="f"><label>${l}</label>${k === 'about_text' ? `<textarea data-k="${k}" rows="3">${esc(settings[k])}</textarea>` : `<input data-k="${k}" value="${esc(settings[k])}">`}</div>`).join('')}<button class="btn g">حفظ النصوص</button></form>
  <p style="color:#7a6e6e;font-weight:700">لإدارة العروض اليومية والأكثر مبيعًا: فعّل خيار «ضمن العروض اليومية» أو «الأكثر مبيعًا» داخل تعديل المنتج، أو ضع سعرًا قبل الخصم.</p>`;
  $('#nb').onclick = () => bannerForm(null);
  document.querySelectorAll('[data-e]').forEach((b) => (b.onclick = () => bannerForm(banners.find((x) => x.id === +b.dataset.e))));
  document.querySelectorAll('[data-d]').forEach((b) => (b.onclick = guard(async () => { if (!confirm('حذف البانر؟')) return; await api('/banners/' + b.dataset.d, 'DELETE'); vHome(); })));
  $('#hf').onsubmit = guard(async (e) => { e.preventDefault(); const body = {}; document.querySelectorAll('#hf [data-k]').forEach((i) => (body[i.dataset.k] = i.value)); await api('/settings', 'PUT', body); toast('تم الحفظ ✓'); });
});
function bannerForm(b) {
  const st = { image_id: b?.image_id || null };
  sheet(`<h3>${b ? 'تعديل بانر' : 'بانر جديد'}</h3><form id="bf">
  <div class="f"><label>النوع</label><select id="b_slot"><option value="hero" ${b?.slot === 'hero' ? 'selected' : ''}>صورة الواجهة الرئيسية (Hero)</option><option value="promo" ${b?.slot !== 'hero' ? 'selected' : ''}>بانر إعلاني</option></select></div>
  ${imgField(st.image_id, 'الصورة (يُفضّل عرضية)')}
  <div class="f"><label>العنوان</label><input id="b_t" value="${esc(b?.title)}"></div><div class="f"><label>نص فرعي</label><input id="b_s" value="${esc(b?.subtitle)}"></div>
  <div class="two"><div class="f"><label>نص الزر</label><input id="b_b" value="${esc(b?.button_text)}"></div><div class="f"><label>الرابط</label><input id="b_l" value="${esc(b?.link || '#/c/offers')}" placeholder="#/c/offers"></div></div>
  <div class="f ck"><input type="checkbox" id="b_v" ${b ? (b.visible ? 'checked' : '') : 'checked'}><label>ظاهر</label></div>
  <div class="row"><button class="btn g">حفظ</button><button type="button" class="btn l" id="bcl">إلغاء</button></div></form>`);
  bindImg(st); $('#bcl').onclick = closeSheet;
  $('#bf').onsubmit = guard(async (e) => {
    e.preventDefault();
    const body = { slot: $('#b_slot').value, image_id: st.image_id, title: $('#b_t').value, subtitle: $('#b_s').value, button_text: $('#b_b').value, link: $('#b_l').value, visible: $('#b_v').checked, sort_order: b?.sort_order || 0 };
    if (b) await api('/banners/' + b.id, 'PUT', body); else await api('/banners', 'POST', body);
    toast('تم الحفظ ✓'); closeSheet(); vHome();
  });
}

/* ---------- الإعدادات ---------- */
const vSettings = guard(async () => {
  settings = await api('/settings');
  const zones = await api('/zones');
  const f = [['store_name', 'اسم المتجر'], ['store_name_en', 'الاسم بالإنجليزية'], ['phone', 'رقم الهاتف'], ['whatsapp', 'رقم واتساب (بصيغة دولية مثل 2010xxxxxxxx)'], ['address', 'العنوان'], ['delivery_fee', 'رسوم التوصيل الافتراضية'], ['min_order', 'الحد الأدنى للطلب'], ['currency', 'العملة'], ['facebook', 'رابط فيسبوك'], ['instagram', 'رابط انستجرام']];
  main().innerHTML = `<h2>إعدادات المتجر</h2><form id="sf" class="box" style="display:block">${f.map(([k, l]) => `<div class="f"><label>${l}</label><input data-k="${k}" value="${esc(settings[k])}"></div>`).join('')}<button class="btn g">حفظ الإعدادات</button></form>
  <h2 style="margin-top:22px">مناطق التوصيل</h2><div class="row"><button class="btn" id="nz">＋ منطقة جديدة</button></div>
  ${zones.map((z) => `<div class="box"><div class="in"><b>${esc(z.area)}</b><small>${esc(z.governorate)} · رسوم ${fmt(z.fee)} ${z.visible ? '' : '· مخفية'}</small></div><div class="acts"><button class="btn y s" data-e="${z.id}">تعديل</button><button class="btn d s" data-d="${z.id}">حذف</button></div></div>`).join('') || '<div class="empty">لم تُضف مناطق — تُطبّق الرسوم الافتراضية على الجميع</div>'}`;
  $('#sf').onsubmit = guard(async (e) => { e.preventDefault(); const body = {}; document.querySelectorAll('#sf [data-k]').forEach((i) => (body[i.dataset.k] = i.value)); await api('/settings', 'PUT', body); toast('تم الحفظ ✓'); });
  $('#nz').onclick = () => zoneForm(null);
  document.querySelectorAll('[data-e]').forEach((b) => (b.onclick = () => zoneForm(zones.find((z) => z.id === +b.dataset.e))));
  document.querySelectorAll('[data-d]').forEach((b) => (b.onclick = guard(async () => { if (!confirm('حذف المنطقة؟')) return; await api('/zones/' + b.dataset.d, 'DELETE'); vSettings(); })));
});
function zoneForm(z) {
  sheet(`<h3>${z ? 'تعديل منطقة' : 'منطقة جديدة'}</h3><form id="zf"><div class="f"><label>المحافظة</label><input id="z_g" value="${esc(z?.governorate)}"></div><div class="f"><label>المنطقة *</label><input id="z_a" value="${esc(z?.area)}" required></div><div class="f"><label>رسوم التوصيل</label><input id="z_f" type="number" step="0.01" min="0" value="${z?.fee ?? settings.delivery_fee ?? 0}"></div>
  <div class="f ck"><input type="checkbox" id="z_v" ${z ? (z.visible ? 'checked' : '') : 'checked'}><label>مفعّلة</label></div><div class="row"><button class="btn g">حفظ</button><button type="button" class="btn l" id="zcl">إلغاء</button></div></form>`);
  $('#zcl').onclick = closeSheet;
  $('#zf').onsubmit = guard(async (e) => {
    e.preventDefault();
    const body = { governorate: $('#z_g').value, area: $('#z_a').value, fee: +$('#z_f').value, visible: $('#z_v').checked };
    if (z) await api('/zones/' + z.id, 'PUT', body); else await api('/zones', 'POST', body);
    toast('تم الحفظ ✓'); closeSheet(); vSettings();
  });
}

start();
})();
