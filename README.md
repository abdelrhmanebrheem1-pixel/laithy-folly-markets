# أسواق الليثي والفولي | AL LAITHY & EL FOLY MARKETS

متجر إلكتروني عربي للخضار والفاكهة، بواجهة RTL مناسبة للموبايل، وسلة مشتريات، وإتمام طلب بالدفع عند الاستلام، وتحديد موقع العميل على الخريطة، ولوحة إدارة محمية.

**التقنيات:** Cloudflare Workers + Cloudflare D1 + HTML/CSS/JavaScript. لا يحتاج المشروع إلى Supabase أو Firebase أو Cloudflare R2.

## بنية المشروع

- `src/worker.js`: واجهة API والمصادقة ومعالجة الطلبات.
- `public/`: واجهة المتجر وملفات CSS/JS ولوحة الإدارة.
- `schema.sql`: جداول D1 والبيانات الأولية.
- `wrangler.toml`: إعداد Worker وربط D1 والملفات الثابتة.

## النشر على Cloudflare

1. أنشئ قاعدة D1 باسم `laithy-folly-db` من **Workers & Pages → D1 SQL Database**.
2. انسخ Database ID من صفحة القاعدة، ثم افتح `wrangler.toml` في GitHub واستبدل `REPLACE_WITH_YOUR_DATABASE_ID` بالـ ID الحقيقي واحفظ.
3. من D1 → **Console** نفّذ محتوى ملف `schema.sql` كاملًا مرة واحدة.
4. افتح **Workers & Pages → Create → Import a repository**، واختر مستودع `laithy-folly-markets`.
5. إعدادات البناء:
   - Root directory: `/` (جذر المستودع)
   - Build command: اتركه فارغًا
   - Deploy command: `npx wrangler deploy`
   - إذا طلب تثبيت الاعتماديات: `npm install`
6. بعد إنشاء Worker، افتح **Settings → Variables and Secrets** وأضف Secret باسم `ADMIN_PASSWORD`، واختر كلمة مرور قوية لا تقل عن 8 أحرف. لا تضع كلمة المرور في GitHub.
7. أعد النشر إذا لم يتم تلقائيًا بعد إضافة السر.

## الروابط بعد النشر

- المتجر: `https://اسم-worker.workers.dev/`
- لوحة الإدارة: `https://اسم-worker.workers.dev/admin.html`

استبدل «اسم-worker» بالاسم الذي يظهر في Cloudflare.

## بعد فتح لوحة الإدارة

أدخل بيانات الدخول، ثم من الإعدادات أضف رقم الهاتف وواتساب والعنوان ورسوم التوصيل ومناطق الخدمة. أضف المنتجات والأقسام وصورها من لوحة الإدارة.

## التشغيل المحلي (اختياري)

يتطلب Node.js حديثًا:

```bash
npm install
cp .dev.vars.example .dev.vars
# عدّل ADMIN_PASSWORD داخل .dev.vars
npx wrangler login
npx wrangler d1 execute laithy-folly-db --local --file=./schema.sql
npm run dev
```

لفحص صياغة JavaScript: `npm run check`.

## ملاحظات مهمة

- الصور تُضغط في المتصفح وتُخزّن في D1؛ لا يلزم R2.
- السيرفر يعيد حساب الأسعار ورسوم التوصيل ويتحقق من المخزون قبل قبول الطلب.
- جلسة الإدارة محمية بملف Cookie من نوع HttpOnly وSecure وSameSite=Strict.
- الخريطة تستخدم Leaflet وOpenStreetMap وتتطلب اتصالًا بالإنترنت.
- وسيلة الدفع الحالية: الدفع عند الاستلام.
- اختبر تسجيل الدخول والمنتجات ورفع الصور والطلب والإلغاء من هاتف فعلي قبل استقبال طلبات حقيقية.
- لا يحتوي المستودع على Database ID الخاص بحسابك أو كلمة مرور الإدارة؛ يجب ضبطهما في Cloudflare.
