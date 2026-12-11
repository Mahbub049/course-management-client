import api from './api';

// STUDENT: create complaint
function issueFormData(payload) {
  // Multipart allows a single attendance application plus supporting evidence.
  const body = new FormData();
  Object.entries(payload).forEach(([key, value]) => {
    if (value == null) return;
    if (key === "attachments") {
      (value || []).forEach((file) => body.append("attachments", file));
    } else if (typeof value === "object") {
      body.append(key, JSON.stringify(value));
    } else {
      body.append(key, value);
    }
  });
  return body;
}

export const createStudentComplaint = async (payload) => {
  const res = await api.post('/complaints/student', issueFormData(payload));
  return res.data;
};

// STUDENT: update an existing pending complaint
export const updateStudentComplaint = async (id, payload) => {
  const res = await api.put(`/complaints/student/${id}`, issueFormData(payload));
  return res.data;
};

// STUDENT: get own complaints
export const fetchStudentComplaints = async () => {
  const res = await api.get('/complaints/student');
  return res.data;
};

// TEACHER: get all complaints
export const fetchTeacherComplaints = async () => {
  const res = await api.get('/complaints/teacher');
  return res.data;
};

// TEACHER: reply / change status
export const replyTeacherComplaint = async (complaintId, reply, status, expectedRevision) => {
  const res = await api.put(`/complaints/teacher/${complaintId}`, {
    reply,
    status, expectedRevision,
  });
  return res.data;
};

export const deleteCourseRequest = async (courseId) => {
  const res = await api.delete(`/courses/${courseId}`);
  return res.data;
};

export const resolveAttendanceComplaint = async (complaintId, reply = "", includePendingForStudent = false, expectedRevision, reviewedRevisions) => {
  const res = await api.post(`/complaints/teacher/${complaintId}/resolve-attendance`, {
    reply,
    includePendingForStudent, expectedRevision, reviewedRevisions,
  });
  return res.data;
};

// TEACHER: one server-authorized operation over all owned active courses.
export const bulkManageIssueAccess = async (payload) => {
  const res = await api.post('/complaints/teacher/access/bulk', payload);
  return res.data;
};

// TEACHER: historical report, scoped to owned courses on the server.
export const fetchTeacherIssueReport = async (filters) => {
  const res = await api.get("/complaints/teacher/report", { params: filters });
  return res.data;
};
