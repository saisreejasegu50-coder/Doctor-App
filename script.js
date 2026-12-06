const toast = document.querySelector("#toast");
const sidebar = document.querySelector("#sidebar");
const scrim = document.querySelector("#mobile-scrim");
const mobileMenu = document.querySelector("#mobile-menu");
const patientDialog = document.querySelector("#patient-dialog");
const appointmentDialog = document.querySelector("#appointment-dialog");

let patients = [];
let doctors = [];
let appointments = [];
let dashboardData;
let activeView = "dashboard";

async function api(url, options = {}) {
  const headers = { ...options.headers };
  if (options.body) headers["Content-Type"] = "application/json";
  const response = await fetch(url, { ...options, headers });
  const responseText = await response.text();
  let payload = null;
  if (responseText) {
    try {
      payload = JSON.parse(responseText);
    } catch (error) {
      console.error("Could not parse API response.", error);
      throw new Error(`The server returned an invalid response (${response.status}).`);
    }
  }
  if (!response.ok) {
    throw new Error(payload?.error || `Request failed (${response.status}).`);
  }
  return payload;
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  window.clearTimeout(showToast.timeout);
  showToast.timeout = window.setTimeout(() => toast.classList.remove("show"), 3200);
}

function setServerStatus(isOnline) {
  const status = document.querySelector("#server-status");
  status.classList.toggle("online", isOnline);
  status.querySelector("span").textContent = isOnline ? "Server online" : "Server offline";
}

function escapeText(value) {
  return String(value ?? "");
}

function formatDate(value, options = { month: "short", day: "numeric", year: "numeric" }) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : new Intl.DateTimeFormat(undefined, options).format(date);
}

function formatDateTime(value) {
  return formatDate(value, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

function localDateTimeValue(date) {
  const shifted = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return shifted.toISOString().slice(0, 16);
}

function initialsFor(name) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.replace(/[^A-Za-z]/g, "")[0] || "")
    .join("")
    .toUpperCase();
}

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = escapeText(text);
  return element;
}

async function loadDashboard() {
  dashboardData = await api("/api/dashboard");
  const { counts } = dashboardData;
  document.querySelector("#stat-today").textContent = counts.appointmentsToday;
  document.querySelector("#stat-patients").textContent = counts.patients;
  document.querySelector("#stat-upcoming").textContent = counts.upcomingVisits;
  document.querySelector("#stat-completed").textContent = counts.completedToday;
  document.querySelector("#stat-doctors").textContent = counts.doctors;
  document.querySelector("#pulse-today").textContent = counts.appointmentsToday;
  document.querySelector("#pulse-doctors").textContent = counts.doctors;
  document.querySelector("#pulse-patients").textContent = counts.patients;
  renderDashboardLists();
}

function renderDashboardLists() {
  const todayHost = document.querySelector("#dashboard-appointments");
  const upcomingHost = document.querySelector("#dashboard-upcoming");
  todayHost.replaceChildren();
  upcomingHost.replaceChildren();

  const todaysAppointments = dashboardData?.todayAppointments ?? [];
  if (todaysAppointments.length === 0) {
    todayHost.append(makeElement("p", "dashboard-empty", "No appointments scheduled today."));
  } else {
    todaysAppointments.slice(0, 4).forEach((appointment) => {
      const row = makeElement("div", "mini-appointment");
      const date = new Date(appointment.scheduledAt);
      row.append(makeElement("span", "time-pill", formatDate(date, { hour: "numeric", minute: "2-digit" })));
      const copy = makeElement("div", "mini-appointment-copy");
      copy.append(
        makeElement("strong", "", appointment.patientName),
        makeElement("small", "", `${appointment.doctorName} · ${appointment.specialty}`),
      );
      row.append(copy);
      const badge = makeElement("span", `status-badge ${appointment.status}`, appointment.status);
      row.append(badge);
      todayHost.append(row);
    });
  }

  const upcomingAppointments = dashboardData?.upcomingAppointments ?? [];
  if (upcomingAppointments.length === 0) {
    upcomingHost.append(makeElement("p", "dashboard-empty", "No upcoming visits in the next 7 days."));
  } else {
    upcomingAppointments.slice(0, 4).forEach((appointment) => {
      const row = makeElement("div", "upcoming-item");
      const date = new Date(appointment.scheduledAt);
      const tile = makeElement("span", "date-tile");
      tile.append(
        makeElement("b", "", formatDate(date, { day: "numeric" })),
        makeElement("small", "", formatDate(date, { month: "short" })),
      );
      const copy = makeElement("div", "mini-appointment-copy");
      copy.append(
        makeElement("strong", "", appointment.patientName),
        makeElement("small", "", `${appointment.doctorName} · ${formatDate(date, { hour: "numeric", minute: "2-digit" })}`),
      );
      row.append(tile, copy);
      upcomingHost.append(row);
    });
  }
}

async function loadPatients(query = "") {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  const payload = await api(`/api/patients?${params.toString()}`);
  patients = payload.patients;
  renderPatients();
}

function renderPatients() {
  const grid = document.querySelector("#patient-grid");
  const empty = document.querySelector("#patients-empty");
  grid.replaceChildren();
  document.querySelector("#patient-count").textContent =
    `${patients.length} fictional ${patients.length === 1 ? "record" : "records"}`;
  empty.hidden = patients.length > 0;

  patients.forEach((patient) => {
    const card = makeElement("article", "patient-card");
    const top = makeElement("div", "patient-card-top");
    top.append(makeElement("span", "patient-avatar", initialsFor(patient.fullName)));
    const identity = makeElement("div");
    identity.append(
      makeElement("h3", "", patient.fullName),
      makeElement("p", "", patient.email),
    );
    top.append(identity);
    const meta = makeElement("div", "patient-meta");
    meta.append(
      makeElement("span", "", `Phone  ·  ${patient.phone}`),
      makeElement("span", "", `Date of birth  ·  ${formatDate(patient.dateOfBirth, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}`),
    );
    card.append(top, meta);
    grid.append(card);
  });
}

async function loadDoctors() {
  const payload = await api("/api/doctors");
  doctors = payload.doctors;
  renderDoctors();
  populateDoctorOptions();
}

function renderDoctors() {
  const grid = document.querySelector("#doctor-grid");
  grid.replaceChildren();
  doctors.forEach((doctor) => {
    const card = makeElement("article", "doctor-card");
    card.append(makeElement("span", "doctor-avatar", doctor.initials));
    const info = makeElement("div", "doctor-info");
    info.append(
      makeElement("h3", "", doctor.name),
      makeElement("span", "doctor-specialty", doctor.specialty),
      makeElement("p", "", `★ ${doctor.rating.toFixed(1)} · ${doctor.reviews} demo reviews`),
      makeElement("p", "", `Next available: ${doctor.availability}`),
    );
    card.append(info);
    grid.append(card);
  });
}

async function loadDepartments() {
  const payload = await api("/api/departments");
  const grid = document.querySelector("#department-grid");
  grid.replaceChildren();
  payload.departments.forEach((department, index) => {
    const card = makeElement("article", "department-card");
    card.append(makeElement("span", "department-symbol", ["✚", "◉", "✦"][index % 3]));
    card.append(
      makeElement("h3", "", department.name),
      makeElement("p", "", `${department.doctors} ${department.doctors === 1 ? "doctor" : "doctors"} in this demo department.`),
    );
    grid.append(card);
  });
}

async function loadAppointments() {
  const payload = await api("/api/appointments");
  appointments = payload.appointments;
  renderAppointments();
}

function renderAppointments() {
  const query = document.querySelector("#appointment-search").value.trim().toLowerCase();
  const status = document.querySelector("#appointment-status").value;
  const rows = appointments.filter((appointment) => {
    const matchesQuery =
      !query ||
      appointment.patientName.toLowerCase().includes(query) ||
      appointment.doctorName.toLowerCase().includes(query);
    return matchesQuery && (status === "all" || appointment.status === status);
  });
  const table = document.querySelector("#appointments-table");
  const empty = document.querySelector("#appointments-empty");
  table.replaceChildren();
  empty.hidden = rows.length > 0;

  rows.forEach((appointment) => {
    const row = document.createElement("tr");
    const patientCell = document.createElement("td");
    const patient = makeElement("div", "patient-cell");
    patient.append(makeElement("span", "patient-avatar", initialsFor(appointment.patientName)));
    const patientCopy = makeElement("div");
    patientCopy.append(
      makeElement("strong", "", appointment.patientName),
      makeElement("small", "", appointment.patientEmail),
    );
    patient.append(patientCopy);
    patientCell.append(patient);

    const doctorCell = document.createElement("td");
    doctorCell.append(
      makeElement("strong", "", appointment.doctorName),
      makeElement("br"),
      makeElement("small", "", appointment.specialty),
    );
    const dateCell = makeElement("td", "", formatDateTime(appointment.scheduledAt));
    const statusCell = document.createElement("td");
    statusCell.append(makeElement("span", `status-badge ${appointment.status}`, appointment.status));
    const actionsCell = document.createElement("td");
    const actions = makeElement("div", "table-actions");
    if (appointment.status === "scheduled") {
      actions.append(
        actionButton("Complete", "complete", () => updateAppointment(appointment.id, "completed")),
        actionButton("Cancel", "cancel", () => updateAppointment(appointment.id, "cancelled")),
      );
    } else {
      actions.append(makeElement("span", "muted-action", "No actions"));
    }
    actionsCell.append(actions);
    row.append(patientCell, doctorCell, dateCell, statusCell, actionsCell);
    table.append(row);
  });
}

function actionButton(label, kind, onClick) {
  const button = makeElement("button", `small-action ${kind}`, label);
  button.type = "button";
  button.addEventListener("click", onClick);
  return button;
}

async function updateAppointment(id, status) {
  try {
    await api(`/api/appointments/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    await refreshData();
    showToast(`Appointment marked ${status}.`);
  } catch (error) {
    showToast(error.message);
  }
}

async function refreshData() {
  const results = await Promise.all([
    api("/api/dashboard"),
    api(`/api/patients?q=${encodeURIComponent(document.querySelector("#patient-search").value.trim())}`),
    api("/api/appointments"),
  ]);
  dashboardData = results[0];
  patients = results[1].patients;
  appointments = results[2].appointments;
  renderPatients();
  renderAppointments();
  await loadDashboard();
}

function populateDoctorOptions() {
  const select = document.querySelector("#appointment-doctor");
  select.replaceChildren();
  doctors.forEach((doctor) => {
    const option = makeElement("option", "", `${doctor.name} · ${doctor.specialty}`);
    option.value = doctor.id;
    select.append(option);
  });
}

function populatePatientOptions() {
  const select = document.querySelector("#appointment-patient");
  select.replaceChildren();
  patients.forEach((patient) => {
    const option = makeElement("option", "", patient.fullName);
    option.value = patient.id;
    select.append(option);
  });
}

function openPage(viewName) {
  activeView = viewName;
  document.querySelectorAll(".page-view").forEach((page) => {
    page.classList.toggle("active", page.dataset.page === viewName);
  });
  document.querySelectorAll(".nav-item").forEach((button) => {
    button.classList.toggle("active", button.dataset.view === viewName);
  });
  const activeButton = document.querySelector(`.nav-item[data-view="${viewName}"]`);
  document.querySelector("#breadcrumb-current").textContent =
    activeButton?.textContent.trim() || "Dashboard";
  closeMobileMenu();
  if (viewName === "appointments") loadAppointments().catch(showToast);
  if (viewName === "patients") loadPatients().catch(showToast);
  if (viewName === "doctors") loadDoctors().catch(showToast);
  if (viewName === "departments") loadDepartments().catch(showToast);
}

function closeMobileMenu() {
  sidebar.classList.remove("open");
  scrim.classList.remove("show");
  mobileMenu.setAttribute("aria-expanded", "false");
}

document.querySelectorAll("[data-view]").forEach((button) => {
  button.addEventListener("click", () => openPage(button.dataset.view));
});

document.querySelectorAll("[data-view-link]").forEach((link) => {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    openPage(link.dataset.viewLink);
  });
});

document.querySelectorAll("[data-action='add-patient']").forEach((button) => {
  button.addEventListener("click", () => patientDialog.showModal());
});

document.querySelectorAll("[data-action='book-appointment']").forEach((button) => {
  button.addEventListener("click", async () => {
    try {
      if (patients.length === 0) await loadPatients();
      if (doctors.length === 0) await loadDoctors();
      if (patients.length === 0 || doctors.length === 0) {
        showToast("Add a patient and make sure doctor records are available first.");
        return;
      }
      populatePatientOptions();
      populateDoctorOptions();
      const suggestedDate = new Date(Date.now() + 60 * 60 * 1000);
      document.querySelector("#appointment-date").value = localDateTimeValue(suggestedDate);
      appointmentDialog.showModal();
    } catch (error) {
      showToast(error.message);
    }
  });
});

document.querySelectorAll(".dialog-close").forEach((button) => {
  button.addEventListener("click", () => button.closest("dialog").close());
});

document.querySelectorAll(".app-dialog").forEach((dialog) => {
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
});

document.querySelector("#patient-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const formData = new FormData(event.currentTarget);
  const patient = Object.fromEntries(formData.entries());
  try {
    await api("/api/patients", { method: "POST", body: JSON.stringify(patient) });
    event.currentTarget.reset();
    patientDialog.close();
    await loadPatients();
    await loadDashboard();
    showToast("Fictional patient record added.");
  } catch (error) {
    showToast(error.message);
  }
});

document.querySelector("#appointment-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const formData = new FormData(event.currentTarget);
  const appointment = {
    patientId: Number(formData.get("patientId")),
    doctorId: Number(formData.get("doctorId")),
    scheduledAt: new Date(formData.get("scheduledAt")).toISOString(),
  };
  try {
    await api("/api/appointments", { method: "POST", body: JSON.stringify(appointment) });
    event.currentTarget.reset();
    appointmentDialog.close();
    await refreshData();
    showToast("Appointment added to the clinic schedule.");
  } catch (error) {
    showToast(error.message);
  }
});

document.querySelector("#patient-search").addEventListener("input", (event) => {
  window.clearTimeout(loadPatients.timeout);
  loadPatients.timeout = window.setTimeout(() => {
    loadPatients(event.currentTarget.value.trim()).catch(showToast);
  }, 180);
});

document.querySelector("#appointment-search").addEventListener("input", renderAppointments);
document.querySelector("#appointment-status").addEventListener("change", renderAppointments);

document.querySelectorAll("[data-help]").forEach((button) => {
  button.addEventListener("click", () => {
    const instructions = {
      patient: "Open Patient records and choose Add patient. Enter fictional details only, then save the record.",
      appointment: "Choose Book appointment, select a demo patient and doctor, pick a future date and time, and confirm.",
      status: "Open Appointments. Use Complete or Cancel in the Update column to change a scheduled visit.",
    };
    document.querySelector("#assistant-answer").textContent = instructions[button.dataset.help];
  });
});

mobileMenu.addEventListener("click", () => {
  const isOpen = sidebar.classList.toggle("open");
  scrim.classList.toggle("show", isOpen);
  mobileMenu.setAttribute("aria-expanded", String(isOpen));
});
scrim.addEventListener("click", closeMobileMenu);

async function initialize() {
  document.querySelector("#current-date").textContent = new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date());
  try {
    await api("/api/health");
    setServerStatus(true);
    await Promise.all([loadDashboard(), loadPatients(), loadDoctors(), loadAppointments(), loadDepartments()]);
  } catch (error) {
    setServerStatus(false);
    console.error("Could not initialize the clinic dashboard.", error);
    showToast(`Could not connect to the local clinic demo: ${error.message}`);
  }
}

initialize();
