# أسواق الليثي والفولي | AL LAITHY & EL FOLY MARKETS

متجر إلكتروني عربي للخضار والفاكهة، بواجهة RTL مناسبة للموبايل، وسلة مشتريات، وإتمام طلب بالدفع عند الاستلام، وتحديد موقع العميل على الخريطة، ولوحة إدارة محمية.

**التقنيات:** Cloudflare Workers + Cloudflare D1 + HTML/CSS/JavaScript. لا يحتاج المشروع إلى Supabase أو Firebase أو Cloudflare R2.

## محتويات المشروع

```text
src/worker.js          واجهة API والمصادقة ومعالجة الطلبات
public/index.html      واجهة المتجر
public/app.js          وظائف المتجر والسلة وإتمام الطلب
public/styles.css      التصميم
public/admin.html      لوحة الإدارة على /admin.html
public/admin.js        وظائف لوحة الإدارة
schema.sql             جداول D1 والإعدادات والأقسام الأولية
wrangler.toml          إعداد Cloudflare Worker وربط D1 والملفات الثابتة
.dev.vars.example     مثال لإعداد كلمة المرور محليًا
```

## رفع المشروع إلى GitHub

1. أنشئ مستودعًا جديدًا باسم `laithy-folly-markets`.
2. ارفع **محتويات هذا المجلد بالكامل** إلى جذر المستودع، بحيث يظهر `wrangler.toml` و`package.json` و`schema.sql` في الصفحة الرئيسية للمستودع، ولا تضعها داخل مجلد إضافي.
3. لا ترفع ملف `.dev.vars` الحقيقي أو أي كلمة مرور أو أسرار إلى GitHub. ملف `.dev.vars.example` آمن كنموذج فقط.

## إعداد Cloudflare والنشر

### 1) إنشاء قاعدة D1

من Cloudflare Dashboard افتح **Storage & databases → D1 SQL Database** وأنشئ قاعدة باسم:

`laithy-folly-db`

انسخ **Database ID** الذي يظهر بعد الإنشاء.

### 2) ربط قاعدة البيانات بالمشروع

افتح `wrangler.toml` في GitHub، واستبدل القيمة:

`REPLACE_WITH_YOUR_DATABASE_ID`

بـ Database ID الحقيقي، ثم احفظ التعديل.

### 3) إنشاء الجداول والبيانات الأولية

من صفحة قاعدة D1 افتح تبويب **Console**، والصق محتويات `schema.sql` كاملة ثم نفّذها مرة واحدة.

### 4) نشر Worker وربط GitHub

من Cloudflare Dashboard افتح **Workers & Pages → Create → Import a repository**، واختر مستودع GitHub.

- اسم المشروع/Worker: `laithy-folly-markets`
- Build command: اتركه فارغًا؛ لا توجد عملية بناء للواجهة.
- Deploy command: `npx wrangler deploy`
- تأكد أن إعدادات النشر تستخدم جذر المستودع.

إذا طلب Cloudflare تثبيت الاعتماديات، استخدم `npm install`.

### 5) إضافة كلمة مرور الإدارة

من إعدادات Worker افتح **Settings → Variables and Secrets**، وأضف متغيرًا سريًا (Secret) باسم:

`ADMIN_PASSWORD`

اختر كلمة مرور قوية لا تقل عن 8 أحرف، ولا تضعها في ملفات GitHub. أعد النشر بعد إضافتها إذا طلب Cloudflare ذلك.

### 6) فتح الموقع

- المتجر: `https://YOUR-WORKER-NAME.workers.dev/`
- لوحة الإدارة: `https://YOUR-WORKER-NAME.workers.dev/admin.html`

استبدل `YOUR-WORKER-NAME` باسم Worker الفعلي الذي يظهر في Cloudflare.

بعد تسجيل الدخول، افتح **الإعدادات** وأضف رقم الهاتف وواتساب والعنوان ومناطق التوصيل، ثم أضف المنتجات وارفع صورها من لوحة الإدارة.

## التشغيل المحلي (اختياري)

يتطلب Node.js حديثًا.

```bash
npm install
cp .dev.vars.example .dev.vars
# عدّل ADMIN_PASSWORD داخل .dev.vars
npx wrangler login
npx wrangler d1 execute laithy-folly-db --local --file=./schema.sql
npm run dev
```

لفحص صياغة ملفات JavaScript:

```bash
npm run check
```

## وظائف المشروع

- المنتجات والأقسام والعروض والبانرات وإعدادات المتجر محفوظة في D1.
- الصور تُضغط في المتصفح وتُخزّن في D1؛ لا يلزم R2.
- وحدات بيع متعددة لكل منتج، مثل كيلو ونصف كيلو، مع خصم المخزون بمعامل الوحدة الأساسية.
- السيرفر يعيد حساب الأسعار ورسوم التوصيل ولا يعتمد على إجمالي يرسله المتصفح.
- جلسة الإدارة تستخدم Cookie من نوع HttpOnly وSecure وSameSite=Strict.
- مسارات الإدارة محمية بالتحقق من الجلسة على السيرفر.
- الخريطة تستخدم Leaflet وOpenStreetMap، وتتطلب اتصالًا بالإنترنت.
- وسيلة الدفع الحالية: الدفع عند الاستلام.

## ملاحظات قبل استقبال طلبات حقيقية

- اختبر تسجيل الدخول، وإضافة منتج، ورفع صورة، وإنشاء طلب، وإلغاء طلب من هاتف فعلي بعد النشر.
- تأكد من إدخال رقم الهاتف وواتساب والعنوان ورسوم التوصيل ومناطق الخدمة.
- الصور محفوظة داخل D1؛ راقب حجم قاعدة البيانات إذا كان عدد الصور كبيرًا.
- هذا الأرشيف لا يحتوي على Database ID الخاص بحسابك ولا كلمة مرور الإدارة؛ يجب ضبطهما في Cloudflare قبل النشر.
