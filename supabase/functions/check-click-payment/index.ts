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
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("Payment status database configuration is incomplete.");
    return jsonResponse({ error: "Payment status is unavailable." }, 503);
  }

  let payload: { orderToken?: unknown };
  try {
    payload = await request.json();
  } catch (error) {
    if (error instanceof SyntaxError) {
      return jsonResponse({ error: "Invalid request." }, 400);
    }
    throw error;
  }

  const orderToken = typeof payload.orderToken === "string" ? payload.orderToken : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(orderToken)) {
    return jsonResponse({ error: "Payment order not found." }, 404);
  }

  try {
    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data: order, error } = await supabase
      .from("course_payment_orders")
      .select("status")
      .eq("order_token", orderToken)
      .maybeSingle();

    if (error) {
      console.error("Could not check the course payment status:", error);
      return jsonResponse({ error: "Payment status is unavailable." }, 500);
    }
    if (!order) {
      return jsonResponse({ error: "Payment order not found." }, 404);
    }

    return jsonResponse({ status: order.status });
  } catch (error) {
    console.error("Unexpected payment status error:", error);
    return jsonResponse({ error: "Payment status is unavailable." }, 500);
  }
});
