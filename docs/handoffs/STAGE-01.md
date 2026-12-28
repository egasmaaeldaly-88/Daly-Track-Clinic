# HANDOFF — Daly Track Clinic Management System

**Task ID:** CLINIC-STAGE-01
**Developer:** Claude
**Baseline ZIP:** daly-clinic-v0.0.zip
**Delivery version:** daly-clinic-v0.3
**Date:** 2026-12-26

## Summary
Worker واحد (Hono) + D1 + واجهة React عربي/إنجليزي: دخول بكود، جلسة 12 ساعة، أدوار، عزل المركز والعيادات، AppShell وصفحات «قريبًا».

## تحديث v0.2: التصميم المعتمد
- أضيف docs/design (المرجع واللوجو) وpublic/logo.svg.
- الألوان والأشكال واللوجو من المرجع على الدخول واختيار الدور والـ shell والرئيسية وقريبًا. يحل محل teal/كحلي.
- الخط IBM Plex Sans Arabic محلي بوزني 400 و700.
- صورة المستخدم أيقونة شخص. الاسم يظهر للطبيب فقط (لا تحمل الجلسة اسمًا للمالك أو الاستقبال).
- لم تضف ميزات أو بيانات من شاشة المرجع.
- للـ PM: ARCHITECTURE §14 وSTATE ما زالا يذكران teal/كحلي ويحتاجان تحديثًا.

## تحديث v0.3: ستايل القائمة حسب صورة theme_green
- اختيار منزلق في الشريط الجانبي يلتحم بالصفحة، وأيقونات ذهبية (lucide-react)، وأزرار العيادات داخل مسار واحد، وضبط درجات الألوان.
- لم تُنسخ شاشة الطيران أو صورها ولوجوهاتها، ولم تضف ميزات منها.

## Acceptance criteria
- [x] npm ci ثم typecheck وlint وtest وbuild: نجحت على نسخة نظيفة من الـ ZIP (Node 22.24).
- [x] الكود الصحيح يدخل، والخطأ 401.
- [x] دون جلسة 401 على كل المسارات المحمية، ودور غير مسموح 403.
- [x] الطبيب لا يصل لعيادة ليست من عياداته: 404 بنفس رد غير الموجودة (مختبر).
- [x] أسماء العيادات من D1.
- [x] تبديل اللغة يقلب الاتجاه ويبقى بعد refresh. لا خروج أفقي عند 375 و768 و1440.
- [x] الـ ZIP بلا node_modules وdist و.wrangler و.dev.vars.

## قرارات وشروط الموافقة
- اختيار الطبيب من الـ seed، ويتحقق الـ Worker منه عند التبديل وعند كل طلب محمي بصلاحية.
- أضيف doctor_specialties، وأُجّل staff.department_id وجدول departments.
- GET /api/clinics/:id/settings للمالك، وGET /api/clinics/:id.
- /api و/api/* على الـ Worker دائمًا، والمجهول 404 JSON.
- Secure دائمًا إلا http على localhost في التطوير. تبديل الدور لا يمدد الجلسة.
- center_id من الواجهة يُتجاهل (مختبر).

## انحرافات عن الخطة أو ARCHITECTURE
- `@cloudflare/vite-plugin` ‏1.72.2 بدل 2.0.3، وwrangler ‏4.171.0: إصدار 2.x لا يقرأ wrangler.jsonc ويطلب cloudflare.config.ts. القرار بالترقية لاحقًا للـ PM.
- Radix وreact-hook-form لم يضافا: لا يوجد بعد ما يحتاجهما.
- لا مجلد services بعد (انظر README).

## Files changed
### Added
package.json، package-lock.json، .npmrc، .gitignore، .dev.vars.example، index.html، ملفات tsconfig، vite.config.ts، vitest.config.ts، eslint.config.js، wrangler.jsonc، README.md، HANDOFF.md، ومجلدات shared وworker وmigrations وseed وsrc وtest.
### Modified / Deleted
لا شيء. docs كما هي.

## Tests performed
| Test | Result | Notes |
|---|---|---|
| typecheck / lint / build | Pass | |
| Vitest | Pass (19/19) | API داخل workerd مع D1 محلي، وتطابق مفاتيح الترجمة |
| db:setup مرتين | Pass | |
| 404 JSON وSPA fallback | Pass | vite dev وvite preview |
| الدخول، تبديل الدور، اللغة، صفحة قريبًا، الخروج | Pass | Playwright / Chromium على dev وpreview |
| RTL/LTR وResponsive | Pass | 375، 768، 1440 |
| Safari، Firefox، موبايل حقيقي | Not run | غير متاحة هنا، والموبايل مؤجل لما بعد النشر |
| Windows / macOS | Not run | البيئة Linux |
| Regression | Not run | لا يوجد كود سابق |

## Known issues / limitations
- **شرط قبل أول نشر:** لا يوجد rate limiting للدخول.
- أي حامل للكود يختار أي دور (ديمو حسب ARCHITECTURE §8).
- الجلسة stateless: الخروج يمسح الكوكي من المتصفح، لكن نسخة منسوخة تظل صالحة حتى انتهائها. تغيير SESSION_SECRET يلغي كل الجلسات.
- الاختبارات تعمل على miniflare أحدث قليلًا من الذي يستخدمه vite dev (إصدار 1.72.2 يعتمد على نسخة beta منه).
- seed.sql يمسح جداول المرحلة 1 فقط؛ كل مرحلة تضيف جداولها لترتيب المسح.
- قياس كتابة D1 للـ Reset مؤجل للمرحلة 2.
- database_id في wrangler.jsonc وهمي حتى النشر.
- رسالة ENOTFOUND workers.cloudflare.com ظهرت هنا بسبب تقييد الشبكة ولم تؤثر على التشغيل.

## Dependencies / setup
انظر README. كل حزم الـ lockfile منشورة قبل 2026-12-12.

## Next recommended task
CLINIC-STAGE-02 (الحجز)، مع rate limiting للدخول.
