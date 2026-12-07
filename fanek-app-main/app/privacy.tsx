import { ScrollView, View, Text, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { useTheme } from '@/lib/theme-context';
import { BRAND_NAME } from '@/lib/constants';

export default function PrivacyScreen() {
  const { colors } = useTheme();
  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}>
        <AppButton onPress={() => router.back()} style={{ padding: 4 }}>
          <ChevronLeft color={colors.text} size={24} />
        </AppButton>
        <Text style={[styles.title, { color: colors.text }]}>سياسة الخصوصية</Text>
        <View style={{ width: 28 }} />
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={[styles.h, { color: colors.text }]}>1. البيانات التي نجمعها</Text>
        <Text style={[styles.p, { color: colors.subtext }]}>
          يجمع تطبيق {BRAND_NAME} بيانات الحساب (الاسم، رقم الهاتف)، موقع الخدمة عند الطلب، تفاصيل الطلبات والفواتير، ورمز إشعارات الجهاز لتوصيل التنبيهات.
        </Text>
        <Text style={[styles.h, { color: colors.text }]}>2. الغرض من الاستخدام</Text>
        <Text style={[styles.p, { color: colors.subtext }]}>
          تُستخدم البيانات لربط الزبون بالفني، تنفيذ الطلبات، حماية الطرفين (ضمان فنّيك)، منع الاحتيال، وتحسين الخدمة داخل ليبيا.
        </Text>
        <Text style={[styles.h, { color: colors.text }]}>3. المشاركة</Text>
        <Text style={[styles.p, { color: colors.subtext }]}>
          يُشارك رقم الهاتف والموقع فقط مع الطرف الآخر داخل طلب نشط. لا نبيع بياناتك. قد تُعرض بيانات مجمّعة غير شخصية للإحصاء.
        </Text>
        <Text style={[styles.h, { color: colors.text }]}>4. الموقع والكاميرا</Text>
        <Text style={[styles.p, { color: colors.subtext }]}>
          الموقع يُستخدم أثناء الطلب والتتبع فقط. الكاميرا/الصور للتشخيص أو الوثائق بموافقتك.
        </Text>
        <Text style={[styles.h, { color: colors.text }]}>5. حذف الحساب</Text>
        <Text style={[styles.p, { color: colors.subtext }]}>
          يمكنك حذف حسابك من الملف الشخصي. تُخفى بياناتك الشخصية مع الإبقاء على السجلات المالية المجهّلة للامتثال والمحاسبة.
        </Text>
        <Text style={[styles.h, { color: colors.text }]}>6. التواصل</Text>
        <Text style={[styles.p, { color: colors.subtext }]}>
          للاستفسارات المتعلقة بالخصوصية تواصل مع دعم {BRAND_NAME} من داخل التطبيق.
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingTop: 50, paddingBottom: 14, paddingHorizontal: 16, borderBottomWidth: 1,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
  },
  title: { fontFamily: 'Cairo-Bold', fontSize: 18 },
  body: { padding: 20, paddingBottom: 40 },
  h: { fontFamily: 'Cairo-Bold', fontSize: 15, textAlign: 'right', marginTop: 16, marginBottom: 6 },
  p: { fontFamily: 'Cairo-Regular', fontSize: 13, lineHeight: 22, textAlign: 'right' },
});
