// client/src/services/attendanceService.js
import api from "./api";
import { getAuthItem } from "../utils/authStorage";

// ---------------- TEACHER ----------------

// Create/save one attendance (single period)
export const createAttendanceRecord = async (payload) => {
  const res = await api.post("/attendance", payload);
  return res.data;
};

// Create/save attendance for multiple periods at once
export const createAttendanceBulk = async (payload) => {
  const res = await api.post("/attendance/bulk", payload);
  return res.data;
};

export const fetchAttendanceSheet = async (courseId) => {
  const res = await api.get("/attendance/sheet", { params: { courseId } });
  return res.data;
};

// Recorded dates and periods for a course (no student matrix transferred)
export const fetchAttendanceSessions = async (courseId) => {
  const res = await api.get("/attendance/sessions", { params: { courseId } });
  return res.data;
};

// period-wise fetch (teacher)
export const fetchAttendanceDay = async (courseId, date, period) => {
  const res = await api.get("/attendance/day", {
    params: { courseId, date, period },
  });
  return res.data;
};

// period-wise update (teacher)
export const updateAttendanceDay = async (payload) => {
  const res = await api.put("/attendance/day", payload);
  return res.data;
};

export const deleteAttendanceDay = async (courseId, date, period) => {
  const res = await api.delete("/attendance/day", {
    params: { courseId, date, period },
  });
  return res.data;
};

// ---------------- STUDENT ----------------

// ✅ Student attendance sheet (period-wise)
export const fetchStudentAttendanceSheet = async (courseId) => {
  const res = await api.get("/attendance/student-sheet", { params: { courseId } });
  return res.data;
};

// Copy one saved period attendance to another date/period.
export const copyAttendancePeriod = async (payload) => {
  const res = await api.post("/attendance/copy", payload);
  return res.data;
};

// Short-lived in-memory snapshot; never reuse it across authentication tokens.
// Refresh on every dashboard visit, but share an already-running request.
const ALERT_SNAPSHOT_TTL_MS = 30_000;
let alertSession = null;

function getAlertSession() {
  const token = getAuthItem("marksPortalToken");
  if (!token || getAuthItem("marksPortalRole") !== "student") {
    alertSession = null;
    return null;
  }
  if (alertSession?.token !== token) {
    alertSession = { token, items: null, checkedAt: 0, pending: null };
  }
  return alertSession;
}

export function getCachedStudentAttendanceAlerts() {
  const session = getAlertSession();
  return session?.items && Date.now() - session.checkedAt < ALERT_SNAPSHOT_TTL_MS
    ? session.items : null;
}

export function fetchStudentAttendanceAlerts() {
  const session = getAlertSession();
  if (!session) return Promise.reject(new Error("Student session required"));
  if (session.pending) return session.pending;

  session.pending = api.get("/attendance/student-alerts").then(({ data }) => {
    if (!Array.isArray(data)) throw new Error("Invalid attendance alerts response");
    if (getAlertSession() !== session) throw new Error("Student session changed");
    session.items = data;
    session.checkedAt = Date.now();
    return data;
  }).catch((error) => {
    session.items = null;
    session.checkedAt = 0;
    throw error;
  }).finally(() => { session.pending = null; });
  return session.pending;
}
