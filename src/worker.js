// أسواق الليثي وال فولي | AL LAITHY & EL FOLY MARKETS
// Cloudflare Worker + D1 — API المتجر ولوحة الإدارة

const SESSION_TTL = 60 * 60 * 24 * 7; // 7 أيام
const MAX_IMAGE_B64 = 900 * 1024;      // حد أقصى لحجم الصورة المضغوطة (base64)
const ALLOWED_MIME = ['image/webp', 'image/jpeg', 'image/png'];
const STATUSES = ['new', 'confirmed', 'preparing', 'out', 'delivered', 'cancelled'];

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
const err = (message, status = 400) => json({ error: message }, status);

const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const str = (v, max = 500) => String(v ?? '').trim().slice(0, max);
const bool = (v) => (v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0);

// ---------- أدوات الأمان ----------
function timingSafeEqual(a, b) {
  const enc = new TextEncoder();
  const A = enc.encode(a), B = enc.encode(b);
  let diff = A.length ^ B.length;
  const len = Math.max(A.length, B.length);
  for (let i = 0; i < len; i++) diff |= (A[i] || 0) ^ (B[i] || 0);
  return diff === 0;
}
function randomToken() {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}
function getCookie(req, name) {
  const c = req.headers.get('cookie') || '';
  for (const part of c.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}
async function isAdmin(req, env) {
  const token = getCookie(req, 'admin_session');
  if (!token || token.length !== 64) return false;
  const row = await env.DB.prepare('SELECT expires_at FROM sessions WHERE token = ?').bind(token).first();
  if (!row) return false;
  if (row.expires_at < Math.floor(Date.now() / 1000)) {
    await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run();
    return false;
  }
  return true;
}
function sameOrigin(req) {
  // حماية CSRF للعمليات المعدِّلة: نتحقق من أن الطلب من نفس النطاق
  const origin = req.headers.get('origin');
  if (!origin) return true;
  return new URL(origin).host === new URL(req.url).host;
}

// ---------- الصور (مخزنة في D1 بدون R2) ----------
async function serveImage(env, id, req) {
  const cacheKey = new Request(new URL(req.url).toString(), { method: 'GET' });
  const cache = caches.default;
  const hit = await cache.match(cacheKey);
  if (hit) return hit;
  const row = await env.DB.prepare('SELECT mime, data FROM images WHERE id = ?').bind(id).first();
  if (!row) return new Response('Not found', { status: 404 });
  const bin = Uint8Array.from(atob(row.data), (c) => c.charCodeAt(0));
  const res = new Response(bin, {
    headers: {
      'content-type': row.mime,
      'cache-control': 'public, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
    },
  });
  await cache.put(cacheKey, res.clone());
  return res;
}
async function cleanupImage(env, id) {
  if (!id) return;
  const used = await env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM products WHERE image_id = ?1) +
            (SELECT COUNT(*) FROM categories WHERE image_id = ?1) +
            (SELECT COUNT(*) FROM banners WHERE image_id = ?1) AS n`
  ).bind(id).first();
  if (used && used.n === 0) await env.DB.prepare('DELETE FROM images WHERE id = ?').bind(id).run();
}

// ---------- المنتجات ----------
function parseUnitOptions(raw, baseUnit, basePrice) {
  let opts = [];
  try { opts = JSON.parse(raw || '[]'); } catch { opts = []; }
  opts = opts
    .map((o) => ({ unit: str(o.unit, 30), price: num(o.price), factor: num(o.factor, 1) }))
    .filter((o) => o.unit && o.price > 0 && o.factor > 0);
  if (!opts.some((o) => o.unit === baseUnit)) opts.unshift({ unit: baseUnit, price: basePrice, factor: 1 });
  return opts;
}
function shapeProduct(p) {
  return {
    id: p.id, name: p.name, description: p.description, category_id: p.category_id, image_id: p.image_id,
    price: p.price, old_price: p.old_price, unit: p.unit,
    unit_options: parseUnitOptions(p.unit_options, p.unit, p.price),
    in_stock: p.in_stock, stock_qty: p.stock_qty, featured: p.featured, best_seller: p.best_seller,
    is_offer: p.is_offer, is_new: p.is_new, visible: p.visible, sort_order: p.sort_order, sold_count: p.sold_count,
  };
}
function productFromBody(b) {
  const unit = str(b.unit, 30) || 'كيلو';
  const price = Math.max(0, num(b.price));
  const opts = parseUnitOptions(JSON.stringify(b.unit_options || []), unit, price);
  const old = b.old_price === '' || b.old_price == null ? null : num(b.old_price);
  return {
    name: str(b.name, 150),
    description: str(b.description, 1000),
    category_id: b.category_id ? num(b.category_id) : null,
    image_id: b.image_id ? num(b.image_id) : null,
    price, old_price: old && old > price ? old : null, unit,
    unit_options: JSON.stringify(opts),
    in_stock: bool(b.in_stock), stock_qty: Math.max(0, num(b.stock_qty)),
    featured: bool(b.featured), best_seller: bool(b.best_seller), is_offer: bool(b.is_offer || (old && old > price)),
    is_new: bool(b.is_new), visible: bool(b.visible ?? 1), sort_order: num(b.sort_order),
  };
}

// ---------- الإعدادات ----------
const PUBLIC_SETTINGS_EXCLUDE = new Set([]);
async function getSettings(env) {
  const { results } = await env.DB.prepare('SELECT key, value FROM settings').all();
  const s = {};
  for (const r of results) if (!PUBLIC_SETTINGS_EXCLUDE.has(r.key)) s[r.key] = r.value;
  return s;
}

// ---------- واجهة المتجر العامة ----------
async function bootstrap(env) {
  const [settings, cats, prods, banners, zones] = await Promise.all([
    getSettings(env),
    env.DB.prepare('SELECT id, name, image_id, emoji, sort_order FROM categories WHERE visible = 1 ORDER BY sort_order, id').all(),
    env.DB.prepare('SELECT * FROM products WHERE visible = 1 ORDER BY sort_order, id DESC').all(),
    env.DB.prepare('SELECT * FROM banners WHERE visible = 1 ORDER BY sort_order, id').all(),
    env.DB.prepare('SELECT id, governorate, area, fee FROM delivery_zones WHERE visible = 1 ORDER BY governorate, area').all(),
  ]);
  return json({
    settings,
    categories: cats.results,
    products: prods.results.map(shapeProduct),
    banners: banners.results,
    zones: zones.results,
  });
}

function genOrderNo() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  const rnd = Math.floor(Math.random() * 9000 + 1000);
  return `LF${String(d.getUTCFullYear()).slice(2)}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-${rnd}`;
}

async function createOrder(env, body) {
  const name = str(body.customer_name, 100);
  const phone = str(body.phone, 20).replace(/[^\d+]/g, '');
  const whatsapp = str(body.whatsapp, 20).replace(/[^\d+]/g, '');
  const address = str(body.address, 500);
  if (name.length < 2) return err('من فضلك اكتب الاسم');
  if (phone.length < 8) return err('رقم الهاتف غير صحيح');
  if (address.length < 5) return err('من فضلك اكتب العنوان بالتفصيل');
  if (!Array.isArray(body.items) || body.items.length === 0) return err('السلة فارغة');
  if (body.items.length > 80) return err('عدد المنتجات في الطلب كبير');

  // نجمع الكميات المطلوبة لكل منتج (بالوحدة الأساسية) للتحقق من المخزون
  const lines = [];
  const needByProduct = new Map();
  for (const it of body.items) {
    const pid = num(it.product_id);
    const qty = num(it.qty);
    if (!pid || !(qty > 0) || qty > 500) return err('بيانات منتج غير صحيحة');
    const p = await env.DB.prepare('SELECT * FROM products WHERE id = ? AND visible = 1').bind(pid).first();
    if (!p) return err('أحد المنتجات لم يعد متاحًا، حدّث السلة');
    const opts = parseUnitOptions(p.unit_options, p.unit, p.price);
    const opt = opts.find((o) => o.unit === it.unit);
    if (!opt) return err(`وحدة البيع غير متاحة للمنتج ${p.name}`);
    const baseQty = Math.round(qty * opt.factor * 1000) / 1000;
    needByProduct.set(pid, (needByProduct.get(pid) || 0) + baseQty);
    lines.push({ p, opt, qty, baseQty, lineTotal: Math.round(opt.price * qty * 100) / 100 });
  }
  for (const [pid, need] of needByProduct) {
    const p = lines.find((l) => l.p.id === pid).p;
    if (!p.in_stock || p.stock_qty <= 0) return err(`المنتج "${p.name}" غير متوفر حاليًا`);
    if (need > p.stock_qty) return err(`الكمية المتاحة من "${p.name}" هي ${p.stock_qty} ${p.unit} فقط`);
  }

  const settings = await getSettings(env);
  const subtotal = Math.round(lines.reduce((s, l) => s + l.lineTotal, 0) * 100) / 100;
  const minOrder = num(settings.min_order);
  if (subtotal < minOrder) return err(`الحد الأدنى للطلب ${minOrder} ${settings.currency || ''}`);

  // رسوم التوصيل: من المنطقة إن وجدت، وإلا الرسوم الافتراضية
  let fee = num(settings.delivery_fee);
  const area = str(body.area, 100);
  const gov = str(body.governorate, 100);
  if (area) {
    const z = await env.DB.prepare('SELECT fee FROM delivery_zones WHERE area = ? AND visible = 1 LIMIT 1').bind(area).first();
    if (z) fee = z.fee;
  }
  const total = Math.round((subtotal + fee) * 100) / 100;

  const lat = body.lat != null && body.lat !== '' ? num(body.lat, null) : null;
  const lng = body.lng != null && body.lng !== '' ? num(body.lng, null) : null;
  const orderNo = genOrderNo();

  // تنفيذ ذري: خصم المخزون بشرط كفايته ثم إدخال الطلب
  const stmts = [];
  for (const [pid, need] of needByProduct) {
    stmts.push(
      env.DB.prepare(
        `UPDATE products SET stock_qty = stock_qty - ?1, sold_count = sold_count + ?1,
           in_stock = CASE WHEN stock_qty - ?1 <= 0 THEN 0 ELSE in_stock END
         WHERE id = ?2 AND stock_qty >= ?1 AND in_stock = 1`
      ).bind(need, pid)
    );
  }
  const stockResults = await env.DB.batch(stmts);
  const failed = stockResults.some((r) => r.meta.changes === 0);
  if (failed) {
    // تراجع عن الخصومات التي نجحت
    const undo = [];
    let i = 0;
    for (const [pid, need] of needByProduct) {
      if (stockResults[i].meta.changes > 0)
        undo.push(env.DB.prepare('UPDATE products SET stock_qty = stock_qty + ?1, sold_count = sold_count - ?1, in_stock = 1 WHERE id = ?2').bind(need, pid));
      i++;
    }
    if (undo.length) await env.DB.batch(undo);
    return err('نفدت كمية أحد المنتجات للتو، حدّث السلة وحاول مرة أخرى', 409);
  }

  const ins = await env.DB.prepare(
    `INSERT INTO orders (order_no, customer_name, phone, whatsapp, governorate, area, address, lat, lng, notes,
       subtotal, delivery_fee, total, payment_method, status)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?, 'cod', 'new')`
  ).bind(orderNo, name, phone, whatsapp, gov, area, address, lat, lng, str(body.notes, 500), subtotal, fee, total).run();
  const orderId = ins.meta.last_row_id;
  await env.DB.batch(
    lines.map((l) =>
      env.DB.prepare(
        'INSERT INTO order_items (order_id, product_id, name, unit, unit_price, qty, line_total, base_qty) VALUES (?,?,?,?,?,?,?,?)'
      ).bind(orderId, l.p.id, l.p.name, l.opt.unit, l.opt.price, l.qty, l.lineTotal, l.baseQty)
    )
  );
  return json({ ok: true, order_no: orderNo, total, delivery_fee: fee, subtotal }, 201);
}

// ---------- لوحة الإدارة ----------
async function adminStats(env) {
  const q = (sql) => env.DB.prepare(sql).first();
  const [orders, fresh, sales, products, outOf, todaySales] = await Promise.all([
    q('SELECT COUNT(*) n FROM orders'),
    q("SELECT COUNT(*) n FROM orders WHERE status = 'new'"),
    q("SELECT COALESCE(SUM(total),0) n FROM orders WHERE status != 'cancelled'"),
    q('SELECT COUNT(*) n FROM products'),
    q('SELECT COUNT(*) n FROM products WHERE in_stock = 0 OR stock_qty <= 0'),
    q("SELECT COALESCE(SUM(total),0) n FROM orders WHERE status != 'cancelled' AND date(created_at) = date('now')"),
  ]);
  return json({
    total_orders: orders.n, new_orders: fresh.n, total_sales: sales.n,
    products: products.n, out_of_stock: outOf.n, today_sales: todaySales.n,
  });
}

async function changeOrderStatus(env, id, status) {
  if (!STATUSES.includes(status)) return err('حالة غير صحيحة');
  const order = await env.DB.prepare('SELECT id, status FROM orders WHERE id = ?').bind(id).first();
  if (!order) return err('الطلب غير موجود', 404);
  const { results: items } = await env.DB.prepare('SELECT product_id, base_qty FROM order_items WHERE order_id = ?').bind(id).all();
  const stmts = [env.DB.prepare('UPDATE orders SET status = ? WHERE id = ?').bind(status, id)];
  if (status === 'cancelled' && order.status !== 'cancelled') {
    for (const it of items)
      if (it.product_id)
        stmts.push(env.DB.prepare('UPDATE products SET stock_qty = stock_qty + ?1, sold_count = MAX(0, sold_count - ?1), in_stock = 1 WHERE id = ?2').bind(it.base_qty, it.product_id));
  } else if (order.status === 'cancelled' && status !== 'cancelled') {
    for (const it of items)
      if (it.product_id)
        stmts.push(env.DB.prepare('UPDATE products SET stock_qty = MAX(0, stock_qty - ?1), sold_count = sold_count + ?1, in_stock = CASE WHEN stock_qty - ?1 <= 0 THEN 0 ELSE in_stock END WHERE id = ?2').bind(it.base_qty, it.product_id));
  }
  await env.DB.batch(stmts);
  return json({ ok: true });
}

function categoryFromBody(b) {
  return { name: str(b.name, 100), image_id: b.image_id ? num(b.image_id) : null, emoji: str(b.emoji, 8) || '🥬', sort_order: num(b.sort_order), visible: bool(b.visible ?? 1) };
}
function bannerFromBody(b) {
  return {
    slot: b.slot === 'hero' ? 'hero' : 'promo', title: str(b.title, 150), subtitle: str(b.subtitle, 250), button_text: str(b.button_text, 40),
    link: str(b.link, 300), image_id: b.image_id ? num(b.image_id) : null, sort_order: num(b.sort_order), visible: bool(b.visible ?? 1),
  };
}
function zoneFromBody(b) {
  return { governorate: str(b.governorate, 100), area: str(b.area, 100), fee: Math.max(0, num(b.fee)), visible: bool(b.visible ?? 1) };
}

// CRUD عام لجدول واحد
async function crudInsert(env, table, data) {
  const cols = Object.keys(data);
  const r = await env.DB.prepare(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).bind(...Object.values(data)).run();
  return r.meta.last_row_id;
}
async function crudUpdate(env, table, id, data) {
  const cols = Object.keys(data);
  await env.DB.prepare(`UPDATE ${table} SET ${cols.map((c) => c + ' = ?').join(',')} WHERE id = ?`).bind(...Object.values(data), id).run();
}

async function handleAdmin(req, env, path, url) {
  const method = req.method;
  let m;

  if (path === '/stats' && method === 'GET') return adminStats(env);

  // إعدادات
  if (path === '/settings') {
    if (method === 'GET') return json(await getSettings(env));
    if (method === 'PUT') {
      const b = await req.json();
      const stmts = Object.entries(b).filter(([k]) => /^[a-z_]{2,40}$/.test(k))
        .map(([k, v]) => env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, str(v, 2000)));
      if (stmts.length) await env.DB.batch(stmts);
      return json({ ok: true });
    }
  }

  // رفع الصور
  if (path === '/upload' && method === 'POST') {
    const b = await req.json();
    const mime = str(b.mime, 30);
    const data = String(b.data || '');
    if (!ALLOWED_MIME.includes(mime)) return err('نوع الصورة غير مدعوم');
    if (!/^[A-Za-z0-9+/=]+$/.test(data)) return err('بيانات الصورة غير صحيحة');
    if (data.length > MAX_IMAGE_B64) return err('الصورة كبيرة جدًا بعد الضغط');
    const r = await env.DB.prepare('INSERT INTO images (mime, data) VALUES (?, ?)').bind(mime, data).run();
    return json({ id: r.meta.last_row_id });
  }

  // منتجات
  if (path === '/products') {
    if (method === 'GET') {
      const { results } = await env.DB.prepare('SELECT * FROM products ORDER BY sort_order, id DESC').all();
      return json(results.map(shapeProduct));
    }
    if (method === 'POST') {
      const d = productFromBody(await req.json());
      if (!d.name) return err('اسم المنتج مطلوب');
      return json({ id: await crudInsert(env, 'products', d) }, 201);
    }
  }
  if ((m = path.match(/^\/products\/(\d+)$/))) {
    const id = num(m[1]);
    if (method === 'PUT') {
      const d = productFromBody(await req.json());
      if (!d.name) return err('اسم المنتج مطلوب');
      const old = await env.DB.prepare('SELECT image_id FROM products WHERE id = ?').bind(id).first();
      await crudUpdate(env, 'products', id, d);
      if (old && old.image_id !== d.image_id) await cleanupImage(env, old.image_id);
      return json({ ok: true });
    }
    if (method === 'DELETE') {
      const old = await env.DB.prepare('SELECT image_id FROM products WHERE id = ?').bind(id).first();
      await env.DB.prepare('DELETE FROM products WHERE id = ?').bind(id).run();
      if (old) await cleanupImage(env, old.image_id);
      return json({ ok: true });
    }
  }
  if ((m = path.match(/^\/products\/(\d+)\/toggle$/)) && method === 'POST') {
    const b = await req.json();
    const field = ['visible', 'in_stock', 'featured', 'best_seller'].includes(b.field) ? b.field : null;
    if (!field) return err('حقل غير صحيح');
    await env.DB.prepare(`UPDATE products SET ${field} = ? WHERE id = ?`).bind(bool(b.value), num(m[1])).run();
    return json({ ok: true });
  }

  // أقسام
  if (path === '/categories') {
    if (method === 'GET') return json((await env.DB.prepare('SELECT * FROM categories ORDER BY sort_order, id').all()).results);
    if (method === 'POST') {
      const d = categoryFromBody(await req.json());
      if (!d.name) return err('اسم القسم مطلوب');
      if (!d.sort_order) d.sort_order = ((await env.DB.prepare('SELECT COALESCE(MAX(sort_order),0) n FROM categories').first()).n) + 1;
      return json({ id: await crudInsert(env, 'categories', d) }, 201);
    }
  }
  if (path === '/categories/reorder' && method === 'POST') {
    const b = await req.json();
    const ids = Array.isArray(b.ids) ? b.ids.map(num) : [];
    await env.DB.batch(ids.map((id, i) => env.DB.prepare('UPDATE categories SET sort_order = ? WHERE id = ?').bind(i + 1, id)));
    return json({ ok: true });
  }
  if ((m = path.match(/^\/categories\/(\d+)$/))) {
    const id = num(m[1]);
    if (method === 'PUT') {
      const d = categoryFromBody(await req.json());
      if (!d.name) return err('اسم القسم مطلوب');
      const old = await env.DB.prepare('SELECT image_id FROM categories WHERE id = ?').bind(id).first();
      await crudUpdate(env, 'categories', id, d);
      if (old && old.image_id !== d.image_id) await cleanupImage(env, old.image_id);
      return json({ ok: true });
    }
    if (method === 'DELETE') {
      const old = await env.DB.prepare('SELECT image_id FROM categories WHERE id = ?').bind(id).first();
      await env.DB.batch([
        env.DB.prepare('UPDATE products SET category_id = NULL WHERE category_id = ?').bind(id),
        env.DB.prepare('DELETE FROM categories WHERE id = ?').bind(id),
      ]);
      if (old) await cleanupImage(env, old.image_id);
      return json({ ok: true });
    }
  }

  // طلبات
  if (path === '/orders' && method === 'GET') {
    const status = url.searchParams.get('status');
    const q = url.searchParams.get('q');
    let sql = 'SELECT * FROM orders';
    const where = [], args = [];
    if (status && STATUSES.includes(status)) { where.push('status = ?'); args.push(status); }
    if (q) { where.push('(order_no LIKE ? OR customer_name LIKE ? OR phone LIKE ?)'); const l = `%${q}%`; args.push(l, l, l); }
    if (where.length) sql += ' WHERE ' + where.join(' AND ');
    sql += ' ORDER BY id DESC LIMIT 300';
    const { results } = await env.DB.prepare(sql).bind(...args).all();
    return json(results);
  }
  if ((m = path.match(/^\/orders\/(\d+)$/))) {
    const id = num(m[1]);
    if (method === 'GET') {
      const o = await env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(id).first();
      if (!o) return err('الطلب غير موجود', 404);
      const items = (await env.DB.prepare('SELECT * FROM order_items WHERE order_id = ?').bind(id).all()).results;
      return json({ ...o, items });
    }
    if (method === 'DELETE') {
      await env.DB.batch([
        env.DB.prepare('DELETE FROM order_items WHERE order_id = ?').bind(id),
        env.DB.prepare('DELETE FROM orders WHERE id = ?').bind(id),
      ]);
      return json({ ok: true });
    }
  }
  if ((m = path.match(/^\/orders\/(\d+)\/status$/)) && method === 'PUT') {
    const b = await req.json();
    return changeOrderStatus(env, num(m[1]), b.status);
  }

  // بانرات
  if (path === '/banners') {
    if (method === 'GET') return json((await env.DB.prepare('SELECT * FROM banners ORDER BY slot, sort_order, id').all()).results);
    if (method === 'POST') return json({ id: await crudInsert(env, 'banners', bannerFromBody(await req.json())) }, 201);
  }
  if ((m = path.match(/^\/banners\/(\d+)$/))) {
    const id = num(m[1]);
    if (method === 'PUT') {
      const d = bannerFromBody(await req.json());
      const old = await env.DB.prepare('SELECT image_id FROM banners WHERE id = ?').bind(id).first();
      await crudUpdate(env, 'banners', id, d);
      if (old && old.image_id !== d.image_id) await cleanupImage(env, old.image_id);
      return json({ ok: true });
    }
    if (method === 'DELETE') {
      const old = await env.DB.prepare('SELECT image_id FROM banners WHERE id = ?').bind(id).first();
      await env.DB.prepare('DELETE FROM banners WHERE id = ?').bind(id).run();
      if (old) await cleanupImage(env, old.image_id);
      return json({ ok: true });
    }
  }

  // مناطق التوصيل
  if (path === '/zones') {
    if (method === 'GET') return json((await env.DB.prepare('SELECT * FROM delivery_zones ORDER BY governorate, area').all()).results);
    if (method === 'POST') {
      const d = zoneFromBody(await req.json());
      if (!d.area) return err('اسم المنطقة مطلوب');
      return json({ id: await crudInsert(env, 'delivery_zones', d) }, 201);
    }
  }
  if ((m = path.match(/^\/zones\/(\d+)$/))) {
    const id = num(m[1]);
    if (method === 'PUT') {
      const d = zoneFromBody(await req.json());
      if (!d.area) return err('اسم المنطقة مطلوب');
      await crudUpdate(env, 'delivery_zones', id, d);
      return json({ ok: true });
    }
    if (method === 'DELETE') {
      await env.DB.prepare('DELETE FROM delivery_zones WHERE id = ?').bind(id).run();
      return json({ ok: true });
    }
  }

  return err('غير موجود', 404);
}

// ---------- نقطة الدخول ----------
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const path = url.pathname;
    try {
      if (path.startsWith('/img/')) {
        const id = num(path.slice(5).split('.')[0]);
        return id ? serveImage(env, id, req) : new Response('Not found', { status: 404 });
      }
      if (!path.startsWith('/api/')) return env.ASSETS.fetch(req);

      const isWrite = req.method !== 'GET' && req.method !== 'HEAD';
      if (isWrite && !sameOrigin(req)) return err('طلب مرفوض', 403);

      // عام
      if (path === '/api/bootstrap' && req.method === 'GET') return bootstrap(env);
      if (path === '/api/orders' && req.method === 'POST') return createOrder(env, await req.json());

      // تسجيل الدخول
      if (path === '/api/admin/login' && req.method === 'POST') {
        if (!env.ADMIN_PASSWORD) return err('لم يتم ضبط ADMIN_PASSWORD على السيرفر', 500);
        const ip = req.headers.get('cf-connecting-ip') || 'x';
        const b = await req.json().catch(() => ({}));
        // تحديد محاولات الدخول الخاطئة (يُخزَّن في D1)
        const key = 'fail:' + ip;
        const now = Math.floor(Date.now() / 1000);
        const rec = await env.DB.prepare('SELECT expires_at FROM sessions WHERE token = ?').bind(key).first();
        const recent = await env.DB.prepare("SELECT COUNT(*) n FROM sessions WHERE token LIKE ? AND expires_at > ?").bind(key + ':%', now).first();
        if (recent && recent.n >= 8) return err('محاولات كثيرة، حاول بعد قليل', 429);
        if (!timingSafeEqual(String(b.password || ''), env.ADMIN_PASSWORD)) {
          await env.DB.prepare('INSERT INTO sessions (token, expires_at) VALUES (?, ?)').bind(key + ':' + randomToken().slice(0, 8), now + 600).run();
          return err('كلمة المرور غير صحيحة', 401);
        }
        void rec;
        const token = randomToken();
        await env.DB.batch([
          env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now),
          env.DB.prepare('INSERT INTO sessions (token, expires_at) VALUES (?, ?)').bind(token, now + SESSION_TTL),
        ]);
        return json({ ok: true }, 200, {
          'set-cookie': `admin_session=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_TTL}`,
        });
      }
      if (path === '/api/admin/logout' && req.method === 'POST') {
        const token = getCookie(req, 'admin_session');
        if (token) await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run();
        return json({ ok: true }, 200, { 'set-cookie': 'admin_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0' });
      }
      if (path === '/api/admin/me') return json({ admin: await isAdmin(req, env) });

      // كل ما تحت /api/admin يتطلب جلسة صالحة (التحقق من السيرفر)
      if (path.startsWith('/api/admin/')) {
        if (!(await isAdmin(req, env))) return err('غير مصرح', 401);
        return handleAdmin(req, env, path.slice('/api/admin'.length), url);
      }
      return err('غير موجود', 404);
    } catch (e) {
      console.error(e);
      return err('حدث خطأ في السيرفر', 500);
    }
  },
};
