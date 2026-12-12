-- أسواق الليثي والفولي | AL LAITHY & EL FOLY MARKETS
-- مخطط قاعدة بيانات Cloudflare D1

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS images (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mime TEXT NOT NULL,
  data TEXT NOT NULL,            -- base64 (الصورة تُضغط وتُصغَّر في المتصفح قبل الرفع)
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  image_id INTEGER,
  emoji TEXT DEFAULT '🥬',
  sort_order INTEGER NOT NULL DEFAULT 0,
  visible INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  category_id INTEGER,
  image_id INTEGER,
  price REAL NOT NULL DEFAULT 0,          -- سعر الوحدة الأساسية
  old_price REAL,                         -- السعر قبل الخصم
  unit TEXT NOT NULL DEFAULT 'كيلو',      -- كيلو | نصف كيلو | قطعة | صندوق
  unit_options TEXT DEFAULT '[]',         -- JSON: [{"unit":"نصف كيلو","price":12}, ...]
  in_stock INTEGER NOT NULL DEFAULT 1,
  stock_qty REAL NOT NULL DEFAULT 0,      -- الكمية المتاحة (بالوحدة الأساسية)
  featured INTEGER NOT NULL DEFAULT 0,
  best_seller INTEGER NOT NULL DEFAULT 0,
  is_offer INTEGER NOT NULL DEFAULT 0,
  is_new INTEGER NOT NULL DEFAULT 0,
  visible INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  sold_count REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_products_cat ON products(category_id);
CREATE INDEX IF NOT EXISTS idx_products_visible ON products(visible);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no TEXT NOT NULL UNIQUE,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  whatsapp TEXT DEFAULT '',
  governorate TEXT DEFAULT '',
  area TEXT DEFAULT '',
  address TEXT NOT NULL,
  lat REAL,
  lng REAL,
  notes TEXT DEFAULT '',
  subtotal REAL NOT NULL DEFAULT 0,
  delivery_fee REAL NOT NULL DEFAULT 0,
  total REAL NOT NULL DEFAULT 0,
  payment_method TEXT NOT NULL DEFAULT 'cod',
  status TEXT NOT NULL DEFAULT 'new',     -- new|confirmed|preparing|out|delivered|cancelled
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  product_id INTEGER,
  name TEXT NOT NULL,
  unit TEXT NOT NULL,
  unit_price REAL NOT NULL,
  qty REAL NOT NULL,
  line_total REAL NOT NULL,
  base_qty REAL NOT NULL DEFAULT 0,       -- الكمية المخصومة من المخزون بالوحدة الأساسية
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_items_order ON order_items(order_id);

CREATE TABLE IF NOT EXISTS banners (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slot TEXT NOT NULL DEFAULT 'promo',     -- hero | promo
  title TEXT DEFAULT '',
  subtitle TEXT DEFAULT '',
  button_text TEXT DEFAULT '',
  link TEXT DEFAULT '',
  image_id INTEGER,
  sort_order INTEGER NOT NULL DEFAULT 0,
  visible INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS delivery_zones (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  governorate TEXT NOT NULL DEFAULT '',
  area TEXT NOT NULL,
  fee REAL NOT NULL DEFAULT 0,
  visible INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);

-- إعدادات المتجر الافتراضية (قابلة للتعديل من لوحة الإدارة)
INSERT OR IGNORE INTO settings (key, value) VALUES
  ('store_name', 'أسواق الليثي والفولي'),
  ('store_name_en', 'AL LAITHY & EL FOLY MARKETS'),
  ('phone', ''),
  ('whatsapp', ''),
  ('address', ''),
  ('delivery_fee', '20'),
  ('min_order', '0'),
  ('currency', 'ج.م'),
  ('announcements', 'التوصيل لجميع المناطق|عروض يومية|منتجات طازجة يوميًا'),
  ('hero_title', 'خضار وفاكهة طازجة تصلك لباب البيت'),
  ('hero_subtitle', 'اختيار يومي من أجود المحاصيل بأسعار تناسبك'),
  ('hero_button', 'تسوق الآن'),
  ('about_title', 'عن أسواق الليثي والفولي'),
  ('about_text', 'نختار لك الخضار والفاكهة الطازجة كل يوم بعناية، ونوصلها إلى بابك بجودة وأمانة وسعر عادل.'),
  ('section_offers_title', 'العروض اليومية'),
  ('section_veg_title', 'الخضار الطازجة'),
  ('section_fruit_title', 'الفاكهة الطازجة'),
  ('section_best_title', 'الأكثر مبيعًا'),
  ('section_new_title', 'وصل حديثًا'),
  ('facebook', ''),
  ('instagram', '');

INSERT INTO categories (name, emoji, sort_order) SELECT 'الخضروات', '🥕', 1 WHERE NOT EXISTS (SELECT 1 FROM categories);
INSERT INTO categories (name, emoji, sort_order) SELECT 'الفاكهة', '🍎', 2 WHERE (SELECT COUNT(*) FROM categories) = 1;
INSERT INTO categories (name, emoji, sort_order) SELECT 'الخضروات الورقية', '🥬', 3 WHERE (SELECT COUNT(*) FROM categories) = 2;
INSERT INTO categories (name, emoji, sort_order) SELECT 'الفاكهة الموسمية', '🍊', 4 WHERE (SELECT COUNT(*) FROM categories) = 3;
INSERT INTO categories (name, emoji, sort_order) SELECT 'منتجات العروض', '🏷️', 5 WHERE (SELECT COUNT(*) FROM categories) = 4;
INSERT INTO categories (name, emoji, sort_order) SELECT 'المنتجات الأكثر طلبًا', '🔥', 6 WHERE (SELECT COUNT(*) FROM categories) = 5;
INSERT INTO categories (name, emoji, sort_order) SELECT 'منتجات متنوعة', '🧺', 7 WHERE (SELECT COUNT(*) FROM categories) = 6;
