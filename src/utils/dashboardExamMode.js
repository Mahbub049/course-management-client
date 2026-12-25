// Academic calendar drives the dashboard mode; a personal exam or an
// administrative "Exam" category does not suspend the normal class workspace.
const MONTHS = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const pad = value => String(value).padStart(2,'0');

function validIso(year, month, day) {
  if (!Number.isInteger(year) || year < 2000 || year > 2100 ||
      !Number.isInteger(month) || !Number.isInteger(day) || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? `${year}-${pad(month)}-${pad(day)}` : null;
}

function parsePart(text) {
  const iso = String(text).trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return {year:+iso[1],month:+iso[2],day:+iso[3]};
  const match = String(text).trim().match(/^(\d{1,2})(?:\s+([a-z]+))?(?:\s*,?\s*(\d{4}))?$/i);
  if (!match) return null;
  const month = match[2] ? MONTHS.indexOf(match[2].toLowerCase().slice(0,3)) + 1 : null;
  if (month === 0) return null;
  return {day:+match[1],month,year:match[3] ? +match[3] : null};
}

// Supports the published calendar format (e.g. 17 – 24 December 2026),
// cross-month/year ranges, single dates and ISO dates. Never normalizes an
// impossible date into the next month.
export function parseExamPeriodRange(text, academicYear) {
  const value = String(text || '').trim().replace(/\s+/g,' ');
  if (!value) return null;
  const isoPair = value.match(/^(\d{4}-\d{2}-\d{2})\s*(?:[-–—]|\bto\b)\s*(\d{4}-\d{2}-\d{2})$/i);
  const parts = isoPair ? isoPair.slice(1) : /^\d{4}-\d{2}-\d{2}$/.test(value) ? [value] : value.split(/\s*(?:[–—-]|\bto\b)\s*/i);
  if (parts.length < 1 || parts.length > 2) return null;
  const first = parsePart(parts[0]), last = parts.length === 2 ? parsePart(parts[1]) : first;
  if (!first || !last) return null;
  const fallbackYear = /^\d{4}$/.test(String(academicYear || '')) ? Number(academicYear) : null;
  const startMonth = first.month ?? last.month, endMonth = last.month ?? first.month;
  let startYear = first.year ?? last.year ?? fallbackYear, endYear = last.year ?? first.year ?? fallbackYear;
  if (!first.year && last.year && startMonth > endMonth) startYear -= 1;
  else if (!last.year && first.year && endMonth < startMonth) endYear += 1;
  else if (!first.year && !last.year && fallbackYear && startMonth > endMonth) endYear += 1;
  const startDate = validIso(startYear,startMonth,first.day);
  const endDate = validIso(endYear,endMonth,last.day);
  return startDate && endDate && startDate <= endDate ? {startDate,endDate} : null;
}

export function getExamPeriodKind(event = {}) {
  const title = String(event.title || '').toLowerCase().replace(/[–—-]/g,' ').replace(/\s+/g,' ').trim();
  const category = String(event.category || event.type || '').toLowerCase();
  // These activities can be categorized as Exam by the calendar importer,
  // but are not examination periods.
  if (/\b(?:preparatory|preparation|leave|deadline|submission|submit|application|payment|fees?|installment|result|results|grade|publication|publish|announcement|moderation|question paper|schedule|routine|registration|attendance|classes?|lab|practical|viva|makeup|make up|class test|quiz|ct)\b/.test(title)) return null;
  const isExam = /\b(?:exam(?:ination)?s?)\b/.test(title) || category === 'exam';
  if (!isExam) return null;
  const supplementary = /\bsupplementary\b/.test(title);
  if (/\bmid\s*term\b|\bmidterm\b|\bmid\b/.test(title)) return supplementary ? 'Supplementary Midterm' : 'Midterm';
  if (/\bfinal\b/.test(title)) return supplementary ? 'Supplementary Final' : 'Final';
  return null;
}

export function getActiveExamPeriod(calendar, date) {
  if (!calendar || calendar.published === false || !date) return null;
  const toPeriods = list => (Array.isArray(list) ? list : []).flatMap(event => {
    const kind = getExamPeriodKind(event);
    const range = kind && parseExamPeriodRange(event.dateText,calendar.academicYear);
    return range ? [{ ...range, kind, title: event.title || kind + ' Examination' }] : [];
  });
  const events = toPeriods(calendar.events);
  // Detailed official dates win over potentially stale summary copies.
  const kinds = new Set(events.map(event => event.kind));
  const periods = [...events,...toPeriods(calendar.summaries).filter(event => !kinds.has(event.kind))];
  return periods.filter(period => period.startDate <= date && date <= period.endDate)
    .sort((a,b) => b.startDate.localeCompare(a.startDate) || a.endDate.localeCompare(b.endDate))[0] || null;
}

function dutyMinutes(value) {
  const match = String(value || '').trim().match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!match || Number(match[2]) > 59) return null;
  const hour = +match[1], minute = +match[2], meridiem = match[3]?.toUpperCase();
  if (meridiem ? (hour < 1 || hour > 12) : hour > 23) return null;
  return (meridiem ? hour % 12 + (meridiem === 'PM' ? 12 : 0) : hour) * 60 + minute;
}

function isoTomorrow(date) {
  const tomorrow = new Date(`${date}T00:00:00Z`);
  tomorrow.setUTCDate(tomorrow.getUTCDate()+1);
  return tomorrow.toISOString().slice(0,10);
}

// Only actual assigned rows count. A transferred-out or exchanged-out
// historical record must never be shown as the faculty's next duty.
export function getDashboardDuties(rows, clock) {
  const ordered = (Array.isArray(rows) ? rows : []).flatMap(row => {
    if (!row || ['exchanged_out','transferred_out'].includes(row.assignment) || row.changeSide === 'outgoing') return [];
    const match = String(row.date || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match || !validIso(+match[1],+match[2],+match[3]) || row.date < clock.date) return [];
    const start = dutyMinutes(row.startTime), end = dutyMinutes(row.endTime);
    if (start === null || end === null || end <= start) return [];
    const status = row.date > clock.date || start > clock.minutes ? 'Upcoming' : end <= clock.minutes ? 'Completed' : 'In progress';
    return [{...row,start,end,status}];
  }).sort((a,b) => a.date.localeCompare(b.date) || a.start-b.start || String(a.room || '').localeCompare(String(b.room || '')));
  const today = ordered.filter(row => row.date === clock.date);
  const tomorrow = ordered.filter(row => row.date === isoTomorrow(clock.date));
  const upcoming = ordered.filter(row => row.status !== 'Completed');
  return {today,tomorrow,upcoming,next:upcoming[0] || null};
}

// The dashboard treats official calendar dates as evidence, rather than relying
// on the recurring routine after exams. Personal events do not alter the phase.
function lifecycleKind(event) {
  const title = String(event.title || "").toLowerCase().replace(/[-–—]/g," ").replace(/\s+/g," ").trim();
  const category = String(event.category || event.type || "").toLowerCase();
  if (/\b(?:semester|term)\s+(?:break|vacation|recess)\b|\binter\s*semester\s+(?:break|vacation)\b/.test(title)) return "break";
  if (/\b(?:preparatory|preparation|study)\s+(?:leave|break|period)\b/.test(title)) return "preparation";
  if (/\b(?:class(?:es)?|instruction|teaching)\b/.test(title) &&
      !/\b(?:test|quiz|attendance|routine|schedule|registration|add|drop|deadline|report|evaluation)\b/.test(title)) {
    if (/\b(?:end|ends|ending|last|conclusion|close|closing|completion)\b/.test(title)) return "class_end";
    if (/\b(?:commence|commences|commencement|start|starts|starting|begin|begins|beginning|resumption|resume|resumes|reopen|reopens|opening|first)\b/.test(title)) return "class_start";
    if (category === "class" && /\b(?:class(?:es)?|teaching|instruction)\s*(?:period|days)?$/.test(title)) return "class_period";
  }
  const exam = getExamPeriodKind(event);
  if (exam) return exam === "Final" ? "final" : exam === "Supplementary Final" ? "supplementary_final" : "exam";
  if (/\b(?:result|results|grades?)\b/.test(title) &&
      /\b(?:publish|publishes|published|publication|release|announcement|announce|declared|declaration)\b/.test(title) &&
      !/\b(?:mid|midterm|supplementary|deadline|submission)\b/.test(title)) return "result";
  if (/\b(?:grade\s*sheet|grade\s+sheet|marks?\s*(?:entry|submission|sheet)|final\s+grade|result\s+(?:submission|processing))\b/.test(title) &&
      /\b(?:deadline|submission|submit|entry|processing|last date)\b/.test(title)) return "grading";
  if (category === "holiday" || /\b(?:holiday|university closed|closure|vacation)\b/.test(title)) return "holiday";
  if (/\b(?:class(?:es)? suspended|no classes|class suspension)\b/.test(title)) return "holiday";
  return null;
}

export function getAcademicDashboardPhase(calendar, date) {
  if (!calendar || calendar.published === false || !date) return { mode: "unknown", title: "Calendar not available" };
  const collect = events => (Array.isArray(events) ? events : []).flatMap(event => {
    const kind = lifecycleKind(event), range = kind && parseExamPeriodRange(event.dateText, calendar.academicYear);
    return range ? [{...range, kind, title: event.title}] : [];
  });
  const detailed = collect(calendar.events);
  const detailedKinds = new Set(detailed.map(row => row.kind));
  const periods = [...detailed, ...collect(calendar.summaries).filter(row => !detailedKinds.has(row.kind))];
  const sorted = rows => [...rows].sort((a,b)=>a.startDate.localeCompare(b.startDate));
  const isActive = row => row.startDate <= date && date <= row.endDate;
  const active = kind => sorted(periods.filter(row => row.kind === kind && isActive(row))).at(-1);
  const nextStart = sorted(periods.filter(row => ["class_start","class_period"].includes(row.kind) && row.startDate > date))[0] || null;
  const latestStart = sorted(periods.filter(row => ["class_start","class_period"].includes(row.kind) && row.startDate <= date)).at(-1);
  const holiday = active("holiday") || null;
  const exam = getActiveExamPeriod(calendar,date);
  if (exam) return {mode:"exam",title:`${exam.kind} exam period`,exam,holiday};
  const semesterBreak = active("break");
  if (semesterBreak) return {mode:"break", title:"Semester break", period:semesterBreak, nextStart, holiday};
  const prep = active("preparation");
  if (prep) return {mode:"preparation", title:"Preparatory leave", period:prep,nextStart,holiday};

  // After a regular final ends, never reuse the expired teaching routine.
  // Only a later explicit commencement/resumption may restore teaching.
  const finalEnd = sorted(periods.filter(row => row.kind === "final" && row.endDate < date)).at(-1);
  if (finalEnd && (!latestStart || latestStart.startDate <= finalEnd.endDate)) {
    const lastResult = sorted(periods.filter(row => row.kind === "result" && row.startDate >= finalEnd.endDate)).at(-1);
    const grading = sorted(periods.filter(row => row.kind === "grading" && row.endDate >= finalEnd.endDate && row.endDate >= date))[0] || null;
    const resultsPublishedByCalendar = lastResult && lastResult.endDate < date;
    // A passed scheduled publication date is not proof results were published.
    if (resultsPublishedByCalendar && !grading) return {mode:"between",title:"Between semesters",finalEnd,nextStart,holiday,result:lastResult};
    return {mode:"closeout",title:"Semester closeout",finalEnd,nextStart,holiday,deadline:grading,result:lastResult || null};
  }

  const endedClasses = sorted(periods.filter(row => row.kind === "class_end" && row.endDate < date)).at(-1);
  if (endedClasses && (!latestStart || latestStart.startDate <= endedClasses.endDate)) {
    const nextExam = sorted(periods.filter(row => ["final","exam","supplementary_final"].includes(row.kind) && row.startDate > date))[0];
    return {mode:"preparation", title:"Teaching period ended",period:endedClasses,nextStart,nextExam,holiday};
  }

  if (!latestStart && nextStart) return {mode:"between",title:"Before classes commence",nextStart,holiday};
  if (holiday) return {mode:"holiday", title:"University holiday",period:holiday,nextStart,holiday};
  // A published calendar with a defined academic progression supports normal
  // routine when no official non-teaching interval applies.
  if (!periods.some(row=>["class_start","class_period","class_end","exam","final","supplementary_final"].includes(row.kind))) {
    return {mode:"unknown",title:"Teaching dates not confirmed",nextStart};
  }
  return {mode:"teaching",title:"Teaching period",nextStart};
}
