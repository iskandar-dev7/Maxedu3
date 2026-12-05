const authOverlay = document.querySelector("#auth-overlay");
const authLoginCard = document.querySelector("#auth-login-card");
const authAccountCard = document.querySelector("#auth-account-card");
const authLoginPanel = document.querySelector("#auth-login-panel");
const authLoginForm = document.querySelector("#auth-login-form");
const authRegisterForm = document.querySelector("#auth-register-form");
const authLoginTab = document.querySelector("#auth-login-tab");
const authRegisterTab = document.querySelector("#auth-register-tab");
const authLoginStatus = document.querySelector("#auth-login-status");
const authRegisterStatus = document.querySelector("#auth-register-status");
const authSocialStatus = document.querySelector("#auth-social-status");
const authGoogleButton = document.querySelector("#auth-google-button");
const authRegisterSubmit = document.querySelector("#auth-register-submit");
const headerCoinPill = document.querySelector("#header-coin-pill");
const headerCoinBalance = document.querySelector("#header-coin-balance");
const headerAccountButton = document.querySelector("#header-account-button");
const headerAccountLabel = document.querySelector("#header-account-label");
const authAccountEmail = document.querySelector("#auth-account-email");
const authLogoutButton = document.querySelector("#auth-logout");
const authCloseAccountButton = document.querySelector("#auth-close-account");
let signedInUserId = "";
let authRedirectFailed = false;
let provisioningCheck = null;

function showAuthStatus(element, message, isSuccess = false) {
  element.textContent = message;
  element.hidden = false;
  element.classList.toggle("is-success", isSuccess);
}

function clearAuthStatus(element) {
  element.textContent = "";
  element.hidden = true;
  element.classList.remove("is-success");
}

function setAuthMode(mode) {
  const registering = mode === "register";
  authLoginPanel.hidden = registering;
  authRegisterForm.hidden = !registering;
  authLoginTab.classList.toggle("is-active", !registering);
  authRegisterTab.classList.toggle("is-active", registering);
  authLoginTab.setAttribute("aria-selected", String(!registering));
  authRegisterTab.setAttribute("aria-selected", String(registering));
  clearAuthStatus(authLoginStatus);
  clearAuthStatus(authRegisterStatus);
  clearAuthStatus(authSocialStatus);
}

function getAuthErrorMessage(error) {
  if (error && typeof error.message === "string" && error.message) {
    return error.message;
  }
  return "Kutilmagan xatolik yuz berdi.";
}

function setPageInteractionLocked(locked) {
  Array.from(document.body.children).forEach((element) => {
    if (element !== authOverlay && "inert" in element) {
      element.inert = locked;
    }
  });
}

function showAuthGate() {
  authLoginCard.hidden = false;
  authAccountCard.hidden = true;
  authOverlay.classList.remove("is-hidden");
  document.body.classList.add("auth-gate");
  setPageInteractionLocked(true);
}

async function unlockSite(session) {
  const userId = session?.user?.id;
  if (!userId || !window.maxEduSupabase) {
    showAuthGate();
    showAuthStatus(authLoginStatus, "Hisob sessiyasini tekshirib bo‘lmadi. Qayta kiring.");
    return false;
  }

  if (!provisioningCheck || provisioningCheck.userId !== userId) {
    const check = window.maxEduSupabase
      .from("profiles")
      .select("is_provisioned, account_code, login_id, full_name")
      .eq("id", userId)
      .maybeSingle();
    provisioningCheck = { userId, promise: check };
  }

  const { data: profile, error: profileError } = await provisioningCheck.promise;
  if (provisioningCheck?.userId === userId) {
    provisioningCheck = null;
  }
  if (profileError) {
    console.error("Hisob ruxsatini tekshirib bo‘lmadi:", profileError);
    showAuthGate();
    showAuthStatus(authLoginStatus, "Hisobni tasdiqlab bo‘lmadi. Birozdan so‘ng qayta urinib ko‘ring.");
    return false;
  }
  if (!profile?.is_provisioned) {
    showAuthGate();
    showAuthStatus(authLoginStatus, "Bu hisob admin tomonidan yaratilmagan yoki faollashtirilmagan.");
    const { error } = await window.maxEduSupabase.auth.signOut();
    if (error) {
      console.error("Tasdiqlanmagan hisobdan chiqib bo‘lmadi:", error);
    }
    return false;
  }

  signedInUserId = session?.user?.id || "";
  authRedirectFailed = false;
  authOverlay.classList.add("is-hidden");
  document.body.classList.remove("auth-gate");
  setPageInteractionLocked(false);
  authLoginCard.hidden = false;
  authAccountCard.hidden = true;
  headerAccountLabel.textContent = "Hisob";
  authAccountEmail.textContent = profile.login_id
    ? `ID: ${profile.account_code} · Login: ${profile.login_id}`
    : session?.user?.email || "";
  headerAccountButton.setAttribute("aria-label", "Hisobni boshqarish");
  headerCoinPill.hidden = true;
  if (signedInUserId) {
    loadStudentCoinBalance();
    if (activeCourseUuid) {
      loadCourseLearningTasks(activeCourseUuid);
    }
  }
  return true;
}

function showAccountCard(session) {
  authLoginCard.hidden = true;
  authAccountCard.hidden = false;
  authAccountEmail.textContent = session?.user?.email || "";
  authOverlay.classList.remove("is-hidden");
  document.body.classList.add("auth-gate");
  setPageInteractionLocked(true);
}

async function signInWithProvider(provider, providerLabel) {
  if (!window.maxEduSupabase) {
    showAuthStatus(authSocialStatus, "Ijtimoiy tarmoq orqali kirish mavjud emas. Supabase sozlamasini tekshiring.");
    return;
  }
  if (window.location.protocol === "file:") {
    showAuthStatus(authSocialStatus, "Google orqali kirish uchun saytni localhost yoki HTTPS manzilda oching. So‘ng manzilni Supabase Redirect URLs ro‘yxatiga qo‘shing.");
    return;
  }

  clearAuthStatus(authSocialStatus);
  authGoogleButton.disabled = true;

  try {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 10000);
    let providerEnabled;

    try {
      const settingsResponse = await fetch(`${window.MAX_EDU_SUPABASE_URL}/auth/v1/settings`, {
        headers: { apikey: window.MAX_EDU_SUPABASE_PUBLISHABLE_KEY },
        signal: controller.signal
      });
      if (!settingsResponse.ok) {
        throw new Error(`Supabase sozlamalarini tekshirishda HTTP ${settingsResponse.status} xatosi.`);
      }
      const settings = await settingsResponse.json();
      providerEnabled = settings?.external?.[provider] === true;
    } finally {
      window.clearTimeout(timeoutId);
    }

    if (!providerEnabled) {
      showAuthStatus(
        authSocialStatus,
        `${providerLabel} orqali kirish Supabase loyihasida yoqilmagan. Supabase Dashboard > Authentication > Providers bo‘limida provayderni sozlang.`
      );
      return;
    }

    const redirectUrl = new URL(window.location.href);
    redirectUrl.hash = "";
    const { error } = await window.maxEduSupabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: redirectUrl.toString() }
    });

    if (error) {
      const setupHint = /unsupported provider|provider.*not enabled|redirect.?uri|redirect url/i.test(error.message)
        ? " Supabase Dashboard > Authentication > Providers bo‘limida provayderni yoqing va sayt manzilini URL Configuration > Redirect URLs ro‘yxatiga qo‘shing."
        : "";
      showAuthStatus(authSocialStatus, `${providerLabel} orqali kirib bo‘lmadi: ${error.message}.${setupHint}`);
    }
  } catch (error) {
    console.error(`${providerLabel} orqali kirishda xatolik:`, error);
    const detail = error?.name === "AbortError"
      ? "Supabase provayderi holatini tekshirish vaqti tugadi."
      : getAuthErrorMessage(error);
    showAuthStatus(authSocialStatus, `${providerLabel} orqali kirib bo‘lmadi: ${detail}`);
  } finally {
    authGoogleButton.disabled = false;
  }
}

authGoogleButton.addEventListener("click", () => {
  signInWithProvider("google", "Google");
});

authLoginTab.addEventListener("click", () => setAuthMode("login"));
authRegisterTab.addEventListener("click", () => setAuthMode("register"));

authLoginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!window.maxEduSupabase) {
    showAuthStatus(authLoginStatus, "Kirish hozircha mavjud emas. Supabase sozlamasini tekshiring.");
    return;
  }

  const loginId = document.querySelector("#auth-login-id").value.trim().toLowerCase();
  const password = document.querySelector("#auth-login-password").value;
  const submitButton = authLoginForm.querySelector('button[type="submit"]');
  clearAuthStatus(authLoginStatus);
  submitButton.disabled = true;

  try {
    if (loginId.includes("@")) {
      const { data, error } = await window.maxEduSupabase.auth.signInWithPassword({
        email: loginId,
        password
      });
      if (error || !data.session) {
        if (error) {
          console.error("Email orqali kirib bo‘lmadi:", error);
        }
        showAuthStatus(authLoginStatus, "Email yoki parol noto‘g‘ri. Email tasdiqlanganini ham tekshiring.");
        return;
      }
      await unlockSite(data.session);
      return;
    }

    const { data, error } = await window.maxEduSupabase.functions.invoke("sign-in-by-login", {
      body: { loginId, password }
    });

    if (error) {
      console.error("Login ID orqali kirib bo‘lmadi:", error);
      showAuthStatus(authLoginStatus, "Login ID yoki parol noto‘g‘ri, yoki kirish xizmati hozir ishlamayapti.");
      return;
    }
    if (!data?.session?.access_token || !data.session.refresh_token) {
      showAuthStatus(authLoginStatus, "Kirish yakunlanmadi. Login ID va parolni tekshiring.");
      return;
    }
    const { error: sessionError } = await window.maxEduSupabase.auth.setSession({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token
    });
    if (sessionError) {
      throw sessionError;
    }
    await unlockSite(data.session);
  } catch (error) {
    console.error("Supabase hisobiga kirib bo‘lmadi:", error);
    showAuthStatus(authLoginStatus, `Kirishda xatolik: ${getAuthErrorMessage(error)}`);
  } finally {
    submitButton.disabled = false;
  }
});

authRegisterForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearAuthStatus(authRegisterStatus);
  if (!window.maxEduSupabase) {
    showAuthStatus(authRegisterStatus, "Ro‘yxatdan o‘tish hozircha mavjud emas. Birozdan so‘ng qayta urinib ko‘ring.");
    return;
  }

  const fullName = document.querySelector("#auth-register-name").value.trim();
  const email = document.querySelector("#auth-register-email").value.trim().toLowerCase();
  const password = document.querySelector("#auth-register-password").value;
  const confirmPassword = document.querySelector("#auth-register-password-confirm").value;
  if (fullName.length < 2 || fullName.length > 80) {
    showAuthStatus(authRegisterStatus, "Ism 2–80 belgidan iborat bo‘lishi kerak.");
    return;
  }
  if (password !== confirmPassword) {
    showAuthStatus(authRegisterStatus, "Parollar bir xil emas.");
    return;
  }

  authRegisterSubmit.disabled = true;
  try {
    const { data, error } = await window.maxEduSupabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
          role: "student",
          registration_source: "public"
        }
      }
    });
    if (error) {
      console.error("Ro‘yxatdan o‘tib bo‘lmadi:", error);
      let message = "Hisob yaratilmadi. Email va parolni tekshirib, qayta urinib ko‘ring.";
      if (/already registered|already exists/i.test(error.message)) {
        message = "Bu email bilan hisob mavjud. Kirish bo‘limidan foydalaning.";
      } else if (/signups?.*(not allowed|disabled)/i.test(error.message)) {
        message = "Ro‘yxatdan o‘tish hozircha o‘chiq. Admin Supabase Auth sozlamasidan ruxsat berishi kerak.";
      }
      showAuthStatus(authRegisterStatus, message);
      return;
    }
    if (!data?.user) {
      showAuthStatus(authRegisterStatus, "Hisob yaratish tasdiqlanmadi. Qayta urinib ko‘ring.");
      return;
    }

    authRegisterForm.reset();
    if (data.session) {
      const unlocked = await unlockSite(data.session);
      if (!unlocked) {
        showAuthStatus(authRegisterStatus, "Hisob yaratildi, ammo unga kirishni tasdiqlab bo‘lmadi. Qayta kirib ko‘ring.");
      }
      return;
    }

    showAuthStatus(
      authRegisterStatus,
      "Hisob yaratildi. Emailingizga kelgan tasdiqlash havolasini ochib, so‘ng email va parol bilan kiring.",
      true
    );
  } catch (error) {
    console.error("Ro‘yxatdan o‘tishda tarmoq xatosi:", error);
    showAuthStatus(authRegisterStatus, "Ulanishda muammo yuz berdi. Internetni tekshirib, qayta urinib ko‘ring.");
  } finally {
    authRegisterSubmit.disabled = false;
  }
});

headerAccountButton.addEventListener("click", async () => {
  if (!window.maxEduSupabase) {
    showAuthGate();
    return;
  }
  try {
    const { data, error } = await window.maxEduSupabase.auth.getSession();
    if (error) throw error;
    if (data.session) {
      showAccountCard(data.session);
    } else {
      showAuthGate();
    }
  } catch (error) {
    console.error("Supabase hisob holatini tekshirib bo‘lmadi:", error);
    showAuthGate();
    showAuthStatus(authLoginStatus, `Hisob holatini tekshirib bo‘lmadi: ${getAuthErrorMessage(error)}`);
  }
});

authCloseAccountButton.addEventListener("click", () => {
  authRedirectFailed = false;
  authOverlay.classList.add("is-hidden");
  document.body.classList.remove("auth-gate");
  setPageInteractionLocked(false);
});

authLogoutButton.addEventListener("click", async () => {
  authLogoutButton.disabled = true;
  try {
    const { error } = await window.maxEduSupabase.auth.signOut();
    if (error) {
      showAuthStatus(authLoginStatus, `Hisobdan chiqib bo‘lmadi: ${error.message}`);
      authAccountCard.hidden = true;
      authLoginCard.hidden = false;
      return;
    }

    headerAccountLabel.textContent = "Kirish";
    headerAccountButton.setAttribute("aria-label", "Hisobga kirish yoki hisob yaratish");
    signedInUserId = "";
    showAuthGate();
  } catch (error) {
    console.error("Supabase hisobidan chiqib bo‘lmadi:", error);
    showAuthStatus(authLoginStatus, `Hisobdan chiqishda xatolik: ${getAuthErrorMessage(error)}`);
  } finally {
    authLogoutButton.disabled = false;
  }
});

async function initializeAuthGate() {
  if (!window.maxEduSupabase) {
    showAuthGate();
    showAuthStatus(authLoginStatus, "Kirish xizmati sozlanmagan. Admin bilan bog‘laning.");
    return;
  }

  try {
    const { data, error } = await window.maxEduSupabase.auth.getSession();
    if (error) throw error;
    if (data.session) {
      await unlockSite(data.session);
    } else {
      showAuthGate();
    }
  } catch (error) {
    console.error("Supabase sessiyasini tekshirib bo‘lmadi:", error);
    showAuthGate();
    showAuthStatus(authLoginStatus, "Sessiyani tekshirib bo‘lmadi. Qayta urinib ko‘ring.");
  }

  const redirectUrl = new URL(window.location.href);
  const queryParams = redirectUrl.searchParams;
  const hashParams = new URLSearchParams(redirectUrl.hash.slice(1));
  const oauthError = queryParams.get("error_description")
    || hashParams.get("error_description")
    || queryParams.get("error")
    || hashParams.get("error");

  if (oauthError) {
    authRedirectFailed = true;
    for (const params of [queryParams, hashParams]) {
      params.delete("error");
      params.delete("error_code");
      params.delete("error_description");
    }
    redirectUrl.search = queryParams.toString() ? `?${queryParams.toString()}` : "";
    redirectUrl.hash = hashParams.toString() ? `#${hashParams.toString()}` : "";
    window.history.replaceState(window.history.state, "", redirectUrl.toString());
    showAuthGate();
    showAuthStatus(authSocialStatus, `Ijtimoiy tarmoq orqali kirish yakunlanmadi: ${oauthError}`);
  }

  window.maxEduSupabase.auth.onAuthStateChange((_event, session) => {
    if (session) {
      window.setTimeout(() => {
        unlockSite(session);
      }, 0);
    } else {
      headerAccountLabel.textContent = "Kirish";
      signedInUserId = "";
      headerCoinPill.hidden = true;
      if (authRedirectFailed) {
        return;
      }
      showAuthGate();
    }
  });
}

const menuToggle = document.querySelector(".menu-toggle");
const navigation = document.querySelector("#primary-navigation");

if (menuToggle && navigation) {
  const closeMenu = () => {
    menuToggle.setAttribute("aria-expanded", "false");
    menuToggle.setAttribute("aria-label", "Menyuni ochish");
    navigation.classList.remove("is-open");
  };

  menuToggle.addEventListener("click", () => {
    const isExpanded = menuToggle.getAttribute("aria-expanded") === "true";
    menuToggle.setAttribute("aria-expanded", String(!isExpanded));
    menuToggle.setAttribute("aria-label", isExpanded ? "Menyuni ochish" : "Menyuni yopish");
    navigation.classList.toggle("is-open", !isExpanded);
  });

  navigation.addEventListener("click", (event) => {
    if (event.target instanceof HTMLAnchorElement) {
      closeMenu();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeMenu();
    }
  });
}

const categoryFilters = Array.from(document.querySelectorAll(".category-filter"));
const courseCards = Array.from(document.querySelectorAll(".course-card"));
const courseDataStatus = document.querySelector("#course-data-status");
const headerSearch = document.querySelector("#header-search");
const searchInput = document.querySelector("#course-search");
const searchToggle = document.querySelector(".search-toggle");
const searchPanel = document.querySelector("#search-results");
const searchResults = document.querySelector(".search-results");
const searchEmpty = document.querySelector(".search-empty");
const coursesSection = document.querySelector(".courses-section");
const reviewsSection = document.querySelector("#fikrlar");
const reviewForm = document.querySelector("#review-form");
const reviewNameInput = document.querySelector("#review-name");
const reviewRatingInput = document.querySelector("#review-rating");
const reviewMessageInput = document.querySelector("#review-message");
const reviewStatus = document.querySelector("#review-status");
const reviewsStatus = document.querySelector("#reviews-status");
const reviewsList = document.querySelector("#reviews-list");
const reviewsEmpty = document.querySelector("#reviews-empty");
const courseDetail = document.querySelector("#course-detail");
const detailTitle = document.querySelector("#detail-title");
const detailCategory = document.querySelector("#detail-category");
const detailDescription = document.querySelector("#detail-description");
const detailBack = document.querySelector("#detail-back");
const coursePriceLabel = document.querySelector("#course-price");
const coursePaymentForm = document.querySelector("#course-payment-form");
const paymentStudentName = document.querySelector("#payment-student-name");
const paymentStudentPhone = document.querySelector("#payment-student-phone");
const coursePaymentButton = document.querySelector("#course-payment-button");
const coursePaymentStatus = document.querySelector("#course-payment-status");
const clickPaymentReturn = document.querySelector("#click-payment-return");
const learningTaskList = document.querySelector("#learning-task-list");
const learningTasksStatus = document.querySelector("#learning-tasks-status");
const learningCoinBalanceBox = document.querySelector("#learning-coin-balance");
const learningCoinTotal = document.querySelector("#learning-coin-total");
const addTeacherToggle = document.querySelector("#add-teacher-toggle");
const teacherForm = document.querySelector("#teacher-form");
const teacherNameInput = document.querySelector("#teacher-name");
const teacherDescriptionInput = document.querySelector("#teacher-description");
const teacherPhotoInput = document.querySelector("#teacher-photo");
const cancelTeacherButton = document.querySelector("#cancel-teacher");
const teacherStatus = document.querySelector("#teacher-status");
const teacherList = document.querySelector("#teacher-list");
const noTeachers = document.querySelector("#no-teachers");
const courseSlugAliases = {
  "math-base": ["matematika"],
  "english-base": ["ingliz-tili"],
  "biology-base": ["biologiya"],
  "russian-base": ["rus-tili"],
  "preschool-base": ["pochemuchka-ru", "pochemuchka-uz"]
};
const courseTitleAliases = {
  matematika: ["matematika"],
  "ingliz tili": ["ingliz-tili"],
  biologiya: ["biologiya"],
  "rus tili": ["rus-tili"],
  "maktabgacha tayyorlov": ["pochemuchka-ru", "pochemuchka-uz"],
  почемучка: ["pochemuchka-ru", "pochemuchka-uz"]
};
const validIconClasses = new Set([
  "math-icon",
  "english-icon",
  "biology-icon",
  "russian-icon",
  "preschool-icon"
]);
let activeCourseCard = null;
let activeCourseUuid = "";
let activeCoursePriceUzs = 350000;
let nextTeacherSortOrder = 0;
let isAdmin = false;

courseCards.forEach((card) => {
  card.dataset.published = "true";
  card.dataset.ready = "true";
  card.dataset.coursePriceUzs = "350000";
});

function showCourseStatus(message, isError) {
  courseDataStatus.textContent = message;
  courseDataStatus.classList.toggle("is-error", isError);
}

function showTeacherStatus(message, isError) {
  teacherStatus.textContent = message;
  teacherStatus.classList.toggle("is-error", isError);
}

function showReviewStatus(message, isError) {
  reviewStatus.textContent = message;
  reviewStatus.classList.toggle("is-error", isError);
}

function showReviewsStatus(message, isError) {
  reviewsStatus.textContent = message;
  reviewsStatus.classList.toggle("is-error", isError);
}

function showCoursePaymentStatus(message, isError) {
  coursePaymentStatus.textContent = message;
  coursePaymentStatus.classList.toggle("is-error", isError);
}

function formatPrice(amount) {
  return String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

async function loadSiteContent() {
  if (!window.maxEduSupabase) {
    return;
  }

  let result;
  try {
    result = await window.maxEduSupabase
      .from("site_content")
      .select("content_key, content_value");
  } catch (error) {
    console.error("Landing sahifa matnlarini yuklab bo‘lmadi:", error);
    return;
  }

  if (result.error) {
    console.error("Landing sahifa matnlarini yuklab bo‘lmadi:", result.error);
    return;
  }

  const content = new Map(result.data.map((entry) => [entry.content_key, entry.content_value]));
  document.querySelectorAll("[data-site-content]").forEach((element) => {
    const value = content.get(element.dataset.siteContent);
    if (typeof value === "string") {
      element.textContent = value;
    }
  });
}

function showLearningStatus(message, isError = false) {
  learningTasksStatus.textContent = message;
  learningTasksStatus.classList.toggle("is-error", isError);
}

async function loadStudentCoinBalance() {
  if (!window.maxEduSupabase || !signedInUserId) {
    headerCoinPill.hidden = true;
    learningCoinBalanceBox.hidden = true;
    return 0;
  }

  let result;
  try {
    result = await window.maxEduSupabase
      .from("student_coin_transactions")
      .select("amount")
      .eq("user_id", signedInUserId);
  } catch (error) {
    console.error("Coin balansini yuklab bo‘lmadi:", error);
    headerCoinPill.hidden = true;
    learningCoinBalanceBox.hidden = true;
    return 0;
  }
  if (result.error) {
    console.error("Coin balansini yuklab bo‘lmadi:", result.error);
    headerCoinPill.hidden = true;
    learningCoinBalanceBox.hidden = true;
    return 0;
  }

  const balance = result.data.reduce((total, transaction) => total + transaction.amount, 0);
  headerCoinBalance.textContent = String(balance);
  learningCoinTotal.textContent = String(balance);
  headerCoinPill.hidden = false;
  learningCoinBalanceBox.hidden = false;
  return balance;
}

function makeSignInPrompt() {
  const prompt = document.createElement("div");
  const message = document.createElement("p");
  const button = document.createElement("button");

  message.textContent = "Testlar va coin balansini ko‘rish uchun hisobga kiring.";
  button.className = "learning-task-action";
  button.type = "button";
  button.textContent = "Kirish";
  button.addEventListener("click", showAuthGate);
  prompt.append(message, button);
  return prompt;
}

function setTaskResult(element, message, isError = false) {
  element.textContent = message;
  element.classList.toggle("is-error", isError);
}

function renderHomeworkForm(task, card, previousSubmission) {
  const status = document.createElement("p");
  status.className = "learning-task-result";

  if (previousSubmission?.status === "pending") {
    status.textContent = "Uy vazifangiz yuborildi va tekshiruvni kutmoqda.";
    card.append(status);
    return;
  }
  if (previousSubmission?.status === "approved") {
    status.textContent = `Uy vazifangiz tasdiqlandi. ${task.coin_reward} coin berildi.`;
    card.append(status);
    return;
  }
  if (previousSubmission?.status === "rejected") {
    status.textContent = previousSubmission.feedback
      ? `Qayta ishlash kerak: ${previousSubmission.feedback}`
      : "Javob qayta ishlash uchun yuborildi. Tuzatib, yana topshirishingiz mumkin.";
    status.classList.add("learning-review-feedback");
    card.append(status);
  }

  const form = document.createElement("form");
  const label = document.createElement("label");
  const answer = document.createElement("textarea");
  const submit = document.createElement("button");
  const result = document.createElement("p");

  form.className = "learning-homework-form";
  label.textContent = "Javobingiz";
  answer.minLength = 10;
  answer.maxLength = 5000;
  answer.required = true;
  answer.placeholder = "Uy vazifangizni shu yerga yozing...";
  label.append(answer);
  submit.className = "learning-submit-button";
  submit.type = "submit";
  submit.textContent = "Tekshiruvga yuborish";
  result.className = "learning-task-result";
  result.hidden = true;
  form.append(label, submit, result);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const text = answer.value.trim();
    if (text.length < 10 || text.length > 5000) {
      answer.focus();
      return;
    }

    submit.disabled = true;
    let response;
    try {
      response = await window.maxEduSupabase.rpc("submit_homework", {
        p_task_id: task.id,
        p_answer: text
      });
    } catch (error) {
      console.error("Uy vazifasini yuborib bo‘lmadi:", error);
      setTaskResult(result, "Uy vazifasini yuborishda tarmoq xatosi yuz berdi.", true);
      result.hidden = false;
      submit.disabled = false;
      return;
    }
    submit.disabled = false;
    if (response.error) {
      console.error("Uy vazifasini yuborib bo‘lmadi:", response.error);
      setTaskResult(result, `Yuborilmadi: ${response.error.message}`, true);
      result.hidden = false;
      return;
    }

    answer.disabled = true;
    submit.hidden = true;
    setTaskResult(result, "Uy vazifangiz tekshiruvga yuborildi. Tasdiqlangach coin olasiz.");
    result.hidden = false;
  });
  card.append(form);
}

function renderQuizForm(task, questions, card, hasEarnedCoins) {
  const form = document.createElement("form");
  const result = document.createElement("p");
  let rewardAlreadyEarned = hasEarnedCoins;
  form.className = "learning-quiz-form";
  result.className = "learning-task-result";
  result.hidden = true;

  questions.forEach((question, questionIndex) => {
    const fieldset = document.createElement("fieldset");
    const legend = document.createElement("legend");
    fieldset.className = "learning-question";
    legend.textContent = `${questionIndex + 1}. ${question.prompt}`;
    fieldset.append(legend);

    question.options.forEach((option, optionIndex) => {
      const label = document.createElement("label");
      const radio = document.createElement("input");
      const text = document.createElement("span");
      label.className = "learning-answer-option";
      radio.type = "radio";
      radio.name = `answer-${question.id}`;
      radio.value = String(optionIndex + 1);
      radio.required = true;
      text.textContent = option;
      radio.addEventListener("change", () => {
        fieldset.querySelectorAll(".learning-answer-option").forEach((optionLabel) => {
          optionLabel.classList.remove("is-selected");
        });
        label.classList.add("is-selected");
      });
      label.append(radio, text);
      fieldset.append(label);
    });
    form.append(fieldset);
  });

  const submit = document.createElement("button");
  submit.className = "learning-submit-button";
  submit.type = "submit";
  submit.textContent = "Javoblarni tekshirish";
  form.append(submit, result);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) {
      return;
    }

    const answers = questions.map((question) => ({
      question_id: question.id,
      option: Number(form.querySelector(`input[name="answer-${question.id}"]:checked`).value)
    }));
    submit.disabled = true;
    let response;
    try {
      response = await window.maxEduSupabase.rpc("submit_learning_quiz", {
        p_task_id: task.id,
        p_answers: answers
      });
    } catch (error) {
      console.error("Test javoblarini tekshirib bo‘lmadi:", error);
      setTaskResult(result, "Testni yuborishda tarmoq xatosi yuz berdi.", true);
      result.hidden = false;
      submit.disabled = false;
      return;
    }
    submit.disabled = false;

    if (response.error) {
      console.error("Test javoblarini tekshirib bo‘lmadi:", response.error);
      setTaskResult(result, `Testni yuborib bo‘lmadi: ${response.error.message}`, true);
      result.hidden = false;
      return;
    }

    const outcome = response.data;
    let rewardMessage = "70% dan kam natija uchun coin berilmaydi. Yana urinib ko‘ring.";
    if (outcome.coins_awarded > 0) {
      rewardMessage = `Ajoyib! +${outcome.coins_awarded} coin oldingiz.`;
      rewardAlreadyEarned = true;
    } else if (outcome.score_percent >= 70 && rewardAlreadyEarned) {
      rewardMessage = "Bu test uchun coin mukofotini avval olgansiz.";
    }
    setTaskResult(
      result,
      `Natija: ${outcome.correct_answers}/${outcome.total_questions} (${outcome.score_percent}%). ${rewardMessage}`
    );
    result.hidden = false;
    await loadStudentCoinBalance();
  });
  card.append(form);
}

async function startQuiz(task, card, hasEarnedCoins) {
  const button = card.querySelector(".learning-task-action");
  button.disabled = true;
  let result;
  try {
    result = await window.maxEduSupabase
      .from("learning_questions")
      .select("id, prompt, options, sort_order")
      .eq("task_id", task.id)
      .order("sort_order");
  } catch (error) {
    console.error("Test savollarini yuklab bo‘lmadi:", error);
    showLearningStatus("Test savollarini yuklashda xatolik yuz berdi.", true);
    button.disabled = false;
    return;
  }

  if (result.error) {
    console.error("Test savollarini yuklab bo‘lmadi:", result.error);
    showLearningStatus(`Test savollarini yuklab bo‘lmadi: ${result.error.message}`, true);
    button.disabled = false;
    return;
  }
  if (result.data.length === 0) {
    showLearningStatus("Bu testda savollar yo‘q. Administratorga xabar bering.", true);
    button.disabled = false;
    return;
  }

  button.remove();
  renderQuizForm(task, result.data, card, hasEarnedCoins);
}

function renderLearningTask(task, submission, quizRewardEarned) {
  const card = document.createElement("article");
  const header = document.createElement("div");
  const copy = document.createElement("div");
  const tag = document.createElement("span");
  const title = document.createElement("h3");
  const description = document.createElement("p");
  const reward = document.createElement("span");
  const action = document.createElement("button");

  card.className = "learning-task-card";
  header.className = "learning-task-card-header";
  copy.className = "learning-task-copy";
  tag.className = "learning-task-tag";
  tag.textContent = task.task_type === "quiz" ? "Interaktiv test" : "Uy vazifasi";
  title.textContent = task.title;
  description.textContent = task.description;
  reward.className = "learning-task-reward";
  reward.textContent = `● ${task.coin_reward} coin`;
  copy.append(tag, title, description);
  header.append(copy, reward);
  card.append(header);

  if (task.task_type === "quiz") {
    action.className = "learning-task-action";
    action.type = "button";
    action.textContent = "Testni boshlash";
    action.addEventListener("click", () => startQuiz(task, card, quizRewardEarned));
    card.append(action);
    if (quizRewardEarned) {
      const note = document.createElement("p");
      note.className = "learning-task-result";
      note.textContent = "Bu test uchun coin mukofotini olgansiz. Qayta mashq qilishingiz mumkin.";
      card.append(note);
    }
  } else {
    renderHomeworkForm(task, card, submission);
  }
  return card;
}

async function loadCourseLearningTasks(courseUuid) {
  learningTaskList.replaceChildren();
  learningCoinBalanceBox.hidden = !signedInUserId;
  if (!courseUuid) {
    showLearningStatus("Bu fan Supabase bilan bog‘lanmagan. Administrator kurs jadvalini tekshirsin.", true);
    return;
  }
  if (!window.maxEduSupabase || !signedInUserId) {
    showLearningStatus("Vazifalarni yechish va coin yig‘ish uchun avval hisobga kiring.");
    learningTaskList.append(makeSignInPrompt());
    return;
  }

  showLearningStatus("Darslar yuklanmoqda…");
  let taskResult;
  try {
    taskResult = await window.maxEduSupabase
      .from("learning_tasks")
      .select("id, task_type, title, description, coin_reward")
      .eq("course_id", courseUuid)
      .eq("is_published", true)
      .order("sort_order");
  } catch (error) {
    console.error("Fan vazifalarini yuklab bo‘lmadi:", error);
    showLearningStatus("Vazifalarni yuklashda tarmoq xatosi yuz berdi.", true);
    return;
  }

  if (taskResult.error) {
    console.error("Fan vazifalarini yuklab bo‘lmadi:", taskResult.error);
    showLearningStatus(
      taskResult.error.code === "PGRST205"
        ? "Darslar bazasi sozlanmagan. Administrator Supabase’da supabase-schema.sql faylini ishga tushirsin."
        : `Vazifalarni yuklab bo‘lmadi: ${taskResult.error.message}`,
      true
    );
    return;
  }
  const tasks = taskResult.data;

  const taskIds = tasks.map((task) => task.id);
  let submissions = [];
  let earnedRewards = [];
  if (taskIds.length > 0) {
    let submissionResult;
    let rewardResult;
    try {
      [submissionResult, rewardResult] = await Promise.all([
        window.maxEduSupabase
          .from("homework_submissions")
          .select("task_id, status, feedback")
          .eq("user_id", signedInUserId)
          .in("task_id", taskIds),
        window.maxEduSupabase
          .from("student_coin_transactions")
          .select("task_id, reason")
          .eq("user_id", signedInUserId)
          .in("task_id", taskIds)
      ]);
    } catch (error) {
      console.error("O‘quvchi vazifa holatini yuklab bo‘lmadi:", error);
      showLearningStatus("Vazifa holatini yuklashda tarmoq xatosi yuz berdi.", true);
      return;
    }

    if (submissionResult.error || rewardResult.error) {
      const error = submissionResult.error || rewardResult.error;
      console.error("O‘quvchi vazifa holatini yuklab bo‘lmadi:", error);
      showLearningStatus(`Vazifa holatini yuklab bo‘lmadi: ${error.message}`, true);
      return;
    }
    submissions = submissionResult.data;
    earnedRewards = rewardResult.data;
  }

  await loadStudentCoinBalance();
  const submissionByTask = new Map(submissions.map((submission) => [submission.task_id, submission]));
  const rewardedQuizIds = new Set(
    earnedRewards.filter((reward) => reward.reason === "quiz_pass").map((reward) => reward.task_id)
  );
  tasks.forEach((task) => {
    learningTaskList.append(
      renderLearningTask(task, submissionByTask.get(task.id), rewardedQuizIds.has(task.id))
    );
  });
  showLearningStatus(tasks.length ? "" : "Bu fan uchun hozircha dars yoki uy vazifasi qo‘shilmagan.");
}

function renderPublicReviews(reviews) {
  reviewsList.replaceChildren();
  reviewsEmpty.hidden = reviews.length > 0;

  reviews.forEach((review) => {
    const card = document.createElement("article");
    const header = document.createElement("div");
    const authorWrap = document.createElement("div");
    const name = document.createElement("h4");
    const date = document.createElement("time");
    const stars = document.createElement("span");
    const message = document.createElement("p");
    const rating = Number(review.rating);
    const createdAt = new Date(review.created_at);

    card.className = "review-card";
    header.className = "review-card-header";
    name.className = "review-name";
    name.textContent = review.author_name;
    date.className = "review-date";
    if (!Number.isNaN(createdAt.getTime())) {
      date.dateTime = createdAt.toISOString();
      date.textContent = createdAt.toLocaleDateString("uz-UZ");
    }
    stars.className = "review-stars";
    stars.textContent = `${"★".repeat(rating)}${"☆".repeat(5 - rating)}`;
    stars.setAttribute("aria-label", `${rating} yulduz 5 dan`);
    message.className = "review-message";
    message.textContent = review.message;
    authorWrap.append(name, date);
    header.append(authorWrap, stars);
    card.append(header, message);
    reviewsList.append(card);
  });
}

async function loadPublicReviews() {
  if (!window.maxEduSupabase) {
    showReviewsStatus("Fikrlar bo‘limi ma’lumotlar bazasi sozlangach ishlaydi.", false);
    return;
  }

  let result;
  try {
    result = await window.maxEduSupabase
      .from("reviews")
      .select("author_name, rating, message, created_at")
      .eq("is_approved", true)
      .order("created_at", { ascending: false })
      .limit(6);
  } catch (error) {
    console.error("Tasdiqlangan fikrlarni yuklab bo‘lmadi:", error);
    showReviewsStatus("Fikrlarni yuklashda muammo yuz berdi. Keyinroq qayta urinib ko‘ring.", true);
    return;
  }

  if (result.error) {
    if (result.error.code === "PGRST205") {
      showReviewsStatus(
        "Fikrlar bo‘limi sozlanmagan. Administrator Supabase SQL Editor’da supabase-schema.sql faylini bajarishi kerak.",
        false
      );
      return;
    }

    console.error("Tasdiqlangan fikrlarni yuklab bo‘lmadi:", result.error);
    showReviewsStatus("Fikrlarni yuklashda muammo yuz berdi. Keyinroq qayta urinib ko‘ring.", true);
    return;
  }

  showReviewsStatus("", false);
  renderPublicReviews(result.data || []);
}

function showDefaultCourses() {
  courseCards.forEach((card) => {
    card.dataset.published = "true";
    card.dataset.ready = "true";
    card.setAttribute("aria-disabled", "false");
    card.tabIndex = 0;
  });
  searchInput.disabled = false;
  searchToggle.disabled = false;
  applyCourseFilter(document.querySelector(".category-filter.is-selected").dataset.filter);
  updateSearchResults();
}

function applyCourseFilter(selectedCategory) {
  courseCards.forEach((card) => {
    card.hidden =
      card.dataset.published !== "true" ||
      (selectedCategory !== "all" && card.dataset.category !== selectedCategory);
  });
}

categoryFilters.forEach((filter) => {
  filter.addEventListener("click", () => {
    const selectedCategory = filter.dataset.filter;

    categoryFilters.forEach((button) => {
      const isSelected = button === filter;
      button.classList.toggle("is-selected", isSelected);
      button.setAttribute("aria-pressed", String(isSelected));
    });

    applyCourseFilter(selectedCategory);
  });
});

function makeSearchEntries() {
  const imageStyles = {
    "math-icon": ["#eff3ff", "#315efb"],
    "english-icon": ["#fff5e9", "#ed8a24"],
    "biology-icon": ["#eaf8f1", "#24976a"],
    "russian-icon": ["#f4edff", "#8a54d6"],
    "preschool-icon": ["#fff0f4", "#e85c83"]
  };

  return courseCards.map((card) => {
    const title = card.querySelector("h2").textContent.trim();
    const category = card.querySelector(".course-category").textContent.trim();
    const iconElement = card.querySelector(".course-icon");
    const icon = iconElement.textContent.trim().replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&apos;"
    })[character]);
    const iconClass = Array.from(iconElement.classList).find((name) => validIconClasses.has(name));
    const imageStyle = imageStyles[iconClass];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${imageStyle[0]}"/><text x="32" y="42" text-anchor="middle" font-family="Arial,sans-serif" font-size="${icon.length > 1 ? 20 : 32}" font-weight="700" fill="${imageStyle[1]}">${icon}</text></svg>`;
    const item = document.createElement("li");
    const button = document.createElement("button");
    const image = document.createElement("img");
    const copy = document.createElement("span");
    const name = document.createElement("span");
    const categoryName = document.createElement("span");

    button.className = "search-result";
    button.type = "button";
    image.className = "search-result-image";
    image.src = `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
    image.alt = "";
    copy.className = "search-result-copy";
    name.className = "search-result-name";
    name.textContent = title;
    categoryName.className = "search-result-category";
    categoryName.textContent = category;
    copy.append(name, categoryName);
    button.append(image, copy);
    item.append(button);
    searchResults.append(item);

    button.addEventListener("click", () => {
      if (card.dataset.ready !== "true") {
        return;
      }

      document.querySelector('.category-filter[data-filter="all"]').click();
      closeSearch();
      openCourseDetails(card);
    });

    return { card, item, name, categoryName };
  });
}

const searchEntries = makeSearchEntries();

function updateSearchResults() {
  const query = searchInput.value.trim().toLocaleLowerCase();
  let visibleCount = 0;

  searchEntries.forEach(({ card, item, name, categoryName }) => {
    const matches =
      card.dataset.published === "true" &&
      `${name.textContent} ${categoryName.textContent}`.toLocaleLowerCase().includes(query);
    item.hidden = !matches;
    if (matches) {
      visibleCount += 1;
    }
  });

  searchEmpty.hidden = visibleCount > 0;
}

function openSearch() {
  headerSearch.classList.add("is-open");
  searchPanel.hidden = false;
  searchInput.setAttribute("aria-expanded", "true");
  searchToggle.setAttribute("aria-expanded", "true");
  updateSearchResults();
}

function closeSearch() {
  headerSearch.classList.remove("is-open");
  searchPanel.hidden = true;
  searchInput.setAttribute("aria-expanded", "false");
  searchToggle.setAttribute("aria-expanded", "false");
  searchInput.blur();
}

searchInput.addEventListener("focus", openSearch);
searchInput.addEventListener("input", updateSearchResults);
searchToggle.addEventListener("click", () => {
  const isOpen = headerSearch.classList.contains("is-open");
  if (isOpen && window.matchMedia("(max-width: 720px)").matches) {
    closeSearch();
    return;
  }

  openSearch();
  searchInput.focus();
});

document.addEventListener("click", (event) => {
  if (!headerSearch.contains(event.target)) {
    closeSearch();
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && headerSearch.classList.contains("is-open")) {
    closeSearch();
    searchToggle.focus();
  }
});

async function checkAdminRole() {
  const client = window.maxEduSupabase;
  const { data, error } = await client.auth.getSession();
  if (error) {
    console.error("Supabase Auth foydalanuvchisini tekshirib bo‘lmadi:", error);
    return;
  }

  if (!data.session) {
    return;
  }

  const { data: profile, error: profileError } = await client
    .from("profiles")
    .select("role")
    .eq("id", data.session.user.id)
    .maybeSingle();

  if (profileError) {
    console.error("Admin rolini tekshirib bo‘lmadi:", profileError);
    return;
  }

  isAdmin = profile?.role === "admin";
  addTeacherToggle.hidden = !isAdmin;
}

async function loadPublishedCourses() {
  if (!window.maxEduSupabase) {
    showDefaultCourses();
    showCourseStatus("Barcha fanlar standart ro‘yxatdan ko‘rsatildi.", false);
    return;
  }

  showCourseStatus("Fanlar yuklanmoqda…", false);

  let result;
  try {
    result = await window.maxEduSupabase
      .from("courses")
      .select("id, slug, title, price_uzs")
      .eq("is_published", true)
      .order("sort_order");
  } catch (error) {
    console.error("Fanlarni Supabase’dan yuklab bo‘lmadi:", error);
    showDefaultCourses();
    showCourseStatus("Barcha fanlar standart ro‘yxatdan ko‘rsatildi.", false);
    return;
  }

  if (result.error) {
    console.error("Fanlarni Supabase’dan yuklab bo‘lmadi:", result.error);
    showDefaultCourses();
    showCourseStatus("Barcha fanlar standart ro‘yxatdan ko‘rsatildi.", false);
    return;
  }

  const coursesBySlug = new Map();
  result.data.forEach((course) => {
    coursesBySlug.set(course.slug, course);
    (courseSlugAliases[course.slug] || []).forEach((slug) => coursesBySlug.set(slug, course));
    const title = String(course.title || "").trim().toLocaleLowerCase();
    (courseTitleAliases[title] || []).forEach((slug) => coursesBySlug.set(slug, course));
  });

  courseCards.forEach((card) => {
    const course = coursesBySlug.get(card.dataset.courseId);
    if (!course) {
      return;
    }

    card.dataset.courseUuid = course.id;
    card.dataset.coursePriceUzs = String(Number(course.price_uzs) || 350000);
  });

  showDefaultCourses();
  if (result.data.length === 0) {
    showCourseStatus("Barcha fanlar standart ro‘yxatdan ko‘rsatildi.", false);
    return;
  }

  applyCourseFilter(document.querySelector(".category-filter.is-selected").dataset.filter);
  updateSearchResults();
  showCourseStatus("", false);

  try {
    await checkAdminRole();
  } catch (error) {
    console.error("Admin rolini tekshirishda xato:", error);
  }
}

async function loadTeachers(courseUuid) {
  teacherList.replaceChildren();
  noTeachers.hidden = true;
  showTeacherStatus("Ustozlar yuklanmoqda…", false);

  let result;
  try {
    result = await window.maxEduSupabase
      .from("teachers")
      .select("id, full_name, description, photo_url")
      .eq("course_id", courseUuid)
      .eq("is_active", true)
      .order("sort_order");
  } catch (error) {
    console.error("Ustozlarni Supabase’dan yuklab bo‘lmadi:", error);
    showTeacherStatus("Ustozlarni yuklashda tarmoq xatosi yuz berdi.", true);
    return false;
  }

  if (result.error) {
    console.error("Ustozlarni Supabase’dan yuklab bo‘lmadi:", result.error);
    showTeacherStatus(`Ustozlarni yuklab bo‘lmadi: ${result.error.message}`, true);
    return false;
  }

  showTeacherStatus("", false);
  noTeachers.hidden = result.data.length > 0;
  nextTeacherSortOrder = result.data.length;
  result.data.forEach((teacher) => {
    const card = document.createElement("article");
    const avatarWrap = document.createElement("div");
    const initials = document.createElement("span");
    const copy = document.createElement("div");
    const name = document.createElement("h3");
    const description = document.createElement("p");

    card.className = "teacher-card";
    avatarWrap.className = "teacher-avatar-wrap";
    initials.className = "teacher-avatar";
    initials.textContent = teacher.full_name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0))
      .join("")
      .toLocaleUpperCase();
    avatarWrap.append(initials);

    if (teacher.photo_url) {
      const photo = document.createElement("img");
      photo.className = "teacher-photo";
      photo.src = teacher.photo_url;
      photo.alt = teacher.full_name;
      photo.loading = "lazy";
      photo.referrerPolicy = "no-referrer";
      photo.addEventListener("error", () => {
        photo.hidden = true;
      });
      avatarWrap.append(photo);
    }

    copy.className = "teacher-card-copy";
    name.className = "teacher-card-name";
    name.textContent = teacher.full_name;
    description.className = "teacher-card-description";
    description.textContent = teacher.description || "MAX EDU ustozlari";
    copy.append(name, description);
    card.append(avatarWrap, copy);
    teacherList.append(card);
  });
  return true;
}

function openCourseDetails(card) {
  if (card.dataset.ready !== "true") {
    return;
  }

  activeCourseCard = card;
  activeCourseUuid = card.dataset.courseUuid || "";
  activeCoursePriceUzs = Number(card.dataset.coursePriceUzs) || 350000;
  coursePriceLabel.textContent = formatPrice(activeCoursePriceUzs);
  coursePaymentForm.reset();
  showCoursePaymentStatus("", false);
  detailTitle.textContent = card.querySelector("h2").textContent.trim();
  detailCategory.textContent = card.querySelector(".course-category").textContent.trim();
  detailDescription.textContent = card.querySelector("p").textContent.trim();
  teacherForm.reset();
  teacherForm.hidden = true;
  addTeacherToggle.setAttribute("aria-expanded", "false");
  addTeacherToggle.hidden = !isAdmin || !activeCourseUuid;
  showTeacherStatus("", false);
  if (window.maxEduSupabase && activeCourseUuid) {
    loadTeachers(activeCourseUuid);
  } else {
    teacherList.replaceChildren();
    noTeachers.textContent = "Ustozlar ro‘yxati hozircha mavjud emas.";
    noTeachers.hidden = false;
  }
  loadCourseLearningTasks(activeCourseUuid);
  coursesSection.hidden = true;
  reviewsSection.hidden = true;
  courseDetail.hidden = false;
  detailTitle.focus({ preventScroll: true });
  courseDetail.scrollIntoView({ behavior: "smooth", block: "start" });
}

courseCards.forEach((card) => {
  card.setAttribute("aria-disabled", "false");
  card.tabIndex = 0;
  card.addEventListener("click", () => openCourseDetails(card));
  card.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openCourseDetails(card);
    }
  });
});

detailBack.addEventListener("click", () => {
  courseDetail.hidden = true;
  coursesSection.hidden = false;
  reviewsSection.hidden = false;
  coursePaymentForm.reset();
  showCoursePaymentStatus("", false);
  document.querySelector('.category-filter[data-filter="all"]').click();
  if (activeCourseCard) {
    activeCourseCard.focus({ preventScroll: true });
  }
  coursesSection.scrollIntoView({ behavior: "smooth", block: "start" });
});

addTeacherToggle.addEventListener("click", () => {
  if (!isAdmin) {
    return;
  }

  const isExpanded = addTeacherToggle.getAttribute("aria-expanded") === "true";
  addTeacherToggle.setAttribute("aria-expanded", String(!isExpanded));
  teacherForm.hidden = isExpanded;

  if (!isExpanded) {
    teacherNameInput.focus();
  }
});

cancelTeacherButton.addEventListener("click", () => {
  teacherForm.reset();
  teacherForm.hidden = true;
  addTeacherToggle.setAttribute("aria-expanded", "false");
  showTeacherStatus("", false);
});

teacherForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!isAdmin || !activeCourseUuid) {
    showTeacherStatus("Ustoz qo‘shish uchun admin hisobi bilan kiring.", true);
    return;
  }

  const fullName = teacherNameInput.value.trim();
  const description = teacherDescriptionInput.value.trim();
  const rawPhotoUrl = teacherPhotoInput.value.trim();
  let photoUrl = null;

  if (!fullName) {
    showTeacherStatus("Ustozning ismini kiriting.", true);
    teacherNameInput.focus();
    return;
  }

  if (rawPhotoUrl) {
    let parsedPhotoUrl;
    try {
      parsedPhotoUrl = new URL(rawPhotoUrl);
    } catch (error) {
      if (error instanceof TypeError) {
        showTeacherStatus("Rasm havolasini tekshiring.", true);
        teacherPhotoInput.focus();
        return;
      }
      throw error;
    }

    if (parsedPhotoUrl.protocol !== "http:" && parsedPhotoUrl.protocol !== "https:") {
      showTeacherStatus("Rasm havolasi http:// yoki https:// bilan boshlanishi kerak.", true);
      teacherPhotoInput.focus();
      return;
    }

    photoUrl = parsedPhotoUrl.href;
  }

  const saveButton = teacherForm.querySelector('button[type="submit"]');
  saveButton.disabled = true;
  let insertResult;
  try {
    insertResult = await window.maxEduSupabase.from("teachers").insert({
      course_id: activeCourseUuid,
      full_name: fullName,
      description,
      photo_url: photoUrl,
      sort_order: nextTeacherSortOrder,
      is_active: true
    });
  } catch (error) {
    console.error("Ustozni Supabase’ga saqlab bo‘lmadi:", error);
    showTeacherStatus("Ustozni saqlashda tarmoq xatosi yuz berdi.", true);
    saveButton.disabled = false;
    return;
  }
  saveButton.disabled = false;

  if (insertResult.error) {
    console.error("Ustozni Supabase’ga saqlab bo‘lmadi:", insertResult.error);
    showTeacherStatus(`Ustozni saqlab bo‘lmadi: ${insertResult.error.message}`, true);
    return;
  }

  teacherForm.reset();
  if (await loadTeachers(activeCourseUuid)) {
    showTeacherStatus("Ustoz muvaffaqiyatli saqlandi.", false);
  }
});

coursePaymentForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const studentName = paymentStudentName.value.trim();
  const phone = paymentStudentPhone.value.trim();
  const normalizedPhone = phone.replace(/[\s()-]/g, "");

  showCoursePaymentStatus("", false);
  if (!activeCourseUuid) {
    showCoursePaymentStatus("To‘lov xizmati hozircha sozlanmagan. Keyinroq urinib ko‘ring.", true);
    return;
  }
  if (!studentName || !/^\+?\d{9,15}$/.test(normalizedPhone)) {
    showCoursePaymentStatus("O‘quvchining ismini va to‘g‘ri telefon raqamini kiriting.", true);
    return;
  }
  if (!window.maxEduSupabase?.functions) {
    showCoursePaymentStatus("Supabase ulanishi mavjud emas. To‘lovni boshlash imkoni yo‘q.", true);
    return;
  }

  coursePaymentButton.disabled = true;
  let result;
  try {
    result = await window.maxEduSupabase.functions.invoke("create-click-payment", {
      body: {
        courseId: activeCourseUuid,
        studentName,
        phone
      }
    });
  } catch (error) {
    console.error("CLICK to‘lovini boshlashda tarmoq xatosi:", error);
    showCoursePaymentStatus("To‘lovni boshlashda tarmoq xatosi yuz berdi. Qayta urinib ko‘ring.", true);
    coursePaymentButton.disabled = false;
    return;
  }
  coursePaymentButton.disabled = false;

  if (result.error) {
    console.error("CLICK to‘lovini boshlashda xato:", result.error);
    showCoursePaymentStatus(
      "CLICK to‘lovi hozircha sozlanmagan yoki vaqtincha ishlamayapti. Administrator bilan bog‘laning.",
      true
    );
    return;
  }

  let checkoutUrl;
  try {
    checkoutUrl = new URL(result.data?.checkoutUrl);
  } catch (error) {
    if (error instanceof TypeError) {
      showCoursePaymentStatus("CLICK to‘lov havolasi noto‘g‘ri qaytdi. Keyinroq qayta urinib ko‘ring.", true);
      return;
    }
    throw error;
  }

  if (checkoutUrl.origin !== "https://my.click.uz") {
    showCoursePaymentStatus("CLICK to‘lov havolasi tasdiqlanmadi.", true);
    return;
  }

  window.location.assign(checkoutUrl.href);
});

async function checkClickPaymentReturn() {
  const params = new URLSearchParams(window.location.search);
  const orderToken = params.get("click_payment");
  if (!orderToken) {
    return;
  }

  clickPaymentReturn.hidden = false;
  clickPaymentReturn.textContent = "CLICK to‘lov holati tekshirilmoqda…";
  if (!window.maxEduSupabase?.functions) {
    clickPaymentReturn.textContent = "To‘lov yuborildi. Holatni tekshirish uchun sayt ma’lumotlar bazasiga ulanishi kerak.";
    return;
  }

  let result;
  try {
    result = await window.maxEduSupabase.functions.invoke("check-click-payment", {
      body: { orderToken }
    });
  } catch (error) {
    console.error("CLICK to‘lov holatini tekshirib bo‘lmadi:", error);
    clickPaymentReturn.textContent = "To‘lov holatini hozir tekshirib bo‘lmadi. Bir ozdan so‘ng sahifani yangilang.";
    return;
  }

  if (result.error) {
    console.error("CLICK to‘lov holatini tekshirib bo‘lmadi:", result.error);
    clickPaymentReturn.textContent = "To‘lov holatini hozir tekshirib bo‘lmadi. Bir ozdan so‘ng sahifani yangilang.";
    return;
  }

  if (result.data?.status === "paid") {
    clickPaymentReturn.textContent = "To‘lovingiz CLICK tomonidan tasdiqlandi. Rahmat!";
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.hash}`);
  } else if (result.data?.status === "cancelled") {
    clickPaymentReturn.textContent = "To‘lov yakunlanmadi. Kurs sahifasidan qayta urinib ko‘rishingiz mumkin.";
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.hash}`);
  } else {
    clickPaymentReturn.textContent = "To‘lov CLICK tomonidan tasdiqlanishi kutilmoqda. Bir ozdan so‘ng sahifani yangilang.";
  }
}

reviewForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const authorName = reviewNameInput.value.trim();
  const message = reviewMessageInput.value.trim();
  const rating = Number(reviewRatingInput.value);
  const submitButton = reviewForm.querySelector('button[type="submit"]');

  showReviewStatus("", false);
  if (!authorName || authorName.length > 80 || message.length < 10 || message.length > 600 || rating < 1 || rating > 5) {
    showReviewStatus("Ism, 1–5 baho va kamida 10 belgidan iborat fikr kiriting.", true);
    return;
  }
  if (!window.maxEduSupabase) {
    showReviewStatus("Fikr yuborish hozircha mavjud emas. Ma’lumotlar bazasi sozlanmagan.", true);
    return;
  }

  submitButton.disabled = true;
  let result;
  try {
    result = await window.maxEduSupabase.from("reviews").insert({
      author_name: authorName,
      rating,
      message
    });
  } catch (error) {
    console.error("Fikrni yuborib bo‘lmadi:", error);
    showReviewStatus("Fikr yuborilmadi. Internet ulanishini tekshirib qayta urinib ko‘ring.", true);
    submitButton.disabled = false;
    return;
  }
  submitButton.disabled = false;

  if (result.error) {
    if (result.error.code === "PGRST205") {
      showReviewStatus("Fikrlar bo‘limi sozlanmagan. Sayt administratori Supabase SQL Editor’da supabase-schema.sql faylini bajarishi kerak.", true);
    } else {
      console.error("Fikrni yuborib bo‘lmadi:", result.error);
      showReviewStatus("Fikr yuborilmadi. Ruxsat sozlamalarini tekshirib, keyinroq qayta urinib ko‘ring.", true);
    }
    return;
  }

  reviewForm.reset();
  showReviewStatus("Fikringiz yuborildi. Tasdiqlangach saytda ko‘rinadi.", false);
});

loadPublicReviews();
loadSiteContent().catch((error) => {
  console.error("Landing sahifa matnlarini yuklab bo‘lmadi:", error);
});
checkClickPaymentReturn();
initializeAuthGate().catch((error) => {
  console.error("Hisob sessiyasini tekshirib bo‘lmadi:", error);
  showAuthGate();
  showAuthStatus(authLoginStatus, "Sessiyani tekshirib bo‘lmadi. Qayta urinib ko‘ring.");
});
loadPublishedCourses().catch((error) => {
  console.error("Kurslarni yuklashda kutilmagan xato:", error);
  showDefaultCourses();
  showCourseStatus("Barcha fanlar standart ro‘yxatdan ko‘rsatildi.", false);
});

const maxAiToggle = document.querySelector("#max-ai-toggle");
const maxAiPanel = document.querySelector("#max-ai-panel");
const maxAiClose = document.querySelector("#max-ai-close");
const maxAiForm = document.querySelector("#max-ai-form");
const maxAiInput = document.querySelector("#max-ai-input");
const maxAiMessages = document.querySelector("#max-ai-messages");

function setMaxAiOpen(open) {
  maxAiPanel.hidden = !open;
  maxAiToggle.setAttribute("aria-expanded", String(open));
  if (open) {
    maxAiInput.focus();
  }
}

function addMaxAiMessage(message, fromUser = false) {
  const item = document.createElement("p");
  item.className = `max-ai-message${fromUser ? " is-user" : ""}`;
  item.textContent = message;
  maxAiMessages.append(item);
  maxAiMessages.scrollTop = maxAiMessages.scrollHeight;
}

function getMaxAiAnswer(question) {
  const text = question.toLocaleLowerCase();
  if (text.includes("narx") || text.includes("tolov") || text.includes("to'lov") || text.includes("стоим")) {
    return "Barcha kurslar uchun hozirgi narx — 350 000 so‘m. To‘lov xavfsiz CLICK tizimi orqali olinadi.";
  }
  if (text.includes("uy vazifa") || text.includes("vazifa") || text.includes("домаш")) {
    return "Har bir fan ichida kamida bitta uy vazifasi mavjud: kursni oching, “Darslar va uy vazifalari” bo‘limiga o‘ting va topshirishingiz mumkin.";
  }
  if (text.includes("holat") || text.includes("xato") || text.includes("ishlay") || text.includes("tekshir")) {
    return "Nazoratchi kurs narxlari, to‘lov maydoni, kirish tugmalari va asosiy sahifa elementlarini tekshiradi. Xato topilsa, mumkin bo‘lgan elementlarni avtomatik tiklaydi.";
  }
  if (text.includes("matemat")) {
    return "Matematika bo‘limida masala yechish, mantiq va amaliy mashqlar bor. Uy vazifani kurs detal sahifasida topshiring.";
  }
  if (text.includes("ingliz") || text.includes("english")) {
    return "Ingliz tili bo‘limida 10 jumlalik amaliy uy vazifa mavjud.";
  }
  if (text.includes("biolog")) {
    return "Biologiya bo‘limida tirik organizm haqida 150–300 so‘zli kuzatuv vazifasi bor.";
  }
  if (text.includes("rus") || text.includes("рус")) {
    return "Рус тили fanida mini-сочинение uy vazifasi mavjud.";
  }
  if (text.includes("pochemuchka") || text.includes("почемучка") || text.includes("maktab")) {
    return "Pochemuchka fani uchun ru yoki uz tilida tabiat kuzatuvi uy vazifasi berilgan.";
  }
  return "Men kurslar, uy vazifalari, coinlar, hisob va to‘lovlar bo‘yicha yordam bera olaman. Aniq savolni yozing.";
}

function runMaxAiSiteMonitor() {
  document.querySelectorAll(".course-card").forEach((card) => {
    if (!card.dataset.coursePriceUzs) {
      card.dataset.coursePriceUzs = "350000";
    }
  });

  const coursePrice = document.querySelector("#course-price");
  if (coursePrice && courseDetail && !courseDetail.hidden) {
    coursePrice.textContent = "350.000";
  }
}

maxAiToggle.addEventListener("click", () => {
  setMaxAiOpen(maxAiPanel.hidden);
});

maxAiClose.addEventListener("click", () => setMaxAiOpen(false));

maxAiForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const question = maxAiInput.value.trim();
  if (!question) {
    return;
  }
  addMaxAiMessage(question, true);
  maxAiInput.value = "";
  window.setTimeout(() => addMaxAiMessage(getMaxAiAnswer(question)), 180);
});

document.querySelectorAll("[data-ai-prompt]").forEach((button) => {
  button.addEventListener("click", () => {
    const question = button.dataset.aiPrompt;
    addMaxAiMessage(question, true);
    window.setTimeout(() => addMaxAiMessage(getMaxAiAnswer(question)), 180);
  });
});

runMaxAiSiteMonitor();
window.setInterval(runMaxAiSiteMonitor, 30000);
