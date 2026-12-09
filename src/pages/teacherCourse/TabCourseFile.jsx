import { useEffect, useMemo, useRef, useState } from "react";
import Swal from "sweetalert2";
import { saveAs } from "file-saver";
import ZipArchiveViewer from "../../components/ZipArchiveViewer";
import "./TabCourseFile.css";
import { mergeCourseFileDocuments } from "../../utils/courseFileDocumentState";

import {
  convertCourseFileOfficeToPdf,
  deleteCourseFileDocument,
  downloadCourseFileDocumentBlob,
  fetchCourseFileState,
  importLabSubmissionToCourseFile,
  saveCourseFileMappings,
  saveCourseFileSelection,
  saveCourseFileSetup,
  uploadCourseFileDocuments,
} from "../../services/courseFileService";
import { getObeExportPayload } from "../../services/obeService";
import { getCourseStudents } from "../../services/enrollmentService";
import { fetchMarksForCourse } from "../../services/markService";
import { fetchAttendanceSheet } from "../../services/attendanceService";
import { exportObeWorkbook } from "../../utils/obeWorkbookExport";
import { createAttendancePdf } from "../../utils/attendancePdfExport";
import {
  BAND_LABEL,
  buildAnswerScriptRecordDocxFromTemplate,
  buildChecklistDocxFromTemplate,
  buildContinuousLabFiles,
  buildCourseFileZip,
  combineCourseFileBlobs,
  detectSectionFromCourseFile,
  getSelectedCandidate,
  readObeWorkbookCourseMeta,
  safeFileName,
} from "../../utils/courseFilePreparation";

const ALL_BANDS = ["best", "mediocre", "poor"];

const buttonBase =
  "inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold shadow-sm transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none";
const primaryButton = `${buttonBase} border-indigo-600 bg-indigo-600 text-white hover:-translate-y-0.5 hover:bg-indigo-700 hover:shadow-md dark:border-indigo-500 dark:bg-indigo-500 dark:hover:bg-indigo-400`;
const secondaryButton = `${buttonBase} border-slate-200 bg-white text-slate-700 hover:-translate-y-0.5 hover:border-slate-300 hover:bg-slate-50 hover:shadow-md dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800`;
const dangerButton = `${buttonBase} border-rose-200 bg-rose-50 text-rose-700 hover:border-rose-300 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-300`;

// Auto sources are resolved by the server only from this teacher's matching
// course, intake, semester and offering; independent assessments stay local.
function automaticSectionRows(state) {
  const rows = state?.autoSources?.sections || [];
  if (rows.length) return rows;
  return state?.course ? [{
    courseId: state.course.id,
    section: String(state.course.section || ""),
    isOwner: true,
    attendanceReady: state?.autoSources?.attendanceReady === true,
    obeReady: state?.autoSources?.obeReady === true,
    continuousLabReady: state?.autoSources?.continuousLabReady === true,
  }] : [];
}

function statusForItem(item, state) {
  const docs = state?.documents || [];
  const itemDocs = docs.filter((doc) => doc.itemKey === item.key);
  const sections = (state?.config?.sections || []).map((row) => String(row.section || "")).filter(Boolean);

  if (item.key === "questions") {
    const hasScope = (scopeKey, legacyScope, pattern) => itemDocs.some((doc) =>
      doc.scopeKey === scopeKey || doc.scopeKey === legacyScope || pattern.test(String(doc.label || ""))
    );
    const midQuestion = hasScope("questions:mid:paper", "questions:mid", /mid.*question|question.*mid/i);
    const midRubrics = hasScope("questions:mid:rubrics", "questions:mid", /mid.*(schema|rubric)|(schema|rubric).*mid/i);
    const finalQuestion = hasScope("questions:final:paper", "questions:final", /final.*question|question.*final/i);
    const finalRubrics = hasScope("questions:final:rubrics", "questions:final", /final.*(schema|rubric)|(schema|rubric).*final/i);
    const readyCount = [midQuestion, midRubrics, finalQuestion, finalRubrics].filter(Boolean).length;
    if (readyCount === 4) return { status: "Completed", detail: "Mid/Final questions and answer-schema rubrics attached" };
    if (readyCount > 0) return { status: "Partial", detail: `${readyCount}/4 required files attached` };
    return { status: "Pending", detail: "Mid/Final questions and answer-schema rubrics required" };
  }

  if (item.mode === "single") {
    return itemDocs.length ? { status: "Completed", detail: `${itemDocs.length} file${itemDocs.length === 1 ? "" : "s"}` } : { status: "Pending", detail: "No file yet" };
  }

  if (item.mode === "all_sections") {
    const covered = new Set(itemDocs.map((doc) => String(doc.section || "")).filter(Boolean));
    automaticSectionRows(state).forEach((source) => {
      const section = String(source.section || "");
      if (!section) return;
      if (item.key === "attendance" && state?.config?.autoAttendanceEnabled !== false && source.attendanceReady) covered.add(section);
      if (item.key === "course_evaluation" && source.obeReady) covered.add(section);
      if (item.key === "continuous_lab" && source.continuousLabReady && source.isOwner) covered.add(section);
    });
    const needed = sections.length || 1;
    const count = sections.length ? sections.filter((section) => covered.has(section)).length : covered.size;
    if (count >= needed) return { status: "Completed", detail: `${count}/${needed} sections` };
    if (count > 0) return { status: "Partial", detail: `${count}/${needed} sections` };
    return { status: "Pending", detail: `0/${needed} sections` };
  }

  const bands = new Set(itemDocs.map((doc) => doc.band).filter(Boolean));
  if (item.mode === "samples") {
    if (["mid", "final"].includes(item.key)) {
      const suggestions = scopeSuggestionsForItem(item.key, state);
      const suggestion = suggestions[0];
      const includedBands = new Set((state?.config?.selections || [])
        .filter((row) => row.scopeKey === suggestion?.scopeKey && row.included === true && suggestion?.allCandidates?.some((candidate) => String(candidate.studentId) === String(row.studentId)))
        .map((row) => row.band));
      if (ALL_BANDS.every((band) => includedBands.has(band))) return { status: "Completed", detail: "Excellent, mediocre and poor scripts confirmed" };
      if (includedBands.size) return { status: "Partial", detail: `${includedBands.size}/3 scripts confirmed` };
      return { status: "Pending", detail: "Confirm the selected answer scripts are included" };
    }

    if (item.key === "assignment") {
      const suggestions = scopeSuggestionsForItem("assignment", state);
      const hasRubrics = itemDocs.some((doc) => doc.scopeKey === "assignment:rubrics" || /rubric/i.test(String(doc.label || doc.originalFileName || "")));
      if (!suggestions.length) {
        if (hasRubrics) return { status: "Partial", detail: "Rubrics attached; no assignment assessment found" };
        return { status: "Pending", detail: "No assignment assessment found" };
      }
      let complete = 0;
      let partial = false;
      suggestions.forEach((suggestion) => {
        const scopedDocs = itemDocs.filter((doc) => doc.scopeKey === suggestion.scopeKey);
        const uploadedBands = new Set(scopedDocs.map((doc) => doc.band).filter(Boolean));
        const physicalBands = new Set((state?.config?.selections || [])
          .filter((row) => row.scopeKey === suggestion.scopeKey && row.included === true)
          .map((row) => row.band));
        const readyBands = new Set([...uploadedBands, ...physicalBands]);
        if (ALL_BANDS.every((band) => readyBands.has(band))) complete += 1;
        else if (readyBands.size) partial = true;
      });
      if (complete === suggestions.length && hasRubrics) return { status: "Completed", detail: `${complete}/${suggestions.length} assignment sample set${suggestions.length === 1 ? "" : "s"} + rubrics` };
      if (complete > 0 || partial || hasRubrics) {
        const rubricText = hasRubrics ? "rubrics attached" : "rubrics missing";
        return { status: "Partial", detail: `${complete}/${suggestions.length} sample set${suggestions.length === 1 ? "" : "s"} complete · ${rubricText}` };
      }
      return { status: "Pending", detail: "Confirm assignment samples and upload rubrics" };
    }

    if (ALL_BANDS.every((band) => bands.has(band))) return { status: "Completed", detail: "Best, mediocre and poor attached" };
    if (itemDocs.length) return { status: "Partial", detail: `${bands.size}/3 sample types` };
    return { status: "Pending", detail: "Sample reports/files not attached" };
  }

  if (item.mode === "samples_by_assessment") {
    const relevantSuggestions = (() => {
      if (item.key === "class_test") return state?.suggestions?.groups?.classTests || [];
      if (item.key === "lab_exam") return state?.suggestions?.groups?.labExams || [];
      return [];
    })();
    if (!relevantSuggestions.length) {
      return itemDocs.length ? { status: "Partial", detail: `${itemDocs.length} file(s)` } : { status: "Pending", detail: "No matching assessments found" };
    }
    let completeAssessments = 0;
    relevantSuggestions.forEach((suggestion) => {
      const scoped = itemDocs.filter((doc) => doc.scopeKey === suggestion.scopeKey);
      const includedBands = new Set((state?.config?.selections || [])
        .filter((row) => row.scopeKey === suggestion.scopeKey && row.included === true)
        .map((row) => row.band));
      const hasRequiredQuestion = item.key !== "class_test" || scoped.some((doc) => !doc.band && /question/i.test(String(doc.label || doc.originalFileName || "")));
      if (ALL_BANDS.every((band) => includedBands.has(band)) && hasRequiredQuestion) completeAssessments += 1;
    });
    if (completeAssessments === relevantSuggestions.length) return { status: "Completed", detail: `${completeAssessments}/${relevantSuggestions.length} assessments` };
    if (itemDocs.length || (state?.config?.selections || []).some((row) => relevantSuggestions.some((s) => s.scopeKey === row.scopeKey) && row.included === true)) return { status: "Partial", detail: `${completeAssessments}/${relevantSuggestions.length} assessments complete` };
    return { status: "Pending", detail: `0/${relevantSuggestions.length} assessments complete` };
  }

  return { status: itemDocs.length ? "Completed" : "Pending", detail: "" };
}

function statusClass(status) {
  if (status === "Completed") return "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300";
  if (status === "Partial") return "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300";
  return "border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300";
}

function scopeSuggestionsForItem(itemKey, state) {
  const groups = state?.suggestions?.groups || {};
  if (itemKey === "assignment") return groups.assignment || [];
  if (itemKey === "class_test") return groups.classTests || [];
  if (itemKey === "mid") return groups.mid || [];
  if (itemKey === "final") return groups.final || [];
  if (itemKey === "lab_report") return groups.labReports || [];
  if (itemKey === "lab_exam") return groups.labExams || [];
  if (itemKey === "project_report") return groups.projectReports || [];
  return [];
}

export default function TabCourseFile({ courseId, course }) {
  const [state, setState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [activity, setActivity] = useState("");
  const [filter, setFilter] = useState("All");
  const [query, setQuery] = useState("");
  const [loadError, setLoadError] = useState("");
  const loadGeneration = useRef(0);
  const [setupEditing, setSetupEditing] = useState(false);
  const [sectionCount, setSectionCount] = useState(1);
  const [sectionRows, setSectionRows] = useState([]);
  const [labMappings, setLabMappings] = useState({ labReportAssessmentIds: [], continuousLabAssessmentIds: [], projectReportAssessmentIds: [] });
  const genericInputRef = useRef(null);
  const [pendingUpload, setPendingUpload] = useState(null);
  const [answerRecordEditor, setAnswerRecordEditor] = useState(null);
  const [viewDocument, setViewDocument] = useState(null);
  const [viewLoading, setViewLoading] = useState(false);
  const [viewError, setViewError] = useState("");
  const viewUrlRef = useRef([]);
  useEffect(() => () => { viewUrlRef.current.forEach((url) => URL.revokeObjectURL(url)); }, []);

  const closeDocumentView = () => {
    viewUrlRef.current.forEach((url) => URL.revokeObjectURL(url));
    viewUrlRef.current = [];
    setViewDocument(null);
    setViewError("");
  };
  const handleViewDoc = async (doc) => {
    closeDocumentView();
    const originalName = doc.originalFileName || "Uploaded document";
    setViewDocument({ name: originalName, url: "" });
    setViewLoading(true);
    try {
      const originalBlob = await downloadCourseFileDocumentBlob(courseId, doc.id || doc._id);
      const originalUrl = URL.createObjectURL(originalBlob);
      viewUrlRef.current.push(originalUrl);
      let previewName = originalName;
      let previewBlob = originalBlob;
      let previewUrl = originalUrl;
      if (/\.(?:doc|docx|xls|xlsx|xlsm|ppt|pptx)$/i.test(originalName)) {
        try {
          const officeFile = new File([originalBlob], originalName, { type: originalBlob.type || "application/octet-stream" });
          previewBlob = await convertCourseFileOfficeToPdf(courseId, officeFile);
          previewUrl = URL.createObjectURL(previewBlob);
          viewUrlRef.current.push(previewUrl);
          previewName = `${originalName}.pdf`;
        } catch (conversionError) {
          // Keep the original file downloadable when PDF conversion is unavailable.
          console.warn("Office document preview unavailable:", conversionError);
        }
      }
      setViewDocument({ name: previewName, originalName, url: previewUrl, downloadUrl: originalUrl, blob: previewBlob });
    } catch (error) {
      setViewError(error?.response?.data?.message || error.message || "Unable to view this document.");
    } finally { setViewLoading(false); }
  };

  const load = async (initial = true) => {
    const generation = ++loadGeneration.current;
    if (initial) { setLoading(true); setLoadError(""); }
    try {
      const data = await fetchCourseFileState(courseId);
      if (generation !== loadGeneration.current) return;
      setState(data);
      if (data?.config?.sections?.length) {
        setSectionRows(data.config.sections.map((row) => ({ section: String(row.section || ""), shortCode: String(row.shortCode || "") })));
        setSectionCount(data.config.sections.length);
      } else prepareDefaultSections(1, data);
      const mappingsWereSaved = data?.config?.labMappingsInitialized === true;
      setLabMappings({
        labReportAssessmentIds: (mappingsWereSaved ? data?.config?.labReportAssessmentIds || [] : data?.suggestions?.defaults?.labReportAssessmentIds || []).map(String),
        continuousLabAssessmentIds: (mappingsWereSaved ? data?.config?.continuousLabAssessmentIds || [] : data?.suggestions?.defaults?.continuousLabAssessmentIds || []).map(String),
        projectReportAssessmentIds: (mappingsWereSaved ? data?.config?.projectReportAssessmentIds || [] : data?.suggestions?.defaults?.projectReportAssessmentIds || []).map(String),
      });
      // The state endpoint already supplies readiness. Probe only unresolved
      // legacy sections, after rendering, never block the document workspace.
      if (data?.eligible && String(data?.course?.courseType || "theory").toLowerCase() !== "lab") {
        const unresolved = automaticSectionRows(data).filter((source) => !source.attendanceReady);
        if (unresolved.length) Promise.all(unresolved.map(async (source) => {
          try {
            const sheet = await fetchAttendanceSheet(source.courseId);
            const count = Array.isArray(sheet?.sessions) ? sheet.sessions.length : 0;
            return count ? { ...source, attendanceReady: true, attendanceRecordCount: count } : null;
          } catch { return null; }
        })).then((results) => {
          if (generation !== loadGeneration.current) return;
          const updates = new Map(results.filter(Boolean).map((row) => [String(row.courseId), row]));
          if (!updates.size) return;
          setState((prev) => {
            if (!prev || String(prev.course?.id) !== String(courseId)) return prev;
            const sections = automaticSectionRows(prev).map((row) => updates.get(String(row.courseId)) || row);
            const owner = sections.find((row) => row.isOwner) || {};
            return { ...prev, autoSources: { ...prev.autoSources, sections, attendanceReady: owner.attendanceReady === true, attendanceRecordCount: Number(owner.attendanceRecordCount || 0) } };
          });
        });
      }
    } catch (error) {
      if (generation !== loadGeneration.current) return;
      if (initial) setLoadError(error?.response?.data?.message || error.message || "Unable to load course file.");
      else Swal.fire("Could not refresh Course File", error?.response?.data?.message || error.message, "error");
    } finally {
      if (generation === loadGeneration.current && initial) setLoading(false);
    }
  };

  useEffect(() => { setState(null); setFilter("All"); setQuery(""); load(); return () => { loadGeneration.current += 1; }; }, [courseId]);

  // Every document mutation returns the persisted record. Merge it into the
  // current section immediately instead of downloading the full workspace.
  const mergeDocuments = (rows, removedIds = []) => {
    setState((prev) => mergeCourseFileDocuments(prev, courseId, rows, removedIds));
  };

  const uploadAndMerge = async (itemKey, files, metadata) => {
    const rows = await uploadCourseFileDocuments(courseId, itemKey, files, metadata, (event) => {
      if (event.total > 0) {
        const percent = Math.min(100, Math.round(event.loaded / event.total * 100));
        setActivity(percent === 100 ? "Saving documents…" : `Uploading · ${percent}%`);
      }
    });
    mergeDocuments(rows);
    return rows;
  };

  const prepareDefaultSections = (count, source = state) => {
    const n = Math.max(1, Math.min(30, Number(count) || 1));
    const current = String(source?.course?.section || course?.section || "");
    const shortcode = source?.teacher?.shortCode || "";
    const numeric = /^\d+$/.test(current);
    const rows = Array.from({ length: n }, (_, i) => {
      const section = numeric && n >= Number(current) ? String(i + 1) : i === 0 ? current || "1" : String(i + 1);
      return { section, shortCode: section === current ? shortcode : "" };
    });
    setSectionRows(rows);
    setSectionCount(n);
  };

  const resizeSections = (count) => {
    const n = Math.max(1, Math.min(30, Number(count) || 1));
    setSectionRows((prev) => {
      const next = prev.slice(0, n);
      const used = new Set(next.map((row) => String(row.section || "")));
      let candidate = 1;
      while (next.length < n) {
        while (used.has(String(candidate))) candidate += 1;
        next.push({ section: String(candidate), shortCode: "" });
        used.add(String(candidate));
        candidate += 1;
      }
      return next;
    });
    setSectionCount(n);
  };

  const removeSectionRow = (index) => {
    setSectionRows((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((_, i) => i !== index);
      setSectionCount(next.length);
      return next;
    });
  };

  const addSectionRow = () => resizeSections(Math.min(30, sectionRows.length + 1));

  const completion = useMemo(() => {
    const result = {};
    (state?.checklist || []).forEach((item) => { result[item.key] = statusForItem(item, state); });
    return result;
  }, [state]);

  const completedCount = useMemo(() => Object.values(completion).filter((row) => row.status === "Completed").length, [completion]);

  const handleSaveSetup = async () => {
    if (!sectionRows.length || sectionRows.some((row) => !String(row.section || "").trim())) {
      return Swal.fire("Section required", "Every row needs a section number/name.", "warning");
    }
    setBusy(true);
    try {
      await saveCourseFileSetup(courseId, sectionRows);
      setSetupEditing(false);
      await load(false);
      Swal.fire({ toast: true, position: "top-end", icon: "success", title: "Course-file sections saved", timer: 1300, showConfirmButton: false });
    } catch (error) {
      Swal.fire("Could not save", error?.response?.data?.message || error.message, "error");
    } finally { setBusy(false); setActivity(""); }
  };

  const startGenericUpload = (itemKey, options = {}) => {
    setPendingUpload({ itemKey, ...options });
    setTimeout(() => genericInputRef.current?.click(), 0);
  };

  const chooseSectionForFile = async (file, detected = "", allowedSections = null) => {
    const configuredSections = (state?.config?.sections || []).map((row) => String(row.section || ""));
    const sections = Array.isArray(allowedSections) && allowedSections.length ? configuredSections.filter((section) => allowedSections.includes(section)) : configuredSections;
    if (detected && sections.includes(String(detected))) return String(detected);
    if (sections.length === 1) return sections[0];
    const options = Object.fromEntries(sections.map((section) => [section, `Section ${section}`]));
    const result = await Swal.fire({
      title: `Select section for ${file.name}`,
      input: "select",
      inputOptions: options,
      inputPlaceholder: "Select section",
      showCancelButton: true,
      inputValidator: (value) => !value ? "Select a section" : undefined,
    });
    return result.isConfirmed ? String(result.value || "") : "";
  };

  const handleGenericFiles = async (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    const request = pendingUpload;
    setPendingUpload(null);
    if (!files.length || !request) return;

    setBusy(true);
    setActivity("Preparing files…");
    try {
      const metadata = [];
      if (request.sectioned) {
        const allSections = (state?.config?.sections || []).map((row) => String(row.section || ""));
        const ownerSection = String(state?.course?.section || "");
        const sections = request.otherSectionsOnly ? allSections.filter((section) => section !== ownerSection) : allSections;
        if (!sections.length) throw new Error("No other configured sections are available for this upload.");
        for (const file of files) {
          const detected = await detectSectionFromCourseFile(file, sections);
          const section = await chooseSectionForFile(file, detected, sections);
          if (!section) throw new Error(`Section mapping was cancelled for ${file.name}.`);
          const row = (state?.config?.sections || []).find((x) => String(x.section) === section);
          metadata.push({ section, facultyShortCode: row?.shortCode || "", includeInCombined: true, label: request.label || "", assessmentId: request.assessmentId || "", scopeKey: request.scopeKey || "", band: request.band || "" });
        }
      } else {
        metadata.push(...files.map(() => ({ section: request.section || "", includeInCombined: request.includeInCombined !== false, label: request.label || "", assessmentId: request.assessmentId || "", scopeKey: request.scopeKey || "", band: request.band || "" })));
      }
      const previousDocs = request.replaceSection
        ? (state?.documents || []).filter((doc) => doc.itemKey === request.itemKey && String(doc.section || "") === String(request.section || ""))
        : request.replaceScopeKey
          ? (state?.documents || []).filter((doc) => doc.itemKey === request.itemKey && String(doc.scopeKey || "") === String(request.scopeKey || "") && (!request.section || String(doc.section || "") === String(request.section || "")))
          : [];
      await uploadAndMerge(request.itemKey, files, metadata);
      const failed = [];
      for (const previous of previousDocs.filter((doc) => !doc.linkedFromSibling)) {
        const id = previous.id || previous._id;
        try { await deleteCourseFileDocument(courseId, id); mergeDocuments([], [id]); }
        catch { failed.push(previous.originalFileName); }
      }
      if (failed.length) {
        Swal.fire("New files saved", "Some old files could not be removed. Remove them manually from Attached Documents.", "warning");
        return;
      }
      Swal.fire({ toast: true, position: "top-end", icon: "success", title: `${files.length} file${files.length === 1 ? "" : "s"} uploaded`, timer: 1200, showConfirmButton: false });
    } catch (error) {
      Swal.fire("Upload failed", error?.response?.data?.message || error.message, "error");
    } finally { setBusy(false); setActivity(""); }
  };

  const handleSampleFile = async (event, itemKey, suggestion, band, candidate) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !candidate) return;
    setBusy(true);
    try {
      await uploadAndMerge(itemKey, [file], [{
        section: String(state?.course?.section || ""),
        facultyShortCode: state?.teacher?.shortCode || "",
        assessmentId: suggestion.assessmentId || "",
        scopeKey: suggestion.scopeKey,
        band,
        studentId: candidate.studentId,
        studentRoll: candidate.roll,
        studentName: candidate.name,
        label: `${BAND_LABEL[band]} - ${suggestion.title}`,
        includeInCombined: true,
      }]);
    } catch (error) {
      Swal.fire("Upload failed", error?.response?.data?.message || error.message, "error");
    } finally { setBusy(false); setActivity(""); }
  };

  const handleCandidateChange = async (suggestion, band, studentId) => {
    const existing = (state?.config?.selections || []).find((row) => row.scopeKey === suggestion.scopeKey && row.band === band);
    // A different physical script has not been confirmed yet.
    const included = existing?.included === true && String(existing.studentId) === String(studentId);
    setBusy(true);
    try {
      await saveCourseFileSelection(courseId, { scopeKey: suggestion.scopeKey, band, studentId, included });
      setState((prev) => ({
        ...prev,
        config: {
          ...prev.config,
          selections: [
            ...(prev.config?.selections || []).filter((row) => !(row.scopeKey === suggestion.scopeKey && row.band === band)),
            { scopeKey: suggestion.scopeKey, band, studentId, included },
          ],
        },
      }));
    } catch (error) {
      Swal.fire("Could not save selection", error?.response?.data?.message || error.message, "error");
    } finally { setBusy(false); setActivity(""); }
  };

  const handleSampleIncluded = async (suggestion, band, candidate, included) => {
    if (!candidate?.studentId) return;
    setBusy(true);
    try {
      await saveCourseFileSelection(courseId, { scopeKey: suggestion.scopeKey, band, studentId: candidate.studentId, included });
      setState((prev) => ({
        ...prev,
        config: {
          ...prev.config,
          selections: [
            ...(prev.config?.selections || []).filter((row) => !(row.scopeKey === suggestion.scopeKey && row.band === band)),
            { scopeKey: suggestion.scopeKey, band, studentId: candidate.studentId, included },
          ],
        },
      }));
    } catch (error) {
      Swal.fire("Could not update script status", error?.response?.data?.message || error.message, "error");
    } finally { setBusy(false); setActivity(""); }
  };

  const handleUseSubmission = async (itemKey, suggestion, band, candidate) => {
    if (!candidate?.submissionId) return;
    setBusy(true);
    try {
      const doc = await importLabSubmissionToCourseFile(courseId, { submissionId: candidate.submissionId, itemKey, band, scopeKey: suggestion.scopeKey });
      mergeDocuments(doc);
      Swal.fire({ toast: true, position: "top-end", icon: "success", title: "Submitted file attached", timer: 1000, showConfirmButton: false });
    } catch (error) {
      Swal.fire("Could not attach submission", error?.response?.data?.message || error.message, "error");
    } finally { setBusy(false); setActivity(""); }
  };

  const handleDelete = async (doc) => {
    const confirm = await Swal.fire({ title: "Remove this file?", text: doc.originalFileName, icon: "warning", showCancelButton: true, confirmButtonText: "Remove" });
    if (!confirm.isConfirmed) return;
    setBusy(true);
    try {
      await deleteCourseFileDocument(courseId, doc.id || doc._id);
      mergeDocuments([], [doc.id || doc._id]);
    } catch (error) { Swal.fire("Could not remove file", error?.response?.data?.message || error.message, "error"); }
    finally { setBusy(false); setActivity(""); }
  };

  const handleDownloadDoc = async (doc) => {
    try {
      const blob = await downloadCourseFileDocumentBlob(courseId, doc.id || doc._id);
      saveAs(blob, doc.originalFileName || "document");
    } catch (error) {
      Swal.fire("Download failed", error?.response?.data?.message || error.message, "error");
    }
  };

  const handleExternalObeUpload = async (files) => {
    if (!files?.length) return;
    setBusy(true);
    setActivity("Preparing CO-PO documents…");
    try {
      const configuredSections = (state?.config?.sections || []).map((row) => String(row.section || ""));
      for (const file of files) {
        const isPdf = /\.pdf$/i.test(file.name || "") || String(file.type || "").toLowerCase().includes("pdf");
        if (isPdf) {
          let section = await detectSectionFromCourseFile(file, configuredSections);
          if (!configuredSections.includes(section)) section = await chooseSectionForFile(file, section);
          if (!section) throw new Error(`Section mapping cancelled for ${file.name}`);
          const sectionRow = (state?.config?.sections || []).find((row) => String(row.section) === section);
          await uploadAndMerge("course_evaluation", [file], [{
            section,
            facultyShortCode: sectionRow?.shortCode || "",
            label: "OBE / CO-PO PDF - kept exactly as uploaded",
            includeInCombined: true,
          }]);
          continue;
        }

        if (!/\.(xlsx|xlsm|xls)$/i.test(file.name || "")) {
          throw new Error(`${file.name} is not a supported CO-PO Excel or PDF file.`);
        }
        const inspected = await readObeWorkbookCourseMeta(file);
        if (!inspected.sheetNames.includes("GradeSheet") || !inspected.sheetNames.includes("Course Report")) {
          throw new Error(`${file.name} does not contain the official GradeSheet and Course Report worksheets.`);
        }
        let section = String(inspected.course.section || "");
        if (!configuredSections.includes(section)) section = await chooseSectionForFile(file, section);
        if (!section) throw new Error(`Section mapping cancelled for ${file.name}`);
        const sectionRow = (state?.config?.sections || []).find((row) => String(row.section) === section);

        // Use exactly the same final conversion rules used for this faculty's own
        // workbook, so every uploaded teacher workbook produces the same Course
        // Report / GradeSheet print layout.
        setActivity("Converting CO-PO workbook…");
        const reportBlob = await convertCourseFileOfficeToPdf(courseId, file, "Course Report");
        const gradeBlob = await convertCourseFileOfficeToPdf(courseId, file, "GradeSheet");
        const prefix = `${state.course?.intake || inspected.course.intake || ""}-${section}_${state.course?.code || inspected.course.code || "Course"}`;
        const reportFile = new File([reportBlob], `Course_Report_${safeFileName(prefix)}.pdf`, { type: "application/pdf" });
        const gradeFile = new File([gradeBlob], `GradeSheet_${safeFileName(prefix)}.pdf`, { type: "application/pdf" });
        await uploadAndMerge("course_evaluation", [file, reportFile], [
          { section, facultyShortCode: sectionRow?.shortCode || "", label: "OBE CO-PO Workbook", includeInCombined: false },
          { section, facultyShortCode: sectionRow?.shortCode || "", label: "Course Report - converted with the portal's final Course Report layout", includeInCombined: true, sourceKind: "generated" },
        ]);
        await uploadAndMerge("obe_gradesheet", [gradeFile], [
          { section, facultyShortCode: sectionRow?.shortCode || "", label: "OBE Grade Sheet - converted with the portal's final GradeSheet layout", includeInCombined: true, sourceKind: "generated" },
        ]);
      }
      Swal.fire({ toast: true, position: "top-end", icon: "success", title: "CO-PO files processed", text: "Excel files use the same final portal conversion as the current section; uploaded PDFs are kept unchanged.", timer: 2200, showConfirmButton: false });
    } catch (error) {
      console.error(error);
      Swal.fire("Could not process CO-PO file", error?.response?.data?.message || error.message, "error");
    } finally { setBusy(false); setActivity(""); }
  };


  const getCurrentObeWorkbook = async (targetCourseId = courseId, targetSection = state.course.section) => {
    const payload = await getObeExportPayload(targetCourseId);
    const normalizedPayload = {
      ...payload,
      blueprints: (payload.blueprints || []).map((blueprint) => ({
        ...blueprint,
        items: (blueprint.items || []).map((item) => {
          const label = String(item.label || "").trim();
          return {
            ...item,
            label: /^CO\d+\s+Allocation$/i.test(label)
              ? String(item.coCode || label.replace(/\s+Allocation$/i, "")).trim()
              : label,
          };
        }),
      })),
    };
    const workbookBlob = (await exportObeWorkbook(normalizedPayload)).blob;
    const workbookFile = new File([workbookBlob], "Current_OBE.xlsm", {
      type: "application/vnd.ms-excel.sheet.macroEnabled.12",
    });
    const prefix = `${state.course.intake || ""}-${targetSection || ""}_${state.course.code || "Course"}`;
    return { workbookBlob, workbookFile, prefix };
  };

  const getCurrentObeFiles = async (targetCourseId = courseId, targetSection = state.course.section) => {
    const { workbookBlob, workbookFile, prefix } = await getCurrentObeWorkbook(targetCourseId, targetSection);
    // Run sequentially. LibreOffice starts a real Office conversion process;
    // doing two conversions at once is slower on localhost and can fail on Windows.
    const reportBlob = await convertCourseFileOfficeToPdf(targetCourseId, workbookFile, "Course Report");
    const gradeBlob = await convertCourseFileOfficeToPdf(targetCourseId, workbookFile, "GradeSheet");
    return [
      { name: `OBE_CO_PO_${safeFileName(prefix)}.xlsm`, blob: workbookBlob, folder: "08 Course Evaluation", combined: false },
      { name: `Course_Report_${safeFileName(prefix)}.pdf`, blob: reportBlob, folder: "08 Course Evaluation", combined: true },
      { name: `GradeSheet_${safeFileName(prefix)}.pdf`, blob: gradeBlob, folder: "08 Course Evaluation", combined: true },
    ];
  };

  const handleDownloadCurrentObe = async (type, targetCourseId = courseId) => {
    setBusy(true);
    try {
      const source = automaticSectionRows(state).find((row) => String(row.courseId) === String(targetCourseId));
      if (!source?.obeReady) throw new Error("OBE data is not ready for this section.");
      const { workbookBlob, workbookFile, prefix } = await getCurrentObeWorkbook(targetCourseId, source.section);
      if (type === "excel") {
        saveAs(workbookBlob, `OBE_CO_PO_${safeFileName(prefix)}.xlsm`);
        return;
      }
      const sheetName = type === "report" ? "Course Report" : "GradeSheet";
      const blob = await convertCourseFileOfficeToPdf(targetCourseId, workbookFile, sheetName);
      const name = type === "report"
        ? `Course_Report_${safeFileName(prefix)}.pdf`
        : `GradeSheet_${safeFileName(prefix)}.pdf`;
      saveAs(blob, name);
    } catch (error) {
      Swal.fire("Generation failed", error?.response?.data?.message || error.message, "error");
    } finally {
      setBusy(false); setActivity("");
    }
  };

  const buildCurrentAttendancePdf = async (targetCourseId = courseId) => {
    const data = await fetchAttendanceSheet(targetCourseId);
    const sessions = data?.sessions || [];
    if (!sessions.length) throw new Error(`No saved attendance is available for section ${data?.course?.section || "selected"}.`);
    const students = [...(data?.students || [])].sort((a, b) =>
      String(a?.roll || "").localeCompare(String(b?.roll || ""), undefined, { numeric: true, sensitivity: "base" })
    );
    const matrix = data?.matrix || {};
    const rows = students.map((student) => {
      let presentCount = 0;
      sessions.forEach((session) => {
        if (matrix?.[student.roll]?.[session.key]) presentCount += 1;
      });
      const percentage = sessions.length ? Number(((presentCount / sessions.length) * 100).toFixed(2)) : 0;
      return { roll: student.roll, name: student.name, presentCount, totalClasses: sessions.length, percentage };
    });
    const computed = { sessions, students, matrix, rows };
    const { doc, filename } = createAttendancePdf({ data, computed, teacherFallback: state?.teacher || {} });
    return { blob: doc.output("blob"), name: filename || `Attendance_${state?.course?.code || "Course"}.pdf` };
  };

  const handleDownloadAutoAttendance = async (targetCourseId = courseId) => {
    setBusy(true);
    try {
      const built = await buildCurrentAttendancePdf(targetCourseId);
      saveAs(built.blob, built.name);
    } catch (error) {
      Swal.fire("Could not generate attendance PDF", error?.response?.data?.message || error.message, "error");
    } finally {
      setBusy(false); setActivity("");
    }
  };

  const toggleAutoAttendance = async (value) => {
    const enabled = value !== false;
    setState((prev) => ({ ...prev, config: { ...prev.config, autoAttendanceEnabled: enabled } }));
    try {
      await saveCourseFileMappings(courseId, { autoAttendanceEnabled: enabled });
    } catch (error) {
      setState((prev) => ({ ...prev, config: { ...prev.config, autoAttendanceEnabled: !enabled } }));
      Swal.fire("Could not update attendance source", error?.response?.data?.message || error.message, "error");
    }
  };

  const saveMappings = async () => {
    setBusy(true);
    try {
      await saveCourseFileMappings(courseId, labMappings);
      await load(false);
      Swal.fire({ toast: true, position: "top-end", icon: "success", title: "Lab mapping saved", timer: 1000, showConfirmButton: false });
    } catch (error) { Swal.fire("Could not save", error?.response?.data?.message || error.message, "error"); }
    finally { setBusy(false); setActivity(""); }
  };

  const getCurrentClpFiles = async () => {
    const [students, marks] = await Promise.all([getCourseStudents(courseId), fetchMarksForCourse(courseId)]);
    const built = buildContinuousLabFiles({ state, students, marks, assessmentIds: labMappings.continuousLabAssessmentIds });
    const prefix = `${state.course.intake || ""}-${state.course.section || ""}_${state.course.code || "Course"}`;
    return [
      { name: `Continuous_Lab_Performance_${safeFileName(prefix)}.xlsx`, blob: built.excelBlob, folder: "04 Continuous Lab Performance", combined: false },
      { name: `Continuous_Lab_Performance_${safeFileName(prefix)}.pdf`, blob: built.pdfBlob, folder: "04 Continuous Lab Performance", combined: true },
    ];
  };

  const handleDownloadClp = async (type) => {
    setBusy(true);
    try {
      const files = await getCurrentClpFiles();
      const match = files.find((f) => type === "pdf" ? f.name.endsWith(".pdf") : f.name.endsWith(".xlsx"));
      saveAs(match.blob, match.name);
    } catch (error) { Swal.fire("Generation failed", error.message, "error"); }
    finally { setBusy(false); setActivity(""); }
  };

  const getAnswerRecordRows = (period) => {
    const saved = state?.config?.answerScriptRecords?.[period] || [];
    if (saved.length) {
      return ALL_BANDS.map((band) => {
        const row = saved.find((item) => item.band === band);
        return row ? {
          ...row,
          band,
          roll: row.studentRoll || row.roll || "",
          name: row.studentName || row.name || "",
        } : null;
      }).filter(Boolean);
    }
    const list = period === "mid" ? state?.suggestions?.groups?.mid || [] : state?.suggestions?.groups?.final || [];
    const suggestion = list[0];
    if (!suggestion) return [];
    return ALL_BANDS.map((band) => {
      const candidate = getSelectedCandidate(state, suggestion, band);
      return candidate ? { ...candidate, band, remarks: "" } : null;
    }).filter(Boolean);
  };

  const editAnswerRecord = (period) => {
    const rows = getAnswerRecordRows(period);
    if (!rows.length) {
      Swal.fire("No mark data", `No matching ${period} assessment/marks were found.`, "warning");
      return;
    }
    setAnswerRecordEditor({
      period,
      rows: ALL_BANDS.map((band) => {
        const row = rows.find((item) => item.band === band) || { band };
        return {
          ...row,
          band,
          scriptSerialNo: String(row.scriptSerialNo || row.answerScriptSlNo || ""),
          studentRoll: String(row.studentRoll || row.roll || ""),
          studentName: String(row.studentName || row.name || ""),
          scoreDisplay: String(row.scoreDisplay ?? row.score ?? ""),
          remarks: String(row.remarks || ""),
        };
      }),
    });
  };

  const updateAnswerRecordEditor = (band, field, value) => {
    setAnswerRecordEditor((prev) => prev ? {
      ...prev,
      rows: prev.rows.map((row) => row.band === band ? { ...row, [field]: value } : row),
    } : prev);
  };

  const saveAnswerRecordEditor = async () => {
    if (!answerRecordEditor) return;
    const { period, rows } = answerRecordEditor;
    const currentRecords = state?.config?.answerScriptRecords || { mid: [], final: [] };
    const payloadRows = rows.map((row) => ({
      band: row.band,
      studentId: row.studentId || null,
      scriptSerialNo: String(row.scriptSerialNo || "").trim(),
      studentRoll: String(row.studentRoll || "").trim(),
      studentName: String(row.studentName || "").trim(),
      scoreDisplay: String(row.scoreDisplay || "").trim(),
      remarks: String(row.remarks || "").trim(),
    }));
    setBusy(true);
    try {
      const config = await saveCourseFileMappings(courseId, { answerScriptRecords: { ...currentRecords, [period]: payloadRows } });
      setState((prev) => ({ ...prev, config: { ...prev.config, answerScriptRecords: config.answerScriptRecords } }));
      setAnswerRecordEditor(null);
      Swal.fire({ toast: true, position: "top-end", icon: "success", title: "Answer-script record saved", timer: 1000, showConfirmButton: false });
    } catch (error) {
      Swal.fire("Could not save", error?.response?.data?.message || error.message, "error");
    } finally {
      setBusy(false); setActivity("");
    }
  };

  const resetAnswerRecord = async (period) => {
    const currentRecords = state?.config?.answerScriptRecords || { mid: [], final: [] };
    setBusy(true);
    try {
      const config = await saveCourseFileMappings(courseId, { answerScriptRecords: { ...currentRecords, [period]: [] } });
      setState((prev) => ({ ...prev, config: { ...prev.config, answerScriptRecords: config.answerScriptRecords } }));
    } catch (error) { Swal.fire("Could not reset", error?.response?.data?.message || error.message, "error"); }
    finally { setBusy(false); setActivity(""); }
  };

  const buildTemplatePdf = async (docxBlob, fileName) => {
    const file = new File([docxBlob], fileName, {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    return convertCourseFileOfficeToPdf(courseId, file);
  };

  const buildPackageEntries = async () => {
    const entries = [];
    const checklistDocx = await buildChecklistDocxFromTemplate(state, completion);
    const checklistDocxName = "00_Course_File_Checklist.docx";
    const checklistPdf = await buildTemplatePdf(checklistDocx, checklistDocxName);
    entries.push({ name: "00_Course_File_Checklist.pdf", blob: checklistPdf, folder: "00 Checklist", combined: true, order: 0 });
    entries.push({ name: checklistDocxName, blob: checklistDocx, folder: "00 Checklist", combined: false, order: 0.01 });

    const checklistOrder = new Map((state.checklist || []).map((item, index) => [item.key, index + 1]));

    const sourceSections = automaticSectionRows(state);
    if (String(state.course?.courseType || "theory").toLowerCase() !== "lab" && state?.config?.autoAttendanceEnabled !== false) {
      for (const source of sourceSections) {
        if (!source.attendanceReady) continue;
        const hasManual = (state.documents || []).some((doc) => doc.itemKey === "attendance" && String(doc.section || "") === String(source.section));
        if (hasManual) continue;
        const attendance = await buildCurrentAttendancePdf(source.courseId);
        entries.push({
          name: attendance.name,
          blob: attendance.blob,
          folder: `${String(checklistOrder.get("attendance") || 2).padStart(2, "0")} Attendance sheet [All sections]`,
          combined: true,
          order: checklistOrder.get("attendance") || 2,
        });
      }
    }

    for (const source of sourceSections) {
      if (!source.obeReady) continue;
      const sectionDocs = (state.documents || []).filter((doc) =>
        String(doc.section || "") === String(source.section)
      );
      const hasReport = sectionDocs.some((doc) => doc.itemKey === "course_evaluation" && doc.includeInCombined !== false);
      const hasGradeSheet = sectionDocs.some((doc) => doc.itemKey === "obe_gradesheet" && doc.includeInCombined !== false);
      const hasWorkbook = sectionDocs.some((doc) => doc.itemKey === "course_evaluation" && /\.xlsm?$/i.test(String(doc.originalFileName || "")));
      if (hasReport && hasGradeSheet && hasWorkbook) continue;
      const generated = await getCurrentObeFiles(source.courseId, source.section);
      generated.forEach((entry) => {
        if (/^Course_Report_/i.test(entry.name) && hasReport) return;
        if (/^GradeSheet_/i.test(entry.name) && hasGradeSheet) return;
        if (/^OBE_CO_PO_/i.test(entry.name) && hasWorkbook) return;
        entries.push({ ...entry, order: checklistOrder.get("course_evaluation") || 8 });
      });
    }
    if (state.course?.courseType === "lab" && state.autoSources?.continuousLabReady && labMappings.continuousLabAssessmentIds.length) {
      const clp = await getCurrentClpFiles();
      clp.forEach((entry) => entries.push({ ...entry, order: checklistOrder.get("continuous_lab") || 4 }));
    }

    for (const doc of state.documents || []) {
      if (["class_test", "mid", "final", "lab_exam"].includes(doc.itemKey) && doc.band) continue;
      const blob = await downloadCourseFileDocumentBlob(courseId, doc.id || doc._id);
      const itemIndex = checklistOrder.get(doc.itemKey) || (doc.itemKey === "obe_gradesheet" ? (checklistOrder.get("course_evaluation") || 8) : 99);
      const checklistItem = (state.checklist || []).find((item) => item.key === doc.itemKey);
      const folderTitle = checklistItem ? `${String(itemIndex).padStart(2, "0")} ${checklistItem.title}` : doc.itemKey === "obe_gradesheet" ? `${String(itemIndex).padStart(2, "0")} Course Evaluation - Grade Sheet` : `99 ${doc.itemKey}`;
      const originalName = doc.originalFileName || "document";
      const isSectionDocument = (state.checklist || []).some((item) => item.key === doc.itemKey && item.mode === "all_sections") || doc.itemKey === "obe_gradesheet";
      const archiveName = isSectionDocument && doc.section && (state.config?.sections || []).length > 1
        ? `Section_${safeFileName(String(doc.section))}_${originalName}` : originalName;
      // Course Outline is a required serial course-file item. Older uploads can
      // carry includeInCombined=false from earlier Course File versions, which
      // made a perfectly valid uploaded outline disappear from Combine/Print.
      // Always include the outline when it exists; keep the stored flag for
      // optional/generated documents such as the source OBE workbook.
      const wantsCombined = doc.itemKey === "outline" ? true : doc.includeInCombined !== false;
      const isWordDocument = /\.docx?$/i.test(originalName);

      if (isWordDocument && wantsCombined) {
        // Keep the faculty's original Word file in the ZIP, but use LibreOffice
        // to create a faithful PDF copy for the serial combined course file.
        // This also supports legacy .doc files, which the browser-side DOCX
        // reader cannot reliably render.
        try {
          const officeFile = new File([blob], originalName, {
            type: doc.mimeType || blob.type || "application/octet-stream",
          });
          const pdfBlob = await convertCourseFileOfficeToPdf(courseId, officeFile);
          entries.push({ name: archiveName, blob, folder: folderTitle, combined: false, order: itemIndex, doc });
          entries.push({
            name: `${archiveName.replace(/\.docx?$/i, "")}.pdf`,
            blob: pdfBlob,
            folder: folderTitle,
            combined: true,
            zipInclude: false,
            order: itemIndex,
            doc,
          });
          continue;
        } catch (conversionError) {
          console.warn("Could not pre-convert Word course-file document", originalName, conversionError);
        }
      }

      entries.push({ name: archiveName, blob, folder: folderTitle, combined: wantsCombined, order: itemIndex, doc });
    }

    const supplementary = state.config?.supplementary || { includeMidSelectionSheet: true, includeFinalSelectionSheet: true };
    if (supplementary.includeMidSelectionSheet !== false) {
      const rows = getAnswerRecordRows("mid");
      if (rows.length) {
        const docx = await buildAnswerScriptRecordDocxFromTemplate(state, "mid", rows, {
          includeSignature: state.config?.supplementary?.includeMidSignature === true,
        });
        const docxName = "Answer_Script_Selection_Mid.docx";
        const pdf = await buildTemplatePdf(docx, docxName);
        entries.push({ name: "Answer_Script_Selection_Mid.pdf", blob: pdf, folder: "90 Supplementary Answer Script Records", combined: true, order: 90 });
        entries.push({ name: docxName, blob: docx, folder: "90 Supplementary Answer Script Records", combined: false, order: 90.01 });
      }
    }
    if (supplementary.includeFinalSelectionSheet !== false) {
      const rows = getAnswerRecordRows("final");
      if (rows.length) {
        const docx = await buildAnswerScriptRecordDocxFromTemplate(state, "final", rows, {
          includeSignature: state.config?.supplementary?.includeFinalSignature === true,
        });
        const docxName = "Answer_Script_Selection_Final.docx";
        const pdf = await buildTemplatePdf(docx, docxName);
        entries.push({ name: "Answer_Script_Selection_Final.pdf", blob: pdf, folder: "90 Supplementary Answer Script Records", combined: true, order: 91 });
        entries.push({ name: docxName, blob: docx, folder: "90 Supplementary Answer Script Records", combined: false, order: 91.01 });
      }
    }

    // Use nullish fallback instead of `||`: order 0 is the checklist and must
    // stay at the beginning of the serial package rather than being treated as 99.
    return entries.sort((a, b) => Number(a.order ?? 99) - Number(b.order ?? 99));
  };

  const handleChecklistDownload = async () => {
    setBusy(true);
    try {
      const docx = await buildChecklistDocxFromTemplate(state, completion);
      const pdf = await buildTemplatePdf(docx, "Course_File_Checklist.docx");
      saveAs(pdf, safeFileName(`Course_File_Checklist_${state.course.code}_${state.course.intake}-${state.course.section}.pdf`));
    } catch (error) {
      Swal.fire("Checklist generation failed", error?.response?.data?.message || error.message, "error");
    } finally { setBusy(false); setActivity(""); }
  };

  const handleCombined = async (mode) => {
    setBusy(true);
    try {
      const entries = await buildPackageEntries();
      if (mode === "zip") {
        const blob = await buildCourseFileZip(entries);
        saveAs(blob, safeFileName(`Course_File_${state.course.code}_${state.course.intake}-${state.course.section}.zip`));
      } else {
        const blob = await combineCourseFileBlobs(
          entries.filter((entry) => entry.combined !== false),
          {
            // Keep normal PDFs on the fast browser path. If pdf.js cannot read
            // a particular uploaded PDF (some scanners/exporters create such
            // files), normalize only that failed PDF through LibreOffice Draw
            // on the backend and retry it. The original upload remains intact.
            normalizePdf: async ({ blob: sourceBlob, name }) => {
              const file = new File([sourceBlob], name || "document.pdf", {
                type: sourceBlob?.type || "application/pdf",
              });
              return convertCourseFileOfficeToPdf(courseId, file);
            },
          }
        );
        if (mode === "print") {
          const url = URL.createObjectURL(blob);
          const win = window.open(url, "_blank");
          if (!win) throw new Error("Please allow pop-ups to print the combined course file.");
          win.addEventListener("load", () => { setTimeout(() => win.print(), 500); }, { once: true });
          setTimeout(() => URL.revokeObjectURL(url), 120000);
        } else {
          saveAs(blob, safeFileName(`Course_File_Combined_${state.course.code}_${state.course.intake}-${state.course.section}.pdf`));
        }
      }
    } catch (error) {
      console.error(error);
      Swal.fire("Could not prepare course file", error?.response?.data?.message || error.message, "error");
    } finally { setBusy(false); setActivity(""); }
  };

  const toggleSupplementary = async (key, value) => {
    const supplementary = { ...(state.config?.supplementary || {}), [key]: value };
    setBusy(true);
    try {
      const config = await saveCourseFileMappings(courseId, { supplementary });
      setState((prev) => ({ ...prev, config: { ...prev.config, supplementary: config.supplementary } }));
    } catch (error) { Swal.fire("Could not save settings", error?.response?.data?.message || error.message, "error"); }
    finally { setBusy(false); setActivity(""); }
  };

  if (loading) return <div className="cf-workspace cf-loading" role="status" aria-label="Loading course file"><div className="cf-skeleton cf-skeleton-hero" /><div className="cf-skeleton cf-skeleton-body" /><span className="sr-only">Loading course file…</span></div>;
  if (loadError) return <div className="cf-workspace cf-error"><h3>Course file could not be loaded</h3><p>{loadError}</p><button onClick={() => load()} className={primaryButton}>Try again</button></div>;
  if (!state?.eligible) return <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">Course File Preparation is available only for Day courses. Evening/DH courses do not show this tab.</div>;

  const setupReady = state.config?.setupCompleted && state.config?.sections?.length;
  const isLab = String(state.course?.courseType || "").toLowerCase() === "lab";
  const totalChecklist = state.checklist?.length || 0;
  const progressPercent = totalChecklist ? Math.round((completedCount / totalChecklist) * 100) : 0;

  const partialCount = Object.values(completion).filter((row) => row.status === "Partial").length;
  const pendingCount = totalChecklist - completedCount - partialCount;
  const matchesItem = (item) => (filter === "All" || completion[item.key]?.status === filter) && `${item.title} ${completion[item.key]?.detail || ""}`.toLowerCase().includes(query.trim().toLowerCase());
  const visibleCount = (state.checklist || []).filter(matchesItem).length;
  const jumpTo = (id) => document.getElementById(id)?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  return (
    <div className="cf-workspace space-y-5 pb-4">
      <input ref={genericInputRef} type="file" multiple={pendingUpload?.multiple !== false} accept={pendingUpload?.accept || undefined} className="hidden" onChange={handleGenericFiles} />
      <section className="cf-hero">
        <div className="cf-hero-main">
          <div className="cf-eyebrow"><CfIcon name="folder" /> Academic workspace <span> / </span> {isLab ? "Lab course file" : "Theory course file"}</div>
          <h3>Course File Preparation</h3>
          <p>{state.course.code} · {state.course.title} · Section {state.course.section || "—"}</p>
          <div className="cf-hero-actions">
            <button disabled={busy || !setupReady} onClick={() => handleCombined("pdf")} className={primaryButton}><CfIcon name="download" /> Combine &amp; download PDF</button>
            <button disabled={busy || !setupReady} onClick={handleChecklistDownload} className={secondaryButton}><CfIcon name="checklist" /> Checklist PDF</button>
            <button disabled={busy || !setupReady} onClick={() => handleCombined("zip")} className={secondaryButton}><CfIcon name="archive" /> ZIP package</button>
            <button disabled={busy || !setupReady} onClick={() => handleCombined("print")} className={secondaryButton}><CfIcon name="print" /> Print</button>
          </div>
        </div>
        <div className="cf-progress-panel">
          <div className="cf-progress-heading"><div><span>File readiness</span><strong>{completedCount}<small> / {totalChecklist}</small></strong></div><div className="cf-ring" style={{ "--progress": `${progressPercent}%` }}><span>{progressPercent}%</span></div></div>
          <div className="cf-progress-track" role="progressbar" aria-label="Checklist completion" aria-valuenow={progressPercent} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${progressPercent}%` }} /></div>
          <div className="cf-progress-legend"><span><i className="cf-dot done" />{completedCount} complete</span><span><i className="cf-dot partial" />{partialCount} partial</span><span><i className="cf-dot pending" />{pendingCount} pending</span></div>
        </div>
      </section>
      {busy && <div className="cf-operation" role="status"><span className="cf-spinner" />{activity || "Working…"}<span className="cf-operation-note">Your workspace stays open</span></div>}
      <div className="cf-layout">
        <aside className="cf-rail" aria-label="Course file navigation">
          <div className="cf-rail-label">Workspace</div>
          <button type="button" className="cf-nav-link" onClick={() => jumpTo("cf-setup")}><CfIcon name="settings" /> Section &amp; faculty <span>{state.config?.sections?.length || 0}</span></button>
          {setupReady && isLab && <button type="button" className="cf-nav-link" onClick={() => jumpTo("cf-mapping")}><CfIcon name="settings" /> Lab mapping</button>}
          {setupReady && <><button type="button" className="cf-nav-link" onClick={() => jumpTo("cf-checklist")}><CfIcon name="checklist" /> Checklist <span>{completedCount}/{totalChecklist}</span></button><button type="button" className="cf-nav-link" onClick={() => jumpTo("cf-records")}><CfIcon name="file" /> Script records</button></>}
          <div className="cf-rail-divider" />
          <div className="cf-rail-label">Evidence</div>
          <div className="cf-rail-stat"><CfIcon name="archive" /><div><strong>{state.documents?.length || 0}</strong><span>Attached documents</span></div></div>
          <button disabled={busy || setupEditing} className="cf-refresh" onClick={async () => { setBusy(true); setActivity("Refreshing workspace…"); try { await load(false); } finally { setBusy(false); setActivity(""); } }}><CfIcon name="refresh" /> Refresh data</button>
        </aside>
        <div className="cf-content space-y-4">
      <section id="cf-setup" className="cf-panel overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-4 dark:border-slate-800 dark:bg-slate-800/35 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-sm font-black text-slate-700 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">01</span>
            <div>
              <h4 className="text-base font-extrabold text-slate-950 dark:text-white">Section & Faculty Setup</h4>
              <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">Define the sections included in this course file and assign the responsible faculty shortcode.</p>
            </div>
          </div>
          {setupReady && !setupEditing && <button disabled={busy} onClick={() => setSetupEditing(true)} className={secondaryButton}>Edit Setup</button>}
        </div>

        <div className="p-5">
          {(!setupReady || setupEditing) ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-800/45">
                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500">Number of sections</label>
                  <input type="number" min="1" max="30" value={sectionCount} onChange={(e) => resizeSections(e.target.value)} className="h-11 w-28 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100" />
                </div>
                <button type="button" onClick={addSectionRow} disabled={sectionRows.length >= 30} className={secondaryButton}>+ Add Section</button>
              </div>
              <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
                <div className="overflow-x-auto">
                  <table className="min-w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wide text-slate-500 dark:bg-slate-800/70 dark:text-slate-400"><tr><th className="px-4 py-3.5">Section</th><th className="px-4 py-3.5">Faculty Shortcode</th><th className="px-4 py-3.5 text-right">Action</th></tr></thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">{sectionRows.map((row, index) => (
                      <tr key={`${row.section}-${index}`} className="bg-white transition hover:bg-slate-50/70 dark:bg-slate-900 dark:hover:bg-slate-800/35">
                        <td className="px-4 py-3"><input value={row.section} onChange={(e) => setSectionRows((prev) => prev.map((x, i) => i === index ? { ...x, section: e.target.value } : x))} className="h-10 w-36 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 dark:border-slate-700 dark:bg-slate-950" /></td>
                        <td className="px-4 py-3"><input value={row.shortCode} onChange={(e) => setSectionRows((prev) => prev.map((x, i) => i === index ? { ...x, shortCode: e.target.value } : x))} className="h-10 w-48 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 dark:border-slate-700 dark:bg-slate-950" placeholder="e.g. MMSS" /></td>
                        <td className="px-4 py-3 text-right"><button type="button" onClick={() => removeSectionRow(index)} disabled={sectionRows.length <= 1} className={dangerButton}>Remove</button></td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              </div>
              <div className="flex flex-wrap gap-2"><button disabled={busy} onClick={handleSaveSetup} className={primaryButton}>Save Setup</button>{setupReady && <button onClick={() => setSetupEditing(false)} className={secondaryButton}>Cancel</button>}</div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2.5">{state.config.sections.map((row) => <span key={row.section} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200"><span className="flex h-6 w-6 items-center justify-center rounded-lg bg-white text-xs font-black shadow-sm dark:bg-slate-900">{row.section}</span>{row.shortCode || "No shortcode"}</span>)}</div>
          )}
        </div>
      </section>

      {setupReady && isLab && (
        <div id="cf-mapping"><LabMappingPanel state={state} mappings={labMappings} setMappings={setLabMappings} onSave={saveMappings} busy={busy} /></div>
      )}

      {viewDocument && (
        <CourseFileViewModal file={viewDocument} loading={viewLoading} error={viewError} onClose={closeDocumentView} />
      )}

      {setupReady && (
        <section id="cf-checklist" className="cf-panel overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
          <div className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-4 dark:border-slate-800 dark:bg-slate-800/35 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-sm font-black text-slate-700 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">{isLab ? "03" : "02"}</span>
              <div><h4 className="text-base font-extrabold text-slate-950 dark:text-white">Course File Checklist</h4><p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">Open an item to add evidence, use portal-generated records, or review uploaded documents.</p></div>
            </div>
            <div className="inline-flex w-fit items-center rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">{completedCount} of {totalChecklist} complete</div>
          </div>
          <div className="cf-toolbar">
            <div className="cf-filters" role="group" aria-label="Filter checklist">{["All", "Pending", "Partial", "Completed"].map((name) => <button type="button" key={name} aria-pressed={filter === name} onClick={() => setFilter(name)}>{name}<span>{name === "All" ? totalChecklist : name === "Pending" ? pendingCount : name === "Partial" ? partialCount : completedCount}</span></button>)}</div>
            <label className="cf-search"><CfIcon name="search" /><input aria-label="Search checklist" placeholder="Find an item…" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
          </div>
          <div className="space-y-2.5 p-3 sm:p-4">
            {!visibleCount && <div className="cf-empty">No checklist items match. <button type="button" onClick={() => { setFilter("All"); setQuery(""); }}>Clear filters</button></div>}
            {(state.checklist || []).map((item, index) => (
              <div key={item.key} hidden={!matchesItem(item)}><ChecklistItem
                key={item.key}
                index={index + 1}
                item={item}
                state={state}
                completion={completion[item.key]}
                busy={busy}
                startUpload={startGenericUpload}
                sampleSuggestions={scopeSuggestionsForItem(item.key, state)}
                onCandidateChange={handleCandidateChange}
                onSampleFile={handleSampleFile}
                onUseSubmission={handleUseSubmission}
                onSampleIncluded={handleSampleIncluded}
                onDelete={handleDelete}
                onDownload={handleDownloadDoc}
                onView={handleViewDoc}
                onExternalObeFiles={handleExternalObeUpload}
                onCurrentObeDownload={handleDownloadCurrentObe}
                onClpDownload={handleDownloadClp}
                onAutoAttendanceDownload={handleDownloadAutoAttendance}
                onToggleAutoAttendance={toggleAutoAttendance}
                isLab={isLab}
              /></div>
            ))}
          </div>
        </section>
      )}

      {setupReady && (
        <section id="cf-records" className="cf-panel overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
          <div className="border-b border-slate-100 bg-slate-50/70 px-5 py-4 dark:border-slate-800 dark:bg-slate-800/35">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-sm font-black text-slate-700 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">{isLab ? "04" : "03"}</span>
              <div><h4 className="text-base font-extrabold text-slate-950 dark:text-white">Supplementary Answer Script Records</h4><p className="mt-0.5 max-w-4xl text-sm leading-6 text-slate-500 dark:text-slate-400">Mid and Final “Selected 3 Answer Scripts” records are prepared from the chosen excellent, mediocre and poor students. Include them in the final package when required.</p></div>
            </div>
          </div>
          <div className="grid gap-4 p-4 sm:p-5 lg:grid-cols-2">
            <SupplementaryCard busy={busy} courseId={courseId} title="Mid Term Selection Record" rows={getAnswerRecordRows("mid")} enabled={state.config?.supplementary?.includeMidSelectionSheet !== false} onToggle={(value) => toggleSupplementary("includeMidSelectionSheet", value)} signatureEnabled={state.config?.supplementary?.includeMidSignature === true} onSignatureToggle={(value) => toggleSupplementary("includeMidSignature", value)} onEdit={() => editAnswerRecord("mid")} onReset={() => resetAnswerRecord("mid")} hasOverride={(state.config?.answerScriptRecords?.mid || []).length > 0} state={state} period="mid" />
            <SupplementaryCard busy={busy} courseId={courseId} title="Final Selection Record" rows={getAnswerRecordRows("final")} enabled={state.config?.supplementary?.includeFinalSelectionSheet !== false} onToggle={(value) => toggleSupplementary("includeFinalSelectionSheet", value)} signatureEnabled={state.config?.supplementary?.includeFinalSignature === true} onSignatureToggle={(value) => toggleSupplementary("includeFinalSignature", value)} onEdit={() => editAnswerRecord("final")} onReset={() => resetAnswerRecord("final")} hasOverride={(state.config?.answerScriptRecords?.final || []).length > 0} state={state} period="final" />
          </div>
        </section>
      )}

        </div>
      </div>
      {answerRecordEditor && (
        <AnswerScriptRecordModal
          editor={answerRecordEditor}
          busy={busy}
          onChange={updateAnswerRecordEditor}
          onClose={() => !busy && setAnswerRecordEditor(null)}
          onSave={saveAnswerRecordEditor}
        />
      )}
    </div>
  );
}

function CfIcon({ name, className = "" }) {
  const paths = { folder: "M3 7V5a2 2 0 0 1 2-2h4l3 3h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z", download: "M12 3v12m-5-5 5 5 5-5M4 17v3h16v-3", checklist: "M9 5h12M9 12h12M9 19h12M3 5l1 1 2-2M3 12l1 1 2-2M3 19l1 1 2-2", archive: "M3 4h18v4H3zM5 8v12h14V8m-10 4h6", print: "M7 8V3h10v5M7 17H4V9h16v8h-3M7 14h10v7H7z", settings: "M4 7h16M4 17h16M8 4v6m8 4v6", file: "M5 3h9l5 5v13H5zM14 3v6h5M8 13h8m-8 4h6", refresh: "M20 11a8 8 0 1 0-2 6M20 4v7h-7", search: "M15 15l5 5M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0", check: "m5 12 4 4 10-10" };
  return <svg className={`cf-icon ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name] || paths.file} /></svg>;
}

function AnswerScriptRecordModal({ editor, busy, onChange, onClose, onSave }) {
  const isMid = editor.period === "mid";
  const fieldClass = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";
  const labelClass = "mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400";
  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="w-full max-w-6xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-50 px-6 py-5 dark:border-slate-700 dark:bg-slate-800/70">
          <div>
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-100 text-lg font-bold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">{isMid ? "M" : "F"}</span>
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">Edit {isMid ? "Mid" : "Final"} Answer Script Record</h3>
                <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">These values are inserted into the supplied Answer Script Selection template.</p>
              </div>
            </div>
          </div>
          <button type="button" onClick={onClose} disabled={busy} className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-xl text-slate-500 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800" aria-label="Close">×</button>
        </div>

        <div className="max-h-[70vh] overflow-y-auto p-6">
          <div className="hidden grid-cols-[120px_150px_1fr_1.35fr_120px_1fr] gap-3 px-3 pb-2 text-xs font-bold uppercase tracking-wide text-slate-500 lg:grid">
            <div>Type</div><div>Answer Script Sl. No.</div><div>Student ID</div><div>Student Name</div><div>Marks</div><div>Remarks</div>
          </div>
          <div className="space-y-3">
            {editor.rows.map((row) => (
              <div key={row.band} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-800/45 lg:grid lg:grid-cols-[120px_150px_1fr_1.35fr_120px_1fr] lg:items-end lg:gap-3 lg:p-3">
                <div className="mb-3 lg:mb-0 lg:self-center">
                  <span className={`inline-flex rounded-full border px-3 py-1.5 text-sm font-bold ${row.band === "best" ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300" : row.band === "poor" ? "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-300" : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300"}`}>{BAND_LABEL[row.band]}</span>
                </div>
                <div className="mb-3 lg:mb-0"><label className={`${labelClass} lg:hidden`}>Answer Script Sl. No.</label><input value={row.scriptSerialNo || ""} onChange={(e) => onChange(row.band, "scriptSerialNo", e.target.value)} className={fieldClass} placeholder="e.g. 01" /></div>
                <div className="mb-3 lg:mb-0"><label className={`${labelClass} lg:hidden`}>Student ID</label><input value={row.studentRoll || ""} onChange={(e) => onChange(row.band, "studentRoll", e.target.value)} className={fieldClass} /></div>
                <div className="mb-3 lg:mb-0"><label className={`${labelClass} lg:hidden`}>Student Name</label><input value={row.studentName || ""} onChange={(e) => onChange(row.band, "studentName", e.target.value)} className={fieldClass} /></div>
                <div className="mb-3 lg:mb-0"><label className={`${labelClass} lg:hidden`}>Marks</label><input value={row.scoreDisplay || ""} onChange={(e) => onChange(row.band, "scoreDisplay", e.target.value)} className={fieldClass} /></div>
                <div><label className={`${labelClass} lg:hidden`}>Remarks</label><input value={row.remarks || ""} onChange={(e) => onChange(row.band, "remarks", e.target.value)} className={fieldClass} placeholder="Optional" /></div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-slate-200 bg-slate-50 px-6 py-4 dark:border-slate-700 dark:bg-slate-800/70 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} disabled={busy} className={secondaryButton}>Cancel</button>
          <button type="button" onClick={onSave} disabled={busy} className={primaryButton}>{busy ? "Saving..." : "Save Record"}</button>
        </div>
      </div>
    </div>
  );
}

function LabMappingPanel({ state, mappings, setMappings, onSave, busy }) {
  const assessments = state?.assessments || [];
  const toggle = (field, id) => setMappings((prev) => ({ ...prev, [field]: prev[field].includes(id) ? prev[field].filter((x) => x !== id) : [...prev[field], id] }));
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <div className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-4 dark:border-slate-800 dark:bg-slate-800/35 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-sm font-black text-slate-700 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">02</span>
          <div>
            <h4 className="text-base font-extrabold text-slate-950 dark:text-white">Lab Course Mapping</h4>
            <p className="mt-0.5 max-w-3xl text-sm leading-6 text-slate-500 dark:text-slate-400">Review which normal assessments belong to Lab Report, Continuous Lab Performance and Project Report. Portal suggestions remain editable.</p>
          </div>
        </div>
        <button disabled={busy} onClick={onSave} className={primaryButton}>Save Mapping</button>
      </div>
      <div className="grid gap-4 p-4 sm:p-5 lg:grid-cols-3">
        <MappingGroup title="Lab Report" subtitle="Assessments used as report evidence" field="labReportAssessmentIds" ids={mappings.labReportAssessmentIds} assessments={assessments} onToggle={toggle} />
        <MappingGroup title="Continuous Lab Performance" subtitle="Assessments contributing to CLP" field="continuousLabAssessmentIds" ids={mappings.continuousLabAssessmentIds} assessments={assessments} onToggle={toggle} />
        <MappingGroup title="Project Report" subtitle="Assessments used as project report evidence" field="projectReportAssessmentIds" ids={mappings.projectReportAssessmentIds} assessments={assessments} onToggle={toggle} />
      </div>
    </section>
  );
}

function MappingGroup({ title, subtitle, field, ids, assessments, onToggle }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/55 dark:border-slate-700 dark:bg-slate-800/35">
      <div className="border-b border-slate-200/80 bg-white px-4 py-3.5 dark:border-slate-700 dark:bg-slate-900/70">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-extrabold text-slate-800 dark:text-slate-100">{title}</div>
            <div className="mt-0.5 text-xs text-slate-400">{subtitle}</div>
          </div>
          <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">{ids.length} selected</span>
        </div>
      </div>
      <div className="max-h-56 space-y-1.5 overflow-auto p-2.5">
        {assessments.length ? assessments.map((assessment) => {
          const checked = ids.includes(String(assessment.id));
          return (
            <label key={assessment.id} className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 text-sm transition ${checked ? "border-indigo-200 bg-indigo-50/80 text-slate-800 dark:border-indigo-800 dark:bg-indigo-950/25 dark:text-slate-100" : "border-transparent bg-white/60 text-slate-600 hover:border-slate-200 hover:bg-white dark:bg-slate-900/35 dark:text-slate-300 dark:hover:border-slate-700 dark:hover:bg-slate-900"}`}>
              <input type="checkbox" checked={checked} onChange={() => onToggle(field, String(assessment.id))} className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />
              <span className="min-w-0 flex-1"><span className="font-semibold">{assessment.name}</span><span className="ml-1.5 text-xs font-medium text-slate-400">{assessment.fullMarks} marks</span></span>
            </label>
          );
        }) : <div className="px-3 py-6 text-center text-sm text-slate-400">No assessments available</div>}
      </div>
    </div>
  );
}

function ChecklistItem({ index, item, state, completion, busy, startUpload, sampleSuggestions, onCandidateChange, onSampleFile, onUseSubmission, onSampleIncluded, onDelete, onDownload, onView, onExternalObeFiles, onCurrentObeDownload, onClpDownload, onAutoAttendanceDownload, onToggleAutoAttendance, isLab }) {
  const [expanded, setExpanded] = useState(false);
  let docs = (state.documents || []).filter((doc) => doc.itemKey === item.key || (item.key === "course_evaluation" && doc.itemKey === "obe_gradesheet"));
  if (["mid", "final", "lab_exam"].includes(item.key)) docs = [];
  if (item.key === "class_test") docs = docs.filter((doc) => !doc.band);
  const isComplete = completion?.status === "Completed";
  const isPartial = completion?.status === "Partial";
  return (
    <details onToggle={(event) => setExpanded(event.currentTarget.open)} className="cf-check-item group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all duration-200 open:border-indigo-200/80 open:shadow-[0_8px_24px_rgba(15,23,42,0.055)] dark:border-slate-700 dark:bg-slate-900 dark:open:border-indigo-500/30">
      <summary className="cf-summary flex cursor-pointer list-none items-center gap-3.5 px-4 py-4 outline-none transition-colors hover:bg-slate-50/80 focus-visible:bg-indigo-50/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-400/50 dark:hover:bg-slate-800/35 dark:focus-visible:bg-slate-800/50 sm:px-5 [&::-webkit-details-marker]:hidden">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border text-sm font-black shadow-sm ${isComplete ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300" : isPartial ? "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300" : "border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"}`}>{String(index).padStart(2, "0")}</span>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-extrabold text-slate-900 dark:text-slate-100 sm:text-[15px]">{item.title}</div>
          <div className="mt-1 truncate text-xs font-medium text-slate-400 sm:text-sm">{completion?.detail}</div>
        </div>
        <span className={`hidden rounded-full border px-3 py-1.5 text-xs font-extrabold sm:inline-flex ${statusClass(completion?.status)}`}>{completion?.status}</span>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200/90 bg-white text-slate-500 shadow-sm transition-all duration-200 group-hover:border-indigo-200 group-hover:bg-indigo-50 group-hover:text-indigo-600 group-open:border-indigo-200 group-open:bg-indigo-50 group-open:text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:group-hover:border-indigo-700 dark:group-hover:bg-slate-800 dark:group-open:border-indigo-700 dark:group-open:bg-slate-800" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="h-[18px] w-[18px] transition-transform duration-200 group-open:rotate-180"><path d="m6.5 9 5.5 5.5L17.5 9" /></svg></span>
      </summary>
      {expanded && <div className="cf-check-content border-t border-slate-100 bg-slate-50/35 p-4 dark:border-slate-800 dark:bg-slate-950/20 sm:p-5">
        <div className="mb-4 flex sm:hidden"><span className={`rounded-full border px-3 py-1.5 text-xs font-extrabold ${statusClass(completion?.status)}`}>{completion?.status}</span></div>
        {item.mode === "single" && item.key !== "questions" && (
          <button disabled={busy} onClick={() => startUpload(item.key, { multiple: true })} className={primaryButton}>Upload File</button>
        )}
        {item.key === "attendance" && !isLab && (
          <AttendanceActions
            state={state}
            busy={busy}
            startUpload={startUpload}
            onAutoDownload={onAutoAttendanceDownload}
            onToggleAuto={onToggleAutoAttendance}
          />
        )}
        {item.mode === "all_sections" && !["course_evaluation", "continuous_lab"].includes(item.key) && (item.key !== "attendance" || isLab) && (
          <div className="flex flex-wrap gap-2"><button disabled={busy} onClick={() => startUpload(item.key, { sectioned: true, multiple: false })} className={primaryButton}>Upload Single</button><button disabled={busy} onClick={() => startUpload(item.key, { sectioned: true, multiple: true })} className={secondaryButton}>Bulk Upload & Auto Match</button></div>
        )}
        {item.key === "questions" && !isLab && (
          <ExamQuestionsActions state={state} busy={busy} startUpload={startUpload} onView={onView} />
        )}
        {item.key === "course_evaluation" && (
          <CourseEvaluationActions state={state} busy={busy} onCurrentDownload={onCurrentObeDownload} onExternalFiles={onExternalObeFiles} />
        )}
        {item.key === "continuous_lab" && isLab && (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <div className="text-sm font-extrabold text-slate-800 dark:text-slate-100">Continuous Lab Performance</div>
                <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-500 dark:text-slate-400">Generate the current section from mapped lab assessments, or import additional sections when required. The editable Excel remains available before final PDF generation.</p>
              </div>
              <div className="flex flex-wrap gap-2"><button disabled={busy} onClick={() => onClpDownload("xlsx")} className={primaryButton}>Generate Editable Excel</button><button disabled={busy} onClick={() => onClpDownload("pdf")} className={secondaryButton}>Preview / Download PDF</button><button disabled={busy} onClick={() => startUpload(item.key, { sectioned: true, multiple: true })} className={secondaryButton}>Import Other Sections</button></div>
            </div>
          </div>
        )}
        {item.key === "assignment" && !isLab && (
          <AssignmentRubricsActions state={state} busy={busy} startUpload={startUpload} onView={onView} />
        )}
        {item.key === "class_test" && sampleSuggestions?.length > 0 && (
          <div className="mb-4 overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
            <div className="border-b border-slate-100 px-4 py-3.5 dark:border-slate-800">
              <div className="text-sm font-extrabold text-slate-800 dark:text-slate-100">Class Test Question Papers</div>
              <p className="mt-1 text-sm leading-6 text-slate-500">Upload one question paper for each detected Class Test. Physical answer scripts are confirmed separately below.</p>
            </div>
            <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
              {sampleSuggestions.map((suggestion, suggestionIndex) => (
                <button
                  type="button"
                  key={suggestion.scopeKey}
                  disabled={busy}
                  onClick={() => startUpload(item.key, {
                    multiple: false,
                    section: String(state.course?.section || ""),
                    assessmentId: suggestion.assessmentId || "",
                    scopeKey: suggestion.scopeKey,
                    label: `Question - ${suggestion.title}`,
                  })}
                  className="group flex min-h-[92px] items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50/65 px-4 py-3 text-left transition-all hover:-translate-y-0.5 hover:border-indigo-300 hover:bg-white hover:shadow-md disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800/45 dark:hover:border-indigo-700 dark:hover:bg-slate-900"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700 transition group-hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
                    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M7 3h7l3 3v15H7z"/><path d="M14 3v4h4M9.5 11h5M9.5 14h5M9.5 17h3"/></svg>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Question Paper {String(suggestionIndex + 1).padStart(2, "0")}</span>
                    <span className="mt-1 block truncate text-sm font-extrabold text-slate-800 dark:text-slate-100">{suggestion.title}</span>
                    <span className="mt-1.5 block text-xs font-bold text-indigo-600 dark:text-indigo-300">Select file</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
        {["samples", "samples_by_assessment"].includes(item.mode) && (
          <SampleSuggestions state={state} itemKey={item.key} suggestions={sampleSuggestions} busy={busy} onCandidateChange={onCandidateChange} onSampleFile={onSampleFile} onUseSubmission={onUseSubmission} onSampleIncluded={onSampleIncluded} />
        )}

        <DocumentList docs={docs} busy={busy} onDownload={onDownload} onView={onView} onDelete={onDelete} />
      </div>}
    </details>
  );
}

function AttendanceActions({ state, busy, startUpload, onAutoDownload, onToggleAuto }) {
  const ownerSection = String(state?.course?.section || "");
  const ownerManual = (state?.documents || []).find(
    (doc) => doc.itemKey === "attendance" && String(doc.section || "") === ownerSection
  );
  const autoReady = state?.autoSources?.attendanceReady === true;
  const autoEnabled = state?.config?.autoAttendanceEnabled !== false;
  const otherSections = (state?.config?.sections || [])
    .map((row) => String(row.section || ""))
    .filter((section) => section && section !== ownerSection);
  const linkedSources = automaticSectionRows(state).filter((source) => !source.isOwner && otherSections.includes(String(source.section)));

  return (
    <div className="grid gap-4 xl:grid-cols-[1.25fr_0.75fr]">
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
        <div className="border-b border-slate-100 px-4 py-3.5 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-extrabold text-slate-800 dark:text-slate-100">Current section {ownerSection}</span>
            <span className={`rounded-full border px-2.5 py-1 text-xs font-extrabold ${autoReady ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300" : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300"}`}>
              {autoReady ? "Portal attendance ready" : "Portal attendance unavailable"}
            </span>
          </div>
          <p className="mt-1.5 text-sm leading-6 text-slate-500 dark:text-slate-400">Use the attendance already recorded in the portal, or replace it with a manually uploaded file for this section.</p>
        </div>
        <div className="p-4">
          <label className={`mb-3 flex w-fit items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold ${autoReady ? "cursor-pointer border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200" : "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 dark:border-slate-700 dark:bg-slate-900/60"}`}>
            <input type="checkbox" checked={autoEnabled} disabled={busy || !autoReady} onChange={(e) => onToggleAuto(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />
            Use portal-generated PDF
          </label>
          {ownerManual && <div className="mb-3 rounded-xl border border-indigo-100 bg-indigo-50/70 px-3 py-2 text-xs font-semibold text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/25 dark:text-indigo-300">A manual replacement is saved and will take priority in the final package.</div>}
          <div className="flex flex-wrap gap-2">
            <button disabled={busy || !autoReady} onClick={() => onAutoDownload()} className={primaryButton}>Download Attendance PDF</button>
            <button disabled={busy} onClick={() => startUpload("attendance", { multiple: false, section: ownerSection, label: "Manual attendance replacement", replaceSection: true })} className={secondaryButton}>{ownerManual ? "Replace Manual File" : "Upload Manual File"}</button>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
        <div className="border-b border-slate-100 px-4 py-3.5 dark:border-slate-800">
          <div className="text-sm font-extrabold text-slate-800 dark:text-slate-100">Other sections</div>
          <p className="mt-1.5 text-sm leading-6 text-slate-500 dark:text-slate-400">Linked sections taught by you are fetched automatically. Upload a file only for a section without portal attendance.</p>
        </div>
        <div className="p-4">
          {!!linkedSources.length && (
            <div className="mb-3 space-y-2">
              {linkedSources.map((source) => (
                <div key={source.courseId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2.5 dark:border-slate-700 dark:bg-slate-800/35">
                  <span className="text-sm font-bold text-slate-700 dark:text-slate-200">Section {source.section} <span className={`ml-1 text-xs ${source.attendanceReady ? "text-emerald-600 dark:text-emerald-300" : "text-slate-400"}`}>{source.attendanceReady ? "· Portal ready" : "· No saved attendance"}</span></span>
                  {source.attendanceReady && <button type="button" disabled={busy} onClick={() => onAutoDownload(source.courseId)} className={`${secondaryButton} min-h-[34px] px-3 py-1.5 text-xs`}>Download PDF</button>}
                </div>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button disabled={busy || !otherSections.length} onClick={() => startUpload("attendance", { sectioned: true, multiple: false, otherSectionsOnly: true })} className={secondaryButton}>Upload Single</button>
            <button disabled={busy || !otherSections.length} onClick={() => startUpload("attendance", { sectioned: true, multiple: true, otherSectionsOnly: true })} className={secondaryButton}>Bulk Auto Match</button>
          </div>
          {!otherSections.length && <p className="mt-3 text-xs font-medium text-slate-400">No additional section is configured.</p>}
        </div>
      </div>
    </div>
  );
}

function AssignmentRubricsActions({ state, busy, startUpload, onView }) {
  const ownerSection = String(state?.course?.section || "");
  const rubricDoc = (state?.documents || []).find((doc) =>
    doc.itemKey === "assignment" && (doc.scopeKey === "assignment:rubrics" || /rubric/i.test(String(doc.label || doc.originalFileName || "")))
  );
  return (
    <div className="mb-4 overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
      <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <div className="text-sm font-extrabold text-slate-800 dark:text-slate-100">Assignment Rubrics</div>
            <span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${rubricDoc ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300" : "border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"}`}>{rubricDoc ? "Attached" : "Required"}</span>
          </div>
          <p className="mt-1 text-sm leading-6 text-slate-500 dark:text-slate-400">Upload the assignment rubric separately. Handwritten or physical assignment samples are confirmed below.</p>
          {rubricDoc && <p className="mt-1 truncate text-xs font-semibold text-emerald-600 dark:text-emerald-300">{rubricDoc.originalFileName}</p>}
        </div>
        <div className="flex gap-2">{rubricDoc && <button type="button" disabled={busy} onClick={() => onView(rubricDoc)} className={secondaryButton}>View</button>}
        <button type="button" disabled={busy} onClick={() => startUpload("assignment", { multiple: false, section: ownerSection, scopeKey: "assignment:rubrics", label: "Assignment Rubrics", replaceScopeKey: true, accept: ".doc,.docx,.pdf,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" })} className={rubricDoc ? secondaryButton : primaryButton}>{rubricDoc ? "Replace Rubrics" : "Upload Rubrics"}</button></div>
      </div>
    </div>
  );
}

function ExamQuestionsActions({ state, busy, startUpload, onView }) {
  const ownerSection = String(state?.course?.section || "");
  const docs = (state?.documents || []).filter((doc) => doc.itemKey === "questions");
  const cards = [
    { key: "mid", title: "Mid Semester Examination", accent: "M" },
    { key: "final", title: "Final Examination", accent: "F" },
  ];

  const findDoc = (key, kind) => docs.find((doc) => {
    const scope = String(doc.scopeKey || "");
    if (scope === `questions:${key}:${kind}`) return true;
    if (scope === `questions:${key}`) return true;
    const label = String(doc.label || doc.originalFileName || "");
    if (kind === "paper") return new RegExp(`${key}.*question|question.*${key}`, "i").test(label);
    return new RegExp(`${key}.*(schema|rubric)|(schema|rubric).*${key}`, "i").test(label);
  });

  const upload = (key, kind, label) => startUpload("questions", {
    multiple: false,
    section: ownerSection,
    scopeKey: `questions:${key}:${kind}`,
    label,
    replaceScopeKey: true,
    accept: ".doc,.docx,.pdf,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {cards.map((card) => {
        const questionDoc = findDoc(card.key, "paper");
        const rubricDoc = findDoc(card.key, "rubrics");
        const readyCount = [questionDoc, rubricDoc].filter(Boolean).length;
        return (
          <div key={card.key} className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3.5 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 text-sm font-black text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">{card.accent}</span>
                <div><div className="text-sm font-extrabold text-slate-800 dark:text-slate-100">{card.title}</div><div className="mt-0.5 text-xs text-slate-400">Question + Answer Schema with Rubrics</div></div>
              </div>
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">{readyCount}/2 ready</span>
            </div>
            <div className="grid gap-3 p-4 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 dark:border-slate-700 dark:bg-slate-800/35">
                <div className="text-[11px] font-extrabold uppercase tracking-[0.1em] text-slate-500">Question Paper</div>
                <div className={`mt-1.5 truncate text-xs font-semibold ${questionDoc ? "text-emerald-600 dark:text-emerald-300" : "text-slate-400"}`}>{questionDoc?.originalFileName || "Not uploaded"}</div>
                {questionDoc && <button type="button" disabled={busy} onClick={() => onView(questionDoc)} className={`${secondaryButton} mt-2 w-full`}>View Question</button>}
                <button type="button" disabled={busy} onClick={() => upload(card.key, "paper", `${card.title} - Question Paper`)} className={`${questionDoc ? secondaryButton : primaryButton} mt-3 w-full`}>{questionDoc ? "Replace Question" : "Upload Question"}</button>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 dark:border-slate-700 dark:bg-slate-800/35">
                <div className="text-[11px] font-extrabold uppercase tracking-[0.1em] text-slate-500">Answer Schema with Rubrics</div>
                <div className={`mt-1.5 truncate text-xs font-semibold ${rubricDoc ? "text-emerald-600 dark:text-emerald-300" : "text-slate-400"}`}>{rubricDoc?.originalFileName || "Not uploaded"}</div>
                {rubricDoc && <button type="button" disabled={busy} onClick={() => onView(rubricDoc)} className={`${secondaryButton} mt-2 w-full`}>View Rubrics</button>}
                <button type="button" disabled={busy} onClick={() => upload(card.key, "rubrics", `${card.title} - Answer Schema with Rubrics`)} className={`${rubricDoc ? secondaryButton : primaryButton} mt-3 w-full`}>{rubricDoc ? "Replace Rubrics" : "Upload Rubrics"}</button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function CourseEvaluationActions({ state, busy, onCurrentDownload, onExternalFiles }) {
  const inputRef = useRef(null);
  const linkedSources = automaticSectionRows(state).filter((source) => !source.isOwner);
  return (
    <div className="grid gap-4 xl:grid-cols-[1.05fr_0.95fr]">
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
        <div className="border-b border-slate-100 px-4 py-3.5 dark:border-slate-800">
          <div className="flex items-center justify-between gap-3">
            <div className="text-sm font-extrabold text-slate-800 dark:text-slate-100">Current section {state.course?.section}</div>
            <span className={`rounded-full border px-2.5 py-1 text-xs font-extrabold ${state.autoSources?.obeReady ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300" : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300"}`}>{state.autoSources?.obeReady ? "OBE ready" : "OBE incomplete"}</span>
          </div>
          <p className="mt-1.5 text-sm leading-6 text-slate-500 dark:text-slate-400">Generate the finalized Course Report, Grade Sheet and OBE workbook directly from this section's OBE / CO-PO data.</p>
        </div>
        <div className="p-4">
          {state.autoSources?.obeReady ? (
            <div className="flex flex-wrap gap-2">
              <button disabled={busy} onClick={() => onCurrentDownload("report")} className={primaryButton}>Course Report PDF</button>
              <button disabled={busy} onClick={() => onCurrentDownload("grade")} className={secondaryButton}>Grade Sheet PDF</button>
              <button disabled={busy} onClick={() => onCurrentDownload("excel")} className={secondaryButton}>OBE Excel</button>
            </div>
          ) : <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm font-medium text-amber-700 dark:border-amber-900 dark:bg-amber-950/20 dark:text-amber-300">Complete the OBE setup and marks first. This section will remain incomplete until OBE data is available.</div>}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
        <div className="border-b border-slate-100 px-4 py-3.5 dark:border-slate-800">
          <div className="text-sm font-extrabold text-slate-800 dark:text-slate-100">Other sections</div>
          <p className="mt-1.5 text-sm leading-6 text-slate-500 dark:text-slate-400">CO-PO data from your linked sections is included automatically. Upload external files only when necessary.</p>
        </div>
        <div className="p-4">
          {linkedSources.length > 0 && <div className="mb-3 space-y-2">{linkedSources.map((source) => (
            <div key={source.courseId} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-700 dark:bg-slate-800/35">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-bold text-slate-700 dark:text-slate-200">Section {source.section}</span><span className={`text-xs font-semibold ${source.obeReady ? "text-emerald-600 dark:text-emerald-300" : "text-slate-400"}`}>{source.obeReady ? "OBE ready · auto-included" : "OBE incomplete"}</span></div>
              {source.obeReady && <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={() => onCurrentDownload("report", source.courseId)} className={`${secondaryButton} min-h-[34px] px-3 py-1.5 text-xs`}>Course Report</button>
                <button type="button" disabled={busy} onClick={() => onCurrentDownload("grade", source.courseId)} className={`${secondaryButton} min-h-[34px] px-3 py-1.5 text-xs`}>Grade Sheet</button>
                <button type="button" disabled={busy} onClick={() => onCurrentDownload("excel", source.courseId)} className={`${secondaryButton} min-h-[34px] px-3 py-1.5 text-xs`}>OBE Excel</button>
              </div>}
            </div>
          ))}</div>}
          <input ref={inputRef} type="file" multiple accept=".xlsx,.xlsm,.xls,.pdf,application/pdf" className="hidden" onChange={(e) => { const files = Array.from(e.target.files || []); e.target.value = ""; onExternalFiles(files); }} />
          <button disabled={busy} onClick={() => inputRef.current?.click()} className={secondaryButton}>Upload CO-PO Excel / PDF</button>
        </div>
      </div>
    </div>
  );
}

function SampleSuggestions({ state, itemKey, suggestions, busy, onCandidateChange, onSampleFile, onUseSubmission, onSampleIncluded }) {
  const [manual, setManual] = useState(null);
  const [manualQuery, setManualQuery] = useState("");
  if (!suggestions?.length) return <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-sm font-medium text-amber-700 dark:border-amber-900 dark:bg-amber-950/20 dark:text-amber-300">No matching assessment was found in this section's Marks or OBE records. Check the assessment setup first.</div>;
  const answerScriptOnly = ["class_test", "mid", "final", "lab_exam"].includes(itemKey);
  const assignmentSamples = itemKey === "assignment";
  return (
    <div className="space-y-4">
      {suggestions.map((suggestion) => (
        <div key={suggestion.scopeKey} className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
          <div className="flex flex-col gap-2 border-b border-slate-100 px-4 py-3.5 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-sm font-extrabold text-slate-800 dark:text-slate-100">{suggestion.title}</div>
            <span className="cf-source"><CfIcon name="checklist" /> {suggestion.source ? `${suggestion.source} marks · ` : ""}{suggestion.candidateCount} eligible students</span>
          </div>
          <div className="cf-sample-grid grid gap-3 p-4">
            {ALL_BANDS.map((band) => {
              const candidates = suggestion.bands?.[band] || [];
              const selected = getSelectedCandidate(state, suggestion, band);
              const selection = (state?.config?.selections || []).find((row) => row.scopeKey === suggestion.scopeKey && row.band === band);
              const included = selection?.included === true && String(selection.studentId) === String(selected?.studentId);
              const bandStyle = band === "best"
                ? "border-emerald-200 bg-emerald-50/35 dark:border-emerald-900/70 dark:bg-emerald-950/10"
                : band === "poor"
                  ? "border-rose-200 bg-rose-50/30 dark:border-rose-900/70 dark:bg-rose-950/10"
                  : "border-amber-200 bg-amber-50/35 dark:border-amber-900/70 dark:bg-amber-950/10";
              return (
                <div key={band} className={`cf-sample rounded-2xl border p-4 ${bandStyle}`}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-extrabold text-slate-800 dark:text-slate-100">{BAND_LABEL[band]}</div>
                    <span className={`cf-sample-state ${included ? "is-confirmed" : ""}`}>{included ? "Included" : "Sample"}</span>
                  </div>
                  {(candidates.length || suggestion.allCandidates?.length) ? (
                    <>
                      <select disabled={busy} value={selected?.studentId || ""} onChange={(e) => {
                        if (e.target.value === "__manual__") { setManual({ suggestion, band }); setManualQuery(""); }
                        else onCandidateChange(suggestion, band, e.target.value);
                      }} className="mt-3 w-full cursor-pointer rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 shadow-sm outline-none transition hover:border-indigo-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-indigo-600">
                        {selected && !candidates.some((candidate) => String(candidate.studentId) === String(selected.studentId)) && <option value={selected.studentId}>{selected.roll} · {selected.name} · {selected.scoreDisplay || selected.score} (manual)</option>}
                        {candidates.map((candidate) => <option key={candidate.studentId} value={candidate.studentId}>{candidate.roll} · {candidate.name} · {candidate.scoreDisplay || candidate.score}</option>)}
                        <option value="__manual__">Choose manually… (search all students)</option>
                      </select>
                      {answerScriptOnly ? (
                        <label className="mt-3 flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                          <input type="checkbox" checked={included} disabled={busy || !selected} onChange={(e) => onSampleIncluded(suggestion, band, selected, e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />
                          <span>Answer script received / included</span>
                        </label>
                      ) : assignmentSamples ? (
                        <div className="mt-3 space-y-2.5">
                          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                            <input type="checkbox" checked={included} disabled={busy || !selected} onChange={(e) => onSampleIncluded(suggestion, band, selected, e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />
                            <span>Physical assignment included</span>
                          </label>
                          <div className="flex flex-wrap gap-2">
                            <label className={`${secondaryButton} cursor-pointer`}>Upload File (Optional)<input disabled={busy} type="file" className="hidden" onChange={(e) => onSampleFile(e, itemKey, suggestion, band, selected)} /></label>
                            {selected?.submissionId && <button disabled={busy} onClick={() => onUseSubmission(itemKey, suggestion, band, selected)} className={secondaryButton}>Use Submitted File</button>}
                          </div>
                        </div>
                      ) : (
                        <div className="mt-3 flex flex-wrap gap-2">
                          <label className={`${primaryButton} cursor-pointer`}>Upload File<input disabled={busy} type="file" className="hidden" onChange={(e) => onSampleFile(e, itemKey, suggestion, band, selected)} /></label>
                          {selected?.submissionId && <button disabled={busy} onClick={() => onUseSubmission(itemKey, suggestion, band, selected)} className={secondaryButton}>Use Submitted File</button>}
                        </div>
                      )}
                      {!answerScriptOnly && <div className="mt-3 text-xs leading-5 text-slate-500 dark:text-slate-400">{assignmentSamples ? "Upload is optional for physical assignments." : "Tie-breaks use overall performance."}</div>}
                    </>
                  ) : <div className="mt-3 rounded-xl border border-dashed border-slate-200 bg-white/50 px-3 py-5 text-center text-sm text-slate-400 dark:border-slate-700 dark:bg-slate-900/35">No eligible mark data</div>}
                </div>
              );
            })}
          </div>
        </div>
      ))}
      {manual && (
        <div role="dialog" aria-modal="true" aria-label="Choose student manually" className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) setManual(null); }}>
          <div className="flex max-h-[80vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 p-4 dark:border-slate-700"><div className="text-sm font-bold text-slate-900 dark:text-white">Choose manually · {BAND_LABEL[manual.band]}</div><button type="button" onClick={() => setManual(null)} className={secondaryButton}>Close</button></div>
            <div className="p-4"><input autoFocus type="search" value={manualQuery} onChange={(e) => setManualQuery(e.target.value)} placeholder="Search by roll, name or marks…" className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
            <p className="mt-2 text-xs text-slate-500">Students already selected for another sample category cannot be selected again.</p></div>
            <div className="min-h-0 flex-1 overflow-auto px-4 pb-4">
              {(manual.suggestion.allCandidates || []).filter((candidate) => {
                const otherBands = ALL_BANDS.filter((band) => band !== manual.band);
                const reservedIds = otherBands.map((band) => getSelectedCandidate(state, manual.suggestion, band)?.studentId).filter(Boolean);
                return !reservedIds.some((id) => String(id) === String(candidate.studentId)) &&
                  `${candidate.roll} ${candidate.name} ${candidate.scoreDisplay || candidate.score}`.toLowerCase().includes(manualQuery.trim().toLowerCase());
              }).map((candidate) => (
                <button type="button" key={candidate.studentId} disabled={busy} onClick={async () => { await onCandidateChange(manual.suggestion, manual.band, candidate.studentId); setManual(null); }} className="mb-2 flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-3 text-left text-sm hover:border-indigo-300 hover:bg-indigo-50 dark:border-slate-700 dark:hover:bg-slate-800">
                  <span className="min-w-0"><strong className="block text-slate-900 dark:text-white">{candidate.roll}</strong><span className="block truncate text-xs text-slate-500 dark:text-slate-400">{candidate.name}</span></span>
                  <span className="shrink-0 rounded-lg bg-slate-100 px-2 py-1 font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{candidate.scoreDisplay || candidate.score}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function DocumentList({ docs, busy, onDownload, onView, onDelete }) {
  if (!docs?.length) return null;
  return <div className="cf-documents">
    <div className="cf-documents-header"><strong>Attached documents</strong><span>{docs.length} {docs.length === 1 ? "file" : "files"}</span></div>
    {docs.map((doc) => <div className="cf-document" key={doc.id || doc._id}>
      <div className="cf-file-icon"><CfIcon name="file" /></div>
      <div className="cf-doc-info"><strong title={doc.originalFileName}>{doc.originalFileName}</strong><span>{[doc.label, doc.section ? `Section ${doc.section}` : "", doc.band ? BAND_LABEL[doc.band] : "", doc.studentRoll, doc.linkedFromSibling ? "Linked section" : "", doc.fileSize ? `${Math.max(1, Math.round(doc.fileSize / 1024))} KB` : ""].filter(Boolean).join(" · ")}</span></div>
      <div className="cf-doc-actions"><button disabled={busy} onClick={() => onView(doc)} className={secondaryButton}>View</button><button disabled={busy} onClick={() => onDownload(doc)} className={secondaryButton}><CfIcon name="download" /> Download</button>{!doc.linkedFromSibling && <button disabled={busy} onClick={() => onDelete(doc)} className={dangerButton}>Remove</button>}</div>
    </div>)}
  </div>;
}

function SupplementaryCard({ busy, courseId, title, rows, enabled, onToggle, signatureEnabled, onSignatureToggle, onEdit, onReset, hasOverride, state, period }) {
  const [downloading, setDownloading] = useState(false);
  const handleDownload = async () => {
    setDownloading(true);
    try {
      const docx = await buildAnswerScriptRecordDocxFromTemplate(state, period, rows, { includeSignature: signatureEnabled === true });
      const docxName = period === "mid" ? "Answer_Script_Selection_Mid.docx" : "Answer_Script_Selection_Final.docx";
      const pdf = await convertCourseFileOfficeToPdf(courseId, new File([docx], docxName, { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }));
      saveAs(pdf, period === "mid" ? "Answer_Script_Selection_Mid.pdf" : "Answer_Script_Selection_Final.pdf");
    } catch (error) {
      Swal.fire("Could not generate record", error?.response?.data?.message || error.message, "error");
    } finally { setDownloading(false); }
  };
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/55 dark:border-slate-700 dark:bg-slate-800/30">
      <div className="flex flex-col gap-3 border-b border-slate-200/80 bg-white px-4 py-3.5 dark:border-slate-700 dark:bg-slate-900/70 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="text-sm font-extrabold text-slate-800 dark:text-slate-100">{title}</div>
          <div className="mt-1 text-xs font-medium text-slate-400">{rows.length ? `${rows.length} selected script records` : "Waiting for matching assessment marks"}</div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300"><input type="checkbox" checked={enabled} disabled={busy} onChange={(e) => onToggle(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" /> Include in package</label>
          <label className={`flex items-center gap-2 text-xs font-semibold ${state?.teacher?.signatureImage ? "cursor-pointer text-slate-600 dark:text-slate-300" : "cursor-not-allowed text-slate-400"}`} title={state?.teacher?.signatureImage ? "Use the signature uploaded in your faculty profile" : "No faculty signature is uploaded in your profile"}><input type="checkbox" checked={signatureEnabled} disabled={busy || !state?.teacher?.signatureImage} onChange={(e) => onSignatureToggle(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" /> Include signature</label>
        </div>
      </div>
      <div className="p-4">
        <div className="space-y-2">
          {rows.length ? rows.map((row) => (
            <div key={row.band} className="flex flex-col gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-sm text-slate-600 dark:text-slate-300"><span className="font-extrabold text-slate-700 dark:text-slate-200">{BAND_LABEL[row.band]}</span><span className="text-slate-400"> · </span>{row.scriptSerialNo ? `Sl. ${row.scriptSerialNo} · ` : ""}{row.roll} · {row.name}</div>
              <span className="w-fit rounded-lg bg-slate-100 px-2 py-1 text-xs font-extrabold text-slate-600 dark:bg-slate-800 dark:text-slate-300">{row.scoreDisplay || row.score}</span>
            </div>
          )) : <div className="rounded-xl border border-dashed border-slate-200 bg-white/50 px-3 py-6 text-center text-sm text-slate-400 dark:border-slate-700 dark:bg-slate-900/30">No matching {period} assessment / marks found.</div>}
        </div>
        {rows.length > 0 && <div className="mt-4 flex flex-wrap gap-2"><button disabled={busy || downloading} onClick={handleDownload} className={primaryButton}>{downloading ? "Generating..." : "Download Record"}</button><button disabled={busy} onClick={onEdit} className={secondaryButton}>Edit Fields</button>{hasOverride && <button disabled={busy} onClick={onReset} className={secondaryButton}>Reset to Auto</button>}</div>}
      </div>
    </div>
  );
}


function CourseFileViewModal({ file, loading, error, onClose }) {
  const ext = String(file.name || "").split(".").pop().toLowerCase();
  const [plainText, setPlainText] = useState("");
  useEffect(() => {
    let active = true;
    if (file.url && ["txt", "md", "csv", "json", "js", "jsx", "ts", "tsx", "py", "java", "c", "cpp", "css", "html", "sql", "php", "xml", "log"].includes(ext)) {
      file.blob.text().then((text) => { if (active) setPlainText(text.slice(0, 2 * 1024 * 1024)); }).catch(() => {});
    }
    return () => { active = false; };
  }, [file.url, file.blob, ext]);
  const mimeImage = ["jpg", "jpeg", "png", "gif", "webp", "svg"].includes(ext);
  const mimeText = ["txt", "md", "csv", "json", "js", "jsx", "ts", "tsx", "py", "java", "c", "cpp", "css", "html", "sql", "php", "xml", "log"].includes(ext);
  return <div role="dialog" aria-modal="true" className="fixed inset-0 z-[150] flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:p-5" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="flex h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
      <header className="flex items-center justify-between gap-4 border-b border-slate-700 bg-slate-950 px-4 py-3"><span className="min-w-0 truncate text-sm font-bold text-white">{file.originalName || file.name}</span><button onClick={onClose} className="rounded-lg border border-slate-600 px-3 py-2 text-xs font-bold text-slate-100">Close</button></header>
      <div className="min-h-0 flex-1 overflow-auto">{loading ? <div className="p-8 text-center text-slate-300">Loading document…</div> : error ? <div className="p-8 text-center text-rose-300">{error}</div> : ext === "zip" ? <ZipArchiveViewer url={file.url} archiveName={file.name} /> : ext === "pdf" ? <iframe title={file.name} src={file.url} className="h-full w-full border-0 bg-white" /> : mimeImage ? <div className="flex h-full items-center justify-center p-6"><img src={file.url} alt={file.name} className="max-h-full max-w-full object-contain" /></div> : mimeText ? <pre className="whitespace-pre-wrap break-words p-5 font-mono text-xs leading-6 text-slate-100">{plainText}</pre> : <div className="p-8 text-center text-sm text-slate-300">This file format has no safe inline preview. Download to open in a compatible application.</div>}</div>
      {file.url && <div className="flex justify-end border-t border-slate-700 px-4 py-3"><a href={file.downloadUrl || file.url} download={file.originalName || file.name} className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-bold text-white">Download original</a></div>}
    </div>
  </div>;
}
