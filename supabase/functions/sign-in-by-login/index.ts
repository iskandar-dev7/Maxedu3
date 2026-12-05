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
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    console.error("Login function configuration is incomplete.");
    return jsonResponse({ error: "Kirish xizmati sozlanmagan." }, 503);
  }

  let payload: { loginId?: unknown; password?: unknown };
  try {
    payload = await request.json();
  } catch (error) {
    if (error instanceof SyntaxError) {
      return jsonResponse({ error: "Login yoki parol noto‘g‘ri." }, 400);
    }
    throw error;
  }
  if (!payload || typeof payload !== "object") {
    return jsonResponse({ error: "Login yoki parol noto‘g‘ri." }, 400);
  }

  const loginId = typeof payload.loginId === "string" ? payload.loginId.trim().toLowerCase() : "";
  const password = typeof payload.password === "string" ? payload.password : "";
  if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(loginId) || !password || password.length > 72) {
    return jsonResponse({ error: "Login yoki parol noto‘g‘ri." }, 401);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data: profile, error: profileError } = await adminClient
    .from("profiles")
    .select("auth_email, is_provisioned")
    .eq("login_id", loginId)
    .maybeSingle();
  if (profileError) {
    console.error("Could not look up the login ID:", profileError);
    return jsonResponse({ error: "Kirish vaqtincha ishlamayapti." }, 503);
  }
  if (!profile?.is_provisioned || !profile.auth_email) {
    return jsonResponse({ error: "Login ID yoki parol noto‘g‘ri." }, 401);
  }

  const authClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data, error } = await authClient.auth.signInWithPassword({
    email: profile.auth_email,
    password
  });
  if (error || !data.session) {
    return jsonResponse({ error: "Login ID yoki parol noto‘g‘ri." }, 401);
  }

  return jsonResponse({ session: data.session });
});
