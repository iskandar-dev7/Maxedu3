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
  const merchantId = Deno.env.get("CLICK_MERCHANT_ID");
  const serviceId = Deno.env.get("CLICK_SERVICE_ID");
  const publicSiteUrl = Deno.env.get("MAX_EDU_PUBLIC_URL");

  if (!supabaseUrl || !serviceRoleKey || !merchantId || !serviceId || !publicSiteUrl) {
    console.error("CLICK payment configuration is incomplete.");
    return jsonResponse({ error: "CLICK payment is not configured." }, 503);
  }
  if (!/^\d+$/.test(merchantId) || !/^\d+$/.test(serviceId)) {
    console.error("CLICK merchant and service IDs must be numeric.");
    return jsonResponse({ error: "CLICK payment configuration is invalid." }, 503);
  }

  let siteUrl: URL;
  try {
    siteUrl = new URL(publicSiteUrl);
  } catch (error) {
    console.error("MAX_EDU_PUBLIC_URL is invalid:", error);
    return jsonResponse({ error: "Payment return URL is not configured." }, 503);
  }
  if (siteUrl.protocol !== "https:") {
    console.error("MAX_EDU_PUBLIC_URL must use HTTPS.");
    return jsonResponse({ error: "Payment return URL is not configured." }, 503);
  }

  let payload: { courseId?: unknown; studentName?: unknown; phone?: unknown };
  try {
    payload = await request.json();
  } catch (error) {
    if (error instanceof SyntaxError) {
      return jsonResponse({ error: "Invalid request." }, 400);
    }
    throw error;
  }

  const courseId = typeof payload.courseId === "string" ? payload.courseId : "";
  const studentName = typeof payload.studentName === "string" ? payload.studentName.trim() : "";
  const phone = typeof payload.phone === "string" ? payload.phone.replace(/[\s()-]/g, "") : "";

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(courseId)) {
    return jsonResponse({ error: "Choose a valid course." }, 400);
  }
  if (!studentName || studentName.length > 80 || !/^\+?\d{9,15}$/.test(phone)) {
    return jsonResponse({ error: "Enter a valid student name and phone number." }, 400);
  }

  try {
    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data: course, error: courseError } = await supabase
      .from("courses")
      .select("id, price_uzs")
      .eq("id", courseId)
      .eq("is_published", true)
      .maybeSingle();

    if (courseError) {
      console.error("Could not verify the selected course:", courseError);
      return jsonResponse({ error: "Could not verify the selected course." }, 500);
    }
    if (!course) {
      return jsonResponse({ error: "The selected course is not available." }, 404);
    }

    const amountUzs = Number(course.price_uzs);
    if (!Number.isSafeInteger(amountUzs) || amountUzs !== 300000) {
      console.error("The selected course does not have the configured 300000 UZS price.");
      return jsonResponse({ error: "The course price is not configured correctly." }, 409);
    }

    const { data: order, error: orderError } = await supabase
      .from("course_payment_orders")
      .insert({
        course_id: course.id,
        student_name: studentName,
        phone,
        amount_uzs: amountUzs
      })
      .select("order_token")
      .single();

    if (orderError || !order) {
      console.error("Could not create the course payment order:", orderError);
      return jsonResponse({ error: "Could not create the payment order." }, 500);
    }

    const returnUrl = new URL(siteUrl);
    returnUrl.searchParams.set("click_payment", order.order_token);

    const checkoutUrl = new URL("https://my.click.uz/services/pay/");
    checkoutUrl.searchParams.set("service_id", serviceId);
    checkoutUrl.searchParams.set("merchant_id", merchantId);
    checkoutUrl.searchParams.set("amount", amountUzs.toFixed(2));
    checkoutUrl.searchParams.set("transaction_param", order.order_token);
    checkoutUrl.searchParams.set("return_url", returnUrl.href);

    return jsonResponse({ checkoutUrl: checkoutUrl.href });
  } catch (error) {
    console.error("Unexpected CLICK checkout error:", error);
    return jsonResponse({ error: "Could not start the CLICK payment." }, 500);
  }
});
