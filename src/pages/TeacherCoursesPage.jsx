import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  fetchTeacherCourses,
  createCourseRequest,
  deleteCourseRequest,
  archiveCourseRequest,
  unarchiveCourseRequest,
} from "../services/courseService";
import {
  BUBT_SHIFTS,
  getEquivalentProgramForShift,
  getProgramsForShift,
} from "../constants/bubtAcademicPrograms";
import Swal from "sweetalert2";
import { WorkspaceIcon, WorkspaceMetric } from "../components/TeacherWorkspaceUI";
import "./TeacherWorkspace.css";

export default function TeacherCoursesPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [courses, setCourses] = useState([]);
  const [loadingCourses, setLoadingCourses] = useState(true);
  const [courseError, setCourseError] = useState("");
  const [deletingId, setDeletingId] = useState(null);
  const [viewMode, setViewMode] = useState("active"); // "active" | "archived"
  const [archivingId, setArchivingId] = useState(null);
  const [unarchivingId, setUnarchivingId] = useState(null);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingCourse, setCreatingCourse] = useState(false);
  const [createError, setCreateError] = useState("");
  const [createForm, setCreateForm] = useState(() => getInitialCourseForm());

  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all"); // all | theory | lab | hybrid
  const [semesterFilter, setSemesterFilter] = useState("all");
  const [desktopView, setDesktopView] = useState("list");

  const yearOptions = useMemo(() => {
    const current = new Date().getFullYear();
    const years = [];
    for (let y = current + 10; y >= current - 10; y -= 1) years.push(y);
    return years;
  }, []);

  useEffect(() => {
    if (searchParams.get("create") !== "1") return;

    setCreateError("");
    setShowCreateModal(true);

    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete("create");
    setSearchParams(nextParams, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    const loadCourses = async () => {
      setLoadingCourses(true);
      setCourseError("");
      try {
        const data = await fetchTeacherCourses({
          archived: viewMode === "archived",
        });
        setCourses(data || []);
      } catch (err) {
        console.error(err);
        setCourseError(err?.response?.data?.message || "Server error");
      } finally {
        setLoadingCourses(false);
      }
    };

    loadCourses();
  }, [viewMode]);

  useEffect(() => {
    setSemesterFilter("all");
  }, [viewMode]);

  const openCourse = (course) => {
    if (!course?.id) return;
    navigate(`/teacher/courses/${course.id}`);
  };

  const handleDelete = async (course) => {
    if (!course?.id) return;

    const result = await Swal.fire({
      title: "Delete course?",
      html: `
        <p><strong>${course.code} – ${course.title}</strong></p>
        <p class="text-sm mt-2">
          This will permanently delete:
          <br/>• Students
          <br/>• Assessments
          <br/>• Marks
          <br/>• Issues
        </p>
      `,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#64748b",
      confirmButtonText: "Yes, delete",
      cancelButtonText: "Cancel",
      reverseButtons: true,
      background: document.documentElement.classList.contains("dark")
        ? "#0f172a"
        : "#ffffff",
      color: document.documentElement.classList.contains("dark")
        ? "#e2e8f0"
        : "#0f172a",
    });

    if (!result.isConfirmed) return;

    try {
      setDeletingId(course.id);
      await deleteCourseRequest(course.id);
      setCourses((prev) => prev.filter((c) => c.id !== course.id));

      await Swal.fire({
        title: "Deleted!",
        text: "The course and all related data have been removed.",
        icon: "success",
        timer: 1800,
        showConfirmButton: false,
        background: document.documentElement.classList.contains("dark")
          ? "#0f172a"
          : "#ffffff",
        color: document.documentElement.classList.contains("dark")
          ? "#e2e8f0"
          : "#0f172a",
      });
    } catch (err) {
      console.error(err);
      Swal.fire({
        title: "Error",
        text:
          err?.response?.data?.message ||
          "Failed to delete course. Please try again.",
        icon: "error",
        background: document.documentElement.classList.contains("dark")
          ? "#0f172a"
          : "#ffffff",
        color: document.documentElement.classList.contains("dark")
          ? "#e2e8f0"
          : "#0f172a",
      });
    } finally {
      setDeletingId(null);
    }
  };

  const handleArchive = async (course) => {
    const result = await Swal.fire({
      title: "Archive course?",
      text: `${course.code} - ${course.title} will be moved to Archived Courses.`,
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Yes, archive",
      cancelButtonText: "Cancel",
      reverseButtons: true,
      background: document.documentElement.classList.contains("dark")
        ? "#0f172a"
        : "#ffffff",
      color: document.documentElement.classList.contains("dark")
        ? "#e2e8f0"
        : "#0f172a",
    });

    if (!result.isConfirmed) return;

    try {
      setArchivingId(course.id);
      await archiveCourseRequest(course.id);
      setCourses((prev) => prev.filter((c) => c.id !== course.id));
      Swal.fire({
        title: "Archived!",
        text: "Course moved to Archived Courses.",
        icon: "success",
        background: document.documentElement.classList.contains("dark")
          ? "#0f172a"
          : "#ffffff",
        color: document.documentElement.classList.contains("dark")
          ? "#e2e8f0"
          : "#0f172a",
      });
    } catch (err) {
      Swal.fire({
        title: "Error",
        text: err?.response?.data?.message || "Failed to archive course",
        icon: "error",
        background: document.documentElement.classList.contains("dark")
          ? "#0f172a"
          : "#ffffff",
        color: document.documentElement.classList.contains("dark")
          ? "#e2e8f0"
          : "#0f172a",
      });
    } finally {
      setArchivingId(null);
    }
  };

  const handleUnarchive = async (course) => {
    const result = await Swal.fire({
      title: "Unarchive course?",
      text: `${course.code} - ${course.title} will return to My Courses.`,
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Yes, unarchive",
      cancelButtonText: "Cancel",
      reverseButtons: true,
      background: document.documentElement.classList.contains("dark")
        ? "#0f172a"
        : "#ffffff",
      color: document.documentElement.classList.contains("dark")
        ? "#e2e8f0"
        : "#0f172a",
    });

    if (!result.isConfirmed) return;

    try {
      setUnarchivingId(course.id);
      await unarchiveCourseRequest(course.id);
      setCourses((prev) => prev.filter((c) => c.id !== course.id));
      Swal.fire({
        title: "Restored!",
        text: "Course moved back to My Courses.",
        icon: "success",
        background: document.documentElement.classList.contains("dark")
          ? "#0f172a"
          : "#ffffff",
        color: document.documentElement.classList.contains("dark")
          ? "#e2e8f0"
          : "#0f172a",
      });
    } catch (err) {
      Swal.fire({
        title: "Error",
        text: err?.response?.data?.message || "Failed to unarchive course",
        icon: "error",
        background: document.documentElement.classList.contains("dark")
          ? "#0f172a"
          : "#ffffff",
        color: document.documentElement.classList.contains("dark")
          ? "#e2e8f0"
          : "#0f172a",
      });
    } finally {
      setUnarchivingId(null);
    }
  };

  const openCreateModal = () => {
    setCreateError("");
    setShowCreateModal(true);
  };

  const closeCreateModal = () => {
    if (creatingCourse) return;
    setShowCreateModal(false);
    setCreateError("");
  };

  const handleCreateFormChange = (e) => {
    const { name, value } = e.target;

    setCreateForm((prev) => {
      if (name === "shift") {
        const equivalentDepartment = getEquivalentProgramForShift(
          prev.department,
          value
        );

        return {
          ...prev,
          shift: value,
          department:
            equivalentDepartment || getProgramsForShift(value)[0]?.label || "",
        };
      }

      return {
        ...prev,
        [name]: name === "year" ? Number(value) : value,
      };
    });
  };

  const resetCreateForm = (keepAcademicTerm = true) => {
    setCreateForm((prev) => ({
      ...getInitialCourseForm(),
      semester: keepAcademicTerm ? prev.semester : "Spring",
      year: keepAcademicTerm ? prev.year : new Date().getFullYear(),
      courseType: keepAcademicTerm ? prev.courseType : "theory",
      shift: keepAcademicTerm ? prev.shift : "Day",
      department: keepAcademicTerm
        ? prev.department
        : getProgramsForShift("Day")[0]?.label || "",
    }));
  };

  const handleCreateCourse = async (e) => {
    e.preventDefault();
    setCreateError("");

    const payload = {
      code: createForm.code.trim(),
      title: createForm.title.trim(),
      section: createForm.section.trim(),
      intake: createForm.intake.trim(),
      shift: createForm.shift,
      department: createForm.department,
      semester: createForm.semester,
      year: Number(createForm.year),
      courseType: createForm.courseType,
      creditHours: createForm.courseType === "self_study" ? Number(createForm.creditHours) : null,
    };

    if (
      !payload.code ||
      !payload.title ||
      !payload.section ||
      !payload.shift ||
      !payload.department ||
      !payload.semester ||
      !payload.year
    ) {
      setCreateError(
        "Please fill in shift, department, course code, title, section, semester, and year."
      );
      return;
    }

    if (payload.courseType === "self_study") {
      if (!payload.intake) {
        setCreateError("Intake is required for a Self Study Course.");
        return;
      }
      if (!Number.isFinite(payload.creditHours) || payload.creditHours <= 0) {
        setCreateError("Credit hour must be a number greater than 0 for a Self Study Course.");
        return;
      }
    }

    try {
      setCreatingCourse(true);
      const created = await createCourseRequest(payload);

      if (viewMode !== "active") {
        setViewMode("active");
      } else {
        setCourses((prev) => [created, ...prev]);
      }

      setShowCreateModal(false);
      resetCreateForm(true);

      await Swal.fire({
        icon: "success",
        title: "Course Created",
        text: `${created?.code || payload.code} has been added successfully.`,
        timer: 1600,
        showConfirmButton: false,
        background: document.documentElement.classList.contains("dark")
          ? "#0f172a"
          : "#ffffff",
        color: document.documentElement.classList.contains("dark")
          ? "#e2e8f0"
          : "#0f172a",
      });
    } catch (err) {
      console.error(err);
      const message =
        err?.response?.data?.message ||
        "Failed to create course. Please try again.";
      setCreateError(message);
    } finally {
      setCreatingCourse(false);
    }
  };

  const counts = useMemo(() => {
    const c = { all: courses.length, theory: 0, lab: 0, hybrid: 0, self_study: 0 };
    courses.forEach((x) => {
      const t = (x.courseType || "theory").toLowerCase();
      if (t === "lab") c.lab += 1;
      else if (t === "hybrid") c.hybrid += 1;
      else if (t === "self_study") c.self_study += 1;
      else c.theory += 1;
    });
    return c;
  }, [courses]);

  const archivedSemesterOptions = useMemo(() => {
    if (viewMode !== "archived") return [];

    const semesterRank = { Spring: 1, Summer: 2, Fall: 3 };
    const uniqueTerms = new Map();

    courses.forEach((course) => {
      const semester = String(course.semester || "").trim();
      const year = String(course.year || "").trim();
      if (!semester && !year) return;

      const value = `${semester}::${year}`;
      if (!uniqueTerms.has(value)) {
        uniqueTerms.set(value, {
          value,
          semester,
          year,
          label: [semester, year].filter(Boolean).join(" "),
        });
      }
    });

    return Array.from(uniqueTerms.values()).sort((a, b) => {
      const yearDifference = Number(b.year || 0) - Number(a.year || 0);
      if (yearDifference !== 0) return yearDifference;

      const aRank = semesterRank[a.semester] || 0;
      const bRank = semesterRank[b.semester] || 0;
      if (aRank !== bRank) return bRank - aRank;

      return b.label.localeCompare(a.label, undefined, { numeric: true, sensitivity: "base" });
    });
  }, [courses, viewMode]);

  const filteredCourses = useMemo(() => {
    const q = query.trim().toLowerCase();

    return courses.filter((c) => {
      const t = (c.courseType || "theory").toLowerCase();
      const matchesType = typeFilter === "all" ? true : t === typeFilter;
      const courseTerm = `${String(c.semester || "").trim()}::${String(c.year || "").trim()}`;
      const matchesSemester =
        viewMode !== "archived" || semesterFilter === "all" || courseTerm === semesterFilter;

      const matchesQuery =
        !q ||
        (c.code || "").toLowerCase().includes(q) ||
        (c.title || "").toLowerCase().includes(q) ||
        (c.section || "").toLowerCase().includes(q) ||
        (c.intake || "").toLowerCase().includes(q) ||
        (c.semester || "").toLowerCase().includes(q) ||
        String(c.year || "").toLowerCase().includes(q);

      return matchesType && matchesSemester && matchesQuery;
    });
  }, [courses, query, semesterFilter, typeFilter, viewMode]);

  const courseCounts = useMemo(() => courses.reduce((counts, course) => {
    const type = String(course.courseType || "theory").toLowerCase();
    counts[type] = (counts[type] || 0) + 1;
    return counts;
  }, {}), [courses]);
  const resetFilters = () => { setQuery(""); setTypeFilter("all"); setSemesterFilter("all"); };

  return (
    <div className="tw-workspace tw-courses space-y-4 text-slate-900 dark:text-slate-100" data-view={desktopView}>
      <section className="tw-hero relative overflow-hidden rounded-2xl border border-slate-200/80 bg-gradient-to-r from-white via-slate-50 to-indigo-50 shadow-sm dark:border-slate-800 dark:from-slate-950 dark:via-slate-900 dark:to-indigo-950/20">
        <div className="relative p-4 sm:p-5">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
            <div className="min-w-0">
              <div className="tw-eyebrow hidden md:flex"><WorkspaceIcon name="layers" /> Academic workspace / Courses</div>
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-primary-600 text-white shadow-sm">
                  <BookIcon />
                </div>
                <div className="min-w-0">
                  <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
                    {viewMode === "archived" ? "Archived Courses" : "Manage Your Courses"}
                  </h1>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {viewMode === "archived" ? "Restore older courses whenever needed." : "Search, create and manage your teaching courses."}
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-primary-700"
              >
                <PlusIcon />
                Create Course
              </button>
              <button
                type="button"
                onClick={() => navigate("/teacher/dashboard")}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white/90 px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ArrowLeftIcon />
                Dashboard
              </button>
            </div>
          </div>

          <div className="tw-metrics hidden md:grid" aria-label="Course counts for current collection">
            <WorkspaceMetric icon="layers" label={viewMode === "archived" ? "Archived courses" : "Active courses"} value={loadingCourses || courseError ? "—" : courses.length} active={typeFilter === "all"} onClick={() => setTypeFilter("all")} />
            {[["theory", "Theory", "book"], ["lab", "Laboratory", "flask"], ["hybrid", "Hybrid", "layers"], ["self_study", "Self study", "file"]].map(([type, label, icon]) => (
              <WorkspaceMetric key={type} icon={icon} label={label} value={loadingCourses || courseError ? "—" : courseCounts[type] || 0} active={typeFilter === type} onClick={() => setTypeFilter(type)} />
            ))}
          </div>
          <div className={`tw-course-filters mt-4 grid grid-cols-1 gap-3 ${viewMode === "archived" ? "xl:grid-cols-[auto_minmax(0,1fr)_220px_240px]" : "xl:grid-cols-[auto_minmax(0,1fr)_260px]"}`}>
            <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white/80 p-1 shadow-sm dark:border-slate-700 dark:bg-slate-950/70">
              <button
                type="button"
                onClick={() => setViewMode("active")}
                aria-pressed={viewMode === "active"}
                className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${viewMode === "active" ? "bg-slate-900 text-white shadow-sm dark:bg-primary-600" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"}`}
              >
                My Courses
              </button>
              <button
                type="button"
                onClick={() => setViewMode("archived")}
                aria-pressed={viewMode === "archived"}
                className={`rounded-lg px-4 py-2 text-xs font-semibold transition ${viewMode === "archived" ? "bg-slate-900 text-white shadow-sm dark:bg-primary-600" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"}`}
              >
                Archived
              </button>
            </div>

            <label className="relative block">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500"><SearchIcon /></span>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search courses"
                placeholder="Search code, title, intake, section, semester..."
                className="h-11 w-full rounded-xl border border-slate-200 bg-white/90 pl-10 pr-4 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10 dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
            </label>

            <select
              aria-label="Course type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="h-11 w-full rounded-xl border border-slate-200 bg-white/90 px-4 text-sm text-slate-900 shadow-sm outline-none transition focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10 dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100"
            >
              <option value="all">All Types</option>
              <option value="theory">Theory</option>
              <option value="lab">Lab</option>
              <option value="hybrid">Hybrid</option>
              <option value="self_study">Self Study</option>
            </select>

            {viewMode === "archived" && (
              <select
                value={semesterFilter}
                onChange={(e) => setSemesterFilter(e.target.value)}
                className="h-11 w-full rounded-xl border border-slate-200 bg-white/90 px-4 text-sm text-slate-900 shadow-sm outline-none transition focus:border-primary-500 focus:ring-4 focus:ring-primary-500/10 dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-100"
                aria-label="Filter archived courses by semester"
              >
                <option value="all">All Semesters</option>
                {archivedSemesterOptions.map((term) => (
                  <option key={term.value} value={term.value}>
                    {term.label}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
      </section>

      {courseError && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
          <div className="font-semibold">Could not load courses</div>
          <div className="mt-0.5 opacity-90">{courseError}</div>
        </div>
      )}

      <section className="tw-panel overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950/80">
        <div className="border-b border-slate-100 px-4 py-4 sm:px-5 dark:border-slate-800">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                {viewMode === "archived" ? "Archived Courses" : "Your Courses"}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Showing <span className="font-semibold">{filteredCourses.length}</span> of{" "}
                <span className="font-semibold">{courses.length}</span>
              </p>
            </div>
            <div className="hidden md:flex items-center flex-wrap justify-end gap-3">
              {(query || typeFilter !== "all" || semesterFilter !== "all") && <button type="button" className="tw-quiet" onClick={resetFilters}><WorkspaceIcon name="reset" /> Clear filters</button>}
              <div className="tw-segment" role="group" aria-label="Course layout">
                <button type="button" aria-pressed={desktopView === "list"} onClick={() => setDesktopView("list")}><WorkspaceIcon name="list" /> List</button>
                <button type="button" aria-pressed={desktopView === "grid"} onClick={() => setDesktopView("grid")}><WorkspaceIcon name="grid" /> Grid</button>
              </div>
            </div>
          </div>
        </div>

        {loadingCourses ? (
          <div className="p-4 sm:p-6">
            <div className="grid gap-3">
              <SkeletonRow />
              <SkeletonRow />
              <SkeletonRow />
            </div>
          </div>
        ) : filteredCourses.length === 0 ? (
          <div className="p-8 text-center sm:p-10">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900">
              <BookIcon />
            </div>
            <h3 className="mt-4 text-sm font-semibold text-slate-900 dark:text-white">
              No courses found
            </h3>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Try changing the filters or create a new course.
            </p>

            <button
              onClick={openCreateModal}
              className="mt-5 inline-flex items-center gap-2 rounded-2xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 dark:bg-primary-600 dark:hover:bg-primary-700"
            >
              <PlusIcon />
              Create Course
            </button>
          </div>
        ) : (
          <>
            <div className="tw-course-table hidden w-full overflow-x-auto md:block">
              <table className="w-full min-w-[960px] table-fixed text-sm">
                <colgroup>
                  <col className="w-[110px]" />
                  <col className="w-[32%]" />
                  <col className="w-[100px]" />
                  <col className="w-[100px]" />
                  <col className="w-[120px]" />
                  <col className="w-[90px]" />
                  <col className="w-[220px]" />
                </colgroup>

                <thead className="bg-slate-50 dark:bg-slate-900/80">
                  <tr className="border-b border-slate-200 dark:border-slate-800">
                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide whitespace-nowrap text-slate-600 dark:text-slate-400">
                      Code
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                      Title
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide whitespace-nowrap text-slate-600 dark:text-slate-400">
                      Intake
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide whitespace-nowrap text-slate-600 dark:text-slate-400">
                      Section
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide whitespace-nowrap text-slate-600 dark:text-slate-400">
                      Semester
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide whitespace-nowrap text-slate-600 dark:text-slate-400">
                      Year
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wide whitespace-nowrap text-slate-600 dark:text-slate-400">
                      Actions
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredCourses.map((c) => (
                    <DesktopCourseRow
                      key={c.id}
                      course={c}
                      viewMode={viewMode}
                      openCourse={openCourse}
                      handleArchive={handleArchive}
                      handleUnarchive={handleUnarchive}
                      handleDelete={handleDelete}
                      deletingId={deletingId}
                      archivingId={archivingId}
                      unarchivingId={unarchivingId}
                    />
                  ))}
                </tbody>
              </table>
            </div>

            <div className="tw-course-cards grid gap-4 p-4 md:hidden">
              {filteredCourses.map((c) => (
                <MobileCourseCard
                  key={c.id}
                  course={c}
                  viewMode={viewMode}
                  openCourse={openCourse}
                  handleArchive={handleArchive}
                  handleUnarchive={handleUnarchive}
                  handleDelete={handleDelete}
                  deletingId={deletingId}
                  archivingId={archivingId}
                  unarchivingId={unarchivingId}
                />
              ))}
            </div>
          </>
        )}
      </section>

      {showCreateModal && (
        <CreateCourseModal
          form={createForm}
          yearOptions={yearOptions}
          creating={creatingCourse}
          error={createError}
          onChange={handleCreateFormChange}
          onSubmit={handleCreateCourse}
          onClose={closeCreateModal}
          onReset={() => resetCreateForm(false)}
        />
      )}
    </div>
  );
}


function getInitialCourseForm() {
  return {
    code: "",
    title: "",
    section: "",
    intake: "",
    semester: "Spring",
    year: new Date().getFullYear(),
    courseType: "theory",
    creditHours: "",
    shift: "Day",
    department: getProgramsForShift("Day")[0]?.label || "",
  };
}

function CreateCourseModal({
  form,
  yearOptions,
  creating,
  error,
  onChange,
  onSubmit,
  onClose,
  onReset,
}) {
  const availablePrograms = getProgramsForShift(form.shift);

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-5">
      <button
        type="button"
        className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm"
        onClick={onClose}
        aria-label="Close create course modal"
      />

      <form
        onSubmit={onSubmit}
        className="relative flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-950"
      >
        <div className="relative overflow-hidden border-b border-slate-100 bg-gradient-to-br from-white via-slate-50 to-violet-50 px-4 py-4 dark:border-slate-800 dark:from-slate-950 dark:via-slate-900 dark:to-violet-950/40 sm:px-6 sm:py-5">
          <div className="absolute -right-14 -top-16 h-40 w-40 rounded-full bg-violet-200/40 blur-3xl dark:bg-violet-500/10" />
          <div className="absolute -left-10 bottom-0 h-32 w-32 rounded-full bg-sky-200/40 blur-3xl dark:bg-sky-500/10" />

          <div className="relative flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-2 rounded-full border border-primary-200 bg-white/90 px-3 py-1 text-xs font-semibold text-primary-700 shadow-sm dark:border-primary-900/50 dark:bg-slate-900/80 dark:text-primary-300">
                <PlusIcon />
                Course Setup
              </div>
              <h2 className="mt-3 text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
                Create New Course
              </h2>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600 dark:text-slate-300">
                Add the course details here. After creation, teachers can open the course and update details later from Settings.
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              disabled={creating}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              aria-label="Close"
            >
              <XIcon />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
            <div className="border-b border-slate-100 px-4 py-4 dark:border-slate-800 sm:px-5">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-violet-100 bg-violet-50 text-violet-700 dark:border-violet-500/20 dark:bg-violet-500/10 dark:text-violet-300">
                  <PlusIcon />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    Course Information
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Intake is optional, so older courses without intake will continue to work normally.
                  </p>
                </div>
              </div>
            </div>

            <div className="p-4 sm:p-5">
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <ModalField label="Shift" hint="Department options change with shift">
                  <select
                    name="shift"
                    value={form.shift}
                    onChange={onChange}
                    className={modalInputClass}
                    required
                  >
                    {BUBT_SHIFTS.map((shift) => (
                      <option key={shift} value={shift}>
                        {shift}
                      </option>
                    ))}
                  </select>
                </ModalField>

                <ModalField
                  label="Department"
                  hint="Bachelor program shown according to the selected shift"
                >
                  <select
                    name="department"
                    value={form.department}
                    onChange={onChange}
                    className={modalInputClass}
                    required
                  >
                    {availablePrograms.map((program) => (
                      <option key={program.key} value={program.label}>
                        {program.label}
                      </option>
                    ))}
                  </select>
                </ModalField>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
                <ModalField label="Course Code" hint="Example: CSE-207">
                  <input
                    type="text"
                    name="code"
                    value={form.code}
                    onChange={onChange}
                    placeholder="CSE-207"
                    className={modalInputClass}
                    required
                  />
                </ModalField>

                <ModalField label="Course Title" hint="Example: Database Systems">
                  <input
                    type="text"
                    name="title"
                    value={form.title}
                    onChange={onChange}
                    placeholder="Database Systems"
                    className={modalInputClass}
                    required
                  />
                </ModalField>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
                <ModalField label="Course Type">
                  <select
                    name="courseType"
                    value={form.courseType}
                    onChange={onChange}
                    className={modalInputClass}
                  >
                    <option value="theory">Theory Course</option>
                    <option value="lab">Lab Course</option>
                    <option value="hybrid">Hybrid Course</option>
                    <option value="self_study">Self Study Course</option>
                  </select>
                </ModalField>

                {form.courseType === "self_study" && (
                  <ModalField label="Credit Hour" hint="Example: 3">
                    <input
                      type="number"
                      name="creditHours"
                      min="0.5"
                      step="0.5"
                      value={form.creditHours || ""}
                      onChange={onChange}
                      placeholder="3"
                      className={modalInputClass}
                      required
                    />
                  </ModalField>
                )}

                <ModalField label="Section" hint="Example: 54/5">
                  <input
                    type="text"
                    name="section"
                    value={form.section}
                    onChange={onChange}
                    placeholder="54/5"
                    className={modalInputClass}
                    required
                  />
                </ModalField>

                <ModalField label="Intake" hint={form.courseType === "self_study" ? "Required. Multiple intakes: 47, 51" : "Example: 54"}>
                  <input
                    type="text"
                    name="intake"
                    value={form.intake || ""}
                    onChange={onChange}
                    placeholder="54"
                    className={modalInputClass}
                    required={form.courseType === "self_study"}
                  />
                </ModalField>

                <ModalField label="Semester">
                  <select
                    name="semester"
                    value={form.semester}
                    onChange={onChange}
                    className={modalInputClass}
                    required
                  >
                    <option value="Spring">Spring</option>
                    <option value="Summer">Summer</option>
                    <option value="Fall">Fall</option>
                  </select>
                </ModalField>

                <ModalField label="Year">
                  <select
                    name="year"
                    value={form.year}
                    onChange={onChange}
                    className={modalInputClass}
                    required
                  >
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </ModalField>
              </div>

              <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4 dark:border-slate-700 dark:bg-slate-950/80">
                <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Live Preview
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                  <span className="rounded-full border border-slate-200 bg-white px-3 py-1 font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                    {form.code || "Course Code"}
                  </span>
                  <span className="text-slate-700 dark:text-slate-200">
                    {form.title || "Course Title"}
                  </span>
                  <span className="text-slate-400 dark:text-slate-500">•</span>
                  <span className="text-slate-600 dark:text-slate-300">
                    {form.shift || "Shift"}
                  </span>
                  <span className="text-slate-400 dark:text-slate-500">•</span>
                  <span className="text-slate-600 dark:text-slate-300">
                    {form.department || "Department"}
                  </span>
                  <span className="text-slate-400 dark:text-slate-500">•</span>
                  <span className="text-slate-600 dark:text-slate-300">
                    Section {form.section || "—"}
                  </span>
                  <span className="text-slate-400 dark:text-slate-500">•</span>
                  <span className="text-slate-600 dark:text-slate-300">
                    Intake {form.intake || "—"}
                  </span>
                  <span className="text-slate-400 dark:text-slate-500">•</span>
                  <span className="text-slate-600 dark:text-slate-300">
                    {form.semester} {form.year}
                  </span>
                </div>
              </div>

              {error && (
                <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
                  {error}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-slate-100 bg-slate-50/80 px-4 py-4 dark:border-slate-800 dark:bg-slate-900/70 sm:px-6 md:flex-row md:items-center md:justify-between">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Course code is locked after creation. Other details, including intake, can be updated from course Settings.
          </p>

          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onReset}
              disabled={creating}
              className="rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={creating}
              className="rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-primary-600/20 transition hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-60 dark:shadow-primary-900/30"
            >
              {creating ? (
                <>
                  <SpinnerIcon />
                  Creating...
                </>
              ) : (
                <>
                  <PlusIcon />
                  Create Course
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

const modalInputClass =
  "h-12 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 text-sm text-slate-900 shadow-sm outline-none transition focus:border-primary-500 focus:bg-white focus:ring-4 focus:ring-primary-500/10 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900";

function ModalField({ label, hint, children }) {
  return (
    <div>
      <label className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">
        {label}
      </label>
      {children}
      {hint ? <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{hint}</p> : null}
    </div>
  );
}

function DesktopCourseRow({
  course,
  viewMode,
  openCourse,
  handleArchive,
  handleUnarchive,
  handleDelete,
  deletingId,
  archivingId,
  unarchivingId,
}) {
  const { badgeClass, label } = getCourseTypeMeta(course.courseType);

  return (
    <tr className="tw-course-row transition hover:bg-slate-50 dark:hover:bg-slate-900/60">
      <td className="whitespace-nowrap px-4 py-4 font-semibold text-slate-900 dark:text-slate-100">
        <span className="tw-course-code">{course.code}</span>
      </td>

      <td className="px-4 py-4">
        <button
          type="button"
          onClick={() => openCourse(course)}
          className="tw-course-title block w-full min-w-0 text-left"
          title="Open course"
        >
          <div className="flex min-w-0 items-center gap-2">
            <span className="tw-course-name truncate font-medium text-slate-900 transition hover:text-primary-700 dark:text-slate-100 dark:hover:text-primary-300">
              {course.title}
            </span>
            <span
              className={`shrink-0 inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${badgeClass}`}
            >
              {label}
            </span>
          </div>
          <div className="tw-course-duplicate mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
            {course.semester || "-"} • {course.year || "-"} • Intake {course.intake || "-"} • Section {course.section || "-"}
          </div>
        </button>
      </td>

      <td className="whitespace-nowrap px-4 py-4 text-slate-600 dark:text-slate-300">
        {course.intake || "-"}
      </td>
      <td className="whitespace-nowrap px-4 py-4 text-slate-600 dark:text-slate-300">
        {course.section || "-"}
      </td>
      <td className="whitespace-nowrap px-4 py-4 text-slate-600 dark:text-slate-300">
        {course.semester || "-"}
      </td>
      <td className="whitespace-nowrap px-4 py-4 text-slate-600 dark:text-slate-300">
        {course.year || "-"}
      </td>

      <td className="px-4 py-4 text-right">
        <div className="flex flex-wrap justify-end gap-1.5">
          <ActionButton
            onClick={() => openCourse(course)}
            className="border-primary-200 text-primary-700 hover:bg-primary-50 dark:border-primary-900/60 dark:text-primary-300 dark:hover:bg-primary-950/40"
          >
            <ArrowRightIcon />
            Open
          </ActionButton>

          {viewMode === "active" ? (
            <ActionButton
              onClick={() => handleArchive(course)}
              disabled={archivingId === course.id}
              className="border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-900"
            >
              {archivingId === course.id ? (
                <>
                  <SpinnerIcon />
                  Archiving...
                </>
              ) : (
                <>
                  <ArchiveIcon />
                  Archive
                </>
              )}
            </ActionButton>
          ) : (
            <ActionButton
              onClick={() => handleUnarchive(course)}
              disabled={unarchivingId === course.id}
              className="border-emerald-200 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-900/50 dark:text-emerald-300 dark:hover:bg-emerald-950/30"
            >
              {unarchivingId === course.id ? (
                <>
                  <SpinnerIcon />
                  Restoring...
                </>
              ) : (
                <>
                  <RestoreIcon />
                  Unarchive
                </>
              )}
            </ActionButton>
          )}

          <ActionButton
            onClick={() => handleDelete(course)}
            disabled={deletingId === course.id}
            className="border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-300 dark:hover:bg-red-950/30"
          >
            {deletingId === course.id ? (
              <>
                <SpinnerIcon />
                Deleting...
              </>
            ) : (
              <>
                <TrashIcon />
                Delete
              </>
            )}
          </ActionButton>
        </div>
      </td>
    </tr>
  );
}

function MobileCourseCard({
  course,
  viewMode,
  openCourse,
  handleArchive,
  handleUnarchive,
  handleDelete,
  deletingId,
  archivingId,
  unarchivingId,
}) {
  const { badgeClass, label } = getCourseTypeMeta(course.courseType);

  return (
    <div className="tw-course-card rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/70">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {course.code}
          </div>
          <button
            type="button"
            onClick={() => openCourse(course)}
            className="mt-1 block text-left text-base font-semibold leading-6 text-slate-900 dark:text-white"
          >
            {course.title}
          </button>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold ${badgeClass}`}
        >
          {label}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 rounded-2xl bg-slate-50 p-3 text-center dark:bg-slate-950/80">
        <InfoTile label="Intake" value={course.intake || "-"} />
        <InfoTile label="Section" value={course.section || "-"} />
        <InfoTile label="Semester" value={course.semester || "-"} />
        <InfoTile label="Year" value={course.year || "-"} />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => openCourse(course)}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary-600 px-3 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-primary-700"
        >
          <ArrowRightIcon />
          Open
        </button>

        {viewMode === "active" ? (
          <button
            type="button"
            onClick={() => handleArchive(course)}
            disabled={archivingId === course.id}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {archivingId === course.id ? (
              <>
                <SpinnerIcon />
                Archiving...
              </>
            ) : (
              <>
                <ArchiveIcon />
                Archive
              </>
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => handleUnarchive(course)}
            disabled={unarchivingId === course.id}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-white px-3 py-2.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-60 dark:border-emerald-900/50 dark:bg-slate-950 dark:text-emerald-300 dark:hover:bg-emerald-950/30"
          >
            {unarchivingId === course.id ? (
              <>
                <SpinnerIcon />
                Restoring...
              </>
            ) : (
              <>
                <RestoreIcon />
                Unarchive
              </>
            )}
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={() => handleDelete(course)}
        disabled={deletingId === course.id}
        className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-3 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60 dark:border-red-900/50 dark:bg-slate-950 dark:text-red-300 dark:hover:bg-red-950/30"
      >
        {deletingId === course.id ? (
          <>
            <SpinnerIcon />
            Deleting...
          </>
        ) : (
          <>
            <TrashIcon />
            Delete Course
          </>
        )}
      </button>
    </div>
  );
}

function StatCard({ label, value }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white/80 px-4 py-3 shadow-sm backdrop-blur dark:border-slate-800 dark:bg-slate-950/60">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {label}
      </div>
      <div className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
        {value}
      </div>
    </div>
  );
}

function InfoTile({ label, value }) {
  return (
    <div>
      <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {label}
      </div>
      <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
        {value}
      </div>
    </div>
  );
}

function ActionButton({ children, className = "", ...props }) {
  return (
    <button
      type="button"
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-lg border bg-white px-2 py-1.5 text-[11px] font-semibold transition disabled:opacity-60 dark:bg-slate-950 ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

function getCourseTypeMeta(courseType) {
  const type = (courseType || "theory").toLowerCase();

  if (type === "lab") {
    return {
      label: "Lab",
      badgeClass:
        "border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300",
    };
  }

  if (type === "hybrid") {
    return {
      label: "Hybrid",
      badgeClass:
        "border border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-900/50 dark:bg-violet-950/30 dark:text-violet-300",
    };
  }

  if (type === "self_study") {
    return {
      label: "Self Study",
      badgeClass:
        "border border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300",
    };
  }

  return {
    label: "Theory",
    badgeClass:
      "border border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-sky-300",
  };
}

function SkeletonRow() {
  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900/60">
      <div className="h-3 w-24 rounded bg-slate-200 dark:bg-slate-700" />
      <div className="mt-3 h-3 w-64 max-w-full rounded bg-slate-200 dark:bg-slate-700" />
    </div>
  );
}

function BookIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M4 19a2 2 0 0 0 2 2h14V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2z" />
      <path d="M4 7h16" />
    </svg>
  );
}

function XIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function ArrowLeftIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M15 18l-6-6 6-6" />
    </svg>
  );
}

function ArrowRightIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M5 12h14M13 5l7 7-7 7" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M21 21l-4.3-4.3" />
      <path d="M10.5 18a7.5 7.5 0 1 1 0-15 7.5 7.5 0 0 1 0 15z" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M19 6l-1 14H6L5 6" />
      <path d="M10 11v6M14 11v6" />
    </svg>
  );
}

function ArchiveIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M21 8v13H3V8" />
      <path d="M1 3h22v5H1z" />
      <path d="M10 12h4" />
    </svg>
  );
}

function RestoreIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M3 7v6h6" />
      <path d="M21 17a9 9 0 0 1-15.5 3.5L3 19" />
      <path d="M21 7a9 9 0 0 0-15.5-3.5L3 5" />
    </svg>
  );
}

function SpinnerIcon() {
  return (
    <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 0 1 8-8v3a5 5 0 0 0-5 5H4z" />
    </svg>
  );
}