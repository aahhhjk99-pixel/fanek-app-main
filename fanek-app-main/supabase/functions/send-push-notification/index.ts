import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, apikey, x-webhook-signature",
};

type WebhookPayload = {
  type?: string;
  table?: string;
  record?: {
    id?: string;
    title?: string;
    body?: string;
    recipient_id?: string | null;
    push_sent_at?: string | null;
    data?: Record<string, unknown> | null;
  };
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "POST فقط" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const webhookSecret = Deno.env.get("WEBHOOK_SECRET");
    if (!webhookSecret || req.headers.get("x-webhook-secret") !== webhookSecret) {
      return new Response(JSON.stringify({ error: "unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceRoleKey) throw new Error("إعدادات Supabase السرية غير مكتملة");

    const payload = await req.json() as WebhookPayload;
    const record = payload.record;
    if (payload.table !== "notifications" || payload.type !== "INSERT" || !record?.id) {
      return new Response(JSON.stringify({ skipped: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (!record.recipient_id || record.push_sent_at) {
      return new Response(JSON.stringify({ skipped: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const admin = createClient(supabaseUrl, serviceRoleKey);
    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("push_token")
      .eq("id", record.recipient_id)
      .maybeSingle();
    if (profileError) throw profileError;

    const token = profile?.push_token;
    if (typeof token !== "string" || !token.startsWith("ExponentPushToken[")) {
      return new Response(JSON.stringify({ skipped: true, reason: "no_expo_token" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const expoResponse = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        to: token,
        title: record.title || "إشعار جديد",
        body: record.body || "لديك إشعار جديد من فانيك",
        sound: "default",
        channelId: "default",
        priority: "high",
        data: { notificationId: record.id, ...(record.data || {}) },
      }),
    });
    const expoResult = await expoResponse.json().catch(() => ({}));
    if (!expoResponse.ok || expoResult?.data?.status === "error") {
      throw new Error(`Expo Push failed: ${JSON.stringify(expoResult)}`);
    }

    const { error: markError } = await admin
      .from("notifications")
      .update({ push_sent_at: new Date().toISOString() })
      .eq("id", record.id)
      .is("push_sent_at", null);
    if (markError) throw markError;

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "خطأ داخلي";
    console.error(message);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
