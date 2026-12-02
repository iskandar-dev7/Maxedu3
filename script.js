const authOverlay = document.querySelector("#auth-overlay");
const authLoginCard = document.querySelector("#auth-login-card");
const authAccountCard = document.querySelector("#auth-account-card");
const authLoginTab = document.querySelector("#auth-login-tab");
const authSignupTab = document.querySelector("#auth-signup-tab");
const authLoginForm = document.querySelector("#auth-login-form");
const authSignupForm = document.querySelector("#auth-signup-form");
const authLoginStatus = document.querySelector("#auth-login-status");
const authSignupStatus = document.querySelector("#auth-signup-status");
const authSocialStatus = document.querySelector("#auth-social-status");
const authGoogleButton = document.querySelector("#auth-google-button");
const authAppleButton = document.querySelector("#auth-apple-button");
const headerAccountButton = document.querySelector("#header-account-button");
const headerAccountLabel = document.querySelector("#header-account-label");
const authAccountEmail = document.querySelector("#auth-account-email");
const authLogoutButton = document.querySelector("#auth-logout");
const authCloseAccountButton = document.querySelector("#auth-close-account");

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

function getAuthErrorMessage(error) {
  if (error && typeof error.message === "string" && error.message) {
    return error.message;
  }
  return "Kutilmagan xatolik yuz berdi.";
}

function switchAuthTab(mode) {
  const isLogin = mode === "login";
  authLoginTab.classList.toggle("is-active", isLogin);
  authSignupTab.classList.toggle("is-active", !isLogin);
  authLoginTab.setAttribute("aria-selected", String(isLogin));
  authSignupTab.setAttribute("aria-selected", String(!isLogin));
  authLoginForm.hidden = !isLogin;
  authSignupForm.hidden = isLogin;
  clearAuthStatus(authLoginStatus);
  clearAuthStatus(authSignupStatus);
  clearAuthStatus(authSocialStatus);
}

function showAuthGate() {
  authLoginCard.hidden = false;
  authAccountCard.hidden = true;
  authOverlay.classList.remove("is-hidden");
  document.body.classList.add("auth-gate");
}

function unlockSite(session) {
  authOverlay.classList.add("is-hidden");
  document.body.classList.remove("auth-gate");
  authLoginCard.hidden = false;
  authAccountCard.hidden = true;
  headerAccountLabel.textContent = "Hisob";
  authAccountEmail.textContent = session?.user?.email || "";
  headerAccountButton.setAttribute("aria-label", "Hisobni boshqarish");
}

function showAccountCard(session) {
  authLoginCard.hidden = true;
  authAccountCard.hidden = false;
  authAccountEmail.textContent = session?.user?.email || "";
  authOverlay.classList.remove("is-hidden");
  document.body.classList.add("auth-gate");
}

authLoginTab.addEventListener("click", () => switchAuthTab("login"));
authSignupTab.addEventListener("click", () => switchAuthTab("signup"));

async function signInWithProvider(provider, providerLabel) {
  if (!window.maxEduSupabase) {
    showAuthStatus(authSocialStatus, "Ijtimoiy tarmoq orqali kirish mavjud emas. Supabase sozlamasini tekshiring.");
    return;
  }
  if (window.location.protocol === "file:") {
    showAuthStatus(authSocialStatus, "Google va Apple orqali kirish uchun saytni localhost yoki HTTPS manzilda oching. So‘ng manzilni Supabase Redirect URLs ro‘yxatiga qo‘shing.");
    return;
  }

  clearAuthStatus(authSocialStatus);
  authGoogleButton.disabled = true;
  authAppleButton.disabled = true;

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
    authAppleButton.disabled = false;
  }
}

authGoogleButton.addEventListener("click", () => {
  signInWithProvider("google", "Google");
});

authAppleButton.addEventListener("click", () => {
  signInWithProvider("apple", "Apple ID");
});

authLoginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!window.maxEduSupabase) {
    showAuthStatus(authLoginStatus, "Kirish hozircha mavjud emas. Supabase sozlamasini tekshiring.");
    return;
  }

  const email = document.querySelector("#auth-login-email").value.trim();
  const password = document.querySelector("#auth-login-password").value;
  const submitButton = authLoginForm.querySelector('button[type="submit"]');
  clearAuthStatus(authLoginStatus);
  submitButton.disabled = true;

  try {
    const { data, error } = await window.maxEduSupabase.auth.signInWithPassword({ email, password });

    if (error) {
      showAuthStatus(authLoginStatus, `Kirish amalga oshmadi: ${error.message}`);
      return;
    }
    if (!data?.session) {
      showAuthStatus(authLoginStatus, "Kirish yakunlanmadi. Email tasdiqlanganini tekshirib, qayta urinib ko‘ring.");
      return;
    }
    unlockSite(data.session);
  } catch (error) {
    console.error("Supabase hisobiga kirib bo‘lmadi:", error);
    showAuthStatus(authLoginStatus, `Kirishda xatolik: ${getAuthErrorMessage(error)}`);
  } finally {
    submitButton.disabled = false;
  }
});

authSignupForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!window.maxEduSupabase) {
    showAuthStatus(authSignupStatus, "Hisob yaratish hozircha mavjud emas. Supabase sozlamasini tekshiring.");
    return;
  }

  const name = document.querySelector("#auth-signup-name").value.trim();
  const email = document.querySelector("#auth-signup-email").value.trim().toLowerCase();
  const password = document.querySelector("#auth-signup-password").value;
  const selectedRole = authSignupForm.querySelector('input[name="auth-role"]:checked')?.value;
  const role = selectedRole === "teacher" ? "teacher" : "student";
  const submitButton = authSignupForm.querySelector('button[type="submit"]');
  clearAuthStatus(authSignupStatus);

  if (name.length < 2) {
    showAuthStatus(authSignupStatus, "Ism kamida 2 ta belgidan iborat bo‘lishi kerak.");
    document.querySelector("#auth-signup-name").focus();
    return;
  }

  submitButton.disabled = true;

  try {
    const { data, error } = await window.maxEduSupabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: name, role } }
    });

    if (error) {
      const setupHint = /database error saving new user/i.test(error.message)
        ? " Supabase SQL Editor’da supabase-schema.sql faylini ishga tushiring."
        : "";
      showAuthStatus(authSignupStatus, `Hisob yaratilmadi: ${error.message}${setupHint}`);
      return;
    }

    if (data?.session) {
      unlockSite(data.session);
    } else if (data?.user) {
      showAuthStatus(authSignupStatus, "Hisob yaratildi. Email manzilingizga kelgan havola orqali tasdiqlang, so‘ng kiring.", true);
    } else {
      showAuthStatus(authSignupStatus, "Supabase yangi hisob yaratilganini tasdiqlamadi. Sozlamalarni tekshirib, qayta urinib ko‘ring.");
    }
  } catch (error) {
    console.error("Supabase’da hisob yaratib bo‘lmadi:", error);
    showAuthStatus(authSignupStatus, `Hisob yaratishda xatolik: ${getAuthErrorMessage(error)}`);
  } finally {
    submitButton.disabled = false;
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
    switchAuthTab("login");
    showAuthStatus(authLoginStatus, `Hisob holatini tekshirib bo‘lmadi: ${getAuthErrorMessage(error)}`);
  }
});

authCloseAccountButton.addEventListener("click", () => {
  authOverlay.classList.add("is-hidden");
  document.body.classList.remove("auth-gate");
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
    switchAuthTab("login");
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
    return;
  }

  try {
    const { data, error } = await window.maxEduSupabase.auth.getSession();
    if (error) throw error;
    if (data.session) {
      unlockSite(data.session);
    } else {
      showAuthGate();
    }
  } catch (error) {
    console.error("Supabase sessiyasini tekshirib bo‘lmadi:", error);
    showAuthGate();
    showAuthStatus(authLoginStatus, `Sessiyani tekshirib bo‘lmadi: ${getAuthErrorMessage(error)}`);
  }

  const redirectUrl = new URL(window.location.href);
  const queryParams = redirectUrl.searchParams;
  const hashParams = new URLSearchParams(redirectUrl.hash.slice(1));
  const oauthError = queryParams.get("error_description")
    || hashParams.get("error_description")
    || queryParams.get("error")
    || hashParams.get("error");

  if (oauthError) {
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
      unlockSite(session);
    } else {
      headerAccountLabel.textContent = "Kirish";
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
let activeCoursePriceUzs = 300000;
let nextTeacherSortOrder = 0;
let isAdmin = false;

courseCards.forEach((card) => {
  card.dataset.published = "true";
  card.dataset.ready = "true";
  card.dataset.coursePriceUzs = "300000";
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
      .select("id, slug, title")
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
    card.dataset.coursePriceUzs = "300000";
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
  activeCoursePriceUzs = Number(card.dataset.coursePriceUzs) || 300000;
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
checkClickPaymentReturn();
initializeAuthGate().catch((error) => {
  console.error("Hisob sessiyasini tekshirib bo‘lmadi:", error);
  showAuthGate();
});
loadPublishedCourses().catch((error) => {
  console.error("Kurslarni yuklashda kutilmagan xato:", error);
  showDefaultCourses();
  showCourseStatus("Barcha fanlar standart ro‘yxatdan ko‘rsatildi.", false);
});
