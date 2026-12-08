import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, FlatList, TextInput, Modal, ScrollView, Switch, Alert, ActivityIndicator,
} from 'react-native';
import { AppButton } from '@/components/AppButton';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme-context';
import { reportNativeScroll } from '@/lib/tab-bar-scroll';
import { Tag, Plus, Check, X, Calendar, Image as ImageIcon } from 'lucide-react-native';

interface OfferRule {
  id: string;
  type: string;
  value: number;
  max_total_uses: number;
  max_uses_per_user: number;
  compensation_mode: string;
  compensation_fixed_amount: number;
  exempt_wallet_balance_requirement: boolean;
}

interface Offer {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  service_categories: string[];
  customer_description: string;
  technician_description: string;
  image_url?: string;
  is_active: boolean;
  rule_id: string;
  rule?: OfferRule;
}

export default function AdminOffers() {
  const { colors } = useTheme();
  const [offers, setOffers] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);

  // حقول نموذج إنشاء عرض جديد
  const [title, setTitle] = useState('');
  const [startsAt, setStartsAt] = useState(new Date().toISOString().split('T')[0]);
  const [endsAt, setEndsAt] = useState(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]);
  const [selectedCategories, setSelectedCategories] = useState<string[]>(['all']);
  const [customerDesc, setCustomerDesc] = useState('');
  const [techDesc, setTechDesc] = useState('');
  const [imageUrl, setImageUrl] = useState('');

  // حقول القاعدة
  const [ruleType, setRuleType] = useState('free_inspection');
  const [ruleValue, setRuleValue] = useState('0');
  const [maxTotalUses, setMaxTotalUses] = useState('1000');
  const [maxPerUser, setMaxPerUser] = useState('1');
  const [compensationMode, setCompensationMode] = useState('commission_based');
  const [fixedCompAmount, setFixedCompAmount] = useState('30');
  const [exemptWallet, setExemptWallet] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const fetchOffers = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('offers')
      .select('*, rule:offer_rules(*)')
      .order('created_at', { ascending: false });

    if (!error && data) {
      setOffers(data as Offer[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchOffers();
  }, [fetchOffers]);

  const handleCreateOffer = async () => {
    if (!title.trim() || !customerDesc.trim()) {
      Alert.alert('خطأ', 'يرجى إدخال عنوان العرض ووصف الزبون على الأقل');
      return;
    }

    setSubmitting(true);
    try {
      const { data: ruleData, error: ruleErr } = await supabase
        .from('offer_rules')
        .insert({
          type: ruleType,
          value: parseFloat(ruleValue) || 0,
          max_total_uses: parseInt(maxTotalUses) || 1000,
          max_uses_per_user: parseInt(maxPerUser) || 1,
          compensation_mode: compensationMode,
          compensation_fixed_amount: parseFloat(fixedCompAmount) || 0,
          exempt_wallet_balance_requirement: exemptWallet,
        })
        .select('id')
        .single();

      if (ruleErr) throw ruleErr;

      const { error: offerErr } = await supabase.from('offers').insert({
        title: title.trim(),
        starts_at: new Date(startsAt).toISOString(),
        ends_at: new Date(endsAt).toISOString(),
        service_categories: selectedCategories,
        customer_description: customerDesc.trim(),
        technician_description: techDesc.trim() || customerDesc.trim(),
        image_url: imageUrl.trim() || null,
        is_active: true,
        rule_id: ruleData.id,
      });

      if (offerErr) throw offerErr;

      Alert.alert('تم بنجاح', 'تم إنشاء العرض وتفعيل الصورة والقاعدة البرمجية بنجاح');
      setShowModal(false);
      resetForm();
      fetchOffers();
    } catch (err: any) {
      Alert.alert('خطأ', err.message || 'فشل إنشاء العرض');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleOfferStatus = async (id: string, currentStatus: boolean) => {
    const { error } = await supabase.from('offers').update({ is_active: !currentStatus }).eq('id', id);
    if (!error) {
      fetchOffers();
    }
  };

  const resetForm = () => {
    setTitle('');
    setCustomerDesc('');
    setTechDesc('');
    setImageUrl('');
    setRuleValue('0');
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#D4AF37" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>إدارة العروض والخصومات</Text>
        <AppButton style={styles.addBtn} onPress={() => setShowModal(true)}>
          <Plus size={18} color="#0D0D0D" />
          <Text style={styles.addBtnText}>إنشاء عرض جديد</Text>
        </AppButton>
      </View>

      <FlatList
        data={offers}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <View style={styles.cardTop}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>{item.title}</Text>
                <Text style={styles.cardDesc} numberOfLines={2}>{item.customer_description}</Text>
              </View>
              <Switch
                value={item.is_active}
                onValueChange={() => toggleOfferStatus(item.id, item.is_active)}
                trackColor={{ false: '#333', true: '#D4AF37' }}
              />
            </View>
            <View style={styles.cardFooter}>
              <Text style={styles.cardDate}>من: {item.starts_at.split('T')[0]} إلى: {item.ends_at.split('T')[0]}</Text>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{item.rule?.type === 'free_inspection' ? 'فحص مجاني' : 'خصم خاص'}</Text>
              </View>
            </View>
          </View>
        )}
        ListEmptyComponent={<Text style={styles.emptyText}>لا توجد عروض حالياً</Text>}
      />

      <Modal visible={showModal} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>إنشاء عرض توجيهي وصوري جديد</Text>
              <AppButton onPress={() => setShowModal(false)}>
                <X size={22} color="#fff" />
              </AppButton>
            </View>

            <ScrollView
              contentContainerStyle={{ paddingBottom: 30 }}
              scrollEventThrottle={16}
              onScroll={(e) => reportNativeScroll(e.nativeEvent.contentOffset.y)}
            >
              <Text style={styles.sectionHeader}>القسم 1: معلومات العرض والصورة</Text>

              <Text style={styles.label}>عنوان العرض</Text>
              <TextInput
                underlineColorAndroid="transparent" style={styles.input} value={title} onChangeText={setTitle} placeholder="مثال: عرض صيانة المكيفات الصيفي" placeholderTextColor="#666" />

              <Text style={styles.label}>رابط صورة البانر (Image URL)</Text>
              <TextInput
                underlineColorAndroid="transparent" style={styles.input} value={imageUrl} onChangeText={setImageUrl} placeholder="https://example.com/banner.jpg" placeholderTextColor="#666" />

              <Text style={styles.label}>وصف العرض للزبون</Text>
              <TextInput
                underlineColorAndroid="transparent" style={[styles.input, { height: 80 }]} value={customerDesc} onChangeText={setCustomerDesc} placeholder="وصف يظهر للزبون..." placeholderTextColor="#666" multiline maxLength={500} textAlignVertical="top" />

              <Text style={styles.label}>وصف العرض للفني</Text>
              <TextInput
                underlineColorAndroid="transparent" style={[styles.input, { height: 80 }]} value={techDesc} onChangeText={setTechDesc} placeholder="تعليمات خاصة للفني..." placeholderTextColor="#666" multiline maxLength={500} textAlignVertical="top" />

              <Text style={styles.sectionHeader}>القسم 2: قاعدة العرض (منطق السيرفر)</Text>
              <Text style={styles.label}>نوع العرض</Text>
              <View style={styles.row}>
                {['free_inspection', 'percent_discount', 'fixed_discount'].map((type) => (
                  <AppButton
                    key={type}
                    style={[styles.typeChip, ruleType === type && styles.typeChipActive]}
                    onPress={() => setRuleType(type)}
                  >
                    <Text style={[styles.typeChipText, ruleType === type && { color: '#0D0D0D' }]}>
                      {type === 'free_inspection' ? 'فحص مجاني' : type === 'percent_discount' ? 'نسبة خصم' : 'مبلغ ثابت'}
                    </Text>
                  </AppButton>
                ))}
              </View>

              <AppButton style={styles.submitBtn} onPress={handleCreateOffer} disabled={submitting}>
                {submitting ? <ActivityIndicator color="#0D0D0D" /> : <Text style={styles.submitBtnText}>حفظ وتفعيل العرض</Text>}
              </AppButton>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, backgroundColor: '#0D0D0D' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#0D0D0D' },
  header: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  title: { fontSize: 18, fontFamily: 'Cairo-Bold', color: '#fff', textAlign: 'right' },
  addBtn: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, backgroundColor: '#D4AF37', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
  addBtnText: { color: '#0D0D0D', fontFamily: 'Cairo-Bold', fontSize: 13 },
  card: { backgroundColor: '#1A1A1A', borderWidth: 1, borderColor: '#D4AF37', borderRadius: 14, padding: 14, marginBottom: 12 },
  cardTop: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 },
  cardTitle: { fontSize: 16, fontFamily: 'Cairo-Bold', color: '#fff', textAlign: 'right' },
  cardDesc: { fontSize: 12, fontFamily: 'Cairo-Regular', color: '#aaa', textAlign: 'right', marginTop: 2 },
  cardFooter: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: '#333', paddingTop: 8 },
  cardDate: { fontSize: 11, fontFamily: 'Cairo-Regular', color: '#888', textAlign: 'right' },
  badge: { backgroundColor: '#D4AF3720', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  badgeText: { color: '#D4AF37', fontSize: 11, fontFamily: 'Cairo-Bold' },
  emptyText: { textAlign: 'center', color: '#888', marginTop: 40, fontFamily: 'Cairo-Regular' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: '#141414', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: '90%', borderWidth: 1, borderColor: '#D4AF37' },
  modalHeader: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  modalTitle: { fontSize: 18, fontFamily: 'Cairo-Bold', color: '#fff', textAlign: 'right' },
  sectionHeader: { fontSize: 14, fontFamily: 'Cairo-Bold', color: '#D4AF37', marginTop: 12, marginBottom: 8, textAlign: 'right' },
  label: { fontSize: 12, fontFamily: 'Cairo-Medium', color: '#ccc', textAlign: 'right', marginBottom: 4, marginTop: 8 },
  input: { backgroundColor: '#1F1F1F', borderWidth: 1, borderColor: '#333', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: '#fff', fontFamily: 'Cairo-Regular', fontSize: 13, textAlign: 'right' },
  row: { flexDirection: 'row-reverse', gap: 8, marginVertical: 4 },
  typeChip: { flex: 1, paddingVertical: 8, backgroundColor: '#1F1F1F', borderWidth: 1, borderColor: '#333', borderRadius: 8, alignItems: 'center' },
  typeChipActive: { backgroundColor: '#D4AF37', borderColor: '#D4AF37' },
  typeChipText: { fontFamily: 'Cairo-Medium', fontSize: 12, color: '#fff' },
  submitBtn: { backgroundColor: '#D4AF37', borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 20 },
  submitBtnText: { color: '#0D0D0D', fontFamily: 'Cairo-Bold', fontSize: 15 },
});