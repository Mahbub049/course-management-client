// client/src/pages/TeacherAttendancePage.jsx

import { useEffect, useMemo, useRef, useState } from "react";
import { fetchTeacherCourses } from "../services/courseService";
import { getCourseStudents } from "../services/enrollmentService";
import {
  createAttendanceRecord,
  createAttendanceBulk,
  fetchAttendanceDay,
  updateAttendanceDay,
  deleteAttendanceDay,
  copyAttendancePeriod,
} from "../services/attendanceService";
import Swal from "sweetalert2";
import AttendanceSessionDatePicker from "../components/AttendanceSessionDatePicker";
import useAttendanceSessions from "../hooks/useAttendanceSessions";
import { getMyRoutine } from "../services/routineService";
import { getDhakaAttendanceTime, findCurrentAttendanceCourse } from "../utils/attendanceRoutine";
import "./TeacherAttendancePage.css";

const sortStudentsByRoll = (studentList = []) => {
  return [...studentList].sort((a, b) => {
    const rollA = String(a?.roll ?? "").trim();
    const rollB = String(b?.roll ?? "").trim();

    return rollA.localeCompare(rollB, undefined, {
      numeric: true,
      sensitivity: "base",
    });
  });
};

const getCourseTermValue = (course) =>
  `${String(course?.semester || "").trim()}::${String(course?.year || "").trim()}`;

const buildSemesterOptions = (courseList = []) => {
  const semesterRank = { Spring: 1, Summer: 2, Fall: 3 };
  const unique = new Map();

  courseList.forEach((course) => {
    const semester = String(course?.semester || "").trim();
    const year = String(course?.year || "").trim();
    if (!semester && !year) return;
    const value = `${semester}::${year}`;
    if (!unique.has(value)) {
      unique.set(value, {
        value,
        semester,
        year,
        label: [semester, year].filter(Boolean).join(" "),
      });
    }
  });

  return Array.from(unique.values()).sort((a, b) => {
    const yearDifference = Number(b.year || 0) - Number(a.year || 0);
    if (yearDifference !== 0) return yearDifference;
    const rankDifference = (semesterRank[b.semester] || 0) - (semesterRank[a.semester] || 0);
    if (rankDifference !== 0) return rankDifference;
    return b.label.localeCompare(a.label, undefined, { numeric: true, sensitivity: "base" });
  });
};

export default function TeacherAttendancePage() {
  const dateInputRef = useRef(null);
  const openedAt = useRef(new Date());
  const manualSelection = useRef(false);
  const [routineMatch, setRoutineMatch] = useState(null);
  const copyTargetDateRef = useRef(null);
  const copyReviewRef = useRef(null);

  const [courses, setCourses] = useState([]);
  const [loadingCourses, setLoadingCourses] = useState(true);
  const [courseError, setCourseError] = useState("");
  const [archivedCourses, setArchivedCourses] = useState([]);
  const [archivedCoursesLoaded, setArchivedCoursesLoaded] = useState(false);
  const [loadingArchivedCourses, setLoadingArchivedCourses] = useState(false);
  const [archivedCourseError, setArchivedCourseError] = useState("");
  const [archiveSemester, setArchiveSemester] = useState("");
  const [archiveSessionState, setArchiveSessionState] = useState(null); // null | "existing" | "new"

  const [mode, setMode] = useState("create"); // "create" | "update" | "delete" | "archive"
  const [entryMode, setEntryMode] = useState("single"); // "single" | "bulk"

  const [form, setForm] = useState({
    courseId: "",
    date: getDhakaAttendanceTime(openedAt.current).date,
    period: 1,
    numClasses: 1,
    startPeriod: 1,
  });

  const [students, setStudents] = useState([]);
  const [showSheet, setShowSheet] = useState(false);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [studentsError, setStudentsError] = useState("");

  // roll -> present
  const [attendance, setAttendance] = useState({});
  const [saving, setSaving] = useState(false);
  const [sessionRevision, setSessionRevision] = useState(0);

  const [copyOpen, setCopyOpen] = useState(false);
  const [copyLoading, setCopyLoading] = useState(false);
  const [copyError, setCopyError] = useState("");
  const [copyPreview, setCopyPreview] = useState(null);
  const [copyDecisions, setCopyDecisions] = useState({});
  const [copyForm, setCopyForm] = useState({
    courseId: "",
    targetCourseId: "",
    sourceDate: "",
    sourcePeriod: "",
    targetDate: "",
    targetPeriod: 2,
    overwrite: false,
  });

  const isExistingMode = mode === "update" || mode === "delete";
  const editSessionState = useAttendanceSessions(form.courseId, isExistingMode, sessionRevision);
  const existingSessions = useMemo(
    () => editSessionState.sessions.filter((session) => session.editable),
    [editSessionState.sessions]
  );
  const selectedDayPeriods = useMemo(
    () => existingSessions.filter((session) => session.date === form.date).map((session) => Number(session.period)),
    [existingSessions, form.date]
  );
  const validEditSelection = Boolean(form.courseId && form.date && selectedDayPeriods.includes(Number(form.period)));

  const copySessionState = useAttendanceSessions(copyForm.courseId, copyOpen, sessionRevision);
  const sourceDayPeriods = useMemo(
    () => copySessionState.sessions.filter((session) => session.date === copyForm.sourceDate).map((session) => Number(session.period)),
    [copySessionState.sessions, copyForm.sourceDate]
  );
  const validCopySource = Boolean(copyForm.sourceDate && sourceDayPeriods.includes(Number(copyForm.sourcePeriod)));
  const copyCourses = mode === "archive" ? archivedCourses : courses;
  const targetCopyCourseId = copyForm.targetCourseId || copyForm.courseId;
  const copySameSession = targetCopyCourseId === copyForm.courseId && copyForm.sourceDate === copyForm.targetDate && Number(copyForm.sourcePeriod) === Number(copyForm.targetPeriod);
  const copyPending = copyPreview?.unmatched.filter(student => typeof copyDecisions[student.roll] !== "boolean").length || 0;
  useEffect(() => {
    if (copyPreview) copyReviewRef.current?.scrollIntoView({ block: "nearest" });
  }, [copyPreview]);
  const updateCopyForm = (changes) => {
    setCopyForm(prev => ({ ...prev, ...changes }));
    setCopyPreview(null);
    setCopyDecisions({});
    setCopyError("");
  };

  useEffect(() => {
    let active = true;
    const courseRequest = fetchTeacherCourses();
    // Start in parallel; routine loading must not delay manual course selection.
    const routineRequest = getMyRoutine().catch(() => null);
    courseRequest.then(data => {
      if (!active) return;
      setCourses(data || []);
      setLoadingCourses(false);
    }).catch(err => {
      if (!active) return;
      setCourseError(err?.response?.data?.message || "Failed to load your courses.");
      setLoadingCourses(false);
    });
    Promise.all([courseRequest, routineRequest]).then(([data, routineData]) => {
      if (!active || manualSelection.current) return;
      const match = findCurrentAttendanceCourse(routineData?.routine, data, openedAt.current);
      if (!match) return;
      setForm(prev => manualSelection.current || prev.courseId ? prev : { ...prev, courseId: match.courseId });
      setRoutineMatch(match);
    }).catch(() => { /* Manual attendance remains available. */ });
    return () => { active = false; };
  }, []);

  const archivedSemesterOptions = useMemo(
    () => buildSemesterOptions(archivedCourses),
    [archivedCourses]
  );

  const archivedCoursesForSemester = useMemo(() => {
    if (!archiveSemester) return [];
    return archivedCourses
      .filter((course) => getCourseTermValue(course) === archiveSemester)
      .sort((a, b) => {
        const codeCompare = String(a?.code || "").localeCompare(String(b?.code || ""), undefined, { numeric: true, sensitivity: "base" });
        if (codeCompare !== 0) return codeCompare;
        return String(a?.section || "").localeCompare(String(b?.section || ""), undefined, { numeric: true, sensitivity: "base" });
      });
  }, [archivedCourses, archiveSemester]);

  const availableCourses = mode === "archive" ? archivedCoursesForSemester : courses;
  const selectedCourse = useMemo(
    () => availableCourses.find((c) => (c._id || c.id) === form.courseId),
    [availableCourses, form.courseId]
  );

  const changeMode = (nextMode) => {
    if (nextMode === mode) return;
    manualSelection.current = true;
    setRoutineMatch(null);
    setMode(nextMode);
    setShowSheet(false);
    setStudents([]);
    setAttendance({});
    setStudentsError("");
    setArchiveSessionState(null);
    setForm((prev) => ({ ...prev, courseId: "", date: nextMode === "create" ? getDhakaAttendanceTime().date : "", period: nextMode === "update" || nextMode === "delete" ? "" : 1 }));
  };

  const openArchiveMode = async () => {
    changeMode("archive");
    setArchivedCourseError("");
    if (archivedCoursesLoaded || loadingArchivedCourses) return;

    try {
      setLoadingArchivedCourses(true);
      const data = await fetchTeacherCourses({ archived: true });
      const list = data || [];
      setArchivedCourses(list);
      setArchivedCoursesLoaded(true);
      const firstTerm = buildSemesterOptions(list)[0]?.value || "";
      setArchiveSemester((current) => current || firstTerm);
    } catch (err) {
      console.error(err);
      setArchivedCourseError(err?.response?.data?.message || "Failed to load archived courses.");
    } finally {
      setLoadingArchivedCourses(false);
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    manualSelection.current = true;
    if (name === "courseId" || name === "date") setRoutineMatch(null);
    setForm((prev) => ({
      ...prev,
      [name]: value,
      ...(name === "courseId" ? { date: mode === "create" ? prev.date : "", period: isExistingMode ? "" : prev.period } : {}),
    }));
    if (["courseId", "date", "period"].includes(name)) {
      resetSheet();
      setStudentsError("");
    }
  };

  const selectExistingDate = (date) => {
    const firstPeriod = existingSessions.find((session) => session.date === date)?.period;
    setForm((prev) => ({ ...prev, date, period: firstPeriod ?? "" }));
    resetSheet();
    setStudentsError("");
  };

  const toggleStudent = (roll) => {
    setAttendance((prev) => ({
      ...prev,
      [roll]: !prev[roll],
    }));
  };

  const areAllChecked = useMemo(() => {
    if (!students.length) return false;
    return students.every((s) => attendance[s.roll]);
  }, [students, attendance]);

  const presentCount = useMemo(() => {
    return students.filter((s) => !!attendance[s.roll]).length;
  }, [students, attendance]);

  const absentCount = useMemo(() => {
    return students.length - presentCount;
  }, [students, presentCount]);

  const toggleAllStudents = () => {
    const newValue = !areAllChecked;
    const updated = {};
    students.forEach((s) => {
      updated[s.roll] = newValue;
    });
    setAttendance(updated);
  };

  const resetSheet = () => {
    setShowSheet(false);
    setStudents([]);
    setAttendance({});
    setArchiveSessionState(null);
  };

  const handleLoadStudents = async (e) => {
    e.preventDefault();

    if (mode === "archive" && !archiveSemester) {
      setStudentsError("Please select an archived semester first.");
      return;
    }

    if (!form.courseId || !form.date) {
      setStudentsError("Please select both course and date.");
      return;
    }

    if (mode === "update" && !validEditSelection) {
      setStudentsError("Choose a date and period with existing attendance.");
      return;
    }

    if ((mode === "update" || mode === "delete" || mode === "archive") && !form.period) {
      setStudentsError(
        mode === "delete"
          ? "Please select a period to delete."
          : mode === "archive"
            ? "Please select a period for the archived attendance."
            : "Please select a period to update."
      );
      return;
    }

    setStudentsError("");
    setLoadingStudents(true);

    try {
      const data = await getCourseStudents(form.courseId);
      const list = sortStudentsByRoll(Array.isArray(data) ? data : []);
      setStudents(list);
      setShowSheet(list.length > 0);

      const initialAttendance = {};
      list.forEach((s) => {
        initialAttendance[s.roll] = true;
      });

      if (mode === "create") {
        setAttendance(initialAttendance);
        return;
      }

      try {
        const day = await fetchAttendanceDay(
          form.courseId,
          form.date,
          Number(form.period)
        );

        const map = {};
        list.forEach((s) => {
          map[s.roll] = false;
        });

        (day.records || []).forEach((r) => {
          map[String(r.roll)] = !!r.present;
        });

        setAttendance(map);
        if (mode === "archive") {
          setArchiveSessionState("existing");
        }
      } catch (err) {
        const message = err?.response?.data?.message || "";
        const attendanceMissing =
          mode === "archive" &&
          err?.response?.status === 404 &&
          /no attendance found/i.test(message);

        if (attendanceMissing) {
          // Archived courses may need a missed date/period added later.
          // Prepare a brand-new attendance session instead of blocking the teacher.
          setAttendance(initialAttendance);
          setArchiveSessionState("new");
          setStudentsError("");
        } else {
          console.error(err);
          setStudentsError(
            message || "No attendance found for this date and period."
          );
          setAttendance({});
          setShowSheet(false);
          setStudents([]);
          if (mode === "update") setSessionRevision((revision) => revision + 1);
          if (mode === "archive") setArchiveSessionState(null);
        }
      }
    } catch (err) {
      console.error(err);
      setStudentsError(
        err?.response?.data?.message ||
        "Failed to load students for this course."
      );
      setStudents([]);
      setAttendance({});
      setShowSheet(false);
    } finally {
      setLoadingStudents(false);
    }
  };

  const handleSubmitAttendance = async (e) => {
    e.preventDefault();
    if (!students.length) return;

    setSaving(true);

    try {
      const baseRecords = students.map((s) => ({
        roll: s.roll,
        present: !!attendance[s.roll],
      }));

      if (mode === "create") {
        if (entryMode === "single") {
          const payload = {
            courseId: form.courseId,
            date: form.date,
            period: Number(form.period),
            records: baseRecords,
          };

          await createAttendanceRecord(payload);

          await Swal.fire({
            icon: "success",
            title: "Attendance Submitted",
            text: `Attendance saved for Period ${Number(form.period)}.`,
            confirmButtonText: "OK",
          });

          resetSheet();
        } else {
          const payload = {
            courseId: form.courseId,
            date: form.date,
            numClasses: Number(form.numClasses),
            startPeriod: Number(form.startPeriod),
            records: baseRecords,
          };

          const res = await createAttendanceBulk(payload);

          const created = (res.createdPeriods || []).join(", ");
          const skipped = (res.skippedPeriods || []).join(", ");

          let msg = "Bulk attendance completed. ";
          if (created) msg += `Created: [${created}]. `;
          if (skipped) msg += `Skipped: [${skipped}].`;

          await Swal.fire({
            icon: "success",
            title: "Attendance Submitted",
            text: msg.trim(),
            confirmButtonText: "OK",
          });

          resetSheet();
        }
      } else {
        const payload = {
          courseId: form.courseId,
          date: form.date,
          period: Number(form.period),
          records: baseRecords,
        };

        if (mode === "archive" && archiveSessionState === "new") {
          await createAttendanceRecord(payload);

          await Swal.fire({
            icon: "success",
            title: "Archived Attendance Created",
            text: `A new attendance session was created for ${form.date}, Period ${Number(form.period)}.`,
            confirmButtonText: "OK",
          });
        } else {
          await updateAttendanceDay(payload);

          await Swal.fire({
            icon: "success",
            title: mode === "archive" ? "Archived Attendance Updated" : "Attendance Updated",
            text: `Attendance updated for Period ${Number(form.period)}.`,
            confirmButtonText: "OK",
          });
        }

        resetSheet();
        setSessionRevision((revision) => revision + 1);
      }
    } catch (err) {
      console.error(err);
      await Swal.fire({
        icon: "error",
        title: "Failed",
        text: err?.response?.data?.message || "Failed to save attendance.",
        confirmButtonText: "OK",
      });
    } finally {
      setSaving(false);
    }
  };

  const openCopyAttendance = () => {
    manualSelection.current = true;
    const fallbackCourses = mode === "archive" ? archivedCoursesForSemester : courses;
    const fallbackCourse = form.courseId || (fallbackCourses[0]?._id || fallbackCourses[0]?.id || "");
    const sourceIsLoaded = mode === "archive" && archiveSessionState === "existing";
    setCopyForm({
      courseId: fallbackCourse,
      targetCourseId: "",
      sourceDate: sourceIsLoaded ? form.date : "",
      sourcePeriod: sourceIsLoaded ? form.period : "",
      targetDate: sourceIsLoaded ? "" : form.date || "",
      targetPeriod: sourceIsLoaded ? Number(form.period) : 2,
      overwrite: false,
    });
    setCopyError("");
    setCopyPreview(null);
    setCopyDecisions({});
    setCopyOpen(true);
  };

  const closeCopyAttendance = () => {
    if (copyLoading) return;
    setCopyOpen(false);
    setCopyError("");
  };

  const handleCopyAttendance = async (e) => {
    e.preventDefault();
    if (copyLoading) return;
    setCopyError("");
    if (!copyForm.courseId || !targetCopyCourseId || !validCopySource || !copyForm.targetDate || !copyForm.targetPeriod || copySameSession) {
      setCopyError("Select a recorded source and a different target session.");
      return;
    }
    if (copyPreview && copyPending) return;
    setCopyLoading(true);
    try {
      const payload = {
        sourceCourseId: copyForm.courseId, targetCourseId: targetCopyCourseId,
        sourceDate: copyForm.sourceDate, sourcePeriod: Number(copyForm.sourcePeriod),
        targetDate: copyForm.targetDate, targetPeriod: Number(copyForm.targetPeriod), overwrite: copyForm.overwrite,
      };
      if (!copyPreview) {
        const review = await copyAttendancePeriod({ ...payload, preview: true });
        setCopyPreview(review);
        setCopyDecisions({});
        return;
      }
      const result = await copyAttendancePeriod({ ...payload, reviewKey: copyPreview.reviewKey,
        decisions: copyPreview.unmatched.map(({ roll }) => ({ roll, present: copyDecisions[roll] })) });
      setCopyOpen(false);
      setCopyPreview(null);
      setCopyDecisions({});
      setSessionRevision(revision => revision + 1);
      // A loaded target sheet must not retain stale values after copying.
      if (form.courseId === targetCopyCourseId && form.date === copyForm.targetDate && (mode === "create" || Number(form.period) === Number(copyForm.targetPeriod))) {
        resetSheet();
      }
      await Swal.fire({
        icon: "success", title: result.action === "overwritten" ? "Attendance Replaced" : "Attendance Copied",
        text: `${result.totalStudents} students • Present: ${result.present} • Absent: ${result.absent}. Saved to ${result.target.date}, Period ${result.target.period}.`,
        confirmButtonText: "OK",
      });
    } catch (err) {
      if (err?.response?.status === 409) { setCopyPreview(null); setCopyDecisions({}); }
      setCopyError(err?.response?.data?.message || "Failed to copy attendance.");
    } finally { setCopyLoading(false); }
  };

  const handleDeleteArchivedAttendance = async () => {
    if (saving || archiveSessionState !== "existing" || !form.courseId || !form.date || !form.period) return;
    const result = await Swal.fire({
      icon: "warning",
      title: "Delete Archived Attendance?",
      text: `Permanently remove ${form.date} · Period ${form.period} from this archived course?`,
      showCancelButton: true,
      confirmButtonText: "Delete Attendance",
      confirmButtonColor: "#dc2626",
    });
    if (!result.isConfirmed) return;
    setSaving(true);
    try {
      await deleteAttendanceDay(form.courseId, form.date, Number(form.period));
      resetSheet();
      setArchiveSessionState(null);
      setSessionRevision((revision) => revision + 1);
      await Swal.fire({ icon: "success", title: "Archived Attendance Deleted", confirmButtonText: "OK" });
    } catch (err) {
      await Swal.fire({ icon: "error", title: "Delete Failed", text: err?.response?.data?.message || "Could not delete this archived session." });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAttendance = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (!validEditSelection) {
      setStudentsError("Select a course, recorded date and available period to delete.");
      return;
    }

    const { courseId, date, period } = form;
    const courseName = selectedCourse ? `${selectedCourse.code} (Sec ${selectedCourse.section})` : "this course";
    const confirm = await Swal.fire({
      icon: "warning",
      title: "Delete Attendance?",
      html: `<p>Remove <b>${date} · Period ${Number(period)}</b> from ${courseName.replace(/[&<>"']/g, "")}?</p><p style="margin-top:8px">This permanently deletes the entire class attendance for that period.</p>`,
      showCancelButton: true,
      confirmButtonText: "Yes, Delete Attendance",
      cancelButtonText: "Cancel",
      confirmButtonColor: "#dc2626",
      reverseButtons: true,
    });
    if (!confirm.isConfirmed) return;

    setSaving(true);
    setStudentsError("");
    try {
      await deleteAttendanceDay(courseId, date, Number(period));
      setForm((prev) => ({ ...prev, date: "", period: "" }));
      resetSheet();
      setSessionRevision((revision) => revision + 1);
      await Swal.fire({
        icon: "success",
        title: "Attendance Deleted",
        text: `${date} · Period ${Number(period)} has been deleted. You can select another recorded date now.`,
        confirmButtonText: "OK",
      });
    } catch (err) {
      console.error(err);
      await Swal.fire({
        icon: "error",
        title: "Delete Failed",
        text: err?.response?.data?.message || "Failed to delete attendance record.",
        confirmButtonText: "OK",
      });
      // Another teacher/session may have changed the data in the meantime.
      setSessionRevision((revision) => revision + 1);
    } finally {
      setSaving(false);
    }
  };

  const sectionTitle =
    mode === "archive"
      ? archiveSessionState === "new"
        ? `Archived · New Period ${Number(form.period)}`
        : `Archived Update · Period ${Number(form.period)}`
      : mode === "update"
        ? `Updating Period ${Number(form.period)}`
        : mode === "delete"
          ? `Deleting Period ${Number(form.period)}`
          : entryMode === "single"
          ? `Creating Period ${Number(form.period)}`
          : `Bulk: Period ${Number(form.startPeriod)} to ${Number(form.startPeriod) + Number(form.numClasses) - 1
          }`;

  const openDatePicker = (ref) => {
    const input = ref?.current;
    if (!input) return;
    input.focus();
    try {
      if (typeof input.showPicker === "function") input.showPicker();
    } catch {
      // Browsers without showPicker still keep the native date control usable.
    }
  };

  const commonInputClass =
    "w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/10 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-indigo-400 dark:focus:ring-indigo-400/10";

  return (
    <div className="mx-auto ">
      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
        {/* Compact premium header */}
        <div className="border-b border-slate-200 bg-gradient-to-r from-indigo-50/80 via-white to-sky-50/80 px-3 py-3 sm:px-5 sm:py-4 dark:border-slate-800 dark:from-indigo-950/20 dark:via-slate-950 dark:to-sky-950/20">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-sm">
                <CalendarIcon />
              </div>
              <div className="min-w-0">
                <h1 className="text-base sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white">Attendance Management</h1>
                <p className="mt-0.5 hidden text-xs text-slate-500 dark:text-slate-400 sm:block">Create, update, copy, remove, or add/correct archived period-wise attendance.</p>
              </div>
            </div>

            {students.length > 0 && (
              <span className="self-start rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300">{students.length} students loaded</span>
            )}
          </div>
        </div>

        <div className="p-3 sm:p-5 lg:p-6">
          {/* Mode Toggle */}
          <div className="attendance-mode-strip mb-3 flex gap-2 sm:mb-4 sm:flex-wrap" aria-label="Attendance actions">
            <button
              type="button"
              onClick={() => changeMode("create")}
              className={`inline-flex shrink-0 whitespace-nowrap items-center justify-center rounded-2xl px-4 py-2.5 text-xs font-semibold transition sm:px-5 sm:text-sm ${mode === "create"
                ? "bg-indigo-600 text-white shadow-lg shadow-indigo-600/20"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                }`}
            >
              <span className="sm:hidden">Create</span>
              <span className="hidden sm:inline">Create Attendance</span>
            </button>

            <button
              type="button"
              onClick={() => changeMode("update")}
              className={`inline-flex shrink-0 whitespace-nowrap items-center justify-center rounded-2xl px-4 py-2.5 text-xs font-semibold transition sm:px-5 sm:text-sm ${mode === "update"
                ? "bg-amber-500 text-white shadow-lg shadow-amber-500/20"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                }`}
            >
              <span className="sm:hidden">Update</span>
              <span className="hidden sm:inline">Update Attendance</span>
            </button>

            <button
              type="button"
              onClick={() => changeMode("delete")}
              className={`inline-flex shrink-0 whitespace-nowrap items-center justify-center rounded-2xl px-4 py-2.5 text-xs font-semibold transition sm:px-5 sm:text-sm ${mode === "delete"
                ? "bg-rose-600 text-white shadow-lg shadow-rose-600/20"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                }`}
            >
              <span className="sm:hidden">Delete</span>
              <span className="hidden sm:inline">Delete Attendance</span>
            </button>

            <button
              type="button"
              onClick={openCopyAttendance}
              className="inline-flex shrink-0 whitespace-nowrap items-center justify-center gap-2 rounded-2xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 sm:px-5 sm:text-sm dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-indigo-500/40 dark:hover:bg-indigo-500/10 dark:hover:text-indigo-300"
            >
              <CopyIcon />
              <span className="sm:hidden">Copy</span>
              <span className="hidden sm:inline">Copy Attendance</span>
            </button>

            <button
              type="button"
              onClick={openArchiveMode}
              className={`inline-flex shrink-0 whitespace-nowrap items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-semibold transition sm:px-5 sm:text-sm ${mode === "archive"
                ? "bg-slate-800 text-white shadow-lg shadow-slate-800/20 dark:bg-slate-100 dark:text-slate-900"
                : "border border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                }`}
            >
              <ArchiveIcon />
              <span className="sm:hidden">Archive</span>
              <span className="hidden sm:inline">Archive Attendance</span>
            </button>
          </div>

          {/* Form card */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3 sm:p-5 dark:border-slate-800 dark:bg-slate-900/50">
            {mode === "create" && (
              <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-4">
                <div className="lg:col-span-2">
                  <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Entry Type
                  </label>
                  <select
                    value={entryMode}
                    onChange={(e) => { manualSelection.current = true; setEntryMode(e.target.value); }}
                    className={commonInputClass}
                  >
                    <option value="single">Single Period (separately)</option>
                    <option value="bulk">Multiple Periods at Once (bulk)</option>
                  </select>
                </div>

                {entryMode === "single" ? (
                  <div>
                    <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Period
                    </label>
                    <select
                      name="period"
                      value={form.period}
                      onChange={handleChange}
                      className={commonInputClass}
                    >
                      {Array.from({ length: 10 }, (_, i) => i + 1).map((p) => (
                        <option key={p} value={p}>
                          Period {p}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Start Period
                      </label>
                      <select
                        name="startPeriod"
                        value={form.startPeriod}
                        onChange={handleChange}
                        className={commonInputClass}
                      >
                        {Array.from({ length: 10 }, (_, i) => i + 1).map((p) => (
                          <option key={p} value={p}>
                            Period {p}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        No. of Classes
                      </label>
                      <select
                        name="numClasses"
                        value={form.numClasses}
                        onChange={handleChange}
                        className={commonInputClass}
                      >
                        <option value={1}>1</option>
                        <option value={2}>2</option>
                        <option value={3}>3</option>
                      </select>
                    </div>
                  </>
                )}
              </div>
            )}

            {mode === "archive" && (
              <div className="mb-4 grid grid-cols-1 gap-4 md:grid-cols-3">
                <div>
                  <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Archived Period (Existing or New)
                  </label>
                  <select
                    name="period"
                    value={form.period}
                    onChange={handleChange}
                    className={commonInputClass}
                  >
                    {Array.from({ length: 10 }, (_, i) => i + 1).map((p) => (
                      <option key={p} value={p}>
                        Period {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {mode === "archive" && (
              <div className="mb-4 rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-300">
                <p>Select the semester, archived course, date and period to update or create a session. This does not restore the course.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={openCopyAttendance} disabled={!form.courseId} className="inline-flex items-center gap-2 rounded-xl border border-indigo-300 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300"><CopyIcon /> Copy Archived Attendance</button>
                  <button type="button" onClick={handleDeleteArchivedAttendance} disabled={saving || archiveSessionState !== "existing"} className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-300">Delete Loaded Session</button>
                </div>
              </div>
            )}

            <form
              onSubmit={mode === "delete" ? handleDeleteAttendance : handleLoadStudents}
              className="grid grid-cols-1 gap-4 lg:grid-cols-12"
            >
              {mode === "archive" && (
                <div className="lg:col-span-3">
                  <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Semester
                  </label>
                  <select
                    value={archiveSemester}
                    onChange={(e) => {
                      setArchiveSemester(e.target.value);
                      setForm((prev) => ({ ...prev, courseId: "", date: "", period: 1 }));
                      setStudentsError("");
                      resetSheet();
                    }}
                    disabled={loadingArchivedCourses}
                    className={`${commonInputClass} disabled:cursor-not-allowed disabled:opacity-60`}
                  >
                    <option value="">Select semester</option>
                    {archivedSemesterOptions.map((term) => (
                      <option key={term.value} value={term.value}>{term.label}</option>
                    ))}
                  </select>
                </div>
              )}

              <div className={mode === "archive" ? "lg:col-span-4" : isExistingMode ? "lg:col-span-5" : "lg:col-span-6"}>
                <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {mode === "archive" ? "Archived Course" : "Course"}
                </label>
                <select
                  name="courseId"
                  value={form.courseId}
                  onChange={handleChange}
                  disabled={mode === "archive" && (!archiveSemester || loadingArchivedCourses)}
                  className={`${commonInputClass} disabled:cursor-not-allowed disabled:opacity-60`}
                >
                  <option value="">{mode === "archive" ? "Select archived course" : "Select course"}</option>
                  {availableCourses.map((c, i) => {
                    const courseId = c._id || c.id;
                    return (
                      <option
                        key={courseId || `${c.code}-${c.section}-${i}`}
                        value={courseId}
                      >
                        {c.code} – {c.title} ({c.intake ? `Intake ${c.intake} · ` : ""}Sec {c.section})
                      </option>
                    );
                  })}
                </select>
              </div>


              <div className={mode === "archive" ? "lg:col-span-2" : "lg:col-span-3"}>
                <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {isExistingMode ? "Recorded Date" : "Date"}
                </label>
                {isExistingMode ? (
                  <AttendanceSessionDatePicker
                    value={form.date}
                    onChange={selectExistingDate}
                    sessions={existingSessions}
                    disabled={!form.courseId || editSessionState.loading || !!editSessionState.error}
                    placeholder={!form.courseId ? "Select a course first" : editSessionState.loading ? "Loading recorded dates..." : "Choose a recorded date"}
                  />
                ) : (
                  <input
                    ref={dateInputRef}
                    type="date"
                    name="date"
                    value={form.date}
                    onChange={handleChange}
                    onClick={() => openDatePicker(dateInputRef)}
                    className={`${commonInputClass} cursor-pointer [color-scheme:light] dark:[color-scheme:dark]`}
                  />
                )}
              </div>

              {isExistingMode && (
                <div className="lg:col-span-2">
                  <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Recorded Period
                  </label>
                  <select
                    name="period"
                    value={form.period}
                    onChange={handleChange}
                    disabled={!form.date || editSessionState.loading}
                    className={`${commonInputClass} disabled:cursor-not-allowed disabled:opacity-60`}
                  >
                    <option value="">Select period</option>
                    {selectedDayPeriods.map((period) => <option key={period} value={period}>Period {period}</option>)}
                  </select>
                </div>
              )}

              <div className={`flex items-end ${isExistingMode ? "lg:col-span-2" : "lg:col-span-3"}`}>

                <button
                  type="submit"
                  disabled={
                    loadingStudents || saving ||
                    (mode === "archive"
                      ? loadingArchivedCourses || !archiveSemester || !availableCourses.length
                      : loadingCourses || !courses.length) ||
                    (isExistingMode && (editSessionState.loading || !validEditSelection))
                  }
                  className={`inline-flex w-full items-center justify-center rounded-2xl px-3 py-3 text-sm font-semibold text-white shadow-sm transition disabled:cursor-not-allowed disabled:opacity-50 ${mode === "delete" ? "bg-rose-600 hover:bg-rose-700" : "bg-blue-600 hover:bg-blue-700"}`}
                >
                  {mode === "delete"
                    ? saving ? "Deleting..." : "Delete Attendance"
                    : loadingStudents
                      ? "Loading Attendance..."
                      : mode === "archive"
                        ? "Load / Create Attendance"
                        : mode === "update" ? "Load Attendance" : "Load Students"}
                </button>
              </div>
            </form>

              {mode === "create" && routineMatch?.courseId === form.courseId && (
                <div className="mt-3 text-xs font-medium text-indigo-700 dark:text-indigo-300" role="status">
                  Selected from your routine · {routineMatch.slotLabel}{routineMatch.room ? ` · ${routineMatch.room}` : ""}
                </div>
              )}

            {isExistingMode && form.courseId && !editSessionState.loading && !editSessionState.error && (
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                {existingSessions.length
                  ? `${new Set(existingSessions.map((session) => session.date)).size} recorded dates available. Grey dates are not selectable. Only saved periods are listed.`
                  : editSessionState.sessions.length
                    ? "Only older combined-period records were found. These can be used as a Copy From source, but cannot be individually updated or deleted."
                    : "No attendance has been recorded for this course yet."}
              </p>
            )}
            {isExistingMode && editSessionState.error && (
              <p className="mt-3 text-sm text-rose-600 dark:text-rose-400">{editSessionState.error}</p>
            )}
            {((mode === "archive" ? archivedCourseError : courseError) || studentsError) && (
              <div className="mt-4 space-y-2">
                {(mode === "archive" ? archivedCourseError : courseError) && (
                  <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
                    {mode === "archive" ? archivedCourseError : courseError}
                  </div>
                )}
                {studentsError && (
                  <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
                    {studentsError}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Sheet */}
          {mode !== "delete" && selectedCourse && showSheet && (
            <div className="mt-8">
              <div className="mb-5 flex flex-col gap-4 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h2 className="truncate text-lg font-bold text-slate-900 dark:text-white">
                    {selectedCourse.code} – {selectedCourse.title}
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    Section {selectedCourse.section} • {form.date}{mode === "archive" ? ` • ${selectedCourse.semester || ""} ${selectedCourse.year || ""} • Archived` : ""}
                  </p>
                </div>

                <div className="inline-flex w-fit items-center rounded-full border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-700 dark:border-indigo-500/20 dark:bg-indigo-500/10 dark:text-indigo-300">
                  {sectionTitle}
                </div>
              </div>

              {mode === "archive" && archiveSessionState && (
                <div
                  className={`mb-5 rounded-2xl border px-4 py-3 text-sm ${
                    archiveSessionState === "new"
                      ? "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/20 dark:bg-blue-500/10 dark:text-blue-300"
                      : "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300"
                  }`}
                >
                  {archiveSessionState === "new"
                    ? `No attendance was found for ${form.date}, Period ${Number(form.period)}. A new archived attendance session is ready to be created.`
                    : `Existing attendance was found for ${form.date}, Period ${Number(form.period)}. You can correct it and save the update.`}
                </div>
              )}

              {loadingStudents && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                  Loading students...
                </div>
              )}

              {!loadingStudents && !students.length && form.courseId && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                  No students enrolled in this course yet.
                </div>
              )}

              {!loadingStudents && students.length > 0 && (
                <form onSubmit={handleSubmitAttendance}>
                  {/* Summary bar */}
                  {mode !== "delete" && (
                    <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
                      <div className="rounded-2xl border border-slate-200 bg-emerald-50 px-4 py-4 dark:border-emerald-500/20 dark:bg-emerald-500/10">
                        <div className="text-xs text-emerald-700 dark:text-emerald-300">
                          Present
                        </div>
                        <div className="mt-1 text-2xl font-bold text-emerald-800 dark:text-emerald-200">
                          {presentCount}
                        </div>
                      </div>

                      <div className="rounded-2xl border border-slate-200 bg-rose-50 px-4 py-4 dark:border-rose-500/20 dark:bg-rose-500/10">
                        <div className="text-xs text-rose-700 dark:text-rose-300">
                          Absent
                        </div>
                        <div className="mt-1 text-2xl font-bold text-rose-800 dark:text-rose-200">
                          {absentCount}
                        </div>
                      </div>

                      <div className="rounded-2xl border border-slate-200 bg-blue-50 px-4 py-4 dark:border-blue-500/20 dark:bg-blue-500/10">
                        <div className="text-xs text-blue-700 dark:text-blue-300">
                          Total Students
                        </div>
                        <div className="mt-1 text-2xl font-bold text-blue-800 dark:text-blue-200">
                          {students.length}
                        </div>
                      </div>

                      <div className="flex items-center">
                        <button
                          type="button"
                          onClick={toggleAllStudents}
                          className="inline-flex w-full items-center justify-center rounded-2xl border border-slate-200 bg-white px-4 py-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          {areAllChecked ? "Uncheck All" : "Check All"}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Mobile cards */}
                  <div className="space-y-3 md:hidden">
                    {students.map((s, index) => (
                      <button
                        key={s.roll}
                        type="button"
                        onClick={() => {
                          if (mode !== "delete") toggleStudent(s.roll);
                        }}
                        className={`w-full rounded-2xl border p-4 text-left transition ${mode !== "delete" ? "cursor-pointer" : "cursor-default"
                          } ${attendance[s.roll]
                            ? "border-emerald-200 bg-emerald-50 dark:border-emerald-500/20 dark:bg-emerald-500/10"
                            : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                          }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                              Student {index + 1}
                            </div>
                            <div className="mt-1 break-words text-base font-semibold text-slate-900 dark:text-white">
                              {s.name}
                            </div>
                            <div className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                              Roll: {s.roll}
                            </div>
                          </div>

                          <div className="shrink-0">
                            <div
                              className={`rounded-full px-3 py-1 text-xs font-semibold ${attendance[s.roll]
                                ? "bg-emerald-600 text-white"
                                : "bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200"
                                }`}
                            >
                              {attendance[s.roll] ? "Present" : "Absent"}
                            </div>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>

                  {/* Desktop table */}
                  <div className="hidden overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 md:block">
                    <div className="overflow-x-auto">
                      <table className="min-w-full text-sm">
                        <thead className="bg-slate-50 dark:bg-slate-950/60">
                          <tr className="border-b border-slate-200 dark:border-slate-800">
                            <th className="px-5 py-4 text-left font-semibold text-slate-600 dark:text-slate-300">
                              #
                            </th>
                            <th className="px-5 py-4 text-center font-semibold text-slate-600 dark:text-slate-300">
                              Mark
                            </th>
                            <th className="px-5 py-4 text-left font-semibold text-slate-600 dark:text-slate-300">
                              Roll
                            </th>
                            <th className="px-5 py-4 text-left font-semibold text-slate-600 dark:text-slate-300">
                              Student Name
                            </th>
                            <th className="px-5 py-4 text-center font-semibold text-slate-600 dark:text-slate-300">
                              Status
                            </th>
                          </tr>
                        </thead>

                        <tbody>
                          {students.map((s, index) => {
                            const isPresent = !!attendance[s.roll];

                            return (
                              <tr
                                key={s.roll}
                                onClick={() => {
                                  if (mode !== "delete") toggleStudent(s.roll);
                                }}
                                className={`border-b transition last:border-0 dark:border-slate-800 ${mode !== "delete" ? "cursor-pointer" : "cursor-default"
                                  } ${isPresent
                                    ? "bg-emerald-50/60 hover:bg-emerald-50 dark:bg-emerald-500/5 dark:hover:bg-emerald-500/10"
                                    : "hover:bg-slate-50 dark:hover:bg-slate-800/60"
                                  }`}
                              >
                                <td className="px-5 py-4 font-medium text-slate-500 dark:text-slate-400">
                                  {index + 1}
                                </td>

                                <td className="px-5 py-4 text-center">
                                  <input
                                    type="checkbox"
                                    checked={isPresent}
                                    disabled={mode === "delete"}
                                    onChange={(e) => {
                                      e.stopPropagation();
                                      if (mode !== "delete") toggleStudent(s.roll);
                                    }}
                                    onClick={(e) => e.stopPropagation()}
                                    className="h-5 w-5 cursor-pointer rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-600 dark:bg-slate-800"
                                  />
                                </td>

                                <td className="px-5 py-4 font-semibold text-slate-800 dark:text-slate-100">
                                  {s.roll}
                                </td>

                                <td className="px-5 py-4 text-slate-800 dark:text-slate-100">
                                  {s.name}
                                </td>

                                <td className="px-5 py-4 text-center">
                                  <span
                                    className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${isPresent
                                      ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
                                      : "bg-rose-100 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
                                      }`}
                                  >
                                    {isPresent ? "Present" : "Absent"}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Bottom action bar */}
                  <div className="sticky bottom-3 mt-6">
                    <div className="flex flex-col gap-3 rounded-3xl border border-slate-200 bg-white/95 p-4 shadow-xl backdrop-blur sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-950/95">
                      <div>
                        <div className="text-sm font-semibold text-slate-900 dark:text-white">
                          {mode === "delete"
                            ? "Ready to delete attendance?"
                            : mode === "archive" && archiveSessionState === "new"
                              ? "Ready to create this archived attendance session?"
                              : "Ready to save attendance?"}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {mode === "delete"
                            ? "Review the loaded attendance carefully before deleting."
                            : mode === "archive" && archiveSessionState === "new"
                              ? "This date/period did not exist before. Review the student status, then create it in the archived course."
                              : "Review the student status and submit when finished."}
                        </div>
                      </div>

                      {mode === "delete" ? (
                        <button
                          type="button"
                          onClick={handleDeleteAttendance}
                          className="inline-flex items-center justify-center rounded-2xl bg-rose-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-rose-600/20 transition hover:bg-rose-700"
                        >
                          Delete Attendance
                        </button>
                      ) : (
                        <button
                          type="submit"
                          disabled={saving}
                          className="inline-flex items-center justify-center rounded-2xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-emerald-600/20 transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {saving
                            ? "Saving..."
                            : mode === "create"
                              ? entryMode === "single"
                                ? "Submit Attendance"
                                : "Submit Bulk Attendance"
                              : mode === "archive"
                                ? archiveSessionState === "new"
                                  ? "Create Archived Attendance"
                                  : "Update Archived Attendance"
                                : "Update Attendance"}
                        </button>
                      )}
                    </div>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </section>

      {copyOpen && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/65 p-3 backdrop-blur-sm sm:p-5" onMouseDown={e => { if (e.target === e.currentTarget) closeCopyAttendance(); }}>
          <form role="dialog" aria-modal="true" aria-labelledby="copy-attendance-title" onSubmit={handleCopyAttendance} className="flex max-h-[94dvh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-indigo-200 bg-indigo-50 text-indigo-600 dark:border-indigo-500/25 dark:bg-indigo-500/10 dark:text-indigo-300"><CopyIcon /></div>
                <div><h3 id="copy-attendance-title" className="text-lg font-bold text-slate-900 dark:text-white">Copy Attendance</h3>
                  <p className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">Copy between sessions or courses. Students are matched by their unique roll number.</p>
                </div>
              </div>
              <button type="button" disabled={copyLoading} onClick={closeCopyAttendance} className="rounded-xl p-2 text-slate-400 hover:bg-slate-200/60 disabled:opacity-50 dark:hover:bg-slate-800" aria-label="Close"><CloseIcon /></button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-5">
              <div className="mb-4 flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <span className={copyPreview ? "text-slate-500" : "text-indigo-600 dark:text-indigo-300"}>01 · Select sessions</span><span className="h-px w-8 bg-slate-300 dark:bg-slate-700"/><span className={copyPreview ? "text-indigo-600 dark:text-indigo-300" : ""}>02 · Review &amp; copy</span>
              </div>
              <fieldset disabled={copyLoading} className="min-w-0 space-y-4 disabled:opacity-70">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="min-w-0 space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-800/35">
                    <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white"><SourceIcon /> Copy From</div>
                    <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400">Source course
                      <select value={copyForm.courseId} onChange={e => updateCopyForm({ courseId: e.target.value, sourceDate: "", sourcePeriod: "", ...(copyForm.targetCourseId === e.target.value ? { targetCourseId: "" } : {}) })} className={`mt-1.5 ${commonInputClass}`}>
                        <option value="">Select course</option>{copyCourses.map(c => <option key={c._id || c.id} value={c._id || c.id}>{copyCourseLabel(c)}</option>)}
                      </select>
                    </label>
                    <div><label className="mb-1.5 block text-xs font-semibold text-slate-500 dark:text-slate-400">Recorded date</label>
                      <AttendanceSessionDatePicker value={copyForm.sourceDate} sessions={copySessionState.sessions} disabled={copyLoading || !copyForm.courseId || copySessionState.loading || !!copySessionState.error} onChange={date => updateCopyForm({ sourceDate: date, sourcePeriod: copySessionState.sessions.find(session => session.date === date)?.period ?? "" })} placeholder={copySessionState.loading ? "Loading dates..." : "Recorded date"}/>
                    </div>
                    <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400">Period
                      <select value={copyForm.sourcePeriod} disabled={!copyForm.sourceDate || copySessionState.loading} onChange={e => updateCopyForm({ sourcePeriod: e.target.value })} className={`mt-1.5 ${commonInputClass} disabled:opacity-60`}><option value="">Select period</option>{sourceDayPeriods.map(p => <option key={p} value={p}>Period {p}</option>)}</select>
                    </label>
                  </div>
                  <div className="min-w-0 space-y-3 rounded-2xl border border-indigo-200/80 bg-indigo-50/30 p-4 dark:border-indigo-500/25 dark:bg-indigo-500/5">
                    <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white"><TargetIcon /> Copy To</div>
                    <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400">Target course
                      <select value={copyForm.targetCourseId} onChange={e => updateCopyForm({ targetCourseId: e.target.value })} className={`mt-1.5 ${commonInputClass}`}><option value="">Same as source course</option>{copyCourses.filter(c => (c._id || c.id) !== copyForm.courseId).map(c => <option key={c._id || c.id} value={c._id || c.id}>{copyCourseLabel(c)}</option>)}</select>
                    </label>
                    <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400">Target date
                      <input ref={copyTargetDateRef} type="date" value={copyForm.targetDate} onClick={() => openDatePicker(copyTargetDateRef)} onChange={e => updateCopyForm({ targetDate: e.target.value })} className={`mt-1.5 ${commonInputClass} cursor-pointer [color-scheme:light] dark:[color-scheme:dark]`}/>
                    </label>
                    <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400">Period
                      <select value={copyForm.targetPeriod} onChange={e => updateCopyForm({ targetPeriod: e.target.value })} className={`mt-1.5 ${commonInputClass}`}>{Array.from({ length: 20 }, (_, i) => i + 1).map(p => <option key={p} value={p}>Period {p}</option>)}</select>
                    </label>
                  </div>
                </div>
                {copySessionState.error && <p className="text-sm text-rose-600 dark:text-rose-400">{copySessionState.error}</p>}
                {!copySessionState.loading && copyForm.courseId && !copySessionState.error && !copySessionState.sessions.length && <p className="text-xs text-slate-500 dark:text-slate-400">No recorded attendance is available for this source course.</p>}
                {copySameSession && copyForm.targetDate && <p className="text-xs text-amber-700 dark:text-amber-300">Choose a different target date, period or course.</p>}
                <label className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl border border-slate-200 px-4 py-3 dark:border-slate-700"><div><div className="text-sm font-semibold text-slate-800 dark:text-slate-100">Replace existing target attendance</div><div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Only enable if you intend to overwrite a saved target period.</div></div><input type="checkbox" checked={copyForm.overwrite} onChange={e => updateCopyForm({ overwrite: e.target.checked })} className="h-5 w-5 shrink-0 accent-indigo-600"/></label>
              </fieldset>
              {copyPreview && <section ref={copyReviewRef} className="mt-5 space-y-3" aria-label="Attendance matching review">
                <div className="flex items-center justify-between gap-2"><h4 className="text-sm font-bold text-slate-900 dark:text-white">Student matching summary</h4><span className="text-xs text-slate-500 dark:text-slate-400">{copyPreview.summary.targetTotal} target students</span></div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[["Matched", copyPreview.summary.matched], ["Present matched", copyPreview.summary.matchedPresent], ["Absent matched", copyPreview.summary.matchedAbsent], ["Need decision", copyPreview.summary.unmatched]].map(([label, count]) => <div key={label} className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2.5 dark:border-slate-700 dark:bg-slate-800/40"><div className="text-xl font-bold tabular-nums text-slate-900 dark:text-white">{count}</div><div className="text-xs text-slate-500 dark:text-slate-400">{label}</div></div>)}
                </div>
                {copyPreview.summary.sourceOnly > 0 && <p className="text-xs leading-5 text-slate-500 dark:text-slate-400">{copyPreview.summary.sourceOnly} source-only student(s) will be excluded because they are not enrolled in the target course.</p>}
                {copyPreview.summary.targetExists && <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200">This will replace the existing target attendance.</div>}
                {copyPreview.summary.unmatched === 0 ? <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-200">All target students have a recorded status. Ready to copy.</div> : <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800/50"><div><h5 className="text-sm font-bold text-slate-900 dark:text-white">Manual attendance</h5><p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">No source status for these students · {copyPending} remaining</p></div><div className="flex gap-2"><button disabled={copyLoading} type="button" onClick={() => setCopyDecisions(Object.fromEntries(copyPreview.unmatched.map(({roll}) => [roll, true])))} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 dark:border-slate-600 dark:text-emerald-300">All present</button><button disabled={copyLoading} type="button" onClick={() => setCopyDecisions(Object.fromEntries(copyPreview.unmatched.map(({roll}) => [roll, false])))} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-rose-700 dark:border-slate-600 dark:text-rose-300">All absent</button></div></div>
                  <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">{copyPreview.unmatched.map(student => <div key={student.roll} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"><div className="min-w-0"><div className="break-words text-sm font-semibold text-slate-800 dark:text-slate-100">{student.name || "Student"}</div><div className="text-xs text-slate-500 dark:text-slate-400">Roll: {student.roll}</div></div><div className="flex shrink-0 gap-1 rounded-xl border border-slate-200 p-1 dark:border-slate-700" role="group" aria-label={`Attendance for ${student.roll}`}>{[true, false].map(present => <button key={String(present)} type="button" disabled={copyLoading} aria-pressed={copyDecisions[student.roll] === present} onClick={() => setCopyDecisions(prev => ({ ...prev, [student.roll]: present }))} className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${copyDecisions[student.roll] === present ? present ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200" : "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200" : "text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"}`}>{present ? "Present" : "Absent"}</button>)}</div></div>)}</div>
                </div>}
              </section>}
              {copyError && <div role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-300">{copyError}</div>}
            </div>
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-4 dark:border-slate-800 dark:bg-slate-950/50">
              <span className="text-xs text-slate-500 dark:text-slate-400">{copyPreview ? `${copyPreview.summary.matchedPresent + copyPreview.unmatched.filter(s => copyDecisions[s.roll] === true).length} present · ${copyPreview.summary.matchedAbsent + copyPreview.unmatched.filter(s => copyDecisions[s.roll] === false).length} absent${copyPending ? ` · ${copyPending} pending` : ""}` : "Nothing is saved until you confirm."}</span>
              <div className="flex gap-2"><button type="button" onClick={closeCopyAttendance} disabled={copyLoading} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-60 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200">Cancel</button><button type="submit" disabled={copyLoading || copySessionState.loading || !validCopySource || !targetCopyCourseId || !copyForm.targetDate || copySameSession || !!copyPending} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"><CopyIcon />{copyLoading ? copyPreview ? "Copying..." : "Checking..." : copyPreview ? "Confirm & Copy" : "Review Attendance"}</button></div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function copyCourseLabel(course) {
  return `${course.code} – ${course.title} (Sec ${course.section || "—"}${course.intake ? ` · Intake ${course.intake}` : ""})${course.semester || course.year ? ` · ${[course.semester, course.year].filter(Boolean).join(" ")}` : ""}`;
}

function CalendarIcon() {
  return <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>;
}
function CopyIcon() {
  return <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>;
}
function ArchiveIcon() {
  return <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 7h16"/><path d="M5 7l1 13h12l1-13"/><path d="M9 11h6"/><path d="M7 4h10l1 3H6l1-3Z"/></svg>;
}
function SourceIcon() {
  return <svg className="h-4 w-4 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M19 12H5"/><path d="m12 19-7-7 7-7"/></svg>;
}
function TargetIcon() {
  return <svg className="h-4 w-4 text-indigo-600 dark:text-indigo-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>;
}
function CloseIcon() {
  return <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 6l12 12M18 6 6 18"/></svg>;
}
