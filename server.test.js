import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const temporaryDirectory = mkdtempSync(path.join(tmpdir(), "carenest-test-"));
process.env.CARENEST_DB_PATH = path.join(temporaryDirectory, "test.sqlite");
const { app, closeDatabase } = await import("../server.js");

let server;
let baseUrl;

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  closeDatabase();
  rmSync(temporaryDirectory, { recursive: true, force: true });
});

async function requestApi(route, options) {
  const response = await fetch(`${baseUrl}${route}`, options);
  const body = await response.json();
  return { response, body };
}

test("clinic API lists demo data and supports patient and appointment workflows", async () => {
  const health = await requestApi("/api/health");
  assert.equal(health.response.status, 200);
  assert.equal(health.body.status, "ok");

  const [patientList, doctorList, departments, dashboard] = await Promise.all([
    requestApi("/api/patients"),
    requestApi("/api/doctors"),
    requestApi("/api/departments"),
    requestApi("/api/dashboard"),
  ]);
  assert.equal(patientList.body.patients.length, 5);
  assert.equal(doctorList.body.doctors.length, 9);
  assert.equal(departments.body.departments.length, 9);
  assert.equal(dashboard.body.counts.patients, 5);
  assert.ok(dashboard.body.counts.appointmentsToday >= 1);

  const createPatient = await requestApi("/api/patients", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fullName: "Jamie Test",
      email: "jamie.test@example.test",
      phone: "555-0199",
      dateOfBirth: "1998-03-16",
    }),
  });
  assert.equal(createPatient.response.status, 201);

  const createAppointment = await requestApi("/api/appointments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      patientId: createPatient.body.id,
      doctorId: doctorList.body.doctors[0].id,
      scheduledAt: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
    }),
  });
  assert.equal(createAppointment.response.status, 201);

  const appointments = await requestApi("/api/appointments");
  const created = appointments.body.appointments.find(
    (appointment) => appointment.id === createAppointment.body.id,
  );
  assert.equal(created.patientName, "Jamie Test");
  assert.equal(created.status, "scheduled");

  const updateStatus = await requestApi(`/api/appointments/${created.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "completed" }),
  });
  assert.equal(updateStatus.response.status, 200);

  const completed = await requestApi("/api/appointments?status=completed");
  assert.ok(completed.body.appointments.some((appointment) => appointment.id === created.id));

  const invalidAppointment = await requestApi("/api/appointments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      patientId: createPatient.body.id,
      doctorId: doctorList.body.doctors[0].id,
      scheduledAt: "not-a-date",
    }),
  });
  assert.equal(invalidAppointment.response.status, 400);
});
