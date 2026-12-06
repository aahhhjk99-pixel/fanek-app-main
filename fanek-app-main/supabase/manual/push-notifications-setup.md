# إعداد Push Notifications للفنيين

هذا الملف يشرح الإعداد اليدوي المطلوب بعد مراجعة Migration ووظيفة Edge Function. لم يتم تنفيذ أي SQL أو إعدادات على Supabase الحية من هذا المستودع.

## المسار

1. تطبيق `20261206010000_order_push_notifications.sql` يدويًا في SQL Editor بعد مراجعته.
2. نشر `supabase/functions/send-push-notification/index.ts` كـ Edge Function باسم `send-push-notification`.
3. ضبط Secret باسم `SUPABASE_SERVICE_ROLE_KEY` في إعدادات Edge Function. لا يوضع هذا المفتاح في Expo أو GitHub.
4. إنشاء Database Webhook من جدول `public.notifications` على حدث `INSERT`، وإرساله إلى:

   `https://<project-ref>.supabase.co/functions/v1/send-push-notification`

5. التحقق من أن payload يرسل `type`, `table`, و`record` كما تتوقع الوظيفة.
6. بناء تطبيق Android حقيقي بصلاحيات `expo-notifications` ثم تسجيل دخول فني، والسماح بالإشعارات، وتفعيل «متاح».
7. إنشاء طلب من حساب زبون ثم اختبار وصول الإشعار والتطبيق في foreground/background/بعد قفل الهاتف.

## الحدود الحالية

- بقاء `technician_status = 'available'` محفوظًا في قاعدة البيانات بعد إغلاق التطبيق أصبح مدعومًا لأن الحالة لا تعتمد على ذاكرة الشاشة. لا يتم تحويله تلقائيًا إلى `offline` عند إغلاق التطبيق.
- وصول Push عند قفل الهاتف لا يمكن إثباته من Web build أو Realtime وحده؛ يتطلب جهاز Android/iOS حقيقيًا وExpo/EAS credentials وإعدادات المنصة.
- إذا لم يسجل الفني Expo token أو رفض الإذن، ينشئ النظام إشعارًا دائمًا داخل قاعدة البيانات لكنه لا يستطيع إرسال Push خارجي.
- الوظيفة الحالية تستهدف الإشعارات ذات `recipient_id`، ومنها إشعارات الطلبات الجديدة. بث إشعارات الإدارة العامة يحتاج مسار fan-out مستقلًا ولم يُخترع هنا.
