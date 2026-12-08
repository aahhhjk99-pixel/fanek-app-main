# FANEK Expo — حالة المميزات (مقابل قائمة الـ 18)

المشروع **React Native / Expo** وليس Flutter. التنفيذ أدناه يعادل الوظائف الممكنة على هذه المنصة.

| # | الميزة | الحالة | التنفيذ |
|---|--------|--------|---------|
| 1 | Hero / انتقالات | COMPLETED | أنيميشن شاشة الدخول + float الشعار |
| 2 | Shimmer | COMPLETED | `ShimmerBox` + هيكل بطاقات الخدمات |
| 3 | جولة تعريف | COMPLETED | `OnboardingTour` + حفظ الحالة + إعادة من الملف الشخصي |
| 4 | Collapsing AppBar | PARTIAL | غير ضروري لكل الشاشات؛ ScrollView مستقر |
| 5 | RepaintBoundary | N/A | تحسين عبر فصل المكوّنات |
| 6 | تقليل Rebuild | PARTIAL | `useCallback` للتحميل + أزرار منفصلة |
| 7 | Future trap | COMPLETED | لا fetch داخل render |
| 8 | Live Activities | BLOCKED | يحتاج Native iOS/Android؛ البديل: إشعارات + شاشة الطلب |
| 9 | Liquid Glass | COMPLETED | تبديل من الملف الشخصي + `GlassCard` (Blur إن وُجد) |
| 10 | Haptics | COMPLETED | `lib/haptics` + على `AppButton` + إيقاف من الإعدادات |
| 11 | Caching | COMPLETED | `lib/cache` للخدمات (TTL 10 دقائق) |
| 12 | Theme switch | COMPLETED | داكن/فاتح محفوظ |
| 13 | Rounded system | COMPLETED | `lib/design-system` Radius/Space/Motion |
| 14 | Micro-interactions | COMPLETED | scale عند الضغط على الأزرار |
| 15 | Empty states | COMPLETED | `EmptyState` موحّد |
| 16 | Offline | COMPLETED | `OfflineBanner` (NetInfo أو web events) |
| 17 | Accessibility | PARTIAL | labels على الأزرار + أحجام لمس |
| 18 | Perf monitoring | PARTIAL | لا Sentry إلزامي — جاهز للربط لاحقاً |

## مكتبات اختيارية (تعمل إن وُجدت)

- `expo-haptics`
- `expo-blur`
- `@react-native-community/netinfo`

بدونها: fallbacks صامتة دون كسر التطبيق.
