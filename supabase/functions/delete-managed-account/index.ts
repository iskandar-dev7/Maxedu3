import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" }
  });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const authorization = request.headers.get("Authorization");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    console.error("Managed account deletion function configuration is incomplete.");
    return jsonResponse({ error: "Hisobni o‘chirish xizmati sozlanmagan." }, 503);
  }
  if (!authorization) {
    return jsonResponse({ error: "Admin hisobiga kiring." }, 401);
  }

  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data: callerData, error: callerError } = await callerClient.auth.getUser();
  if (callerError || !callerData.user) {
    return jsonResponse({ error: "Admin sessiyasi yaroqsiz. Qayta kiring." }, 401);
  }

  const { data: callerProfile, error: callerProfileError } = await adminClient
    .from("profiles")
    .select("role")
    .eq("id", callerData.user.id)
    .maybeSingle();
  if (callerProfileError) {
    console.error("Could not verify the account administrator:", callerProfileError);
    return jsonResponse({ error: "Admin huquqini tekshirib bo‘lmadi." }, 500);
  }
  if (callerProfile?.role !== "admin") {
    return jsonResponse({ error: "Bu amal faqat admin uchun." }, 403);
  }

  let payload: { userId?: unknown };
  try {
    payload = await request.json();
  } catch (error) {
    if (error instanceof SyntaxError) {
      return jsonResponse({ error: "Hisob ID noto‘g‘ri." }, 400);
    }
    throw error;
  }
  if (!payload || typeof payload !== "object") {
    return jsonResponse({ error: "Hisob ID noto‘g‘ri." }, 400);
  }

  const userId = typeof payload.userId === "string" ? payload.userId : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) {
    return jsonResponse({ error: "Hisob ID noto‘g‘ri." }, 400);
  }
  if (userId === callerData.user.id) {
    return jsonResponse({ error: "O‘zingizning admin hisobingizni bu yerdan o‘chira olmaysiz." }, 400);
  }

  const { data: target, error: targetError } = await adminClient
    .from("profiles")
    .select("role, is_provisioned")
    .eq("id", userId)
    .maybeSingle();
  if (targetError) {
    console.error("Could not find the account to delete:", targetError);
    return jsonResponse({ error: "Hisobni tekshirib bo‘lmadi." }, 500);
  }
  if (!target?.is_provisioned || target.role === "admin") {
    return jsonResponse({ error: "Bu hisobni o‘chirish mumkin emas." }, 404);
  }

  const { error: deleteError } = await adminClient.auth.admin.deleteUser(userId);
  if (deleteError) {
    console.error("Could not delete the managed Auth account:", deleteError);
    return jsonResponse({ error: "Hisobni o‘chirib bo‘lmadi." }, 500);
  }

  return jsonResponse({ deleted: true });
});
