/* أسواق الليثي وال فولي — واجهة المتجر */
(() => {
const $ = (s, r = document) => r.querySelector(s);
const app = $('#app');
const S = { settings: {}, categories: [], products: [], banners: [], zones: [] };
const selUnit = {};            // الوحدة المختارة لكل منتج في البطاقات
let cart = [];
try { cart = JSON.parse(localStorage.getItem('lf_cart') || '[]'); } catch { cart = []; }

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cur = () => S.settings.currency || 'ج.م';
const fmt = (n) => (Math.round(n * 100) / 100).toLocaleString('ar-EG', { maximumFractionDigits: 2 });
const money = (n) => `${fmt(n)} ${cur()}`;
const img = (id, w) => (id ? `/img/${id}` : '');
const byId = (id) => S.products.find((p) => p.id === +id);
const stepOf = (unit) => (/كيلو/.test(unit) && !/نصف|ربع/.test(unit) ? 0.5 : 1);

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 1800);
}
async function api(path, opts = {}) {
  const r = await fetch(path, { headers: { 'content-type': 'application/json' }, ...opts });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'حدث خطأ');
  return d;
}

/* ---------- السلة ---------- */
const saveCart = () => { localStorage.setItem('lf_cart', JSON.stringify(cart)); updateBadge(); };
function updateBadge() {
  const n = cart.length;
  for (const id of ['cartBadge', 'cartBadge2']) { const b = $('#' + id); if (b) { b.textContent = n || ''; b.dataset.n = n; } }
}
const optOf = (p, unit) => p.unit_options.find((o) => o.unit === unit) || p.unit_options[0];
const lineOf = (pid, unit) => cart.find((l) => l.pid === +pid && l.unit === unit);
function baseUsed(pid, exceptUnit) {
  const p = byId(pid);
  return cart.filter((l) => l.pid === +pid && l.unit !== exceptUnit).reduce((s, l) => s + l.qty * optOf(p, l.unit).factor, 0);
}
function setQty(pid, unit, qty) {
  const p = byId(pid); if (!p) return false;
  const o = optOf(p, unit);
  const maxBase = p.stock_qty - baseUsed(pid, unit);
  if (qty * o.factor > maxBase + 1e-9) {
    qty = Math.floor((maxBase / o.factor) / stepOf(unit)) * stepOf(unit);
    toast(`المتاح من ${p.name} ${fmt(p.stock_qty)} ${p.unit} فقط`);
  }
  let l = lineOf(pid, unit);
  if (qty <= 0) { cart = cart.filter((x) => x !== l); saveCart(); return true; }
  if (!l) { l = { pid: +pid, unit, qty: 0 }; cart.push(l); }
  l.qty = Math.round(qty * 100) / 100; saveCart(); return true;
}
function cartTotals() {
  let sub = 0;
  for (const l of cart) { const p = byId(l.pid); if (p) sub += optOf(p, l.unit).price * l.qty; }
  return sub;
}
function pruneCart() {
  cart = cart.filter((l) => { const p = byId(l.pid); return p && p.in_stock && p.stock_qty > 0 && p.unit_options.some((o) => o.unit === l.unit); });
  saveCart();
}
function deliveryFeeFor(area) {
  const z = S.zones.find((z) => z.area === area);
  return z ? z.fee : +S.settings.delivery_fee || 0;
}

/* ---------- مكونات العرض ---------- */
const avail = (p) => p.in_stock && p.stock_qty > 0;
const catEmoji = (p) => (S.categories.find((c) => c.id === p.category_id) || {}).emoji || '🥬';

function card(p) {
  const unit = selUnit[p.id] && p.unit_options.some((o) => o.unit === selUnit[p.id]) ? selUnit[p.id] : p.unit;
  selUnit[p.id] = unit;
  const o = optOf(p, unit);
  const baseOpt = optOf(p, p.unit);
  const hasOld = p.old_price && o.unit === p.unit;
  const disc = hasOld ? Math.round((1 - p.price / p.old_price) * 100) : 0;
  const l = lineOf(p.id, unit);
  const ok = avail(p);
  const unitUi = p.unit_options.length > 1
    ? `<select class="unit-sel" data-act="unit" data-id="${p.id}">${p.unit_options.map((x) => `<option ${x.unit === unit ? 'selected' : ''}>${esc(x.unit)}</option>`).join('')}</select>` : '';
  const action = !ok ? `<button class="add" disabled>غير متوفر</button>`
    : l ? `<div class="stepper"><button data-act="dec" data-id="${p.id}" aria-label="إنقاص">−</button><b>${fmt(l.qty)}</b><button data-act="inc" data-id="${p.id}" aria-label="زيادة">+</button></div>`
    : `<button class="add" data-act="add" data-id="${p.id}">🛒 أضف للسلة</button>`;
  return `<article class="card">
    ${disc > 0 ? `<span class="tag">خصم ${disc}%</span>` : p.best_seller ? `<span class="tag y">الأكثر مبيعًا</span>` : p.is_new ? `<span class="tag g">جديد</span>` : ''}
    <div class="im" data-act="open" data-id="${p.id}">${p.image_id ? `<img loading="lazy" decoding="async" src="${img(p.image_id)}" alt="${esc(p.name)}">` : `<span class="ph">${catEmoji(p)}</span>`}${ok ? '' : '<div class="sold">نفدت الكمية</div>'}</div>
    <div class="bd">
      <h3 data-act="open" data-id="${p.id}">${esc(p.name)}</h3>
      <div class="price ${hasOld ? 'deal' : ''}"><b>${money(o.price)}</b>${hasOld ? `<s>${money(p.old_price)}</s>` : ''}<small>/ ${esc(o.unit)}</small></div>
      ${unitUi}${action}
    </div></article>`;
}
const grid = (list) => list.length ? `<div class="grid">${list.map(card).join('')}</div>` : `<div class="empty"><div class="e">🥕</div>لا توجد منتجات هنا حاليًا</div>`;
const section = (title, link, list) => list.length ? `<section class="sec"><div class="sec-h"><h2>${esc(title)}</h2>${link ? `<a href="${link}">عرض الكل</a>` : ''}</div><div class="hscroll">${list.map(card).join('')}</div></section>` : '';

function catChip(c, active) {
  return `<a class="cat ${active ? 'active' : ''}" href="#/c/${c.id}"><div class="ic">${c.image_id ? `<img loading="lazy" src="${img(c.image_id)}" alt="">` : c.emoji || '🥬'}</div><span>${esc(c.name)}</span></a>`;
}

/* ---------- الصفحات ---------- */
let heroTimer;
function pageHome() {
  const hero = S.banners.filter((b) => b.slot === 'hero');
  const promos = S.banners.filter((b) => b.slot !== 'hero');
  const st = S.settings;
  const slides = hero.length ? hero : [{ title: st.hero_title, subtitle: st.hero_subtitle, button_text: st.hero_button, link: '#/c/all' }];
  const visible = S.products;
  const findCat = (re) => S.categories.find((c) => re.test(c.name));
  const vegCat = S.categories.find((c) => c.name === 'الخضروات') || findCat(/خضر/);
  const fruitCat = S.categories.find((c) => c.name === 'الفاكهة') || findCat(/فاكه/);
  const offers = visible.filter((p) => p.is_offer || (p.old_price && p.old_price > p.price));
  const best = visible.filter((p) => p.best_seller);
  const bestList = best.length ? best : [...visible].sort((a, b) => b.sold_count - a.sold_count).filter((p) => p.sold_count > 0).slice(0, 10);
  const nw = visible.filter((p) => p.is_new);
  const newList = nw.length ? nw : [...visible].sort((a, b) => b.id - a.id).slice(0, 10);
  const promoHtml = (b) => `<a class="promo ${b.image_id ? '' : 'plain'}" href="${esc(b.link || '#/c/all')}">${b.image_id ? `<img class="bg" loading="lazy" src="${img(b.image_id)}" alt=""><div class="shade"></div>` : ''}<div class="txt"><h3>${esc(b.title)}</h3><p>${esc(b.subtitle)}</p>${b.button_text ? `<span class="btn">${esc(b.button_text)}</span>` : ''}</div></a>`;
  const half = Math.ceil(promos.length / 2);

  app.innerHTML = `
  <div class="hero" id="hero">${slides.map((b, i) => `<div class="slide ${i ? '' : 'on'}">${b.image_id ? `<img class="bg" src="${img(b.image_id)}" alt="" ${i ? 'loading="lazy"' : 'fetchpriority="high"'}>` : ''}<div class="shade"></div><div class="txt"><h1>${esc(b.title)}</h1><p>${esc(b.subtitle)}</p>${b.button_text ? `<a class="btn" href="${esc(b.link || '#/c/all')}">${esc(b.button_text)}</a>` : ''}</div></div>`).join('')}${slides.length > 1 ? `<div class="dots">${slides.map((_, i) => `<i class="${i ? '' : 'on'}" data-dot="${i}"></i>`).join('')}</div>` : ''}</div>
  <div class="perks"><div class="perk"><b>🚚</b>توصيل لكل المناطق</div><div class="perk"><b>🥗</b>طازج يوميًا</div><div class="perk"><b>💵</b>الدفع عند الاستلام</div></div>
  ${S.categories.length ? `<section class="sec"><div class="sec-h"><h2>تسوق حسب الأقسام</h2><a href="#/cats">كل الأقسام</a></div><div class="cats">${S.categories.map((c) => catChip(c)).join('')}</div></section>` : ''}
  ${section(st.section_offers_title || 'العروض اليومية', '#/c/offers', offers)}
  ${promos.length ? `<section class="sec"><div class="promos">${promos.slice(0, half).map(promoHtml).join('')}</div></section>` : ''}
  ${vegCat ? section(st.section_veg_title || 'الخضار الطازجة', '#/c/' + vegCat.id, visible.filter((p) => p.category_id === vegCat.id)) : ''}
  ${fruitCat ? section(st.section_fruit_title || 'الفاكهة الطازجة', '#/c/' + fruitCat.id, visible.filter((p) => p.category_id === fruitCat.id)) : ''}
  ${section(st.section_best_title || 'الأكثر مبيعًا', '#/c/best', bestList)}
  ${promos.length > 1 ? `<section class="sec"><div class="promos">${promos.slice(half).map(promoHtml).join('')}</div></section>` : ''}
  ${section(st.section_new_title || 'وصل حديثًا', '#/c/new', newList)}
  <section class="sec"><div class="about"><h2>${esc(st.about_title)}</h2><p>${esc(st.about_text)}</p></div></section>`;
  startHero();
}
function startHero() {
  clearInterval(heroTimer);
  const slides = [...document.querySelectorAll('#hero .slide')];
  if (slides.length < 2) return;
  let i = 0;
  const go = (n) => { slides[i].classList.remove('on'); $('#hero [data-dot].on')?.classList.remove('on'); i = n; slides[i].classList.add('on'); $(`#hero [data-dot="${i}"]`)?.classList.add('on'); };
  heroTimer = setInterval(() => go((i + 1) % slides.length), 5000);
  $('#hero').onclick = (e) => { const d = e.target.closest('[data-dot]'); if (d) go(+d.dataset.dot); };
}

function pageCats() {
  app.innerHTML = `<div class="page-h"><h1>الأقسام</h1></div><div class="catgrid">${S.categories.map((c) => catChip(c)).join('')}</div>`;
}

function pageList(key, sort = 'def') {
  let title = 'كل المنتجات', list = S.products;
  if (key === 'offers') { title = 'العروض'; list = list.filter((p) => p.is_offer || (p.old_price && p.old_price > p.price)); }
  else if (key === 'best') { title = 'الأكثر مبيعًا'; list = list.filter((p) => p.best_seller).concat(list.filter((p) => !p.best_seller && p.sold_count > 0).sort((a, b) => b.sold_count - a.sold_count)); }
  else if (key === 'new') { title = 'وصل حديثًا'; list = [...list].sort((a, b) => b.id - a.id).slice(0, 30); }
  else if (key !== 'all') { const c = S.categories.find((c) => c.id === +key); title = c ? c.name : 'القسم'; list = list.filter((p) => p.category_id === +key); }
  const sorted = [...list];
  if (sort === 'lo') sorted.sort((a, b) => a.price - b.price);
  if (sort === 'hi') sorted.sort((a, b) => b.price - a.price);
  if (sort === 'name') sorted.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  app.innerHTML = `<div class="page-h"><button class="back" data-act="back">→</button><h1>${esc(title)}</h1></div>
    <div class="cats">${S.categories.map((c) => catChip(c, String(c.id) === key)).join('')}</div>
    <div class="toolbar"><select id="sortSel" aria-label="ترتيب"><option value="def">الترتيب الافتراضي</option><option value="lo" ${sort === 'lo' ? 'selected' : ''}>السعر: من الأقل للأعلى</option><option value="hi" ${sort === 'hi' ? 'selected' : ''}>السعر: من الأعلى للأقل</option><option value="name" ${sort === 'name' ? 'selected' : ''}>الاسم</option></select></div>
    ${grid(sorted)}`;
  $('#sortSel').onchange = (e) => { currentSort = e.target.value; pageList(key, currentSort); };
}
let currentSort = 'def';

function pageSearch(q) {
  const t = q.trim().toLowerCase();
  const list = S.products.filter((p) => p.name.toLowerCase().includes(t) || (p.description || '').toLowerCase().includes(t));
  app.innerHTML = `<div class="page-h"><button class="back" data-act="back">→</button><h1>نتائج البحث: ${esc(q)}</h1></div>${grid(list)}`;
}

function pageCart() {
  pruneCart();
  const st = S.settings;
  if (!cart.length) { app.innerHTML = `<div class="empty"><div class="e">🛒</div><p>سلتك فارغة</p><a class="btn" href="#/c/all">ابدأ التسوق</a></div>`; return; }
  const sub = cartTotals(), min = +st.min_order || 0;
  app.innerHTML = `<div class="page-h"><button class="back" data-act="back">→</button><h1>سلة المشتريات</h1></div>
  ${cart.map((l) => { const p = byId(l.pid), o = optOf(p, l.unit); return `<div class="cart-item"><div class="th">${p.image_id ? `<img src="${img(p.image_id)}" alt="">` : catEmoji(p)}</div><div class="inf"><b>${esc(p.name)}</b><small>${money(o.price)} / ${esc(o.unit)}</small><div class="ln">${money(o.price * l.qty)}</div></div><div class="mini"><button data-act="cdec" data-id="${p.id}" data-u="${esc(l.unit)}">−</button><b>${fmt(l.qty)}</b><button data-act="cinc" data-id="${p.id}" data-u="${esc(l.unit)}">+</button></div><button class="rm" data-act="crm" data-id="${p.id}" data-u="${esc(l.unit)}" aria-label="حذف">🗑️</button></div>`; }).join('')}
  <div class="sum"><div class="r"><span>إجمالي المنتجات</span><span>${money(sub)}</span></div><div class="r"><span>رسوم التوصيل</span><span>تُحسب حسب المنطقة</span></div></div>
  ${min && sub < min ? `<div class="note">الحد الأدنى للطلب ${money(min)} — أضف ${money(min - sub)} لإتمام الطلب</div>` : ''}
  <a class="btn red block" href="#/checkout" ${min && sub < min ? 'style="pointer-events:none;opacity:.5"' : ''}>متابعة إتمام الطلب ←</a>`;
}

let map, marker;
function pageCheckout() {
  pruneCart();
  if (!cart.length) { location.hash = '#/cart'; return; }
  const st = S.settings;
  const govs = [...new Set(S.zones.map((z) => z.governorate).filter(Boolean))];
  const saved = JSON.parse(localStorage.getItem('lf_cust') || '{}');
  app.innerHTML = `<div class="page-h"><button class="back" data-act="back">→</button><h1>إتمام الطلب</h1></div>
  <form id="ckForm" novalidate>
  <div class="form"><h3>بيانات العميل</h3>
    <div class="fld"><label>الاسم *</label><input name="customer_name" value="${esc(saved.customer_name)}" autocomplete="name" required></div>
    <div class="two"><div class="fld"><label>رقم الهاتف *</label><input name="phone" type="tel" inputmode="tel" value="${esc(saved.phone)}" autocomplete="tel" required></div>
    <div class="fld"><label>رقم واتساب</label><input name="whatsapp" type="tel" inputmode="tel" value="${esc(saved.whatsapp)}"></div></div></div>
  <div class="form"><h3>عنوان التوصيل</h3>
    <div class="two"><div class="fld"><label>المحافظة</label>${govs.length ? `<select name="governorate" id="govSel"><option value="">اختر المحافظة</option>${govs.map((g) => `<option ${saved.governorate === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select>` : `<input name="governorate" value="${esc(saved.governorate)}">`}</div>
    <div class="fld"><label>المنطقة</label>${S.zones.length ? `<select name="area" id="areaSel"></select>` : `<input name="area" value="${esc(saved.area)}">`}</div></div>
    <div class="fld"><label>العنوان بالتفصيل *</label><textarea name="address" rows="2" required placeholder="الشارع - رقم العقار - الدور - علامة مميزة">${esc(saved.address)}</textarea></div>
    <div class="fld"><label>تحديد الموقع على الخريطة</label>
      <button type="button" class="btn ghost block" id="locBtn">📍 استخدم موقعي الحالي</button>
      <div id="map"></div><small style="color:var(--muted);font-weight:600">اضغط على الخريطة أو اسحب العلامة لتحديد موقع التوصيل بدقة</small></div>
    <div class="fld"><label>ملاحظات إضافية</label><textarea name="notes" rows="2" placeholder="أي تعليمات للتوصيل أو للطلب"></textarea></div></div>
  <div class="form"><h3>طريقة الدفع</h3><div class="pay">💵 الدفع عند الاستلام</div></div>
  <div class="form"><h3>ملخص الطلب</h3><div id="ckSum"></div></div>
  <div id="ckErr" class="note" style="display:none;background:#fde2e2;color:#a00"></div>
  <button class="btn red block" id="ckBtn" type="submit">تأكيد الطلب ✓</button></form>`;
  const areaSel = $('#areaSel'), govSel = $('#govSel');
  const fillAreas = () => {
    if (!areaSel) return;
    const g = govSel ? govSel.value : '';
    const zs = S.zones.filter((z) => !g || z.governorate === g);
    areaSel.innerHTML = `<option value="">اختر المنطقة</option>` + zs.map((z) => `<option ${saved.area === z.area ? 'selected' : ''}>${esc(z.area)}</option>`).join('');
    sum();
  };
  const sum = () => {
    const sub = cartTotals(); const fee = deliveryFeeFor(areaSel ? areaSel.value : '');
    $('#ckSum').innerHTML = cart.map((l) => { const p = byId(l.pid), o = optOf(p, l.unit); return `<div class="r"><span>${esc(p.name)} <small>(${fmt(l.qty)} × ${esc(o.unit)})</small></span><span>${money(o.price * l.qty)}</span></div>`; }).join('')
      + `<div class="sum" style="box-shadow:none;padding:6px 0 0;margin:6px 0 0"><div class="r"><span>إجمالي المنتجات</span><span>${money(sub)}</span></div><div class="r"><span>رسوم التوصيل</span><span>${money(fee)}</span></div><div class="r t"><span>الإجمالي النهائي</span><span>${money(sub + fee)}</span></div></div>`;
  };
  if (govSel) govSel.onchange = fillAreas;
  if (areaSel) areaSel.onchange = sum;
  fillAreas(); sum();
  initMap();
  $('#ckForm').onsubmit = submitOrder;
}

function loadLeaflet() {
  if (window.L) return Promise.resolve();
  return new Promise((res, rej) => {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(css);
    const s = document.createElement('script'); s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s);
  });
}
let picked = null;
async function initMap() {
  picked = null;
  try { await loadLeaflet(); } catch { $('#map').innerHTML = '<div class="empty">تعذر تحميل الخريطة، يمكنك كتابة العنوان بالتفصيل</div>'; return; }
  if (!$('#map')) return;
  map = L.map('map').setView([30.0444, 31.2357], 11);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
  const put = (lat, lng) => {
    picked = { lat, lng };
    if (marker) marker.setLatLng([lat, lng]);
    else { marker = L.marker([lat, lng], { draggable: true }).addTo(map); marker.on('dragend', () => { const p = marker.getLatLng(); picked = { lat: p.lat, lng: p.lng }; }); }
  };
  marker = null;
  map.on('click', (e) => put(e.latlng.lat, e.latlng.lng));
  $('#locBtn').onclick = () => {
    if (!navigator.geolocation) return toast('المتصفح لا يدعم تحديد الموقع');
    toast('جارٍ تحديد موقعك...');
    navigator.geolocation.getCurrentPosition((pos) => { put(pos.coords.latitude, pos.coords.longitude); map.setView([pos.coords.latitude, pos.coords.longitude], 16); }, () => toast('لم نتمكن من تحديد موقعك، اضغط على الخريطة'), { enableHighAccuracy: true, timeout: 12000 });
  };
  setTimeout(() => map.invalidateSize(), 300);
}

async function submitOrder(e) {
  e.preventDefault();
  const f = new FormData(e.target); const v = Object.fromEntries(f);
  const box = $('#ckErr'); box.style.display = 'none';
  const fail = (m) => { box.textContent = m; box.style.display = 'block'; box.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
  if (!v.customer_name.trim()) return fail('من فضلك اكتب الاسم');
  if (v.phone.replace(/\D/g, '').length < 8) return fail('رقم الهاتف غير صحيح');
  if (v.address.trim().length < 5) return fail('من فضلك اكتب العنوان بالتفصيل');
  const btn = $('#ckBtn'); btn.disabled = true; btn.textContent = 'جارٍ إرسال الطلب...';
  try {
    const body = { ...v, lat: picked?.lat ?? null, lng: picked?.lng ?? null, items: cart.map((l) => ({ product_id: l.pid, unit: l.unit, qty: l.qty })) };
    const r = await api('/api/orders', { method: 'POST', body: JSON.stringify(body) });
    localStorage.setItem('lf_cust', JSON.stringify({ customer_name: v.customer_name, phone: v.phone, whatsapp: v.whatsapp, governorate: v.governorate, area: v.area, address: v.address }));
    cart = []; saveCart();
    sessionStorage.setItem('lf_done', JSON.stringify(r));
    location.hash = '#/done';
    loadData(true);
  } catch (er) { btn.disabled = false; btn.textContent = 'تأكيد الطلب ✓'; fail(er.message); loadData(true); }
}

function pageDone() {
  let r = {}; try { r = JSON.parse(sessionStorage.getItem('lf_done') || '{}'); } catch {}
  const wa = (S.settings.whatsapp || '').replace(/\D/g, '');
  app.innerHTML = `<div class="ok"><div class="c">✓</div><h1 style="color:var(--green);font-weight:900">تم استلام طلبك بنجاح!</h1>
  <p style="font-weight:700">رقم طلبك: <b style="color:var(--red);font-size:20px">${esc(r.order_no || '')}</b></p>
  <p style="color:var(--muted);font-weight:600">الإجمالي ${money(r.total || 0)} — الدفع عند الاستلام.<br>سنتواصل معك قريبًا لتأكيد الطلب.</p>
  <div style="display:grid;gap:10px;max-width:340px;margin:20px auto 0">
  ${wa ? `<a class="btn green" target="_blank" rel="noopener" href="https://wa.me/${wa}?text=${encodeURIComponent('مرحبًا، أرغب في متابعة طلبي رقم ' + (r.order_no || ''))}">💬 تواصل عبر واتساب</a>` : ''}
  <a class="btn red" href="#/">العودة للرئيسية</a></div></div>`;
}

/* ---------- الفوتر والنافذة ---------- */
function renderChrome() {
  const st = S.settings;
  $('#storeName').textContent = st.store_name || 'أسواق الليثي وال فولي';
  const ann = (st.announcements || '').split('|').map((s) => s.trim()).filter(Boolean);
  const tb = $('#topbar'); tb.style.display = ann.length ? '' : 'none';
  tb.innerHTML = `<div class="track">${[...ann, ...ann, ...ann].map((a) => `<span>${esc(a)}</span>`).join('')}</div>`;
  const wa = (st.whatsapp || '').replace(/\D/g, '');
  $('#footer').innerHTML = `<footer class="ft"><div class="container"><div class="cols">
    <div><h4>${esc(st.store_name)} | ${esc(st.store_name_en)}</h4><p>${esc(st.about_text)}</p></div>
    <div><h4>تواصل معنا</h4>${st.phone ? `<a href="tel:${esc(st.phone)}">📞 ${esc(st.phone)}</a>` : ''}${wa ? `<a target="_blank" rel="noopener" href="https://wa.me/${wa}">💬 واتساب</a>` : ''}${st.address ? `<p>📍 ${esc(st.address)}</p>` : ''}${st.facebook ? `<a target="_blank" rel="noopener" href="${esc(st.facebook)}">فيسبوك</a>` : ''}${st.instagram ? `<a target="_blank" rel="noopener" href="${esc(st.instagram)}">انستجرام</a>` : ''}</div>
    <div><h4>روابط سريعة</h4><a href="#/">الرئيسية</a><a href="#/cats">الأقسام</a><a href="#/c/offers">العروض</a><a href="#/cart">السلة</a><a href="/privacy.html">سياسة الخصوصية</a></div></div>
    <div class="copy">© ${new Date().getFullYear()} ${esc(st.store_name)} — جميع الحقوق محفوظة</div></div></footer>`;
  document.title = `${st.store_name || ''} | ${st.store_name_en || ''}`;
}

let sheetState = null;
function openProduct(id) {
  const p = byId(id); if (!p) return;
  sheetState = { id: p.id, unit: selUnit[p.id] || p.unit, qty: stepOf(selUnit[p.id] || p.unit) };
  drawSheet(); $('#ov').classList.add('on'); document.body.style.overflow = 'hidden';
}
function drawSheet() {
  const p = byId(sheetState.id), o = optOf(p, sheetState.unit), ok = avail(p);
  const hasOld = p.old_price && o.unit === p.unit;
  $('#sheet').innerHTML = `<div class="pim">${p.image_id ? `<img src="${img(p.image_id)}" alt="${esc(p.name)}">` : `<span style="font-size:90px">${catEmoji(p)}</span>`}<button class="x" data-act="close" aria-label="إغلاق">✕</button></div>
  <div class="pb"><h2>${esc(p.name)}</h2>
  <div class="price ${hasOld ? 'deal' : ''}"><b style="font-size:24px">${money(o.price)}</b>${hasOld ? `<s>${money(p.old_price)}</s>` : ''}<small>/ ${esc(o.unit)}</small></div>
  <p style="color:var(--muted);font-weight:600;line-height:1.8">${esc(p.description) || ''}</p>
  <div style="font-weight:700;font-size:13px">${ok ? `<span style="color:var(--green)">● متوفر</span> — المتاح ${fmt(p.stock_qty)} ${esc(p.unit)}` : '<span style="color:var(--red)">● غير متوفر حاليًا</span>'}</div>
  ${p.unit_options.length > 1 ? `<div class="chips">${p.unit_options.map((x) => `<button class="chip ${x.unit === sheetState.unit ? 'on' : ''}" data-act="sunit" data-u="${esc(x.unit)}">${esc(x.unit)} — ${money(x.price)}</button>`).join('')}</div>` : ''}
  <div class="qrow"><b>الكمية</b><div class="stepper"><button data-act="sdec">−</button><b>${fmt(sheetState.qty)}</b><button data-act="sinc">+</button></div></div>
  <button class="btn red block" data-act="sadd" ${ok ? '' : 'disabled'}>🛒 أضف للسلة — ${money(o.price * sheetState.qty)}</button></div>`;
}
const closeSheet = () => { $('#ov').classList.remove('on'); document.body.style.overflow = ''; sheetState = null; };

/* ---------- الأحداث ---------- */
function rerender() { route(true); }
document.addEventListener('click', (e) => {
  if (e.target.id === 'ov') return closeSheet();
  const t = e.target.closest('[data-act]'); if (!t) return;
  const act = t.dataset.act, id = +t.dataset.id, u = t.dataset.u;
  const p = id ? byId(id) : null;
  const unit = p ? selUnit[id] || p.unit : null;
  switch (act) {
    case 'back': history.length > 1 ? history.back() : (location.hash = '#/'); break;
    case 'open': openProduct(id); break;
    case 'close': closeSheet(); break;
    case 'add': setQty(id, unit, stepOf(unit)); toast('تمت الإضافة للسلة ✓'); rerender(); break;
    case 'inc': setQty(id, unit, (lineOf(id, unit)?.qty || 0) + stepOf(unit)); rerender(); break;
    case 'dec': setQty(id, unit, (lineOf(id, unit)?.qty || 0) - stepOf(unit)); rerender(); break;
    case 'cinc': setQty(id, u, (lineOf(id, u)?.qty || 0) + stepOf(u)); rerender(); break;
    case 'cdec': setQty(id, u, (lineOf(id, u)?.qty || 0) - stepOf(u)); rerender(); break;
    case 'crm': setQty(id, u, 0); rerender(); break;
    case 'sunit': sheetState.unit = u; sheetState.qty = stepOf(u); selUnit[sheetState.id] = u; drawSheet(); break;
    case 'sinc': sheetState.qty += stepOf(sheetState.unit); drawSheet(); break;
    case 'sdec': sheetState.qty = Math.max(stepOf(sheetState.unit), sheetState.qty - stepOf(sheetState.unit)); drawSheet(); break;
    case 'sadd': {
      const cur0 = lineOf(sheetState.id, sheetState.unit)?.qty || 0;
      setQty(sheetState.id, sheetState.unit, cur0 + sheetState.qty); toast('تمت الإضافة للسلة ✓'); closeSheet(); rerender(); break;
    }
  }
});
document.addEventListener('change', (e) => {
  const t = e.target.closest('[data-act="unit"]'); if (!t) return;
  selUnit[+t.dataset.id] = t.value; rerender();
});
$('#searchForm').onsubmit = (e) => { e.preventDefault(); const q = $('#q').value.trim(); if (q) location.hash = '#/s/' + encodeURIComponent(q); };
let st0; $('#q').addEventListener('input', (e) => { clearTimeout(st0); const q = e.target.value.trim(); if (!q) return; st0 = setTimeout(() => { if (location.hash.startsWith('#/s/')) location.replace('#/s/' + encodeURIComponent(q)); }, 350); });

/* ---------- الراوتر ---------- */
function route() {
  const h = location.hash || '#/';
  const [, a, b] = h.match(/^#\/([^/]*)\/?(.*)$/) || [];
  if (h.startsWith('#/s/')) { }
  const sy = window.scrollY;
  const keep = arguments[0] === true;
  clearInterval(heroTimer);
  const navKey = { '': 'home', cats: 'cats', cart: 'cart', checkout: 'cart', c: b === 'offers' ? 'offers' : b === 'all' ? 'all' : 'cats' }[a] ?? 'home';
  document.querySelectorAll('nav.bn a').forEach((x) => x.classList.toggle('on', x.dataset.r === navKey));
  if (!S.loaded) return;
  if (a === 'cats') pageCats();
  else if (a === 'c') pageList(decodeURIComponent(b || 'all'), keep ? currentSort : (currentSort = 'def'));
  else if (a === 's') { pageSearch(decodeURIComponent(b || '')); if (!keep) $('#q').value = decodeURIComponent(b || ''); }
  else if (a === 'cart') pageCart();
  else if (a === 'checkout') pageCheckout();
  else if (a === 'done') pageDone();
  else pageHome();
  if (keep) window.scrollTo(0, sy); else window.scrollTo(0, 0);
  if (a !== 'checkout' && map) { map.remove(); map = null; marker = null; }
}
window.addEventListener('hashchange', () => route());

async function loadData(silent) {
  try {
    const d = await api('/api/bootstrap');
    Object.assign(S, d, { loaded: true });
    renderChrome(); pruneCart(); updateBadge();
    if (!silent) route(); else if (!/^#\/(checkout|done)/.test(location.hash)) route(true);
  } catch (er) {
    if (!S.loaded) app.innerHTML = `<div class="empty"><div class="e">⚠️</div>تعذر تحميل المتجر، تحقق من الاتصال<br><br><button class="btn red" onclick="location.reload()">إعادة المحاولة</button></div>`;
  }
}
updateBadge();
loadData();
if (location.hash === '#/done' && !sessionStorage.getItem('lf_done')) location.hash = '#/';
})();
