import { BUBT_TIME_SLOTS } from '../data/bubtRoutineData.js';

const dhakaClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit',
  weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function getDhakaAttendanceTime(now = new Date()) {
  const p = Object.fromEntries(dhakaClock.formatToParts(now).map(({ type, value }) => [type, value]));
  return { date: `${p.year}-${p.month}-${p.day}`, day: p.weekday, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

const clean = value => String(value ?? '').trim().toLowerCase();
const idOf = course => String(course?._id || course?.id || '');
function minutesOf(value) {
  const m = String(value).match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return NaN;
  return (Number(m[1]) % 12 + (m[3].toUpperCase() === 'PM' ? 12 : 0)) * 60 + Number(m[2]);
}

// Only select a unique, active course. Never guess a section or attendance period.
export function findCurrentAttendanceCourse(routine, courses, now = new Date()) {
  const { day, minutes } = getDhakaAttendanceTime(now);
  if (!routine?.workingDays?.includes(day)) return null;
  const matches = BUBT_TIME_SLOTS.filter(slot =>
    (day === 'Fri' ? slot.shift === 'Evening' : slot.shift !== 'Evening' || Number(slot.sequenceOrder) >= 7) &&
    minutes >= minutesOf(slot.start) && minutes < minutesOf(slot.end) &&
    routine.entries?.[day]?.[slot.id]?.type === 'CLASS');
  if (matches.length !== 1) return null;
  const slot = matches[0];
  const entry = routine.entries[day][slot.id];
  const eligible = (courses || []).filter(course => course.archived !== true && idOf(course) &&
    (!routine.semester || clean(course.semester) === clean(routine.semester)) &&
    (!routine.year || clean(course.year) === clean(routine.year)) &&
    (!entry.courseCode || clean(course.code) === clean(entry.courseCode)) &&
    (!entry.intake || clean(course.intake) === clean(entry.intake)) &&
    (!entry.section || clean(course.section) === clean(entry.section)));
  const exact = eligible.find(course => idOf(course) === String(entry.courseId || ''));
  const fallback = entry.courseCode && entry.intake && entry.section && eligible.length === 1 ? eligible[0] : null;
  const course = exact || fallback;
  return course ? { courseId: idOf(course), slotLabel: slot.label, room: entry.room || '' } : null;
}
