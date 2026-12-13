import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Authorization, apikey, x-webhook-secret" };
type NotificationRecord = { id: string; title?: string; body?: string; recipient_id?: string | null; push_sent_at?: string | null; data?: Record<string, unknown> | null };
type WebhookPayload = { type?: string; table?: string; record?: NotificationRecord };
type ExpoReceipt = { status?: string; details?: { error?: string } };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  try {
    const secret = Deno.env.get("WEBHOOK_SECRET");
    if (!secret || req.headers.get("x-webhook-secret") !== secret) return json({ error: "unauthorized" }, 401);
    const payload = await req.json() as WebhookPayload;
    const record = payload.record;
    if (payload.table !== "notifications" || payload.type !== "INSERT" || !record?.id) return json({ skipped: true, reason: "not_notification_insert" });
    if (!record.recipient_id || record.push_sent_at) return json({ skipped: true, reason: "already_sent_or_unaddressed" });

    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceKey) throw new Error("server_configuration_missing");
    const admin = createClient(url, serviceKey);
    const { data: devices, error: deviceError } = await admin.from("push_tokens").select("id,token").eq("user_id", record.recipient_id).eq("enabled", true);
    if (deviceError) throw deviceError;
    const { data: profile, error: profileError } = await admin.from("profiles").select("push_token").eq("id", record.recipient_id).maybeSingle();
    if (profileError) throw profileError;
    const tokens = [...new Set([...(devices || []).map((row) => row.token), ...(typeof profile?.push_token === "string" ? [profile.push_token] : [])].filter((token) => token.startsWith("ExponentPushToken[") || token.startsWith("ExpoPushToken[")))];
    if (!tokens.length) {
      await admin.from("notifications").update({ push_sent_at: new Date().toISOString() }).eq("id", record.id).is("push_sent_at", null);
      return json({ skipped: true, reason: "no_expo_token" });
    }

    const response = await fetch("https://exp.host/--/api/v2/push/send", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(tokens.map((to) => ({ to, title: record.title || "إشعار جديد", body: record.body || "لديك إشعار جديد من فانيك", sound: "default", priority: "high", channelId: "fanek-orders-v2", data: { notificationId: record.id, ...(record.data || {}) } }))) });
    const result = await response.json().catch(() => ({})) as { data?: ExpoReceipt[] };
    if (!response.ok) throw new Error(`expo_http_${response.status}`);
    const rejected = (result.data || []).filter((receipt) => receipt.status === "error");
    if (rejected.length) {
      const reasons = rejected.map((receipt) => receipt.details?.error || "ExpoPushError").join(",");
      throw new Error(`expo_ticket_error:${reasons}`);
    }
    const invalidTokens = (result.data || []).map((receipt, index) => receipt.status === "error" && receipt.details?.error === "DeviceNotRegistered" ? tokens[index] : null).filter((token): token is string => Boolean(token));
    if (invalidTokens.length) {
      await admin.from("push_tokens").update({ enabled: false }).in("token", invalidTokens);
      await admin.from("profiles").update({ push_token: null }).eq("id", record.recipient_id).in("push_token", invalidTokens);
    }
    const { error: markError } = await admin.from("notifications").update({ push_sent_at: new Date().toISOString() }).eq("id", record.id).is("push_sent_at", null);
    if (markError) throw markError;
    return json({ success: true, sent: tokens.length, invalid: invalidTokens.length });
  } catch (error) {
    console.error(error);
    return json({ error: error instanceof Error ? error.message : "internal_error" }, 500);
  }
});
