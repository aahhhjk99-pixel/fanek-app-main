import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
type Body = { action: "create" | "update"; userId?: string; phone: string; password?: string; fullName: string; employeeCode?: string; shopName?: string; region?: string; status?: string };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "method_not_allowed" }), { status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceKey) throw new Error("server_configuration_missing");
    const admin = createClient(url, serviceKey);
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) throw new Error("missing_authorization");
    const token = authHeader.slice(7);
    const { data: caller, error: callerError } = await admin.auth.getUser(token);
    if (callerError || !caller.user) throw new Error("invalid_session");
    const { data: callerProfile } = await admin.from("profiles").select("role").eq("id", caller.user.id).maybeSingle();
    if (callerProfile?.role !== "admin") throw new Error("admin_only");
    const body = await req.json() as Body;
    if (!body.fullName?.trim() || !body.phone?.trim() || !["create", "update"].includes(body.action)) throw new Error("invalid_input");
    const email = `${body.phone.trim().replace(/\s+/g, "")}@services.ly`;
    let userId = body.userId;
    if (body.action === "create") {
      if (!body.password || body.password.length < 8) throw new Error("password_min_8");
      const { data, error } = await admin.auth.admin.createUser({ email, password: body.password, email_confirm: true, user_metadata: { role: "agent" } });
      if (error || !data.user) throw error || new Error("auth_create_failed");
      userId = data.user.id;
      const { error: profileError } = await admin.from("profiles").insert({ id: userId, full_name: body.fullName.trim(), phone: body.phone.trim(), employee_code: body.employeeCode?.trim() || null, role: "agent", account_status: "active", verification_status: "approved", technician_status: "offline", commission_rate: 15 });
      if (profileError) { await admin.auth.admin.deleteUser(userId); throw profileError; }
      const { error: agentError } = await admin.from("agents").insert({ id: userId, shop_name: body.shopName?.trim() || body.fullName.trim(), region: body.region?.trim() || null, status: body.status || "active", commission_rate: 15 });
      if (agentError) { await admin.auth.admin.deleteUser(userId); throw agentError; }
      const { error: walletError } = await admin.from("agent_wallets").insert({ agent_id: userId, balance: 0 });
      if (walletError) throw walletError;
    } else {
      if (!userId) throw new Error("user_id_required");
      const { error: profileError } = await admin.from("profiles").update({ full_name: body.fullName.trim(), phone: body.phone.trim(), employee_code: body.employeeCode?.trim() || null }).eq("id", userId).eq("role", "agent");
      if (profileError) throw profileError;
      const { error: agentError } = await admin.from("agents").update({ shop_name: body.shopName?.trim() || body.fullName.trim(), region: body.region?.trim() || null, status: body.status || "active" }).eq("id", userId);
      if (agentError) throw agentError;
      if (body.password) { if (body.password.length < 8) throw new Error("password_min_8"); const { error } = await admin.auth.admin.updateUserById(userId, { password: body.password, email }); if (error) throw error; }
    }
    return new Response(JSON.stringify({ success: true, userId }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "internal_error";
    return new Response(JSON.stringify({ error: message }), { status: message === "admin_only" ? 403 : 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
