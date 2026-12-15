import { useState, useEffect, useCallback } from 'react';
import GoogleTrackingEmbed from '@/components/GoogleTrackingEmbed';
import { normalizeCoord } from '@/lib/geo';
import { router, useLocalSearchParams } from 'expo-router';
import {
  View, Text, StyleSheet, ScrollView, Alert, Linking, TextInput, Modal, Platform,
} from 'react-native';
import { AppButton } from '@/components/AppButton';
import * as Location from 'expo-location';
import {
  ChevronLeft, MapPin, Phone, MessageCircle, CheckCircle, XCircle, Wallet as WalletIcon,
  Wrench, FileText, Navigation, Clock, AlertTriangle, ShieldCheck, Star, Send, Tag,
} from 'lucide-react-native';
import { ActivityIndicator } from 'react-native';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme-context';
import { supabase } from '@/lib/supabase';
import { getAppSettings } from '@/lib/settings';
import { useToast } from '@/lib/toast';
import { formatCurrency, formatDateTime, timeAgo, calculateDistance } from '@/lib/format';
import { ORDER_STATUS_LABELS, ORDER_STATUS_COLORS, ORDER_STATUS_FLOW, WARRANTY_TEXT } from '@/lib/constants';
import { submitReview } from '@/lib/reviews';
import type { Order, Invoice, Profile, OrderStatus } from '@/types/database';

export default function OrderDetailScreen() {
  const params = useLocalSearchParams<{ id: string | string[] }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const { profile } = useAuth();
  const { colors } = useTheme();
  const { show } = useToast();
  const [order, setOrder] = useState<Order | null>(null);
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [technician, setTechnician] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [techLocation, setTechLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [laborCost, setLaborCost] = useState('');
  const [partsCost, setPartsCost] = useState('');
  const [showInvoiceForm, setShowInvoiceForm] = useState(false);
  const [showDisputeModal, setShowDisputeModal] = useState(false);
  const [disputeReason, setDisputeReason] = useState('');
  const [submittingDispute, setSubmittingDispute] = useState(false);

  // حالات تعديل السعر
  const [showPriceModModal, setShowPriceModModal] = useState(false);
  const [newPriceInput, setNewPriceInput] = useState('');
  const [priceModReason, setPriceModReason] = useState('');
  const [submittingPriceMod, setSubmittingPriceMod] = useState(false);

  // حالات نافذة إلغاء الطلب
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [submittingCancel, setSubmittingCancel] = useState(false);
  const [showRatingModal, setShowRatingModal] = useState(false);
  const [rating, setRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingRating, setSubmittingRating] = useState(false);
  const [hasSubmittedReview, setHasSubmittedReview] = useState(false);
  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [submittingWalletPayment, setSubmittingWalletPayment] = useState(false);
  const [submittingInvoice, setSubmittingInvoice] = useState(false);
  const [respondingPriceMod, setRespondingPriceMod] = useState(false);
  const [acceptingNew, setAcceptingNew] = useState(false);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [showTrackingMap, setShowTrackingMap] = useState(false);

  const loadOrder = useCallback(async () => {
    if (!id) return;
    try {
    const { data, error } = await supabase.from('orders').select(`
      *, service:services(*), customer:profiles!orders_customer_id_fkey(*),
      technician:profiles!orders_technician_id_fkey(*)
    `).eq('id', id).maybeSingle();
    if (error) throw error;
    const orderData = data as Order | null;
    // لا نفرّغ الطلب الحالي إذا فشل الجلب — يمنع الشاشة البيضاء
    if (orderData) {
      setOrder(orderData);
      setTechnician(orderData?.technician || null);
    }

    if (orderData?.technician_id) {
      try {
        const { data: techData } = await supabase.from('profiles')
          .select('*').eq('id', orderData.technician_id).maybeSingle();
        let tech = techData as Profile | null;
        try {
          const { data: publicTechData } = await supabase.from('technician_public_profiles')
            .select('*').eq('id', orderData.technician_id).maybeSingle();
          if (publicTechData) tech = publicTechData as Profile;
        } catch {
          // اختياري
        }
        setTechnician(tech);
        setOrder((current) => current ? { ...current, technician: tech || undefined } : current);
        if (tech?.location_lat != null && tech?.location_lng != null) {
          const n = normalizeCoord(Number(tech.location_lat), Number(tech.location_lng));
          if (n) setTechLocation(n);
        }
      } catch (techErr) {
        console.warn('tech profile load', techErr);
      }
    }

    try {
      const { data: invData } = await supabase.from('invoices')
        .select('*').eq('order_id', id).maybeSingle();
      setInvoice(invData as Invoice | null);
    } catch {
      // اختياري
    }

    if (profile?.id && orderData?.status === 'completed') {
      const { data: review } = await supabase.from('reviews')
        .select('id').eq('order_id', id).eq('reviewer_id', profile.id).maybeSingle();
      const submitted = Boolean(review);
      setHasSubmittedReview(submitted);
      if (!submitted && profile.role === 'customer') setShowRatingModal(true);
    }

    } catch (e) {
      console.warn('loadOrder failed', e);
    } finally {
      setLoading(false);
    }
  }, [id, profile?.id, profile?.role]);

  useEffect(() => { loadOrder(); }, [loadOrder]);

  // إظهار خريطة Google بعد استقرار الحالة (لا أثناء الضغط على زر الحالة)
  useEffect(() => {
    const tracking = !!order?.status && ['en_route', 'arrived', 'in_progress'].includes(order.status);
    if (!tracking || statusUpdating) {
      setShowTrackingMap(false);
      return;
    }
    const t = setTimeout(() => setShowTrackingMap(true), 1200);
    return () => clearTimeout(t);
  }, [order?.status, statusUpdating]);




  // تتبع موقع الفني بدقة عالية + مزامنة حية للزبون
  useEffect(() => {
    if (!order?.technician_id) return;
    const isActive = ['accepted', 'en_route', 'arrived', 'in_progress'].includes(order.status);
    if (!isActive) return;

    const techId = order.technician_id;
    let cancelled = false;

    const pullLocation = async () => {
      try {
        const { data } = await supabase
          .from('technician_locations')
          .select('latitude, longitude, updated_at')
          .eq('technician_id', techId)
          .maybeSingle();
        if (!cancelled && data?.latitude != null && data?.longitude != null) {
          const n = normalizeCoord(Number(data.latitude), Number(data.longitude));
          if (n) setTechLocation(n);
        }
      } catch {
        // ignore
      }
    };

    // الزبون/الأدمن: استماع + polling سريع
    if (profile?.role === 'customer' || profile?.role === 'admin') {
      void pullLocation();
      const channel = supabase
        .channel(`tech-loc-live-${techId}-${id}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'technician_locations',
            filter: `technician_id=eq.${techId}`,
          },
          (payload) => {
            const next = payload.new as { latitude?: number | null; longitude?: number | null };
            if (next?.latitude != null && next?.longitude != null) {
              const n = normalizeCoord(Number(next.latitude), Number(next.longitude));
              if (n) setTechLocation(n);
            }
          },
        )
        .subscribe();
      const poll = setInterval(() => {
        void pullLocation();
      }, 3000);
      return () => {
        cancelled = true;
        clearInterval(poll);
        void supabase.removeChannel(channel);
      };
    }

    // الفني: بث مستمر بدقة عالية
    if (profile?.role === 'technician' && profile.id === techId) {
      let watchSub: Location.LocationSubscription | null = null;
      const publish = async (lat: number, lng: number) => {
        if (cancelled) return;
        const n = normalizeCoord(lat, lng);
        if (!n) return;
        setTechLocation(n);
        try {
          await supabase.from('technician_locations').upsert({
            technician_id: profile.id,
            latitude: n.lat,
            longitude: n.lng,
            updated_at: new Date().toISOString(),
          });
        } catch {
          // ignore
        }
      };

      const start = async () => {
        try {
          if (Platform.OS === 'web') {
            if (typeof navigator === 'undefined' || !navigator.geolocation) return;
            const watchId = navigator.geolocation.watchPosition(
              (pos) => {
                void publish(pos.coords.latitude, pos.coords.longitude);
              },
              () => {},
              { enableHighAccuracy: true, maximumAge: 2000, timeout: 15000 },
            );
            return () => {
              navigator.geolocation.clearWatch(watchId);
            };
          }

          const permission = await Location.requestForegroundPermissionsAsync();
          if (cancelled || permission.status !== Location.PermissionStatus.GRANTED) return;
          watchSub = await Location.watchPositionAsync(
            {
              accuracy: Location.Accuracy.BestForNavigation,
              timeInterval: 2000,
              distanceInterval: 5,
              mayShowUserSettingsDialog: true,
            },
            (pos) => {
              void publish(pos.coords.latitude, pos.coords.longitude);
            },
          );
        } catch (e) {
          console.warn('high accuracy watch', e);
        }
      };

      let stopWeb: (() => void) | undefined;
      void start().then((stop) => {
        if (typeof stop === 'function') stopWeb = stop;
      });

      return () => {
        cancelled = true;
        stopWeb?.();
        watchSub?.remove();
      };
    }
  }, [order?.technician_id, order?.status, profile?.id, profile?.role, id]);

  // الاشتراك اللحظي لحالة الطلب + polling حتى يتغيّر الوضع عند الزبون فوراً
  useEffect(() => {
    if (!id) return;

    const applyOrderPatch = (row: Record<string, any>) => {
      if (!row || row.id !== id) return;
      setOrder((current) => {
        if (!current) return current;
        const nextStatus = (row.status as OrderStatus) || current.status;
        // تنبيه بسيط عند تغيّر الحالة
        if (nextStatus && nextStatus !== current.status && profile?.role === 'customer') {
          const label = ORDER_STATUS_LABELS[nextStatus] || nextStatus;
          show(`تم تحديث حالة الطلب: ${label}`, 'success');
        }
        return {
          ...current,
          ...row,
          status: nextStatus,
          // الحفاظ على العلاقات المحمّلة
          service: current.service,
          customer: current.customer,
          technician: current.technician,
        } as Order;
      });
    };

    const channel = supabase
      .channel(`order-detail-${id}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'orders', filter: `id=eq.${id}` },
        (payload) => {
          if (payload.new) applyOrderPatch(payload.new as Record<string, any>);
          // إعادة جلب كاملة للتفاصيل المرتبطة
          void loadOrder();
        },
      )
      .subscribe();

    // polling احتياطي كل 5 ثوانٍ — ما عادش الزبون يحتاج يحدّث الصفحة
    const poll = setInterval(() => {
      void loadOrder();
    }, 5000);

    return () => {
      clearInterval(poll);
      void supabase.removeChannel(channel);
    };
  }, [id, loadOrder, profile?.role]);

  const handleAcceptNewOrder = async () => {
    if (!order || !profile || profile.role !== 'technician' || acceptingNew) return;
    setAcceptingNew(true);
    const previous = order;
    // تفاؤلي: يبقى الطلب ظاهراً بحالة accepted بدون شاشة بيضاء
    setOrder((current) =>
      current
        ? {
            ...current,
            status: 'accepted' as any,
            technician_id: profile.id,
          }
        : current,
    );
    try {
      const { data, error } = await supabase.rpc('accept_order', { p_order_id: order.id });
      if (error) throw error;
      if (data && typeof data === 'object' && (data as any).success === false) {
        throw new Error((data as any).message || 'تعذر قبول الطلب');
      }
      show('تم قبول الطلب', 'success');
      // إعادة جلب مؤجلة — تمنع وميض/شاشة بيضاء
      setTimeout(() => {
        void loadOrder();
      }, 700);
    } catch (e: any) {
      setOrder(previous);
      show(e?.message || 'تعذر قبول الطلب', 'error');
    } finally {
      setAcceptingNew(false);
    }
  };

  const updateStatus = async (status: OrderStatus) => {
    if (!order || !profile || statusUpdating) return;

    if (status === 'accepted') {
      const { data: techWallet } = await supabase
        .from('wallets')
        .select('balance')
        .eq('technician_id', profile?.id)
        .maybeSingle();

      const currentWallet = techWallet?.balance ?? 0;
      if (currentWallet <= 0) {
        show('رصيدك الحالي غير كافٍ لاستقبال طلبات جديدة. يرجى شحن المحفظة أولاً.', 'error');
        return;
      }
    }

    setStatusUpdating(true);
    const previousSnapshot = order;

    // تحديث تفاؤلي فوري — الشاشة تبقى على الطلب
    setOrder((current) => (current ? { ...current, status } : current));

    try {
      const updates: { status: OrderStatus; completed_at?: string } = { status };
      if (status === 'completed') updates.completed_at = new Date().toISOString();

      const { error } = await supabase.from('orders').update(updates).eq('id', order.id);
      if (error) {
        setOrder(previousSnapshot);
        show('فشل تحديث الحالة', 'error');
        return;
      }

      show('تم تحديث حالة الطلب', 'success');

      // تحديث الموقع في الخلفية فقط (آمن للويب)
      if (
        profile.role === 'technician' &&
        profile.id === order.technician_id &&
        ['en_route', 'arrived', 'in_progress', 'work_done'].includes(status)
      ) {
        void (async () => {
          try {
            let lat: number | null = null;
            let lng: number | null = null;
            if (Platform.OS === 'web') {
              if (typeof navigator !== 'undefined' && navigator.geolocation) {
                await new Promise<void>((resolve) => {
                  navigator.geolocation.getCurrentPosition(
                    (pos) => {
                      lat = pos.coords.latitude;
                      lng = pos.coords.longitude;
                      resolve();
                    },
                    () => resolve(),
                    { enableHighAccuracy: true, timeout: 8000 },
                  );
                });
              }
            } else {
              const permission = await Location.requestForegroundPermissionsAsync();
              if (permission.status === Location.PermissionStatus.GRANTED) {
                const pos = await Location.getCurrentPositionAsync({
                  accuracy: Location.Accuracy.BestForNavigation,
                });
                lat = pos.coords.latitude;
                lng = pos.coords.longitude;
              }
            }
            if (lat == null || lng == null) return;
            const n = normalizeCoord(lat, lng);
            if (!n) return;
            setTechLocation(n);
            await supabase.from('technician_locations').upsert({
              technician_id: profile.id,
              latitude: n.lat,
              longitude: n.lng,
              updated_at: new Date().toISOString(),
            });
          } catch (locErr) {
            console.warn('location update on status', locErr);
          }
        })();
      }

      // لا نعيد تحميل الصفحة بالكامل هنا — التحديث التفاؤلي كافٍ ويمنع الشاشة البيضاء
    } catch (e: any) {
      setOrder(previousSnapshot);
      show(e?.message || 'فشل تحديث الحالة', 'error');
    } finally {
      setStatusUpdating(false);
    }
  };

  const handleRequestPriceModification = async () => {
    if (!order || !newPriceInput.trim() || !priceModReason.trim()) {
      show('يرجى إدخال السعر الجديد والسبب بوضوح', 'error');
      return;
    }
    setSubmittingPriceMod(true);
    try {
      const { data, error } = await supabase.rpc('request_price_modification', {
        p_order_id: order.id,
        p_new_price: parseFloat(newPriceInput) || 0,
        p_reason: priceModReason.trim(),
      });
      if (error) throw error;
      if (!(data as { success?: boolean } | null)?.success) throw new Error('فشل إرسال طلب تعديل السعر');

      show('تم إرسال طلب تعديل السعر للزبون للموافقة', 'success');
      setShowPriceModModal(false);
      setNewPriceInput('');
      setPriceModReason('');
      loadOrder();
    } catch (err: any) {
      show(err.message || 'فشل تعديل السعر', 'error');
    } finally {
      setSubmittingPriceMod(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!order || !cancelReason.trim()) {
      show('الرجاء إدخال سبب الإلغاء', 'error');
      return;
    }
    setSubmittingCancel(true);
    try {
      const { data, error } = await supabase.rpc('cancel_order', {
        p_order_id: order.id,
        p_reason: cancelReason.trim(),
      });

      // بعض البيئات ترجع success:false بدل error
      if (error) throw error;
      if (data && typeof data === 'object' && (data as any).success === false) {
        throw new Error((data as any).message || 'فشل إلغاء الطلب');
      }

      // تحديث تفاؤلي فوري — يمنع شاشة بيضاء أثناء إعادة الجلب
      setOrder((current) =>
        current
          ? ({
              ...current,
              status: 'cancelled',
              cancellation_reason: cancelReason.trim(),
            } as any)
          : current,
      );
      setShowCancelModal(false);
      setCancelReason('');
      show('تم إلغاء الطلب بنجاح', 'success');

      // الخروج لشاشة الطلبات مباشرة (أكثر استقراراً من البقاء وإعادة التحميل)
      setTimeout(() => {
        try {
          router.replace('/(tabs)/orders' as any);
        } catch {
          router.push('/(tabs)/orders' as any);
        }
      }, 250);
    } catch (err: any) {
      // مسار احتياطي: تحديث الحالة مباشرة إن فشلت الدالة
      try {
        const { error: upErr } = await supabase
          .from('orders')
          .update({ status: 'cancelled' } as any)
          .eq('id', order.id)
          .in('status', ['new', 'accepted', 'en_route', 'arrived']);
        if (!upErr) {
          setOrder((current) => (current ? { ...current, status: 'cancelled' } : current));
          setShowCancelModal(false);
          setCancelReason('');
          show('تم إلغاء الطلب', 'success');
          setTimeout(() => router.replace('/(tabs)/orders' as any), 250);
          return;
        }
      } catch {
        // ignore
      }
      show(err?.message || 'فشل إلغاء الطلب', 'error');
    } finally {
      setSubmittingCancel(false);
    }
  };

  const issueInvoice = async () => {
    if (!order || !profile || submittingInvoice) return;
    const labor = parseFloat(laborCost) || 0;
    const parts = parseFloat(partsCost) || 0;
    if (labor <= 0 && parts <= 0) {
      show('أدخل التكلفة', 'error');
      return;
    }
    setSubmittingInvoice(true);
    try {
      const { data, error } = await supabase.rpc('issue_invoice', {
        p_order_id: order.id,
        p_labor_cost: labor,
        p_parts_cost: parts,
      });
      const result = data as { success?: boolean; message?: string } | null;
      if (error) throw error;
      if (!result?.success) throw new Error(result?.message || 'فشل إصدار الفاتورة');

      show('تم إصدار الفاتورة وخصم العمولة بنجاح', 'success');
      setShowInvoiceForm(false);
      setLaborCost('');
      setPartsCost('');
      await loadOrder();
    } catch (err: any) {
      show(err?.message || 'فشل إصدار الفاتورة', 'error');
    } finally {
      setSubmittingInvoice(false);
    }
  };

  const confirmPayment = async () => {
    if (!invoice) return;
    setSubmittingPayment(true);
    const { error } = await supabase.rpc('confirm_payment', { p_invoice_id: invoice.id });
    if (error) {
      show('فشل تأكيد السداد', 'error');
    } else {
      show('تم تأكيد السداد بنجاح', 'success');
      if (profile?.role === 'customer') setShowRatingModal(true);
      loadOrder();
    }
    setSubmittingPayment(false);
  };

  const payInvoiceFromWallet = async () => {
    if (!invoice) return;
    setSubmittingWalletPayment(true);
    try {
      const { data, error } = await supabase.rpc('pay_invoice_from_customer_wallet', { p_invoice_id: invoice.id });
      if (error) throw error;
      const result = data as { success?: boolean; already_paid?: boolean; error?: string; required?: number; available?: number; shortfall?: number } | null;
      if (result?.error === 'insufficient_balance') {
        show(`رصيد المحفظة غير كافٍ. المطلوب ${formatCurrency(Number(result.required || invoice.total))}، والمتاح ${formatCurrency(Number(result.available || 0))}.`, 'error');
        return;
      }
      if (!result?.success) throw new Error(result?.error === 'invoice_not_payable' ? 'هذه الفاتورة غير متاحة للدفع حالياً.' : 'تعذر إتمام الدفع من المحفظة.');
      show(result.already_paid ? 'الفاتورة مدفوعة مسبقاً من المحفظة.' : 'تم دفع الفاتورة من المحفظة بنجاح.', 'success');
      if (profile?.role === 'customer') setShowRatingModal(true);
      await loadOrder();
    } catch (err: any) {
      show(err.message || 'تعذر إتمام الدفع من المحفظة.', 'error');
    } finally {
      setSubmittingWalletPayment(false);
    }
  };

  const handleOpenDispute = async () => {
    if (!order || !disputeReason.trim()) {
      show('اكتب سبب الاعتراض بوضوح', 'error');
      return;
    }
    setSubmittingDispute(true);
    try {
      const { data, error } = await supabase.rpc('open_dispute', {
        p_order_id: order.id,
        p_reason: disputeReason.trim(),
      });
      if (error) throw error;
      if (!(data as { success?: boolean } | null)?.success) {
        throw new Error((data as { message?: string } | null)?.message || 'فشل فتح النزاع');
      }
      show('تم فتح النزاع وسيراجعه فريق الدعم', 'success');
      setShowDisputeModal(false);
      setDisputeReason('');
      loadOrder();
    } catch (err: any) {
      show(err.message || 'فشل فتح النزاع', 'error');
    } finally {
      setSubmittingDispute(false);
    }
  };


  const respondToPriceModification = async (accept: boolean) => {
    if (!order) return;
    setRespondingPriceMod(true);
    try {
      const { data, error } = await supabase.rpc('respond_price_modification', {
        p_order_id: order.id,
        p_accept: accept,
      });
      if (error) {
        // مسار احتياطي بدون RPC
        if (accept) {
          const { error: upErr } = await supabase.from('orders').update({
            price_modification_pending: false,
            proposed_price: null,
            price_mod_reason: null,
          }).eq('id', order.id);
          if (upErr) throw upErr;
          show('تم قبول تعديل السعر', 'success');
        } else {
          const { error: upErr } = await supabase.from('orders').update({
            price_modification_pending: false,
            proposed_price: null,
            price_mod_reason: null,
          }).eq('id', order.id);
          if (upErr) throw upErr;
          show('تم رفض تعديل السعر', 'success');
        }
      } else if ((data as { success?: boolean } | null)?.success === false) {
        throw new Error((data as { message?: string } | null)?.message || 'فشل الرد على التعديل');
      } else {
        show(accept ? 'تم قبول تعديل السعر' : 'تم رفض تعديل السعر', 'success');
      }
      loadOrder();
    } catch (err: any) {
      show(err.message || 'فشل الرد على طلب التعديل', 'error');
    } finally {
      setRespondingPriceMod(false);
    }
  };

  const submitRating = async () => {
    if (!order || !profile?.id || !order.technician_id) return;
    setSubmittingRating(true);
    const error = await submitReview({
      orderId: order.id,
      reviewerId: profile.id,
      reviewedId: order.technician_id,
      rating,
      comment: reviewComment,
    }).then(() => null).catch((err: unknown) => err);
    setSubmittingRating(false);
    if (error) {
      show(error instanceof Error ? error.message : 'فشل إرسال التقييم', 'error');
      return;
    }
    setHasSubmittedReview(true);
    setShowRatingModal(false);
    show('تم إرسال تقييمك بنجاح', 'success');
  };

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: colors.bg, justifyContent: 'center', alignItems: 'center' }]}>
        <Text style={{ color: colors.subtext }}>جاري التحميل...</Text>
      </View>
    );
  }

  if (!order) {
    return (
      <View style={[styles.container, { backgroundColor: colors.bg, justifyContent: 'center', alignItems: 'center', padding: 24 }]}>
        <Text style={{ color: colors.text, fontFamily: 'Cairo-Bold', fontSize: 16, textAlign: 'center' }}>
          تعذر فتح الطلب
        </Text>
        <Text style={{ color: colors.subtext, fontFamily: 'Cairo-Regular', fontSize: 13, textAlign: 'center', marginTop: 8, lineHeight: 20 }}>
          قد يكون الطلب أُلغي أو لم يعد متاحاً، أو تحتاج تحديث الصفحة.
        </Text>
        <AppButton variant="primary" onPress={() => loadOrder()} style={{ marginTop: 16, paddingHorizontal: 20 }}>
          <Text style={{ color: '#fff', fontFamily: 'Cairo-Bold' }}>إعادة المحاولة</Text>
        </AppButton>
        <AppButton variant="ghost" onPress={() => router.replace('/(tabs)' as any)} style={{ marginTop: 10 }}>
          <Text style={{ color: colors.primary, fontFamily: 'Cairo-Bold' }}>العودة للرئيسية</Text>
        </AppButton>
      </View>
    );
  }

  const isCustomer = profile?.role === 'customer';
  const isTechnician = profile?.role === 'technician';
  const isAdmin = profile?.role === 'admin';
  const statusColor = (ORDER_STATUS_COLORS as any)[order.status] || colors.primary;
  const dist = profile?.location_lat && techLocation
    ? calculateDistance(profile.location_lat, profile.location_lng!, techLocation.lat, techLocation.lng)
    : null;

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <View style={[styles.header, { backgroundColor: colors.headerBg, borderBottomColor: colors.border }]}>
        <AppButton onPress={() => router.back()} style={styles.backBtn}>
          <ChevronLeft color={colors.text} size={24} />
        </AppButton>
        <Text style={[styles.headerTitle, { color: colors.text }]}>تفاصيل الطلب</Text>
        <View style={{ width: 28 }} />
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
        <View style={[styles.statusCard, { backgroundColor: statusColor + '15', borderColor: statusColor + '40' }]}>
          <View style={[styles.statusBadge, { backgroundColor: statusColor }]}>
            <Text style={styles.statusBadgeText}>{(ORDER_STATUS_LABELS as any)[order.status] || order.status}</Text>
          </View>
          <Text style={[styles.orderTime, { color: colors.subtext }]}>تم الإنشاء {timeAgo(order.created_at)}</Text>
          
          {order.status === 'cancelled' && (order as any).cancellation_reason && (
            <View style={styles.cancellationReasonBox}>
              <Text style={styles.cancellationReasonTitle}>سبب الإلغاء:</Text>
              <Text style={styles.cancellationReasonText}>{(order as any).cancellation_reason}</Text>
            </View>
          )}
        </View>

        {/* خريطة تتبع الفني الحية بالأقمار الصناعية عندما يكون الطلب نشطاً ومقبولاً */}
        {['en_route', 'arrived', 'in_progress'].includes(order.status) && (
          showTrackingMap ? (
            <GoogleTrackingEmbed
              viewerRole={profile?.role}
              orderStatus={order.status}
              technicianName={order.technician?.full_name || technician?.full_name}
              technicianLocation={
                techLocation && Number.isFinite(techLocation.lat) && Number.isFinite(techLocation.lng)
                  ? techLocation
                  : null
              }
              customerLocation={
                order.location_lat != null && order.location_lng != null
                  ? { lat: Number(order.location_lat), lng: Number(order.location_lng) }
                  : null
              }
            />
          ) : (
            <View style={[styles.section, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>جاري تجهيز خريطة التتبع...</Text>
              <Text style={{ color: colors.subtext, fontFamily: 'Cairo-Regular', fontSize: 12, textAlign: 'right', marginTop: 6 }}>
                تُعرض خرائط Google داخل التطبيق بعد لحظات دون التأثير على أزرار الحالة.
              </Text>
              <AppButton
                variant="primary"
                style={{ marginTop: 12, backgroundColor: '#F97316' }}
                onPress={() => setShowTrackingMap(true)}
              >
                <Text style={{ color: '#fff', fontFamily: 'Cairo-Bold' }}>عرض الخريطة الآن</Text>
              </AppButton>
            </View>
          )
        )}

        <View style={[styles.section, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
          <View style={styles.sectionRow}>
            <Wrench color={colors.primary} size={20} />
            <Text style={[styles.sectionTitle, { color: colors.text }]}>{order.service?.name || 'خدمة'}</Text>
          </View>
          {order.description ? (
            <Text style={[styles.description, { color: colors.subtext }]}>{order.description}</Text>
          ) : null}
          <View style={[styles.warrantyBadge, { backgroundColor: colors.success + '15' }]}>
            <ShieldCheck color={colors.success} size={16} />
            <Text style={[styles.warrantyText, { color: colors.success }]}>ضمان الفني لمدة 3 أيام على الصيانة</Text>
          </View>
        </View>

        {/* زر تعديل السعر للفني أثناء العمل */}
        {isTechnician && ['accepted', 'en_route', 'arrived', 'in_progress'].includes(order.status) && (
          <AppButton
            style={[styles.priceModBtn, { backgroundColor: colors.primaryLight, borderColor: colors.primary }]}
            onPress={() => setShowPriceModModal(true)}
          >
            <Tag color={colors.primary} size={18} />
            <Text style={[styles.priceModBtnText, { color: colors.primary }]}>طلب تعديل السعر / عطل إضافي</Text>
          </AppButton>
        )}

        {invoice && (
          <View style={[styles.section, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
            <View style={styles.sectionRow}>
              <FileText color={colors.primary} size={20} />
              <Text style={[styles.sectionTitle, { color: colors.text }]}>الفاتورة</Text>
            </View>
            <View style={styles.invoiceRow}>
              <Text style={[styles.invoiceLabel, { color: colors.subtext }]}>أجرة العمل:</Text>
              <Text style={[styles.invoiceValue, { color: colors.text }]}>{formatCurrency(invoice.labor_cost)}</Text>
            </View>
            <View style={styles.invoiceRow}>
              <Text style={[styles.invoiceLabel, { color: colors.subtext }]}>قطع الغيار:</Text>
              <Text style={[styles.invoiceValue, { color: colors.text }]}>{formatCurrency(invoice.parts_cost)}</Text>
            </View>
            <View style={[styles.invoiceTotalRow, { borderTopColor: colors.border }]}>
              <Text style={[styles.invoiceTotalLabel, { color: colors.text }]}>الإجمالي:</Text>
              <Text style={[styles.invoiceTotalValue, { color: colors.primary }]}>{formatCurrency(invoice.total)}</Text>
            </View>
          </View>
        )}


        {/* موافقة الزبون على تعديل السعر */}
        {isCustomer && (order as any).price_modification_pending && (order as any).proposed_price != null && (
          <View style={[styles.section, { backgroundColor: colors.cardBg, borderColor: colors.accent, borderWidth: 1.5, marginBottom: 12 }]}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>طلب تعديل السعر</Text>
            <Text style={[styles.description, { color: colors.subtext }]}>
              السعر المقترح: {formatCurrency(Number((order as any).proposed_price))}
            </Text>
            {(order as any).price_mod_reason ? (
              <Text style={[styles.description, { color: colors.subtext }]}>السبب: {(order as any).price_mod_reason}</Text>
            ) : null}
            <View style={{ flexDirection: 'row-reverse', gap: 10, marginTop: 12 }}>
              <AppButton
                style={[styles.statusActionBtn, { flex: 1, backgroundColor: colors.success }, respondingPriceMod && { opacity: 0.6 }]}
                onPress={() => respondToPriceModification(true)}
                disabled={respondingPriceMod}
              >
                <Text style={styles.statusActionBtnText}>موافقة</Text>
              </AppButton>
              <AppButton
                style={[styles.statusActionBtn, { flex: 1, backgroundColor: colors.error }, respondingPriceMod && { opacity: 0.6 }]}
                onPress={() => respondToPriceModification(false)}
                disabled={respondingPriceMod}
              >
                <Text style={styles.statusActionBtnText}>رفض</Text>
              </AppButton>
            </View>
          </View>
        )}

        {/* زر Google Maps للفني — لا يغيّر المزامنة ولا مسار الحالة */}
        {isTechnician &&
          order.location_lat != null &&
          order.location_lng != null &&
          ['accepted', 'en_route', 'arrived', 'in_progress'].includes(order.status) && (
          <AppButton
            style={[styles.statusActionBtn, { backgroundColor: '#EA580C', marginBottom: 10 }]}
            onPress={() => {
              try {
                const destLat = Number(order.location_lat);
                const destLng = Number(order.location_lng);
                const origin =
                  techLocation && Number.isFinite(techLocation.lat) && Number.isFinite(techLocation.lng)
                    ? `${techLocation.lat},${techLocation.lng}`
                    : profile?.location_lat != null && profile?.location_lng != null
                      ? `${profile.location_lat},${profile.location_lng}`
                      : null;
                const url = origin
                  ? `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destLat},${destLng}&travelmode=driving`
                  : `https://www.google.com/maps/search/?api=1&query=${destLat},${destLng}`;
                void Linking.openURL(url);
              } catch (e) {
                console.warn('open google maps', e);
              }
            }}
            accessibilityLabel="فتح موقع الزبون في خرائط Google"
          >
            <Navigation color="#fff" size={18} />
            <Text style={styles.statusActionBtnText}>فتح موقع الزبون في خرائط Google</Text>
          </AppButton>
        )}

        {/* ===== أزرار تقدم الحالة للفني ===== */}
        {isTechnician && order.status === 'new' && !order.technician_id && (
          <AppButton
            style={[styles.statusActionBtn, { backgroundColor: colors.success }]}
            onPress={handleAcceptNewOrder}
            loading={acceptingNew}
            accessibilityLabel="قبول الطلب"
          >
            <Text style={styles.statusActionBtnText}>قبول الطلب</Text>
          </AppButton>
        )}

        {isTechnician && order.status === 'accepted' && (
          <AppButton
            style={[styles.statusActionBtn, { backgroundColor: colors.primary }]}
            onPress={() => updateStatus('en_route')} disabled={statusUpdating}
          >
            <Navigation color="#fff" size={18} />
            <Text style={styles.statusActionBtnText}>أنا في الطريق</Text>
          </AppButton>
        )}
        {isTechnician && order.status === 'en_route' && (
          <AppButton
            style={[styles.statusActionBtn, { backgroundColor: colors.primary }]}
            onPress={() => updateStatus('arrived')} disabled={statusUpdating}
          >
            <MapPin color="#fff" size={18} />
            <Text style={styles.statusActionBtnText}>وصلت إلى الموقع</Text>
          </AppButton>
        )}
        {isTechnician && order.status === 'arrived' && (
          <AppButton
            style={[styles.statusActionBtn, { backgroundColor: colors.primary }]}
            onPress={() => updateStatus('in_progress')} disabled={statusUpdating}
          >
            <Wrench color="#fff" size={18} />
            <Text style={styles.statusActionBtnText}>بدأت العمل</Text>
          </AppButton>
        )}
        {isTechnician && order.status === 'in_progress' && (
          <AppButton
            style={[styles.statusActionBtn, { backgroundColor: colors.success }]}
            onPress={() => updateStatus('work_done')} disabled={statusUpdating}
          >
            <CheckCircle color="#fff" size={18} />
            <Text style={styles.statusActionBtnText}>انتهى العمل</Text>
          </AppButton>
        )}
        {isTechnician && order.status === 'work_done' && !invoice && (
          <AppButton
            style={[styles.statusActionBtn, { backgroundColor: colors.accent }]}
            onPress={() => {
              const proposed = (order as any).proposed_price;
              if (proposed != null && Number(proposed) > 0) setLaborCost(String(proposed));
              setShowInvoiceForm(true);
            }}
          >
            <FileText color="#0A0E17" size={18} />
            <Text style={[styles.statusActionBtnText, { color: '#0A0E17' }]}>إصدار الفاتورة</Text>
          </AppButton>
        )}

        {/* ===== أزرار الزبون بعد إصدار الفاتورة ===== */}
        {isCustomer && invoice && ['invoice_issued', 'awaiting_payment', 'work_done'].includes(order.status) && (
          <View style={{ gap: 10, marginBottom: 12 }}>
            <AppButton
              style={[styles.statusActionBtn, { backgroundColor: colors.primary }, submittingWalletPayment && { opacity: 0.6 }]}
              onPress={payInvoiceFromWallet}
              disabled={submittingWalletPayment || submittingPayment}
            >
              {submittingWalletPayment ? <ActivityIndicator color="#fff" size="small" /> : <WalletIcon color="#fff" size={18} />}
              <Text style={styles.statusActionBtnText}>{submittingWalletPayment ? 'جاري الدفع...' : `الدفع من المحفظة · ${formatCurrency(invoice.total)}`}</Text>
            </AppButton>
            <AppButton
              style={[styles.statusActionBtn, { backgroundColor: colors.success }, submittingPayment && { opacity: 0.6 }]}
              onPress={confirmPayment}
              disabled={submittingPayment}
            >
              <CheckCircle color="#fff" size={18} />
              <Text style={styles.statusActionBtnText}>
                {submittingPayment ? 'جاري التأكيد...' : 'تأكيد الدفع نقداً'}
              </Text>
            </AppButton>
            <AppButton
              style={[styles.statusActionBtn, { backgroundColor: colors.error + '15', borderWidth: 1, borderColor: colors.error }]}
              onPress={() => setShowDisputeModal(true)}
            >
              <AlertTriangle color={colors.error} size={18} />
              <Text style={[styles.statusActionBtnText, { color: colors.error }]}>اعتراض على الفاتورة</Text>
            </AppButton>
          </View>
        )}

        <View style={styles.actionsContainer}>
          {order.technician_id && (
            <AppButton style={[styles.chatBtn, { backgroundColor: colors.primaryLight }]} onPress={() => router.push(`/chat/${order.id}` as any)}>
              <MessageCircle color={colors.primary} size={18} />
              <Text style={[styles.chatBtnText, { color: colors.primary }]}>محادثة</Text>
            </AppButton>
          )}
          {((isCustomer && order.technician?.phone) || (isTechnician && order.customer?.phone)) && (
            <AppButton
              style={[styles.callBtn, { backgroundColor: colors.success + '15' }]}
              onPress={() => {
                const phone = isCustomer ? order.technician?.phone : order.customer?.phone;
                if (phone) Linking.openURL(`tel:${phone}`);
              }}
            >
              <Phone color={colors.success} size={18} />
              <Text style={[styles.callBtnText, { color: colors.success }]}>اتصال</Text>
            </AppButton>
          )}
        </View>

        {!['completed', 'cancelled'].includes(order.status) && (
          <AppButton style={[styles.cancelBtn, { backgroundColor: colors.blockedBg, borderColor: colors.blockedBorder }]} onPress={() => setShowCancelModal(true)}>
            <XCircle color={colors.error} size={18} />
            <Text style={[styles.cancelBtnText, { color: colors.error }]}>إلغاء الطلب (تطبق رسوم المعاينة إن وجد)</Text>
          </AppButton>
        )}
      </ScrollView>

      {/* Modal تعديل السعر */}
      <Modal visible={showPriceModModal} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.cardBg }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>طلب تعديل السعر</Text>
              <AppButton onPress={() => setShowPriceModModal(false)}>
                <Text style={[styles.modalClose, { color: colors.subtext }]}>إغلاق</Text>
              </AppButton>
            </View>
            <Text style={[styles.modalLabel, { color: colors.subtext }]}>السعر المقترح الجديد (د.ل)</Text>
            <TextInput
                underlineColorAndroid="transparent"
              style={[styles.textInput, { backgroundColor: colors.inputBg, color: colors.text, borderColor: colors.inputBorder, marginBottom: 12 }]}
              value={newPriceInput}
              onChangeText={setNewPriceInput}
              placeholder="0.00"
              keyboardType="numeric"
            />
            <Text style={[styles.modalLabel, { color: colors.subtext }]}>سبب التعديل (إلزامي)</Text>
            <TextInput
                underlineColorAndroid="transparent"
              style={[styles.disputeInput, { backgroundColor: colors.inputBg, color: colors.text, borderColor: colors.inputBorder }]}
              value={priceModReason}
              onChangeText={setPriceModReason}
              placeholder="اكتب سبب العطل الإضافي أو التغيير..."
              multiline
              textAlignVertical="top"
            />
            <AppButton
              style={[styles.submitDisputeBtn, { backgroundColor: colors.primary }, submittingPriceMod && { opacity: 0.6 }]}
              onPress={handleRequestPriceModification}
              disabled={submittingPriceMod}
            >
              <Text style={styles.submitDisputeBtnText}>{submittingPriceMod ? 'جاري الإرسال...' : 'إرسال للزبون للموافقة'}</Text>
            </AppButton>
          </View>
        </View>
      </Modal>

      {/* Modal إلغاء الطلب */}
      <Modal visible={showCancelModal} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.cardBg }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>إلغاء الطلب</Text>
              <AppButton onPress={() => setShowCancelModal(false)}>
                <Text style={[styles.modalClose, { color: colors.subtext }]}>إغلاق</Text>
              </AppButton>
            </View>
            <Text style={[styles.modalLabel, { color: colors.subtext }]}>سبب الإلغاء (مطلوب)</Text>
            <TextInput
                underlineColorAndroid="transparent"
              style={[styles.disputeInput, { backgroundColor: colors.inputBg, color: colors.text, borderColor: colors.inputBorder }]}
              value={cancelReason}
              onChangeText={setCancelReason}
              placeholder="اكتب سبب إلغاء هذا الطلب..."
              multiline
              textAlignVertical="top"
            />
            <AppButton
              style={[styles.submitDisputeBtn, { backgroundColor: colors.error }, submittingCancel && { opacity: 0.6 }]}
              onPress={handleConfirmCancel}
              disabled={submittingCancel}
            >
              <Text style={styles.submitDisputeBtnText}>{submittingCancel ? 'جاري الإلغاء...' : 'تأكيد الإلغاء'}</Text>
            </AppButton>
          </View>
        </View>
      </Modal>

      {/* Modal إصدار الفاتورة (للفني) */}
      <Modal visible={showInvoiceForm} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.cardBg }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>إصدار الفاتورة</Text>
              <AppButton onPress={() => setShowInvoiceForm(false)}>
                <Text style={[styles.modalClose, { color: colors.subtext }]}>إغلاق</Text>
              </AppButton>
            </View>
            <Text style={[styles.modalLabel, { color: colors.subtext }]}>أجرة العمل (د.ل)</Text>
            <TextInput
                underlineColorAndroid="transparent"
              style={[styles.textInput, { backgroundColor: colors.inputBg, color: colors.text, borderColor: colors.inputBorder, marginBottom: 12 }]}
              value={laborCost}
              onChangeText={setLaborCost}
              placeholder="0.00"
              keyboardType="numeric"
            />
            <Text style={[styles.modalLabel, { color: colors.subtext }]}>قطع الغيار (د.ل)</Text>
            <TextInput
                underlineColorAndroid="transparent"
              style={[styles.textInput, { backgroundColor: colors.inputBg, color: colors.text, borderColor: colors.inputBorder, marginBottom: 16 }]}
              value={partsCost}
              onChangeText={setPartsCost}
              placeholder="0.00"
              keyboardType="numeric"
            />
            <AppButton
              style={[styles.submitDisputeBtn, { backgroundColor: colors.primary }]}
              onPress={issueInvoice}
              disabled={submittingInvoice}
            >
              <Text style={styles.submitDisputeBtnText}>
                {submittingInvoice ? 'جارٍ إصدار الفاتورة...' : 'إصدار الفاتورة وخصم العمولة'}
              </Text>
            </AppButton>
          </View>
        </View>
      </Modal>

      {/* Modal الاعتراض / النزاع */}
      <Modal visible={showDisputeModal} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.cardBg }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>اعتراض على الفاتورة</Text>
              <AppButton onPress={() => setShowDisputeModal(false)}>
                <Text style={[styles.modalClose, { color: colors.subtext }]}>إغلاق</Text>
              </AppButton>
            </View>
            <Text style={[styles.modalLabel, { color: colors.subtext }]}>سبب الاعتراض (مطلوب)</Text>
            <TextInput
                underlineColorAndroid="transparent"
              style={[styles.disputeInput, { backgroundColor: colors.inputBg, color: colors.text, borderColor: colors.inputBorder }]}
              value={disputeReason}
              onChangeText={setDisputeReason}
              placeholder="اشرح سبب اعتراضك بوضوح (الصور تدعم موقفك لاحقاً)..."
              multiline
              textAlignVertical="top"
            />
            <AppButton
              style={[styles.submitDisputeBtn, { backgroundColor: colors.error }, submittingDispute && { opacity: 0.6 }]}
              onPress={handleOpenDispute}
              disabled={submittingDispute}
            >
              <Text style={styles.submitDisputeBtnText}>
                {submittingDispute ? 'جاري الإرسال...' : 'فتح نزاع'}
              </Text>
            </AppButton>
          </View>
        </View>
      </Modal>

      {/* Modal التقييم */}
      <Modal visible={showRatingModal && !hasSubmittedReview} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.cardBg }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>قيّم الخدمة</Text>
              <AppButton onPress={() => setShowRatingModal(false)}>
                <Text style={[styles.modalClose, { color: colors.subtext }]}>لاحقاً</Text>
              </AppButton>
            </View>
            <View style={{ flexDirection: 'row-reverse', justifyContent: 'center', gap: 8, marginVertical: 16 }}>
              {[1, 2, 3, 4, 5].map((star) => (
                <AppButton key={star} onPress={() => setRating(star)}>
                  <Star
                    size={36}
                    color={star <= rating ? colors.accent : colors.border}
                    fill={star <= rating ? colors.accent : 'transparent'}
                  />
                </AppButton>
              ))}
            </View>
            <Text style={[styles.modalLabel, { color: colors.subtext }]}>تعليق (اختياري)</Text>
            <TextInput
                underlineColorAndroid="transparent"
              style={[styles.disputeInput, { backgroundColor: colors.inputBg, color: colors.text, borderColor: colors.inputBorder }]}
              value={reviewComment}
              onChangeText={setReviewComment}
              placeholder="مثال: وصل في الوقت، نظيف، سعر عادل..."
              multiline
              textAlignVertical="top"
            />
            <AppButton
              style={[styles.submitDisputeBtn, { backgroundColor: colors.primary }, submittingRating && { opacity: 0.6 }]}
              onPress={submitRating}
              disabled={submittingRating}
            >
              <Text style={styles.submitDisputeBtnText}>
                {submittingRating ? 'جاري الإرسال...' : 'إرسال التقييم'}
              </Text>
            </AppButton>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingTop: 50, paddingBottom: 16, paddingHorizontal: 16, borderBottomWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backBtn: { padding: 4 },
  headerTitle: { fontFamily: 'Cairo-Bold', fontSize: 20 },
  body: { padding: 16, paddingBottom: 40 },
  statusCard: { borderRadius: 16, padding: 16, marginBottom: 16, borderWidth: 1, alignItems: 'center', gap: 8 },
  statusBadge: { borderRadius: 10, paddingHorizontal: 16, paddingVertical: 6 },
  statusBadgeText: { fontFamily: 'Cairo-Bold', fontSize: 14, color: '#fff' },
  orderTime: { fontFamily: 'Cairo-Regular', fontSize: 12 },
  cancellationReasonBox: { marginTop: 8, padding: 10, backgroundColor: '#fef2f2', borderRadius: 8, borderWidth: 1, borderColor: '#fecaca', width: '100%' },
  cancellationReasonTitle: { fontFamily: 'Cairo-Bold', fontSize: 13, color: '#ef4444' },
  cancellationReasonText: { fontFamily: 'Cairo-Regular', fontSize: 13, color: '#991b1b', marginTop: 2 },
  section: { borderRadius: 16, padding: 16, marginBottom: 12, borderWidth: 1 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  sectionTitle: { fontFamily: 'Cairo-SemiBold', fontSize: 16 },
  description: { fontFamily: 'Cairo-Regular', fontSize: 14, lineHeight: 22 },
  warrantyBadge: { flexDirection: 'row-reverse', alignItems: 'center', gap: 6, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, marginTop: 10 },
  warrantyText: { fontFamily: 'Cairo-Medium', fontSize: 12 },
  priceModBtn: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 14, paddingVertical: 14, marginBottom: 16, borderWidth: 1 },
  priceModBtnText: { fontFamily: 'Cairo-Bold', fontSize: 14 },
  statusActionBtn: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 14, paddingVertical: 16, marginBottom: 12 },
  statusActionBtnText: { fontFamily: 'Cairo-Bold', fontSize: 16, color: '#fff' },
  invoiceRow: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 },
  invoiceLabel: { fontFamily: 'Cairo-Regular', fontSize: 13 },
  invoiceValue: { fontFamily: 'Cairo-Medium', fontSize: 13 },
  invoiceTotalRow: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', marginTop: 6, paddingTop: 6, borderTopWidth: 1 },
  invoiceTotalLabel: { fontFamily: 'Cairo-Bold', fontSize: 15 },
  invoiceTotalValue: { fontFamily: 'Cairo-Bold', fontSize: 16 },
  actionsContainer: { flexDirection: 'row-reverse', gap: 10, marginBottom: 12 },
  chatBtn: { flex: 1, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 12, paddingVertical: 12 },
  chatBtnText: { fontFamily: 'Cairo-Bold', fontSize: 14 },
  callBtn: { flex: 1, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 12, paddingVertical: 12 },
  callBtnText: { fontFamily: 'Cairo-Bold', fontSize: 14 },
  cancelBtn: { borderRadius: 12, paddingVertical: 12, alignItems: 'center', flexDirection: 'row-reverse', justifyContent: 'center', gap: 6, borderWidth: 1, marginBottom: 20 },
  cancelBtnText: { fontFamily: 'Cairo-Bold', fontSize: 14 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 36 },
  modalHeader: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  modalTitle: { fontFamily: 'Cairo-Bold', fontSize: 18 },
  modalClose: { fontFamily: 'Cairo-Medium', fontSize: 14 },
  modalLabel: { fontFamily: 'Cairo-Medium', fontSize: 14, marginBottom: 8, textAlign: 'right' },
  textInput: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontFamily: 'Cairo-Regular', fontSize: 14, textAlign: 'right' },
  disputeInput: { borderWidth: 1, borderRadius: 12, padding: 12, fontFamily: 'Cairo-Regular', fontSize: 14, minHeight: 90, textAlign: 'right', marginBottom: 16 },
  submitDisputeBtn: { borderRadius: 12, paddingVertical: 14, alignItems: 'center', flexDirection: 'row-reverse', justifyContent: 'center', gap: 6 },
  submitDisputeBtnText: { fontFamily: 'Cairo-Bold', fontSize: 15, color: '#fff' },
});
