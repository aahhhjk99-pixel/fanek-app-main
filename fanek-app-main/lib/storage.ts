import { supabase } from '@/lib/supabase';
import { Platform } from 'react-native';

/**
 * رفع ملف إلى Supabase Storage وإرجاع المسار العام أو المسار الداخلي.
 * buckets مقترحة: certificates | chat | disputes | identity
 */
export async function uploadImageAsync(params: {
  bucket: string;
  path: string;
  uri: string;
  contentType?: string;
}): Promise<{ path: string; publicUrl: string }> {
  const { bucket, path, uri, contentType = 'image/jpeg' } = params;

  let body: Blob | ArrayBuffer | Uint8Array;

  if (uri.startsWith('data:')) {
    const base64 = uri.split(',')[1] || '';
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    body = bytes;
  } else if (Platform.OS === 'web') {
    const res = await fetch(uri);
    body = await res.blob();
  } else {
    const res = await fetch(uri);
    body = await res.blob();
  }

  const { error } = await supabase.storage.from(bucket).upload(path, body, {
    contentType,
    upsert: true,
  });
  if (error) throw error;

  const { data } = supabase.storage.from(bucket).getPublicUrl(path);
  return { path, publicUrl: data.publicUrl };
}

export function chatImagePath(orderId: string, userId: string) {
  return `${orderId}/${userId}_${Date.now()}.jpg`;
}

export function certificatePath(userId: string) {
  return `${userId}/${Date.now()}.jpg`;
}

export function identityPath(userId: string, kind: 'id' | 'selfie') {
  return `${userId}/${kind}_${Date.now()}.jpg`;
}

export function bannerImagePath(userId: string) {
  return `${userId}/banner_${Date.now()}.jpg`;
}
