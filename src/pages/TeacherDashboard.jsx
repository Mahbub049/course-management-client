import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from "@headlessui/react";
import { fetchTeacherCourses, fetchMarkEntryProgress } from "../services/courseService";
import { fetchTeacherComplaints } from "../services/complaintService";
import { getMyRoutine, getTeacherCounsellingBookings } from "../services/routineService";
import { getAuthItem } from "../utils/authStorage";
import { academicCalendarService } from "../services/academicCalendarService";
import { getDashboardExamDuties } from "../services/examDutyService";
import { getAcademicDashboardPhase, getDashboardDuties } from "../utils/dashboardExamMode.js";
import { addDays, formatClock, formatFriendlyDate, isoFromDate } from "../utils/calendarUtils";
import { buildUpcomingSchedule, getScheduleTimingLabel } from "../utils/upcomingSchedule";
import { createRoutineShell } from "../utils/routineConfig";
import { dhakaDashboardTime, getTodayClassSlots } from "../utils/teacherDashboardData.js";
import "./TeacherDashboard.css";

const BASE_SOURCES = ["courses", "issues", "counselling", "faculty", "routine"];
const SOURCES = [...BASE_SOURCES, "academic", "duties"];
const initialData = () => Object.fromEntries(SOURCES.map(key => [key, { status: "loading", value: null }]));
const available = source => source.status === "ready";
const numberLabel = (source, count) => source.status === "loading" ? "…" : available(source) ? String(count) : "—";

export default function TeacherDashboard() {
  const navigate = useNavigate();
  const role = getAuthItem("marksPortalRole");
  const token = getAuthItem("marksPortalToken");
  const teacherName = getAuthItem("marksPortalName") || "Teacher";
  const [now, setNow] = useState(() => new Date());
  const [data, setData] = useState(initialData);
  const [refresh, setRefresh] = useState(0);
  const [markProgress, setMarkProgress] = useState({status:"idle", value:null});
  const [selectedScheduleItem, setSelectedScheduleItem] = useState(null);
  const [scheduleFilter, setScheduleFilter] = useState("all");
  const [schedulePage, setSchedulePage] = useState(0);
  const [classPage, setClassPage] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(() => typeof window === "undefined" ? 900 : window.innerHeight);
  const time = dhakaDashboardTime(now);
  const startDate = time.date;
  const endDate = isoFromDate(addDays(time.calendarDate, 3));

  useEffect(() => {
    if (role !== "teacher") navigate("/login", { replace: true });
  }, [role, navigate]);
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15000);
    const onVisible = () => { if (!document.hidden) setNow(new Date()); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, []);
  useEffect(() => {
    if (role !== "teacher") return;
    let active = true;
    setData(previous => ({
      ...previous,
      ...Object.fromEntries(BASE_SOURCES.map(key => [key, { status: "loading", value: null }])),
    }));
    // Independent requests: no single slow or failed endpoint blocks other sections.
    const run = async (key, request) => {
      try {
        const value = await request();
        if (active) setData(previous => ({ ...previous, [key]: { status: "ready", value } }));
      } catch (error) {
        console.error(`Dashboard ${key} request failed`, error);
        if (active) setData(previous => ({ ...previous, [key]: { status: "error", value: null } }));
      }
    };
    run("courses", fetchTeacherCourses);
    run("issues", fetchTeacherComplaints);
    run("counselling", getTeacherCounsellingBookings);
    run("faculty", () => academicCalendarService.getFacultyEvents({ startDate, endDate }));
    run("routine", async () => {
      const response = await getMyRoutine();
      return response?.routine ? createRoutineShell(response.routine, response.defaults, response.profile, response.courses) : null;
    });
    return () => { active = false; };
  }, [role, token, startDate, endDate, refresh]);

  // Calendar and duty assignments can change while the teacher is on the
  // dashboard. Refresh independently, including on returning to the app.
  useEffect(() => {
    if (role !== "teacher") return;
    let active = true, running = false, lastStarted = 0;
    setData(previous => ({
      ...previous,
      academic: {status:"loading", value:null},
      duties: {status:"loading", value:null},
    }));
    const run = async (key, request) => {
      try {
        const value = await request();
        if (active) setData(previous => ({...previous,[key]:{status:"ready",value}}));
      } catch (error) {
        console.error(`Dashboard ${key} refresh failed`,error);
        if (active) setData(previous => ({
          ...previous,
          [key]:{status:"error",value:key==="academic"?previous[key].value:null,
            message:error?.response?.data?.message || "Could not refresh this information."},
        }));
      }
    };
    const poll = async (force = false) => {
      if (!active || running || (!force && (document.hidden || Date.now() - lastStarted < 15000))) return;
      running = true;
      lastStarted = Date.now();
      try {
        await Promise.all([
          run("academic",academicCalendarService.getLatest),
          run("duties",getDashboardExamDuties),
        ]);
      } finally { running = false; }
    };
    const onReturn = () => { if (!document.hidden) poll(); };
    poll(true);
    const timer = setInterval(onReturn,120000);
    document.addEventListener("visibilitychange",onReturn);
    window.addEventListener("focus",onReturn);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange",onReturn);
      window.removeEventListener("focus",onReturn);
    };
  }, [role, token, startDate, refresh]);

  const calendar = data.academic.value?.calendar;
  const phase = useMemo(() => getAcademicDashboardPhase(calendar,startDate), [calendar,startDate]);
  const examPeriod = phase.exam;
  const examMode = phase.mode === "exam";
  const teachingMode = phase.mode === "teaching";
  const closeoutMode = phase.mode === "closeout";
  const calendarPending = data.academic.status === "loading" && !data.academic.value;
  const progressSemester = String(calendar?.semester || "").match(/\b(Spring|Summer|Fall|Autumn|Winter)\b/i)?.[1] || String(calendar?.semester || "").replace(/\b\d{4}\b/g,"").trim();
  const progressYear = /^\d{4}$/.test(String(calendar?.academicYear || "")) ? String(calendar.academicYear) : String(calendar?.semester || "").match(/\b\d{4}\b/)?.[0] || "";
  useEffect(() => {
    if (role !== "teacher" || !closeoutMode) {
      setMarkProgress({status:"idle",value:null});
      return;
    }
    let cancelled = false, running = false;
    const load = async () => {
      if (running || cancelled) return;
      running = true;
      setMarkProgress(prev=>({...prev,status:"loading"}));
      try {
        const value = await fetchMarkEntryProgress({semester:progressSemester,year:progressYear});
        if (!cancelled) setMarkProgress({status:"ready",value});
      } catch (error) {
        if (!cancelled) setMarkProgress({status:"error",value:null,message:error?.response?.data?.message});
      } finally { running = false; }
    };
    load();
    const onReturn = () => { if (!document.hidden) load(); };
    const timer = setInterval(onReturn,120000);
    window.addEventListener("focus",onReturn);
    return () => { cancelled=true; clearInterval(timer); window.removeEventListener("focus",onReturn); };
  }, [role,token,closeoutMode,progressSemester,progressYear,startDate,refresh]);
  const marksCourses = markProgress.value?.courses || [];
  const pendingCourseCount = marksCourses.filter(row=>row.status === "pending" || row.status === "no_assessments" || row.incomplete > 0).length;
  const dutyView = useMemo(() => getDashboardDuties(data.duties.value?.duties,time), [data.duties.value,time.date,time.minutes]);
  const tomorrowDate = isoFromDate(addDays(time.calendarDate,1));
  const courses = Array.isArray(data.courses.value) ? data.courses.value : [];
  const issues = Array.isArray(data.issues.value) ? data.issues.value.filter(c => c.status === "open" || c.status === "in_review") : [];
  const bookings = Array.isArray(data.counselling.value?.bookings) ? data.counselling.value.bookings.filter(b => b.status === "pending") : [];
  const schedule = useMemo(() => buildUpcomingSchedule(data.academic.value?.calendar, data.faculty.value?.events || [], startDate, endDate, { limit: Number.MAX_SAFE_INTEGER }), [data.academic.value, data.faculty.value, startDate, endDate]);
  const classes = teachingMode ? getTodayClassSlots(data.routine.value, now) : [];
  const filtered = schedule.filter(item => scheduleFilter === "all" || item.displayDate === startDate);
  const eventPageSize = viewportHeight <= 690 ? 2 : viewportHeight <= 780 ? 3 : 4;
  const classPageSize = viewportHeight <= 780 ? 2 : 3;
  const eventPageCount = Math.max(1, Math.ceil(filtered.length / eventPageSize));
  const activeEventPage = Math.min(schedulePage, eventPageCount - 1);
  const shown = filtered.slice(activeEventPage * eventPageSize, (activeEventPage + 1) * eventPageSize);
  const classPageCount = Math.max(1, Math.ceil(classes.length / classPageSize));
  const activeClassPage = Math.min(classPage, classPageCount - 1);
  const shownClasses = classes.slice(activeClassPage * classPageSize, (activeClassPage + 1) * classPageSize);
  const scheduleLoading = data.faculty.status === "loading" || data.academic.status === "loading";
  const scheduleError = data.faculty.status === "error" || data.academic.status === "error";
  const hasErrors = SOURCES.some(key => data[key].status === "error");
  const loading = SOURCES.some(key => data[key].status === "loading");
  const dateLabel = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(now);
  const liveTime = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", hour: "numeric", minute: "2-digit", hour12: true }).format(now);
  useEffect(() => {
    const onResize = () => setViewportHeight(window.innerHeight);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  useEffect(() => { setSchedulePage(0); setClassPage(0); }, [startDate, eventPageSize, classPageSize]);
  if (role !== "teacher") return null;

  return (
    <>
      <section className="space-y-4 md:hidden">
        <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-gradient-to-br from-white via-violet-50/70 to-sky-50/70 p-4 shadow-sm dark:border-slate-800 dark:from-slate-900 dark:via-slate-900 dark:to-slate-950">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-violet-600 dark:text-violet-300">
            {time.greeting}
          </p>
          <h1 className="mt-2 break-words text-xl font-bold tracking-tight text-slate-950 dark:text-white">
            {teacherName}
          </h1>
          {examPeriod ? <ExamPeriodBadge period={examPeriod} /> : !teachingMode && <PhaseBadge phase={phase} pending={calendarPending}/>}
        </div>

        {(examMode || dutyView.next) && (
          <MobileNextDuty source={data.duties} duty={dutyView.next} today={startDate}
            tomorrow={tomorrowDate} onRetry={() => setRefresh(n => n + 1)} />
        )}
        {data.academic.status === "error" && !data.academic.value && (
          <div className="td-mobile-calendar-warning" role="status">
            Could not confirm the academic calendar. All tools remain available.
            <button type="button" onClick={() => setRefresh(n => n + 1)}>Retry</button>
          </div>
        )}

        {!teachingMode && !examMode && (
          <div className="td-mobile-phase">
            {closeoutMode ? <MarksCloseoutPanel phase={phase} source={markProgress} onRetry={()=>setRefresh(n=>n+1)} compact /> :
              <NonTeachingPanel phase={phase} pending={calendarPending} compact />}
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <MobileCountCard
            title="Pending Issues"
            value={numberLabel(data.issues, issues.length)}
            icon={<AlertIcon />}
            accent="amber"
          />
          <MobileCountCard
            title="Counselling"
            value={numberLabel(data.counselling, bookings.length)}
            icon={<MessageIcon />}
            accent="emerald"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <MobileActionButton
            title={examMode ? "Exam Duties" : closeoutMode ? "Review Marks" : "Attendance"}
            icon={examMode ? <CalendarIcon /> : closeoutMode ? <SheetIcon /> : <CheckIcon />}
            onClick={() => navigate(examMode ? "/teacher/exam-duties" : closeoutMode ? "/teacher/courses" : "/teacher/attendance")}
            accent={examMode ? "exam" : "emerald"}
          />
          <MobileActionButton
            title="Notebook"
            icon={<SheetIcon />}
            onClick={() => navigate("/teacher/notebook")}
            accent="violet"
          />
          <MobileActionButton
            title="Counselling"
            icon={<MessageIcon />}
            onClick={() => navigate("/teacher/counselling")}
            accent="sky"
          />
          <MobileActionButton
            title={closeoutMode ? "Attendance" : "Courses"}
            icon={closeoutMode ? <CheckIcon /> : <BookIcon />}
            onClick={() => navigate(closeoutMode ? "/teacher/attendance" : "/teacher/courses")}
            accent="indigo"
          />
        </div>
        {!teachingMode && !examMode && <div className="td-mobile-secondary">
          <Link to="/teacher/exam-duties"><CalendarIcon/> Exam duties <ArrowIcon/></Link>
          <Link to="/teacher/attendance-sheet"><SheetIcon/> Attendance sheet <ArrowIcon/></Link>
          <Link to="/teacher/routine"><ClockIcon/> Routine <ArrowIcon/></Link>
        </div>}

        <UpcomingScheduleCard
          items={schedule}
          loading={scheduleLoading && schedule.length === 0}
          error={scheduleError}
          now={time.calendarDate}
          compact
          onOpenCalendar={() => navigate("/academic-calendar")}
          onOpenItem={setSelectedScheduleItem}
        />
      </section>

      <div className="hidden md:block">
    <div className="teacher-dash td-compact" data-phase={phase.mode}>
      <section className="td-hero td-panel">
        <div className="td-intro">
          <p className="td-greeting">{time.greeting}, <strong>{teacherName}</strong></p>
          <h1>Teacher Dashboard</h1>
          <div className="td-date"><CalendarIcon /> {dateLabel}<span className="td-date-divider"/><ClockIcon /> {liveTime} <span className="td-muted">BST</span></div>
          {examPeriod ? <ExamPeriodBadge period={examPeriod}/> : !teachingMode && <PhaseBadge phase={phase} pending={calendarPending}/>}
        </div>
        <div className="td-quick">
          <div className="td-quick-heading"><h2>Quick actions</h2><button className="td-text-link td-refresh" type="button" disabled={loading} onClick={() => setRefresh(n => n + 1)}><RefreshIcon />{loading ? "Updating…" : "Refresh"}</button></div>
          <div className="td-quick-grid">
            {examMode ? <QuickAction to="/teacher/exam-duties" icon={<CalendarIcon />} primary>Exam Duties</QuickAction> : <QuickAction to="/teacher/attendance" icon={<CheckIcon />} primary={teachingMode}>Take Attendance</QuickAction>}
            <QuickAction to="/teacher/attendance-sheet" icon={<SheetIcon />}>Attendance Sheet</QuickAction>
            <QuickAction to="/teacher/notebook" icon={<BookIcon />}>Notebook</QuickAction>
            <QuickAction to="/teacher/courses" icon={<GridIcon />} primary={!examMode && !teachingMode}>{closeoutMode ? "Review Marks" : "View Courses"}</QuickAction>
            <QuickAction to="/teacher/counselling" icon={<MessageIcon />}>Counselling</QuickAction>
            {examMode ? <QuickAction to="/teacher/attendance" icon={<CheckIcon />}>Take Attendance</QuickAction> : <QuickAction to="/teacher/exam-duties" icon={<CalendarIcon />}>Exam Duties</QuickAction>}
          </div>
        </div>
      </section>

      <section className="td-stats" aria-label="Dashboard overview">
        <Metric label="Active courses" value={numberLabel(data.courses, courses.length)} hint="Courses you manage" to="/teacher/courses" icon={<BookIcon />} />
        <Metric label="Pending issues" value={numberLabel(data.issues, issues.length)} hint="Open or in review" to="/teacher/issues" icon={<AlertIcon />} attention={issues.length > 0} />
        <Metric label="Counselling" value={numberLabel(data.counselling, bookings.length)} hint="Pending requests" to="/teacher/counselling" icon={<MessageIcon />} attention={bookings.length > 0} />
        {examMode ? (
          <Metric label="Today's duties" value={numberLabel(data.duties,dutyView.today.length)} hint="Your assigned exam schedule" to="/teacher/exam-duties" icon={<CalendarIcon />} />
        ) : closeoutMode ? (
          <Metric label="Courses to review" value={numberLabel(markProgress,pendingCourseCount)} hint="Missing marks, setup or incomplete entries" to="/teacher/courses" icon={<SheetIcon />} />
        ) : !teachingMode ? (
          <Metric label="Academic phase" value={calendarPending ? "…" : phase.mode === "break" ? "Break" : phase.mode === "holiday" ? "Holiday" : phase.mode === "preparation" ? "Leave" : phase.mode === "between" ? "Interterm" : "—"} hint="Routine not presented as active" to="/academic-calendar" icon={<CalendarIcon />} />
        ) : (
          <Metric label="Today's class slots" value={calendarPending ? "…" : data.routine.status === "ready" && !data.routine.value ? "—" : numberLabel(data.routine,classes.length)} hint="From your saved routine" to="/teacher/routine" icon={<CalendarIcon />} />
        )}
      </section>
      {hasErrors && <div className="td-error" role="status"><AlertIcon /><span>Some dashboard data could not be loaded. Available sections are still usable.</span><button type="button" onClick={() => setRefresh(n => n + 1)}>Retry</button></div>}
      <div className="td-work-grid">
        <section className="td-panel td-section td-schedule">
          <SectionHeading icon={<CalendarIcon />} title="Upcoming schedule" subtitle="Today and the next three days" to="/academic-calendar" link="Calendar" />
          <div className="td-filter-row"><div className="td-segment" aria-label="Schedule filter"><button type="button" aria-pressed={scheduleFilter === "all"} onClick={() => {setScheduleFilter("all"); setSchedulePage(0);}}>All upcoming</button><button type="button" aria-pressed={scheduleFilter === "today"} onClick={() => {setScheduleFilter("today"); setSchedulePage(0);}}>Today</button></div><span className="td-muted td-small">{filtered.length} {filtered.length === 1 ? "item" : "items"}{scheduleLoading ? " · updating" : ""}</span></div>
          <div className="td-event-list" aria-busy={scheduleLoading}>
            {shown.map(item => <ScheduleItem key={`${item.source}-${item.id}`} item={item} now={time.calendarDate} onClick={() => setSelectedScheduleItem(item)} />)}
            {!shown.length && (scheduleLoading ? <Skeleton /> : <EmptyState icon={<CalendarIcon />} title={scheduleError ? "Schedule unavailable" : "Nothing scheduled"} text={scheduleError ? "Retry to retrieve missing calendar items." : "No calendar items in this view."} />)}
          </div>
          {scheduleError && shown.length > 0 && <p className="td-small td-muted">Showing available calendar items. Some sources are unavailable.</p>}
          <DashboardPager page={activeEventPage} count={eventPageCount} total={filtered.length} size={eventPageSize} label="events" onChange={setSchedulePage} />
        </section>
        {examMode ? (
          <DesktopDutyPanel source={data.duties} duties={dutyView}
            today={startDate} tomorrow={tomorrowDate} size={classPageSize}
            onRetry={() => setRefresh(n => n + 1)} />
        ) : closeoutMode ? (
          <MarksCloseoutPanel phase={phase} source={markProgress} onRetry={()=>setRefresh(n=>n+1)} />
        ) : !teachingMode ? (
          <NonTeachingPanel phase={phase} pending={calendarPending} />
        ) : (
        <section className="td-panel td-section td-routine">
          <SectionHeading icon={<ClockIcon />} title="Today's classes" subtitle="Scheduled routine · Bangladesh time" to="/teacher/routine" link="Routine" />
          <div className="td-routine-list" aria-busy={calendarPending || data.routine.status === "loading"}>
            {calendarPending || data.routine.status === "loading" ? <Skeleton /> : data.routine.status === "error" ? <EmptyState icon={<AlertIcon />} title="Routine unavailable" text="Retry to load your saved timetable." /> : !data.routine.value ? <EmptyState icon={<CalendarIcon />} title="No saved routine" text="Set up your timetable to see today's classes." /> : !classes.length ? <EmptyState icon={<CheckIcon />} title="No classes scheduled" text="" /> : shownClasses.map(slot => <div className={`td-class-row ${slot.status === "In progress" ? "td-class-live" : ""}`} key={slot.id}><div className="td-class-marker"/><div className="td-class-content"><div className="td-class-time">{slot.time}</div><strong>{slot.courseCode || "Class"}{slot.courseTitle ? ` · ${slot.courseTitle}` : ""}</strong><p>{[slot.room && `Room ${slot.room}`, slot.intake && `Intake ${slot.intake}`, slot.section && `Sec ${slot.section}`].filter(Boolean).join(" · ") || "Scheduled class"}</p></div><span className="td-slot-status" data-status={slot.status}>{slot.status}</span></div>)}
          </div>
          {!calendarPending && <DashboardPager page={activeClassPage} count={classPageCount} total={classes.length} size={classPageSize} label="classes" onChange={setClassPage} />}
        </section>
        )}
      </div>
    </div>
      </div>
      {selectedScheduleItem && <DashboardCalendarDetailModal item={selectedScheduleItem} onClose={() => setSelectedScheduleItem(null)} />}
    </>
  );
}

function PhaseBadge({phase,pending}) {
  return <div className="td-phase-badge" data-phase={phase.mode}><span aria-hidden="true"/><strong>{pending ? "Checking academic calendar" : phase.title}</strong>{phase.holiday && phase.mode !== "holiday" && <small>· Holiday today</small>}</div>;
}

function NonTeachingPanel({phase,pending,compact=false}) {
  const next = phase.nextStart;
  const kind = phase.mode;
  const title = pending ? "Checking your teaching schedule" : ({
    break:"Semester break", between:"Between teaching periods", preparation:"Teaching paused", holiday:"University holiday", unknown:"Academic calendar not confirmed"
  }[kind] || phase.title);
  const detail = pending ? "Loading the published academic calendar." : ({
    break:"The official calendar indicates a semester break.",
    between:"The previous teaching period has ended or the next has not started. The routine will return when the calendar confirms class commencement.",
    preparation:"The calendar indicates a preparation or non-teaching period before examinations.",
    holiday:"No classes are shown for this official holiday.",
    unknown:"Today's classes cannot be confirmed from the current calendar. Your saved routine remains accessible."
  }[kind] || "");
  return <section className={`td-lifecycle-panel ${compact ? "td-lifecycle-mobile" : "td-panel td-section"}`} data-phase={kind}>
    <div className="td-lifecycle-art" aria-hidden="true">
      <svg width="166" height="110" viewBox="0 0 166 110" fill="none"><circle cx="120" cy="16" r="55" fill="currentColor" opacity=".07"/><circle cx="85" cy="72" r="41" stroke="currentColor" strokeOpacity=".13"/><rect x="52" y="32" width="65" height="57" rx="11" fill="currentColor" opacity=".09"/><rect x="45" y="24" width="65" height="57" rx="11" stroke="currentColor" strokeWidth="1.8"/><path d="M45 40h65M61 19v11m33-11v11" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/><path d="m65 60 8 8 15-15" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/><path d="M126 54v18m-9-9h18" stroke="currentColor" strokeOpacity=".55" strokeWidth="1.6" strokeLinecap="round"/></svg>
    </div>
    <div className="td-lifecycle-content"><div className="td-lifecycle-icon"><CalendarIcon/></div>
      <h2>{title}</h2><p>{detail}</p>
      {phase.period && !pending && <div className="td-lifecycle-line"><span>Calendar interval</span><strong>{formatFriendlyDate(phase.period.startDate)}{phase.period.startDate !== phase.period.endDate && ` – ${formatFriendlyDate(phase.period.endDate)}`}</strong></div>}
      {next && <div className="td-lifecycle-line"><span>Next class commencement</span><strong>{formatFriendlyDate(next.startDate,{includeYear:true})}</strong></div>}
      {phase.nextExam && <div className="td-lifecycle-line"><span>Next exam period</span><strong>{formatFriendlyDate(phase.nextExam.startDate,{includeYear:true})}</strong></div>}
      <div className="td-lifecycle-links"><Link to="/academic-calendar">Academic calendar <ArrowIcon/></Link><Link to="/teacher/routine">Saved routine <ArrowIcon/></Link></div>
    </div>
  </section>;
}

function MarksCloseoutPanel({phase,source,onRetry,compact=false}) {
  const rows = source.value?.courses || [];
  const [expanded,setExpanded] = useState(false);
  const expected = rows.reduce((n,row)=>n+row.expected,0);
  const entered = rows.reduce((n,row)=>n+row.entered,0);
  const pending = rows.reduce((n,row)=>n+row.missing,0);
  const ordered = [...rows].sort((a,b)=>(b.missing + b.incomplete)-(a.missing+a.incomplete) ||
    Number(b.status === "no_assessments")-Number(a.status === "no_assessments") || String(a.code).localeCompare(String(b.code)));
  const ready = source.status === "ready" || Boolean(source.value);
  return <section className={`td-closeout-panel ${compact?"td-lifecycle-mobile":"td-panel td-section"}`} aria-busy={source.status==="loading"}>
    <header className="td-closeout-heading"><span className="td-closeout-icon"><SheetIcon/></span><div><h2>Marks & grade review</h2><p>Saved marksheet coverage · {source.value?.scope?.semester ? String(source.value.scope.semester).replace(/^./, c=>c.toUpperCase()) : "active courses"} {source.value?.scope?.year || ""}</p></div><Link to="/teacher/courses" className="td-closeout-link">Courses <ArrowIcon/></Link></header>
    {(phase.deadline || phase.result) && <div className="td-closeout-deadline">
      {phase.deadline && <div><small>Upcoming grade deadline</small><strong>{formatFriendlyDate(phase.deadline.endDate,{includeYear:true})}</strong></div>}
      {phase.result && <div><small>Scheduled result publication</small><strong>{formatFriendlyDate(phase.result.startDate,{includeYear:true})}</strong></div>}
    </div>}
    {source.status==="error" ? <div className="td-closeout-empty" role="status"><strong>Progress unavailable</strong><p>{source.message || "Could not retrieve saved marks."}</p><button onClick={onRetry}>Retry</button></div> :
      !ready ? <div className="td-closeout-empty" role="status"><p>Checking saved marksheets…</p></div> :
      !rows.length ? <div className="td-closeout-empty"><strong>No matching active courses</strong><p>Open Courses to check the semester and archive settings.</p></div> : <>
      <div className="td-closeout-overview"><div><small>Saved entries</small><strong>{entered}<span> / {expected}</span></strong></div><div className="td-closeout-remaining"><small>Missing records</small><strong>{pending}</strong></div></div>
      <div className="td-closeout-progress" role="progressbar" aria-label="Saved marksheet records" aria-valuenow={expected?Math.round(100*entered/expected):0} aria-valuemin={0} aria-valuemax={100}><span style={{width:`${expected ? Math.min(100,100 * entered / expected) : 0}%`}}/></div>
      <div className="td-closeout-list">{ordered.slice(0,expanded?ordered.length:3).map(row=>{
        const missing = row.details.filter(detail=>detail.missing > 0).sort((a,b)=>b.missing-a.missing);
        const status = row.status==="no_students" ? "No students" : row.status==="no_assessments" ? "Configure assessments" :
          row.missing ? `${row.missing} missing` : row.incomplete ? `${row.incomplete} incomplete` : "Records saved";
        return <Link className="td-closeout-row" to={`/teacher/courses/${encodeURIComponent(row.id)}?tab=${row.status==="no_assessments"?"assessments":"marks"}`} key={row.id}>
          <span className="td-closeout-course"><strong>{row.code} <span>· Sec {row.section || "—"}{row.intake ? ` · Intake ${row.intake}` : ""}</span></strong><small>{row.title}</small>
            {missing.length>0 && <small className="td-closeout-missing">{missing.slice(0,2).map(a=>`${a.name} (${a.missing})`).join(" · ")}{missing.length>2 && ` +${missing.length-2} more`}</small>}
            {row.incomplete>0 && <small>{row.incomplete} incomplete record{row.incomplete!==1?"s":""} to review</small>}
          </span>
          <span className="td-closeout-status" data-status={row.status==="recorded"&&!row.incomplete?"ready":"pending"}>{status}{row.percent!==null && <small>{row.percent}% saved</small>}</span><ArrowIcon/>
        </Link>;
      })}</div>
      {ordered.length>3 && <button type="button" className="td-closeout-more" onClick={()=>setExpanded(v=>!v)}>{expanded?"Show fewer courses":`Show all ${ordered.length} courses`}</button>}
      <p className="td-closeout-note">Saved zero and absent records count as entered; incomplete records need review. This is portal coverage, not confirmation of external grade submission.</p>
    </>}
  </section>;
}

function ExamPeriodBadge({ period }) {
  return (
    <div className="td-exam-period">
      <span className="td-exam-period-dot" aria-hidden="true" />
      <span><strong>{period.kind} exam period</strong> · Until {formatFriendlyDate(period.endDate)}</span>
    </div>
  );
}

function dutyHref(duty) {
  return duty?.sessionId ? `/teacher/exam-duties?tab=list&session=${encodeURIComponent(duty.sessionId)}${duty.status === "Completed" ? "&progress=completed" : ""}` : "/teacher/exam-duties";
}

function dutyTitle(duty) {
  if (duty.category === "reserved") return duty.course || "Reserved duty";
  if (duty.category === "support") return duty.course || "Exam support duty";
  return duty.course || "Invigilation duty";
}

function dutyDateLabel(duty, today, tomorrow) {
  const relative = duty.date === today ? "Today" : duty.date === tomorrow ? "Tomorrow" : "";
  return [relative,formatFriendlyDate(duty.date,{includeYear:true})].filter(Boolean).join(" · ");
}

function DutyAssignment({ duty }) {
  const label = duty.assignment === "proxy" ? "Proxy duty" : duty.assignment === "exchange" ? "Exchanged duty" :
    duty.assignment === "transfer" ? "Transferred duty" : duty.category === "reserved" ? "Reserved" : duty.category === "support" ? "Support" : "";
  return label ? <span className="td-duty-assignment">{label}</span> : null;
}

function MobileNextDuty({ source, duty, today, tomorrow, onRetry }) {
  const heading = duty?.status === "In progress" ? "Duty in progress" : "Next exam duty";
  return (
    <section className="td-next-duty" data-live={duty?.status === "In progress"} aria-label={heading} aria-busy={source.status === "loading"}>
      <div className="td-next-duty-heading">
        <span className="td-next-duty-icon"><CalendarIcon /></span>
        <div className="min-w-0"><h2>{heading}</h2>{duty?.sessionLabel && <p>{duty.sessionLabel}</p>}</div>
        <Link className="td-next-duty-link" to={dutyHref(duty)} aria-label="Open exam duty schedule">Duties <ArrowIcon /></Link>
      </div>
      {source.status === "loading" ? <div role="status" aria-label="Loading next exam duty" className="td-duty-skeleton"><span/><span/></div>
      : source.status === "error" ? <div className="td-next-duty-empty" role="status"><strong>Duty schedule unavailable</strong><span>{source.message || "Check your connection and try again."}</span><button type="button" onClick={onRetry}>Retry</button></div>
      : duty ? (
        <Link className="td-next-duty-body" to={dutyHref(duty)} aria-label={`Open ${dutyTitle(duty)} on ${dutyDateLabel(duty,today,tomorrow)}`}>
          <div className="td-next-duty-date">{dutyDateLabel(duty,today,tomorrow)}<DutyAssignment duty={duty}/></div>
          <div className="td-next-duty-title">{dutyTitle(duty)}</div>
          <div className="td-next-duty-meta">
            <div><ClockIcon /><span><small>Time</small><strong>{duty.startTime} – {duty.endTime}</strong></span></div>
            <div><RoomIcon /><span><small>Room</small><strong>{duty.room || "Not specified"}</strong></span></div>
          </div>
          {(duty.intake || duty.section) && <p className="td-next-duty-context">{[duty.intake && `Intake ${duty.intake}`,duty.section && `Section ${duty.section}`].filter(Boolean).join(" · ")}</p>}
          {duty.conflictsCount > 0 && <p className="td-next-duty-overlap">Overlapping duty detected. Review your full duty schedule.</p>}
        </Link>
      ) : <div className="td-next-duty-empty"><strong>No upcoming duties</strong><span>Your assigned duties will appear here.</span></div>}
    </section>
  );
}

function DesktopDutyPanel({ source, duties, today, tomorrow, size, onRetry }) {
  const [filter,setFilter] = useState("today");
  const [page,setPage] = useState(0);
  const rows = duties[filter] || [];
  const pages = Math.max(1,Math.ceil(rows.length / size));
  const activePage = Math.min(page,pages-1);
  const shown = rows.slice(activePage*size,(activePage+1)*size);
  useEffect(() => {setPage(0);},[today,size]);
  const title = filter === "today" ? "Today's duties" : filter === "tomorrow" ? "Tomorrow's duties" : "Upcoming duties";
  const empty = filter === "upcoming" ? "No remaining duties" : filter === "today" ? "No duties scheduled today" : "No duties scheduled tomorrow";
  return (
    <section className="td-panel td-section td-routine td-duty-panel" aria-label="Exam duties">
      <SectionHeading icon={<CalendarIcon />} title={title} subtitle="Your assigned duties · Bangladesh time" to="/teacher/exam-duties" link="Full schedule" />
      <div className="td-filter-row td-duty-filter">
        <div className="td-segment" aria-label="Duty date filter">
          {[["today","Today"],["tomorrow","Tomorrow"],["upcoming","Upcoming"]].map(([key,label]) => (
            <button type="button" key={key} aria-pressed={filter===key} onClick={() => {setFilter(key);setPage(0);}}>
              {label}{available(source) && <span className="td-duty-filter-count">{duties[key].length}</span>}
            </button>
          ))}
        </div>
      </div>
      <div className="td-routine-list" aria-busy={source.status === "loading"}>
        {source.status === "loading" ? <Skeleton />
          : source.status === "error" ? <div className="td-duty-error"><EmptyState icon={<AlertIcon />} title="Duty schedule unavailable" text={source.message || "Retry to load your assigned duties."}/><button className="td-text-link" type="button" onClick={onRetry}>Retry</button></div>
          : !shown.length ? <EmptyState icon={<CheckIcon />} title={empty} text={filter === "today" && duties.tomorrow.length ? "Select Tomorrow to see your next scheduled duties." : ""}/>
          : shown.map(duty => (
            <Link key={`${duty.sessionId || ""}:${duty._id}`} to={dutyHref(duty)}
              className="td-duty-row" data-status={duty.status}>
              <span className="td-duty-marker" aria-hidden="true"/>
              <span className="td-duty-main">
                <span className="td-duty-row-date">{dutyDateLabel(duty,today,tomorrow)}</span>
                <strong>{dutyTitle(duty)}</strong>
                <span className="td-duty-row-time"><ClockIcon /> {duty.startTime} – {duty.endTime}</span>
                <span className="td-duty-row-meta">{[duty.room && `Room ${duty.room}`,duty.intake && `Intake ${duty.intake}`,duty.section && `Sec ${duty.section}`].filter(Boolean).join(" · ") || "Room not specified"}</span>
                <span className="td-duty-row-session">{duty.sessionLabel}<DutyAssignment duty={duty}/></span>
              </span>
              <span className="td-duty-status" data-status={duty.status}>{duty.status}</span>
            </Link>
          ))}
      </div>
      {available(source) && <DashboardPager page={activePage} count={pages} total={rows.length} size={size} label="duties" onChange={setPage}/>}
    </section>
  );
}

function RoomIcon() {
  return <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 21h18M5 21V5l9-2v18M14 7h5v14M10 12v.01"/></svg>;
}

function UpcomingScheduleCard({
  items,
  loading,
  error = false,
  now,
  onOpenCalendar,
  onOpenItem,
  compact = false,
}) {
  const typeStyles = {
    Task: "bg-emerald-500",
    Exam: "bg-amber-500",
    Event: "bg-blue-500",
    Holiday: "bg-rose-500",
    Class: "bg-violet-500",
    Result: "bg-indigo-500",
    Attendance: "bg-cyan-500",
    Other: "bg-slate-500",
  };

  return (
    <section className={`relative overflow-hidden rounded-[28px] border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 ${compact ? "p-4" : "p-5 sm:p-6"}`}>
      <div className="pointer-events-none absolute -right-16 -top-20 h-48 w-48 rounded-full bg-violet-200/35 blur-3xl dark:bg-violet-500/10" />
      <div className="relative">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-violet-600 dark:text-violet-300">
              <CalendarIcon />
              Upcoming schedule
            </div>
            <h2 className={`${compact ? "mt-1 text-lg" : "mt-2 text-xl sm:text-2xl"} font-bold tracking-tight text-slate-950 dark:text-white`}>
              Tasks and events near you
            </h2>
            {!compact && (
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Items scheduled for today and the next three days.
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenCalendar}
            className="inline-flex shrink-0 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition hover:border-violet-300 hover:bg-violet-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:border-violet-500/40 dark:hover:bg-violet-500/10"
          >
            Calendar
            <ArrowIcon />
          </button>
        </div>

        <div className={`${compact ? "mt-4" : "mt-5"} grid gap-2 ${compact ? "grid-cols-1" : "lg:grid-cols-2"}`}>
          {loading ? (
            Array.from({ length: compact ? 2 : 4 }, (_, index) => (
              <div key={index} className="h-[74px] animate-pulse rounded-2xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950" />
            ))
          ) : items.length === 0 ? (
            <div className={`${compact ? "" : "lg:col-span-2"} rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-5 text-center dark:border-slate-700 dark:bg-slate-950/60`}>
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{error ? "Schedule unavailable" : "No urgent calendar items"}</p>
              <p className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">
                {error ? "Open the calendar or reload to check again." : "Your next three days are currently clear."}
              </p>
            </div>
          ) : (
            items.slice(0, compact ? 3 : 4).map((item) => {
              const relativeDate = getScheduleTimingLabel(item, now);
              const isRange = item.startDate !== item.endDate;
              const type = item.type || "Other";

              return (
                <button
                  key={`${item.source}-${item.id}`}
                  type="button"
                  onClick={() => onOpenItem?.(item)}
                  className="group flex w-full items-start gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 text-left transition hover:border-violet-300 hover:bg-violet-50/45 dark:border-slate-700 dark:bg-slate-950 dark:hover:border-violet-500/40 dark:hover:bg-violet-500/5"
                  title={`${formatFriendlyDate(item.startDate, { includeYear: true })}${isRange ? ` – ${formatFriendlyDate(item.endDate, { includeYear: true })}` : ""}`}
                >
                  <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${typeStyles[type] || typeStyles.Other}`} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {item.title}
                      </span>
                      {item.visibility === "university" && item.source === "faculty" && (
                        <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700 dark:bg-blue-500/10 dark:text-blue-200">
                          All teachers
                        </span>
                      )}
                    </span>
                    <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">{relativeDate}</span>
                      {item.startTime ? ` · ${formatClock(item.startTime)}` : " · All day"}
                      {isRange ? ` · Until ${formatFriendlyDate(item.endDate)}` : ""}
                    </span>
                  </span>
                  <span className="mt-1 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-violet-500 dark:text-slate-600">
                    <ArrowIcon />
                  </span>
                </button>
              );
            })
          )}
        </div>
        {error && items.length > 0 && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Some calendar items could not be loaded.</p>}
      </div>
    </section>
  );
}

function MobileCountCard({ title, value, icon, accent = "violet" }) {
  const accentMap = {
    violet: "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-500/20 dark:bg-violet-500/10 dark:text-violet-300",
    amber: "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300",
    emerald: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300",
  };

  return (
    <div className="min-w-0 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className={`inline-flex rounded-2xl border p-2.5 ${accentMap[accent] || accentMap.violet}`}>
        {icon}
      </div>
      <div className="mt-3 text-2xl font-bold text-slate-950 dark:text-white">{value}</div>
      <div className="mt-1 break-words text-[11px] font-semibold leading-4 text-slate-500 dark:text-slate-400">
        {title}
      </div>
    </div>
  );
}

function MobileActionButton({ title, icon, onClick, accent = "violet", disabled = false }) {
  const accentMap = {
    violet: "bg-violet-600 hover:bg-violet-700",
    emerald: "bg-emerald-600 hover:bg-emerald-700",
    sky: "bg-sky-600 hover:bg-sky-700",
    indigo: "bg-indigo-600 hover:bg-indigo-700",
    exam: "bg-amber-700 hover:bg-amber-800 dark:bg-amber-700 dark:hover:bg-amber-800",
  };

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex min-h-24 flex-col items-center justify-center gap-2 rounded-3xl px-3 py-4 text-sm font-bold text-white shadow-sm transition disabled:opacity-60 disabled:cursor-wait ${accentMap[accent] || accentMap.violet}`}
    >
      <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/15">{icon}</span>
      <span>{title}</span>
    </button>
  );
}

function QuickAction({ to, icon, primary, children }) { return <Link className={`td-quick-action ${primary ? "td-primary" : ""}`} to={to}>{icon}<span>{children}</span></Link>; }
function Metric({ label, value, hint, to, icon, attention }) { return <Link to={to} className={`td-panel td-metric ${attention ? "td-metric-attention" : ""}`}><span className="td-icon">{icon}</span><div className="td-metric-text"><p>{label}</p><strong>{value}</strong><small>{hint}</small></div><span className="td-metric-arrow"><ArrowIcon /></span></Link>; }
function SectionHeading({ icon, title, subtitle, to, link }) { return <div className="td-panel-heading"><span className="td-icon">{icon}</span><div className="td-heading-text"><h2>{title}</h2><p>{subtitle}</p></div>{to && <Link className="td-text-link" to={to}>{link}<ArrowIcon /></Link>}</div>; }
function ScheduleItem({ item, now, onClick }) { return <button className="td-event" type="button" onClick={onClick}><span className="td-event-dot" data-type={item.type}/><span className="td-event-content"><span className="td-event-title">{item.title}</span><span className="td-event-meta"><span>{getScheduleTimingLabel(item, now)}</span><span>·</span><span>{item.startTime ? formatClock(item.startTime) : "All day"}</span>{item.startDate !== item.endDate && <span>· Until {formatFriendlyDate(item.endDate)}</span>}</span></span>{item.visibility === "university" && item.source === "faculty" && <span className="td-event-badge">All teachers</span>}<span className="td-event-arrow"><ArrowIcon /></span></button>; }
function EmptyState({ icon, title, text }) { return <div className="td-empty"><span className="td-icon">{icon}</span><strong>{title}</strong><p>{text}</p></div>; }
function Skeleton() { return <div role="status" aria-label="Loading" className="td-skeleton"><span/><span/><span/></div>; }
function DashboardPager({ page, count, total, size, label, onChange }) {
  if (!total) return null;
  return <div className="td-pager">
    <span aria-live="polite">{page * size + 1}–{Math.min(total, (page + 1) * size)} of {total} {label}</span>
    {count > 1 && <div className="td-pager-controls">
      <button type="button" className="td-text-link" aria-label={`Previous ${label}`} disabled={page === 0} onClick={() => onChange(page - 1)}><span className="td-prev-arrow"><ArrowIcon /></span></button>
      <span className="td-page-number">{page + 1} / {count}</span>
      <button type="button" className="td-text-link" aria-label={`Next ${label}`} disabled={page >= count - 1} onClick={() => onChange(page + 1)}><ArrowIcon /></button>
    </div>}
  </div>;
}
function RefreshIcon() { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4"><path d="M20 11a8 8 0 1 0-2.5 6M20 4v7h-7" strokeLinecap="round" strokeLinejoin="round"/></svg>; }

function DashboardCalendarDetailModal({ item, onClose }) {
  const isRange = item.startDate !== item.endDate;
  const dateLabel = isRange
    ? `${formatFriendlyDate(item.startDate, { includeYear: true })} – ${formatFriendlyDate(item.endDate, { includeYear: true })}`
    : formatFriendlyDate(item.startDate, { includeYear: true });
  const timeLabel = item.startTime
    ? `${formatClock(item.startTime)}${item.endTime ? ` – ${formatClock(item.endTime)}` : ""}`
    : "All day";
  const visibilityLabel =
    item.source === "academic"
      ? "Official academic calendar"
      : item.visibility === "university"
      ? "Visible to all teachers"
      : "Visible only to you";
  const sourceLabel = item.source === "academic" ? "Official BUBT item" : "Teacher-created item";

  return (
    <Dialog open onClose={onClose} className="relative z-[70]">
      <DialogBackdrop className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm" />
      <div className="fixed inset-0 flex items-center justify-center p-4">
      <DialogPanel className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-[28px] border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 p-5 dark:border-slate-800 sm:p-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex rounded-full border border-violet-200 bg-violet-50 px-3 py-1 text-xs font-bold text-violet-700 dark:border-violet-500/25 dark:bg-violet-500/10 dark:text-violet-200">
                {item.type || "Event"}
              </span>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {sourceLabel}
              </span>
            </div>
            <DialogTitle
              as="h3"
              className="mt-3 break-words text-xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-2xl"
            >
              {item.title}
            </DialogTitle>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
            aria-label="Close event details"
          >
            <CloseIcon />
          </button>
        </div>

        <div className="grid gap-3 p-5 sm:grid-cols-2 sm:p-6">
          <DashboardInfoCard label="Date" value={dateLabel} icon={<CalendarIcon />} />
          <DashboardInfoCard label="Time" value={timeLabel} icon={<ClockIcon />} />
          <DashboardInfoCard label="Visibility" value={visibilityLabel} icon={<EyeIcon />} />
          <DashboardInfoCard
            label="Created by"
            value={item.creatorName || (item.source === "academic" ? "BUBT Academic Calendar" : "You")}
            icon={<UserInfoIcon />}
          />

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-950/70 sm:col-span-2">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">
              Details
            </p>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700 dark:text-slate-200">
              {item.details || "No additional details were added for this item."}
            </p>
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-200 p-5 dark:border-slate-800 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="rounded-2xl bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-violet-700"
          >
            Close
          </button>
        </div>
      </DialogPanel>
      </div>
    </Dialog>
  );
}

function DashboardInfoCard({ label, value, icon }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-950">
      <div className="flex items-start gap-3">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">
          {icon}
        </span>
        <span className="min-w-0">
          <span className="block text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">
            {label}
          </span>
          <span className="mt-1 block break-words text-sm font-semibold leading-5 text-slate-900 dark:text-white">
            {value}
          </span>
        </span>
      </div>
    </div>
  );
}

/* ---------- Icons ---------- */

function CloseIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

function EyeIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z" />
      <circle cx="12" cy="12" r="2.5" />
    </svg>
  );
}

function UserInfoIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </svg>
  );
}

function CalendarIcon() {
  return (
    <svg
      className="h-4 w-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M16 3v4M8 3v4M3 10h18" />
    </svg>
  );
}

function ArrowIcon() {
  return (
    <svg
      className="h-4 w-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M5 12h14M13 5l7 7-7 7" />
    </svg>
  );
}

function GridIcon() {
  return (
    <svg
      className="h-4 w-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />
    </svg>
  );
}

function BookIcon() {
  return (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M4 19a2 2 0 0 0 2 2h14V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2z" />
      <path d="M4 7h16" />
    </svg>
  );
}

function AlertIcon() {
  return (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
      <path d="M10.3 3.5h3.4L22 20H2z" />
    </svg>
  );
}

function MessageIcon() {
  return (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z" />
      <path d="M8 9h8M8 13h5" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M20 6L9 17l-5-5" />
    </svg>
  );
}

function SheetIcon() {
  return (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
      <path d="M8 13h8M8 17h8M8 9h4" />
    </svg>
  );
}