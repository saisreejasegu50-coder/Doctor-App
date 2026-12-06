import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";
import express from "express";

const app = express();
const databasePath =
  process.env.CARENEST_DB_PATH ??
  path.join(import.meta.dirname, "data", "carenest-demo.sqlite");

mkdirSync(path.dirname(databasePath), { recursive: true });

const database = new DatabaseSync(databasePath);
database.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS patients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT NOT NULL,
    date_of_birth TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS doctors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    specialty TEXT NOT NULL,
    rating REAL NOT NULL,
    reviews INTEGER NOT NULL,
    location TEXT NOT NULL,
    availability TEXT NOT NULL,
    initials TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS appointments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL REFERENCES patients(id),
    doctor_id INTEGER NOT NULL REFERENCES doctors(id),
    scheduled_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'scheduled'
      CHECK (status IN ('scheduled', 'completed', 'cancelled')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

const initialPatients = [
  ["Alex Sample", "alex.sample@example.test", "555-0101", "1990-04-12"],
  ["Jordan Demo", "jordan.demo@example.test", "555-0102", "1985-09-03"],
  ["Taylor Fiction", "taylor.fiction@example.test", "555-0103", "2001-01-21"],
  ["Morgan Example", "morgan.example@example.test", "555-0104", "1978-07-14"],
  ["Casey Placeholder", "casey.placeholder@example.test", "555-0105", "1995-11-08"],
];

const initialDoctors = [
  ["Dr. David Singh", "Cardiology", 4.9, 128, "New York, NY", "Today, 2:30 PM", "DS"],
  ["Dr. Maya Chen", "Dermatology", 4.8, 96, "New York, NY", "Today, 4:00 PM", "MC"],
  ["Dr. James Wilson", "Neurology", 4.9, 84, "New York, NY", "Tomorrow, 10:00 AM", "JW"],
  ["Dr. Sofia Patel", "Dental Care", 4.7, 112, "New York, NY", "Tomorrow, 1:15 PM", "SP"],
  ["Dr. Olivia Brooks", "Ophthalmology", 4.9, 73, "New York, NY", "Today, 3:15 PM", "OB"],
  ["Dr. Ethan Miller", "Orthopedics", 4.8, 105, "New York, NY", "Tomorrow, 9:30 AM", "EM"],
  ["Dr. Amara Johnson", "Pediatrics", 5.0, 62, "New York, NY", "Today, 5:00 PM", "AJ"],
  ["Dr. Nina Garcia", "Primary Care", 4.8, 91, "New York, NY", "Tomorrow, 11:30 AM", "NG"],
  ["Dr. Priya Shah", "Women's Health", 4.9, 78, "New York, NY", "Today, 1:45 PM", "PS"],
];

const patientCount = database.prepare("SELECT COUNT(*) AS count FROM patients").get().count;
if (patientCount === 0) {
  const insertPatient = database.prepare(`
    INSERT INTO patients (full_name, email, phone, date_of_birth) VALUES (?, ?, ?, ?)
  `);
  for (const patient of initialPatients) insertPatient.run(...patient);
}

const doctorCount = database.prepare("SELECT COUNT(*) AS count FROM doctors").get().count;
if (doctorCount === 0) {
  const insertDoctor = database.prepare(`
    INSERT INTO doctors (name, specialty, rating, reviews, location, availability, initials)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  for (const doctor of initialDoctors) insertDoctor.run(...doctor);
}

function futureDate(hoursFromNow) {
  return new Date(Date.now() + hoursFromNow * 60 * 60 * 1000).toISOString();
}

const appointmentCount = database.prepare("SELECT COUNT(*) AS count FROM appointments").get().count;
if (appointmentCount === 0 && patientCount === 0 && doctorCount === 0) {
  const insertAppointment = database.prepare(`
    INSERT INTO appointments (patient_id, doctor_id, scheduled_at, status)
    VALUES (?, ?, ?, ?)
  `);
  insertAppointment.run(1, 1, futureDate(1), "scheduled");
  insertAppointment.run(2, 5, futureDate(3), "scheduled");
  insertAppointment.run(3, 3, futureDate(27), "scheduled");
  insertAppointment.run(4, 2, futureDate(-2), "completed");
  insertAppointment.run(5, 6, futureDate(49), "scheduled");
}

app.disable("x-powered-by");
app.use(express.json({ limit: "16kb" }));

function validEmail(value) {
  return typeof value === "string" &&
    value.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function cleanString(value, maxLength) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function appointmentRows() {
  return database.prepare(`
    SELECT
      appointments.id,
      appointments.patient_id AS patientId,
      patients.full_name AS patientName,
      patients.email AS patientEmail,
      appointments.doctor_id AS doctorId,
      doctors.name AS doctorName,
      doctors.specialty,
      appointments.scheduled_at AS scheduledAt,
      appointments.status
    FROM appointments
    JOIN patients ON patients.id = appointments.patient_id
    JOIN doctors ON doctors.id = appointments.doctor_id
    ORDER BY appointments.scheduled_at
  `).all();
}

function localDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

app.get("/", (_request, response) => {
  response.sendFile(path.join(import.meta.dirname, "index.html"));
});

app.get("/styles.css", (_request, response) => {
  response.sendFile(path.join(import.meta.dirname, "styles.css"));
});

app.get("/script.js", (_request, response) => {
  response.sendFile(path.join(import.meta.dirname, "script.js"));
});

app.get("/api/health", (_request, response) => {
  response.json({ status: "ok" });
});

app.get("/api/dashboard", (_request, response) => {
  const appointments = appointmentRows();
  const now = new Date();
  const today = localDateKey(now);
  const nextWeek = now.getTime() + 7 * 24 * 60 * 60 * 1000;
  const todayAppointments = appointments.filter(
    (appointment) =>
      localDateKey(new Date(appointment.scheduledAt)) === today &&
      appointment.status !== "cancelled",
  );
  const upcomingAppointments = appointments.filter((appointment) => {
    const time = new Date(appointment.scheduledAt).getTime();
    return appointment.status === "scheduled" && time >= now.getTime() && time <= nextWeek;
  });
  const completedToday = appointments.filter(
    (appointment) =>
      appointment.status === "completed" &&
      localDateKey(new Date(appointment.scheduledAt)) === today,
  );

  response.json({
    counts: {
      appointmentsToday: todayAppointments.filter(
        (appointment) => appointment.status === "scheduled",
      ).length,
      patients: database.prepare("SELECT COUNT(*) AS count FROM patients").get().count,
      upcomingVisits: upcomingAppointments.length,
      completedToday: completedToday.length,
      doctors: database.prepare("SELECT COUNT(*) AS count FROM doctors").get().count,
    },
    todayAppointments,
    upcomingAppointments,
  });
});

app.get("/api/patients", (request, response) => {
  const query = cleanString(request.query.q, 100).toLowerCase();
  const pattern = `%${query}%`;
  const patients = database.prepare(`
    SELECT
      id,
      full_name AS fullName,
      email,
      phone,
      date_of_birth AS dateOfBirth,
      created_at AS createdAt
    FROM patients
    WHERE ? = '' OR lower(full_name) LIKE ? OR lower(email) LIKE ?
    ORDER BY full_name
  `).all(query, pattern, pattern);
  response.json({ patients });
});

app.post("/api/patients", (request, response) => {
  const fullName = cleanString(request.body.fullName, 80);
  const email = cleanString(request.body.email, 254).toLowerCase();
  const phone = cleanString(request.body.phone, 24);
  const dateOfBirth = cleanString(request.body.dateOfBirth, 10);
  if (fullName.length < 2 || !validEmail(email) || phone.length < 3 || !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) {
    response.status(400).json({ error: "Enter a valid name, email, phone, and date of birth." });
    return;
  }
  if (database.prepare("SELECT id FROM patients WHERE email = ?").get(email)) {
    response.status(409).json({ error: "A demo patient with that email already exists." });
    return;
  }
  const result = database.prepare(`
    INSERT INTO patients (full_name, email, phone, date_of_birth) VALUES (?, ?, ?, ?)
  `).run(fullName, email, phone, dateOfBirth);
  response.status(201).json({ id: Number(result.lastInsertRowid) });
});

app.get("/api/doctors", (_request, response) => {
  const doctors = database.prepare(`
    SELECT id, name, specialty, rating, reviews, location, availability, initials
    FROM doctors ORDER BY specialty, name
  `).all();
  response.json({ doctors });
});

app.get("/api/departments", (_request, response) => {
  const departments = database.prepare(`
    SELECT specialty AS name, COUNT(*) AS doctors
    FROM doctors
    GROUP BY specialty
    ORDER BY specialty
  `).all();
  response.json({ departments });
});

app.get("/api/appointments", (request, response) => {
  const status = cleanString(request.query.status, 20);
  if (status && !["all", "scheduled", "completed", "cancelled"].includes(status)) {
    response.status(400).json({ error: "Choose a valid appointment status." });
    return;
  }
  let appointments = appointmentRows();
  if (status && status !== "all") {
    appointments = appointments.filter((appointment) => appointment.status === status);
  }
  response.json({ appointments });
});

app.post("/api/appointments", (request, response) => {
  const patientId = Number(request.body.patientId);
  const doctorId = Number(request.body.doctorId);
  const scheduledAt = cleanString(request.body.scheduledAt, 40);
  const time = Date.parse(scheduledAt);
  const patient = database.prepare("SELECT id FROM patients WHERE id = ?").get(patientId);
  const doctor = database.prepare("SELECT id FROM doctors WHERE id = ?").get(doctorId);
  if (!Number.isSafeInteger(patientId) || !patient || !Number.isSafeInteger(doctorId) || !doctor) {
    response.status(400).json({ error: "Choose a valid demo patient and doctor." });
    return;
  }
  if (!Number.isFinite(time) || time < Date.now()) {
    response.status(400).json({ error: "Choose a future appointment date and time." });
    return;
  }
  const result = database.prepare(`
    INSERT INTO appointments (patient_id, doctor_id, scheduled_at, status)
    VALUES (?, ?, ?, 'scheduled')
  `).run(patientId, doctorId, new Date(time).toISOString());
  response.status(201).json({ id: Number(result.lastInsertRowid) });
});

app.patch("/api/appointments/:appointmentId", (request, response) => {
  const appointmentId = Number(request.params.appointmentId);
  const status = cleanString(request.body.status, 20);
  if (!Number.isSafeInteger(appointmentId)) {
    response.status(400).json({ error: "Invalid appointment ID." });
    return;
  }
  if (!["scheduled", "completed", "cancelled"].includes(status)) {
    response.status(400).json({ error: "Choose a valid appointment status." });
    return;
  }
  const result = database.prepare("UPDATE appointments SET status = ? WHERE id = ?").run(status, appointmentId);
  if (result.changes === 0) {
    response.status(404).json({ error: "Appointment not found." });
    return;
  }
  response.json({ success: true });
});

app.use((request, response) => {
  if (request.path.startsWith("/api/")) {
    response.status(404).json({ error: "API endpoint not found." });
    return;
  }
  response.status(404).send("Page not found.");
});

app.use((error, _request, response, _next) => {
  console.error("Request failed.", error);
  if (response.headersSent) return;
  if (error.type === "entity.parse.failed") {
    response.status(400).json({ error: "Request body must contain valid JSON." });
    return;
  }
  if (error.type === "entity.too.large") {
    response.status(413).json({ error: "Request body is too large." });
    return;
  }
  response.status(500).json({ error: "An unexpected server error occurred." });
});

export function closeDatabase() {
  database.close();
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, () => {
    console.log(`CareNest Clinic Desk running at http://localhost:${port}`);
  });
}

export { app };
