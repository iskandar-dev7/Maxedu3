import { Buffer } from "node:buffer";
import { createHash, timingSafeEqual } from "node:crypto";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Content-Type": "application/json"
};

type ClickFields = {
  action: string;
  amount: string;
  clickPaydocId: string;
  clickTransId: string;
  error: string;
  merchantPrepareId: string;
  merchantTransId: string;
  serviceId: string;
  signString: string;
  signTime: string;
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function clickResponse(fields: ClickFields, error: number, errorNote: string, prepareId?: number) {
  const result: Record<string, unknown> = {
    click_trans_id: Number(fields.clickTransId) || 0,
    merchant_trans_id: fields.merchantTransId,
    error,
    error_note: errorNote
  };
  if (fields.action === "1") {
    result.merchant_confirm_id = (prepareId ?? Number(fields.merchantPrepareId)) || 0;
  } else {
    result.merchant_prepare_id = prepareId ?? 0;
  }
  return jsonResponse(result);
}

function amountInTiyin(amount: string): bigint | null {
  if (!/^\d+(?:\.\d{1,2})?$/.test(amount)) {
    return null;
  }
  const [whole, fraction = ""] = amount.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}

function fieldsFrom(form: URLSearchParams): ClickFields {
  return {
    action: form.get("action") || "",
    amount: form.get("amount") || "",
    clickPaydocId: form.get("click_paydoc_id") || "",
    clickTransId: form.get("click_trans_id") || "",
    error: form.get("error") || "",
    merchantPrepareId: form.get("merchant_prepare_id") || "",
    merchantTransId: form.get("merchant_trans_id") || "",
    serviceId: form.get("service_id") || "",
    signString: form.get("sign_string") || "",
    signTime: form.get("sign_time") || ""
  };
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return jsonResponse({ error: -3, error_note: "Action not found." }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const expectedServiceId = Deno.env.get("CLICK_SERVICE_ID");
  const secretKey = Deno.env.get("CLICK_SECRET_KEY");
  if (!supabaseUrl || !serviceRoleKey || !expectedServiceId || !secretKey) {
    console.error("CLICK callback configuration is incomplete.");
    return jsonResponse({ error: -7, error_note: "Payment service is not configured." }, 503);
  }

  let form: URLSearchParams;
  try {
    form = new URLSearchParams(await request.text());
  } catch (error) {
    console.error("Could not parse the CLICK callback:", error);
    return jsonResponse({ error: -8, error_note: "Error in request from CLICK." });
  }
  const fields = fieldsFrom(form);
  const clickTransId = Number(fields.clickTransId);
  const clickError = Number(fields.error);

  if (
    !/^\d+$/.test(fields.clickTransId) ||
    !Number.isSafeInteger(clickTransId) ||
    !/^\d+$/.test(fields.serviceId) ||
    !fields.merchantTransId ||
    !fields.signTime ||
    !fields.error ||
    !Number.isInteger(clickError)
  ) {
    return clickResponse(fields, -8, "Error in request from CLICK.");
  }
  if (fields.serviceId !== expectedServiceId) {
    return clickResponse(fields, -1, "SIGN CHECK FAILED!");
  }
  if (fields.action !== "0" && fields.action !== "1") {
    return clickResponse(fields, -3, "Action not found.");
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(fields.merchantTransId)) {
    return clickResponse(fields, -5, "User does not exist.");
  }

  const signatureParts = [
    fields.clickTransId,
    fields.serviceId,
    secretKey,
    fields.merchantTransId
  ];
  if (fields.action === "1") {
    signatureParts.push(fields.merchantPrepareId);
  }
  signatureParts.push(fields.amount, fields.action, fields.signTime);
  const signatureBase = signatureParts.join("");
  const expectedSignature = createHash("md5").update(signatureBase, "utf8").digest("hex");
  if (!/^[0-9a-f]{32}$/i.test(fields.signString)) {
    return clickResponse(fields, -1, "SIGN CHECK FAILED!");
  }
  const expectedBytes = Buffer.from(expectedSignature, "hex");
  const providedBytes = Buffer.from(fields.signString, "hex");
  if (expectedBytes.length !== providedBytes.length || !timingSafeEqual(expectedBytes, providedBytes)) {
    return clickResponse(fields, -1, "SIGN CHECK FAILED!");
  }

  const amountTiyin = amountInTiyin(fields.amount);
  if (amountTiyin === null) {
    return clickResponse(fields, -2, "Incorrect parameter amount.");
  }

  try {
    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data: order, error: orderError } = await supabase
      .from("course_payment_orders")
      .select("order_token, merchant_prepare_id, amount_uzs, status, click_trans_id")
      .eq("order_token", fields.merchantTransId)
      .maybeSingle();

    if (orderError) {
      console.error("Could not read the CLICK payment order:", orderError);
      return clickResponse(fields, -7, "Failed to update user.");
    }
    if (!order) {
      return clickResponse(fields, -5, "User does not exist.");
    }
    if (amountTiyin !== BigInt(order.amount_uzs) * 100n) {
      return clickResponse(fields, -2, "Incorrect parameter amount.");
    }
    if (order.status === "paid") {
      return clickResponse(fields, -4, "Already paid.", order.merchant_prepare_id);
    }
    if (order.status === "cancelled") {
      return clickResponse(fields, -9, "Transaction cancelled.", order.merchant_prepare_id);
    }

    if (fields.action === "0") {
      if (clickError !== 0) {
        return clickResponse(fields, -8, "Error in request from CLICK.");
      }
      if (order.click_trans_id && String(order.click_trans_id) !== fields.clickTransId) {
        return clickResponse(fields, -7, "Failed to update user.", order.merchant_prepare_id);
      }

      if (!order.click_trans_id) {
        const now = new Date().toISOString();
        const { data: prepared, error: prepareError } = await supabase
          .from("course_payment_orders")
          .update({
            click_trans_id: fields.clickTransId,
            click_paydoc_id: /^\d+$/.test(fields.clickPaydocId) ? fields.clickPaydocId : null,
            prepared_at: now,
            updated_at: now
          })
          .eq("order_token", fields.merchantTransId)
          .eq("status", "pending")
          .is("click_trans_id", null)
          .select("order_token")
          .maybeSingle();

        if (prepareError) {
          console.error("Could not prepare the CLICK payment:", prepareError);
          return clickResponse(fields, -7, "Failed to update user.", order.merchant_prepare_id);
        }
        if (!prepared) {
          const { data: latestOrder, error: latestError } = await supabase
            .from("course_payment_orders")
            .select("status, click_trans_id")
            .eq("order_token", fields.merchantTransId)
            .maybeSingle();
          if (latestError || !latestOrder || latestOrder.status !== "pending" || String(latestOrder.click_trans_id) !== fields.clickTransId) {
            return clickResponse(fields, -7, "Failed to update user.", order.merchant_prepare_id);
          }
        }
      }

      return clickResponse(fields, 0, "Success", order.merchant_prepare_id);
    }

    if (
      !/^\d+$/.test(fields.merchantPrepareId) ||
      Number(fields.merchantPrepareId) !== order.merchant_prepare_id ||
      String(order.click_trans_id) !== fields.clickTransId
    ) {
      return clickResponse(fields, -6, "Transaction does not exist.", order.merchant_prepare_id);
    }

    if (clickError !== 0) {
      const { error: cancelError } = await supabase
        .from("course_payment_orders")
        .update({ status: "cancelled", updated_at: new Date().toISOString() })
        .eq("order_token", fields.merchantTransId)
        .eq("status", "pending")
        .eq("click_trans_id", fields.clickTransId);
      if (cancelError) {
        console.error("Could not cancel the failed CLICK payment:", cancelError);
        return clickResponse(fields, -7, "Failed to update user.", order.merchant_prepare_id);
      }
      return clickResponse(fields, -9, "Transaction cancelled.", order.merchant_prepare_id);
    }

    const now = new Date().toISOString();
    const { data: paid, error: paymentError } = await supabase
      .from("course_payment_orders")
      .update({
        status: "paid",
        click_paydoc_id: /^\d+$/.test(fields.clickPaydocId) ? fields.clickPaydocId : null,
        paid_at: now,
        updated_at: now
      })
      .eq("order_token", fields.merchantTransId)
      .eq("status", "pending")
      .eq("click_trans_id", fields.clickTransId)
      .select("order_token")
      .maybeSingle();

    if (paymentError) {
      console.error("Could not complete the CLICK payment:", paymentError);
      return clickResponse(fields, -7, "Failed to update user.", order.merchant_prepare_id);
    }
    if (!paid) {
      const { data: latestOrder, error: latestError } = await supabase
        .from("course_payment_orders")
        .select("status")
        .eq("order_token", fields.merchantTransId)
        .maybeSingle();
      if (latestError || latestOrder?.status !== "paid") {
        return clickResponse(fields, -7, "Failed to update user.", order.merchant_prepare_id);
      }
      return clickResponse(fields, -4, "Already paid.", order.merchant_prepare_id);
    }

    return clickResponse(fields, 0, "Success", order.merchant_prepare_id);
  } catch (error) {
    console.error("Unexpected CLICK callback error:", error);
    return clickResponse(fields, -7, "Failed to update user.");
  }
});
