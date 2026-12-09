import { useCallback, useEffect, useState } from 'react';
import { Alert, Image, Modal, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { ChevronLeft, ImagePlus, Power, Trash2, X } from 'lucide-react-native';
import { AppButton } from '@/components/AppButton';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme-context';
import { useToast } from '@/lib/toast';
import { supabase } from '@/lib/supabase';
import { bannerImagePath, deleteImageIfUnreferenced, uploadImageAsync } from '@/lib/storage';
import { SERVICE_CATEGORIES } from '@/lib/constants';

type Banner = { id: string; title: string; image_url: string; target_category: string | null; active: boolean; sort_order: number; created_at: string };

export default function AdminBannersScreen() {
  const { profile } = useAuth();
  const { colors } = useTheme();
  const { show } = useToast();
  const [banners, setBanners] = useState<Banner[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [imageProgress, setImageProgress] = useState(0);
  const [visible, setVisible] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [selectedImage, setSelectedImage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('ad_banners').select('*').order('sort_order').order('created_at', { ascending: false });
    if (error) show(error.message, 'error');
    setBanners((data as Banner[]) || []);
    setLoading(false);
  }, [show]);

  useEffect(() => { load(); }, [load]);

  const pickImage = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { show('اسمح للتطبيق بالوصول إلى المعرض', 'error'); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, allowsEditing: true, aspect: [16, 9], quality: 1, base64: false });
    if (!result.canceled && result.assets[0]) setSelectedImage(result.assets[0].uri);
  };

  const reset = () => { setTitle(''); setCategory(''); setSelectedImage(null); };

  const create = async () => {
    if (!profile || !title.trim() || !selectedImage) { show('اكتب اسم الإعلان واختر صورة من المعرض', 'error'); return; }
    setSaving(true);
    try {
      const uploaded = await uploadImageAsync({ bucket: 'ad-banners', path: bannerImagePath(profile.id), uri: selectedImage, maxBytes: 300 * 1024, maxDimension: 1600, onProgress: setImageProgress });
      const { error } = await supabase.from('ad_banners').insert({ title: title.trim(), image_url: uploaded.publicUrl, target_category: category || null, active: true, sort_order: banners.length, created_by: profile.id });
      if (error) throw error;
      show(`تمت إضافة الإعلان (${Math.round(uploaded.compressedBytes / 1024)}KB)`, 'success'); setVisible(false); reset(); await load();
    } catch (error: any) { show(error.message || 'تعذر حفظ الإعلان', 'error'); }
    finally { setSaving(false); setImageProgress(0); }
  };

  const toggle = async (banner: Banner) => {
    const { error } = await supabase.from('ad_banners').update({ active: !banner.active }).eq('id', banner.id);
    if (error) show(error.message, 'error'); else load();
  };

  const remove = (banner: Banner) => Alert.alert('حذف الإعلان', `هل تريد حذف «${banner.title}»؟`, [
    { text: 'إلغاء', style: 'cancel' },
    { text: 'حذف', style: 'destructive', onPress: async () => { const { error } = await supabase.from('ad_banners').delete().eq('id', banner.id); if (error) show(error.message, 'error'); else { try { await deleteImageIfUnreferenced('ad-banners', banner.image_url); } catch { console.warn('Old banner image retained because safe cleanup could not be confirmed.'); } show('تم حذف الإعلان', 'success'); load(); } } },
  ]);

  return <View style={[styles.container, { backgroundColor: colors.bg }]}>
    <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}>
      <AppButton onPress={() => router.back()}><ChevronLeft color={colors.text} size={24} /></AppButton>
      <Text style={[styles.headerTitle, { color: colors.text }]}>الإعلانات والبنرات</Text>
      <AppButton onPress={() => setVisible(true)} style={[styles.addIcon, { backgroundColor: colors.primary }]}><ImagePlus color="#fff" size={20} /></AppButton>
    </View>
    <ScrollView contentContainerStyle={styles.body}>
      <AppButton onPress={() => setVisible(true)} style={[styles.create, { backgroundColor: colors.primary }]}><ImagePlus color="#fff" size={19} /><Text style={styles.createText}>إضافة إعلان جديد</Text></AppButton>
      {loading ? <Text style={[styles.empty, { color: colors.subtext }]}>جاري التحميل...</Text> : banners.length === 0 ? <Text style={[styles.empty, { color: colors.subtext }]}>لا توجد إعلانات بعد</Text> : banners.map((banner) => <View key={banner.id} style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border, opacity: banner.active ? 1 : 0.55 }]}>
        <Image source={{ uri: banner.image_url }} style={styles.cardImage} resizeMode="cover" />
        <Text style={[styles.title, { color: colors.text }]}>{banner.title}</Text>
        <Text style={[styles.category, { color: colors.subtext }]}>{banner.target_category ? `يفتح قسم: ${banner.target_category}` : 'يظهر لجميع الأقسام'}</Text>
        <View style={styles.actions}>
          <AppButton onPress={() => toggle(banner)} style={[styles.action, { borderColor: colors.border }]}><Power color={banner.active ? colors.success : colors.subtext} size={16} /><Text style={[styles.actionText, { color: colors.text }]}>{banner.active ? 'مفعل' : 'متوقف'}</Text></AppButton>
          <AppButton onPress={() => remove(banner)} style={[styles.action, { borderColor: colors.error + '66' }]}><Trash2 color={colors.error} size={16} /><Text style={[styles.actionText, { color: colors.error }]}>حذف</Text></AppButton>
        </View>
      </View>)}
    </ScrollView>
    <Modal visible={visible} transparent animationType="slide" onRequestClose={() => setVisible(false)}>
      <View style={styles.overlay}><View style={[styles.modal, { backgroundColor: colors.cardBg }]}>
        <View style={styles.modalHead}><Text style={[styles.modalTitle, { color: colors.text }]}>إضافة إعلان</Text><AppButton onPress={() => setVisible(false)}><X color={colors.text} size={22} /></AppButton></View>
        <TextInput value={title} onChangeText={setTitle} placeholder="اسم الإعلان" placeholderTextColor={colors.subtext} style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.bg }]} />
        <AppButton onPress={pickImage} style={[styles.pick, { borderColor: colors.border, backgroundColor: colors.bg }]}>{selectedImage ? <Image source={{ uri: selectedImage }} style={styles.preview} resizeMode="cover" /> : <><ImagePlus color={colors.primary} size={24} /><Text style={[styles.pickText, { color: colors.text }]}>اختيار صورة من المعرض</Text></>}</AppButton>
        <Text style={[styles.label, { color: colors.subtext }]}>التخصص الذي يفتح عند الضغط</Text>
        <View style={styles.categories}><AppButton onPress={() => setCategory('')} style={[styles.chip, { borderColor: colors.border }, !category && { backgroundColor: colors.primary }]}><Text style={{ color: !category ? '#fff' : colors.text, fontFamily: 'Cairo-Medium' }}>كل التخصصات</Text></AppButton>{SERVICE_CATEGORIES.map((item) => <AppButton key={item.id} onPress={() => setCategory(item.id)} style={[styles.chip, { borderColor: colors.border }, category === item.id && { backgroundColor: colors.primary }]}><Text style={{ color: category === item.id ? '#fff' : colors.text, fontFamily: 'Cairo-Medium' }}>{item.name}</Text></AppButton>)}</View>
        <AppButton disabled={saving} onPress={create} style={[styles.save, { backgroundColor: colors.primary }]}><Text style={styles.saveText}>{saving ? `جاري رفع الصورة ${Math.round(imageProgress * 100)}%` : 'حفظ الإعلان'}</Text></AppButton>
      </View></View>
    </Modal>
  </View>;
}

const styles = StyleSheet.create({
  container: { flex: 1 }, header: { paddingTop: 50, paddingBottom: 14, paddingHorizontal: 16, borderBottomWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, headerTitle: { fontFamily: 'Cairo-Bold', fontSize: 19 }, addIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' }, body: { padding: 16, paddingBottom: 40 }, create: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', padding: 14, borderRadius: 12, marginBottom: 16 }, createText: { color: '#fff', fontFamily: 'Cairo-Bold' }, empty: { textAlign: 'center', marginTop: 36, fontFamily: 'Cairo-Regular' }, card: { borderWidth: 1, borderRadius: 16, padding: 12, marginBottom: 14 }, cardImage: { width: '100%', height: 150, borderRadius: 12, marginBottom: 10 }, title: { fontFamily: 'Cairo-Bold', fontSize: 16, textAlign: 'right' }, category: { fontFamily: 'Cairo-Regular', fontSize: 12, textAlign: 'right', marginTop: 3 }, actions: { flexDirection: 'row', gap: 8, marginTop: 12 }, action: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderRadius: 9, paddingHorizontal: 11, paddingVertical: 7 }, actionText: { fontFamily: 'Cairo-Medium', fontSize: 12 }, overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' }, modal: { borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, gap: 12, maxHeight: '88%' }, modalHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, modalTitle: { fontFamily: 'Cairo-Bold', fontSize: 19 }, input: { borderWidth: 1, borderRadius: 10, padding: 12, textAlign: 'right', fontFamily: 'Cairo-Regular' }, pick: { height: 150, borderWidth: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 7, overflow: 'hidden' }, preview: { width: '100%', height: '100%' }, pickText: { fontFamily: 'Cairo-Medium' }, label: { fontFamily: 'Cairo-Regular', textAlign: 'right' }, categories: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 }, chip: { borderWidth: 1, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8 }, save: { alignItems: 'center', padding: 14, borderRadius: 10, marginTop: 4 }, saveText: { color: '#fff', fontFamily: 'Cairo-Bold' },
});
