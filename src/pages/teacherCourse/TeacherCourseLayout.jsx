import { MotionConfig } from "motion/react";
import { Button, WorkflowNav, PageReveal } from "../../components/ui/course-ui";
import { useNavigate } from "react-router-dom";

export default function TeacherCourseLayout({
  course,
  children,
  activeTab,
  setActiveTab,
}) {
  const navigate = useNavigate();

  const type = (course?.courseType || "theory").toLowerCase();
  const isProjectMode = course?.projectFeature?.mode === "project";
  const isSelfStudy = type === "self_study";
  const isEveningCourse = String(course?.shift || "").trim().toLowerCase() === "evening";
  const isCourseFileEligible =
    String(course?.shift || "").toLowerCase() === "day" &&
    !String(course?.department || "").toUpperCase().includes("(DH)") &&
    !isSelfStudy;

  const typeBadge =
    type === "lab"
      ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300"
      : type === "hybrid"
      ? "border-purple-200 bg-purple-50 text-purple-700 dark:border-purple-500/20 dark:bg-purple-500/10 dark:text-purple-300"
      : type === "self_study"
      ? "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300"
      : "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/20 dark:bg-sky-500/10 dark:text-sky-300";

  const typeLabel =
    type === "lab" ? "Lab" : type === "hybrid" ? "Hybrid" : type === "self_study" ? "Self Study" : "Theory";

  // Keep evening-course navigation unchanged. For regular day courses,
  // present the four main course-workflow tabs together in the requested order.
  const tabs = isEveningCourse ? [
    { id: "marks", label: "Marks", icon: <MarksIcon /> },
    { id: "assessments", label: "Assessments", icon: <ClipboardIcon /> },
    ...(isProjectMode ? [{ id: "projects", label: "Projects", icon: <ProjectIcon /> }] : []),
    { id: "submissions", label: "Submissions", icon: <UploadIcon /> },
    { id: "forms", label: "Forms", icon: <ClipboardIcon /> },
    { id: "students", label: "Students", icon: <UsersIcon /> },
    ...(isSelfStudy ? [{ id: "bill", label: "Bill Generate", icon: <BillIcon /> }] : []),
    { id: "settings", label: "Settings", icon: <SettingsIcon /> },
  ] : [
    { id: "marks", label: "Marks", icon: <MarksIcon /> },
    { id: "assessments", label: "Assessments", icon: <ClipboardIcon /> },
    { id: "obe", label: "OBE CO-PO", icon: <TargetIcon /> },
    ...(isCourseFileEligible ? [{ id: "course-file", label: "Course File", icon: <FolderIcon /> }] : []),
    { id: "submissions", label: "Submissions", icon: <UploadIcon /> },
    { id: "forms", label: "Forms", icon: <ClipboardIcon /> },
    ...(isProjectMode ? [{ id: "projects", label: "Projects", icon: <ProjectIcon /> }] : []),
    { id: "students", label: "Students", icon: <UsersIcon /> },
    ...(isSelfStudy ? [{ id: "bill", label: "Bill Generate", icon: <BillIcon /> }] : []),
    { id: "settings", label: "Settings", icon: <SettingsIcon /> },
  ];

  return (
    <MotionConfig reducedMotion="user">
    <div className="mp-workspace mx-auto space-y-4">
      <section className="mp-course-header">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-sm font-bold tracking-wide text-indigo-600 dark:text-indigo-300">{course?.code || "Course Code"}</span>
              <span className={`inline-flex items-center rounded-md border px-2 py-1 text-[11px] font-semibold uppercase ${typeBadge}`}>{typeLabel}</span>
            </div>
            <h1 className="mp-course-title mt-2 break-words">{course?.title || "Untitled Course"}</h1>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Pill label={`Sec ${course?.section || "-"}`} />
              {course?.intake && <Pill label={`Intake ${course.intake}`} />}
              <Pill label={`${course?.semester || "-"} ${course?.year || "-"}`} />
              {isSelfStudy && course?.creditHours && <Pill label={`${course.creditHours} Credit Hour${Number(course.creditHours) === 1 ? "" : "s"}`} />}
              {isProjectMode && <Pill label="Project Workflow" />}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => navigate("/teacher/courses")}><ArrowLeftIcon /> Courses</Button>
            <Button onClick={() => navigate("/teacher/dashboard")}><HomeIcon /> Dashboard</Button>
          </div>
        </div>
        <div className="mt-5">
          <WorkflowNav items={tabs} active={activeTab} onChange={setActiveTab} label="Course navigation" />
        </div>
      </section>

      <PageReveal pageKey={activeTab} className="mp-course-sheet">
        {activeTab === "obe" ? children : (
          <div className="min-w-0 rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex min-h-12 items-center border-b border-slate-100 px-5 dark:border-slate-800 sm:px-6">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{tabs.find((t) => t.id === activeTab)?.label || "Course Content"}</h2>
            </div>
            <div className="p-3 sm:p-4 md:p-5">{children}</div>
          </div>
        )}
      </PageReveal>
    </div>
    </MotionConfig>
  );
}

function Pill({ label }) {
  return (
    <span className="inline-flex h-7 items-center rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
      {label}
    </span>
  );
}

function ArrowLeftIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M15 18l-6-6 6-6" />
    </svg>
  );
}

function HomeIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M3 10l9-7 9 7" />
      <path d="M9 22V12h6v10" />
    </svg>
  );
}

function BookIcon() {
  return (
    <svg className="h-4 w-4 text-primary-700 dark:text-indigo-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M4 19a2 2 0 0 0 2 2h14V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2z" />
      <path d="M4 7h16" />
    </svg>
  );
}

function UsersIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M17 21a7 7 0 0 0-14 0" />
      <path d="M10 11a4 4 0 1 0-4-4 4 4 0 0 0 4 4z" />
      <path d="M21 21a6 6 0 0 0-9-5" />
      <path d="M17 11a3 3 0 1 0-3-3 3 3 0 0 0 3 3z" />
    </svg>
  );
}

function ClipboardIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M9 5h6" />
      <path d="M9 3h6v4H9z" />
      <path d="M7 7h10v14H7z" />
    </svg>
  );
}

function MarksIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M4 19V5" />
      <path d="M10 19V9" />
      <path d="M16 19v-6" />
      <path d="M22 19V3" />
    </svg>
  );
}

function UploadIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M12 16V4" />
      <path d="m7 9-5-5-5 5" />
      <path d="M4 20h16" />
    </svg>
  );
}

function FolderIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M3 7h5l2 2h11v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
    </svg>
  );
}

function BillIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M6 2h9l4 4v16H6z" />
      <path d="M14 2v5h5" />
      <path d="M9 12h6M9 16h6" />
    </svg>
  );
}

function SettingsIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M12 15.5A3.5 3.5 0 1 0 12 8.5a3.5 3.5 0 0 0 0 7z" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.65 1.65 0 0 0 15 19.4a1.65 1.65 0 0 0-1 .6 1.65 1.65 0 0 1-2 0 1.65 1.65 0 0 0-1-.6 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-.6-1 1.65 1.65 0 0 1 0-2 1.65 1.65 0 0 0 .6-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-.6 1.65 1.65 0 0 1 2 0 1.65 1.65 0 0 0 1 .6 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9c.24.3.43.64.6 1a1.65 1.65 0 0 1 0 2c-.17.36-.36.7-.6 1z" />
    </svg>
  );
}

function TargetIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v3M21 12h-3M12 21v-3M3 12h3" />
    </svg>
  );
}

function ProjectIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M8 6h8" />
      <path d="M8 12h8" />
      <path d="M8 18h5" />
      <path d="M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" />
    </svg>
  );
}