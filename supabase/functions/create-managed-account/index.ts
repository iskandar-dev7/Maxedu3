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
    console.error("Managed account function configuration is incomplete.");
    return jsonResponse({ error: "Hisob yaratish xizmati sozlanmagan." }, 503);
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

  const { data: callerProfile, error: profileError } = await adminClient
    .from("profiles")
    .select("role")
    .eq("id", callerData.user.id)
    .maybeSingle();
  if (profileError) {
    console.error("Could not verify the account administrator:", profileError);
    return jsonResponse({ error: "Admin huquqini tekshirib bo‘lmadi." }, 500);
  }
  if (callerProfile?.role !== "admin") {
    return jsonResponse({ error: "Bu amal faqat admin uchun." }, 403);
  }

  let payload: {
    fullName?: unknown;
    loginId?: unknown;
    password?: unknown;
    email?: unknown;
    phone?: unknown;
    role?: unknown;
    groupId?: unknown;
  };
  try {
    payload = await request.json();
  } catch (error) {
    if (error instanceof SyntaxError) {
      return jsonResponse({ error: "So‘rov ma’lumotlari noto‘g‘ri." }, 400);
    }
    throw error;
  }
  if (!payload || typeof payload !== "object") {
    return jsonResponse({ error: "So‘rov ma’lumotlari noto‘g‘ri." }, 400);
  }

  const fullName = typeof payload.fullName === "string" ? payload.fullName.trim() : "";
  const loginId = typeof payload.loginId === "string" ? payload.loginId.trim().toLowerCase() : "";
  const password = typeof payload.password === "string" ? payload.password : "";
  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const phone = typeof payload.phone === "string" ? payload.phone.trim() : "";
  const role = payload.role === "teacher" ? "teacher" : payload.role === "student" ? "student" : "";
  const groupId = typeof payload.groupId === "string" ? payload.groupId : "";

  if (fullName.length < 2 || fullName.length > 80) {
    return jsonResponse({ error: "Ism 2–80 belgi bo‘lishi kerak." }, 400);
  }
  if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(loginId)) {
    return jsonResponse({ error: "Login ID 3–32 belgi: lotin harfi, raqam, nuqta, tire yoki pastki chiziq." }, 400);
  }
  if (password.length < 8 || password.length > 72) {
    return jsonResponse({ error: "Parol 8–72 belgidan iborat bo‘lishi kerak." }, 400);
  }
  if (!role) {
    return jsonResponse({ error: "Foydalanuvchi turini tanlang." }, 400);
  }
  if (phone.length > 24) {
    return jsonResponse({ error: "Telefon raqami 24 belgidan oshmasligi kerak." }, 400);
  }
  if (email && (
    email.length > 254
    || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  )) {
    return jsonResponse({ error: "Email manzilini tekshiring." }, 400);
  }
  if (role === "student" && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(groupId)) {
    return jsonResponse({ error: "O‘quvchi uchun guruh tanlang." }, 400);
  }
  if (role === "teacher" && groupId) {
    return jsonResponse({ error: "Ustoz hisobiga o‘quvchi guruhi biriktirilmaydi." }, 400);
  }

  let courseId: string | null = null;
  if (role === "student") {
    const { data: group, error: groupError } = await adminClient
      .from("student_groups")
      .select("id, course_id")
      .eq("id", groupId)
      .maybeSingle();
    if (groupError) {
      console.error("Could not verify the selected student group:", groupError);
      return jsonResponse({ error: "Guruhni tekshirib bo‘lmadi." }, 500);
    }
    if (!group) {
      return jsonResponse({ error: "Tanlangan guruh topilmadi." }, 404);
    }
    courseId = group.course_id;
  }

  const authEmail = email || `${loginId}@accounts.maxedu.invalid`;
  const { data: existingLogin, error: existingLoginError } = await adminClient
    .from("profiles")
    .select("id")
    .eq("login_id", loginId)
    .limit(1)
    .maybeSingle();
  if (existingLoginError) {
    console.error("Could not verify the login ID:", existingLoginError);
    return jsonResponse({ error: "Login ID tekshirilmadi." }, 500);
  }
  if (existingLogin) {
    return jsonResponse({ error: "Bu Login ID band." }, 409);
  }
  if (email) {
    const { data: existingEmail, error: existingEmailError } = await adminClient
      .from("profiles")
      .select("id")
      .eq("auth_email", email)
      .limit(1)
      .maybeSingle();
    if (existingEmailError) {
      console.error("Could not verify the account email:", existingEmailError);
      return jsonResponse({ error: "Email tekshirilmadi." }, 500);
    }
    if (existingEmail) {
      return jsonResponse({ error: "Bu email boshqa hisobga biriktirilgan." }, 409);
    }
  }

  const { data: createdAuth, error: createError } = await adminClient.auth.admin.createUser({
    email: authEmail,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName, role }
  });
  if (createError || !createdAuth.user) {
    if (createError?.message.toLowerCase().includes("already")) {
      return jsonResponse({ error: "Bu email yoki login bilan hisob avval yaratilgan." }, 409);
    }
    console.error("Could not create the provisioned Auth account:", createError);
    return jsonResponse({ error: "Hisob yaratilmadi. Login yoki email band bo‘lishi mumkin." }, 500);
  }

  let studentId: string | null = null;
  try {
    const { data: profile, error: updateProfileError } = await adminClient
      .from("profiles")
      .update({
        full_name: fullName,
        role,
        login_id: loginId,
        auth_email: authEmail,
        is_provisioned: true
      })
      .eq("id", createdAuth.user.id)
      .select("account_code")
      .single();
    if (updateProfileError || !profile) {
      throw updateProfileError || new Error("Created profile was not found.");
    }

    if (role === "student" && courseId) {
      const { data: student, error: studentError } = await adminClient
        .from("students")
        .insert({
          full_name: fullName,
          phone: phone || null,
          course_id: courseId,
          auth_user_id: createdAuth.user.id,
          account_code: profile.account_code,
          login_id: loginId
        })
        .select("id")
        .single();
      if (studentError || !student) {
        throw studentError || new Error("Created student record was not returned.");
      }
      studentId = student.id;

      const { error: membershipError } = await adminClient
        .from("student_group_memberships")
        .insert({ student_id: student.id, group_id: groupId });
      if (membershipError) {
        throw membershipError;
      }
    }

    return jsonResponse({
      accountCode: profile.account_code,
      loginId,
      role,
      emailRequiredForOAuth: Boolean(email)
    });
  } catch (error) {
    if (studentId) {
      const { error: cleanupStudentError } = await adminClient
        .from("students")
        .delete()
        .eq("id", studentId);
      if (cleanupStudentError) {
        console.error("Could not roll back the student record:", cleanupStudentError);
      }
    }
    const { error: cleanupAuthError } = await adminClient.auth.admin.deleteUser(createdAuth.user.id);
    if (cleanupAuthError) {
      console.error("Could not roll back the Auth account:", cleanupAuthError);
    }
    console.error("Could not finish provisioning the account:", error);
    return jsonResponse({ error: "Hisob yaratildi, lekin ro‘yxatga qo‘shilmadi. Qayta urinib ko‘rishdan oldin admin bilan bog‘laning." }, 500);
  }
});
