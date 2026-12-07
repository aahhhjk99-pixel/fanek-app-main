// Deno Edge Function: إرسال Expo Push عند استدعاء من Webhook أو RPC
// نشر: supabase functions deploy send-push
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

serve(async (req) => {
  try {
    const secret = Deno.env.get("WEBHOOK_SECRET");
    if (secret) {
      const got = req.headers.get("x-webhook-secret");
      if (got !== secret) {
        return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401 });
      }
    }
    const payload = await req.json();
    // متوقع من Database Webhook: record = صف notifications
    const record = payload.record || payload;
    const recipientId = record.recipient_id;
    const title = record.title || "فنّيك";
    const body = record.body || "";
    const data = record.data || {};

    if (!recipientId) {
      return new Response(JSON.stringify({ ok: false, error: "no recipient" }), { status: 400 });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const { data: profile } = await supabase
      .from("profiles")
      .select("push_token")
      .eq("id", recipientId)
      .maybeSingle();

    const token = profile?.push_token;
    if (!token) {
      return new Response(JSON.stringify({ ok: true, skipped: true }), { status: 200 });
    }

    const orderId = data?.orderId || data?.order_id;
    const res = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        to: token,
        title,
        body,
        sound: "default",
        priority: "high",
        channelId: "fanek-orders",
        data: { orderId, ...(typeof data === "object" ? data : {}) },
      }),
    });
    const json = await res.json();
    return new Response(JSON.stringify({ ok: res.ok, json }), { status: 200 });
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: String(e) }), { status: 500 });
  }
});
