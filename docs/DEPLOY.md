# نشر Daly Track Clinic (الديمو)

## ترقية نسخة منشورة إلى STAGE-05 (دون seed)
النشر هنا عبر GitHub المربوط بـ Cloudflare: الرفع على `main` ينشر. **لا ترفعي قبل الخطوات 1–3.** لا تشغّلي `seed.sql` ولا `db:setup --remote`.

1. في فولدر المشروع الجديد: `npm ci` ثم `npm run typecheck` و`npm run lint` و`npm test` و`npm run build` و`node scripts/check-upgrade.mjs`.
2. سجّلي نقطة الرجوع واحتفظي بالناتج:
```
npx wrangler d1 time-travel info DB
npx wrangler deployments list
```
3. طبّقي الجداول الجديدة **قبل** الرفع (قد يطبَّق `0004` و`0005` معًا). النسخة المنشورة تعمل معها:
```
npx wrangler d1 migrations list DB --remote
npx wrangler d1 migrations apply DB --remote
```
4. ارفعي على `main`، وانتظري نجاح البناء في Cloudflare. راجعي أن أمر النشر هناك لا يشغّل seed.
5. تحققي: دخول، كشف، روشتة، فاتورة بملاحظة، دفع.

### الرجوع عند خلل
- الكود: `npx wrangler rollback <رقم النسخة المسجل في الخطوة 2>`، ثم اعملي revert على GitHub حتى لا يعيد الرفع التالي نشر المشكلة.
- قاعدة البيانات: لا ترجعيها لمجرد خلل في الكود. `0004` و`0005` إضافتان. عند تلف بيانات فقط (ويضيع كل ما أُدخل بعد النقطة):
```
npx wrangler d1 time-travel restore DB --bookmark=<bookmark>
```

---

الدليل لصاحبة المشروع، ولا يحتاج خبرة برمجة. الوقت التقريبي: 30 دقيقة.
نفّذي الأوامر **واحدًا واحدًا**. لو ظهر خطأ، توقفي وانسخي الرسالة كما هي للمطوّر.

> النشر يجعل الرابط متاحًا على الإنترنت. البيانات وهمية: **لا تُدخلي أي بيانات مرضى حقيقية**.

## قبل البدء
1. ثبّتي **Node.js** (إصدار 22.22 أو أحدث) من nodejs.org.
2. اعملي حساب مجاني في dash.cloudflare.com وأكدي البريد. الخطة **Free** تكفي، ولا تضيفي بطاقة.
3. فكّي ملف المشروع (ZIP) في فولدر، وافتحي التيرمينال داخله (الفولدر الذي فيه `package.json`).
   - Windows: افتحي الفولدر، واكتبي `cmd` في شريط العنوان ثم Enter.
   - Mac: كليك يمين على الفولدر ثم «New Terminal at Folder».

## 1. تجهيز المشروع
```
npm ci
```

## 2. الدخول إلى Cloudflare
```
npx wrangler login
```
يفتح المتصفح. اضغطي **Allow**.

## 3. إنشاء قاعدة البيانات
```
npx wrangler d1 create daly-clinic-demo --location weur
```
- لو سألك إن كان يضيفها إلى ملف الإعدادات، اختاري **No**.
- سيظهر `database_id` (أرقام وحروف بشرطات). انسخيه.
- افتحي `wrangler.jsonc` بأي محرر نصوص، وضعيه مكان `00000000-0000-0000-0000-000000000000` ثم احفظي.

## 4. إنشاء الجداول والبيانات الوهمية
```
npx wrangler d1 migrations apply DB --remote
npx wrangler d1 execute DB --remote --file=seed/seed.sql
```
اكتبي `y` لو طلب تأكيدًا.

## 5. النشر
```
npm run build
npx wrangler deploy
```
- أول مرة قد يطلب اختيار اسم لعنوان `workers.dev`. اختاري اسمًا بالإنجليزي.
- في النهاية يظهر رابط مثل `https://daly-track-clinic.اسمك.workers.dev`. احتفظي به.

## 6. الأسرار (كود الدخول)
الموقع لن يسمح بالدخول قبل هذه الخطوة.

أولًا ولّدي كود الدخول (12 حرفًا، سهل الكتابة على الموبايل):
```
node -e "console.log(require('crypto').randomBytes(6).toString('hex'))"
```
ثم السر الداخلي (طويل):
```
node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
```
ثم:
```
npx wrangler secret put ACCESS_CODE
```
الصقي القيمة الأولى ثم Enter. هذا **كود الدخول**، احفظيه في مكان آمن.
```
npx wrangler secret put SESSION_SECRET
```
الصقي القيمة الثانية ثم Enter. لا تحتاجين لحفظها.

> قد لا تظهر الحروف أثناء اللصق، وهذا طبيعي. لا ترسلي القيم لأحد في محادثة أو صورة.

## 7. التأكد أن كل شيء يعمل
- [ ] افتحي الرابط وادخلي بالكود، واختاري «الاستقبال». تظهر مواعيد اليوم.
- [ ] من الموبايل افتحي `الرابط/book` واحجزي باسم ورقم **وهميين**.
- [ ] الحجز يظهر عند الاستقبال في «المواعيد» خلال 30 ثانية.
- [ ] افتحي نفس الوقت من جهازين وأكدا معًا: واحد فقط ينجح.
- [ ] في لوحة Cloudflare: **Workers & Pages** ← `daly-track-clinic` ← **Metrics**. راجعي CPU time والأخطاء، وأرسلي صورة للمطوّر.

## تجديد البيانات قبل العرض
ادخلي بدور **المالك** ← **الإعدادات** ← «إعادة ضبط البيانات التجريبية»، واكتبي `RESET`.
يمسح المرضى والحجوزات والكشوفات والفواتير (ومنها ما أضفتِه) ويضع بيانات بتواريخ اليوم. **أسماء وبيانات الإعدادات تبقى.** الحد 5 مرات في اليوم.

## تغيير كود الدخول
أعيدي `npx wrangler secret put ACCESS_CODE`.

## ترقية النشر الحالي إلى المرحلة 4 (بدون seed)
**لا تشغّلي `seed/seed.sql`.** بياناتك الحالية تبقى كما هي. لا تنشئي قاعدة جديدة ولا تعدّلي `wrangler.jsonc` (فيه `database_id` الصحيح). كود الدخول لا يتغير.

1. فكّي الـ ZIP في فولدر جديد وافتحي التيرمينال داخله.
2. تأكدي أن المشروع سليم **قبل** لمس القاعدة. لو فشل أمر، توقفي:
```
npm ci
npm run typecheck
npm run lint
npm test
npm run build
npx wrangler login
```
3. خذي نقطة استرجاع واحفظي الـ bookmark الذي يظهر (متاح 7 أيام):
```
npx wrangler d1 time-travel info DB
```
4. الـ migration **أولًا** ثم النشر (سيظهر `0004_settings.sql` فقط):
```
npx wrangler d1 migrations apply DB --remote
npx wrangler deploy
```
5. تأكدي: المالك يرى الرئيسية و«الإعدادات»، والمرضى القدامى موجودون.

> لأن الترقية لا تغيّر البيانات، قد تظهر «مواعيد اليوم» والرسم فارغة لو مر وقت على آخر Reset. هذا طبيعي (انظري «تجديد البيانات»).

## رفع المشروع على GitHub وربطه
يتم **بعد** نجاح الترقية أعلاه.

1. في github.com: **New repository** ← اختاري **Private** ← بدون README.
2. في فولدر المشروع (استبدلي الرابط برابط الـ repo):
```
git init
git add .
git status
git commit -m "Daly Track Clinic stage 4"
git branch -M main
git remote add origin https://github.com/USERNAME/daly-track-clinic.git
git push -u origin main
```
في ناتج `git status` تأكدي أن `.dev.vars` و`node_modules` **غير موجودين**.

3. في لوحة Cloudflare: **Workers & Pages** ← الـ Worker الحالي `daly-track-clinic` (لا تنشئي واحدًا جديدًا) ← **Settings** ← **Builds** ← **Connect** ← اختاري الـ repo.
4. الإعدادات: Branch = `main`، Build command = `npm run build`، Deploy command = `npx wrangler deploy`، ومتغير Build اسمه `NODE_VERSION` وقيمته `22.22.0`.
5. أوقفي البناء للفروع الأخرى (non-production / Previews)، لأنها قد تستخدم نفس قاعدة البيانات.

بعدها كل `git push` على `main` ينشر تلقائيًا.

**الـ migrations تبقى يدوية.** لو التحديث فيه ملف جديد في `migrations/`: شغّلي `npx wrangler d1 migrations apply DB --remote` من جهازك **قبل** الـ push.

لو ظهر خطأ في أي خطوة، توقفي وانسخي الرسالة للمطوّر.
