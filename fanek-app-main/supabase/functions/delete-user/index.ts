import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type" };

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "method_not_allowed" }), { status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  try {
    const authHeader = req.headers.get("Authorization") || "";
    const supabaseUser = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    );
    const { data: { user }, error: userErr } = await supabaseUser.auth.getUser();
    if (userErr || !user) return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401 });

    const body = await req.json().catch(() => ({}));
    const userId = body.userId || user.id;
    if (userId !== user.id) {
      return new Response(JSON.stringify({ error: "forbidden" }), { status: 403 });
    }

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    // Anonymize profile — keep financial ledger
    const { error: profileError } = await admin.from("profiles").update({
      full_name: "حساب محذوف",
      phone: null,
      location_address: null,
      location_lat: null,
      location_lng: null,
      push_token: null,
      account_status: "deleted",
    }).eq("id", userId);
    if (profileError) throw profileError;

    await admin.from("agents").update({ status: "suspended" }).eq("id", userId);
    // Disable login
    try {
      await admin.auth.admin.updateUserById(userId, { ban_duration: "876000h" });
    } catch (_) {}

    return new Response(JSON.stringify({ success: true, mode: "anonymize" }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (e) {
    return new Response(JSON.stringify({ error: "internal_error" }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
