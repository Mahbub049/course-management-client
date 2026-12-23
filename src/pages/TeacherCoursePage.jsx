import { LoadingPanel, Button } from "../components/ui/course-ui";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { getAuthItem } from "../utils/authStorage";

import TeacherCourseLayout from "./teacherCourse/TeacherCourseLayout";
import TabStudents from "./teacherCourse/TabStudents";
import TabAssessments from "./teacherCourse/TabAssessments";
import TabSettings from "./teacherCourse/TabSettings";
import TabMaterials from "./teacherCourse/TabMaterials";
import TabProjects from "./teacherCourse/TabProjects";
import TeacherLabSubmissions from "./teacherCourse/TeacherLabSubmissions";
import TabSelfStudyBill from "./teacherCourse/TabSelfStudyBill";
import TabCourseFile from "./teacherCourse/TabCourseFile";
import TabForms from "./teacherCourse/TabForms";

import { fetchCourseById } from "../services/courseService";

const TabMarks = lazy(() => import("./teacherCourse/TabMarks"));
const TabObe = lazy(() => import("./teacherCourse/TabObe"));
const DEFAULT_TAB = "marks";

const BASE_TABS = [
  "marks",
  "assessments",
  "materials",
  "obe",
  "submissions",
  "forms",
  "students",
  "settings",
];


function isObeEligible(course) {
  return String(course?.shift || "").trim().toLowerCase() !== "evening";
}

function isCourseFileEligible(course) {
  const shift = String(course?.shift || "").toLowerCase();
  const department = String(course?.department || "").toUpperCase();
  const type = String(course?.courseType || "").toLowerCase();
  return shift === "day" && !department.includes("(DH)") && type !== "self_study";
}

function getSafeTab(tab, course) {
  const isProjectMode = course?.projectFeature?.mode === "project";

  const isSelfStudy = String(course?.courseType || "").toLowerCase() === "self_study";
  const allowedTabs = [
    ...BASE_TABS.filter((tab) => tab !== "obe" || isObeEligible(course)),
    ...(isProjectMode ? ["projects"] : []),
    ...(isSelfStudy ? ["bill"] : []),
    ...(isCourseFileEligible(course) ? ["course-file"] : []),
  ];

  if (!tab || !allowedTabs.includes(tab)) {
    return DEFAULT_TAB;
  }

  return tab;
}

export default function TeacherCoursePage() {
  const { courseId } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [course, setCourse] = useState(null);
  const [loading, setLoading] = useState(true);

  const role = getAuthItem("marksPortalRole");

  useEffect(() => {
    if (role !== "teacher") {
      navigate("/login", { replace: true });
    }
  }, [role, navigate]);

  useEffect(() => {
    async function load() {
      setLoading(true);

      try {
        const data = await fetchCourseById(courseId);
        setCourse(data);
      } catch (err) {
        console.error(err);
        alert("Failed to load course details.");
      } finally {
        setLoading(false);
      }
    }

    if (courseId) {
      load();
    }
  }, [courseId]);

  const rawTab = searchParams.get("tab");

  const activeTab = useMemo(() => {
    return getSafeTab(rawTab, course);
  }, [rawTab, course]);

  useEffect(() => {
    if (loading || !course) return;

    const safeTab = getSafeTab(rawTab, course);

    if (rawTab !== safeTab) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.set("tab", safeTab);
      setSearchParams(nextParams, { replace: true });
    }
  }, [rawTab, course, loading, searchParams, setSearchParams]);

  const handleTabChange = (tabId) => {
    const safeTab = getSafeTab(tabId, course);

    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("tab", safeTab);

    setSearchParams(nextParams);
  };

  if (loading) {
    return <div className="mp-course-loading space-y-4 p-4 sm:p-6"><LoadingPanel label="Loading course details…" rows={2} /><LoadingPanel label="Preparing course workspace…" rows={5} /></div>;
  }

  if (!course) {
    return <div className="mp-course-loading mp-card m-4"><p className="mb-4 text-sm text-rose-600 dark:text-rose-300">Course not found.</p><Button variant="secondary" onClick={() => navigate("/teacher/courses")}>Back to courses</Button></div>;
  }

  return (
    <TeacherCourseLayout
      course={course}
      activeTab={activeTab}
      setActiveTab={handleTabChange}
    >
      {activeTab === "students" && <TabStudents courseId={courseId} />}

      {activeTab === "assessments" && (
        <TabAssessments
          courseId={courseId}
          course={course}
          onCourseUpdated={setCourse}
        />
      )}

      {activeTab === "marks" && (
        <Suspense fallback={<LoadingPanel label="Loading marksheet…" rows={6} />}><TabMarks courseId={courseId} course={course} /></Suspense>
      )}

      {activeTab === "materials" && <TabMaterials courseId={courseId} />}

      {activeTab === "obe" && isObeEligible(course) && (
        <Suspense fallback={<LoadingPanel label="Loading OBE workspace…" rows={4} />}><TabObe courseId={courseId} course={course} onCourseUpdated={setCourse} /></Suspense>
      )}

      {activeTab === "submissions" && (
        <TeacherLabSubmissions courseId={courseId} />
      )}

      {activeTab === "forms" && <TabForms course={course} />}

      {activeTab === "projects" && <TabProjects course={course} />}

      {activeTab === "bill" && (
        <TabSelfStudyBill courseId={courseId} course={course} />
      )}

      {activeTab === "course-file" && (
        <TabCourseFile courseId={courseId} course={course} />
      )}

      {activeTab === "settings" && (
        <TabSettings
          courseId={courseId}
          course={course}
          onCourseUpdated={setCourse}
          onOpenProjects={() => handleTabChange("projects")}
        />
      )}
    </TeacherCourseLayout>
  );
}