import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from "@headlessui/react";
import { fetchTeacherCourses } from "../services/courseService";
import { fetchTeacherComplaints } from "../services/complaintService";
import { getMyRoutine, getTeacherCounsellingBookings } from "../services/routineService";
import { getAuthItem } from "../utils/authStorage";
import { academicCalendarService } from "../services/academicCalendarService";
import { addDays, formatClock, formatFriendlyDate, isoFromDate } from "../utils/calendarUtils";
import { buildUpcomingSchedule, getScheduleTimingLabel } from "../utils/upcomingSchedule";
import { createRoutineShell } from "../utils/routineConfig";
import { dhakaDashboardTime, getTodayClassSlots } from "../utils/teacherDashboardData.js";
import "./TeacherDashboard.css";

const SOURCES = ["courses", "issues", "counselling", "faculty", "academic", "routine"];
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
  const [selectedScheduleItem, setSelectedScheduleItem] = useState(null);
  const [scheduleFilter, setScheduleFilter] = useState("all");
  const [showAll, setShowAll] = useState(false);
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
    setData(initialData());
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
    run("academic", academicCalendarService.getLatest);
    run("routine", async () => {
      const response = await getMyRoutine();
      return response?.routine ? createRoutineShell(response.routine, response.defaults, response.profile, response.courses) : null;
    });
    return () => { active = false; };
  }, [role, token, startDate, endDate, refresh]);

  const courses = Array.isArray(data.courses.value) ? data.courses.value : [];
  const issues = Array.isArray(data.issues.value) ? data.issues.value.filter(c => c.status === "open" || c.status === "in_review") : [];
  const bookings = Array.isArray(data.counselling.value?.bookings) ? data.counselling.value.bookings.filter(b => b.status === "pending") : [];
  const schedule = useMemo(() => buildUpcomingSchedule(data.academic.value?.calendar, data.faculty.value?.events || [], startDate, endDate, { limit: Number.MAX_SAFE_INTEGER }), [data.academic.value, data.faculty.value, startDate, endDate]);
  const classes = getTodayClassSlots(data.routine.value, now);
  const filtered = schedule.filter(item => scheduleFilter === "all" || item.displayDate === startDate);
  const shown = showAll ? filtered : filtered.slice(0, 4);
  const scheduleLoading = data.faculty.status === "loading" || data.academic.status === "loading";
  const scheduleError = data.faculty.status === "error" || data.academic.status === "error";
  const hasErrors = SOURCES.some(key => data[key].status === "error");
  const loading = SOURCES.some(key => data[key].status === "loading");
  const dateLabel = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(now);
  const liveTime = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", hour: "numeric", minute: "2-digit", hour12: true }).format(now);
  if (role !== "teacher") return null;

  return (
    <div className="teacher-dash">
      <section className="td-hero td-panel">
        <div className="td-intro">
          <div className="td-eyebrow"><span className="td-live-dot" /> FACULTY WORKSPACE</div>
          <p className="td-greeting">{time.greeting}, <strong>{teacherName}</strong></p>
          <h1>Teacher Dashboard</h1>
          <p className="td-subtitle">Your classes, academic tasks and student requests, in one place.</p>
          <div className="td-date"><CalendarIcon /> {dateLabel}<span className="td-date-divider"/><ClockIcon /> {liveTime} <span className="td-muted">BST</span></div>
        </div>
        <div className="td-quick">
          <h2>Quick actions</h2>
          <div className="td-quick-grid">
            <QuickAction to="/teacher/attendance" icon={<CheckIcon />} primary>Take Attendance</QuickAction>
            <QuickAction to="/teacher/attendance-sheet" icon={<SheetIcon />}>Attendance Sheet</QuickAction>
            <QuickAction to="/teacher/counselling" icon={<MessageIcon />}>Counselling</QuickAction>
            <QuickAction to="/teacher/courses" icon={<GridIcon />}>View Courses</QuickAction>
          </div>
        </div>
      </section>

      <section className="td-stats" aria-label="Dashboard overview">
        <Metric label="Active courses" value={numberLabel(data.courses, courses.length)} hint="Courses you manage" to="/teacher/courses" icon={<BookIcon />} />
        <Metric label="Pending issues" value={numberLabel(data.issues, issues.length)} hint="Open or in review" to="/teacher/issues" icon={<AlertIcon />} attention={issues.length > 0} />
        <Metric label="Counselling" value={numberLabel(data.counselling, bookings.length)} hint="Pending requests" to="/teacher/counselling" icon={<MessageIcon />} attention={bookings.length > 0} />
        <Metric label="Today's class slots" value={data.routine.status === "ready" && !data.routine.value ? "—" : numberLabel(data.routine, classes.length)} hint="From your saved routine" to="/teacher/routine" icon={<CalendarIcon />} />
      </section>
      {hasErrors && <div className="td-error" role="status"><AlertIcon /><span>Some dashboard data could not be loaded. Available sections are still usable.</span><button type="button" onClick={() => setRefresh(n => n + 1)}>Retry</button></div>}
      <div className="td-section-heading"><div><h2>Your day</h2><p>Plan your schedule and keep important work in view.</p></div><button className="td-text-link" type="button" disabled={loading} onClick={() => setRefresh(n => n + 1)}><RefreshIcon />{loading ? "Updating…" : "Refresh"}</button></div>
      <div className="td-work-grid">
        <section className="td-panel td-section td-schedule">
          <SectionHeading icon={<CalendarIcon />} title="Upcoming schedule" subtitle="Today and the next three days" to="/academic-calendar" link="Calendar" />
          <div className="td-filter-row"><div className="td-segment" aria-label="Schedule filter"><button type="button" aria-pressed={scheduleFilter === "all"} onClick={() => {setScheduleFilter("all"); setShowAll(false);}}>All upcoming</button><button type="button" aria-pressed={scheduleFilter === "today"} onClick={() => {setScheduleFilter("today"); setShowAll(false);}}>Today</button></div><span className="td-muted td-small">{filtered.length} {filtered.length === 1 ? "item" : "items"}{scheduleLoading ? " · updating" : ""}</span></div>
          <div className="td-event-list" aria-busy={scheduleLoading}>
            {shown.map(item => <ScheduleItem key={`${item.source}-${item.id}`} item={item} now={time.calendarDate} onClick={() => setSelectedScheduleItem(item)} />)}
            {!shown.length && (scheduleLoading ? <Skeleton /> : <EmptyState icon={<CalendarIcon />} title={scheduleError ? "Schedule unavailable" : "Nothing scheduled"} text={scheduleError ? "Retry to retrieve missing calendar items." : "No calendar items in this view."} />)}
          </div>
          {scheduleError && shown.length > 0 && <p className="td-small td-muted">Showing available calendar items. Some sources are unavailable.</p>}
          {filtered.length > 4 && <button type="button" className="td-text-link td-more" onClick={() => setShowAll(v => !v)}>{showAll ? "Show fewer" : `Show all ${filtered.length} items`} <ArrowIcon /></button>}
        </section>
        <section className="td-panel td-section td-routine">
          <SectionHeading icon={<ClockIcon />} title="Today's classes" subtitle="Scheduled routine · Bangladesh time" to="/teacher/routine" link="Routine" />
          <div className="td-routine-list" aria-busy={data.routine.status === "loading"}>
            {data.routine.status === "loading" ? <Skeleton /> : data.routine.status === "error" ? <EmptyState icon={<AlertIcon />} title="Routine unavailable" text="Retry to load your saved timetable." /> : !data.routine.value ? <EmptyState icon={<CalendarIcon />} title="No saved routine" text="Set up your timetable to see today's classes." /> : !classes.length ? <EmptyState icon={<CheckIcon />} title="No classes scheduled" text="There are no class slots in today's saved routine." /> : classes.map(slot => <div className={`td-class-row ${slot.status === "In progress" ? "td-class-live" : ""}`} key={slot.id}><div className="td-class-marker"/><div className="td-class-content"><div className="td-class-time">{slot.time}</div><strong>{slot.courseCode || "Class"}{slot.courseTitle ? ` · ${slot.courseTitle}` : ""}</strong><p>{[slot.room && `Room ${slot.room}`, slot.intake && `Intake ${slot.intake}`, slot.section && `Sec ${slot.section}`].filter(Boolean).join(" · ") || "Scheduled class"}</p></div><span className="td-slot-status" data-status={slot.status}>{slot.status}</span></div>)}
          </div>
          <Link className="td-routine-action" to="/teacher/attendance"><CheckIcon /> Open Attendance <ArrowIcon /></Link>
        </section>
      </div>
      <div className="td-bottom-grid">
        <section className="td-panel td-section">
          <SectionHeading icon={<GridIcon />} title="Workspace" subtitle="Jump straight into your everyday tools" />
          <div className="td-module-grid">
            <Module to="/teacher/courses" icon={<BookIcon />} title="Courses" detail="Marks, students & course files" />
            <Module to="/teacher/attendance" icon={<CheckIcon />} title="Attendance" detail="Create & manage records" />
            <Module to="/teacher/issues" icon={<AlertIcon />} title="Issues" detail="Review student applications" />
            <Module to="/teacher/counselling" icon={<MessageIcon />} title="Counselling" detail="Manage appointments" />
            <Module to="/teacher/notebook" icon={<SheetIcon />} title="Notebook" detail="Academic notes & tools" />
            <Module to="/teacher/exam-duties" icon={<CalendarIcon />} title="Exam duties" detail="Duties & calculations" />
          </div>
        </section>
        <section className="td-panel td-section">
          <SectionHeading icon={<AlertIcon />} title="Needs attention" subtitle="Student requests requiring your review" />
          <div className="td-attention-list">
            <Attention to="/teacher/issues" icon={<AlertIcon />} title="Attendance & marks issues" value={numberLabel(data.issues, issues.length)} detail={available(data.issues) ? issues.length ? "Open or in-review applications" : "No pending issues" : "Status not yet available"} active={issues.length > 0} />
            <Attention to="/teacher/counselling" icon={<MessageIcon />} title="Counselling requests" value={numberLabel(data.counselling, bookings.length)} detail={available(data.counselling) ? bookings.length ? `${bookings[0]?.student?.name || "A student"} requested an appointment` : "No pending appointments" : "Status not yet available"} active={bookings.length > 0} />
          </div>
          <p className="td-attention-footer"><span className="td-live-dot" /> {loading ? "Updating requests…" : !available(data.issues) || !available(data.counselling) ? "Some request data unavailable" : issues.length + bookings.length === 0 ? "You're all caught up" : `${issues.length + bookings.length} requests to review`}</p>
        </section>
      </div>
      {selectedScheduleItem && <DashboardCalendarDetailModal item={selectedScheduleItem} onClose={() => setSelectedScheduleItem(null)} />}
    </div>
  );
}

function QuickAction({ to, icon, primary, children }) { return <Link className={`td-quick-action ${primary ? "td-primary" : ""}`} to={to}>{icon}<span>{children}</span></Link>; }
function Metric({ label, value, hint, to, icon, attention }) { return <Link to={to} className={`td-panel td-metric ${attention ? "td-metric-attention" : ""}`}><span className="td-icon">{icon}</span><div className="td-metric-text"><p>{label}</p><strong>{value}</strong><small>{hint}</small></div><span className="td-metric-arrow"><ArrowIcon /></span></Link>; }
function SectionHeading({ icon, title, subtitle, to, link }) { return <div className="td-panel-heading"><span className="td-icon">{icon}</span><div className="td-heading-text"><h2>{title}</h2><p>{subtitle}</p></div>{to && <Link className="td-text-link" to={to}>{link}<ArrowIcon /></Link>}</div>; }
function ScheduleItem({ item, now, onClick }) { return <button className="td-event" type="button" onClick={onClick}><span className="td-event-dot" data-type={item.type}/><span className="td-event-content"><span className="td-event-title">{item.title}</span><span className="td-event-meta"><span>{getScheduleTimingLabel(item, now)}</span><span>·</span><span>{item.startTime ? formatClock(item.startTime) : "All day"}</span>{item.startDate !== item.endDate && <span>· Until {formatFriendlyDate(item.endDate)}</span>}</span></span>{item.visibility === "university" && item.source === "faculty" && <span className="td-event-badge">All teachers</span>}<span className="td-event-arrow"><ArrowIcon /></span></button>; }
function EmptyState({ icon, title, text }) { return <div className="td-empty"><span className="td-icon">{icon}</span><strong>{title}</strong><p>{text}</p></div>; }
function Skeleton() { return <div role="status" aria-label="Loading" className="td-skeleton"><span/><span/><span/></div>; }
function Module({ to, icon, title, detail }) { return <Link className="td-module" to={to}><span className="td-icon">{icon}</span><span><strong>{title}</strong><small>{detail}</small></span><ArrowIcon /></Link>; }
function Attention({ to, icon, title, value, detail, active }) { return <Link className={`td-attention ${active ? "td-attention-active" : ""}`} to={to}><span className="td-icon">{icon}</span><span className="td-attention-copy"><strong>{title}</strong><small>{detail}</small></span><span className="td-attention-number">{value}</span><ArrowIcon /></Link>; }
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