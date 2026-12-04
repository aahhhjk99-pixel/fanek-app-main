import { supabase } from '@/lib/supabase';

type SubmitReviewInput = {
  orderId: string;
  reviewerId: string;
  reviewedId: string;
  rating: number;
  comment?: string;
};

export async function submitReview({ orderId, reviewerId, reviewedId, rating, comment = '' }: SubmitReviewInput): Promise<void> {
  if (!orderId || !reviewerId || !reviewedId || reviewerId === reviewedId) {
    throw new Error('بيانات التقييم غير صالحة');
  }
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new Error('التقييم يجب أن يكون بين نجمة واحدة وخمس نجوم');
  }

  const { data: order, error: orderError } = await supabase
    .from('orders')
    .select('customer_id, technician_id, status')
    .eq('id', orderId)
    .single();
  if (orderError || !order || order.status !== 'completed') {
    throw new Error('يمكن تقييم الطلب بعد اكتماله فقط');
  }

  const isCustomerReview = order.customer_id === reviewerId && order.technician_id === reviewedId;
  const isTechnicianReview = order.technician_id === reviewerId && order.customer_id === reviewedId;
  if (!isCustomerReview && !isTechnicianReview) {
    throw new Error('لا يمكنك تقييم طرف غير مرتبط بالطلب');
  }

  const { data: existing, error: existingError } = await supabase
    .from('reviews')
    .select('id')
    .eq('order_id', orderId)
    .eq('reviewer_id', reviewerId)
    .maybeSingle();
  if (existingError) throw existingError;
  if (existing) throw new Error('تم إرسال تقييم هذا الطلب مسبقًا');

  const { error: insertError } = await supabase.from('reviews').insert({
    order_id: orderId,
    reviewer_id: reviewerId,
    reviewed_id: reviewedId,
    reviewer_role: isCustomerReview ? 'customer' : 'technician',
    rating,
    comment: comment.trim().slice(0, 2000),
  });
  if (insertError) {
    if (insertError.code === '23505') throw new Error('تم إرسال تقييم هذا الطلب مسبقًا');
    throw insertError;
  }
}
