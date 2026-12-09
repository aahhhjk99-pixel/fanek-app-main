import { useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, Image, ActivityIndicator, Alert,
} from 'react-native';
import { router } from 'expo-router';
import { ChevronLeft, Camera, ShieldCheck, Upload } from 'lucide-react-native';
import * as ImagePicker from 'expo-image-picker';
import { AppButton } from '@/components/AppButton';
import { useTheme } from '@/lib/theme-context';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { deleteImageIfUnreferenced, uploadImageAsync, identityPath } from '@/lib/storage';
import { useToast } from '@/lib/toast';

export default function IdentityVerifyScreen() {
  const { colors } = useTheme();
  const { profile, refreshProfile } = useAuth();
  const { show } = useToast();
  const [idUri, setIdUri] = useState<string | null>(null);
  const [selfieUri, setSelfieUri] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const pick = async (kind: 'id' | 'selfie') => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('الإذن مطلوب', 'يلزم السماح بالوصول للصور');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.7,
    });
    if (result.canceled || !result.assets?.[0]) return;
    if (kind === 'id') setIdUri(result.assets[0].uri);
    else setSelfieUri(result.assets[0].uri);
  };

  const submit = async () => {
    if (!profile?.id) return;
    if (!idUri || !selfieUri) {
      show('ارفع صورة البطاقة والسيلفي معاً', 'error');
      return;
    }
    setUploading(true);
    try {
      const [{ data: previousDocs }, { data: previousProfile }] = await Promise.all([
        supabase.from('technician_identity_docs').select('id_card_url, selfie_url').eq('technician_id', profile.id).maybeSingle(),
        supabase.from('profiles').select('id_card_url, selfie_url').eq('id', profile.id).maybeSingle(),
      ]);
      const idUp = await uploadImageAsync({
        bucket: 'identity',
        path: identityPath(profile.id, 'id'),
        uri: idUri,
      });
      const selfieUp = await uploadImageAsync({
        bucket: 'identity',
        path: identityPath(profile.id, 'selfie'),
        uri: selfieUri,
      });

      // حفظ في جدول أو أعمدة البروفايل
      const { error: docsError } = await supabase.from('technician_identity_docs').upsert({
        technician_id: profile.id,
        id_card_url: idUp.publicUrl,
        selfie_url: selfieUp.publicUrl,
        status: 'pending',
        submitted_at: new Date().toISOString(),
      }, { onConflict: 'technician_id' });

      if (docsError) {
        const { error: profileError } = await supabase.from('profiles').update({
          verification_status: 'pending',
          id_card_url: idUp.publicUrl,
          selfie_url: selfieUp.publicUrl,
        } as any).eq('id', profile.id);
        if (profileError) throw docsError;
      } else {
        await supabase.from('profiles').update({ verification_status: 'pending', id_card_url: idUp.publicUrl, selfie_url: selfieUp.publicUrl }).eq('id', profile.id);
      }

      const oldUrls = new Set([previousDocs?.id_card_url, previousDocs?.selfie_url, previousProfile?.id_card_url, previousProfile?.selfie_url].filter((url): url is string => typeof url === 'string' && !!url));
      for (const oldUrl of oldUrls) {
        if (oldUrl === idUp.publicUrl || oldUrl === selfieUp.publicUrl) continue;
        try { await deleteImageIfUnreferenced('identity', oldUrl); } catch { console.warn('Old identity image retained because safe cleanup could not be confirmed.'); }
      }

      await refreshProfile?.();
      show('تم إرسال الوثائق للمراجعة', 'success');
      router.back();
    } catch (e: any) {
      show(e.message || 'فشل رفع الوثائق — تأكد من إنشاء bucket identity', 'error');
    } finally {
      setUploading(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}>
        <AppButton onPress={() => router.back()} style={{ padding: 4 }}>
          <ChevronLeft color={colors.text} size={24} />
        </AppButton>
        <Text style={[styles.title, { color: colors.text }]}>توثيق الهوية</Text>
        <View style={{ width: 28 }} />
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <View style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
          <ShieldCheck color={colors.primary} size={28} />
          <Text style={[styles.cardTitle, { color: colors.text }]}>مطلوب للموافقة على استقبال الطلبات</Text>
          <Text style={[styles.hint, { color: colors.subtext }]}>
            ارفع صورة واضحة للبطاقة الشخصية (أو جواز السفر) وصورة سيلفي حديثة. يراجعها الأدمن فقط.
          </Text>
        </View>

        <Text style={[styles.label, { color: colors.text }]}>صورة البطاقة</Text>
        <AppButton style={[styles.uploadBox, { borderColor: colors.border, backgroundColor: colors.cardBg }]} onPress={() => pick('id')}>
          {idUri ? (
            <Image source={{ uri: idUri }} style={styles.preview} />
          ) : (
            <>
              <Upload color={colors.primary} size={28} />
              <Text style={{ color: colors.subtext, fontFamily: 'Cairo-Medium', marginTop: 8 }}>اختر صورة البطاقة</Text>
            </>
          )}
        </AppButton>

        <Text style={[styles.label, { color: colors.text }]}>سيلفي</Text>
        <AppButton style={[styles.uploadBox, { borderColor: colors.border, backgroundColor: colors.cardBg }]} onPress={() => pick('selfie')}>
          {selfieUri ? (
            <Image source={{ uri: selfieUri }} style={styles.preview} />
          ) : (
            <>
              <Camera color={colors.primary} size={28} />
              <Text style={{ color: colors.subtext, fontFamily: 'Cairo-Medium', marginTop: 8 }}>اختر صورة سيلفي</Text>
            </>
          )}
        </AppButton>

        <AppButton
          style={[styles.submit, { backgroundColor: colors.primary }, uploading && { opacity: 0.7 }]}
          onPress={submit}
          disabled={uploading}
        >
          {uploading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.submitText}>إرسال للمراجعة</Text>
          )}
        </AppButton>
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
  body: { padding: 16, paddingBottom: 40 },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, marginBottom: 20, alignItems: 'center' },
  cardTitle: { fontFamily: 'Cairo-Bold', fontSize: 15, textAlign: 'center', marginTop: 10 },
  hint: { fontFamily: 'Cairo-Regular', fontSize: 12, textAlign: 'center', marginTop: 8, lineHeight: 20 },
  label: { fontFamily: 'Cairo-Bold', fontSize: 14, textAlign: 'right', marginBottom: 8 },
  uploadBox: {
    borderWidth: 1, borderRadius: 14, borderStyle: 'dashed', minHeight: 140,
    alignItems: 'center', justifyContent: 'center', marginBottom: 16, overflow: 'hidden',
  },
  preview: { width: '100%', height: 160, resizeMode: 'cover' },
  submit: { borderRadius: 14, paddingVertical: 14, alignItems: 'center', marginTop: 8 },
  submitText: { color: '#fff', fontFamily: 'Cairo-Bold', fontSize: 15 },
});
