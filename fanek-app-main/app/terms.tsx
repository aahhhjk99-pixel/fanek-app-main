import { ScrollView, View, Text, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { useTheme } from '@/lib/theme-context';
import { BRAND_NAME, TERMS_TEXT } from '@/lib/constants';

export default function TermsScreen() {
  const { colors } = useTheme();
  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}>
        <AppButton onPress={() => router.back()} style={{ padding: 4 }}>
          <ChevronLeft color={colors.text} size={24} />
        </AppButton>
        <Text style={[styles.title, { color: colors.text }]}>الشروط والأحكام</Text>
        <View style={{ width: 28 }} />
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={[styles.p, { color: colors.subtext }]}>
          {TERMS_TEXT || `باستخدام تطبيق ${BRAND_NAME} فإنك توافق على شروط الخدمة، بما في ذلك طلبات الصيانة، العمولة من محفظة الفني بعد تأكيد الزبون، وضمان الخدمة حسب سياسات المنصة. الدفع بين الزبون والفني نقداً ما لم يُعلن غير ذلك.`}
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
  p: { fontFamily: 'Cairo-Regular', fontSize: 13, lineHeight: 24, textAlign: 'right' },
});
