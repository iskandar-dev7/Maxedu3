const client = window.maxEduSupabase;
const loginScreen = document.querySelector("#login-screen");
const loginForm = document.querySelector("#login-form");
const loginEmail = document.querySelector("#admin-email");
const loginPassword = document.querySelector("#admin-password");
const loginError = document.querySelector("#login-error");
const adminApp = document.querySelector("#admin-app");
const logoutButton = document.querySelector("#admin-logout");
const studentForm = document.querySelector("#student-form");
const courseAdminList = document.querySelector("#course-admin-list");
const studentNameInput = document.querySelector("#student-name");
const studentPhoneInput = document.querySelector("#student-phone");
const studentCourseInput = document.querySelector("#student-course");
const studentCourseFilter = document.querySelector("#student-course-filter");
const attendanceDateInput = document.querySelector("#attendance-date");
const attendanceCourseFilter = document.querySelector("#attendance-course-filter");
const paymentMonthInput = document.querySelector("#payment-month");
const paymentCourseFilter = document.querySelector("#payment-course-filter");
const studentRows = document.querySelector("#student-rows");
const attendanceRows = document.querySelector("#attendance-rows");
const paymentRows = document.querySelector("#payment-rows");
const reviewRows = document.querySelector("#review-rows");
const studentCountLabel = document.querySelector("#student-count-label");
const studentsEmpty = document.querySelector("#students-empty");
const coursesEmpty = document.querySelector("#courses-empty");
const attendanceEmpty = document.querySelector("#attendance-empty");
const paymentsEmpty = document.querySelector("#payments-empty");
const reviewsEmpty = document.querySelector("#reviews-admin-empty");
const adminStatus = document.querySelector("#admin-status");
const pageTitle = document.querySelector("#page-title");
const studentFormSubmit = studentForm.querySelector('button[type="submit"]');

const viewTitles = {
  students: "O‘quvchilar",
  courses: "Fanlar",
  attendance: "Davomat",
  payments: "To‘lovlar",
  reviews: "Fikrlar"
};
const attendanceStatuses = [
  { value: "present", label: "Keldi" },
  { value: "late", label: "Kechikdi" },
  { value: "absent", label: "Kelmagan" }
];
let courses = [];
let courseTeachers = [];
let students = [];
let attendanceRecords = [];
let paymentRecords = [];
let reviewRecords = [];
let activeView = "students";

function showStatus(message, isError) {
  adminStatus.textContent = message;
  adminStatus.classList.toggle("is-error", isError);
}

async function signOut() {
  try {
    const { error } = await client.auth.signOut();
    if (error) {
      console.error("Hisobdan chiqib bo‘lmadi:", error);
      return error.message;
    }
    return "";
  } catch (error) {
    console.error("Hisobdan chiqishda tarmoq xatosi:", error);
    return "Hisobdan chiqishda tarmoq xatosi yuz berdi.";
  }
}

function showLoginError(message) {
  loginError.textContent = message;
  loginError.hidden = false;
}

async function runDatabaseRequest(request, failureMessage) {
  try {
    const result = await request;
    if (result.error) {
      console.error(`${failureMessage}:`, result.error);
      showStatus(`${failureMessage}: ${result.error.message}`, true);
      return null;
    }
    return result;
  } catch (error) {
    console.error(`${failureMessage}:`, error);
    showStatus(`${failureMessage}: tarmoq xatosi yuz berdi.`, true);
    return null;
  }
}

async function verifyRequiredTables() {
  const requiredTables = ["courses", "teachers", "students", "attendance", "payments", "reviews"];
  let checks;

  try {
    checks = await Promise.all(requiredTables.map(async (table) => {
      const { error } = await client.from(table).select("id").limit(1);
      return { table, error };
    }));
  } catch (error) {
    console.error("Admin jadvallarini tekshirib bo‘lmadi:", error);
    showLoginError("Admin jadvallarini tekshirishda tarmoq xatosi yuz berdi.");
    return false;
  }

  const missingTables = checks
    .filter(({ error }) => error && error.code === "PGRST205")
    .map(({ table }) => table);

  if (missingTables.length > 0) {
    showLoginError(
      `${missingTables.join(", ")} jadvallari Supabase’da topilmadi. Admin panel ishlashi uchun supabase-schema.sql faylini Supabase SQL Editor’da bajaring.`
    );
    return false;
  }

  const failedCheck = checks.find(({ error }) => error);
  if (failedCheck) {
    console.error(`${failedCheck.table} jadvaliga kirib bo‘lmadi:`, failedCheck.error);
    showLoginError(
      `${failedCheck.table} jadvalini tekshirib bo‘lmadi: ${failedCheck.error.message}. RLS va ruxsat sozlamalarini tekshiring.`
    );
    return false;
  }

  return true;
}

function showLogin() {
  loginScreen.hidden = false;
  adminApp.hidden = true;
  logoutButton.hidden = true;
}

function showAdminApp() {
  loginScreen.hidden = true;
  adminApp.hidden = false;
  logoutButton.hidden = false;
}

function localDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function localMonth(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function monthDate(month) {
  return `${month}-01`;
}

function createOption(value, label) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = label;
  return option;
}

function fillCourseOptions(select, includeAll) {
  const firstOption = includeAll
    ? createOption("all", "Barcha fanlar")
    : createOption("", "Fanni tanlang");
  select.replaceChildren(firstOption);
  courses.forEach((course) => {
    select.append(createOption(course.id, course.title));
  });
}

function getCourseName(courseId) {
  return courses.find((course) => course.id === courseId)?.title || "Noma’lum fan";
}

function renderCourseAdmin() {
  courseAdminList.replaceChildren();
  coursesEmpty.hidden = courses.length > 0;

  courses.forEach((course) => {
    const card = document.createElement("article");
    const heading = document.createElement("div");
    const headingCopy = document.createElement("div");
    const title = document.createElement("h3");
    const category = document.createElement("p");
    const teacherList = document.createElement("div");
    const teachers = courseTeachers.filter((teacher) => teacher.course_id === course.id);
    const form = document.createElement("form");
    const fields = document.createElement("div");
    const nameLabel = document.createElement("label");
    const nameInput = document.createElement("input");
    const descriptionLabel = document.createElement("label");
    const descriptionInput = document.createElement("input");
    const photoLabel = document.createElement("label");
    const photoInput = document.createElement("input");
    const submitButton = document.createElement("button");

    card.className = "course-admin-card";
    heading.className = "course-admin-card-heading";
    title.textContent = course.title;
    category.textContent = course.category_label || "Fan";
    headingCopy.append(title, category);
    heading.append(headingCopy);

    teacherList.className = "course-admin-teachers";
    if (teachers.length === 0) {
      const emptyTeachers = document.createElement("p");
      emptyTeachers.className = "empty-state";
      emptyTeachers.textContent = "Bu fanga hali ustoz qo‘shilmagan.";
      teacherList.append(emptyTeachers);
    }

    teachers.forEach((teacher) => {
      const teacherRow = document.createElement("div");
      const teacherCopy = document.createElement("div");
      const teacherName = document.createElement("strong");
      const teacherDescription = document.createElement("p");

      teacherRow.className = "course-admin-teacher";
      teacherName.textContent = teacher.full_name;
      teacherDescription.textContent = teacher.description || "Qo‘shimcha ma’lumot berilmagan.";
      teacherCopy.append(teacherName, teacherDescription);
      teacherRow.append(teacherCopy);

      if (!teacher.is_active) {
        const inactiveStatus = document.createElement("span");
        inactiveStatus.className = "course-admin-teacher-status";
        inactiveStatus.textContent = "Faol emas";
        teacherRow.append(inactiveStatus);
      }

      teacherList.append(teacherRow);
    });

    form.className = "course-admin-teacher-form";
    fields.className = "form-grid";
    nameLabel.textContent = "Ustoz ismi";
    nameInput.name = "full_name";
    nameInput.type = "text";
    nameInput.maxLength = 80;
    nameInput.placeholder = "Ism va familiya";
    nameInput.required = true;
    nameLabel.append(nameInput);
    descriptionLabel.textContent = "Qisqacha ma’lumot";
    descriptionInput.name = "description";
    descriptionInput.type = "text";
    descriptionInput.maxLength = 140;
    descriptionInput.placeholder = "Tajriba yoki yo‘nalishi";
    descriptionLabel.append(descriptionInput);
    photoLabel.textContent = "Rasm havolasi (ixtiyoriy)";
    photoInput.name = "photo_url";
    photoInput.type = "url";
    photoInput.placeholder = "https://...";
    photoLabel.append(photoInput);
    submitButton.className = "primary-button";
    submitButton.type = "submit";
    submitButton.textContent = "Ustoz qo‘shish";
    fields.append(nameLabel, descriptionLabel, photoLabel, submitButton);
    form.append(fields);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const fullName = nameInput.value.trim();
      const description = descriptionInput.value.trim();
      const rawPhotoUrl = photoInput.value.trim();
      let photoUrl = null;

      if (!fullName) {
        showStatus("Ustozning ismini kiriting.", true);
        nameInput.focus();
        return;
      }

      if (rawPhotoUrl) {
        let parsedPhotoUrl;
        try {
          parsedPhotoUrl = new URL(rawPhotoUrl);
        } catch (error) {
          if (error instanceof TypeError) {
            showStatus("Rasm havolasini tekshiring.", true);
            photoInput.focus();
            return;
          }
          throw error;
        }

        if (parsedPhotoUrl.protocol !== "http:" && parsedPhotoUrl.protocol !== "https:") {
          showStatus("Rasm havolasi http:// yoki https:// bilan boshlanishi kerak.", true);
          photoInput.focus();
          return;
        }

        photoUrl = parsedPhotoUrl.href;
      }

      submitButton.disabled = true;
      const insertResult = await runDatabaseRequest(
        client.from("teachers").insert({
          course_id: course.id,
          full_name: fullName,
          description,
          photo_url: photoUrl,
          sort_order: Math.max(0, ...teachers.map((teacher) => teacher.sort_order || 0)) + 1,
          is_active: true
        }),
        "Ustozni qo‘shib bo‘lmadi"
      );
      submitButton.disabled = false;
      if (!insertResult) {
        return;
      }

      form.reset();
      if (await refreshCourseTeachers()) {
        showStatus(`${fullName} ${course.title} faniga qo‘shildi.`, false);
      }
    });

    card.append(heading, teacherList, form);
    courseAdminList.append(card);
  });
}

function makeCourseChip(courseId) {
  const chip = document.createElement("span");
  chip.className = "course-chip";
  chip.textContent = getCourseName(courseId);
  return chip;
}

function makeCell(content) {
  const cell = document.createElement("td");
  if (content instanceof Node) {
    cell.append(content);
  } else {
    cell.textContent = content;
  }
  return cell;
}

function studentsForFilter(filter) {
  return students.filter((student) => filter === "all" || student.course_id === filter);
}

function renderStudents() {
  const filteredStudents = studentsForFilter(studentCourseFilter.value);
  studentRows.replaceChildren();
  studentCountLabel.textContent = `${filteredStudents.length} nafar o‘quvchi`;
  studentsEmpty.hidden = filteredStudents.length > 0;

  filteredStudents.forEach((student) => {
    const row = document.createElement("tr");
    const name = document.createElement("span");
    const removeButton = document.createElement("button");

    name.className = "student-name";
    name.textContent = student.full_name;
    removeButton.className = "danger-button";
    removeButton.type = "button";
    removeButton.textContent = "O‘chirish";
    removeButton.setAttribute("aria-label", `${student.full_name} o‘quvchini o‘chirish`);
    removeButton.addEventListener("click", async () => {
      if (!window.confirm(`${student.full_name} o‘quvchini ro‘yxatdan o‘chirasizmi?`)) {
        return;
      }

      removeButton.disabled = true;
      const deleteResult = await runDatabaseRequest(
        client.from("students").delete().eq("id", student.id),
        "O‘quvchini o‘chirib bo‘lmadi"
      );
      if (!deleteResult) {
        removeButton.disabled = false;
        return;
      }

      if (await refreshAll()) {
        showStatus("O‘quvchi va unga tegishli davomat hamda to‘lov yozuvlari o‘chirildi.", false);
      }
    });

    row.append(
      makeCell(name),
      makeCell(student.phone || "—"),
      makeCell(makeCourseChip(student.course_id)),
      makeCell(removeButton)
    );
    studentRows.append(row);
  });
}

function makeTableSelect(options, selectedValue, className) {
  const select = document.createElement("select");
  select.className = className;
  options.forEach((optionData) => {
    select.append(createOption(optionData.value, optionData.label));
  });
  select.value = selectedValue;
  return select;
}

function renderAttendance() {
  const date = attendanceDateInput.value;
  const studentsForDate = studentsForFilter(attendanceCourseFilter.value);
  const records = new Map(attendanceRecords.map((record) => [record.student_id, record.status]));
  attendanceRows.replaceChildren();
  attendanceEmpty.hidden = studentsForDate.length > 0;

  studentsForDate.forEach((student) => {
    const row = document.createElement("tr");
    const name = document.createElement("span");
    const statusSelect = makeTableSelect(
      [{ value: "", label: "Belgilanmagan" }, ...attendanceStatuses],
      records.get(student.id) || "",
      "table-select"
    );
    const saveButton = document.createElement("button");

    name.className = "student-name";
    name.textContent = student.full_name;
    saveButton.className = "save-row-button";
    saveButton.type = "button";
    saveButton.textContent = "Saqlash";
    saveButton.addEventListener("click", async () => {
      if (!statusSelect.value) {
        showStatus("Davomat holatini tanlang.", true);
        statusSelect.focus();
        return;
      }

      saveButton.disabled = true;
      const saveResult = await runDatabaseRequest(
        client.from("attendance").upsert({
          student_id: student.id,
          attendance_date: date,
          status: statusSelect.value
        }, { onConflict: "student_id,attendance_date" }),
        "Davomatni saqlab bo‘lmadi"
      );

      if (!saveResult) {
        saveButton.disabled = false;
        return;
      }

      const attendanceRefreshed = await refreshAttendance();
      const statsRefreshed = await refreshStats();
      if (attendanceRefreshed && statsRefreshed) {
        showStatus("Davomat saqlandi.", false);
      }
    });

    row.append(
      makeCell(name),
      makeCell(makeCourseChip(student.course_id)),
      makeCell(statusSelect),
      makeCell(saveButton)
    );
    attendanceRows.append(row);
  });
}

function renderPayments() {
  const monthRecords = new Map(paymentRecords.map((record) => [record.student_id, record]));
  const studentsForMonth = studentsForFilter(paymentCourseFilter.value);
  paymentRows.replaceChildren();
  paymentsEmpty.hidden = studentsForMonth.length > 0;

  studentsForMonth.forEach((student) => {
    const row = document.createElement("tr");
    const name = document.createElement("span");
    const payment = monthRecords.get(student.id) || { amount: "", status: "unpaid" };
    const amountInput = document.createElement("input");
    const statusSelect = makeTableSelect(
      [
        { value: "unpaid", label: "To‘lanmagan" },
        { value: "paid", label: "To‘langan" }
      ],
      payment.status,
      "table-select"
    );
    const saveButton = document.createElement("button");

    name.className = "student-name";
    name.textContent = student.full_name;
    amountInput.className = "amount-input";
    amountInput.type = "number";
    amountInput.min = "0";
    amountInput.step = "1000";
    amountInput.placeholder = "Masalan, 500000";
    amountInput.value = payment.amount;
    amountInput.setAttribute("aria-label", `${student.full_name} uchun oylik to‘lov summasi`);
    saveButton.className = "save-row-button";
    saveButton.type = "button";
    saveButton.textContent = "Saqlash";
    saveButton.addEventListener("click", async () => {
      const amountValue = amountInput.value.trim();
      const amount = Number(amountValue);
      if (!amountValue || !Number.isFinite(amount) || amount < 0) {
        showStatus("To‘lov summasini 0 yoki undan katta qilib kiriting.", true);
        amountInput.focus();
        return;
      }

      saveButton.disabled = true;
      const saveResult = await runDatabaseRequest(
        client.from("payments").upsert({
          student_id: student.id,
          payment_month: monthDate(paymentMonthInput.value),
          amount,
          status: statusSelect.value,
          paid_at: statusSelect.value === "paid" ? new Date().toISOString() : null
        }, { onConflict: "student_id,payment_month" }),
        "To‘lovni saqlab bo‘lmadi"
      );

      if (!saveResult) {
        saveButton.disabled = false;
        return;
      }

      const paymentsRefreshed = await refreshPayments();
      const statsRefreshed = await refreshStats();
      if (paymentsRefreshed && statsRefreshed) {
        showStatus("To‘lov ma’lumoti saqlandi.", false);
      }
    });

    row.append(
      makeCell(name),
      makeCell(makeCourseChip(student.course_id)),
      makeCell(amountInput),
      makeCell(statusSelect),
      makeCell(saveButton)
    );
    paymentRows.append(row);
  });
}

function renderReviews() {
  reviewRows.replaceChildren();
  reviewsEmpty.hidden = reviewRecords.length > 0;

  reviewRecords.forEach((review) => {
    const row = document.createElement("tr");
    const author = document.createElement("span");
    const date = document.createElement("small");
    const rating = document.createElement("span");
    const message = document.createElement("p");
    const state = document.createElement("span");
    const actions = document.createElement("div");
    const approvalButton = document.createElement("button");
    const deleteButton = document.createElement("button");
    const createdAt = new Date(review.created_at);

    author.className = "student-name";
    author.textContent = review.author_name;
    date.className = "review-admin-date";
    date.textContent = Number.isNaN(createdAt.getTime()) ? "—" : createdAt.toLocaleDateString("uz-UZ");
    rating.className = "review-admin-rating";
    rating.textContent = `${"★".repeat(review.rating)}${"☆".repeat(5 - review.rating)}`;
    rating.setAttribute("aria-label", `${review.rating} yulduz 5 dan`);
    message.className = "review-admin-message";
    message.textContent = review.message;
    state.className = `review-admin-state ${review.is_approved ? "is-approved" : "is-pending"}`;
    state.textContent = review.is_approved ? "Tasdiqlangan" : "Kutilmoqda";
    actions.className = "review-admin-actions";

    approvalButton.className = "save-row-button";
    approvalButton.type = "button";
    approvalButton.textContent = review.is_approved ? "Yashirish" : "Tasdiqlash";
    approvalButton.addEventListener("click", async () => {
      approvalButton.disabled = true;
      const updateResult = await runDatabaseRequest(
        client.from("reviews").update({ is_approved: !review.is_approved }).eq("id", review.id),
        "Fikr holatini o‘zgartirib bo‘lmadi"
      );
      if (!updateResult) {
        approvalButton.disabled = false;
        return;
      }

      if (await refreshReviews()) {
        showStatus(review.is_approved ? "Fikr saytdan yashirildi." : "Fikr saytda ko‘rinishi uchun tasdiqlandi.", false);
      }
    });

    deleteButton.className = "danger-button";
    deleteButton.type = "button";
    deleteButton.textContent = "O‘chirish";
    deleteButton.addEventListener("click", async () => {
      if (!window.confirm(`${review.author_name} ismli foydalanuvchining fikrini o‘chirasizmi?`)) {
        return;
      }

      deleteButton.disabled = true;
      const deleteResult = await runDatabaseRequest(
        client.from("reviews").delete().eq("id", review.id),
        "Fikrni o‘chirib bo‘lmadi"
      );
      if (!deleteResult) {
        deleteButton.disabled = false;
        return;
      }

      if (await refreshReviews()) {
        showStatus("Fikr o‘chirildi.", false);
      }
    });

    actions.append(approvalButton, deleteButton);
    const authorCell = makeCell(author);
    authorCell.append(date);
    row.append(
      authorCell,
      makeCell(rating),
      makeCell(message),
      makeCell(state),
      makeCell(actions)
    );
    reviewRows.append(row);
  });
}

async function refreshStudents() {
  const result = await runDatabaseRequest(
    client.from("students").select("id, full_name, phone, course_id").order("full_name"),
    "O‘quvchilarni yuklab bo‘lmadi"
  );
  if (!result) {
    return false;
  }

  students = result.data;
  renderStudents();
  return true;
}

async function refreshCourseTeachers() {
  if (courses.length === 0) {
    courseTeachers = [];
    renderCourseAdmin();
    return true;
  }

  const result = await runDatabaseRequest(
    client.from("teachers")
      .select("id, course_id, full_name, description, photo_url, sort_order, is_active")
      .in("course_id", courses.map((course) => course.id))
      .order("sort_order"),
    "Ustozlarni yuklab bo‘lmadi"
  );
  if (!result) {
    return false;
  }

  courseTeachers = result.data;
  renderCourseAdmin();
  return true;
}

async function refreshAttendance() {
  const result = await runDatabaseRequest(
    client.from("attendance").select("student_id, status").eq("attendance_date", attendanceDateInput.value),
    "Davomatni yuklab bo‘lmadi"
  );
  if (!result) {
    return false;
  }

  attendanceRecords = result.data;
  renderAttendance();
  return true;
}

async function refreshPayments() {
  const result = await runDatabaseRequest(
    client.from("payments").select("student_id, amount, status").eq("payment_month", monthDate(paymentMonthInput.value)),
    "To‘lovlarni yuklab bo‘lmadi"
  );
  if (!result) {
    return false;
  }

  paymentRecords = result.data;
  renderPayments();
  return true;
}

async function refreshReviews() {
  const result = await runDatabaseRequest(
    client.from("reviews")
      .select("id, author_name, rating, message, is_approved, created_at")
      .order("created_at", { ascending: false }),
    "Fikrlarni yuklab bo‘lmadi"
  );
  if (!result) {
    return false;
  }

  reviewRecords = result.data;
  renderReviews();
  return true;
}

async function refreshStats() {
  const [attendanceResult, paymentResult] = await Promise.all([
    runDatabaseRequest(client
      .from("attendance")
      .select("status")
      .eq("attendance_date", localDate(new Date())), "Statistikani yuklab bo‘lmadi"),
    runDatabaseRequest(client
      .from("payments")
      .select("student_id, status")
      .eq("payment_month", monthDate(localMonth(new Date()))), "Statistikani yuklab bo‘lmadi")
  ]);

  if (!attendanceResult || !paymentResult) {
    return false;
  }

  const attendedCount = attendanceResult.data.filter(
    (record) => record.status === "present" || record.status === "late"
  ).length;
  const paidStudentIds = new Set(
    paymentResult.data.filter((record) => record.status === "paid").map((record) => record.student_id)
  );
  const unpaidCount = students.filter((student) => !paidStudentIds.has(student.id)).length;

  document.querySelector("#stat-students").textContent = String(students.length);
  document.querySelector("#stat-attendance").textContent = String(attendedCount);
  document.querySelector("#stat-unpaid").textContent = String(unpaidCount);
  return true;
}

async function refreshAll() {
  const studentsLoaded = await refreshStudents();
  if (!studentsLoaded) {
    return false;
  }
  const results = await Promise.all([refreshAttendance(), refreshPayments(), refreshStats()]);
  return results.every(Boolean);
}

async function initializeAdmin(user) {
  const profileResult = await runDatabaseRequest(
    client.from("profiles").select("role").eq("id", user.id).maybeSingle(),
    "Admin profilini tekshirib bo‘lmadi"
  );
  if (!profileResult) {
    showLoginError(adminStatus.textContent);
    return false;
  }

  const profile = profileResult.data;
  if (!profile || profile.role !== "admin") {
    showLoginError("Bu hisobda admin huquqi yo‘q. profiles jadvalidagi role qiymatini admin qilib belgilang.");
    return false;
  }

  if (!(await verifyRequiredTables())) {
    return false;
  }

  const coursesResult = await runDatabaseRequest(
    client.from("courses").select("id, title, category_label").eq("is_published", true).order("sort_order"),
    "Fanlarni yuklab bo‘lmadi"
  );
  if (!coursesResult) {
    showLoginError(adminStatus.textContent);
    return false;
  }

  courses = coursesResult.data;
  if (!(await refreshCourseTeachers())) {
    showLoginError(adminStatus.textContent);
    return false;
  }
  fillCourseOptions(studentCourseInput, false);
  fillCourseOptions(studentCourseFilter, true);
  fillCourseOptions(attendanceCourseFilter, true);
  fillCourseOptions(paymentCourseFilter, true);
  studentFormSubmit.disabled = courses.length === 0;
  showAdminApp();
  await refreshAll();
  if (courses.length === 0) {
    showStatus("Supabase’da nashr qilingan fanlar topilmadi.", true);
  }
  return true;
}

async function handleLogin(event) {
  event.preventDefault();
  if (!client) {
    showLoginError(window.maxEduSupabaseError || "Supabase ulanishi sozlanmagan.");
    return;
  }

  const submitButton = loginForm.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  loginError.hidden = true;
  let loginResult;
  try {
    loginResult = await client.auth.signInWithPassword({
      email: loginEmail.value.trim(),
      password: loginPassword.value
    });
  } catch (error) {
    console.error("Supabase Auth orqali kirib bo‘lmadi:", error);
    showLoginError("Kirishda tarmoq xatosi yuz berdi.");
    submitButton.disabled = false;
    return;
  }
  submitButton.disabled = false;

  if (loginResult.error) {
    console.error("Supabase Auth orqali kirib bo‘lmadi:", loginResult.error);
    showLoginError(`Kirish amalga oshmadi: ${loginResult.error.message}`);
    loginPassword.focus();
    return;
  }

  loginForm.reset();
  const initialized = await initializeAdmin(loginResult.data.user);
  if (!initialized) {
    const signOutError = await signOut();
    if (signOutError) {
      showLoginError(`${loginError.textContent} ${signOutError}`);
    }
  }
}

loginForm.addEventListener("submit", handleLogin);

logoutButton.addEventListener("click", async () => {
  logoutButton.disabled = true;
  const error = await signOut();
  logoutButton.disabled = false;
  if (error) {
    showStatus(error, true);
    return;
  }

  showLogin();
  loginError.hidden = true;
  loginEmail.focus();
});

document.querySelectorAll(".admin-tab").forEach((tab) => {
  tab.addEventListener("click", async () => {
    activeView = tab.dataset.view;
    document.querySelectorAll(".admin-tab").forEach((button) => {
      const isSelected = button === tab;
      button.classList.toggle("is-active", isSelected);
      if (isSelected) {
        button.setAttribute("aria-current", "page");
      } else {
        button.removeAttribute("aria-current");
      }
    });

    document.querySelectorAll(".admin-view").forEach((view) => {
      view.hidden = view.id !== `${activeView}-view`;
    });
    pageTitle.textContent = viewTitles[activeView];
    if (activeView === "courses") {
      await refreshCourseTeachers();
    } else if (activeView === "attendance") {
      await refreshAttendance();
    } else if (activeView === "payments") {
      await refreshPayments();
    } else if (activeView === "reviews") {
      await refreshReviews();
    }
  });
});

studentForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const fullName = studentNameInput.value.trim();
  const courseId = studentCourseInput.value;

  if (!fullName) {
    showStatus("O‘quvchining ismini kiriting.", true);
    studentNameInput.focus();
    return;
  }
  if (!courses.some((course) => course.id === courseId)) {
    showStatus("O‘quvchi uchun fanni tanlang.", true);
    studentCourseInput.focus();
    return;
  }

  studentFormSubmit.disabled = true;
  const insertResult = await runDatabaseRequest(
    client.from("students").insert({
      full_name: fullName,
      phone: studentPhoneInput.value.trim() || null,
      course_id: courseId
    }),
    "O‘quvchini qo‘shib bo‘lmadi"
  );
  studentFormSubmit.disabled = false;

  if (!insertResult) {
    return;
  }

  studentForm.reset();
  studentCourseFilter.value = "all";
  if (await refreshAll()) {
    showStatus(`${fullName} ro‘yxatga qo‘shildi.`, false);
  }
});

studentCourseFilter.addEventListener("change", renderStudents);
attendanceCourseFilter.addEventListener("change", renderAttendance);
paymentCourseFilter.addEventListener("change", renderPayments);
attendanceDateInput.addEventListener("change", refreshAttendance);
paymentMonthInput.addEventListener("change", refreshPayments);

const today = new Date();
attendanceDateInput.value = localDate(today);
paymentMonthInput.value = localMonth(today);

if (!client) {
  showLoginError(window.maxEduSupabaseError || "Supabase ulanishi sozlanmagan.");
} else {
  client.auth.getSession().then(async ({ data, error }) => {
    if (error) {
      console.error("Supabase sessiyasini tekshirib bo‘lmadi:", error);
      showLoginError(`Sessiyani tekshirib bo‘lmadi: ${error.message}`);
      return;
    }

    if (!data.session) {
      return;
    }

    const initialized = await initializeAdmin(data.session.user);
    if (!initialized) {
      const signOutError = await signOut();
      if (signOutError) {
        showLoginError(`${loginError.textContent} ${signOutError}`);
      }
    }
  }).catch((error) => {
    console.error("Supabase sessiyasini tekshirishda xato:", error);
    showLoginError("Sessiyani tekshirishda tarmoq xatosi yuz berdi.");
  });
}
