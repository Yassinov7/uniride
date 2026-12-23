# ترتيب تطبيق ترحيلات UniRide

هذه النسخة محدثة بعد فحص بنية قاعدة Supabase وصلاحياتها بتاريخ 20 ديسمبر 2026.
تجهيز الملفات لا يعني أنها طُبّقت. لم ينفّذ الوكيل أي ترحيل على المشروع.

## قبل التنفيذ

- احتفظ بنسخة قابلة للاستعادة من البنية والبيانات خارج مجلد المشروع وGit.
- اختر فترة توقف قصيرة بعد انتهاء عمليات صاحب التطبيق. أوقف الكتابة من النسخة
  القديمة وانتظر اكتمال العمليات الجارية قبل تركيب السياسات الجديدة.
- جهّز إصدار التطبيق الجديد ونسّق إطلاقه مع الترحيل في فترة التوقف نفسها؛
  النسخة القديمة ستفقد الكتابة المباشرة على الرحلات والمحافظ بعد الترحيل.
- التنفيذ من مشروعك الصحيح في Supabase → SQL Editor باستخدام دور `postgres`.
  نفّذ كل ملف كاملًا على حدة، دون تحديد جزء منه داخل المحرر.

## 1. الترحيل الأساسي — مرة واحدة

الملف: [20261219_safe_admin_actions.sql](20261219_safe_admin_actions.sql).

يضيف سجل مفاتيح العمليات ودالة الإدارة وسياسات الحماية. يسحب `TRUNCATE`
من أدوار العملاء على الجداول الأحد عشر، ويحافظ على تحديث `fcm_token`
مع حماية `id` و`role` و`created_at` من التعديل. يحافظ على الحساب المالي
المخوّل سابقًا، ولا يوسّع صلاحيات الخصم والإيداع لكل الإداريين.

لا يعدّل أعمدة الجداول الحالية ولا بيانات الرحلات والأرصدة والسجل المالي أثناء
التركيب. أوامر تعديل بيانات العمل داخل الدالة تُنفَّذ فقط عند استدعائها لاحقًا.
إنشاء الدالة بحد ذاته لا يخصم أو يسترجع مبالغ. يُرسل إشعار تحديث PostgREST
بعد نجاح الالتزام بالمعاملة لاكتشاف الدالة الجديدة.

إذا ظهرت رسالة نجاح، لا تعِد تشغيل المثبّت. إذا ظهر خطأ، لا تنتقل إلى الملف
التالي. تغييرات هذا الملف داخل معاملة واحدة، والخطأ يمنع الالتزام بها. إذا
أظهر المحرر أن المعاملة أُجهضت، نفّذ `ROLLBACK;` فقط لإنهاء المعاملة الفاشلة
قبل أي محاولة جديدة. عند عدم وضوح النتيجة، استخدم ملف التحقق أدناه أولًا؛
لا تحذف سجل مفاتيح العمليات ولا تمنح صلاحيات عامة لمعالجة خطأ بصورة عمياء.

## 2. التحقق بعد الترحيل — قراءة فقط

الملف: [20261220_verify_admin_upgrade_readonly.sql](20261220_verify_admin_upgrade_readonly.sql).

يجب أن تعود **10 نتائج، جميعها `passed = true`**. لا يستدعي الدالة ولا يغيّر
رحلات أو أرصدة. يتحقق من وجود الدالة والسجل وصلاحياتهما والسياسات وحقول
الملف الشخصي ومنع `TRUNCATE`. هذا فحص تركيب وصلاحيات؛ ليس اختبارًا للحسابات
المالية أو التراجع عند الفشل أو تحققًا من كل شروط السياسات أثناء الاستخدام.

بعدها فعّل الإصدار الجديد وأعد تحميله في المتصفحات لإيقاف الاعتماد على النسخ
المفتوحة القديمة. اختبارات الإضافة والخصم والاسترجاع تكون أولًا ببيانات تجريبية
على بيئة منفصلة، لا على أرصدة الطلاب الفعلية.

## 3. فهارس تحسين الأداء — اختيارية

الملف: [20261219_read_indexes.sql](20261219_read_indexes.sql).

يمكن تطبيقه بعد نجاح الترحيل الأساسي أو تأجيله. لا يحتاجه تشغيل دالة الإدارة.
يضيف فهارس دون تعديل الصفوف. نفّذه في وقت هادئ؛ إنشاء الفهارس قد يحجب الكتابة
مؤقتًا، ويوجد حد انتظار للأقفال 5 ثوانٍ وحد تنفيذ دقيقتين. عند تجاوز الحد
تُلغى معاملة الفهارس؛ يظل الترحيل الأساسي الذي نجح سابقًا قائمًا.

## حدود التحقق الحالي

بنية الجداول وقيودها والـTriggers والسياسات والمالكون راجعتُها فعليًا من لوحة
Supabase بالقراءة فقط. اختبارات PostgreSQL المعزولة موجودة في `tests/` لكنها
لم تُنفَّذ؛ لذلك لا ندّعي اختبار الحسابات المالية أو المعاملات فعليًا في PostgreSQL.
**لا تشغّل ملفات `tests/*.sql` على مشروع الإنتاج**؛ تحتوي تجهيزات وعمليات تجريبية.
لا يُطبَّق شيء بمجرد عمل commit، وهذه الملفات يدوية وليست ضمن ترحيلات CLI التلقائية.


## Return v2 (new, after installed v1)

See [RETURN_V2_README.md](RETURN_V2_README.md). Do not rerun previous migrations.


## Return planning v3 (new, after installed v2)

See [RETURN_PLANNING_V3_README.md](RETURN_PLANNING_V3_README.md). Run only the new v3 file; do not rerun v1/v2.

## Notifications v4 (new, after installed planning v3)

See [NOTIFICATIONS_V4_README.md](NOTIFICATIONS_V4_README.md). Run only the new `20261220_notifications_v4.sql`; do not rerun installed migrations. Push additionally requires VAPID secrets, the `push-dispatch` Edge Function and a recurring Cron invocation. None are deployed or applied automatically.

## Driver account linking v18 (after installed driver pay v17)

Run only [20261223_driver_account_link_v18.sql](20261223_driver_account_link_v18.sql).
It adds admin-only account discovery and bus-link RPCs for manually created Auth
accounts whose `profiles.role` is already `driver`. It does not recreate or alter
the v17 wallet tables, wages, or transaction functions.

## Driver reliability v19 (after installed v17 and v18)

Apply [20261223_driver_reliability_v19.sql](20261223_driver_reliability_v19.sql)
once, then deploy the updated app. Do not rerun v17/v18. This migration adds
an operation ledger and replaces the application's write entry points with one
atomic, retry-safe RPC. It revokes client execution of the old write functions.
It also adds caller-scoped driver/admin reads that do not depend on student ride
policies, rejects future trip completion, checks the reviewed wage and payout
balances, and prevents replacing a wallet's driver through account linking.
Existing links keep their trip history; new links can earn only trips dated on or
after the link date in Damascus. Completion is the driver's explicit attestation
after departure time; there is no GPS or independent arrival verification.

Focused API tests: `node --import ./tests/register.mjs --test tests/drivers.test.mjs tests/session.test.mjs`.
The isolated PostgreSQL exercise is `tests/driver-v19-postgres.mjs`. It requires
PGlite, and accepts a local PGlite module path as its first command-line argument.
It builds its own empty database; never run its fixture statements on production.

## Driver service v20

Apply [20261223_driver_service_v20.sql](20261223_driver_service_v20.sql) once
after v17–v19, then deploy the updated application and redeploy `push-dispatch`
(it imports the updated notification formatter). Do not rerun earlier migrations.
See [DRIVER_SERVICE_V20.md](DRIVER_SERVICE_V20.md) for behavior and acceptance checks.

## Announcement audiences v21

Apply [20261223_announcement_audience_v21.sql](20261223_announcement_audience_v21.sql)
once after v20, then deploy the updated app. The admin announcement composer offers
All (students, drivers and admins), Students only, and Drivers only. Each recipient's
notification has the matching role audience so their inbox and existing push worker
accept it. New requests use a separate admin-only RPC with the existing retry ledger
and one-minute announcement rate limit. An older request without an audience retains
student-only scope. No historical notices are changed. This does not require another
push worker deployment if the v20 worker is already deployed.

Verified with 25 focused unit tests and an isolated PostgreSQL recipient/retry test
in `tests/announcement-v21-postgres.mjs`. No live notices were sent.
