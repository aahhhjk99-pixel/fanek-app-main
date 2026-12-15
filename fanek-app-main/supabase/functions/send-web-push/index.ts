import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, apikey, x-webhook-secret",
};

type NotificationRecord = {
  id: string;
  title?: string;
  body?: string;
  target_type?: "all" | "customers" | "technicians";
  recipient_id?: string | null;
  web_push_sent_at?: string | null;
  data?: Record<string, unknown> | null;
};

type WebhookPayload = { type?: string; table?: string; record?: NotificationRecord };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, "Content-Type": "application/json" },
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const secret = Deno.env.get("WEB_PUSH_WEBHOOK_SECRET") || Deno.env.get("WEBHOOK_SECRET");
  if (!secret || req.headers.get("x-webhook-secret") !== secret) return json({ error: "unauthorized" }, 401);

  try {
    const payload = await req.json() as WebhookPayload;
    const record = payload.record;
    if (payload.table !== "notifications" || payload.type !== "INSERT" || !record?.id) {
      return json({ skipped: true, reason: "not_notification_insert" });
    }
    if (record.web_push_sent_at) return json({ skipped: true, reason: "already_sent" });

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const vapidPublic = Deno.env.get("WEB_PUSH_VAPID_PUBLIC_KEY");
    const vapidPrivate = Deno.env.get("WEB_PUSH_VAPID_PRIVATE_KEY");
    const vapidSubject = Deno.env.get("WEB_PUSH_SUBJECT");
    if (!supabaseUrl || !serviceRoleKey || !vapidPublic || !vapidPrivate || !vapidSubject) {
      throw new Error("Web Push secrets are incomplete");
    }

    const admin = createClient(supabaseUrl, serviceRoleKey);
    let userIds: string[] = [];
    if (record.recipient_id) {
      userIds = [record.recipient_id];
    } else if (record.target_type === "customers" || record.target_type === "technicians") {
      const role = record.target_type === "customers" ? "customer" : "technician";
      const { data, error } = await admin.from("profiles").select("id").eq("role", role).limit(10000);
      if (error) throw error;
      userIds = (data || []).map((row) => row.id as string);
    } else if (record.target_type === "all") {
      const { data, error } = await admin.from("profiles").select("id").in("role", ["customer", "technician"]).limit(10000);
      if (error) throw error;
      userIds = (data || []).map((row) => row.id as string);
    }

    const { data: subscriptions, error: subscriptionsError } = await admin
      .from("web_push_subscriptions")
      .select("id,user_id,endpoint,p256dh,auth")
      .in("user_id", userIds.length ? userIds : ["00000000-0000-0000-0000-000000000000"])
      .limit(10000);
    if (subscriptionsError) throw subscriptionsError;

    webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);
    const staleIds: string[] = [];
    let sent = 0;
    const errors: string[] = [];
    const notification = JSON.stringify({
      notificationId: record.id,
      title: record.title || "إشعار جديد",
      body: record.body || "لديك إشعار جديد من فانيك",
      data: record.data || {},
    });

    for (const subscription of subscriptions || []) {
      try {
        await webpush.sendNotification(
          { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
          notification,
          { TTL: 86400, urgency: "high" },
        );
        sent += 1;
      } catch (error) {
        const statusCode = (error as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) staleIds.push(subscription.id);
        else errors.push(`${subscription.id}:${statusCode || "error"}`);
      }
    }

    if (staleIds.length) {
      await admin.from("web_push_subscriptions").delete().in("id", staleIds);
    }
    if (sent === 0) {
      return json({ ok: false, sent: 0, removed: staleIds.length, errors: errors.length, reason: "no_delivery" }, 502);
    }
    const { error: markError } = await admin.from("notifications")
      .update({ web_push_sent_at: new Date().toISOString() })
      .eq("id", record.id).is("web_push_sent_at", null);
    if (markError) throw markError;

    return json({ ok: true, sent, removed: staleIds.length, errors: errors.length });
  } catch (error) {
    console.error(error);
    return json({ error: error instanceof Error ? error.message : "internal_error" }, 500);
  }
});
