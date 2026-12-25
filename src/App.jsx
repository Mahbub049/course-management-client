// client/src/App.jsx

import { Routes, Route, Navigate } from 'react-router-dom';

import LoginPage from './pages/LoginPage.jsx';
import StudentDashboard from './pages/StudentDashboard.jsx';
import TeacherDashboard from './pages/TeacherDashboard';
import ChangePasswordPage from './pages/ChangePasswordPage.jsx';
import StudentPasswordSetupPage from './pages/StudentPasswordSetupPage.jsx';
import TeacherCoursePage from './pages/TeacherCoursePage.jsx';
import StudentCoursePage from './pages/StudentCoursePage.jsx';
import StudentComplaintsPage from './pages/StudentComplaintsPage.jsx';
import TeacherComplaintsPage from "./pages/TeacherComplaintsPage.jsx";
import TeacherAttendancePage from "./pages/TeacherAttendancePage";
import TeacherRegisterPage from "./pages/TeacherRegisterPage";
import TeacherCoursesPage from "./pages/TeacherCoursesPage";
import TeacherRoutinePage from "./pages/TeacherRoutinePage.jsx";
import TeacherRoutineBuilderPage from "./pages/TeacherRoutineBuilderPage.jsx";
import AcademicCalendarPage from "./pages/AcademicCalendarPage.jsx";
import AcademicCalendarManagePage from "./pages/AcademicCalendarManagePage.jsx";
import ForgotPasswordPage from "./pages/ForgotPasswordPage.jsx";
import PublicSubmissionPage from "./pages/PublicSubmissionPage.jsx";
import PublicRoutineReferencePage from "./pages/PublicRoutineReferencePage.jsx";
import TeacherNotebookPage from "./pages/TeacherNotebookPage.jsx";
import StudentCounsellingPage from "./pages/StudentCounsellingPage.jsx";
import NotificationSettingsPage from "./pages/NotificationSettingsPage.jsx";
import MobileNotificationBridge from "./components/MobileNotificationBridge.jsx";
import TeacherCounsellingPage from "./pages/TeacherCounsellingPage.jsx";
import TeacherExamDutiesPage from "./pages/TeacherExamDutiesPage.jsx";

import AppLayout from './layouts/AppLayout.jsx';
import TeacherAttendanceSheetPage from './pages/TeacherAttendanceSheetPage.jsx';
import StudentAttendanceSheetPage from './pages/StudentAttendanceSheetPage.jsx';
import { StudentCoursesPage } from './pages/StudentCoursesPage.jsx';
import StudentSubmissionsPage from './pages/StudentSubmissionsPage.jsx';
import StudentFormsPage from './pages/StudentFormsPage.jsx';
import { STUDENT_FORMS_ENABLED } from './constants/studentFeatures.js';

function App() {
  return (
    <>
      <MobileNotificationBridge />
      <Routes>
      {/* Public route */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/set-password" element={<StudentPasswordSetupPage />} />

      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/routine-reference" element={<PublicRoutineReferencePage />} />
      <Route path="/submit" element={<PublicSubmissionPage useDefaultPortal />} />
      <Route path="/submit/:token" element={<PublicSubmissionPage />} />
      <Route path="/:token" element={<PublicSubmissionPage />} />
      <Route path="/public-submission/:token" element={<PublicSubmissionPage />} />

      {/* Layout for all authenticated pages */}
      <Route element={<AppLayout />}>
        {/* Default redirect */}
        <Route path="/" element={<Navigate to="/login" />} />

        {/* Student routes */}
        <Route
          path="/student/dashboard"
          element={<StudentDashboard />}
        />
        <Route path="/student/marks" element={<StudentCoursesPage />} />
        <Route path="/student/courses" element={<Navigate to="/student/marks" replace />} />
        <Route path="/student/courses/:courseId" element={<StudentCoursePage />} />
        <Route path="/student/submissions" element={<StudentSubmissionsPage />} />
        <Route path="/student/forms" element={STUDENT_FORMS_ENABLED ? <StudentFormsPage /> : <Navigate to="/student/dashboard" replace />} />
        <Route path="/student/issues" element={<StudentComplaintsPage />} />
        <Route
          path="/student/complaints"
          element={<Navigate to="/student/issues" replace />}
        />
        <Route path="/student/attendance" element={<StudentAttendanceSheetPage />} />
        <Route path="/student/counselling" element={<StudentCounsellingPage />} />


        <Route path="/teacher/dashboard" element={<TeacherDashboard />} />
        <Route path="/teacher/create-course" element={<Navigate to="/teacher/courses" replace />} />
        <Route path="/teacher/courses/:courseId" element={<TeacherCoursePage />} />
        <Route path="/teacher/issues" element={<TeacherComplaintsPage />} />
        <Route
          path="/teacher/complaints"
          element={<Navigate to="/teacher/issues" replace />}
        />
        <Route path="/teacher/attendance" element={<TeacherAttendancePage />} />
        <Route path="/teacher/register" element={<TeacherRegisterPage />} />
        <Route path="/teacher/courses" element={<TeacherCoursesPage />} />
        <Route path="/teacher/attendance-sheet" element={<TeacherAttendanceSheetPage />} />
        <Route path="/teacher/routine" element={<TeacherRoutinePage />} />
        <Route path="/teacher/counselling" element={<TeacherCounsellingPage />} />
        <Route path="/teacher/notebook" element={<TeacherNotebookPage />} />
        <Route path="/teacher/calculations" element={<Navigate to="/teacher/exam-duties?tab=calculations" replace />} />
        <Route path="/teacher/exam-duties" element={<TeacherExamDutiesPage />} />
        <Route path="/teacher/routine/manage" element={<TeacherRoutineBuilderPage />} />

        <Route path="/academic-calendar" element={<AcademicCalendarPage />} />
        <Route
          path="/teacher/academic-calendar/manage"
          element={<AcademicCalendarManagePage />}
        />

        {/* Shared */}
        <Route
          path="/change-password"
          element={<ChangePasswordPage />}
        />
        <Route path="/notifications" element={<NotificationSettingsPage />} />
      </Route>
      </Routes>
    </>
  );
}

export default App;
