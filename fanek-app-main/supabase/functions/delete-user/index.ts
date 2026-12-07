import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

serve(async (req) => {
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
    await admin.from("profiles").update({
      full_name: "حساب محذوف",
      phone: null,
      location_address: null,
      location_lat: null,
      location_lng: null,
      push_token: null,
      account_status: "deleted",
      agent_topup_code: null,
      agent_topup_code_expires: null,
    }).eq("id", userId);

    await admin.from("agents").update({ status: "suspended" }).eq("id", userId);
    // Disable login
    try {
      await admin.auth.admin.updateUserById(userId, { ban_duration: "876000h" });
    } catch (_) {}

    return new Response(JSON.stringify({ success: true, mode: "anonymize" }), { status: 200 });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), { status: 500 });
  }
});
