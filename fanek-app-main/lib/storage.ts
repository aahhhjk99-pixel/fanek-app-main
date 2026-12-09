import { Platform } from 'react-native';
import * as ImageManipulator from 'expo-image-manipulator';
import { supabase, supabaseAnonKey, supabaseUrl } from '@/lib/supabase';

type UploadProgress = (progress: number) => void;
type UploadImageParams = {
  bucket: string;
  path: string;
  uri: string;
  file?: Blob;
  mimeType?: string | null;
  maxBytes?: number;
  maxDimension?: number;
  onProgress?: UploadProgress;
};
type PreparedImage = {
  blob: Blob;
  contentType: string;
  extension: string;
  width: number;
  height: number;
  originalBytes: number;
  compressedBytes: number;
};
type UploadedImage = {
  path: string;
  publicUrl: string;
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
};

const inFlightUploads = new Map<string, Promise<UploadedImage>>();

function extensionForMime(mimeType: string) {
  if (mimeType === 'image/webp') return 'webp';
  if (mimeType === 'image/png') return 'png';
  return 'jpg';
}

function pathWithExtension(path: string, extension: string) {
  return `${path.replace(/\.(jpe?g|png|webp|heic|heif)$/i, '')}.${extension}`;
}

async function blobFromUri(uri: string, suppliedFile?: Blob) {
  if (suppliedFile) return suppliedFile;
  const response = await fetch(uri);
  if (!response.ok) throw new Error('تعذر قراءة ملف الصورة من الجهاز');
  return response.blob();
}

async function prepareImage(params: UploadImageParams): Promise<PreparedImage> {
  const source = await blobFromUri(params.uri, params.file);
  const sourceType = (params.mimeType || source.type || 'image/jpeg').toLowerCase().split(';')[0];
  const sourceObjectUrl = params.file && Platform.OS === 'web' ? URL.createObjectURL(params.file) : null;
  const sourceUri = sourceObjectUrl || params.uri;

  try {
    const sourceRef = await ImageManipulator.ImageManipulator.manipulate(sourceUri).renderAsync();
    const width = sourceRef.width;
    const height = sourceRef.height;
    sourceRef.release();
    const maxBytes = params.maxBytes ?? 500 * 1024;
    const maxDimension = params.maxDimension ?? 1920;
    const supportedFormat = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(sourceType);

    // Measuring dimensions does not re-encode the file. Leave small optimized images untouched.
    if (source.size <= maxBytes && Math.max(width, height) <= maxDimension && supportedFormat) {
      return {
        blob: source,
        contentType: sourceType === 'image/jpg' ? 'image/jpeg' : sourceType,
        extension: extensionForMime(sourceType),
        width,
        height,
        originalBytes: source.size,
        compressedBytes: source.size,
      };
    }

    const formats = [ImageManipulator.SaveFormat.WEBP, ImageManipulator.SaveFormat.JPEG];
    const baseScale = Math.min(1, maxDimension / Math.max(width, height));
    const attempts = [
      { scale: baseScale, quality: 0.78 },
      { scale: baseScale * 0.92, quality: 0.74 },
      { scale: baseScale * 0.84, quality: 0.70 },
      { scale: baseScale * 0.76, quality: 0.66 },
      { scale: baseScale * 0.68, quality: 0.62 },
    ];
    let best: PreparedImage | null = null;

    for (const attempt of attempts) {
      const targetWidth = Math.max(1, Math.round(width * attempt.scale));
      const targetHeight = Math.max(1, Math.round(height * attempt.scale));
      for (const format of formats) {
        try {
          const result = await ImageManipulator.manipulateAsync(
            sourceUri,
            [{ resize: { width: targetWidth, height: targetHeight } }],
            { compress: attempt.quality, format },
          );
          const output = await blobFromUri(result.uri);
          const contentType = format === ImageManipulator.SaveFormat.WEBP ? 'image/webp' : 'image/jpeg';
          const candidate: PreparedImage = {
            blob: output,
            contentType,
            extension: extensionForMime(contentType),
            width: result.width,
            height: result.height,
            originalBytes: source.size,
            compressedBytes: output.size,
          };
          if (!best || candidate.compressedBytes < best.compressedBytes) best = candidate;
          if (candidate.compressedBytes <= maxBytes) return candidate;
        } catch {
          // Fall back to JPEG when the platform's WebP encoder is unavailable.
        }
      }
    }

    if (!best) throw new Error('تعذر ضغط الصورة. اختر صورة بصيغة JPEG أو PNG وحاول مجددًا.');
    return best;
  } finally {
    if (sourceObjectUrl) URL.revokeObjectURL(sourceObjectUrl);
  }
}

function uploadBlob(params: { bucket: string; path: string; blob: Blob; contentType: string; onProgress?: UploadProgress }) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const encodedPath = params.path.split('/').map(encodeURIComponent).join('/');
    xhr.open('POST', `${supabaseUrl}/storage/v1/object/${encodeURIComponent(params.bucket)}/${encodedPath}`);
    void supabase.auth.getSession().then(({ data, error }) => {
      if (error) throw error;
      const token = data.session?.access_token;
      if (!token) throw new Error('انتهت جلسة الدخول. سجّل الدخول مجددًا ثم أعد المحاولة.');
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.setRequestHeader('apikey', supabaseAnonKey);
      xhr.setRequestHeader('Content-Type', params.contentType);
      xhr.setRequestHeader('Cache-Control', '3600');
      xhr.setRequestHeader('x-upsert', 'true');
      xhr.timeout = 120_000;
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) params.onProgress?.(Math.min(0.99, event.loaded / event.total));
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          params.onProgress?.(1);
          resolve();
          return;
        }
        let message = 'فشل رفع الصورة إلى التخزين';
        try {
          const response = JSON.parse(xhr.responseText);
          message = response.message || response.error || message;
        } catch {
          if (xhr.responseText) message = xhr.responseText.slice(0, 300);
        }
        reject(new Error(message));
      };
      xhr.onerror = () => reject(new Error('تعذر الاتصال بخدمة تخزين الصور'));
      xhr.ontimeout = () => reject(new Error('انتهت مهلة رفع الصورة. تحقق من الإنترنت وحاول مجددًا.'));
      xhr.onabort = () => reject(new Error('تم إلغاء رفع الصورة'));
      xhr.send(params.blob);
    }).catch(reject);
  });
}

export async function uploadImageAsync(params: UploadImageParams): Promise<UploadedImage> {
  const directory = params.path.includes('/') ? params.path.slice(0, params.path.lastIndexOf('/')) : '';
  const key = `${params.bucket}:${directory}:${params.uri}`;
  const existing = inFlightUploads.get(key);
  if (existing) return existing;

  const operation = (async () => {
    params.onProgress?.(0.02);
    const prepared = await prepareImage(params);
    params.onProgress?.(0.12);
    const path = pathWithExtension(params.path, prepared.extension);
    await uploadBlob({ bucket: params.bucket, path, blob: prepared.blob, contentType: prepared.contentType, onProgress: (progress) => params.onProgress?.(0.12 + progress * 0.88) });
    const { data } = supabase.storage.from(params.bucket).getPublicUrl(path);
    return { path, publicUrl: data.publicUrl, originalBytes: prepared.originalBytes, compressedBytes: prepared.compressedBytes, width: prepared.width, height: prepared.height };
  })();

  inFlightUploads.set(key, operation);
  try {
    return await operation;
  } finally {
    inFlightUploads.delete(key);
  }
}

export async function deleteImageIfUnreferenced(bucket: string, publicUrl: string | null | undefined): Promise<boolean> {
  if (!publicUrl) return false;
  const marker = `/storage/v1/object/public/${bucket}/`;
  const markerIndex = publicUrl.indexOf(marker);
  if (markerIndex < 0) return false;
  const encodedPath = publicUrl.slice(markerIndex + marker.length).split('?')[0];
  if (!encodedPath) return false;
  let path: string;
  try {
    path = encodedPath.split('/').map((segment) => decodeURIComponent(segment)).join('/');
  } catch {
    return false;
  }

  const { data: referenced, error: referenceError } = await supabase.rpc('is_image_url_referenced', { p_url: publicUrl });
  if (referenceError) throw new Error('تعذر التحقق من استخدام الصورة القديمة؛ لم يتم حذفها.');
  if (referenced !== false) return false;

  const { error: removeError } = await supabase.storage.from(bucket).remove([path]);
  if (removeError) throw removeError;
  return true;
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
