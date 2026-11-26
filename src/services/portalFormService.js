import api from './api';

const root = '/forms';
export const listTeacherForms = async (courseId) => (await api.get(`${root}/teacher/course/${courseId}`)).data;
export const createTeacherForm = async (courseId, data) => (await api.post(`${root}/teacher/course/${courseId}`, data)).data;
export const updateTeacherForm = async (id, data) => (await api.put(`${root}/teacher/${id}`, data)).data;
export const deleteTeacherForm = async (id) => (await api.delete(`${root}/teacher/${id}`)).data;
export const getTeacherForm = async (id) => (await api.get(`${root}/teacher/${id}`)).data;
export const deleteFormSubmission = async (id, submissionId) => (await api.delete(`${root}/teacher/${id}/submissions/${submissionId}`)).data;
export const postFormNotice = async (id, body) => (await api.post(`${root}/teacher/${id}/notices`, body)).data;
export const deleteFormNotice = async (id, noticeId) => (await api.delete(`${root}/teacher/${id}/notices/${noticeId}`)).data;
export const resolveFormDispute = async (id, issueId, teacherReply) => (await api.put(`${root}/teacher/${id}/disputes/${issueId}`, { teacherReply })).data;
export const listStudentForms = async () => (await api.get(`${root}/student`)).data;
export const getStudentForm = async (id) => (await api.get(`${root}/student/${id}`)).data;
export const submitStudentForm = async (id, payload, files) => {
  const body = new FormData();
  body.append('payload', JSON.stringify(payload));
  Object.entries(files || {}).forEach(([key, file]) => { if (file) body.append(`file_${key}`, file); });
  return (await api.post(`${root}/student/${id}/submit`, body)).data;
};
export const reportFormMembership = async (id, message) => (await api.post(`${root}/student/${id}/disputes`, { message })).data;
export const getCourseFormRoster = async (courseId) => (await api.get(`${root}/teacher/course/${courseId}/roster`)).data;
export const updateGroupMembers = async (id, submissionId, memberIds, groupName) => (await api.put(`${root}/teacher/${id}/submissions/${submissionId}/members`, { memberIds, ...(groupName === undefined ? {} : { groupName }) })).data;
export const assignFormTopics = async (id, payload) => (await api.post(`${root}/teacher/${id}/topics`, payload)).data;
export const listUnreadFormTopics = async () => (await api.get(`${root}/student/topic-alerts`)).data;
export const markFormTopicsSeen = async (ids) => (await api.post(`${root}/student/topic-alerts/seen`, { ids })).data;
export const updateStudentGroupMembers = async (id, submissionId, memberIds, groupName) =>
  (await api.put(`${root}/student/${id}/submissions/${submissionId}/members`, { memberIds, groupName })).data;
